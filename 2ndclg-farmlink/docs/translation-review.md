# Native-speaker translation review (U-12)

**Status: NOT PERFORMED. `n = 0` native-speaker reviewers.**
No native speaker reviewed the app strings, the assistant prompts or the
advisory text. No reviewer names, dates, ratings or approvals are recorded,
because none were obtained. Do not present the translations as validated.

## What exists today

`src/i18n/index.ts` defines `LANGUAGES = ['en','hi','mr','kn','te','ta','pa']`
and a hand-authored dictionary per language (navigation, assistant, voice and
notification keys). `t()` falls back to English when a key is missing. These
strings were written by the developers; they are **not** reviewed translations.

`reports/metrics/chatbot_per_language.json` describes its data as
`TEMPLATE_EXPANDED` — a handful of phrasings per intent, not a native-speaker
corpus — and warns that held-out rows share wording with training rows. Its
per-language accuracies are a smoke test of the fallback classifier, not a
linguistic-quality measure.

`ml-service/data/advisory_kb/*.md` are English/Hindi mixed **demo summaries**
labelled "not verbatim guidance; confirm with local KVK before field use".
They have not been checked by a KVK subject-matter expert either.

## Languages awaiting review

| Language | Locale | Strings source | Native-speaker review |
|---|---|---|---|
| English (en) | en-IN | `src/i18n/index.ts` | not performed |
| Hindi (hi) | hi-IN | `src/i18n/index.ts` | not performed |
| Marathi (mr) | mr-IN | `src/i18n/index.ts` | not performed |
| Kannada (kn) | kn-IN | `src/i18n/index.ts` | not performed |
| Telugu (te) | te-IN | `src/i18n/index.ts` | not performed |
| Tamil (ta) | ta-IN | `src/i18n/index.ts` | not performed |
| Punjabi (pa) | pa-IN | `src/i18n/index.ts` | not performed |

## Review procedure (to run when reviewers are available)

1. Recruit **one native speaker per language**, ideally with farming-domain
   familiarity. Record consent and the scope of the review.
2. Give the reviewer the full key list from `src/i18n/index.ts` in context (the
   screen each string appears on), not the strings alone.
3. Ask for: grammatical correctness, naturalness for a rural farmer, correct
   agricultural terms, consistent formal/informal register, and any cultural
   or script issues.
4. Record one row per language in the template below. Keep the reviewer's
   written corrections as the source of truth; do not paste them into code
   without a reviewed commit.
5. Re-run `python -m pytest -q` and the voice screenshots in
   `reports/screenshots/` after the strings change.
6. If no reviewer is available for a language, leave its row blank and say so
   in the report. `n = 0` is an acceptable, honest outcome.

## Recording template (copy per language; leave blank until actually done)

| Field | Value |
|---|---|
| Language / locale | `________` |
| Reviewer name (with consent) | `________` |
| Reviewer affiliation / domain | `________` |
| Review date | `________` |
| Strings reviewed (key range) | `________` |
| Issues found (count) | `________` |
| Severity (blocking / minor / none) | `________` |
| Corrections applied (commit id) | `________` |
| Re-checked by | `________` |
| Status | `PENDING — not yet reviewed` |

Current filled rows: **none**. `native_speaker_review_count = 0`.

## Claim boundary

The presence of a language switcher proves only that strings exist and that the
speech locale is set. It does **not** prove that a farmer can understand or act
on the translated text. Any report claim about multilingual usability must cite
a filled row above or be removed.
