# Section 12 tables (generated)

Produced by `python scripts/make_report_tables.py` on 2026-11-29.
No value below is typed by hand: every cell is read from reports/metrics/*.json,
and a missing file or key prints NOT AVAILABLE.

### 12.1 Forecast (data_source: SIMULATED)
| Crop | MAPE LSTM | MAPE XGB | MAPE Ensemble | Improvement vs ARIMA |
|---|---:|---:|---:|---:|
| Maize | NOT AVAILABLE | 1.22 | 1.22 | NOT AVAILABLE |
| Onion | NOT AVAILABLE | 1.33 | 1.33 | NOT AVAILABLE |
| Potato | NOT AVAILABLE | 1.5 | 1.5 | NOT AVAILABLE |
| Tomato | NOT AVAILABLE | 1.1 | 1.1 | NOT AVAILABLE |
| Wheat | NOT AVAILABLE | 1.12 | 1.12 | 2.97 |

Global LSTM (single model, all crops): MAPE 3.96%, RMSE 107.81, accuracy 96.04%, status TRAINED.
Ensemble weight tuned on validation only (grid 0.05 step): LSTM 0.0, XGB 1.0; validation MAPE at the chosen weight 0.0006%.
ARIMA baseline (Wheat/Pune): MAPE 4.09%, status TRAINED.

Note: Weight tuned on validation (grid 0.00..1.00 step 0.05): TUNED. lstm_weight share, XGB share = 1 - weight.

### 12.2 Pricing (data_source: SIMULATED)
| Mean deviation | Price realisation improvement | Within-band % | Buyer rejection rate |
|---:|---:|---:|---:|
| 3.72 | NOT AVAILABLE | 71.23 | NOT AVAILABLE |

MSP compliance (MSP-eligible crops, pre-floor rule): 83.23%

Grade premiums: {'C': -15.0, 'B': 0.0, 'A': 10.0, 'A+': 25.0}
Note: Mandi modal price is used as a realised-price proxy; no platform transactions exist yet. MSP compliance is computed on MSP-eligible crops before the rule's MSP floor is applied; MSP rows are transcribed and require official PDF verification.

### 12.3 NLP / training (data_source: TEMPLATE_EXPANDED)
| Language | Held-out rows | Intent accuracy | User satisfaction |
|---|---:|---:|---:|
| hi | 18 | 100.0 | NOT AVAILABLE |
| mr | 13 | 100.0 | NOT AVAILABLE |
| kn | 19 | 89.47 | NOT AVAILABLE |
| te | 19 | 84.21 | NOT AVAILABLE |
| ta | 15 | 100.0 | NOT AVAILABLE |
| pa | 14 | 100.0 | NOT AVAILABLE |

Model: TF-IDF char n-grams + LogisticRegression (IndicBERT not installed)
Total template rows: 324
Caveat: Texts are template expansions of a handful of phrasings per intent, so held-out rows share wording with the training set and accuracy is optimistic. Per-language test sets are small (see 'rows'); treat these numbers as a smoke test of the fallback, not as a generalisation claim.

### 12.4 Pilot KPIs (data_source: SIMULATED)
Caption: SIMULATED pilot projection — illustrative scenario, not observed user outcomes
Note: Illustrative only. Figures come from a deterministic scenario seed; no real participants, no field pilot, no measured outcomes.
| KPI | Value |
|---|---:|
| Participants | 0 |
| Income change % | 12.21 |
| Post-harvest loss change % | -12.7 |
| Hours to find buyer | 4.47 |
| Transparency score | 4.36 |
| FPO volume (quintals) | 297.37 |
| Duration (weeks) | 6 |

Method: Deterministic scenario model (Python random.Random seed=20261129); no participant data was collected or used.
