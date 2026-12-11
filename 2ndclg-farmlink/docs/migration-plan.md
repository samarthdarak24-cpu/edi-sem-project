# Migration plan — what is kept, moved and rewritten (A-05)

Status: **draft for owner review**. The checklist requires the owner to read and
approve this plan; until then A-05 stays partial (`[~]`).

This plan records the move from the original FarmLink Express/SQLite demo to the
KisanNexus FastAPI/ML stack described in the report. It is deliberately
conservative: working owner code is kept and the new stack runs beside it until
the same end-to-end flow passes.

## 1. Kept (no rewrite)

| Asset | Why it is kept |
|---|---|
| React 19 + Vite 8 + Tailwind 4 UI (`src/`) and all role routes | It is the working presentation layer; the report's screens are realised here. |
| Express API (`server/`) and seeded SQLite demo (`server/prisma/dev.db`) | Still serves the local demo (`npm run dev`) and the Playwright flows. Removing it would break the owner's existing workflow. |
| Saathi voice service (`saathi/`) with the Windows Application Control shim | Real STT/TTS/LLM pipeline used by the floating voice widget; blocked compiled `loudness` extension has a documented pure-Python shim. |
| Crop images, design tokens and dashboard components | Visual identity and reusable UI, not duplicated in the new stack. |

## 2. Moved (same content, new location)

| From | To | Reason |
|---|---|---|
| Original README | `docs/ORIGINAL-README.md` | Preserve the owner's hand-written setup notes; the root README now documents the full stack. |
| Checklist, progress log, fix guide | repo root `CHECKLIST.md`, `PROGRESS.md`, `docs/` | Single source of truth for completion evidence. |
| Ad-hoc `.mjs` probes | left in place at repo root | They are working diagnostics; moving them would break muscle memory and scripts. A future cleanup can move them under `scripts/legacy/`. |

## 3. Rewritten / added (parallel stack)

| Area | New implementation | Old implementation retained? |
|---|---|---|
| API | `backend/` FastAPI modular monolith (SQLAlchemy 2, Alembic, Argon2, JWT, RBAC, rate limiting, DPDP consent) | Yes — Express stays for the local demo. |
| ML | `ml-service/` FastAPI (forecast, fair price, intent chatbot, quality CNN, fraud) | Yes — Node rule-based insights remain the fallback. |
| Data | PostgreSQL (transactions, hash-chain ledger), MongoDB (consented chat logs), Redis (ML cache), MinIO (photos/documents) | SQLite remains for the Express demo. |
| Edge | `iot/` Raspberry Pi grader + MQTT/TLS listener | None existed. |
| Ops | `docker-compose.yml` (9 services), nginx gateway, Makefile, GitHub Actions | Legacy single Postgres service replaced. |

## 4. Substitutions explicitly allowed by the master prompt

- Hyperledger Fabric → PostgreSQL hash-chain ledger (`ledger_entries`, `/api/ledger/verify`).
- Kafka → Redis cache plus scheduled jobs; Kafka/Redpanda remains an optional profile (B-07).
- Next.js/next-intl → React + Vite with a custom i18n provider. **Owner sign-off
  is required** (U-01/U-02 are framework-equivalent, not literal).
- Cloud SageMaker → local `ml-service` container with a documented SageMaker
  migration path (Y-03).

## 5. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Two APIs (Express and FastAPI) drift | UI works in one environment and fails in the other | UI calls relative `/api`; nginx routes it to FastAPI in Docker, Vite proxies to Express in dev. Contract tests cover both shapes (register/login envelopes accept both). |
| Framework substitution (Vite instead of Next.js) | Report says Next.js; reviewer may object | Documented as an allowed substitution; owner must sign off U-01/U-02. |
| Model metrics come from synthetic/template data | Accuracy claims do not transfer to real fields | Every metrics JSON and UI badge is labelled `SYNTHETIC`/`SIMULATED`; no PDF number is hard-coded. |
| Windows Application Control blocks compiled extensions | Saathi/Pipecat and some wheels fail to import | Pure-Python shim for `loudness`; ML stack uses pure/CPU wheels. |
| Single-node Docker Compose | No real 99.9 % SLA | Multi-AZ notes in README §12; RPO/RTO documented, not claimed as deployed. |
| No real pilot or usability participants | Report's pilot KPIs cannot be verified | `reports/metrics/pilot.json` is SIMULATED and `reports/usability.md` states `n = 0`. |
| Secrets in `.env` | Leak risk | `.env` is git-ignored; only `.env.example` is committed. Rotate any key used during development. |

## 6. Rollback

The migration is additive. To return to the original demo:

```bash
git checkout main
npm install
npm run dev            # Express + Vite, SQLite demo data
```

No original files were deleted; `docs/ORIGINAL-README.md` and the Express server
remain in the tree.

## 7. Owner review checklist (A-05) — PENDING

This section records the owner's review of the plan. **It is not a sign-off.**
All fields below are intentionally blank/pending: only the project owner can
complete them. Do not treat the plan as approved until they are filled and the
status is changed from `PENDING`.

| # | Review item | Owner decision (blank = not reviewed) |
|---|---|---|
| 1 | Keep the Express/Vite demo and the React UI unchanged (§1) | `________` |
| 2 | Keep the old files in place as listed in §2 | `________` |
| 3 | Accept the parallel FastAPI + ML stack and its data stores (§3) | `________` |
| 4 | Accept the substitutions in §4 (Postgres hash-chain, Redis, Vite i18n, local ML, SageMaker path) | `________` |
| 5 | Accept the risks and mitigations in §5, including the no-pilot / no-real-user limitation | `________` |
| 6 | Accept the additive rollback procedure in §6 | `________` |

**Owner name:** `______________________________` (blank — pending)

**Review date:** `______________________________` (blank — pending)

**Status:** `PENDING — not reviewed, not approved`

**Owner comments / required changes:** `________________________________________`

Once completed, replace `PENDING` with `APPROVED (date)` and record the owner's
name. Until then the checklist item A-05 remains partial in `CHECKLIST.md`.
