# Raspberry Pi 4 grader (Q-05)

`pi_grader.py` captures a frame with Picamera2, runs the INT8 TFLite model, and
publishes the grade to `kisannexus/<FPO>/<DEVICE>/grade` over MQTT/TLS with a
client certificate. The backend listener (`backend/app/modules/iot.py`) stores
the reading and alerts on `abs(drift_pct) > 5` or temperature outside 2-8 C.

## 1. Install

```sh
sudo apt-get update && sudo apt-get install -y python3-venv libcap-dev
python3 -m venv ~/.venvs/pi-grader
source ~/.venvs/pi-grader/bin/activate
pip install -r iot/requirements.txt
```

Enable the camera (`sudo raspi-config` -> Interface Options -> Camera) and copy
`quality_int8.tflite` from `ml-service/models/` onto the Pi.

## 2. Certificates

See `iot/certs/README.md` for the OpenSSL commands (CA, broker cert, and one
client cert per device). Never commit `*.key` or `*.crt` files.

## 3. Run

```sh
python3 iot/pi_grader.py \
  --model quality_int8.tflite \
  --broker mqtt.example.com --port 8883 \
  --ca-certs certs/ca.crt \
  --client-cert certs/client.crt --client-key certs/client.key \
  --fpo fpo-123 --device pi-001 --interval 5
```

All flags also accept environment variables (`MQTT_BROKER`, `MQTT_PORT`,
`MQTT_CA_CERT`, `MQTT_CLIENT_CERT`, `MQTT_CLIENT_KEY`, `FPO_ID`, `DEVICE_ID`,
`MODEL_PATH`, optional `MQTT_USER`/`MQTT_PASSWORD`). Without `--image` the
script uses the camera continuously; `--image photo.jpg` grades a single file
and exits, which is useful for a bench test without a camera. `--insecure`
skips TLS certificates and is for local testing only.

## 4. Payload and drift definition

```json
{"grade": "A+", "confidence": 0.93, "drift_pct": 0.0,
 "ts": 1764400000.0, "device_id": "pi-001", "fpo_id": "fpo-123",
 "model_version": "quality_int8-v1"}
```

`drift_pct = 100 * (current_confidence - rolling_mean_confidence_for_this_grade)
/ rolling_mean_confidence_for_this_grade`, using the previous 20 readings of the
same grade; it is `0.0` until a baseline exists. This is a *model confidence*
drift signal, not a measured weight or produce-quality difference. The input
transform (160x160 resize, ImageNet normalisation) matches
`ml-service/training/train_quality.py`, and INT8 input quantisation is applied
using the scale/zero-point recorded in the TFLite model.

## 5. Broker (Mosquitto)

```
listener 8883
cafile /etc/mosquitto/certs/ca.crt
certfile /etc/mosquitto/certs/broker.crt
keyfile /etc/mosquitto/certs/broker.key
require_certificate true
use_identity_as_username true
allow_anonymous false
```

Restart the backend listener with `python -m app.modules.iot --listen` (from
`backend/`). Development without hardware: phone photo -> `POST
/api/quality/grade-image` uses the same model class order and grades.
