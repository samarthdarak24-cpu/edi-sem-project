# Load testing (Locust)

This directory contains a Locust scenario for the FastAPI backend. It was added
as a **runnable harness**, not as evidence of a completed run. No load test was
executed when this file was created, and no p95 or error-rate figures are
claimed here.

## Prerequisites

- Backend running at the target host (e.g. `http://localhost:8080`) with demo
  data seeded (`make seed`).
- Locust installed locally: `pip install locust`. Installation is intentionally
  not performed by this handoff.
- Demo phones/passwords: default `9000000101` (farmer), `9000000103` (buyer),
  `password123`. Override with `DEMO_FARMER_PHONE`, `DEMO_BUYER_PHONE`,
  `DEMO_PASSWORD`, `LOAD_CROP`, `LOAD_DISTRICT`.

## Run

Interactive web UI:

```sh
locust -f tests/load/locustfile.py --host http://localhost:8080
# open http://localhost:8089
```

Headless (example with a modest, explicitly chosen concurrency):

```sh
mkdir -p reports/load
locust -f tests/load/locustfile.py --headless \
  --host http://localhost:8080 -u 100 -r 10 -t 5m \
  --csv=reports/load/locust --html=reports/load/locust.html
```

## Recording results honestly

1. Record the **actual** `--users` (`-u`) and spawn rate (`-r`) used, plus
   duration, host, commit and timestamp. If 10,000 users were not tested, say
   "tested N users" — do not extrapolate to 10,000 in the report.
2. From the HTML report or `*_stats.csv`, copy the **p95 response time** and
   **error percentage** per endpoint, plus the aggregate row.
3. Note that login is rate-limited (5/minute per client IP in the backend and
   20 r/s at nginx). High-concurrency login traffic can produce 429s that are
   a rate-limit effect, not an application failure; report them separately.
4. Paste the numbers into `reports/load-test.md`, replacing its
   `n = 0 (not yet run)` placeholder, and attach the CSV/HTML artifacts.
5. For a genuine 10,000-user target, use distributed Locust workers (or a cloud
   runner) and record the worker count and total users actually spawned.

## Flows covered

- `BrowseUser`: public health + listing search.
- `FarmerUser`: login, listing search, listing creation (fair-price path),
  assistant message.
- `BuyerUser`: login, listing search, RFQ -> quote -> accept order, ledger
  verification.

All requests use named endpoints so results aggregate cleanly in the report.
