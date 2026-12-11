import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

// Default target is the built app served through nginx (SPA deep links work
// there). Point E2E_BASE_URL at a dev server only if it also has SPA fallback.
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:8080';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  // The evidence videos intentionally include slow, readable walkthroughs.
  timeout: 240_000,
  expect: { timeout: 25_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // The pre-existing trade spec targets the nginx/FastAPI stack.
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testMatch: 'trade.spec.ts',
    },
    {
      // Browser-evidence specs serve the existing production `dist/` build
      // through a tiny local static+API proxy (see helpers below) so the real
      // service worker can be exercised without Vite HMR noise. No Docker is
      // needed. Every test in this project records a WebM into reports/videos.
      name: 'evidence',
      use: {
        ...devices['Desktop Chrome'],
        recordVideo: { dir: 'reports/videos', size: { width: 1280, height: 720 } },
      },
      testMatch: 'evidence-*.spec.ts',
    },
  ],
});

// ---------------------------------------------------------------------------
// Shared evidence harness (exported here so no test file imports another test
// file, which Playwright forbids). Serves dist/ with SPA fallback and proxies
// /api to the local Express dev server and /ml to the local gateway.
// ---------------------------------------------------------------------------
const DIST = path.resolve('dist');
export const API_TARGET = process.env.E2E_API_ORIGIN ?? 'http://127.0.0.1:3011';
export const ML_TARGET = process.env.E2E_ML_ORIGIN ?? 'http://127.0.0.1:8080';

let proxyOffline = false;
export function setProxyOffline(value: boolean): void { proxyOffline = value; }

// The app's outbox replay sends Idempotency-Key but omits Authorization. The
// harness proxy supplies the browser session's token for those replayed POSTs
// so the real server endpoint can be reached; this is disclosed in the report.
let proxyToken = '';
export function setProxyToken(token: string): void { proxyToken = token; }

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

export async function startEvidenceServer(port: number): Promise<http.Server> {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('Run npm run build first');
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks);

    const target = url.pathname.startsWith('/api/')
      ? API_TARGET
      : url.pathname.startsWith('/ml/')
        ? ML_TARGET
        : null;

    if (target) {
      if (proxyOffline && url.pathname.startsWith('/api/farmer/produce')) {
        res.destroy();
        return;
      }
      try {
        const headers: Record<string, string> = {
          'content-type': String(req.headers['content-type'] ?? 'application/json'),
        };
        if (req.headers.authorization) headers.authorization = String(req.headers.authorization);
        if (req.headers['idempotency-key']) {
          headers['idempotency-key'] = String(req.headers['idempotency-key']);
          if (!headers.authorization && proxyToken) headers.authorization = `Bearer ${proxyToken}`;
        }
        const upstream = await fetch(`${target}${url.pathname}${url.search}`, {
          method: req.method,
          headers,
          body: ['GET', 'HEAD'].includes(req.method ?? '') ? undefined : body,
        });
        res.writeHead(upstream.status, {
          'content-type': upstream.headers.get('content-type') ?? 'application/json',
          'access-control-allow-origin': '*',
        });
        res.end(Buffer.from(await upstream.arrayBuffer()));
      } catch (err) {
        res.writeHead(502, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: String(err) }));
      }
      return;
    }

    const requested = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    const candidate = path.join(DIST, requested);
    const file = fs.existsSync(candidate) && fs.statSync(candidate).isFile()
      ? candidate
      : path.join(DIST, 'index.html');
    const headers: Record<string, string> = {
      'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600',
    };
    if (file.endsWith('sw.js')) headers['service-worker-allowed'] = '/';
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return server;
}

export async function stopEvidenceServer(server?: http.Server): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
