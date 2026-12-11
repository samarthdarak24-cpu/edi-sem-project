# MQTT/TLS client certificates (Q-05)

Generate a CA, a broker certificate, and one client certificate per Raspberry
Pi. Run these commands on an offline provisioning machine and copy only the
files each device needs. **Never commit private keys or certificates.**

```sh
mkdir -p certs && cd certs

# 1. Certificate authority
openssl genrsa -out ca.key 4096
openssl req -x509 -new -nodes -key ca.key -sha256 -days 825 \
  -out ca.crt -subj "/CN=KisanNexus MQTT CA"

# 2. Broker certificate (CN must match the hostname the Pi dials)
openssl genrsa -out broker.key 2048
openssl req -new -key broker.key -out broker.csr \
  -subj "/CN=mqtt.example.com"
openssl x509 -req -in broker.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out broker.crt -days 825 -sha256

# 3. One client cert per device; CN becomes the MQTT username with
#    use_identity_as_username true, so keep it equal to DEVICE_ID.
openssl genrsa -out pi-001.key 2048
openssl req -new -key pi-001.key -out pi-001.csr \
  -subj "/CN=pi-001"
openssl x509 -req -in pi-001.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out pi-001.crt -days 365 -sha256

chmod 600 *.key
```

Copy `ca.crt`, `pi-001.crt`, `pi-001.key` to the Pi's `certs/` directory. Copy
`ca.crt`, `broker.crt`, `broker.key` to the broker (Mosquitto config in
`iot/README.md`). Revoke a lost device cert by regenerating the CA CRL and
adding `crlfile` to the Mosquitto listener.
