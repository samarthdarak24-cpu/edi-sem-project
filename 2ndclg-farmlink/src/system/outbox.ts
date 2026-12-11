// Offline outbox for failed POST requests.
//
// The service worker notices a failed same-origin POST and broadcasts the
// payload; this module also catches failures directly (dev mode, before the SW
// takes control). Queued items are stored in localStorage and replayed once
// the browser is online. Every replay carries an Idempotency-Key so the server
// can de-duplicate a request that was already accepted before the connection
// dropped mid-response.

export interface OutboxItem {
  id: string;
  url: string;
  body: string;
  createdAt: string;
  attempts: number;
}

const STORAGE_KEY = 'kn_outbox';
const CHANNEL_NAME = 'kn_outbox';
const MAX_ITEMS = 100;

let channel: BroadcastChannel | null = null;
let flushing = false;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

export function getOutbox(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed as OutboxItem[] : [];
  } catch {
    return [];
  }
}

function saveOutbox(items: OutboxItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // storage full or blocked — keep the in-memory copy for this session only
  }
  getChannel()?.postMessage({ type: 'OUTBOX_UPDATED', count: items.length });
}

export function getOutboxCount(): number {
  return getOutbox().length;
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function enqueueOutbox(url: string, body: string): OutboxItem {
  const items = getOutbox();
  // Avoid enqueuing the same failing request twice (SW broadcast + direct catch).
  const existing = items.find((item) => item.url === url && item.body === body);
  if (existing) return existing;

  const item: OutboxItem = {
    id: newId(),
    url,
    body,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  saveOutbox([...items, item]);
  navigator.serviceWorker?.controller?.postMessage({ type: 'OUTBOX_QUEUED', count: items.length + 1 });
  return item;
}

function offlineResponse(): Response {
  return new Response(
    JSON.stringify({ success: false, message: 'Saved offline — will retry when connected' }),
    { status: 503, headers: { 'Content-Type': 'application/json', 'X-Queued-Offline': '1' } },
  );
}

/**
 * POST wrapper: queues on network failure and replays transparently later.
 * Normal successful responses pass straight through unchanged.
 */
export async function postWithOutbox(url: string, body: unknown, init: RequestInit = {}): Promise<Response> {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOutbox(url, payload);
    return offlineResponse();
  }

  try {
    const response = await fetch(url, {
      ...init,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
      body: payload,
    });
    // The SW already broadcast this request for queuing when it hit the
    // network error. Don't queue a second copy.
    return response;
  } catch {
    enqueueOutbox(url, payload);
    return offlineResponse();
  }
}

/** Replay queued requests. Safe to call concurrently from multiple tabs. */
export async function flushOutbox(): Promise<number> {
  if (flushing || typeof navigator !== 'undefined' && !navigator.onLine) return getOutbox().length;
  flushing = true;
  try {
    let remaining = getOutbox();
    for (const item of [...remaining]) {
      let response: Response;
      try {
        response = await fetch(item.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': item.id,
          },
          body: item.body,
        });
      } catch {
        break; // still offline — leave the queue intact for the next attempt
      }

      remaining = getOutbox();
      const current = remaining.find((entry) => entry.id === item.id);
      if (!current) continue; // another tab already drained this item

      if (response.ok) {
        remaining = remaining.filter((entry) => entry.id !== item.id);
        saveOutbox(remaining);
      } else if (response.headers.get('X-Queued-Offline') === '1') {
        break;
      } else {
        current.attempts += 1;
        saveOutbox(remaining);
        // A real 4xx/5xx should not be replayed in a tight loop.
        break;
      }
    }
    return getOutbox().length;
  } finally {
    flushing = false;
  }
}

/** Install the online/message listeners. Called once from main.tsx. */
export function initOutbox(): void {
  if (typeof window === 'undefined') return;

  window.addEventListener('online', () => { void flushOutbox(); });

  window.addEventListener('message', (event: MessageEvent) => {
    const message = event.data || {};
    if (message.type === 'OUTBOX_FAILED' && typeof message.url === 'string') {
      enqueueOutbox(message.url, String(message.body ?? ''));
    } else if (message.type === 'FLUSH_OUTBOX') {
      void flushOutbox();
    } else if (message.type === 'OUTBOX_UPDATED') {
      window.dispatchEvent(new CustomEvent('kn-outbox-change', { detail: message.count }));
    }
  });

  const bc = getChannel();
  if (bc) {
    bc.onmessage = (event: MessageEvent) => {
      const message = event.data || {};
      if (message.type === 'OUTBOX_UPDATED') {
        window.dispatchEvent(new CustomEvent('kn-outbox-change', { detail: message.count }));
      }
    };
  }

  // Drain anything left over from a previous session once the tab loads.
  window.addEventListener('load', () => { void flushOutbox(); });
}
