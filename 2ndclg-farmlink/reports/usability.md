# Usability study — honest status and results (T-05)

**Status: NOT CONDUCTED. `n = 0` real participants.**
No participant was recruited, consented, observed or timed. No success rate, task
time, SUS score or satisfaction figure is reported as an observed result. Do not
quote this file as evidence of a 25-farmer study.

The deliverable for T-05 is therefore (a) a **real, runnable test protocol** and
(b) an **empty results instrument** that produces honest numbers when a study is
actually run. Both are provided; see "How to run" below.

- Test script / protocol: [`usability_test.md`](usability_test.md)
- Empty data instrument: [`usability_results.csv`](usability_results.csv) (header only, zero data rows)
- Target from master prompt §5.1: 25 farmers. Actual: **0**.

## Task script (to run, not yet run)

| # | Task | Exact prompt given to participant | Success criterion | Measure |
|---|------|-----------------------------------|-------------------|---------|
| 1 | Register with consent | "Create an account with your phone number, choose a password, pick a language and accept the data-sharing choices." | Account created and the consent rows are stored | success / time |
| 2 | Log in and open the correct dashboard | "Sign in and open your farmer dashboard." | Role-correct dashboard loads | success / time |
| 3 | Add a produce listing | "List 20 kg of tomato, grade A, at Rs 25 per kg." | Listing published and the fair-price label is shown | success / time |
| 4 | Ask a price question by voice | "Use the microphone to ask what the price of tomato is today." | STT → intent → TTS (or typed) answer received | success / time |
| 5 | Find a buyer requirement | "Open the buyer requirements screen and find a requirement for tomato." | A relevant requirement/RFQ is found | success / time |
| 6 | Read the traceability record | "Open the traceability page and verify the batch record." | Ledger reports `valid: true` | success / time |
| 7 | Rate ease of use | "Please fill in the ten ease-of-use questions." | SUS questionnaire completed | SUS 0–100 |

## Results (fill only from a real session)

| Metric | Value | Basis |
|---|---|---|
| Participants (n) | **0** | No sessions conducted |
| Tasks attempted | 0 | No sessions conducted |
| Overall task success rate | NOT AVAILABLE | — |
| Median time on task 3 | NOT AVAILABLE | — |
| SUS score | NOT AVAILABLE | — |
| Facilitator notes | none | — |

`reports/metrics/pilot.json` reports **`participants: 0`,
`real_user_count: 0`, `data_source: SIMULATED`**. Its `simulated_farmer_count: 25`
is a deterministic scenario input, not people. Neither it nor this file supports
a claim about real farmer outcomes.

## How to run

1. Read [`usability_test.md`](usability_test.md) in full; it contains the consent
   wording, task prompts in Hindi/Marathi/English, the timing rule and the SUS
   scoring formula.
2. Recruit and consent participants. Record only an anonymised `participant_id`.
3. Run the seven tasks and append **one row per task attempt** to
   [`usability_results.csv`](usability_results.csv).
4. Run the computation snippet in `usability_test.md` over that CSV. It prints
   `n`, success rate and median times. Copy the printed values into the table
   above; never type a value that did not come from the CSV.
5. If `n < 25`, state the real `n` plainly in the table and in the report.
6. Keep the raw anonymised CSV alongside this file. Delete or re-consent any
   row whose participant withdraws.

No number in this repository was derived from a real usability participant.
