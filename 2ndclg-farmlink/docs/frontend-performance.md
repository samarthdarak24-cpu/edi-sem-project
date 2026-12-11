# Frontend performance & accessibility (U-08 / U-09)

Measured on branch `kisannexus-alignment`, Windows, Node 24.19.0, npm 11.17.0,
Vite 8.2.2, Lighthouse 13.6.0, Chrome at
`C:\Program Files\Google\Chrome\Application\chrome.exe`.
Every number below was **observed**; no score is estimated.

## How to reproduce

```powershell
# from 2ndclg-farmlink
npm i -D lighthouse
npm run build
node reports/lighthouse/measure-first-load.mjs

# serve the production build
npx vite preview --host 127.0.0.1 --port 4173

# in another shell
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
npx lighthouse http://127.0.0.1:4173/ --chrome-flags="--headless --no-sandbox" `
  --output=json --output-path=reports/lighthouse/home-mobile.json --quiet

# explicit Slow 3G (400 kbps / 400 ms RTT / 4x CPU)
npx lighthouse http://127.0.0.1:4173/ --config-path=reports/lighthouse/slow-3g-config.json `
  --chrome-flags="--headless --no-sandbox" `
  --output=json --output-path=reports/lighthouse/home-mobile-slow3g.json --quiet

node reports/lighthouse/summary.mjs reports/lighthouse/home-mobile.json
node reports/lighthouse/summary.mjs reports/lighthouse/home-mobile-slow3g.json
node reports/lighthouse/smoke.mjs

npm run lint
node --test test/guard-predicate.test.mjs
```

`measure-first-load.mjs` parses `dist/index.html`, collects every `.js`
`src`/`modulepreload` href, gzips each file at level 9 and sums the bytes.
It exits non-zero at >= 150,000 bytes.

## What changed

* `src/App.tsx`
  * `ProductDetailModal` and `QuoteRequestModal` are typed `React.lazy` chunks,
    mounted only while `selectedProduct` / `quoteModalProduct` is set.
  * `DashboardPlaceholder` uses an explicit typed lazy wrapper so the
    `{ role, title }` props survive (the generic helper in `LazyExports.tsx`
    erases props). This is what pulled Recharts into the entry graph.
  * `SystemProvider` (Dexie/store) and the `BackendSync` store imports are
    deferred; the provider chunk is warmed in parallel with the entry chunk so
    it does not add a serial Slow-3G round trip.
  * The footer now shares the route's `Suspense` boundary, which removed the
    layout shift caused by rendering it above an unresolved lazy route.
* `src/components/InitialLoader.tsx` — `motion.div`/`AnimatePresence` replaced
  with inline CSS transitions; added `role="progressbar"` with aria values.
* `src/components/Navbar.tsx` — mobile drawer enter/exit done with CSS
  transitions; added `aria-label`, `aria-expanded`, `aria-controls`,
  `aria-current` and a larger menu tap target.
* `vite.config.ts` — the old fixed `manualChunks` (charts/motion/react/vendor/
  router/api) created a cycle that hoisted React into the `charts` chunk and
  preloaded ~183 KB gzip of chart + motion code on every visit. Only the
  voice/AI stack keeps an explicit chunk; everything else splits naturally at
  `import()` boundaries.
* `package.json` / `package-lock.json` — `lighthouse` dev dependency only.
* `reports/lighthouse/**`, `docs/frontend-performance.md` — new artifacts.

No route, route guard, modal behaviour or `DashboardZone` lookup was removed;
the smoke check confirms home renders and `/farmer/marketplace` redirects to
login when unauthenticated, with no page errors.

## First-load JS (target < 150,000 bytes gzip)

| | before | after |
|---|---:|---:|
| total gzip bytes | **438,019** | **95,582** |

Before (from `dist/index.html`): `vendor` 132,618; `charts` 112,430;
`motion` 70,150; `react` 55,572; `index` 30,907; `api` 16,696;
`router` 13,985; `http` 3,480; `api-client` 1,512; `session-expiry` 241;
`rolldown-runtime` 428.

After (final build): `index` 90,446; `jsx-runtime` 2,992;
`createLucideIcon` 800; `preload-helper` 675; `rolldown-runtime` 428;
`session-expiry` 241. Recharts, framer-motion, the dashboard zone and the
Dexie store are now dynamic chunks and are **not** referenced by
`dist/index.html`.

Intermediate totals measured during the work: 427,038 (modals/placeholder
split but old chunk config), 147,295 (natural chunking), 147,284 (footer inside
Suspense), 95,530 (deferred provider), 95,582 (warm import).

## Lighthouse (mobile, simulated throttling)

Final build; raw JSON in `reports/lighthouse/home-mobile.json` and
`reports/lighthouse/home-mobile-slow3g.json`.

| metric | default mobile (Slow 4G) | explicit Slow 3G |
|---|---:|---:|
| Performance | **67** | **42** |
| Accessibility | **95** | **95** |
| Best practices | 100 | 100 |
| SEO | 92 | 92 |
| FCP | 1.5 s | 3.8 s |
| LCP | 4.6 s | 14.8 s |
| TBT | 520 ms | 640 ms |
| CLS | 0 | 0 |
| Speed Index | 4.8 s | 10.4 s |
| TTI | 4.6 s | 14.9 s |

Default throttling from the report: 150 ms RTT, 1638.4 kbps, 4x CPU.
Slow 3G config: 400 ms RTT, 400 kbps, 4x CPU.

### PWA

**No PWA score was observed.** Lighthouse 13.6.0 no longer emits a `pwa`
category or PWA audits; the report categories are performance,
accessibility, best-practices, seo and agentic-browsing. The app does ship a
manifest, icons, a service worker registration in `src/main.tsx` and an
offline outbox, but this run did not score them.

## Verification results

* `npm run build` — pass (`tsc -b --noEmit && vite build`).
* `npm run lint` — exit 0 (pre-existing warnings in unrelated files; none in
  the edited files).
* `node --test test/guard-predicate.test.mjs` — 5 tests, 5 pass, 0 fail.
* Lighthouse JSON files exist and parse (`summary.mjs` reads both).
* `node reports/lighthouse/smoke.mjs` — home rendered (8,178 text chars),
  guarded farmer route redirected to login, no page errors.

## Still unmet / not proven

1. **U-09 detail**: Lighthouse accessibility is 95 (>= 90 target met), but two
   binary audits still fail: `color-contrast` (four 11 px Footer headings and
   the copyright line in `src/components/Footer.tsx`, contrast 3.38 / 3.87)
   and `heading-order` (a landing-page `<h3>` at `section.py-10 .glass-card`
   and a Footer `<h4>`). Those source files are outside this task's file
   ownership, so they were not changed. The checklist's 48 px targets, labels and tap-to-speak
   items are not Lighthouse metrics and were not verified here.
2. **U-08 Slow 3G**: the app does load and render, and first-load JS is well
   under 150 KB, but the observed Slow-3G Performance score is 42 (LCP 14.8 s).
   No performance-score threshold was specified, so this is reported rather
   than claimed as "fast". LCP is dominated by the externally hosted Google
   Fonts stylesheet/font files (`index.html`, outside ownership) and the
   intro-loader delay.
3. **PWA**: no score available from this Lighthouse version (see above).
4. Bundle-size warning remains for the lazily loaded `DashboardZone`
   (~127 KB gzip); it is not on the first-load path.
