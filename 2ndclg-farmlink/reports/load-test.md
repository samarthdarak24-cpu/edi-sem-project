# Load test report — real run

**Status:** executed on 2026-11-29. Figures below come from
`reports/load/locust_stats.csv`, produced by the command recorded here.
No value is estimated.

## Run parameters

| Field | Value |
|---|---|
| Tool | Locust 2.47.0 |
| Scenario file | `tests/load/locustfile.py` |
| Command | `python -m locust -f tests/load/locustfile.py --headless -u 20 -r 5 -t 60s --host http://localhost:8080 --csv=reports/load/locust --only-summary` |
| Concurrent users (`-u`) | 20 |
| Spawn rate (`-r`) | 5/s |
| Duration | 60 s |
| Target host | `http://localhost:8080` (nginx gateway → FastAPI) |
| Runner | single local process, Windows host, Docker Desktop stack |

**These 20 users are synthetic Locust workers, not real farmers or buyers.**
No real-user traffic was measured.

## Aggregate results

| Field | Value |
|---|---|
| Requests | 476 |
| Failures | 63 |
| Error rate | 13.24 % |
| Throughput | 8.78 req/s |
| p50 latency | 15 ms |
| p95 latency | 94 ms |
| p99 latency | 240 ms |

## Worst endpoints by p95

| Endpoint | Requests | p95 (ms) |
|---|---:|---:|
| `POST /api/auth/login` | 90 | 550 |
| `POST /api/auth/login (farmer)` | 53 | 290 |
| `POST /api/listings (create)` | 52 | 220 |
| `GET /api/listings?crop,district` | 15 | 170 |
| `POST /api/assistant/message` | 53 | 130 |

Login dominates the tail because it is the only endpoint doing Argon2
verification, which is intentionally expensive.

## Failure breakdown (all 63)

| Occurrences | Cause |
|---:|---|
| 6 | `POST /api/auth/login` → 429 (login rate limit, 5/min per IP) |
| 2 | `POST /api/auth/login (farmer)` → 429 (same limiter) |
| 34 | `POST /api/listings` → 401 (token never obtained because the login was throttled) |
| 16 | `POST /api/assistant/message` → 401 (same cascade) |
| 3 | `POST /api/rfqs` → 401 (same cascade) |
| 2 | `POST /api/rfqs/{id}/quotes` → 401 (same cascade) |

## Interpretation — read before quoting any number

The 13.24 % error rate is **not** a capacity finding. 57 of the 63 failures are
401s caused by the 8 throttled logins: once `POST /api/auth/login` returns 429
the user has no token, so every later write fails authorisation. The rate
limiter is a deliberate security control (X-07), and a load test that hammers
login from one IP is expected to trip it.

Underneath that, the endpoints that do not require a fresh login stayed fast:
`GET /api/health` p95 = 50 ms, `GET /api/ledger/verify` p95 = 35 ms,
`POST /api/rfqs/{id}/accept` p95 = 35 ms.

A meaningful capacity test needs either (a) pre-issued tokens reused across
workers, or (b) the limiter relaxed in a dedicated load-test profile. Neither
was done, so **no capacity ceiling is claimed** — only the latency figures above
at 20 synthetic users.
