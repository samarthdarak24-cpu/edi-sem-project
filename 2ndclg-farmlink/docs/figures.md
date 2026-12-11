# Figures, captions and page breaks (R-10)

This file holds the **publisher-ready figure inventory** for the KisanNexus
report and the placement rule for Fig 4.2. It is the documentation-side fix for
R-10; the PDF itself has **not** been reflowed (see status at the end).

## Figure inventory

| Fig | Subject | Caption (final wording) | Source asset | Placement |
|---|---|---|---|---|
| 3.1 | System context | "Fig 3.1. System context: farmer, FPO, buyer and administrator roles around the KisanNexus platform." | `sih_technical_approach_final.png` (repo root) | §3, keep caption with image |
| 4.1 | Voice assistant pipeline | "Fig 4.1. Voice request path: browser audio → Pipecat transport → Sarvam STT/LLM/TTS → tool calls to the backend APIs." | `docs/architecture.md` (high-level flow block) | §4, keep with image |
| **4.2** | **Built architecture** | **"Fig 4.2. Built KisanNexus stack: Vite PWA presentation and role dashboards, nginx gateway, FastAPI backend plus ML service, PostgreSQL/MongoDB/Redis/MinIO, and a PostgreSQL hash-chain ledger. Kafka and Hyperledger Fabric are scale-out phase items, not deployed."** | `sih-technical-approach-slide.html` (repo root); text diagram below | Immediately **below** its caption on page 7 |
| 5.1 | Transaction lifecycle | "Fig 5.1. Order and escrow lifecycle from listing to payment release." | `src/components/dashboard/*`, `server/src/routes/*` | §5 |
| 6.1 | Advisory RAG | "Fig 6.1. Offline crop advisory: ICAR/KVK-style markdown KB → FAISS chunks → extractive answer with sources." | `docs/iot-and-advisory.md` (N-07) | §6 |

## Fig 4.2 — caption and page-break rule (the R-10 defect)

**Defect recorded in `docs/report_fixes.md`:** in the original 18-page report the
Fig 4.2 caption was stranded on page 6 while the image appeared on page 7.

**Corrected placement:** the caption above is printed on page 7 with the figure
directly beneath it; the stranded caption on page 6 is removed. One figure, one
caption, same page, never split.

### Reproduction text (what replaces the old caption)

> Fig 4.2 appears immediately below its caption on page 7; the caption
> previously stranded on page 6 is removed. The figure shows the built stack:
> Presentation (Vite PWA + role dashboards), nginx gateway, FastAPI backend +
> ML service, PostgreSQL/MongoDB/Redis, and a Postgres hash-chain ledger. Kafka
> and Hyperledger Fabric are marked 'scale-out phase' rather than deployed.

### HTML-to-PDF rule

```css
figure { break-inside: avoid; page-break-inside: avoid; }
figcaption { break-after: avoid; page-break-after: avoid; }
#fig-4-2 { break-before: page; page-break-before: always; }
```

Place `<figcaption>` immediately before the `<img>` of the architecture diagram
inside the same `<figure>` with `id="fig-4-2"`.

### LaTeX equivalent

```latex
\newpage
\begin{figure}[htbp]
  \centering
  \includegraphics[width=\textwidth]{sih_technical_approach_final}
  \caption{Built KisanNexus stack: Vite PWA presentation and role dashboards,
  nginx gateway, FastAPI backend plus ML service, PostgreSQL/MongoDB/Redis/
  MinIO, and a PostgreSQL hash-chain ledger. Kafka and Hyperledger Fabric are
  scale-out phase items, not deployed.}
  \label{fig:architecture}
\end{figure}
\newpage
```

`[htbp]` plus `break-inside: avoid` keeps caption and image together; the
explicit `\newpage` guarantees the figure starts on page 7 rather than leaving
a caption at the foot of page 6.

## Architecture figure content (text form, safe to reflow)

```
 Farmers / FPOs / Buyers / Admins
              |
     Vite PWA + role dashboards  (src/)
              |
          nginx gateway          (gateway config)
              |
   FastAPI backend (backend/) + ML service (ml-service/)
              |
   PostgreSQL | MongoDB | Redis | MinIO
              |
   PostgreSQL hash-chain ledger (ledger_entries, /api/ledger/verify)

  Scale-out phase (NOT deployed): Kafka/Redpanda, Hyperledger Fabric
```

This is the same stack described in `docs/architecture.md`,
`docs/migration-plan.md` §3 and `docs/iot-and-advisory.md`; no component is
shown as deployed unless it exists in `docker-compose.yml`.

## Honest status

- Proposed caption text and page-break rule: **ready** (`docs/report_fixes.md`
  R-10, pages 6–7).
- PDF reflow: **NOT applied** — `docs/report_fixes.md` records "NOT applied —
  moving the Fig 4.2 caption requires reflow of the original layout". The
  corrected PDF is a text-replacement copy, not a re-typeset document.
- Page number "7" is the target from the original report's layout, not a
  measured page in the corrected PDF. Verify after any re-typeset.
