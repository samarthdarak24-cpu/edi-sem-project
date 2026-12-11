import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

// Procurement orders are raised from a buyer Requirement, whose quantity is
// always entered in kg. Everything else follows the listing's own unit.
const items = await p.orderItem.findMany({
  select: { id: true, quantity: true, listing: { select: { unit: true } }, order: { select: { orderNumber: true, parentProcurementId: true } } },
});

let kg = 0, qtl = 0;
for (const it of items) {
  const isProcurement = (it.order?.orderNumber ?? '').startsWith('KNX-PROC') || !!it.order?.parentProcurementId;
  const unit = isProcurement ? 'kg' : (it.listing?.unit || 'kg');
  await p.orderItem.update({ where: { id: it.id }, data: { unit } });
  if (unit === 'kg') kg++; else qtl++;
}
console.log(`backfilled ${items.length} order items -> kg:${kg} other:${qtl}`);

const rows = await p.orderItem.findMany({ select: { unit: true, quantity: true } });
const byUnit = {};
for (const r of rows) byUnit[r.unit] = (byUnit[r.unit] ?? 0) + 1;
console.log('unit distribution:', byUnit);

await p.$disconnect();
