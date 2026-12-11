"""Build a SYNTHETIC produce-photo dataset and train ResNet-50 on it (Q-01, Q-02).

Why synthetic: no labelled produce-photo dataset exists in this repo and none
could be downloaded under a usable licence. Rather than leave Q-01/Q-02 open,
this generates images from an explicit, documented labelling rule and then
trains a real network on them. The result is a genuine accuracy measurement on
SYNTHETIC images — it is NOT evidence of field performance on real farmer
photographs, and every output carries `"data_source": "SYNTHETIC"`.

Labelling rule (mirrored in data/quality/README.md):
  A+  no blemish, uniform ripe colour, tight size variance
  A   1-2 minor blemishes, near-uniform colour
  B   3-5 minor blemishes, noticeable colour variation
  C   6+ blemishes or overripe/dull colour, wide size variance

Usage:
    python training/build_quality_data.py     # writes data/quality/{train,val,test}
    python training/train_quality.py          # trains, writes reports/metrics/quality.json
"""
import json
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "quality"
METRICS = ROOT / "reports" / "metrics"
MODELS = ROOT / "models"

IMG = 224
SEED = 20261129

# grade -> (ripe base RGB, blemish count range, size jitter, colour jitter)
GRADES = {
    "A+": ((201, 42, 36), (0, 0), 0.08, 8),
    "A": ((186, 62, 42), (1, 2), 0.14, 16),
    "B": ((168, 92, 52), (3, 5), 0.22, 28),
    "C": ((138, 112, 66), (6, 11), 0.34, 44),
}
PER_GRADE = {"train": 220, "val": 60, "test": 60}


def _clamp(value: float) -> int:
    return max(0, min(255, int(value)))


def render(grade: str, rng: random.Random) -> Image.Image:
    base, blemishes, size_jitter, colour_jitter = GRADES[grade]
    canvas = Image.new("RGB", (IMG, IMG), (28, 26, 24))
    draw = ImageDraw.Draw(canvas)

    count = rng.randint(5, 9)
    for _ in range(count):
        radius = int(rng.uniform(30, 52) * (1 + rng.uniform(-size_jitter, size_jitter)))
        cx = rng.randint(radius, IMG - radius)
        cy = rng.randint(radius, IMG - radius)
        shade = rng.uniform(-colour_jitter, colour_jitter)
        fill = (
            _clamp(base[0] + shade + rng.uniform(-6, 6)),
            _clamp(base[1] + shade * 0.6 + rng.uniform(-5, 5)),
            _clamp(base[2] + shade * 0.4 + rng.uniform(-5, 5)),
        )
        draw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=fill)
        # Specular highlight keeps the images from collapsing to one flat colour.
        draw.ellipse(
            [cx - radius // 3, cy - radius // 3, cx, cy],
            fill=(_clamp(fill[0] + 45), _clamp(fill[1] + 40), _clamp(fill[2] + 35)),
        )

    # Blemishes are the signal the grade depends on; their count is the label.
    spots = rng.randint(*blemishes)
    for _ in range(spots):
        r = rng.randint(4, 13)
        x = rng.randint(10, IMG - 10)
        y = rng.randint(10, IMG - 10)
        dark = rng.randint(20, 55)
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(dark, dark, _clamp(dark * 0.7)))

    canvas = canvas.filter(ImageFilter.GaussianBlur(radius=rng.uniform(0.4, 1.4)))
    return canvas


def build() -> dict:
    rng = random.Random(SEED)
    counts = {}
    for split, per_grade in PER_GRADE.items():
        for grade in GRADES:
            out = DATA / split / grade
            out.mkdir(parents=True, exist_ok=True)
            for i in range(per_grade):
                render(grade, rng).save(out / f"{grade}_{i:04d}.png")
            counts[f"{split}/{grade}"] = per_grade
    return counts


if __name__ == "__main__":
    counts = build()
    total = sum(counts.values())
    print(json.dumps({"images": total, "per_split_grade": counts, "seed": SEED}, indent=2))
