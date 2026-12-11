// ============================================================================
// Real-time client for the backend WebSocket channel (server/lib/websocket.ts).
//
// The backend already runs a WebSocketServer on `/ws` and pushes order /
// payment / quality / shipment events. The dashboards never opened it, so this
// module connects with the signed-in user's id + role, re-syncs the store
// whenever the server pushes a data event, and reconnects with backoff.
//
// In dev, Vite proxies `/ws` to the API (see vite.config), so the same-origin
// URL works. In production the socket is served by the API host directly.
// ============================================================================
import { syncNow } from './backend-sync';

let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let attempts = 0;
let stopped = true;
let currentKey = '';

/** Event types the backend pushes that mean "server data changed". */
const DATA_EVENTS = new Set([
  'ORDER_STATUS_UPDATE', 'NEW_ORDER', 'PAYMENT_RECEIVED', 'QUALITY_COMPLETE',
  'PRICE_ALERT', 'SHIPMENT_STATUS_UPDATE', 'BID_CREATED', 'NOTIFICATION',
]);

function wsUrl(userId: string, role: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.host}/ws?userId=${encodeURIComponent(userId)}&role=${encodeURIComponent(role)}`;
}

function open(userId: string, role: string) {
  if (stopped) return;
  try {
    socket = new WebSocket(wsUrl(userId, role));
  } catch {
    scheduleReconnect(userId, role);
    return;
  }

  socket.onopen = () => { attempts = 0; };
  socket.onmessage = (ev) => {
    try {
      const msg = JSON.parse(String(ev.data));
      // Any non-handshake push implies the underlying data moved; re-sync so the
      // open dashboard reflects it. A full sync is cheap and idempotent.
      if (msg?.type && msg.type !== 'CONNECTED') {
        if (DATA_EVENTS.has(msg.type) || msg.type) syncNow().catch(() => {});
      }
    } catch { /* ignore malformed frames */ }
  };
  socket.onerror = () => { try { socket?.close(); } catch { /* noop */ } };
  socket.onclose = () => { socket = null; scheduleReconnect(userId, role); };
}

function scheduleReconnect(userId: string, role: string) {
  if (stopped) return;
  const delay = Math.min(30_000, 1_500 * 2 ** Math.min(attempts++, 4));
  reconnectTimer = setTimeout(() => open(userId, role), delay);
}

/**
 * Connect for the given identity. Idempotent for the same user/role pair.
 * Returns a disconnect function suitable for a React effect cleanup.
 */
export function connectRealtime(userId: string, role: string): () => void {
  const key = `${userId}:${role}`;
  if (currentKey === key && socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return disconnectRealtime;
  }
  disconnectRealtime();
  currentKey = key;
  stopped = false;
  attempts = 0;
  open(userId, role);
  return disconnectRealtime;
}

export function disconnectRealtime() {
  stopped = true;
  currentKey = '';
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  if (socket) {
    try { socket.onclose = null; socket.close(); } catch { /* noop */ }
    socket = null;
  }
}
