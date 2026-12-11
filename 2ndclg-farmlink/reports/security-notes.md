# Security notes — implemented controls and what was NOT verified

This file describes controls that are present in the repository. It is a code
review note, **not** a penetration-test result.

## Implemented in code

| Control | Where | What it does |
|---|---|---|
| Password hashing (argon2id via `argon2-cffi`) | `backend/app/security.py` (`PasswordHasher`, `hash_password`, `verify_password`) | Passwords are stored as argon2 hashes; plain passwords are never persisted. |
| JWT authentication (HS256) | `backend/app/security.py` (`make_token`, `decode_token`, `current_user`) | Short-lived bearer tokens (`JWT_EXPIRE_MIN`, default 30 min) carrying `sub` and `role`. |
| Role-based access control (RBAC) | `backend/app/security.py::require`, used across `backend/app/modules/*` | Endpoint-level role checks (FARMER/FPO/BUYER/ADMIN); e.g. admin cannot self-register. |
| Rate limiting | `backend/app/limiting.py` + `@limiter.limit("5/minute")` on login; `nginx/nginx.conf` `limit_req_zone ... rate=20r/s` with `burst=40` | Per-IP throttling at the application and gateway layers. |
| CORS allow-list | `backend/app/config.py::cors_origins`, `backend/app/main.py` `CORSMiddleware` | Only configured origins are allowed; credentials allowed for those origins. |
| Upload checks | `backend/app/modules/quality.py::grade_image` | MIME allow-list `image/jpeg`, `image/png`, `image/webp`; reads at most 5 MB + 1 byte and rejects larger bodies with 413. |
| Field encryption at rest | `backend/app/security.py::encrypt_field` (AES-GCM) + `phone_lookup` (HMAC-SHA256) | Phone numbers are encrypted; a keyed lookup hash supports login without plaintext indexing. |
| DPDP-style consent and erasure | `backend/app/modules/auth.py` (`/auth/register` consents, `/me/data-export`, `DELETE /me`) | Consent records, data export, anonymisation with a ledger entry. |
| Security response headers | `backend/app/main.py` middleware + `nginx/nginx.conf` | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and (at the gateway) a `Content-Security-Policy`. HSTS is sent only over HTTPS. |
| Production TLS profile | `nginx/nginx.conf` + `tests/security/nginx/prod-https.conf` | Opt-in `listen 443 ssl` server with `ssl_protocols TLSv1.3` and HSTS; dev port 8080 is untouched. See `docs/security-scan.md`. |
| Tamper-evident ledger | `backend/app/services/ledger.py` | SHA-256 hash chain with `/api/ledger/verify`. |

## Verified in this handoff (2026-11-29)

- **OWASP ZAP 2.17.0 baseline was run** against `http://localhost:8080`:
  `FAIL-NEW: 0`, `WARN-NEW: 3`, `PASS: 51`; no high/critical alerts. Reports:
  `tests/security/zap-baseline.json` and `tests/security/zap-baseline.html`.
  Three medium/low warnings are accepted (CSP wildcards/`unsafe-inline`,
  missing SRI on Google Fonts, Unix timestamp disclosure) with rationale and
  follow-ups in `docs/security-scan.md`.
- `pip-audit -r backend/requirements.txt`: 62 resolved packages, **0
  vulnerabilities**. `npm audit`: 0 critical, 3 high (all fixable).
- `pip-audit -r ml-service/requirements.txt`: **1 unique critical** advisory
  (transformers 4.46.3, CVE-2026-5241, fixed in 5.5.0; highest fix across the
  report is 5.10.0). The pin is out of scope for this handoff; the exact
  recommended change is in `docs/security-scan.md`, so X-10 is not fully
  complete.
- TLS 1.3 handshake succeeded and TLS 1.2 was rejected (alert 70) in a
  throwaway container using `tests/security/nginx/prod-https.conf`;
  `nginx -t` passes for both dev and production configs.
- Header, CORS allow-list, Pydantic 422 responses and parameterised-query
  evidence: `docs/security-scan.md`.

## Explicitly NOT verified / NOT implemented

- No third-party penetration test or SAST scan is included; the ZAP baseline is
  passive/unauthenticated only.
- The production TLS profile is provided and syntax/handshake verified, but it
  is not enabled in the default `docker-compose.yml` (that file is outside this
  handoff's ownership). The compose override needed to publish 443 and mount
  certificates is specified in `docs/security-scan.md`.
- AES-256-at-rest and 99.9% availability remain report targets, not
  independently verified deployments here.
- `/api/notifications` has a model but no exposed route yet (see the Postman
  collection, which accepts 404 as the current state).
- Rate-limit and RBAC behaviour is covered by backend pytest, but these tests
  were not run as part of this security handoff.

## To complete the remaining security evidence

1. Bump `transformers` in `ml-service/requirements.txt` to `>=5.10.0` (and
   `torch`/`torchvision` in lockstep), then re-run pip-audit.
2. Run `npm audit fix` at the repo root and re-run `npm audit`.
3. Enable the production TLS profile with real certificates using the compose
   override in `docs/security-scan.md` and re-run `openssl s_client -tls1_3`
   against the real hostname.
4. Run `pytest` in `backend/` (with the test Postgres from `ci.yml`).
5. Address or formally accept the three ZAP warnings, with owners.
