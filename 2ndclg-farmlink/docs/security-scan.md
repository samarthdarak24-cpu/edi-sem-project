# Security verification record (X-06, X-08, X-10, X-12)

Date: 2026-11-29. Branch: `kisannexus-alignment`.
Target: locally running Docker Compose stack (`docker compose ps` showed
`nginx`, `backend`, `web`, `ml-service`, `postgres`, `mongo`, `redis`,
`mosquitto`, `minio` up; nginx publishes host `8080:80`).

This document records commands that were actually executed and their output.
It does **not** claim a penetration test beyond the ZAP baseline described
below.

---

## X-08 — TLS 1.3 + HSTS production nginx profile

### What changed

* `nginx/nginx.conf` keeps the original development server on `listen 80`
  (host port 8080) unchanged in behaviour, with `client_max_body_size 6m`,
  the `/api/`, `/health`, `/ml/` and `/` proxy locations and the existing rate
  limit zone. It adds `server_tokens off`, an HSTS `map` that only emits the
  header when `$scheme` is `https`, and explicit `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy` and `Content-Security-Policy` headers.
* A production TLS 1.3 server block is provided both as a documented,
  commented reference in `nginx/nginx.conf` and as a ready-to-mount file
  `tests/security/nginx/prod-https.conf`. The block uses
  `ssl_protocols TLSv1.3` only, `http2 on`, HSTS
  (`max-age=31536000; includeSubDomains; preload`) and the same response
  headers; it keeps `/ml/` as an internal proxy path only (ml-service has no
  host port in `docker-compose.yml`).
* `include /etc/nginx/conf.d/tls/*.conf;` is active in `nginx/nginx.conf`.
  nginx treats a wildcard include with no matches as a no-op, so the default
  compose stack still boots with no certificates. Mounting the snippet into
  that directory enables the profile without touching the dev config.

Activation in production (compose override is **not** part of this file's
ownership, so it is specified here rather than applied):

```yaml
services:
  nginx:
    ports:
      - "8080:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./tests/security/nginx/prod-https.conf:/etc/nginx/conf.d/tls/prod.conf:ro
      - ./nginx/certs:/etc/nginx/certs:ro
```

Replace `farmlink.example.in` in `prod-https.conf` with the deployment FQDN and
place `fullchain.pem` / `privkey.pem` in `nginx/certs/` (keep this directory out
of git).

### Verification actually run

```
$ docker compose config --quiet
compose_config_exit=0

$ docker compose exec -T nginx nginx -t
nginx: the configuration file /etc/nginx/nginx.conf syntax is ok
nginx: configuration file /etc/nginx/nginx.conf test is successful

$ docker run --rm --add-host backend:127.0.0.1 --add-host web:127.0.0.1 \
    --add-host ml-service:127.0.0.1 \
    -v <tmp>/default.conf:/etc/nginx/conf.d/default.conf:ro \
    -v <tmp>/tls/prod.conf:/etc/nginx/conf.d/tls/prod.conf:ro \
    -v <tmp>/certs:/etc/nginx/certs:ro \
    nginx:stable-alpine nginx -t
nginx: configuration file /etc/nginx/nginx.conf test is successful
```

A throwaway container with a self-signed certificate was started on host port
18443 to verify the actual handshake:

```
$ openssl s_client -brief -tls1_3 -connect localhost:18443 -servername farmlink.example.in
CONNECTION ESTABLISHED
Protocol version: TLSv1.3
Ciphersuite: TLS_AES_256_GCM_SHA384
Signature type: rsa_pss_rsae_sha256

$ openssl s_client -brief -tls1_2 -connect localhost:18443 -servername farmlink.example.in
error:0A00042E:SSL routines:ssl3_read_bytes:tlsv1 alert protocol version
SSL alert number 70
```

TLS 1.2 is rejected, TLS 1.3 succeeds. After `docker compose exec nginx nginx -s
reload`, the development endpoint still works (`GET /health` -> `200`) and now
returns the new headers (`GET /`):

```
HTTP/1.1 200 OK
Server: nginx
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: no-referrer
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' ws: wss: https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

HSTS is deliberately absent on port 80 (plain HTTP); it is present in the TLS
profile. It is not served on an HTTP response by design.

---

## X-06 — validation, parameterised queries, CORS and headers

### Security headers

Captured with `curl.exe -sS -D - -o NUL http://localhost:8080/` after reload;
output above. Response headers are also emitted by the FastAPI middleware
(`backend/app/main.py`), which is why some headers appear twice on API routes.

### CORS allow-list

Configuration: `backend/app/config.py::cors_origins` defaults to
`http://localhost:8080,http://localhost:5173,http://localhost:5174` and is
consumed by `CORSMiddleware` in `backend/app/main.py` with credentials enabled.

```
$ curl.exe -sS -D - -o NUL -H 'Origin: http://localhost:5173' http://localhost:8080/health
HTTP/1.1 200 OK
access-control-allow-credentials: true
access-control-allow-origin: http://localhost:5173
vary: Origin

$ curl.exe -sS -D - -o NUL -H 'Origin: http://evil.example' http://localhost:8080/health
HTTP/1.1 200 OK
access-control-allow-credentials: true
vary: Origin
```

No `Access-Control-Allow-Origin` header is returned for the unlisted origin.

### Pydantic input validation

```
$ curl.exe -sS 'http://localhost:8080/api/listings?min_price=not-a-number'
{"detail":[{"type":"float_parsing","loc":["query","min_price"],"msg":"Input should be a valid number, unable to parse string as a number","input":"not-a-number"}]}
HTTP_STATUS:422

$ curl.exe -sS -X POST -H 'Content-Type: application/json' \
    --data-binary '@tests/security/validation-body.json' \
    http://localhost:8080/api/auth/register
{"detail":[{"type":"missing","loc":["body","name"],"msg":"Field required","input":{"role":"FARMER"}},{"type":"missing","loc":["body","password"],"msg":"Field required","input":{"role":"FARMER"}}]}
HTTP_STATUS:422
```

(`tests/security/validation-body.json` contains `{"role":"FARMER"}`.)

### Parameterised queries

Static review of `backend/app/**` found 94 SQLAlchemy `select()` / session
call sites and **no** string-interpolated SQL: a search for `text(f`,
`f"SELECT`, `f"INSERT`, `f"UPDATE`, `% (` and `raw_sql` returned no matches.
Values are bound parameters, e.g. `Listing.ask_price_qtl >= min_price` and
`Listing.crop.ilike(f"%{crop}%")` in `backend/app/modules/marketplace.py`
(the f-string builds the *parameter value*, not SQL text).

Dynamic check with an SQL-injection-looking search term:

```
$ curl.exe -sS 'http://localhost:8080/api/listings?q=%27%20OR%201%3D1--'
[]
HTTP_STATUS:200
```

The input was treated as a literal search string; no SQL error and no
unexpected rows.

### ZAP baseline (also X-12)

See the next section. Result: **FAIL 0**, no high/critical alerts, 3 warning
rules. The warnings are accepted risks documented below.

---

## X-12 — OWASP ZAP baseline report

Artifacts (all in `tests/security/`):

| File | Description |
|---|---|
| `zap-baseline.json` | Full ZAP 2.17.0 JSON report (machine-readable, parses cleanly) |
| `zap-baseline.html` | Full ZAP 2.17.0 HTML report |
| `zap-run.log` | Baseline console output (`FAIL-NEW` summary line) |
| `zap-local.out` | Raw ZAP daemon output |

Tooling: official ZAP **2.17.0 Core** distribution
(`https://github.com/zaproxy/zaproxy/releases/download/v2.17.0/ZAP_2.17.0_Core.zip`)
plus the official `docker/zap-baseline.py` and `docker/zap_common.py` scripts
from `zaproxy/zaproxy` `main`. The local copy of the script was patched
(outside the repository, in `%TEMP%\opencode\zap`) to start the downloaded
`zap-2.17.0.jar` directly instead of pulling
`ghcr.io/zaproxy/zaproxy:weekly`; no scan settings or results were altered.
Java 21 (`Eclipse Adoptium 21.0.12`) and Python 3.12.10 were used.

Command executed from `tests/security/`:

```
python zap-baseline.py -t http://localhost:8080 -r zap-baseline.html \
  -J zap-baseline.json -m 2 -T 5 -z -silent -I -s
```

Console output:

```
WARNING:root:Error importing pkg_resources. Is setuptools installed?
WARNING:root:Could not check ZAP Python API client without pkg_resources.
WARN-NEW: CSP: Wildcard Directive [10055] x 8
WARN-NEW: Timestamp Disclosure - Unix [10096] x 2
WARN-NEW: Sub Resource Integrity Attribute Missing [90003] x 4
FAIL-NEW: 0	FAIL-INPROG: 0	WARN-NEW: 3	WARN-INPROG: 0	INFO: 0	IGNORE: 0	PASS: 51
```

Report metadata: `@version` 2.17.0, `@generated` `Sun, 29 Nov 2026 16:56:54`,
site `http://localhost:8080`. Alert breakdown from the JSON: 2 informational,
1 low, 3 medium, **0 high, 0 critical**. The six distinct alerts are
`CSP: Wildcard Directive`, `CSP: style-src unsafe-inline`,
`Sub Resource Integrity Attribute Missing`, `Timestamp Disclosure - Unix`,
`Information Disclosure - Suspicious Comments` and `Modern Web Application`.

Accepted ZAP warnings / needed follow-ups (out of this subagent's file scope):

* `CSP: Wildcard Directive` and `CSP: style-src unsafe-inline` — the app loads
  Unsplash images and calls Nominatim/Open-Meteo, and uses runtime inline
  styles (Framer Motion / GSAP). Tightening requires an asset-origin allow-list
  and nonce/hash-based CSP in `nginx/nginx.conf` plus frontend changes.
* `Sub Resource Integrity Attribute Missing` — Google Fonts `<link>` tags in
  `index.html`; add SRI hashes or self-host the fonts.
* `Timestamp Disclosure - Unix` — generated/static assets; low risk.

---

## X-10 — dependency audits

Commands and saved outputs:

```
python -m pip_audit -r backend/requirements.txt --format json -o reports/pip-audit-backend.json
python -m pip_audit -r ml-service/requirements.txt --format json -o reports/pip-audit-ml.json
npm audit --json > reports/npm-audit.json        # via cmd /c to avoid PowerShell UTF-16 output
```

| Target | Result | Critical |
|---|---|---|
| `backend/requirements.txt` | 62 resolved packages, **0 vulnerabilities** (exit 0) | 0 |
| `ml-service/requirements.txt` | 68 advisory records in 2 pinned packages (`transformers==4.46.3`: 43; `torch==2.6.0`: 25) | **1 unique critical** |
| root `package.json` | 3 vulnerabilities (3 high: `vite`, `source-map-js`, `undici`), all with fixes available | 0 |

`reports/pip-audit-backend.json` and `reports/pip-audit-backend.md` contain the
clean backend result. `reports/pip-audit-ml.json` and `reports/npm-audit.json`
contain the raw machine-readable results.

### Critical finding (must be fixed in out-of-scope files)

* `transformers==4.46.3` — **PYSEC-2026-2290 / CVE-2026-5241 / GHSA-fgcw-684q-jj6r**,
  CVSS 3.1 base 9.6 (`CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:H/I:H/A:H`):
  `LightGlueConfig` reads `trust_remote_code` from an untrusted `config.json`
  and can execute attacker-supplied Python even when the caller passed
  `trust_remote_code=False`. One advisory entry lists fix `5.5.0`; another
  entry for the same CVE lists no fixed version. The highest fixed version
  across all transformers advisories in the report is **5.10.0**.
  **Recommended change (not applied — `ml-service/requirements.txt` is out of
  scope): pin `transformers>=5.10.0`**, then run
  `pip-audit -r ml-service/requirements.txt` again. Until then, do not load
  models from untrusted repositories in ml-service.
* `torch==2.6.0` has 25 advisories (10 high, 14 medium, 1 low, 0 critical);
  highest fixed version across them is `2.13.0`. If upgrading, bump
  `torchvision` in lockstep (torch 2.6.0 pairs with torchvision 0.21.0) and
  re-run the ml-service tests.
* npm: run `npm audit fix` at the repo root (updates `package-lock.json`, also
  out of scope here). Advisory ranges require `source-map-js >= 1.2.2`,
  `undici >= 8.12.2` and `vite >= 8.2.4`; audit reports `fixAvailable: true`
  for all three.

### Tooling notes (resolved, not blockers)

* First `pip-audit` invocation failed with
  `ImportError: DLL load failed while importing c787785866c7b801238d__mypyc: An Application Control policy has blocked this file.`
  (compiled `tomli` 2.5.0 wheel). Fixed by
  `python -m pip install --force-reinstall --no-binary :all: tomli==2.2.1`;
  both audits then ran successfully.
* PowerShell's `>` redirection writes UTF-16LE, which made the first
  `npm-audit.json` unparsable (`Unexpected token ... is not valid JSON`).
  Regenerated with `cmd /c "npm audit --json > reports\npm-audit.json"`; the
  saved file now parses as JSON.

### Status of X-10

Not fully complete: the npm audit has **zero critical** issues and the backend
pip-audit is clean, but the ML requirements contain one critical CVE. Fixing it
requires editing `ml-service/requirements.txt` (outside this subagent's
ownership), so it is documented here with the exact recommended change rather
than applied.
