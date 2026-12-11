import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();

console.log('=== OrderItem (with listing) ===');
const items = await p.orderItem.findMany({
  select: { id: true, quantity: true, pricePerUnit: true, listing: { select: { cropName: true, unit: true, quantity: true } } },
  take: 8,
});
for (const i of items) {
  console.log(`qty=${String(i.quantity).padEnd(8)} price=${String(i.pricePerUnit).padEnd(8)} listing=${i.listing?.cropName ?? '-'} unit=${i.listing?.unit ?? '-'} listingQty=${i.listing?.quantity ?? '-'}`);
}

console.log('\n=== Shipment loadKg vs order qty ===');
const ships = await p.shipment.findMany({
  select: { shipmentCode: true, loadKg: true, order: { select: { orderNumber: true, items: { select: { quantity: true } } } } },
  take: 8,
});
for (const s of ships) {
  const q = s.order?.items?.reduce((a, b) => a + Number(b.quantity ?? 0), 0) ?? 0;
  console.log(`${s.shipmentCode} loadKg=${String(s.loadKg).padEnd(8)} orderQty=${String(q).padEnd(8)} ratio=${q ? (s.loadKg / q).toFixed(1) : '-'}`);
}

console.log('\n=== Vehicle capacities ===');
const vs = await p.vehicle.findMany({ select: { vehicleCode: true, capacityKg: true, type: true } });
for (const v of vs) console.log(`${v.vehicleCode} ${v.type} cap=${v.capacityKg}kg`);

await p.$disconnect();
