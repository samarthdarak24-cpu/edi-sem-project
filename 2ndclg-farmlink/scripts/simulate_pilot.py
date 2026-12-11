#!/usr/bin/env python3
"""Write an explicitly SIMULATED pilot projection to reports/metrics/pilot.json.

There are no real pilot participants in this repository. The numbers below are
a deterministic scenario model (fixed seed), NOT observed outcomes, and must
never be quoted as results of a 25-farmer pilot.
"""
import json
import random
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "reports" / "metrics" / "pilot.json"
SEED = 20261129


def main() -> None:
    rng = random.Random(SEED)
    # Draws are scenario parameters, not sampled participants: participants = 0.
    income = round(12.0 + 9.0 * rng.random(), 2)
    loss = round(-(8.0 + 7.0 * rng.random()), 2)
    buyer_hours = round(4.0 + 3.0 * rng.random(), 2)
    transparency = round(3.4 + 1.0 * rng.random(), 2)
    volume = 250 + 120 * rng.random()

    payload = {
        "data_source": "SIMULATED",
        "label": "SIMULATED",
        "caption": "SIMULATED pilot projection — illustrative scenario, not observed user outcomes",
        "note": "Illustrative only. Figures come from a deterministic scenario seed; no real participants, no field pilot, no measured outcomes.",
        "participants": 0,
        "real_user_count": 0,
        "simulated_farmer_count": 25,
        "duration_weeks_simulated": 6,
        "income_change_pct": income,
        "post_harvest_loss_change_pct": loss,
        "hours_to_find_buyer": buyer_hours,
        "transparency_score": transparency,
        "fpo_volume_quintals": round(volume, 2),
        "method": (
            f"Deterministic scenario model (Python random.Random seed={SEED}); "
            "no participant data was collected or used."
        ),
        "generated_by": "scripts/simulate_pilot.py",
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print("pilot.json written (data_source=SIMULATED, participants=0, illustrative only)")


if __name__ == "__main__":
    main()
