# Advisory knowledge-base review (E-02)

Status: **entries present, honesty labels verified; index rebuild required for
the two newly added files**.

The crop-advisory RAG (`POST /ml/advisory`) reads markdown files from
`ml-service/data/advisory_kb/`. `training/build_advisory_index.py` chunks each
`##` section and writes `chunks.json`, `index.faiss` and
`reports/metrics/advisory.json`. Every entry declares `Source title`,
`Source URL`, `Publisher`, `Status` and `Language / keywords`, which the builder
copies into the retrieval metadata and the answer's `sources` list. No LLM or
API key is used (`used_llm_key: false`).

## Inventory (9 markdown entries)

| File | Topic | Source cited | Label |
|---|---|---|---|
| `icar_ipm_tomato.md` | Tomato IPM overview | ICAR KVK portal, https://kvk.icar.gov.in/ | DEMO SUMMARY |
| `kvk_fertiliser_wheat.md` | Wheat nutrient management | ICAR, https://icar.gov.in/ | DEMO SUMMARY |
| `soil_health_seed_treatment.md` | Soil-borne disease / seed treatment | ICAR Rabi Agro-Advisory 2021-22 (PDF) | DEMO SUMMARY |
| `tomato_early_blight.md` | Early blight / fruit rot | ICAR Rabi Agro-Advisory 2021-22 (PDF) | DEMO SUMMARY |
| `tomato_fruit_borer_ipm.md` | Fruit borer / leaf miner IPM | ICAR Kharif Agro-Advisory 2021 (PDF) | DEMO SUMMARY |
| `tomato_nursery_transplant.md` | Nursery and transplanting | ICAR English Kharif Agro-Advisories 2025 (PDF) | DEMO SUMMARY |
| `tomato_quality_temperature.md` | Fruit quality and storage | ICAR Rabi Agro-Advisory 2021-22 (PDF) | DEMO SUMMARY |
| **`ipm_tomato.md`** (added) | Tomato IPM scouting and low-risk options | ICAR KVK portal, https://kvk.icar.gov.in/ | DEMO SUMMARY, no dosage |
| **`fertiliser_wheat.md`** (added) | Wheat nutrient management | ICAR Rabi Agro-Advisory 2021-22 (PDF) | DEMO SUMMARY, no dosage |

The two added entries are **reference-style summaries**, not verbatim source
text. They intentionally give **no chemical dose or fertiliser quantity**; they
tell the reader to obtain the dose from the current label and the local KVK.
Warnings to confirm with the local KVK are on every file. They cross-reference
the existing shorter entries rather than replacing them.

## What was verified

- IPM (tomato) and fertiliser (wheat) entries exist with source title, URL,
  publisher and an explicit non-verbatim status — the E-02 requirement.
- The metadata fields match exactly the keys parsed by
  `build_advisory_index.py:SOURCE_FIELDS`.
- Files are plain markdown under `ml-service/data/advisory_kb/`; no code file
  was changed by this review.

## What was NOT done

- `chunks.json`, `index.faiss` and `reports/metrics/advisory.json` were **not**
  regenerated (generated artifacts and the embedding build are outside this
  documentation task). The committed `advisory.json` still reports
  `chunk_count: 17` from the original 7 documents, `retrieval: faiss`,
  `used_llm_key: false`. The two new entries are therefore in the KB on disk but
  **not yet retrievable** until the index is rebuilt.
- No source PDF was re-downloaded and no dose was independently verified.
  Local KVK review is still pending (see `docs/iot-and-advisory.md` honesty
  notes).

## Rebuild to activate the new entries

```sh
cd ml-service
python training/build_advisory_index.py
python -c "import json; d=json.load(open('../reports/metrics/advisory.json')); print(d['chunk_count'], d['documents'].__len__(), d['retrieval'])"
```

Expect `chunk_count` to rise above 17 and `documents` to list 9 files. If the
embedding model is unavailable the builder falls back to `retrieval: "keyword"`
and still indexes all markdown entries. After rebuilding, quote the new
`advisory.json` values, not the numbers in this document.
