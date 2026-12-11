# IoT grading and crop advisory (Q-04, Q-05, Q-06, N-07)

Scope: Raspberry Pi grading, MQTT ingestion and alerting, INT8 TFLite export,
and a citation-bearing crop advisory that works without an LLM key.

**Honesty notes**

* Every image and every latency number in Q-04 comes from the **SYNTHETIC**
  dataset in `ml-service/data/quality` (see `reports/metrics/quality.json`).
  Latency was measured on this x86 development host, **not** on a Raspberry Pi 4.
* The advisory markdown files are short **demo summaries of ICAR/KVK material**,
  not verbatim reproductions. Each file carries an explicit source title and
  URL. Local KVK staff must review them before farmer-facing use. The RAG never
  adds a dosage that is absent from the KB.
* `drift_pct` is a change in model confidence versus a rolling baseline, not a
  measured physical difference in produce quality.

---

## Q-04 — INT8 TFLite export

Script: `ml-service/training/export_tflite.py`
Metrics: `reports/metrics/quality_tflite.json`
Model: `ml-service/models/quality_int8.tflite`

Pipeline: PyTorch checkpoint (`models/quality_resnet50.pt`, ResNet-50, 160 px,
classes `A+ A B C`) → ONNX opset 17 → `onnx2tf` full-integer quantisation with
400 SYNTHETIC calibration images (40 train + 30 val + 30 test per class) →
TFLite → 100-inference LiteRT benchmark.

Run:

```sh
python -m pip install onnx tensorflow-cpu onnx2tf ai-edge-litert tf-keras
cd ml-service && python training/export_tflite.py
```

Measured results are in `reports/metrics/quality_tflite.json`: real file size
(bytes and KiB), sha256, input/output dtypes, quantisation scale/zero-point,
mean/median/p95 latency, and a single-image sanity prediction. See that file
for the exact numbers; no number there is estimated. The sanity prediction is
reported verbatim even when the INT8 model disagrees with the PyTorch model —
quantisation-induced accuracy loss must not be hidden by reporting only size
and latency.

Final measured run (2026-11-29, host Windows 11 AMD64, Python 3.12.10,
`ai_edge_litert` 2.1.2, single thread, 100 timed inferences):

| Field | Measured value |
| --- | --- |
| File | `ml-service/models/quality_int8.tflite` |
| Size | 24,243,032 bytes (23,674.8 KiB) |
| SHA256 | `b7ddf5589aca232f8a3e7d0851fc3aa89e2407b575878f08d839f6807850616c` |
| Input | int8 `[1,160,160,3]`, scale 0.015781635, zero point -16 |
| Output | int8 `[1,4]`, scale 0.15632699, zero point 2 |
| Latency mean / median / p95 | 9807.477 / 9649.496 / 9979.644 ms |

**Accuracy caveat:** on the benchmark SYNTHETIC image the PyTorch model gives
`A+` with probability 0.995, while the exported INT8 model gives near-uniform
logits and predicts `A`. The TFLite file is a genuine full-INT8 export, but
quantisation-induced degradation is unresolved; do not deploy it for grading
until accuracy on the full test split is re-established. The float32 TFLite
intermediate does reproduce the PyTorch prediction, so the loss is introduced
by the INT8 quantisation step, not by the ONNX export.

### Conversion obstacles encountered (verbatim)

1. `tensorflow-cpu`/`ai-edge-litert` installed into a virtual environment could
   not load their native extensions on this host. Exact error:

   ```
   ImportError: DLL load failed while importing _pywrap_python_api_dispatcher: An Application Control policy has blocked this file.
   ImportError: DLL load failed while importing _pywrap_litert_interpreter_wrapper: An Application Control policy has blocked this file.
   ```

   Installing into the system Python site-packages made TensorFlow importable
   initially; later imports were also blocked by the same policy
   (`ImportError: DLL load failed while importing _tf_stack: An Application
   Control policy has blocked this file.`). The export therefore uses
   `onnx2tf`'s pure-Python flatbuffer path, which does not require TensorFlow
   at conversion time, and the LiteRT interpreter for benchmarking. If the
   current run was blocked, `quality_tflite.json` records the full verbatim
   traceback under `errors` and `status: BLOCKED`; no placeholder `.tflite`
   file is written.

2. Strict INT8 conversion first failed for lack of representative data:

   ```
   onnx2tf.tflite_builder.quantization.StrictFullIntegerQuantizationError: flatbuffer_direct strict integer quantization requires custom_input_op_name_np_data_path entries with input name, npy path, mean, and std.
   ```

   Fixed by saving SYNTHETIC images to a temporary
   `models/.tflite_build/calibration_synthetic.npy` and passing them with the
   ImageNet mean/std used during training (the build directory is removed
   after a successful export; the script regenerates it).

3. Strict INT8 conversion then rejected the padding operator introduced by the
   ONNX lowering:

   ```
   onnx2tf.tflite_builder.quantization.StrictFullIntegerQuantizationError: Unsupported op for strict full integer quantization: index=2 op_type=PADV2
   ```

   Fixed in `export_tflite.py` by registering `PADV2` with the same
   quantisation semantics as `PAD` in onnx2tf's strict builder.

4. The legacy `tf_converter` backend was also attempted and rejected:

   ```
   onnx2tf.utils.tf_optional.OptionalTensorFlowDependencyError: tflite_backend="tf_converter" requires optional dependencies: tensorflow, tf_keras. Install them with: uv pip install -U "onnx2tf[tensorflow]"
   ```

   `tf-keras` was installed, but subsequent TensorFlow DLL imports were blocked
   by the application-control policy, so the flatbuffer path was retained.

5. After the pad operator was accepted, an optional int16-activation variant
   failed validation (`PADV2` needs a pad value of the same dtype as its input):

   ```
   onnx2tf.tflite_builder.quantization.StrictFullIntegerQuantizationError: Strict integer quantized TFLite validation failed: ...quality_resnet50_integer_quant_with_int16_act.tflite: tflite/kernels/pad.cc:267 op_context.input->type != op_context.constant_values->type (INT16 != INT8)Node number 3 (PADV2) failed to prepare.
   ```

   The int16 variant is intentionally skipped by `export_tflite.py`; the
   requested full INT8 model is still produced and validated.

6. The first benchmark attempt assumed a dict-shaped quantization field:

   ```
   AttributeError: 'tuple' object has no attribute 'get'
   ```

   `ai_edge_litert` returns `(scale, zero_point)` instead, so both the
   benchmark and `iot/pi_grader.py` now accept dict and tuple forms.

---

## Q-05 — Raspberry Pi grader

Files: `iot/pi_grader.py`, `iot/requirements.txt`, `iot/README.md`,
`iot/certs/README.md`.

`pi_grader.py` uses Picamera2 for capture, a TFLite interpreter
(`tflite_runtime`, with `ai_edge_litert` as API-compatible fallback), and
`paho-mqtt` v2 with mutual TLS:

```sh
python3 iot/pi_grader.py --model quality_int8.tflite \
  --broker mqtt.example.com --port 8883 \
  --ca-certs certs/ca.crt --client-cert certs/client.crt \
  --client-key certs/client.key --fpo fpo-123 --device pi-001 --interval 5
```

Topic: `kisannexus/<fpo>/<device>/grade`, QoS 1. Payload includes `grade`,
`confidence`, `drift_pct`, `ts`, `device_id`, `fpo_id`, `model_version`, and
optionally `temp_c`. Input preprocessing matches training (160 px resize,
ImageNet normalisation) and honours the TFLite input scale/zero-point.

Certificate generation commands (CA, broker cert, per-device client cert) are
in `iot/certs/README.md`; private keys are never committed. `--insecure` is a
local-testing escape hatch only.

Verification: `python -m py_compile iot/pi_grader.py` succeeds. The script is
not run against a real camera or broker in this environment.

## Q-06 — Backend MQTT listener, storage and alerts

File: `backend/app/modules/iot.py` (the HTTP cold-chain endpoint is preserved).

* `GradeReadingIn` validates grade (`A+ A B C`), confidence (0-1),
  drift (-100..100), timestamp, device/FPO IDs and optional temperature;
  `NaN`/`Inf` are rejected.
* `parse_grade_topic()` only accepts `kisannexus/<fpo>/<device>/grade` and
  rejects a topic/payload `device_id` mismatch.
* `store_grade_reading()` inserts a `QualityReading`, publishes the event to
  Redis channel `kisannexus/grades` (best effort: a missing Redis never drops
  the DB row), and creates a notification for FPO staff of that FPO plus
  platform admins when `abs(drift_pct) > 5` or temperature is outside 2-8 C.
* `POST /api/iot/grade-readings` mirrors the MQTT path behind the shared IoT
  token. Run the subscriber with `python -m app.modules.iot --listen` from
  `backend/` with `MQTT_HOST` set; Mosquitto must use
  `require_certificate true` and `use_identity_as_username true`.

Test: `ml-service/tests/test_advisory_iot.py` executes a real backend test
module in a subprocess with `DATABASE_URL` pointing to a temporary SQLite file.
It posts a reading with `drift_pct = 6`, then asserts one `quality_readings`
row and a `QUALITY_DRIFT_ALERT` notification; it also checks that drift 4 and
temperature 5 C produce no alert and that grade `Z` is rejected (422).

## N-07 — Crop-advisory RAG

KB: `ml-service/data/advisory_kb/*.md` (7 short ICAR/KVK-style summaries, each
with source title and URL). Index: `chunks.json` + `index.faiss`.
Builder: `ml-service/training/build_advisory_index.py`.
Service: `ml-service/app/advisory.py`, endpoint `POST /ml/advisory`.

```sh
cd ml-service
python training/build_advisory_index.py
python -c "import json; print(json.load(open('../reports/metrics/advisory.json'))['retrieval'])"
```

The builder embeds chunks with
`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` and FAISS
(cosine inner product), retrieves the top 4, and returns an **extractive**
answer assembled only from retrieved sentences plus a `sources` list containing
each document's title and URL. No LLM or API key is consulted
(`used_llm: false`, `used_llm_key: false`). If the index or embedding model is
unavailable, the same KB is searched with a deterministic keyword scorer
(`retrieval: "keyword"`). Real build metadata and a smoke-test score are in
`reports/metrics/advisory.json`.
