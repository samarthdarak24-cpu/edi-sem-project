# Source label for `ndvi_districts.csv`

**SYNTHETIC — NOT satellite-derived, NOT measured on any farm.**

Every row of `ndvi_districts.csv` carries `data_source=SYNTHETIC`. The values
were generated locally with a deterministic seasonal formula
(`base + amplitude * cos(2π * (month - peak) / 12)` plus a small fixed noise
term, seeded by row index) for five example districts across 2026-01..2026-12.

This file exists so that a demo FPO crop-health map has a stable, reproducible
input. It MUST NOT be presented as:

- real NDVI from Sentinel-2 / LANDSAT or any other satellite,
- an agronomic recommendation,
- a measurement of any real farmer's field or yield.

To replace it with real data, keep the same schema
(`district,state,month,crop,ndvi,data_source`), set `data_source` to the real
provider and date of acquisition, and update the FPO dashboard label from
"SYNTHETIC demo layer" to the real provenance. No such real feed is configured
in this repository.
