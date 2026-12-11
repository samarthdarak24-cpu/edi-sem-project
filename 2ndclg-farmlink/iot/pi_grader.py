#!/usr/bin/env python3
"""Raspberry Pi 4 produce grader: camera -> INT8 TFLite -> MQTT over TLS.

Publishes to ``kisannexus/<FPO>/<DEVICE>/grade`` one JSON message per graded
frame, for example::

    {
      "grade": "A+", "confidence": 0.93, "drift_pct": 0.0,
      "ts": 1764400000.0, "device_id": "pi-001", "fpo_id": "fpo-123",
      "model_version": "quality_int8-v1"
    }

``drift_pct`` is the percentage change of the current class confidence against
a rolling baseline of the previous N readings (0.0 for the first reading), so
the backend can raise the > +/-5% drift alert required by the report.

Hardware deps (see requirements.txt): picamera2, tflite-runtime, paho-mqtt,
Pillow, numpy. TLS client certificates are mandatory unless --insecure is used.
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import ssl
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image

CLASSES = ["A+", "A", "B", "C"]
SIZE = 160  # matches ml-service/training/train_quality.py
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

logger = logging.getLogger("pi-grader")


def load_interpreter(model_path: str):
    """Prefer tflite_runtime; ai-edge-litert exposes the same Interpreter API."""
    try:
        import tflite_runtime.interpreter as tflite
    except ImportError:
        from ai_edge_litert import interpreter as tflite
    interpreter = tflite.Interpreter(model_path=model_path, num_threads=2)
    interpreter.allocate_tensors()
    return interpreter


def preprocess(image: Image.Image) -> np.ndarray:
    """The exact train-time transform: resize 160x160, to tensor, ImageNet norm."""
    resized = image.convert("RGB").resize((SIZE, SIZE), Image.Resampling.BILINEAR)
    array = np.asarray(resized, dtype=np.float32) / 255.0
    array = (array - MEAN) / STD
    return array[None, ...]  # NHWC batch of 1


def quantization_params(detail: dict) -> tuple[float, int]:
    """tflite_runtime uses a dict; ai-edge-litert uses (scale, zero_point)."""
    quant = detail.get("quantization")
    if isinstance(quant, dict):
        return float(quant.get("scale", 0)), int(quant.get("zero_point", 0))
    if isinstance(quant, (tuple, list)) and len(quant) >= 2:
        return float(quant[0]), int(quant[1])
    params = detail.get("quantization_parameters") or {}
    scales = params.get("scales")
    zeros = params.get("zero_points")
    return (float(scales[0]), int(zeros[0])) if scales is not None and zeros is not None else (0.0, 0)


def dequantize(values: np.ndarray, detail: dict) -> np.ndarray:
    scale, zero_point = quantization_params(detail)
    if not scale:
        return values.astype(np.float32)
    return (values.astype(np.float32) - zero_point) * scale


def grade(interpreter, image: Image.Image) -> tuple[str, float]:
    input_detail = interpreter.get_input_details()[0]
    output_detail = interpreter.get_output_details()[0]
    x = preprocess(image)
    dtype = input_detail["dtype"]
    if np.issubdtype(dtype, np.integer):
        scale, zero = quantization_params(input_detail)
        if scale:
            x = np.clip(np.round(x / scale) + zero, np.iinfo(dtype).min, np.iinfo(dtype).max).astype(dtype)
    else:
        x = x.astype(np.float32)
    interpreter.set_tensor(input_detail["index"], x)
    interpreter.invoke()
    logits = dequantize(interpreter.get_tensor(output_detail["index"])[0], output_detail)
    logits = logits - logits.max()
    probabilities = np.exp(logits) / np.exp(logits).sum()
    index = int(probabilities.argmax())
    return CLASSES[index], float(probabilities[index])


class DriftTracker:
    """Confidence drift (percent) vs the rolling baseline, class-aware."""

    def __init__(self, window: int = 20):
        self.window = window
        self.history: dict[str, deque[float]] = {grade: deque(maxlen=window) for grade in CLASSES}

    def update(self, grade: str, confidence: float) -> float:
        baseline = self.history[grade]
        if baseline:
            mean = sum(baseline) / len(baseline)
            drift = 100.0 * (confidence - mean) / max(mean, 1e-6)
        else:
            drift = 0.0
        baseline.append(confidence)
        return round(drift, 3)


def make_client(args: argparse.Namespace):
    import paho.mqtt.client as mqtt

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=args.device)
    if args.mqtt_user:
        client.username_pw_set(args.mqtt_user, args.mqtt_password or "")
    if args.insecure:
        logger.warning("TLS verification disabled (--insecure): DO NOT use in production")
    else:
        missing = [p for p in (args.ca_certs, args.client_cert, args.client_key) if not Path(p).is_file()]
        if missing:
            raise SystemExit(f"Missing TLS files: {missing}. Generate them with iot/certs/README.md commands.")
        client.tls_set(
            ca_certs=args.ca_certs,
            certfile=args.client_cert,
            keyfile=args.client_key,
            tls_version=ssl.PROTOCOL_TLS_CLIENT,
        )
        client.tls_insecure_set(False)
    return client


def connect_with_retry(client, host: str, port: int, attempts: int = 5) -> None:
    for attempt in range(1, attempts + 1):
        try:
            client.connect(host, port, keepalive=60)
            client.loop_start()
            return
        except OSError as exc:
            logger.warning("MQTT connect %s/%s failed: %s", attempt, attempts, exc)
            time.sleep(min(2 ** attempt, 10))


def publish_reading(client, args: argparse.Namespace, grade: str, confidence: float, drift_pct: float) -> None:
    payload = {
        "grade": grade,
        "confidence": round(confidence, 5),
        "drift_pct": drift_pct,
        "ts": datetime.now(timezone.utc).timestamp(),
        "device_id": args.device,
        "fpo_id": args.fpo,
        "model_version": args.model_version,
    }
    if args.temp_c is not None:
        payload["temp_c"] = args.temp_c
    topic = f"kisannexus/{args.fpo}/{args.device}/grade"
    info = client.publish(topic, json.dumps(payload), qos=1, retain=False)
    info.wait_for_publish(timeout=5)
    logger.info("published %s -> %s", payload, topic)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=os.getenv("MODEL_PATH", "quality_int8.tflite"))
    parser.add_argument("--broker", default=os.getenv("MQTT_BROKER", "localhost"))
    parser.add_argument("--port", type=int, default=int(os.getenv("MQTT_PORT", "8883")))
    parser.add_argument("--fpo", default=os.getenv("FPO_ID", "fpo-123"))
    parser.add_argument("--device", default=os.getenv("DEVICE_ID", "pi-001"))
    parser.add_argument("--ca-certs", default=os.getenv("MQTT_CA_CERT", "certs/ca.crt"))
    parser.add_argument("--client-cert", default=os.getenv("MQTT_CLIENT_CERT", "certs/client.crt"))
    parser.add_argument("--client-key", default=os.getenv("MQTT_CLIENT_KEY", "certs/client.key"))
    parser.add_argument("--mqtt-user", default=os.getenv("MQTT_USER", ""))
    parser.add_argument("--mqtt-password", default=os.getenv("MQTT_PASSWORD", ""))
    parser.add_argument("--interval", type=float, default=5.0)
    parser.add_argument("--model-version", default=os.getenv("MODEL_VERSION", "quality_int8-v1"))
    parser.add_argument("--temp-c", type=float, default=None, help="optional cold-chain reading")
    parser.add_argument("--image", default=None, help="grade one static image instead of using the camera")
    parser.add_argument("--insecure", action="store_true", help="skip TLS certs (local testing only)")
    return parser.parse_args()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    args = parse_args()
    interpreter = load_interpreter(args.model)
    client = make_client(args)
    connect_with_retry(client, args.broker, args.port)
    if client.is_connected() is False:
        raise SystemExit("Could not connect to the MQTT broker; no reading published")

    camera = None
    if not args.image:
        from picamera2 import Picamera2

        camera = Picamera2()
        camera.start()
    tracker = DriftTracker()
    try:
        while True:
            if camera is not None:
                image = Image.fromarray(camera.capture_array()).convert("RGB")
            else:
                image = Image.open(args.image)
            grade_name, confidence = grade(interpreter, image)
            drift = tracker.update(grade_name, confidence)
            publish_reading(client, args, grade_name, confidence, drift)
            if args.image:
                break
            time.sleep(args.interval)
    except KeyboardInterrupt:
        logger.info("stopping")
    finally:
        if camera is not None:
            camera.stop()
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
