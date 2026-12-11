#!/usr/bin/env python3
"""Print report Section 12 tables from reports/metrics/*.json.

No result values are hard-coded here: a missing file or key prints
NOT AVAILABLE. §12.4 prints the pilot's own data_source label verbatim.
"""
import json
from pathlib import Path
from typing import Any

METRICS = Path(__file__).resolve().parents[1] / "reports" / "metrics"
NA = "NOT AVAILABLE"


def load(name: str) -> dict:
    path = METRICS / name
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def value(data: dict, key: str) -> Any:
    v = data.get(key)
    return NA if v is None or v == "" else v


def source(data: dict) -> str:
    return str(value(data, "data_source"))


def section_12_1(forecast: dict) -> None:
    print(f"### 12.1 Forecast (data_source: {source(forecast)})")
    print("| Crop | MAPE LSTM | MAPE XGB | MAPE Ensemble | Improvement vs ARIMA |")
    print("|---|---:|---:|---:|---:|")
    crops = forecast.get("crops", [])
    if not crops:
        print(f"| {NA} | {NA} | {NA} | {NA} | {NA} |")
        return
    lstm = load("lstm.json")
    ensemble = load("ensemble.json")
    best = ensemble.get("best", {}) if isinstance(ensemble, dict) else {}
    lstm_weight = best.get("lstm_weight")
    arima = forecast.get("arima_baseline") or {}
    for row in crops:
        # The LSTM is ONE global model, so there is no per-crop LSTM MAPE. Only
        # report an ensemble MAPE where it is mathematically exact: when the
        # tuned weight is 0 (or 1) the blend collapses to a single model.
        ensemble_mape = NA
        if lstm_weight == 0.0:
            ensemble_mape = row.get("mape_xgb", NA)
        elif lstm_weight == 1.0:
            ensemble_mape = lstm.get("mape_lstm", NA)
        improvement = NA
        # ARIMA is fitted on one representative crop/market pair only.
        if (
            row.get("crop") == arima.get("crop")
            and row.get("mape_xgb") is not None
            and arima.get("mape_arima") is not None
        ):
            improvement = round(arima["mape_arima"] - row["mape_xgb"], 2)
        print(
            f"| {value(row, 'crop')} | {NA} | "
            f"{value(row, 'mape_xgb')} | {ensemble_mape} | {improvement} |"
        )
    if lstm.get("mape_lstm") is not None:
        print(
            f"\nGlobal LSTM (single model, all crops): MAPE {lstm['mape_lstm']}%, "
            f"RMSE {lstm.get('rmse_lstm', NA)}, accuracy {lstm.get('accuracy_lstm', NA)}%, "
            f"status {lstm.get('status', NA)}."
        )
    if lstm_weight is not None:
        print(
            f"Ensemble weight tuned by walk-forward refit on the final holdout weeks "
            f"(grid {ensemble.get('grid_step', NA)} step): LSTM {lstm_weight}, "
            f"XGB {best.get('xgb_weight', NA)}; holdout MAPE at the chosen weight "
            f"{best.get('mape', NA)}% (XGB alone {ensemble.get('xgb_only_holdout_mape', NA)}%)."
        )
    if arima:
        print(
            f"ARIMA baseline ({arima.get('crop', NA)}/{arima.get('market', NA)}): "
            f"MAPE {arima.get('mape_arima', NA)}%, status {arima.get('status', NA)}."
        )
    note = forecast.get("ensemble_note")
    if note:
        print(f"\nNote: {note}")


def section_12_2(pricing: dict) -> None:
    print(f"\n### 12.2 Pricing (data_source: {source(pricing)})")
    print("| Mean deviation | Price realisation improvement | Within-band % | Buyer rejection rate |")
    print("|---:|---:|---:|---:|")
    print(
        f"| {value(pricing, 'deviation_pct')} | "
        f"{value(pricing, 'realisation_improvement_pct')} | "
        f"{value(pricing, 'within_band_pct')} | "
        f"{value(pricing, 'buyer_rejection_rate_pct')} |"
    )
    if pricing.get("msp_compliance_pct") is not None:
        print(f"\nMSP compliance (MSP-eligible crops, pre-floor rule): {pricing['msp_compliance_pct']}%")
    premiums = pricing.get("grade_premiums")
    print(f"\nGrade premiums: {premiums if premiums else NA}")
    note = pricing.get("note")
    if note:
        print(f"Note: {note}")


def section_12_3(chatbot: dict) -> None:
    print(f"\n### 12.3 NLP / training (data_source: {source(chatbot)})")
    print("| Language | Held-out rows | Intent accuracy | User satisfaction |")
    print("|---|---:|---:|---:|")
    per_language = chatbot.get("per_language", {})
    if not per_language:
        print(f"| {NA} | {NA} | {NA} | {NA} |")
    else:
        for lang, row in per_language.items():
            print(
                f"| {lang} | {value(row, 'rows')} | {value(row, 'accuracy')} | "
                f"{value(row, 'user_satisfaction')} |"
            )
    model = chatbot.get("model")
    if model:
        print(f"\nModel: {model}")
    if chatbot.get("total_rows") is not None:
        print(f"Total template rows: {chatbot['total_rows']}")
    caveat = chatbot.get("caveat")
    if caveat:
        print(f"Caveat: {caveat}")


def section_12_4(pilot: dict) -> None:
    label = source(pilot)  # printed verbatim: SIMULATED or REAL
    duration = pilot.get("duration_weeks", pilot.get("duration_weeks_simulated"))
    print(f"\n### 12.4 Pilot KPIs (data_source: {label})")
    print(f"Caption: {value(pilot, 'caption')}")
    print(f"Note: {value(pilot, 'note')}")
    print("| KPI | Value |")
    print("|---|---:|")
    for key, heading in (
        ("participants", "Participants"),
        ("income_change_pct", "Income change %"),
        ("post_harvest_loss_change_pct", "Post-harvest loss change %"),
        ("hours_to_find_buyer", "Hours to find buyer"),
        ("transparency_score", "Transparency score"),
        ("fpo_volume_quintals", "FPO volume (quintals)"),
        ("duration_weeks", "Duration (weeks)"),
    ):
        displayed = duration if key == "duration_weeks" else pilot.get(key)
        print(f"| {heading} | {NA if displayed is None or displayed == '' else displayed} |")
    method = pilot.get("method")
    if method:
        print(f"\nMethod: {method}")


def main() -> None:
    section_12_1(load("forecast_summary.json"))
    section_12_2(load("pricing.json"))
    section_12_3(load("chatbot_per_language.json"))
    section_12_4(load("pilot.json"))


if __name__ == "__main__":
    main()
