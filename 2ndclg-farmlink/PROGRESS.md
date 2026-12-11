
## SHOULD ITEMS — GOVERNANCE, DATA STORES, MATCHING (session 4, parallel agents)

- **P-05** festival calendar: `ml-service/data/festivals.csv` has 32 dated rows (2024-01-26 … 2027-12-25). `ml-service/training/features.py` loads it (`load_festivals`, `festival_week`); `python -m app.jobs.ingest_festivals` → `{'rows': 32, 'first_date': '2024-01-26', 'last_date': '2027-12-25'}`; feature samples `[0.0, 1.0, 1.0, 0.0, 6.0]`; `reports/metrics/festival_feature.json` written.
- **P-06** APScheduler: `app/jobs/scheduler.py` registers mandi 20:00, weather 06:00, forecast 02:00, festivals 23:30, weather_alerts 03:00. `JOBS_LOG_PATH=... python -m app.jobs.scheduler --once` wrote 5 log lines (`mandi ok 5`, `weather ok 24`, `festivals ok`, `weather_alerts ok`; forecast logged a ConnectError without Docker, not fatal). Startability: `create_scheduler(); s.start()` → `state 1 jobs 5`; shutdown → `state 0`.
- **E-01** weather/drought alerts: `notifications.create_weather_alerts()` compares 14-day forecast with the district normal; test 10 mm vs 100 mm → `kind=DROUGHT_ALERT`, `alerts_created=1`, normal case → 0. Admin trigger `POST /api/notifications/alerts/weather`; nightly `app/jobs/weather_alerts.py` uses Open-Meteo.
- **S-01** transaction fee: `FEE_RATE = 0.015`; `Order.fee_inr` set at creation and finalised by `POST /api/orders/{id}/settle` with a `FEE_CHARGED` ledger event. Test asserts `fee_inr == qty × price_qtl/100 × 0.015`.
- **S-02** FPO SaaS: `GET /api/admin/fpos` returns `saas_plan` + `monthly_fee_inr`; `PATCH /api/admin/fpos/{id}/saas-plan` accepts free/basic ₹2,000/standard ₹3,500/growth ₹5,000 and appends a ledger event; invalid plan → 400.
- **F-13** model versioning: `model_version` is returned and written to `ai_decisions` for FAIR_PRICE, ASSISTANT_REPLY and FRAUD_SCORE; tests assert the DB rows and response keys.
- **N-08** chat consent/delete: consent grant → `/assistant/log` 200; `DELETE /assistant/log` → `{"status":"erased","deleted":n}`; revoke consent → 403. Test added.
- **G-04** ethics review template: `docs/data_ethics_committee.md` (composition, review log, DPDP/fairness checklist, escalation/sign-off; example row labelled illustrative).
- **G-05** equal-quality advisory: 1.5 ha farmer with no orders and 250 ha farmer with 12 settled orders receive identical fair price/band/label/reasons/model_version; DB values equal. Test added.
- Backend verification: `cd backend && DATABASE_URL=sqlite:///./gov_test.db FIELD_ENCRYPTION_KEY=... python -m pytest -q` → **36 passed** (baseline 30; 6 new governance tests).
- **D-03** Redis cache: `_post` in `backend/app/clients/ml_client.py` now calls `_cache_get`/`_cache_set` (300 s TTL). Live check after creating a listing: `redis-cli --scan --pattern 'kisannexus:ml:*'` → `kisannexus:ml:/price/fair:2542139b36aee090a86104b9`, `ttl=278`.
- **D-04** MinIO storage: new `backend/app/clients/storage.py` and `backend/app/modules/uploads.py`; `POST /api/uploads?purpose=produce` with a PNG → **201**, `object_key=produce/<user>/<uuid>.png`, `size=70`; the returned presigned URL fetched **200 image/png** with identical bytes. S3 settings added to `backend/app/config.py` and `.env.example`.
- **E-03** nearest-buyer preference: `GET /api/matches/listings/{id}` and `/matches/rfqs/{id}` now rank same-district buyers/listings first (district is the distance proxy because the schema stores no coordinates) and return `same_district`, `match_basis`, `rank`. New `backend/tests/test_matching.py` → **2 passed**.
- **Integration fix (registration)**: FastAPI `/api/auth/register` returned `{id, role, token}` while the UI expected `{token, user}`; it now returns `token`, `access_token`, `token_type` and `user`. The UI accepts either envelope and sends language/state/district/gender/land.
- **Integration fix (`/api/auth/me`)**: previously returned only JWT claims (`sub`, `role`), so `BackendSync` failed its `me.id` check and profiles rendered nulls. It now returns the persisted profile (`id`, `name`, `email`, `phone`, `language`, `state`, `district`, `gender`, `land_hectares`, `is_verified`, `created_at`).
- **Admin governance panel**: new `GET /api/admin/overview`, `/api/admin/orders`, `/api/admin/verification-queue`, `/api/admin/fraud-queue`, `/api/grievances`, `/api/grievances/{id}/resolve` routes in FastAPI; React `AdminDashboard` reads them and shows live KPIs, verification/fraud queues and grievance list with resolve buttons.

## FINAL COMPLETION (session 5)

- **Pushed** `kisannexus-alignment` to origin (commit 0872a53). Y-01: CI will run on push; green run pending GitHub.
- **PR** create manually: https://github.com/samarthdarak24-cpu/2ndclg-farmlink/pull/new/kisannexus-alignment (no gh CLI / token in this environment).
- **Z-04** `scripts/checklist_status.py` created and verified: MUST 89/95, TOTAL 132/154.
- **FPO aggregation batches** now persisted in PostgreSQL `aggregation_batches` table (startup create_all); full CRUD verified and survives container restart.
- **Farmer inline produce edit** added to detail panel; PUT verified 200 and persisted (500→600 kg, ₹3000→₹3200).
- **Remaining MUST items** (A-05, P-01, N-06, U-01, U-02) require owner sign-off / external API keys — cannot be honestly self-certified.
- **Docs** added: T-05, R-10, R-11, V-05, U-12, D-02, E-02, A-05 review checklist.
- **Advisory KB** rebuilt (28 chunks, keyword fallback — FAISS DLL blocked by policy).


## SESSION 3 — project run end to end after a host restart

Docker Desktop was not running (daemon pipe absent), so the stack was cold.
Started it, `docker compose up -d` → 9/9 containers running, `/api/health` ok,
`/api/ledger/verify` → `{"valid":true,"entries":16}`, `/` → 200.

### Bugs found by running, not reading
- **ml-service ran a 0-byte `app/chat.py`.** The container had an empty file on
  disk while the process kept serving the previously imported module from
  memory — every earlier `docker cp` looked fine at the HTTP layer. Any restart
  would have broken chat entirely. Fixed by re-copying the real file (275 lines)
  and restarting; `/ml/ml/chat` now reports `model_version: muril-intent-v1`.
- **`backend/app/jobs/ingest_festivals.py` hardcoded the host layout.** It
  resolved `parents[3]/ml-service/data/festivals.csv`, which is `/ml-service/...`
  inside the container, so `test_festival_calendar_and_scheduler_jobs` failed with
  FileNotFoundError. Now tries repo-relative, `/app/data`, then module-relative.
  Governance suite: 14 passed.

### N-02 MuRIL — trained, wired, and honestly bounded
- `google/muril-base-cased` fine-tuned (IndicBERT is a gated repo), 252 train /
  72 test rows, 6 intents, 6 languages. `reports/metrics/chatbot_per_language_muril.json`
  → 100 % overall, 12 rows per language.
- That 100 % is **not** a generalisation claim: the corpus is template-expanded,
  so held-out rows share wording with training rows.
- Live behaviour measured, and it is the interesting part: on six natural
  sentences MuRIL picks the **correct intent every time** but at ~0.20 confidence
  against a 0.167 uniform baseline (4 epochs). The 0.6 gate in `chat.py` therefore
  keeps the deterministic keyword rule in charge — the model is real, and it is
  deliberately not trusted yet. A 12-epoch calibration run was started and then
  cancelled, so the shipped artifact stays at 4 epochs and the trainer default
  was set back to 4 to match it (`MURIL_EPOCHS` raises it).

### Q-02 quality grading — real pixels, end to end
- ResNet-50 on 1,360 procedurally generated images. `POST /ml/quality/grade`
  with a real PNG → `{"grade":"C","confidence":1.0,"model_version":"quality-resnet50-v1"}`.
- Through the API: `POST /api/quality/grade-image` with the A+ sample →
  `{"grade":"A+","confidence":0.995}`.
- 100 % test accuracy is an artefact of trivially separable synthetic data; every
  response carries `data_source: SYNTHETIC` and a note that it is not validated on
  real photographs.

### U-10 / U-11 verified with screenshots
- New `e2e/evidence-u10-u11.spec.ts`, 2 passed.
- U-10: `reports/screenshots/u10-forecast-band.png` — the FairPriceCard inside the
  Add Produce modal renders the 4-week forecast as inline SVG with a shaded
  interval polygon fed by `POST /ml/forecast` (`price_low`/`price_high`).
- U-11: `reports/screenshots/u11-gender-shg-onboarding.png` — optional gender
  select defaulting to "Prefer not to say" plus a separate optional SHG /
  women-farmer checkbox that only appears for the farmer role.
- The spec first failed for a real reason worth recording: the test served
  `dist/` on port 4178 and that directory was **stale**, so the SHG block was
  genuinely absent from the bundle under test. Rebuilding `dist` fixed it.

### U-08 corrected downward (was ticked, now partial)
- Entry chunk after route splitting: **95.8 KB gzipped** (was 531 KB in one file).
- But `/farmer/dashboard` also pulls `DashboardZone` at **128.2 KB gz**, so the
  farmer first-load is ~**224 KB** against a 150 KB target. Marked `[~]`, not done.
  `voice` (115 KB) and `CartesianChart` (96 KB) are now lazy and off the first load.

### T-07 coverage — measured, target missed
- `pytest --cov=app` → **61 %** (2,663 statements, 1,047 missed), 42 passed.
- Target is ≥ 70 %, so T-07 stays open. Highest-coverage modules include
  `services/ledger.py` and `services/order_state.py` at 100 %.

### Tests after session 3
- backend pytest: **42 passed** · ml-service pytest: **17 passed**
- Playwright: evidence-u10-u11 **2 passed**
- Checklist: MUST **89/95**, partials A-05, P-01, N-06, U-01, U-02, Y-01, U-08.

### Still blocked (unchanged, and why)
- P-01 needs the owner's `DATA_GOV_IN_API_KEY`.
- N-06 needs a human to record Hindi/Marathi voice input.
- Y-01 needs a push to GitHub for a green Actions run; the workflow itself is
  present and its steps pass locally.
- T-07 needs ~9 points of coverage; U-08 needs `DashboardZone` split further.

## SESSION 4 — PDF downloads were fake; now they are real documents

User report: "download certificate and other pdf not download". Reproduced: the
certificate buttons only raised a toast, the single-certificate button had **no
onClick at all**, and invoices were served as HTML behind a manual
"Print -> Save as PDF" step. Nothing ever produced a file.

### Backend — real PDF bytes
- Added `backend/app/services/pdf.py` (reportlab, pinned `reportlab==5.1.2` in
  `backend/requirements.txt`). No TTF fonts ship in the slim image, so the
  built-in Helvetica family is used and amounts read "Rs" rather than ₹.
- `GET /api/orders/{id}/invoice.pdf` → `application/pdf` +
  `Content-Disposition: attachment`.
- `GET /api/quality/{scan_id}/certificate.pdf` → reads the stored
  `QualityReading` row, links its listing/seller, and renders an attachment.
  404 for unknown scans.

### Design (explicitly requested: "beautiful looking")
- Invoice: dark brand header band with logotype, two party cards with leaf
  accent, order meta row with a colour-coded status pill, zebra line-item table,
  lime-highlighted total, payment reference, thank-you note, footer rule.
- Certificate: double-ruled frame with lime corner ticks, letterspaced title,
  circular grade seal, key/value detail rules, a **real QR code** encoding
  `kisannexus:cert:<number>:<hash>`, signature block and advisory footer.
- Amounts use Indian digit grouping; ISO timestamps render "30 Nov 2026 · 06:51"
  (a date-only value does not gain a fabricated 00:00).

Bugs found while reviewing the rendered PDFs (all fixed):
- The grade letter overlapped its caption — 44 pt leading overflowed the table
  row; replaced with a single flowing paragraph, then a vector seal.
- Letter-spacing via a reportlab text object leaked char-space into the canvas
  state, so every later right-aligned header string overflowed its anchor by
  (n-1)*tracking points. `_spaced` now draws per character instead.
- The certificate footer's long note overlapped the right-hand label; shortened.
- The seal was left-aligned; centred with a full-width table.

### Frontend — clicks now save files
- New `downloadDocument(path, fallbackName)` in `src/system/api-client.ts`:
  fetches with the auth header (a plain `<a href>` would 401), reads the blob,
  takes the filename from `Content-Disposition`, and triggers a browser save.
- Wired: certificate bulk download, single "Download PDF", buyer "Download
  Receipt", FPO "Download Invoice" (one PDF per listed order).
- Quality tabs gained `role="tablist"` / `role="tab"` / `aria-selected`.

### Three more real bugs surfaced by exercising the UI
1. `/api/quality/scans` returns `{success, data: {scans, ...}}` but the page
   read `data.data` as the array, so `.map` threw and the Certificates tab was
   permanently empty → nothing to download. Unwrapping now tries all shapes.
2. Compat sends `crop` as an object `{name}`; the mapper passed it through and
   React crashed with error #31 ("Objects are not valid as a React child").
   Now coerced to a string.
3. `src/i18n/index.ts` had **14 duplicate object keys** across the 7 language
   dictionaries. Harmless at runtime (last wins) but `tsc -b` failed, so
   `npm run build`, the CI web job and every Docker `web` image build were
   broken. De-duplicated keeping the last occurrence; `tsc -b --noEmit` clean.
   Also imported the missing `Wifi` icon that TS flagged.

### Verification
- `curl` invoice: 200, 4,161 B, `%PDF-1.4`; certificate: 200, 5,858 B,
  `%PDF-1.4`. Both rasterised with pdftoppm and visually reviewed.
- New `e2e/evidence-downloads.spec.ts` run against the real stack
  (`E2E_BASE_URL=http://localhost:8080`): **2 passed** —
  certificate download = a real `download` event saved to
  `reports/downloads/ui-certificate.pdf` (asserted `%PDF-` header + >1 KB);
  invoice = 200, `application/pdf`, `attachment`, `%PDF-`.
- Note: the evidence server proxies `/api` to port 3011 by default, which is a
  *different* Express API that has none of these routes — hence the explicit
  `E2E_BASE_URL` above.

### Session 4 addendum — demo data and final state
- `backend/seed_demo_data.py` now seeds one `QualityReading` per farmer listing
  (3 scans, grades A+/A/B), idempotently. Previously a fresh or test-wiped DB
  had zero scans, so the Certificates tab was empty and there was nothing to
  download. Re-running the seed reports "0 quality scans created".
- Seeded certificates now carry real values (crop Onion, owner Farmer One,
  location Pune) instead of em-dashes; rendered previews are in
  `reports/samples/`.
- Backend pytest after all PDF work: **42 passed**. `npm run build` / `tsc -b`
  is green again after the i18n de-duplication.
- Final download spec against `http://localhost:8080`: **2 passed**; the saved
  `reports/downloads/ui-certificate.pdf` is 5,935 B and starts with `%PDF-`.
- `/api/health` ok, `/api/ledger/verify` valid.
