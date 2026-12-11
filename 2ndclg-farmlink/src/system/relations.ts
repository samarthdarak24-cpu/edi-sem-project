// ---------------------------------------------------------------------------
// Shared resolvers + order decorator.
//
// The database stores relations as ids (produceId, buyerId, sellerId). Screens
// need display names, and every screen was resolving them slightly differently
// (or not at all, leaving "Unknown" / "N/A" in the UI). These helpers are the
// single place that turns ids into labels, so the buyer, FPO and farmer views
// always describe the same record the same way.
// ---------------------------------------------------------------------------

import { db } from './store';
import type { Fpo, Order, OrderItem, ProduceListing } from './types';

export function findProduce(produceId: string): ProduceListing | undefined {
  return db.produce.find((p) => p.id === produceId);
}

/** Crop label for an order item, falling back through the catalogue. */
export function resolveCropName(item: OrderItem): string {
  if (item.cropName) return item.cropName;
  return findProduce(item.produceId)?.cropName ?? 'Produce';
}

export function resolveUserName(userId: string): string {
  return db.users.find((u) => u.id === userId)?.name ?? userId;
}

/** Find the FPO row for either the fixture id or the backend's own id. */
export function findFpo(sellerId: string): Fpo | undefined {
  return db.fpos.find((f) => f.id === sellerId)
    ?? db.fpos.find((f) => f.backendId === sellerId)
    ?? db.fpos.find((f) => f.userId === sellerId);
}

export function resolveSellerName(sellerId: string, sellerType: 'FARMER' | 'FPO'): string {
  if (sellerType === 'FPO') {
    // The FPO's profile/user id is what listings reference, and that differs
    // from the fixture id — matching only on `id` left a raw cuid in the table.
    return findFpo(sellerId)?.name ?? sellerId;
  }
  const profile = db.farmers.find((f) => f.id === sellerId);
  const user = profile ? db.users.find((u) => u.id === profile.userId) : undefined;
  return user?.name ?? profile?.code ?? sellerId;
}

export function resolveSellerLocation(sellerId: string, sellerType: 'FARMER' | 'FPO'): string {
  if (sellerType === 'FPO') return findFpo(sellerId)?.location || '—';
  const profile = db.farmers.find((f) => f.id === sellerId);
  if (!profile) return '—';
  return [profile.village, profile.district].filter(Boolean).join(', ') || '—';
}

/** Total quantity across every line of an order. */
export function orderQuantity(order: Order): number {
  return order.items.reduce((s, i) => s + (i.quantity ?? 0), 0);
}

/**
 * Orders an FPO is responsible for: stock it sold itself, plus stock sold by
 * any farmer on its membership roster. Shared so the FPO dashboard and the FPO
 * orders page never disagree about what belongs to the FPO.
 */
export function fpoOrderScope(fpoId: string, orders: Order[] = db.orders): Order[] {
  const members = new Set(
    db.fpoFarmers.filter((f) => f.fpoId === fpoId).map((f) => f.farmerId)
  );
  return orders.filter(
    (o) =>
      (o.sellerType === 'FPO' && o.sellerId === fpoId) ||
      (o.sellerType === 'FARMER' && members.has(o.sellerId))
  );
}

/**
 * Order with nested `buyer` / `items[].produce` shapes attached — the contract
 * the dashboard tables expect — while keeping every original field intact.
 */
export function decorateOrder(order: Order) {
  return {
    ...order,
    buyer: { id: order.buyerId, name: resolveUserName(order.buyerId) },
    seller: { id: order.sellerId, name: resolveSellerName(order.sellerId, order.sellerType) },
    items: order.items.map((it) => ({
      ...it,
      produce: { id: it.produceId, cropName: resolveCropName(it) },
    })),
  };
}

export type DecoratedOrder = ReturnType<typeof decorateOrder>;
