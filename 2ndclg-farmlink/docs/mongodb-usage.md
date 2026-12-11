# MongoDB, chat logs and IoT telemetry (D-02)

**Scope of this note:** derived by reading the repository; **no database was
queried**. Counts below are what the code references, not measured live data.

## Is MongoDB actively used?

Partially, and only by the **FastAPI backend** — not by the Express/Prisma
Node stack and not by the ML service.

- `docker-compose.yml` defines a `mongo:7` service with a `mongodata` volume
  (lines 19–22, 115), so the container is started by `docker compose up`.
- `backend/app/config.py` sets `mongo_url = "mongodb://mongo:27017"` and
  `mongo_db = "kisannexus"`.
- `backend/requirements.txt` includes `pymongo` and `mongomock` (test double).
- `server/` (Express/Prisma) has **no MongoDB references**; its
  `prisma/schema.prisma` declares `provider = "sqlite"`, `url = "file:./dev.db"`.
  The Node demo therefore does not use MongoDB.
- The ML service has no Mongo client; it exposes HTTP endpoints only.

## Collections and counts

| Database | Collection | Referenced by | Live document count |
|---|---|---|---|
| `kisannexus` | `chat_logs` | `backend/app/clients/mongo_client.py` → `get_collection()` | **NOT MEASURED** — no live query was run |

**Referenced collections: 1. Measured document counts: none.** No other
collection name appears in the code that was read. Do not infer a populated
database from the existence of the Compose service: the client degrades
gracefully when the driver or server is unavailable.

## Consent gating for chat logs

`backend/app/modules/assistant.py`:

- `CHAT_LOG_PURPOSE = "chat_logs"`.
- `has_consent(db, user_id, purpose)` selects the **most recent** row in the
  Postgres `consents` table (`backend/app/models.py`, table `consents`) for that
  user and purpose, ordered by `at` descending, and returns `True` only when
  `granted is True`. No row, or a revoked row, means no consent.
- `POST /api/assistant/log` is gated: without that consent row it raises
  `HTTPException(403, "Consent for chat_logs is required")` and nothing is
  written to MongoDB.
- With consent, it inserts one document:
  `{user_id, text, intent, reply, at}` (UTC ISO timestamp) via
  `insert_chat_log()`. The response is
  `{"status": "logged", "persisted": <bool>}` — `persisted: false` means Mongo
  was unavailable and the log was **not** stored.
- `DELETE /api/assistant/log` calls `delete_chat_logs(user["sub"])`, which runs
  `delete_many({"user_id": user_id})` and returns the deleted count. A user can
  erase their own logs without a separate approval step.
- `POST /api/assistant/message` (the chat itself) is **not** gated and always
  writes an `AIDecision` row to Postgres with the input/output and model version.
  That audit record is separate from the optional Mongo chat log.
- Consent can be granted or revoked at runtime via
  `POST /api/me/share` (`backend/app/modules/auth.py`); revoking updates the
  latest `Consent` row and closes the write path again.

`backend/tests/test_governance.py` exercises the gate
(`test_chat_log_requires_consent`), the export of `fpo_sharing` consent and
deletion by owner (`test_chat_log_can_be_deleted_by_owner`). Those tests check
the **gate and the code path**; the comment in the test explicitly notes Mongo
may or may not be reachable in a test environment, so they do not prove a log
was persisted.

## IoT telemetry is not stored in MongoDB

Grade readings go to **Postgres**, not Mongo:

- `backend/app/models.py` defines `QualityReading` (`quality_readings`) and
  `cold_chain_readings` tables.
- `docs/iot-and-advisory.md` §Q-06 describes `backend/app/modules/iot.py`:
  `store_grade_reading()` inserts a `QualityReading`, publishes the event to
  Redis channel `kisannexus/grades` (best effort), and creates drift/cold-chain
  notifications. `POST /api/iot/grade-readings` mirrors the MQTT path behind the
  shared IoT token.
- The Pi publisher (`iot/pi_grader.py`) sends to MQTT topic
  `kisannexus/<fpo>/<device>/grade` with TLS; no Mongo topic or collection is
  involved.
- `ml-service/tests/test_advisory_iot.py` verifies the DB insert and alert with a
  temporary SQLite `DATABASE_URL` — again Postgres/SQLAlchemy-shaped storage,
  not MongoDB.

## Honest limitations

1. No count, retention figure or uptime claim is made for `chat_logs`.
2. MongoDB is optional at runtime: missing `pymongo` or an unreachable server
   disables storage without failing the assistant request (`persisted: false`).
3. The hash-chain ledger is Postgres (`ledger_entries`, `/api/ledger/verify`),
   not MongoDB.
4. To measure real counts later, connect to the `mongo` service and run a
   `countDocuments()` on `kisannexus.chat_logs`; record the date and the exact
   command alongside the result. Until then, treat counts as unknown.
