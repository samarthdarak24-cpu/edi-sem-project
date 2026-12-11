import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import { prisma } from './prisma.js';

// WebSocket/SSE real-time notification service
// Pushes updates to connected clients for orders, payments, prices, quality, shipments

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  role: string;
}

let wss: WebSocketServer | null = null;
const clients: Map<string, ConnectedClient> = new Map();

export function initWebSocket(server: Server) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '', `http://${req.headers.host}`);
    const userId = url.searchParams.get('userId') || 'anonymous';
    const role = url.searchParams.get('role') || 'FARMER';
    const clientId = `${userId}-${Date.now()}`;

    clients.set(clientId, { ws, userId, role });

    ws.send(JSON.stringify({ type: 'CONNECTED', message: 'Real-time updates active' }));

    ws.on('close', () => { clients.delete(clientId); });
    ws.on('error', () => { clients.delete(clientId); });
  });

  console.log('🔌 WebSocket server ready on /ws');
}

// Send notification to specific user
export function notifyUser(userId: string, data: any) {
  for (const [_, client] of clients) {
    if (client.userId === userId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({ ...data, timestamp: new Date().toISOString() }));
    }
  }
}

// Send notification to all users of a role
export function notifyRole(role: string, data: any) {
  for (const [_, client] of clients) {
    if (client.role === role && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({ ...data, timestamp: new Date().toISOString() }));
    }
  }
}

// Broadcast to all connected clients
export function broadcast(data: any) {
  for (const [_, client] of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({ ...data, timestamp: new Date().toISOString() }));
    }
  }
}

// Specific notification helpers
export function notifyNewOrder(farmerId: string, order: any) {
  notifyUser(farmerId, { type: 'NEW_ORDER', order });
}

export function notifyPaymentReceived(farmerId: string, payment: any) {
  notifyUser(farmerId, { type: 'PAYMENT_RECEIVED', payment });
}

export function notifyQualityComplete(farmerId: string, scan: any) {
  notifyUser(farmerId, { type: 'QUALITY_COMPLETE', scan });
}

export function notifyPriceAlert(crop: string, price: number, change: string) {
  broadcast({ type: 'PRICE_ALERT', crop, price, change });
}

export function notifyOrderStatusUpdate(userId: string, orderId: string, status: string) {
  notifyUser(userId, { type: 'ORDER_STATUS_UPDATE', orderId, status });
}

/**
 * Push an event to BOTH sides of an order, using real User ids.
 *
 * The socket client identifies itself with `getCurrentUser().id` (a User.id),
 * but an Order stores `buyerId` (Buyer.id) and `farmerId` (FarmerProfile.id).
 * Several call sites used those profile ids directly, so their pushes matched
 * no connected client and the counterparty dashboard only refreshed via the
 * 60-second safety poll. Resolve the actual user ids here once and for all.
 */
export async function notifyOrderParties(orderId: string, data: any, extraUserIds: string[] = []) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { buyer: true, farmer: { include: { user: { select: { id: true } } } } },
    });
    if (!order) return;
    const ids = new Set<string>(extraUserIds.filter(Boolean));
    if (order.farmer?.user?.id) ids.add(order.farmer.user.id);
    if (order.buyer?.email) {
      const buyerUser = await prisma.user.findFirst({
        where: { email: order.buyer.email }, select: { id: true },
      });
      if (buyerUser) ids.add(buyerUser.id);
    }
    for (const id of ids) notifyUser(id, { ...data, orderId, timestamp: new Date().toISOString() });
  } catch { /* never let a socket push break a write */ }
}

/** Order status change → both farmer and buyer dashboards re-sync immediately. */
export function notifyOrderStatus(orderId: string, status: string, actorUserId?: string) {
  return notifyOrderParties(orderId, { type: 'ORDER_STATUS_UPDATE', status }, actorUserId ? [actorUserId] : []);
}
