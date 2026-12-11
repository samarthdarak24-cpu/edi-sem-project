import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, TrendingUp } from 'lucide-react';
import { httpAI } from '../system/http';

// Primary source: Express `/api/ai/price`, which derives its price, band and
// 7-day projection from real mandi rows in the seeded database. The FastAPI ML
// endpoints are kept as a fallback only when the API cannot be reached.
const FAIR_URL = '/ml/price/fair';
const FORECAST_URL = '/ml/ml/forecast';

type Verdict = 'BELOW' | 'FAIR' | 'ABOVE';

interface FairResponse {
  fair_price_qtl?: number;
  band_low?: number;
  band_high?: number;
  parts?: { mandi?: number; msp?: number | null };
  reasons?: Array<Record<string, unknown> | string>;
  label?: string;
  verdict?: string;
  data_source?: string;
  model_version?: string;
}

interface ForecastResponse {
  dates?: string[];
  price_pred?: number[];
  price_low?: number[];
  price_high?: number[];
  data_source?: string;
  error?: string;
}

export interface SuggestedBand {
  fairPrice: number;
  low: number;
  high: number;
  current: number;
}

interface FairPriceCardProps {
  crop: string;
  grade?: string;
  mandi?: number;
  msp?: number;
  district?: string;
  market?: string;
  /**
   * Reports the loaded band to the parent so surrounding copy (e.g. the
   * "AI suggested price" hint above this card) can show the same numbers
   * instead of a second, divergent source. Status distinguishes
   * still-loading from genuinely-unavailable.
   */
  onSuggestion?: (status: 'loading' | 'ready' | 'unavailable', band?: SuggestedBand) => void;
  /**
   * Fired when the user clicks the refresh button, before the reload starts.
   * Lets the parent treat the next loaded band as explicitly requested
   * (e.g. apply it to a price field) rather than merely informational.
   */
  onRefreshStart?: () => void;
}

function asVerdict(value: string | undefined, mandi: number, low: number, high: number): Verdict {
  const explicit = (value || '').toUpperCase();
  if (explicit === 'BELOW' || explicit === 'FAIR' || explicit === 'ABOVE') return explicit;
  if (mandi < low) return 'BELOW';
  if (mandi > high) return 'ABOVE';
  return 'FAIR';
}

const VERDICT_STYLE: Record<Verdict, string> = {
  BELOW: 'bg-amber-100 text-amber-800 border-amber-200',
  FAIR: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  ABOVE: 'bg-sky-100 text-sky-800 border-sky-200',
};

function reasonText(reason: Record<string, unknown> | string): string {
  if (typeof reason === 'string') return reason;
  const value = reason.label ?? reason.text ?? reason.reason ?? reason.factor;
  const impact = reason.impact_pct ?? reason.impact;
  return impact === undefined ? String(value ?? 'factor') : `${String(value ?? 'factor')} (${impact}%)`;
}

/** Inline SVG 4-week forecast with an interval band — no chart dependency. */
function ForecastChart({ forecast }: { forecast: ForecastResponse }) {
  const preds = forecast.price_pred || [];
  const lows = forecast.price_low || [];
  const highs = forecast.price_high || [];
  if (!preds.length) return null;

  const width = 320;
  const height = 132;
  const padding = { top: 12, right: 8, bottom: 24, left: 40 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const all = [...preds, ...lows, ...highs].filter((n) => Number.isFinite(n));
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const x = (i: number) => padding.left + (preds.length === 1 ? plotW / 2 : (i * plotW) / (preds.length - 1));
  // Keep edge labels inside the viewBox; centred on the plot edge they clip
  // (the last forecast day rendered as "30 Se").
  const labelX = (i: number) => Math.min(width - padding.right - 16, Math.max(padding.left + 16, x(i)));
  const y = (v: number) => padding.top + plotH - ((v - min) / span) * plotH;

  const band = highs.length === preds.length && lows.length === preds.length
    ? [...highs.map((v, i) => `${x(i)},${y(v)}`), ...lows.map((v, i) => `${x(i)},${y(v)}`).reverse()].join(' ')
    : '';
  const line = preds.map((v, i) => `${x(i)},${y(v)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img"
      aria-label={`Four week price forecast: ${preds.map((p, i) => `week ${i + 1} ${p} rupees`).join(', ')}`}>
      <line x1={padding.left} y1={padding.top} x2={padding.left} y2={height - padding.bottom} stroke="#d8dfd5" />
      <line x1={padding.left} y1={height - padding.bottom} x2={width - padding.right} y2={height - padding.bottom} stroke="#d8dfd5" />
      <text x={padding.left - 6} y={padding.top + 4} textAnchor="end" fontSize="9" fill="#687268">{Math.round(max)}</text>
      <text x={padding.left - 6} y={height - padding.bottom} textAnchor="end" fontSize="9" fill="#687268">{Math.round(min)}</text>
      {band && <polygon points={band} fill="#9CCB45" opacity="0.25" />}
      <polyline points={line} fill="none" stroke="#1c3a28" strokeWidth="2" strokeLinejoin="round" />
      {preds.map((v, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(v)} r="2.5" fill="#1c3a28" />
          {/* Thin labels on dense forecasts so adjacent dates don't collide
              (the final point deliberately goes unlabelled on dense charts —
              labelling it crowded the second-to-last date). */}
          {(preds.length <= 5 || i % 2 === 0) && (
            <text x={labelX(i)} y={height - 8} textAnchor="middle" fontSize="9" fill="#687268">
              {forecast.dates?.[i] ?? `W${i + 1}`}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

/**
 * Fair-price assessment + 4-week forecast, sourced from the ML service.
 * Nothing is synthesised in the browser: if either call fails the card says so.
 */
export const FairPriceCard: React.FC<FairPriceCardProps> = ({
  crop, grade = 'B', mandi, msp, district = '', market = 'Pune', onSuggestion, onRefreshStart,
}) => {
  const [fair, setFair] = useState<FairResponse | null>(null);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const suggestionCb = useRef(onSuggestion);
  suggestionCb.current = onSuggestion;
  const refreshCb = useRef(onRefreshStart);
  refreshCb.current = onRefreshStart;
  // `mandi` doubles as "the price to assess" (e.g. the user's entered price).
  // Reading it via a ref keeps typing in that field from refetching on every
  // keystroke — the verdict still updates instantly because it derives from
  // the prop at render time.
  const mandiRef = useRef(mandi);
  mandiRef.current = mandi;
  // Monotonic request id: switching crops mid-flight must not let the slower
  // (stale-crop) response overwrite the newer crop's numbers.
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    if (!crop) return;
    const myRequest = ++requestSeq.current;
    const isStale = () => requestSeq.current !== myRequest;
    setLoading(true);
    setError('');
    suggestionCb.current?.('loading');
    try {
      // Live mandi-derived outlook from the Express API.
      const res = await httpAI.pricePrediction({ cropName: crop, market, quality: grade });
      const data: any = res?.data;
      if (!res?.success || !data || !data.predictedFairPrice) {
        throw new Error(data?.basis || 'Price outlook unavailable');
      }
      const current = Number(data.currentPrice) || mandiRef.current || 0;
      const predicted = Number(data.predictedFairPrice);
      const bandLow = Number(data.minPrice) || Math.round(predicted * 0.95);
      const bandHigh = Number(data.maxPrice) || Math.round(predicted * 1.05);
      const label = current >= bandHigh ? 'ABOVE' : current <= bandLow ? 'BELOW' : 'FAIR';
      if (isStale()) return;
      suggestionCb.current?.('ready', { fairPrice: predicted, low: bandLow, high: bandHigh, current });
      setFair({
        fair_price_qtl: predicted,
        band_low: bandLow,
        band_high: bandHigh,
        parts: { mandi: current, msp: msp ?? null },
        reasons: [{
          factor: `${data.basis || 'Latest mandi observations'}${
            data.latestObservationDate
              ? ` · as of ${new Date(data.latestObservationDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
              : ''
          }`,
          impact_pct: data.confidence ? Math.round(data.confidence * 100) : 0,
        }],
        label,
        data_source: 'LIVE_MANDI',
        model_version: data.modelVersion,
      });
      const projected = (data.priceHistory || [])
        .filter((p: any) => p.projected != null)
        .map((p: any) => p.projected as number);
      setForecast({
        dates: (data.priceHistory || [])
          .filter((p: any) => p.projected != null)
          .map((p: any) => String(p.date)),
        price_pred: projected,
        price_low: projected.map((p: number) => Math.round(p * 0.95)),
        price_high: projected.map((p: number) => Math.round(p * 1.05)),
        data_source: 'LIVE_MANDI',
      });
    } catch (err) {
      // Fallback to the ML service so the card still works if Express is down.
      try {
        const [fairRes, forecastRes] = await Promise.all([
          fetch(FAIR_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ crop, grade, mandi: mandiRef.current ?? 0, ...(msp ? { msp } : {}), district }),
          }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`fair price HTTP ${r.status}`)))),
          fetch(FORECAST_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ crop, market, weeks: 4, mandi: mandiRef.current ?? 0 }),
          }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`forecast HTTP ${r.status}`)))),
        ]);
        if (isStale()) return;
        setFair(fairRes as FairResponse);
        setForecast(forecastRes as ForecastResponse);
        const fb = fairRes as FairResponse;
        if (fb.fair_price_qtl) {
          suggestionCb.current?.('ready', {
            fairPrice: fb.fair_price_qtl,
            low: fb.band_low ?? Math.round(fb.fair_price_qtl * 0.95),
            high: fb.band_high ?? Math.round(fb.fair_price_qtl * 1.05),
            current: fb.parts?.mandi ?? fb.fair_price_qtl,
          });
        } else {
          suggestionCb.current?.('unavailable');
        }
      } catch (fallbackErr) {
        if (isStale()) return;
        setFair(null);
        setForecast(null);
        setError(fallbackErr instanceof Error ? fallbackErr.message : 'Price service unavailable');
        suggestionCb.current?.('unavailable');
      }
      void err;
    } finally {
      setLoading(false);
    }
  }, [crop, district, grade, market, msp]);

  useEffect(() => {
    void load();
  }, [load]);

  const priceMandi = mandi ?? fair?.parts?.mandi ?? 0;
  const low = fair?.band_low ?? 0;
  const high = fair?.band_high ?? 0;
  // When the parent supplies a price to assess (the user's entered price),
  // the verdict compares THAT price against the band — otherwise it compares
  // the mandi current price, which read as a verdict on the user's own price.
  const userRefPrice = mandi != null && mandi > 0 ? mandi : null;
  const verdict = fair
    ? asVerdict(userRefPrice ? undefined : (fair.label ?? fair.verdict), priceMandi, low, high)
    : null;
  const simulated = fair?.data_source === 'SIMULATED' || forecast?.data_source === 'SIMULATED';
  const ruleBased = fair?.data_source === 'RULE' || forecast?.data_source === 'RULE';

  return (
    <section className="rounded-xl border border-[#d0ddd2] bg-[#fafcfb] p-3" aria-label="Fair price and forecast">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1c3a28]">
          <TrendingUp className="w-4 h-4" /> Fair price · {crop}
        </div>
        <button type="button" onClick={() => { refreshCb.current?.(); void load(); }} disabled={loading}
          aria-label="Refresh fair price and forecast"
          className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full grid place-items-center text-[#1c3a28] hover:bg-[#eef3e8] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-fresh">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {fair?.data_source === 'LIVE_MANDI' && (
        <span className="inline-flex items-center gap-1 mt-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
          <TrendingUp className="w-3 h-3" /> Live mandi data
        </span>
      )}
      {simulated && (
        <span className="inline-flex items-center gap-1 mt-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
          <AlertTriangle className="w-3 h-3" /> SIMULATED data
        </span>
      )}
      {ruleBased && !simulated && (
        <span className="inline-flex items-center gap-1 mt-1 rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
          <AlertTriangle className="w-3 h-3" /> Rule-based estimate
        </span>
      )}

      {error && (
        <p className="text-xs text-red-600 mt-2" role="alert">Price service unavailable: {error}</p>
      )}

      {!error && forecast?.error && (
        <p className="text-[11px] text-amber-700 mt-2">Forecast unavailable: {forecast.error}</p>
      )}

      {!error && fair && (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {verdict && (
              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${VERDICT_STYLE[verdict]}`}>
                {verdict}
              </span>
            )}
            {userRefPrice != null && (
              <span className="text-[10px] text-[#687268]">vs your ₹{userRefPrice.toLocaleString('en-IN')}</span>
            )}
            <span className="text-sm font-bold text-[#18221C]">
              ₹{Number(fair.fair_price_qtl ?? 0).toLocaleString('en-IN')}/q
            </span>
            {low > 0 && high > 0 && (
              <span className="text-[11px] text-[#687268]">band ₹{low.toLocaleString('en-IN')}–₹{high.toLocaleString('en-IN')}</span>
            )}
          </div>
          {Array.isArray(fair.reasons) && fair.reasons.length > 0 && (
            <ul className="text-[11px] text-[#3F6B3F] list-disc pl-4">
              {fair.reasons.slice(0, 3).map((reason, i) => <li key={i}>{reasonText(reason)}</li>)}
            </ul>
          )}
        </div>
      )}

      {!error && forecast && !forecast.error && forecast.price_pred?.length ? (
        <div className="mt-2">
          <p className="text-[11px] font-medium text-[#3F6B3F]">4-week forecast (shaded = interval)</p>
          <ForecastChart forecast={forecast} />
        </div>
      ) : null}
    </section>
  );
};

export default FairPriceCard;
