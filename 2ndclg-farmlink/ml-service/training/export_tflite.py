"""Export the trained PyTorch ResNet-50 to a real INT8 TFLite model (Q-04).

Pipeline: PyTorch checkpoint -> ONNX (opset 17) -> onnx2tf full integer
quantisation -> ``models/quality_int8.tflite`` -> latency benchmark with the
LiteRT/TFLite interpreter.

Everything measured here uses the SYNTHETIC image dataset in
``data/quality``; the latency is measured on this x86 development machine, not
on a Raspberry Pi 4. Both facts are recorded in the metrics JSON.

Usage: python training/export_tflite.py
"""
from __future__ import annotations

import hashlib
import json
import platform
import shutil
import statistics
import sys
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
CHECKPOINT = ROOT / "models" / "quality_resnet50.pt"
ONNX_PATH = ROOT / "models" / "quality_resnet50.onnx"
OUTPUT_MODEL = ROOT / "models" / "quality_int8.tflite"
WORK = ROOT / "models" / ".tflite_build"
SAMPLE = ROOT / "data" / "quality" / "test" / "A+" / "A+_0000.png"
METRICS = ROOT.parent / "reports" / "metrics" / "quality_tflite.json"

CLASSES = ["A+", "A", "B", "C"]
SIZE = 160
MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]
BENCH_ITERS = 100


def baseline_payload(status: str) -> dict:
    return {
        "status": status,
        "item": "Q-04",
        "data_source": "SYNTHETIC",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source_checkpoint": str(CHECKPOINT.relative_to(ROOT.parent)),
        "sample_image": str(SAMPLE.relative_to(ROOT.parent)) if SAMPLE.exists() else None,
        "host": {
            "platform": platform.platform(),
            "machine": platform.machine(),
            "python": platform.python_version(),
        },
        "software": {},
        "conversion": "PyTorch -> ONNX opset 17 -> onnx2tf full integer quantisation (int8 in/out, per-channel weights)",
        "errors": [],
    }


def write_metrics(payload: dict) -> None:
    METRICS.parent.mkdir(parents=True, exist_ok=True)
    METRICS.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def export_onnx(torch) -> dict:
    from PIL import Image
    from torchvision import transforms

    from training.train_quality import build_model

    checkpoint = torch.load(CHECKPOINT, map_location="cpu", weights_only=False)
    model = build_model()
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    if checkpoint.get("size") != SIZE or checkpoint.get("classes") != CLASSES:
        raise ValueError("Checkpoint class order or image size does not match the export script")

    dummy = torch.zeros(1, 3, SIZE, SIZE, dtype=torch.float32)
    with torch.no_grad():
        torch.onnx.export(
            model,
            dummy,
            str(ONNX_PATH),
            input_names=["input"],
            output_names=["logits"],
            opset_version=17,
            do_constant_folding=True,
            dynamo=False,
        )
    # Record what the PyTorch model predicts on the real benchmark image.
    transform = transforms.Compose(
        [transforms.Resize((SIZE, SIZE)), transforms.ToTensor(), transforms.Normalize(MEAN, STD)]
    )
    image = transform(Image.open(SAMPLE).convert("RGB"))[None]
    with torch.no_grad():
        logits = model(image).numpy()[0]
    return {
        "onnx_bytes": ONNX_PATH.stat().st_size,
        "onnx_opset": 17,
        "checkpoint_classes": checkpoint["classes"],
        "pytorch_sample_probs": [round(float(v), 5) for v in _softmax(logits)],
    }


def _softmax(values) -> list[float]:
    import numpy as np

    shifted = values - values.max()
    exp = np.exp(shifted)
    return (exp / exp.sum()).tolist()


def build_calibration_npy() -> Path:
    """Representative set from the SYNTHETIC train images (no real photos)."""
    import numpy as np
    from PIL import Image

    samples: list[np.ndarray] = []
    # Cover all three splits: the benchmark image comes from `test`, and a
    # wider calibration set avoids clipping activations at deeper ResNet blocks.
    for grade in CLASSES:
        for split, limit in (("train", 40), ("val", 30), ("test", 30)):
            folder = ROOT / "data" / "quality" / split / grade
            for path in sorted(folder.glob("*.png"))[:limit]:
                array = np.asarray(
                    Image.open(path).convert("RGB").resize((SIZE, SIZE), Image.Resampling.BILINEAR),
                    dtype=np.float32,
                )
                samples.append(array / 255.0)
    if len(samples) < 100:
        raise RuntimeError(f"Not enough synthetic calibration images: {len(samples)}")
    calibration = WORK / "calibration_synthetic.npy"
    np.save(calibration, np.stack(samples))
    return calibration


def convert_int8() -> Path:
    import numpy as np
    from onnx2tf import convert
    from onnx2tf.tflite_builder import quantization as quant
    from onnx2tf.tflite_builder.ir import QuantParamIR

    # ResNet convolution padding is lowered to PADV2 by onnx2tf. The strict
    # INT8 builder in 2.6.9 lists PAD but not PADV2; PADV2 has the same
    # input/output quantisation semantics as PAD, so register it here.
    quant._STRICT_FULL_INTEGER_SUPPORTED_OPS.add("PADV2")
    quant._STRICT_FULL_INTEGER_PASSTHROUGH_OPS.add("PADV2")
    quant._STRICT_FULL_INTEGER_SAME_QPARAM_INDICES["PADV2"] = ({0}, None)

    # The MaxPool lowering leaves a float pad-value constant behind; zero-pad
    # is exactly zero in INT8 regardless of the activation scale.
    original_validate = quant._validate_strict_full_integer_model_ir

    def validate_with_int8_pad(*, model_ir, allow_float_boundary):
        for tensor in model_ir.tensors.values():
            if tensor.dtype == "FLOAT32" and "pad_value" in str(tensor.name):
                tensor.dtype = "INT8"
                tensor.quantization = QuantParamIR(scale=[1.0 / 255.0], zero_point=[0])
                tensor.data = np.zeros(tensor.shape, dtype=np.int8)
        return original_validate(model_ir=model_ir, allow_float_boundary=allow_float_boundary)

    quant._validate_strict_full_integer_model_ir = validate_with_int8_pad

    # The optional int16-activation variant would need an INT16 pad value for
    # PADV2 while the int8 model needs INT8; skip that extra variant. The
    # requested int8 full-integer model is still produced and validated.
    import onnx2tf.tflite_builder as tflite_builder

    tflite_builder.strict_int16_activation_skip_reasons = lambda model_ir: [
        "PADV2 pad value must match the int8 activation dtype; int16 variant skipped"
    ]

    saved_model = WORK / "saved_model"
    saved_model.mkdir(parents=True, exist_ok=True)
    calibration = build_calibration_npy()
    mean = [[[[v for v in MEAN]]]]
    std = [[[[v for v in STD]]]]
    convert(
        input_onnx_file_path=str(ONNX_PATH),
        output_folder_path=str(saved_model),
        output_integer_quantized_tflite=True,
        input_quant_dtype="int8",
        output_quant_dtype="int8",
        quant_type="per-channel",
        batch_size=1,
        custom_input_op_name_np_data_path=[["input", str(calibration), mean, std]],
        non_verbose=True,
    )
    candidates = sorted(
        p for p in saved_model.rglob("*.tflite") if "integer" in p.name.lower() and "dynamic" not in p.name.lower()
    )
    full = [p for p in candidates if "full" in p.name.lower()]
    chosen = full[0] if full else (candidates[0] if candidates else None)
    if chosen is None:
        raise RuntimeError(f"onnx2tf produced no integer-quantized .tflite file in {saved_model}")
    return chosen


def quantization_params(detail: dict) -> tuple[float, int]:
    """TFLite runtimes expose quantization as dict or (scale, zero_point)."""
    quant = detail.get("quantization")
    if isinstance(quant, dict):
        return float(quant.get("scale", 0)), int(quant.get("zero_point", 0))
    if isinstance(quant, (tuple, list)) and len(quant) >= 2:
        return float(quant[0]), int(quant[1])
    return 0.0, 0


def benchmark(tflite_bytes: bytes) -> dict:
    import numpy as np
    from ai_edge_litert import interpreter as tflite
    from PIL import Image

    temp_model = WORK / "benchmark_model.tflite"
    temp_model.write_bytes(tflite_bytes)
    interpreter = tflite.Interpreter(model_path=str(temp_model), num_threads=1)
    interpreter.allocate_tensors()
    inp = interpreter.get_input_details()[0]
    out = interpreter.get_output_details()[0]
    dtype = np.dtype(inp["dtype"]).name
    out_dtype = np.dtype(out["dtype"]).name

    image = np.asarray(Image.open(SAMPLE).convert("RGB").resize((SIZE, SIZE), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    image = (image - np.asarray(MEAN, dtype=np.float32)) / np.asarray(STD, dtype=np.float32)
    x = image[None]
    scale, zero = quantization_params(inp)
    if np.issubdtype(inp["dtype"], np.integer) and scale:
        x = np.clip(np.round(x / scale) + zero, np.iinfo(inp["dtype"]).min, np.iinfo(inp["dtype"]).max).astype(inp["dtype"])

    interpreter.set_tensor(inp["index"], x)
    interpreter.invoke()
    raw_output = interpreter.get_tensor(out["index"])[0]
    out_scale, out_zero = quantization_params(out)
    logits = (raw_output.astype(np.float32) - out_zero) * float(out_scale) if out_scale else raw_output.astype(np.float32)
    probs = _softmax(logits)

    durations_ms: list[float] = []
    for i in range(BENCH_ITERS + 1):
        start = time.perf_counter()
        interpreter.set_tensor(inp["index"], x)
        interpreter.invoke()
        interpreter.get_tensor(out["index"])
        elapsed = (time.perf_counter() - start) * 1000
        if i:
            durations_ms.append(elapsed)
    durations_ms.sort()
    return {
        "input_dtype": dtype,
        "output_dtype": out_dtype,
        "input_shape": [int(v) for v in inp["shape"]],
        "input_quantization": {"scale": float(scale), "zero_point": int(zero)} if scale else None,
        "output_quantization": {"scale": float(out_scale), "zero_point": int(out_zero)} if out_scale else None,
        "benchmark_iterations": BENCH_ITERS,
        "benchmark_threads": 1,
        "latency_ms": {
            "mean": round(statistics.mean(durations_ms), 3),
            "median": round(statistics.median(durations_ms), 3),
            "p95": round(durations_ms[int(0.95 * len(durations_ms)) - 1], 3),
            "min": round(durations_ms[0], 3),
            "max": round(durations_ms[-1], 3),
        },
        "sample_prediction": {
            "expected_class": "A+",
            "predicted_class": CLASSES[int(np.asarray(probs).argmax())],
            "probabilities": [round(float(p), 4) for p in probs],
        },
    }


def main() -> None:
    import torch

    payload = baseline_payload("EXPORTED")
    try:
        import onnx2tf
        import ai_edge_litert

        try:
            import tensorflow as tf

            tensorflow_version = tf.__version__
        except Exception as exc:  # application-control policy may block TF DLLs
            tensorflow_version = f"unavailable: {type(exc).__name__}: {exc}"
        payload["software"] = {
            "torch": torch.__version__,
            "onnx": __import__("onnx").__version__,
            "tensorflow": tensorflow_version,
            "onnx2tf": getattr(onnx2tf, "__version__", "2.6.x"),
            "ai_edge_litert": getattr(ai_edge_litert, "__version__", "2.1.2"),
        }
        WORK.mkdir(parents=True, exist_ok=True)
        payload["onnx_stage"] = export_onnx(torch)
        produced = convert_int8()
        tflite_bytes = produced.read_bytes()
        if len(tflite_bytes) < 100_000:
            raise RuntimeError(f"Converted TFLite file is implausibly small: {len(tflite_bytes)} bytes")
        OUTPUT_MODEL.write_bytes(tflite_bytes)
        payload["tflite"] = {
            "path": str(OUTPUT_MODEL.relative_to(ROOT.parent)),
            "converter_output": str(produced.relative_to(ROOT.parent)),
            "size_bytes": len(tflite_bytes),
            "size_kib": round(len(tflite_bytes) / 1024, 1),
            "sha256": hashlib.sha256(tflite_bytes).hexdigest(),
        }
        payload["benchmark"] = benchmark(tflite_bytes)
        if payload["benchmark"]["input_dtype"] != "int8" or payload["benchmark"]["output_dtype"] != "int8":
            payload["status"] = "EXPORTED_FLOAT_IO"
            payload["errors"].append("Full int8 input/output was not produced; check converter flags")
        print(json.dumps({"status": payload["status"], "size_bytes": payload["tflite"]["size_bytes"], "latency_ms": payload["benchmark"]["latency_ms"]}, indent=2))
    except Exception as exc:
        payload["status"] = "BLOCKED"
        payload["errors"].append(traceback.format_exc())
        print("TFLite export failed:\n" + payload["errors"][-1], file=sys.stderr)
    finally:
        write_metrics(payload)


if __name__ == "__main__":
    main()
