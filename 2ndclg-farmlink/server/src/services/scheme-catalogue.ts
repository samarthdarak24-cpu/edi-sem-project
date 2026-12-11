// Live scheme catalogue backed by a free, public Hugging Face dataset.
//
// The dataset is a snapshot of myScheme-style scheme pages with structured
// eligibility columns (CC-BY-4.0). It is not an official API: the values are
// machine-extracted, so they are shown as guidance and every card links back to
// the official portal. The catalogue is cached to disk for 24 hours and
// refreshed in the background; the hand-curated catalogue remains the fallback.

import fs from 'node:fs';
import path from 'node:path';
import type { GovernmentScheme } from '../data/schemes.js';

const HF_DATASET = 'smartduketech/indian-government-schemes-2025';
const HF_ROWS = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(HF_DATASET)}&config=default&split=train`;
const CACHE_DIR = path.join(process.cwd(), '.cache');
// v4: split apply/official/guidelines links (v3 merged them, so ~half the
// catalogue's "apply" links were actually guideline PDFs).
const CACHE_FILE = path.join(CACHE_DIR, 'schemes-hf-v4.json');
const TTL_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 100;
const MAX_ROWS = 6000;
const CONCURRENCY = 6;

export interface LiveScheme extends GovernmentScheme {
  slug?: string;
  live?: boolean;
  beneficiaryType?: string;
  ministry?: string;
  applicationProcess?: string;
  scrapedAt?: string;
  /** Structured eligibility_state from the dataset (more precise than `state`). */
  eligibilityState?: string;
}

export interface CatalogueState {
  schemes: LiveScheme[];
  source: 'live' | 'local';
  count: number;
  updatedAt: string | null;
  refreshing: boolean;
  error?: string;
}

let memory: { at: number; schemes: LiveScheme[] } | null = null;
let refreshing: Promise<LiveScheme[]> | null = null;
let lastError = '';

const clean = (value: unknown) =>
  String(value ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    // Strip the markdown that the source pages embed in benefit text.
    .replace(/\*\*/g, '')
    .replace(/\\n/g, ' ')
    .replace(/(^|\s)[>#]+\s*/g, ' ')
    .replace(/(^|\s)[-*]\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const truncate = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

function roleFor(beneficiary: string, category: string): GovernmentScheme['targetRole'] {
  const b = beneficiary.toLowerCase();
  const c = category.toLowerCase();
  if (/fpo|producer (company|group|organisation|organization)|cooperative|self help|shg|registered societ/.test(b)) return 'FPO';
  if (/agricultur|rural|horticultur|livestock|dairy|fisher/.test(c)) {
    // Most agriculture schemes list "Individual"/"Family" as the beneficiary;
    // those are farmers in practice, not a generic all-role scheme.
    if (/business|industr|enterprise|company|processor|msme|trader/.test(b)) return 'BUYER';
    return 'FARMER';
  }
  if (/business|entrepreneur|industr|enterprise|company|startup|msme|trader|buyer/.test(c + ' ' + b)) return 'BUYER';
  return 'ALL';
}

function mapRow(row: any, index: number): LiveScheme | null {
  const name = clean(row.name);
  if (!name) return null;
  const slug = clean(row.slug) || `scheme-${index}`;
  const beneficiaryType = clean(row.beneficiary_type);
  // Split the links properly: in this dataset `apply_url` is very often a
  // guideline/notification PDF (2,391 of 4,693 rows), NOT an application
  // portal. PDFs belong in guidelinesUrl; the apply link must be a website.
  const isPdf = (u: string) => /\.pdf($|[?#])/i.test(u);
  const rawApply = clean(row.apply_url);
  const rawOfficial = clean(row.official_url);
  const guidelinesUrl =
    (isPdf(rawApply) && rawApply) || (isPdf(rawOfficial) && rawOfficial) || '';
  const applyUrl =
    (!isPdf(rawApply) && rawApply) ||
    (!isPdf(rawOfficial) && rawOfficial) ||
    'https://www.myscheme.gov.in/';
  const officialUrl = rawOfficial || applyUrl;
  const rawState = clean(row.state);
  const state = !rawState || /^central$/i.test(rawState) ? 'All' : rawState;
  const category = clean(row.category).split(',')[0]?.trim() || 'General';
  const eligibility = clean(row.eligibility_text) || 'See the official scheme guidelines for eligibility.';

  return {
    id: `HF-${slug}`,
    slug,
    name,
    description: truncate(clean(row.description) || eligibility, 360),
    eligibility: truncate(eligibility, 360),
    benefits: truncate(clean(row.benefits) || 'See official portal for benefit details.', 260),
    deadline: 'Check official portal',
    state,
    crop: 'All',
    targetRole: roleFor(beneficiaryType, category),
    requiredDocuments: truncate(clean(row.documents_required) || 'As listed on the official portal', 260),
    officialSource: hostOf(officialUrl) || hostOf(applyUrl) || 'myscheme.gov.in',
    isActive: true,
    category,
    applyUrl,
    officialUrl,
    guidelinesUrl: guidelinesUrl || undefined,
    eligibilityState: clean(row.eligibility_state) || undefined,
    effort: 'MEDIUM',
    rules: {},
    live: true,
    beneficiaryType: beneficiaryType || undefined,
    ministry: clean(row.ministry) || clean(row.department) || undefined,
    applicationProcess: truncate(clean(row.application_process), 400) || undefined,
    scrapedAt: clean(row.scraped_at) || undefined,
  };
}

async function fetchPage(offset: number): Promise<any[]> {
  const url = `${HF_ROWS}&offset=${offset}&length=${PAGE_SIZE}`;
  const res = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Hugging Face rows ${res.status}`);
  const json: any = await res.json();
  return Array.isArray(json?.rows) ? json.rows.map((r: any) => r.row) : [];
}

async function fetchRowCount(): Promise<number | null> {
  try {
    const res = await fetch(
      `https://datasets-server.huggingface.co/size?dataset=${encodeURIComponent(HF_DATASET)}`,
      { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000) },
    );
    if (!res.ok) return null;
    const json: any = await res.json();
    const n = Number(json?.size?.dataset?.num_rows);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

async function fetchAll(): Promise<LiveScheme[]> {
  const [first, rowCount] = await Promise.all([fetchPage(0), fetchRowCount()]);
  const total = Math.min(MAX_ROWS, rowCount ?? MAX_ROWS);
  const offsets: number[] = [];
  for (let offset = PAGE_SIZE; offset < total; offset += PAGE_SIZE) offsets.push(offset);

  const pages: any[][] = [first];
  for (let i = 0; i < offsets.length; i += CONCURRENCY) {
    const batch = offsets.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map((offset) => fetchPage(offset).catch(() => [])));
    pages.push(...results);
  }

  const seen = new Set<string>();
  const schemes: LiveScheme[] = [];
  pages.flat().forEach((row, index) => {
    const mapped = mapRow(row, index);
    if (!mapped) return;
    const key = mapped.slug || mapped.id;
    if (seen.has(key)) return;
    seen.add(key);
    schemes.push(mapped);
  });
  return schemes;
}

function readDisk(): { at: number; schemes: LiveScheme[] } | null {
  try {
    const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (!Array.isArray(raw?.schemes)) return null;
    return { at: Number(raw.at) || 0, schemes: raw.schemes };
  } catch {
    return null;
  }
}

function writeDisk(schemes: LiveScheme[]) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify({ at: Date.now(), schemes }), 'utf8');
  } catch {
    // Cache is an optimisation; a read-only filesystem must not break the API.
  }
}

export async function refreshLiveCatalogue(): Promise<LiveScheme[]> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const schemes = await fetchAll();
      if (schemes.length < 100) throw new Error('Live catalogue returned too few rows');
      memory = { at: Date.now(), schemes };
      writeDisk(schemes);
      lastError = '';
      return schemes;
    } catch (err: any) {
      lastError = err?.message || 'Live catalogue refresh failed';
      throw err;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Non-blocking accessor: returns cache immediately and refreshes in background. */
export function getCatalogue(): CatalogueState {
  if (!memory) {
    const disk = readDisk();
    if (disk) memory = disk;
  }
  const fresh = memory && Date.now() - memory.at < TTL_MS;
  const shouldRefresh = !fresh && !refreshing;
  if (shouldRefresh) {
    void refreshLiveCatalogue().catch(() => undefined);
  }
  if (memory) {
    return {
      schemes: memory.schemes,
      source: 'live',
      count: memory.schemes.length,
      updatedAt: new Date(memory.at).toISOString(),
      refreshing: Boolean(refreshing),
      error: lastError || undefined,
    };
  }
  return {
    schemes: [],
    source: 'local',
    count: 0,
    updatedAt: null,
    refreshing: Boolean(refreshing),
    error: lastError || undefined,
  };
}

export async function getCatalogueAsync(waitMs = 12_000): Promise<CatalogueState> {
  const initial = getCatalogue();
  if (initial.source === 'live') return initial;
  if (refreshing) {
    await Promise.race([
      refreshing.catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, waitMs)),
    ]);
  }
  return getCatalogue();
}
