# MSP source note

`msp_rates.csv` holds the 2025–26 MSP rates (Rs per quintal) for mandated crops.

**Verification status: VERIFIED against the official PIB releases on 2026-11-29.**

- Rabi 2025–26: PIB release 2065310, 16 Oct 2024 —
  https://www.pib.gov.in/PressReleasePage.aspx?PRID=2065310
- Kharif 2025–26: PIB release 2131986, 28 May 2025 —
  https://www.pib.gov.in/PressReleasePage.aspx?PRID=2131986

The row-by-row evidence table is in `MSP_VERIFICATION.md`. Tomato, onion and
potato are marked `NO_MSP`; the fair-price engine must not apply a floor to
them.

Related data note: the data.gov.in mandi resource ID
`9ef84268-d588-465a-a308-a864a43d0070` is confirmed, but its API returns current
prices only and requires an API key. The three-year weekly history used for
model training is **SIMULATED** (see `README.md`), not an official historical
series. No claim of official verification of the history is made here.
