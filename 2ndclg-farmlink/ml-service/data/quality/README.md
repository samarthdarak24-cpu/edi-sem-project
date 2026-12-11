# Quality dataset (SYNTHETIC)

## What this is

`ml-service/training/build_quality_data.py` generates **1,360 procedurally
synthetic images** of tomato-like produce on a dark background. They are not
photographs and no real produce was photographed.

| Split | Images | Per grade |
|---|---:|---|
| train | 880 | 220 each of A+, A, B, C |
| val | 240 | 60 each |
| test | 240 | 60 each |

Generation seed: `20261129` (deterministic — re-running reproduces the same images).

## Labelling rule (the label is the generation parameter)

| Grade | Blemishes drawn | Colour | Size variance |
|---|---|---|---|
| A+ | 0 | ripe red, uniform (≈ RGB 201,42,36) | tight (±8 %) |
| A | 1–2 | near-uniform (≈ 186,62,42) | ±14 % |
| B | 3–5 | noticeable variation (≈ 168,92,52) | ±22 % |
| C | 6–11 | dull / overripe (≈ 138,112,66) | ±34 % |

Because the grade is *derived from* the drawing parameters, the label is exact
by construction — there is no human annotation and therefore no inter-annotator
agreement to report.

## What this dataset can and cannot show

**Can:** that the training pipeline runs end to end, and that a ResNet-50 can
separate these four classes. Useful as a smoke test and as a demo.

**Cannot:** support any claim about real farmer photographs. The only
discriminative cues are colour and blemish count, both of which were used to
generate the label. A model trained here will happily learn "brown = grade C"
and will not reliably detect bruising, pest damage, or ripeness in a real photo.

Any published number must carry `SYNTHETIC` and must not be presented as field
accuracy. A real, licence-clear dataset is still required before Q-02 counts as
satisfied for production use.

## How to regenerate

```sh
docker compose exec -T ml-service sh -lc "cd /app/training && python build_quality_data.py"
docker compose exec -T ml-service sh -lc "cd /app/training && python train_quality.py"
```

Metrics land in `reports/metrics/quality.json`; weights in
`models/quality_resnet50.pt`.
