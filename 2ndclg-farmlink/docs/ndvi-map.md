# P-07: FPO crop-health map — data contract (frontend not modified)

This document describes how an FPO dashboard **could** consume the synthetic
NDVI dataset. No frontend file was changed by this work; the map itself is not
rendered yet. The input file is
`ml-service/data/ndvi_districts.csv` and its provenance is documented in
`ml-service/data/ndvi_districts.SOURCE.md`.

> **Label: SYNTHETIC.** Every row has `data_source=SYNTHETIC`. The map must
> display a visible "SYNTHETIC demo layer — not real satellite data" badge.

## CSV schema

| column | type | example | meaning |
| --- | --- | --- | --- |
| `district` | string | `Nashik` | district name (join key) |
| `state` | string | `Maharashtra` | state name |
| `month` | `YYYY-MM` | `2026-02` | observation month |
| `crop` | string | `wheat` | dominant crop for the sample |
| `ndvi` | float 0..1 | `0.600` | synthetic normalised difference vegetation index |
| `data_source` | string | `SYNTHETIC` | provenance label; never drop this column |

## Suggested backend delivery

1. Read the CSV once at startup (or via an admin-only refresh job) and cache a
   `dict[(district, month)] -> ndvi` in memory. The file has 60 rows; no database
   migration is needed for the demo.
2. Expose `GET /api/fpo/crop-health?month=YYYY-MM` returning only the aggregate
   fields above, e.g.:
   ```json
   {
     "month": "2026-02",
     "data_label": "SYNTHETIC",
     "features": [
       {"district": "Nashik", "state": "Maharashtra", "crop": "wheat", "ndvi": 0.6, "data_source": "SYNTHETIC"}
     ]
   }
   ```
   The main agent routes this module in `main.py` if the endpoint is added.
3. Set `Cache-Control: public, max-age=3600` — the data is static per month.

## Suggested map rendering (for a future frontend change)

- Join `features` to district polygons by `district` + `state`. If no polygon
  matches, render a labelled point instead of silently dropping the row.
- Colour scale (fixed, so months are comparable):

  | NDVI | colour | interpretation (demo only) |
  | --- | --- | --- |
  | < 0.30 | `#d94f4f` | low |
  | 0.30–0.45 | `#e6b34a` | moderate |
  | 0.45–0.60 | `#7fbf5a` | good |
  | > 0.60 | `#2f8f46` | high |

- Add a month selector (12 values from the CSV), a legend, the SYNTHETIC badge,
  and a tooltip with district / crop / NDVI / month.
- Use a canvas or SVG choropleth; keep the polygon data local so no external
  tile provider receives FPO browsing data.

## Correctness and honesty checks

- Reject `ndvi` outside `[0, 1]` and unknown months rather than clamping quietly.
- Show the `data_source` value in the UI; if it is anything other than
  `SYNTHETIC`, require a documented real provider before removing the badge.
- Do not compute yield forecasts, insurance scores or advisories from this
  synthetic layer — it is a UI/demo contract only.
