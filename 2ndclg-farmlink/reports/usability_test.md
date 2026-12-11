# Usability test script / protocol (T-05) — documented, not yet executed

**Status: `n = 0`.** This is a ready-to-run protocol. It has **not** been executed
with any participant, and no result derived from it is reported anywhere. The
companion results file [`usability_results.csv`](usability_results.csv) has a
header and **zero data rows**.

Target: 25 farmers (master prompt §5.1, Weeks 19–24). Actual recruits: 0.
Device profile: low-end Android phone over 4G; browser-based app. Languages:
Hindi, Marathi, English as selected by the participant in the app's language
switcher (`src/i18n/index.ts`: `en, hi, mr, kn, te, ta, pa`).

---

## 1. Before the session (ethics and setup)

1. Obtain **written or recorded consent** in the participant's language. State
   plainly: what is recorded (task success, timers, anonymised ID, optional
   think-aloud), why (usability evaluation), retention (delete on request), and
   that no Aadhaar/OTP/password is recorded.
2. Assign an anonymised ID `P01`, `P02`, … . **Never** store a name, phone
   number or address in the results CSV.
3. Prepare: a low-end Android phone with the app URL, a stopwatch, the task
   card below in the participant's language, and a blank copy of the CSV.
4. Confirm the app is reachable and the farmer demo account is available. Do
   not use a real farmer's credentials.

**Consent wording (read aloud, adapt to language):**

> "We are testing how easy the app is to use. We will record which tasks you
> finish and how long they take, using an anonymous number only. We will not
> record your name, phone number or password. You can stop at any time and ask
> us to delete your records. Do you agree to take part?"

Record `yes/no` in the facilitator log. **No consent → no session.**

## 2. Task script

Give one task at a time. Start the timer when you finish reading the prompt;
stop it when the success criterion is met. Mark `abandoned` after 120 s on a
single task and move on. Do not lead the participant; help only after the timer
stops, and record that help in `assistance_level`.

| # | Prompt (English) | Hindi (हिन्दी) | Marathi (मराठी) | Success criterion |
|---|---|---|---|---|
| 1 | "Create an account: phone, password, language, and accept the data choices." | "फोन नंबर, पासवर्ड और भाषा चुनकर खाता बनाएँ और डेटा की सहमति दें।" | "फोन नंबर, पासवर्ड व भाषा निवडून खाते तयार करा व डेटा संमती द्या." | Account created; consent rows stored |
| 2 | "Sign in and open your farmer dashboard." | "लॉग इन करें और किसान डैशबोर्ड खोलें।" | "लॉग इन करा व शेतकरी डॅशबोर्ड उघडा." | Role-correct dashboard loads |
| 3 | "List 20 kg of tomato, grade A, at Rs 25 per kg." | "टमाटर के 20 किग्रा, ग्रेड A, 25 रुपये प्रति किग्रा की सूची बनाएँ।" | "टोमॅटोचे 20 किग्रॅ, ग्रेड A, 25 रुपये प्रति किग्रॅ सूची करा." | Listing published; fair-price label shown |
| 4 | "Use the microphone to ask today's tomato price." | "माइक से आज का टमाटर भाव पूछें।" | "माइक वापरून आजचा टोमॅटो भाव विचारा." | STT → intent → spoken/typed answer received |
| 5 | "Find a buyer requirement for tomato." | "टमाटर के लिए खरीदार की आवश्यकता खोजें।" | "टोमॅटोसाठी खरेदाराची आवश्यकता शोधा." | Relevant requirement/RFQ found |
| 6 | "Verify the traceability record for a batch." | "एक बैच का ट्रेसेबिलिटी रिकॉर्ड सत्यापित करें।" | "एक बॅचचा ट्रेसेबिलिटी रेकॉर्ड तपासा." | Ledger reports `valid: true` |
| 7 | "Please answer these ten ease-of-use questions." | "कृपया ये दस प्रश्न हल करें।" | "कृपया हे दहा प्रश्न सोडवा." | SUS questionnaire completed |

## 3. Data collection

Append **one row per task attempt** to `usability_results.csv`. Columns:

| Column | Meaning |
|---|---|
| `participant_id` | Anonymised `P01`, `P02`, … (no PII) |
| `session_date` | ISO date `YYYY-MM-DD` |
| `language` | `en` / `hi` / `mr` / other |
| `device` | e.g. "low-end Android, Chrome" |
| `task_id` | 1–7 |
| `task_prompt` | Language used for that task |
| `attempted` | `1` or `0` |
| `success` | `1`, `0`, or `abandoned` |
| `time_seconds` | Integer seconds; blank if not attempted |
| `assistance_level` | `none` / `prompted` / `helped` |
| `notes` | Short factual observation, no names |

SUS questionnaire (task 7), administered with the standard ten alternating
items ("I think I would like to use this system frequently", "I found the
system unnecessarily complex", …). Score each response 1–5. For odd items the
score contribution is `response − 1`; for even items it is `5 − response`.
Sum the ten contributions and multiply by `2.5` to get 0–100.

## 4. Compute results (only after real rows exist)

Run this from the repository root; it reads `reports/usability_results.csv` and
prints the honest summary. It writes nothing, so it cannot invent data.

```python
# Copy into a file or a REPL; no results are fabricated here.
import csv, statistics
from pathlib import Path

rows = list(csv.DictReader(Path("reports/usability_results.csv").open(encoding="utf-8")))
participants = {r["participant_id"] for r in rows if r["attempted"] == "1"}
attempts = [r for r in rows if r["attempted"] == "1"]
successes = [r for r in attempts if r["success"] == "1"]
t3 = [int(r["time_seconds"]) for r in attempts
      if r["task_id"] == "3" and r["success"] == "1" and r["time_seconds"]]

print("n (real participants):", len(participants))
print("tasks attempted:", len(attempts))
print("success rate:", round(len(successes) / len(attempts), 3) if attempts else "NOT AVAILABLE")
print("median time task 3 (s):", statistics.median(t3) if t3 else "NOT AVAILABLE")
print("SUS:", "record from questionnaire; NOT AVAILABLE until collected")
```

## 5. Reporting rules

1. Paste the printed values into `reports/usability.md`; do not type them.
2. State the real `n` even when `n < 25`. If `n = 0`, leave every metric as
   `NOT AVAILABLE`.
3. Keep this CSV and the consent records together; anonymise before sharing.
4. A participant may withdraw; delete their rows and recompute.
5. Never describe the SIMULATED pilot (`reports/metrics/pilot.json`,
   `simulated_farmer_count: 25`) as a usability study.

## 6. How to run — end to end

```sh
# 1. Confirm the empty instrument (expect only the header line)
wc -l reports/usability_results.csv      # -> 1

# 2. Run sessions, appending one row per task attempt to that file.

# 3. Recompute and copy the output into reports/usability.md
python <the-snippet-above>

# 4. Check the honest status line before quoting the report
grep -n "n = 0\|Participants (n)" reports/usability.md
```

No run of this protocol has occurred as of this document: **n = 0**.
