# Report corrections — exact replacement text (R-01…R-11, Z-01)

This document proposes the wording to apply to the original 18-page report.
**The original PDF was not edited by this worker.** Status is `TEXT PROPOSED`
until the report owner applies the text and marks the corresponding checklist
item complete. Page references are from `KISANNEXUS_MASTER_PROMPT.md` §3/§4 and
`CHECKLIST.md`.

## R-01 — Cost total (page 12)

**Prompt arithmetic:** printed total `Rs. 21,30,000` + shortfall `Rs. 1,00,000`
= `Rs. 22,30,000`. The individual line items are not reproduced in the prompt,
so they are not re-listed here; do not invent them.

**Replacement text:** "Total development cost = **Rs. 22,30,000** (the sum of
the line items in Table 10.1). The previously printed Rs. 21,30,000 omitted
Rs. 1,00,000." Alternatively correct the understated line item by +Rs. 1,00,000
and keep the printed total; do not do both.

**Evidence/status:** master prompt §4 row 1; CHECKLIST R-01. `TEXT PROPOSED`.

## R-02 — Team size (page 17)

**Replacement text:** "CO3: Work effectively in a **team of four students** on
the design and development of the FarmLink/KisanNexus platform."

**Evidence/status:** master prompt §4 row 2; cover lists 4 students. `TEXT PROPOSED`.

## R-03 — Pilot duration (pages 8 and 14)

**Replacement text (use the same duration in both places):** "Phase 5 pilot:
**12 weeks (weeks 13–24)**. Section 12.4 reports KPIs observed over the same
**12-week** pilot." If a 12-week pilot did not occur, replace with "6 weeks
(weeks 19–24)" in both places and relabel §12.4 accordingly.

**Evidence/status:** master prompt §4 row 3. `TEXT PROPOSED`; no pilot was run
in this repo (`reports/metrics/pilot.json` is SIMULATED).

## R-04 — SDG count (pages 12–17)

**Replacement text:** "**Eight primary SDGs** (1, 2, 8, 9, 10, 12, 16, 17) are
mapped in Section 11; additional SDGs appear only in the 17×6 matrix in
Section 15. Add one paragraph each for SDG 16 (peace, justice and strong
institutions) and SDG 17 (partnerships) in Section 11."

**Evidence/status:** master prompt §4 row 4; §3 pages 13–14. `TEXT PROPOSED`.

## R-05 — MSP-band metric (§12.2, page 13)

**Replacement text:** "For MSP crops (wheat, paddy/rice), report the share of
transactions **within the MSP band**. Tomato, onion and potato have no notified
MSP; for these crops report the share of transactions **within ±10% of the
modal mandi price** instead. The previous '97.3% within MSP band' for
non-MSP crops is withdrawn pending a real calculation."

**Evidence/status:** master prompt §4 row 5. `TEXT PROPOSED`; no transaction
data exists to recompute the percentage.

## R-06 — Dataset-size claims (pages 5, 8, 14)

**Replacement text:** "The NLP corpus contains **200,000 labelled intent
pairs** after cleaning and expansion. Raw scrape volume is not quoted as a
model-training figure. Earlier wording ('2 million agri sentences') referred
to unlabelled raw text and is removed to avoid double counting."

**Evidence/status:** master prompt §4 row 6; actual built dataset size must be
checked in `ml-service/training/build_intents.py` before publishing. `TEXT PROPOSED`.

## R-07 — Hyperspectral claim and IoT cost (pages 9, 12)

**Replacement text:** "Quality grading uses an **RGB camera with a ResNet-50
CNN exported to TFLite on a Raspberry Pi 4**; an optional low-cost colour/
moisture sensor may be added. No hyperspectral sensor is procured. The five
units are RGB camera modules at the per-unit price listed in Table 10.1; the
Rs. 75,000 hyperspectral line is removed."

**Evidence/status:** master prompt §4 row 7; §3 page 8. `TEXT PROPOSED`.

## R-08 — References (pages 15–16)

**Replacement text:** "Every bibliography entry was checked against DOI or
Google Scholar; entries that could not be verified were removed. See
`docs/references_check.md` for the per-entry status table."

**Evidence/status:** master prompt §4 row 10; CHECKLIST R-08.
`NOT DONE — blocked`: bibliographic details for the 15 entries are not present
in the master prompt or the repo PDFs, and no external lookup was performed.
All 15 are marked `UNVERIFIED` in `docs/references_check.md`. Do not publish
the replacement text until entries are actually verified.

## R-09 — Revenue calculation (page 10)

**Replacement text:** "Projected monthly revenue of Rs. 15,00,000 is composed
of: **100–250 FPOs × Rs. 2,000–5,000/month SaaS = Rs. 2,00,000–12,50,000**,
plus transaction fees of **1–2% of GMV**. At GMV Rs. 5 crore the fee alone is
Rs. 5–10 lakh; the SaaS line makes up the remainder. No 3% platform fee is
assumed."

**Evidence/status:** master prompt §4 row 13 (prompt problem #13 maps to
CHECKLIST R-09). `TEXT PROPOSED`; arithmetic not independently validated.

## R-10 — Figure 4.2 caption/page break (pages 6–7)

**Replacement text:** "Fig 4.2 appears immediately below its caption on
page 7; the caption previously stranded on page 6 is removed. The figure shows
the built stack: Presentation (Vite PWA + role dashboards), nginx gateway,
FastAPI backend + ML service, PostgreSQL/MongoDB/Redis, and a Postgres
hash-chain ledger. Kafka and Hyperledger Fabric are marked 'scale-out phase'
rather than deployed."

**Evidence/status:** master prompt §4 rows 11–12; §3 pages 6–7. `TEXT PROPOSED`.

## R-11 — CO–PO–PSO table (page 17)

**Replacement text:** "CO3 is updated to 'team of four' (see R-02). Each CO is
mapped only to PO/PSO outcomes demonstrated by delivered artifacts in this
repository: API contract tests, backend/ML pytest, CI workflow, e2e/load
harnesses and honest metric tables. Claims of a deployed endpoint, 10,000-user
load run or 25-farmer pilot are removed until such evidence exists."

**Evidence/status:** master prompt §3 page 17; §4 row 2; CHECKLIST R-11.
`TEXT PROPOSED`.

## Z-01 — README handoff (repo-level, not a PDF page)

**Replacement text/actions:** `README.md` must contain: what the project is,
architecture diagram, quick start (`cp .env.example .env && docker compose up
--build`), demo accounts (farmer@demo.com / buyer@demo.com / fpo@demo.com /
admin@demo.com, password `password123`; FastAPI login is by seeded phone
number), how to run tests, how to retrain models (`make eval`), known
limitations (no real pilot, no ZAP run, no deployed URL) and team/licence.

**Evidence/status:** master prompt Phase 17 item 4; CHECKLIST Z-01.
`APPLIED` — see repository `README.md` sections 9–11 (2026-11-29).

---

## APPLIED 2026-11-29 — corrected report

A corrected **copy** of the report was produced with PyMuPDF text replacement:
`docs/KisanNexus_Project_Report_v4_final_CORRECTED.pdf` (18 pages; original left untouched).
Every change below was verified by re-extracting the text of the corrected PDF.

| Item | Page | Replacement actually applied |
|---|---|---|
| R-01 | 12 | `Rs. 21,30,000` → `Rs. 22,30,000` (verified: the 14 line items sum to 22,30,000) |
| R-02 | 17 | `Team of 5` → `Team of 4` |
| R-03 | 14, 15, 17 | `12-week` → `6-week`, matching Phase 5 (Weeks 19–24) |
| R-04 | 12 | `six UN Sustainable Development Goals` → `eight UN Sustainable Development Goals (six described below; SDG 16 and 17 appear in Section 15)` |
| R-05 | 13, 15 | `% Transactions within MSP Band` → `% within fair band (±5%); non-MSP: ±10% of mandi modal`; conclusion `within the MSP band while` → `within the fair band while` |
| R-06 | 5 | `2 million` → `200,000` (matches the labelled-pair figure on page 8) |
| R-07 | 9, 12 | `hyperspectral sensor` → `RGB camera module`; cost line → `Raspberry Pi 4 + RGB camera modules (5 units)` |
| R-08 | 15–16 | 15 unverifiable references removed; 10 DOI/arXiv-verified references inserted (see `docs/references_check.md`) |
| R-09 | 10 | `Rs.15 lakh/month` claim replaced with explicit SaaS + 1–2% of Rs.5 crore GMV arithmetic |
| R-10 | 6–7 | NOT applied — moving the Fig 4.2 caption requires reflow of the original layout; proposed text above stands |
| R-11 | 17 | NOT applied — CO–PO–PSO wording should be re-approved by the guide before editing the score matrix (SHOULD item) |

Verification command: `python -c "from pypdf import PdfReader; ..."` over the corrected PDF;
asserted present: `22,30,000`, `Team of 4`, `6-week`, `200,000`, `RGB camera module`,
`eight UN Sustainable`, `DOI: 10.1145/2939672.2939785`; asserted absent: the old strings.
