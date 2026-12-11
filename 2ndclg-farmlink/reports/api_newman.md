# API contract run (newman) — T-02

Command actually executed:

```
newman run tests/postman/farmlink.postman_collection.json \
  --env-var base_url=http://localhost:8080
```

Result (run on 2026-11-29 against the docker stack behind nginx):

| Metric | Value |
|---|---|
| iterations | 1 |
| requests | 13 |
| test-scripts | 13 |
| assertions | 13 |
| **failures** | **0** |
| total run duration | 2.3 s |
| average response time | 78 ms (min 15 ms, max 212 ms) |

Requests covered: register farmer, register buyer, login farmer, login buyer,
login seeded admin, create listing, search listings, admin-verify buyer,
create RFQ, submit quote, accept quote -> order, `GET /api/ledger/verify`,
`GET /api/notifications`.

## Two fixes were required to get a green run

1. **Missing admin verification step.** The buyer could not create an RFQ
   (`403 Buyer not verified`) because `POST /api/auth/register` deliberately
   creates buyers as unverified (M-01). The collection was wrong, not the API.
   Added `Login admin (seeded demo)` and `Verify buyer (admin)` steps, so the
   run now exercises the real verification flow instead of bypassing it.
2. **Stale notifications assertion.** The request was named
   "List notifications (endpoint not yet implemented)" and accepted either 200
   or 404. `GET /api/notifications` is implemented, so the assertion is now a
   strict 200 + array check.

The admin account cannot be self-registered (`403 Admin accounts cannot be
self-registered`), so the run requires `python -m seed_demo_data` to have been
executed once. That seed also sets `is_verified=True` on the demo users.
