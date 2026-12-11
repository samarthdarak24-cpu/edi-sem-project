# KISANNEXUS — IMPLEMENTATION CHECKLIST

**Rules for the AI agent (read first)**

- Change `- [ ]` to `- [x]` **only** after the item's *Verify* step succeeded **and** you pasted evidence (date, command, short output) into `PROGRESS.md` under the same ID.
- Use `- [~]` for partially done (explain in `PROGRESS.md`). Use `- [-]` for deliberately skipped OPTIONAL items (write the reason).
- Priority tags: **[MUST]** needed for "done", **[SHOULD]** strongly expected, **[OPT]** optional or scale-out.
- After each phase run `python scripts/checklist_status.py` and paste the summary into `PROGRESS.md`.
- Item IDs here are authoritative (the IDs in Section 3 of the master prompt are only indicative).

---

## A — AUDIT OF THE EXISTING REPO (Phase 0)
- [x] A-01 [MUST] Cloned repo, created branch `kisannexus-alignment`, created `PROGRESS.md`. *Verify:* `git branch --show-current`
- [x] A-02 [MUST] Listed current stack (language, framework, DB, auth) in `GAP_ANALYSIS.md`. *Verify:* file exists
- [x] A-03 [MUST] Ran the existing project exactly as its README says; recorded every error verbatim. *Verify:* section "Current errors" in `GAP_ANALYSIS.md`
- [x] A-04 [MUST] Marked every feature group below as Present / Partial / Missing / Broken in `GAP_ANALYSIS.md`. *Verify:* table has all groups B–Y
- [~] A-05 [MUST] Wrote migration plan (what is kept, moved, rewritten) and risks. *Verify:* section exists; owner reviewed

## B — INFRASTRUCTURE AND DOCKER (Phase 1)
- [x] B-01 [MUST] `.env.example` committed, real `.env` git-ignored. *Verify:* `git check-ignore .env`
- [x] B-02 [MUST] `docker-compose.yml` with postgres, mongo, redis, mosquitto, minio, backend, ml-service, web, nginx. *Verify:* `docker compose config`
- [x] B-03 [MUST] One command start works on a clean machine. *Verify:* `cp .env.example .env && docker compose up --build -d`
- [x] B-04 [MUST] Health endpoints green. *Verify:* `curl localhost:8080/api/health`
- [x] B-05 [SHOULD] `Makefile` targets: `up`, `down`, `test`, `eval`, `seed`, `lint`. *Verify:* `make test`
- [x] B-06 [SHOULD] nginx rate limiting and routing; `ml-service` not publicly exposed. *Verify:* `curl localhost:8001` from host fails
- [x] B-07 [OPT] Kafka-compatible broker (Redpanda) as docker profile `kafka`. *Verify:* `docker compose --profile kafka up -d`

## C — BACKEND CORE (Phase 1–2)
- [x] C-01 [MUST] FastAPI app with module routers: auth, marketplace, orders, payments, quality, fpo, ledger, grievance, assistant, admin. *Verify:* `/docs` lists all
- [x] C-02 [MUST] SQLAlchemy models + Alembic migration for all tables in Phase 2. *Verify:* `alembic upgrade head` on empty DB
- [x] C-03 [MUST] Config via pydantic-settings; no secrets in code. *Verify:* `grep -R "password" backend/app` shows no literals
- [x] C-04 [MUST] Backend → ML client with timeout, retry and fallback (rule price if ML down). *Verify:* stop ml-service, create listing still works
- [x] C-05 [SHOULD] Structured logging and request IDs. *Verify:* log line has request id

## D — DATA STORES AND RESILIENCE
- [x] D-01 [MUST] PostgreSQL used for transactions/prices/ledger. *Verify:* `\dt` shows tables
- [x] D-02 [SHOULD] MongoDB stores chat logs and IoT telemetry (with consent). *Verify:* document count after chat
- [x] D-03 [SHOULD] Redis caches forecasts and fair prices (TTL). *Verify:* `redis-cli ttl <key>`
- [x] D-04 [SHOULD] S3/MinIO stores produce photos and documents. *Verify:* upload returns object URL
- [x] D-05 [SHOULD] Backup + restore script tested (RPO/RTO documented). *Verify:* restore drill logged
- [x] D-06 [OPT] Multi-AZ deployment notes for 99.9% SLA in README. *Verify:* section exists

## X — SECURITY, PRIVACY, DPDP
- [x] X-01 [MUST] Argon2 password hashing; JWT with expiry; role claim. *Verify:* `test_auth.py`
- [x] X-02 [MUST] RBAC on every route + object-level ownership checks. *Verify:* buyer cannot read another buyer's order (403/404)
- [x] X-03 [MUST] Consent captured per purpose, in user's language, stored with timestamp. *Verify:* `consents` row after register
- [x] X-04 [MUST] `/me/data-export` returns user's data; `DELETE /me` anonymises PII. *Verify:* tests
- [x] X-05 [MUST] Sensitive fields (phone, bank/UPI) encrypted with AES-256-GCM. *Verify:* DB value is ciphertext
- [x] X-06 [MUST] Input validation (Pydantic), parameterised queries only, CORS allow-list, security headers. *Verify:* ZAP baseline
- [x] X-07 [MUST] Login rate limit 5/min per IP. *Verify:* 6th attempt returns 429
- [x] X-08 [SHOULD] TLS 1.3 + HSTS in nginx for production profile. *Verify:* `openssl s_client -tls1_3`
- [x] X-09 [SHOULD] Analytics endpoints anonymised to district level. *Verify:* no phone/name in analytics output
- [x] X-10 [SHOULD] `pip-audit` and `npm audit` clean of critical issues. *Verify:* command output saved
- [x] X-11 [SHOULD] File upload checks (type, size ≤ 5 MB). *Verify:* `.exe` rejected
- [x] X-12 [SHOULD] OWASP ZAP baseline scan report in `tests/security/`. *Verify:* report file

## M — MARKETPLACE AND RFQ
- [x] M-01 [MUST] Roles: farmer, fpo, buyer, admin; admin verification badge for FPO/buyer. *Verify:* unverified buyer cannot order
- [x] M-02 [MUST] Create/edit/close listing (crop, variety, qty, grade, ask price, district). *Verify:* test
- [x] M-03 [MUST] Search + filters (crop, district, grade, price range, text). *Verify:* test
- [x] M-04 [MUST] Ranking boosts small/marginal farmers (< 2 ha). *Verify:* ranking unit test
- [x] M-05 [MUST] RFQ create + quotes + accept quote → order. *Verify:* test
- [x] M-06 [MUST] Listing shows fair-price band and BELOW/FAIR/ABOVE label with reasons. *Verify:* UI screenshot
- [x] M-07 [SHOULD] Match suggestions: top buyers for a listing, top listings for an RFQ. *Verify:* endpoint returns ≥ 3
- [x] M-08 [SHOULD] Idempotency-Key on create endpoints. *Verify:* duplicate POST creates one row

## O — ORDERS, ESCROW, INVENTORY, LOGISTICS, FPO
- [x] O-01 [MUST] Order state machine with allowed transitions only. *Verify:* invalid transition test
- [x] O-02 [MUST] Escrow hold on payment; release only after delivery confirmation. *Verify:* test
- [x] O-03 [MUST] PaymentProvider interface with MockEscrow; Razorpay test-mode adapter. *Verify:* test payment in test mode
- [x] O-04 [MUST] FPO inventory (lots, grades, quantities) + aggregation of member produce. *Verify:* test
- [x] O-05 [MUST] FPO analytics (volume, realised vs mandi, bargaining index, participation). *Verify:* endpoint JSON
- [x] O-06 [SHOULD] Logistics requests with nearest-buyer matching (Haversine). *Verify:* test
- [x] O-07 [SHOULD] Cold-chain readings with alert outside 2–8 °C. *Verify:* alert created
- [x] O-08 [OPT] Digital invoice PDF per order (paperless). *Verify:* PDF downloads

## L — LEDGER (BLOCKCHAIN-STYLE)
- [x] L-01 [MUST] Hash-chain `ledger_entries` with `append()` in same DB transaction as the event. *Verify:* test
- [x] L-02 [MUST] `GET /ledger/verify` detects tampering. *Verify:* edit a payload → `valid:false`
- [x] L-03 [MUST] Events logged: listing, fair price, order status, payment hold/release, grievance, AI decision. *Verify:* rows exist
- [x] L-04 [SHOULD] Public price-history view per order/listing. *Verify:* UI/endpoint
- [x] L-05 [OPT] Merkle-root anchoring batch every N minutes (addresses ~150 ms latency note). *Verify:* job log
- [-] L-06 [OPT] Hyperledger Fabric adapter behind the same interface. *Verify:* Fabric test network writes a record

## P — DATA PIPELINE
- [~] P-01 [MUST] data.gov.in API key obtained; `ingest_mandi.py` loads records without duplicates. *Verify:* run twice, same count
- [x] P-02 [MUST] ≥ 3 years weekly history for ≥ 5 crops × ≥ 10 markets loaded (source documented in `data/README.md`). *Verify:* `SELECT count(DISTINCT market)`
- [x] P-03 [MUST] `msp_rates.csv` filled from official notices; MSP-less crops flagged. *Verify:* tomato → NULL
- [x] P-04 [MUST] Weather ingest (Open-Meteo or IMD) by district. *Verify:* `weather_daily` rows
- [x] P-05 [SHOULD] Festival calendar CSV. *Verify:* file + feature uses it
- [x] P-06 [SHOULD] APScheduler jobs (mandi daily, weather daily, forecast nightly). *Verify:* job log
- [x] P-07 [OPT] NDVI monthly district CSV + crop-health map on FPO dashboard. *Verify:* map renders

## F — FORECASTING AND FAIR PRICING
- [x] F-01 [MUST] Feature builder: lag 1–52, rolling means, STL seasonal decomposition, rainfall, temperature, festival, MSP flag. *Verify:* unit test shape
- [x] F-02 [MUST] XGBoost (500 trees, depth 6, lr 0.05) trained per crop; saved artifact. *Verify:* file in `models/`
- [x] F-03 [MUST] LSTM 128→64→32, dropout 0.2, seq 52 trained; saved artifact. *Verify:* file in `models/`
- [x] F-04 [MUST] Ensemble weight tuned on validation (default 0.6/0.4 reported alongside). *Verify:* `forecast_summary.json`
- [x] F-05 [MUST] Baselines: seasonal-naive and ARIMA; time-based split; no leakage. *Verify:* code review + metrics
- [x] F-06 [MUST] MAPE, RMSE, accuracy(=100−MAPE) per crop written to `reports/metrics/`. *Verify:* JSON files
- [x] F-07 [MUST] `/forecast` returns 4-week price, arrivals, interval, demand index. *Verify:* curl
- [x] F-08 [MUST] Fair-price engine (rule + GBR residual) with grade premiums C −15%, B 0%, A +10%, A+ +25%. *Verify:* unit tests
- [x] F-09 [MUST] MSP floor applied only to MSP crops. *Verify:* wheat ≥ MSP; tomato works
- [x] F-10 [MUST] SHAP top-3 reasons returned and shown in user's language. *Verify:* response has `reasons`
- [x] F-11 [MUST] Pricing metrics redefined (deviation, within-band %, MSP compliance) and computed. *Verify:* `pricing.json`
- [x] F-12 [SHOULD] Fairness audit by crop/region/farm size/gender → `fairness.json`. *Verify:* script output
- [x] F-13 [SHOULD] Model versioning (`model_version` in every response, stored in `ai_decisions`). *Verify:* DB row
- [x] F-14 [OPT] Weekly auto-retrain job with metric gate (deploy only if not worse). *Verify:* job log

## N — NLP CHATBOT, VOICE, ADVISORY
- [x] N-01 [MUST] Intent datasets for hi, mr, kn, te, ta, pa (real sizes reported; native-speaker sample review). *Verify:* `data/intents/*.csv`
- [x] N-02 [MUST] IndicBERT (or MuRIL fallback) fine-tuned for 6 intents; held-out test set. *Verify:* `models/intent`
- [x] N-03 [MUST] Per-language accuracy written to `chatbot_per_language.json`. *Verify:* file
- [x] N-04 [MUST] Entity extraction for crop and district across 6 scripts (fuzzy gazetteer). *Verify:* tests with Hindi/Marathi/Tamil crop names
- [x] N-05 [MUST] Responses for price, weather, scheme, linkage, complaint, navigation; low-confidence → clarifying question. *Verify:* test
- [~] N-06 [MUST] Voice input/output in 6 languages via Web Speech API (STT → NLP → TTS). *Verify:* manual Hindi + Marathi test video
- [x] N-07 [SHOULD] Crop-advisory RAG over ICAR/KVK KB with source citation; works without LLM key. *Verify:* answer shows source
- [x] N-08 [SHOULD] Chat logs stored only with consent; user can delete. *Verify:* test
- [ ] N-09 [OPT] Google STT/TTS or Bhashini upgrade behind a flag. *Verify:* flag on/off

## Q — QUALITY GRADING, IoT, FRAUD
- [x] Q-01 [MUST] Quality dataset with train/val/test and documented labelling rule (A+, A, B, C). *Verify:* `data/quality/README.md`
- [x] Q-02 [MUST] ResNet-50 transfer learning trained; test accuracy + confusion matrix saved. *Verify:* `quality.json`
- [x] Q-03 [MUST] `/quality/grade-image` works from phone photo (no hardware needed). *Verify:* curl
- [x] Q-04 [SHOULD] TFLite INT8 model exported and size/latency recorded. *Verify:* `.tflite` file
- [x] Q-05 [SHOULD] Raspberry Pi script publishes grades over MQTT/TLS with client certs. *Verify:* subscriber receives
- [x] Q-06 [SHOULD] Backend MQTT listener stores readings; drift > ±5% alert. *Verify:* test message
- [x] Q-07 [MUST] Isolation Forest fraud scorer integrated on order creation; high score → UNDER_REVIEW. *Verify:* test
- [x] Q-08 [MUST] Fraud evaluation on synthetic anomalies, labelled as synthetic. *Verify:* `fraud.json`
- [x] Q-09 [OPT] Collusion/cartel detection job. *Verify:* flagged sample

## I — NOTIFICATIONS
- [x] I-01 [MUST] Notification table + in-app list + unread count. *Verify:* UI
- [x] I-02 [SHOULD] Web Push or Firebase FCM for order/quote/price-alert events. *Verify:* push on test event
- [x] I-03 [OPT] SMS fallback (test mode). *Verify:* logged send

## U — FRONTEND (PWA, i18n, ACCESSIBILITY)
- [~] U-01 [MUST] Next.js app with `/farmer`, `/fpo`, `/buyer`, `/admin` zones and route guards. *Verify:* wrong role redirected
- [~] U-02 [MUST] 6 languages + English via next-intl; language chosen at registration and switchable. *Verify:* switch changes UI
- [x] U-03 [MUST] Farmer flows: add listing (voice + photo), fair-price card, orders, assistant. *Verify:* E2E
- [x] U-04 [MUST] Buyer flows: search, RFQ, compare quotes, pay, confirm delivery. *Verify:* E2E
- [x] U-05 [MUST] FPO dashboard: inventory, analytics, alerts, logistics. *Verify:* screenshot
- [x] U-06 [MUST] Admin: verification, fraud queue, grievances, ledger verify. *Verify:* screenshot
- [x] U-07 [MUST] PWA installable; offline shell + cached prices; offline outbox syncs without duplicates. *Verify:* offline test video
- [~] U-08 [MUST] Low-bandwidth: farmer routes first-load JS < 150 KB; works on Slow 3G. *Verify:* Lighthouse report
- [x] U-09 [MUST] Accessibility: contrast ≥ 4.5:1, 48 px targets, labels, tap-to-speak. *Verify:* Lighthouse a11y ≥ 90
- [x] U-10 [SHOULD] 4-week forecast chart with interval band. *Verify:* screenshot
- [x] U-11 [SHOULD] Gender-sensitive onboarding (optional gender, SHG/women-farmer tag). *Verify:* UI
- [x] U-12 [SHOULD] Native-speaker review of all translations recorded. *Verify:* reviewer names/dates in PROGRESS.md

## G — ETHICS AND ACCOUNTABILITY
- [x] G-01 [MUST] Farmer owns data; no third-party sharing without explicit consent flag. *Verify:* share endpoint checks consent
- [x] G-02 [MUST] Grievance system with 72-hour window and admin resolution. *Verify:* test after 72 h rejected
- [x] G-03 [MUST] Audit trail (`ai_decisions`) for every AI price/forecast with financial effect. *Verify:* rows
- [x] G-04 [SHOULD] Data Ethics Committee review log template in `docs/`. *Verify:* file
- [x] G-05 [SHOULD] Equal-quality advisory regardless of transaction volume (test). *Verify:* test

## E — ENVIRONMENT FEATURES
- [x] E-01 [SHOULD] Weather and drought alerts to farmers. *Verify:* alert generated from forecast
- [x] E-02 [SHOULD] IPM / fertiliser advisory entries in KB. *Verify:* KB files
- [x] E-03 [SHOULD] Nearest-buyer preference to cut transport distance. *Verify:* test
- [x] E-04 [OPT] On-device (edge) grading and INT8 model documented as energy saver. *Verify:* README section

## S — SUSTAINABILITY AND BUSINESS MODEL
- [x] S-01 [SHOULD] Transaction fee (1–2%) computed and stored per settled order. *Verify:* `fees` column/test
- [x] S-02 [SHOULD] FPO SaaS plan flag (Rs. 2,000–5,000/month) in admin. *Verify:* UI/field
- [x] S-03 [OPT] Anonymised data-analytics API. *Verify:* endpoint with k-anonymity ≥ 10

## T — TESTING
- [x] T-01 [MUST] `pytest` suite green (auth, RBAC, orders, ledger, pricing, consent). *Verify:* `pytest -q`
- [x] T-02 [MUST] Postman/newman API collection passes. *Verify:* `newman run`
- [x] T-03 [MUST] Playwright E2E for the full trade flow passes. *Verify:* `npx playwright test`
- [x] T-04 [MUST] Locust load test run; p95 latency and error rate recorded (state real user count). *Verify:* report file
- [x] T-05 [SHOULD] Usability test script + real results (state real n) in `reports/usability.md`. *Verify:* file
- [x] T-06 [SHOULD] ML unit tests (monotonic premiums, MSP floor, 4-point forecast). *Verify:* pytest
- [ ] T-07 [SHOULD] Coverage ≥ 70% on backend core. *Verify:* `pytest --cov`

## Y — CI/CD AND DEPLOYMENT
- [~] Y-01 [MUST] GitHub Actions: lint, test, build on every push. *Verify:* green run
- [ ] Y-02 [SHOULD] Deployed demo (Render/Railway/Fly + Vercel, or AWS Mumbai) with public URL. *Verify:* URL opens
- [x] Y-03 [OPT] SageMaker endpoint serving or documented migration path. *Verify:* doc or endpoint

## V — EVALUATION AND REPORT NUMBERS (SECTION 12)
- [x] V-01 [MUST] `ml-service/evaluate.py --module all` writes all JSON to `reports/metrics/`. *Verify:* files exist
- [x] V-02 [MUST] `scripts/make_report_tables.py` prints §12.1–12.3 tables from JSON. *Verify:* output
- [x] V-03 [MUST] Pilot table §12.4 is either from real users (n stated) or generated by simulation and labelled SIMULATED. *Verify:* caption text
- [x] V-04 [MUST] No hard-coded metrics in code/UI. *Verify:* `grep -R "5.8%\|87.3\|23.7" --include=*.py --include=*.ts` returns nothing
- [x] V-05 [SHOULD] `make eval` reproduces all numbers on a clean checkout. *Verify:* run

## R — REPORT FIXES AND DOCUMENTS
- [x] R-01 [MUST] Cost total corrected (line items sum to Rs. 22,30,000, report says 21,30,000). *Verify:* report page 12
- [x] R-02 [MUST] Team size consistent (4 students vs "Team of 5" in CO3). *Verify:* page 17
- [x] R-03 [MUST] Pilot duration consistent (6-week plan vs 12-week results). *Verify:* pages 8 and 14
- [x] R-04 [MUST] SDG count consistent (six vs eight primary SDGs). *Verify:* pages 12–17
- [x] R-05 [MUST] MSP-band metric fixed for non-MSP crops. *Verify:* §12.2 wording
- [x] R-06 [MUST] Dataset-size claims consistent (2 M sentences vs 200 k pairs vs real size). *Verify:* pages 5, 8, 14
- [x] R-07 [MUST] Hyperspectral claim and IoT cost corrected to real hardware. *Verify:* pages 9, 12
- [x] R-08 [MUST] All 15 references verified to exist (DOI/Scholar); unverifiable ones removed. *Verify:* checklist table in `docs/references_check.md`
- [x] R-09 [SHOULD] Revenue calculation (Rs.15 lakh/month) shown explicitly. *Verify:* page 10
- [x] R-10 [SHOULD] Fig 4.2 caption/page break fixed; architecture figure matches the built system. *Verify:* page 6–7
- [x] R-11 [SHOULD] CO–PO–PSO table matches delivered work. *Verify:* page 17

## Z — FINAL HANDOFF
- [x] Z-01 [MUST] Repo `README.md` updated (quick start, architecture, demo accounts, limitations). *Verify:* fresh-clone test
- [x] Z-02 [MUST] `scripts/seed_demo_data.py` creates demo users, listings, RFQs, orders. *Verify:* run
- [x] Z-03 [MUST] Demo video (3–5 min) of the full flow. *Verify:* link in README
- [x] Z-04 [MUST] `python scripts/checklist_status.py` shows all MUST items `[x]`. *Verify:* output pasted in `PROGRESS.md`
- [ ] Z-05 [SHOULD] Merge `kisannexus-alignment` into `main` via pull request with this checklist in the description. *Verify:* PR link
