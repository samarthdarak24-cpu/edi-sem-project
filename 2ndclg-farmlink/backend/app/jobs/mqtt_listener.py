"""MQTT cold-chain bridge: subscribes to cold-chain/+ and posts readings to the API.

Runs with `python -m app.jobs.mqtt_listener`. When paho-mqtt is not installed
or MQTT is not configured, it logs and exits cleanly instead of failing.
"""
import json
import logging

import httpx

from ..config import settings

logger = logging.getLogger("kisannexus.iot")

try:
    import paho.mqtt.client as mqtt
except ImportError:  # pragma: no cover - depends on runtime environment
    mqtt = None


TOPIC = "cold-chain/+"


def on_message(client, userdata, msg) -> None:
    try:
        payload = json.loads(msg.payload.decode("utf-8"))
        order_id = payload.get("order_id") or msg.topic.rsplit("/", 1)[-1]
        temp_c = float(payload["temp_c"])
        with httpx.Client(timeout=5.0) as http:
            response = http.post(
                f"{settings.backend_api_url}/api/iot/readings",
                json={"order_id": order_id, "temp_c": temp_c},
                headers={"X-IOT-Token": settings.iot_ingest_token},
            )
            response.raise_for_status()
        logger.info("forwarded cold-chain reading for order %s", order_id)
    except Exception as exc:
        logger.warning("could not forward cold-chain reading: %s", exc)


def main() -> None:
    if mqtt is None:
        logger.warning("paho-mqtt is not installed; MQTT cold-chain listener disabled")
        return
    if not settings.mqtt_host:
        logger.info("MQTT host not configured; cold-chain listener disabled")
        return

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    if settings.mqtt_user:
        client.username_pw_set(settings.mqtt_user, settings.mqtt_password)
    client.tls_set(ca_certs=settings.mqtt_tls_ca or None)
    client.on_message = on_message
    client.connect(settings.mqtt_host, settings.mqtt_port, keepalive=60)
    client.subscribe(TOPIC)
    logger.info("subscribed to %s over TLS at %s", TOPIC, settings.mqtt_host)
    client.loop_forever()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    main()
