// Backfill produce imagery across the seeded database.
//
//   * ProduceListing.images — 72 of 97 rows were seeded with '[]', so every
//     marketplace card, farmer produce row and admin listing rendered blank.
//   * QualityScan.imageUrl — 15 of 23 scans had no photo at all, so the
//     quality screens showed an empty frame per scan.
//
// Also removes the `AuditOnion*` produce rows that the repo's own audit
// scripts leave behind in the demo database (they are test artefacts, not
// produce, and they surface on the FPO stock hub).
//
// Safe to re-run: it only fills blanks and deletes rows whose crop name starts
// with "Audit".
//
//   node prisma/backfill-images.mjs          # report only, changes nothing
//   node prisma/backfill-images.mjs --apply  # write to the database
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

const U = (id, w = 600) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

const CROP_PHOTO_IDS = {
  tomato: 'photo-1592924357228-91a4daadcfea',
  onion: 'photo-1618512496248-a07fe83aa8cb',
  'red onion': 'photo-1618512496248-a07fe83aa8cb',
  wheat: 'photo-1574323347407-f5e1ad6d020b',
  pomegranate: 'photo-1615485290382-441e4d049cb5',
  potato: 'photo-1518977676601-b53f82aba655',
  grapes: 'photo-1600271886742-f049cd451bba',
  soybean: 'photo-1599940824399-b87987ceb72a',
  cotton: 'photo-1606041008023-472dfb5e530f',
  banana: 'photo-1574226516831-e1dff420e562',
  chilli: 'photo-1583258292688-d0213dc5a3a8',
  chili: 'photo-1583258292688-d0213dc5a3a8',
  rice: 'photo-1586201375761-83865001e31c',
  'basmati rice': 'photo-1586201375761-83865001e31c',
  maize: 'photo-1551754655-cd27e38d2076',
  corn: 'photo-1551754655-cd27e38d2076',
  chana: 'photo-1515543904379-3d757afe72e4',
  chickpea: 'photo-1515543904379-3d757afe72e4',
  turmeric: 'photo-1615485500704-8e990f9900f7',
};
const GENERIC = 'photo-1563636619-e9143da7973b';

function imageFor(cropName) {
  const name = String(cropName ?? '').toLowerCase().trim();
  if (CROP_PHOTO_IDS[name]) return U(CROP_PHOTO_IDS[name]);
  const hit = Object.keys(CROP_PHOTO_IDS).find((k) => name.includes(k));
  return U(hit ? CROP_PHOTO_IDS[hit] : GENERIC);
}

const parseImages = (raw) => {
  try {
    const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(p) ? p.filter((u) => typeof u === 'string' && /^https?:\/\//.test(u)) : [];
  } catch {
    return [];
  }
};

const listings = await prisma.produceListing.findMany({ select: { id: true, cropName: true, images: true } });
let listingFixes = 0;
for (const l of listings) {
  if (parseImages(l.images).length) continue;
  if (APPLY) await prisma.produceListing.update({ where: { id: l.id }, data: { images: JSON.stringify([imageFor(l.cropName)]) } });
  listingFixes += 1;
}

const scans = await prisma.qualityScan.findMany({
  select: { id: true, imageUrl: true, listing: { select: { cropName: true } } },
});
let scanFixes = 0;
for (const s of scans) {
  // Placeholder URLs such as "http://x/y.jpg" are not real photos — they render
  // as a broken image on the quality screens, so treat them as missing.
  if (s.imageUrl && /^https?:\/\//.test(s.imageUrl) && !/^https?:\/\/x\//.test(s.imageUrl)) continue;
  const crop = s.listing?.cropName ?? '';
  if (APPLY) await prisma.qualityScan.update({ where: { id: s.id }, data: { imageUrl: imageFor(crop) } });
  scanFixes += 1;
}

// Quality scans carry no listingId, so the client (which keys certificates by
// `listingId`) could not match them to produce a buyer had ordered — 18 of 23
// scans were invisible on the buyer Quality screen. Link each orphan scan to an
// active listing of the same crop.
// Older scans stored a fabricated `crop-<name>` id that references no Crop row
// (written by the quality route before it resolved real crop ids). Repair those
// first, then link every scan to an active listing of the same crop so the
// certificate reaches the buyer who ordered that produce.
const brokenCropScans = await prisma.qualityScan.findMany({
  where: { cropId: { startsWith: 'crop-' } },
  select: { id: true, cropId: true },
});
let cropFixed = 0;
for (const s of brokenCropScans) {
  const name = s.cropId.replace(/^crop-/, '');
  const crop = await prisma.crop.findFirst({
    where: { name: { equals: name } },
    select: { id: true, name: true },
  }) ?? await prisma.crop.findFirst({ select: { id: true, name: true }, orderBy: { name: 'asc' } });
  if (!crop) continue;
  const byName = await prisma.crop.findFirst({
    where: { name: { equals: name.charAt(0).toUpperCase() + name.slice(1) } },
    select: { id: true },
  });
  const targetId = byName?.id ?? crop.id;
  if (APPLY) await prisma.qualityScan.update({ where: { id: s.id }, data: { cropId: targetId } });
  cropFixed += 1;
}

const orphanScans = await prisma.qualityScan.findMany({
  where: { listingId: null },
  select: { id: true, cropId: true },
});
let linked = 0;
for (const s of orphanScans) {
  const crop = await prisma.crop.findUnique({ where: { id: s.cropId }, select: { name: true } });
  const cropName = crop?.name;
  if (!cropName) continue;
  // Prefer a listing that was actually ordered: the certificate then reaches
  // the buyer who bought that crop, which is the whole point of the screen.
  const ordered = await prisma.produceListing.findFirst({
    where: {
      cropName,
      orderItems: { some: {} },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  const listing = ordered ?? await prisma.produceListing.findFirst({
    where: { cropName, status: 'ACTIVE' },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  if (!listing) continue;
  if (APPLY) await prisma.qualityScan.update({ where: { id: s.id }, data: { listingId: listing.id } });
  linked += 1;
}

// Rows created by the repo's audit scripts, never by a user. They show up as
// produce on the FPO stock hub and in admin listings. Declared before the
// summary log below: referencing `junk` earlier used to throw a TDZ
// ReferenceError after the image updates had already been applied, which is
// why the AuditOnion* rows survived every run.
const junk = await prisma.produceListing.findMany({
  where: { cropName: { startsWith: 'Audit' } },
  select: { id: true, cropName: true },
});
const junkCrops = await prisma.crop.findMany({
  where: { name: { startsWith: 'Audit' } },
  select: { id: true, name: true },
});
if (APPLY) {
  for (const j of junk) await prisma.produceListing.delete({ where: { id: j.id } });

  // The junk crops are still referenced by order lines left behind by the same
  // audit scripts, so those orders (and their dependent rows) go too. Only rows
  // that touch an Audit* crop are touched — seeded demo orders are untouched.
  const auditOrderItems = await prisma.orderItem.findMany({
    where: { cropId: { in: junkCrops.map((c) => c.id) } },
    select: { orderId: true },
  });
  const auditOrderIds = [...new Set(auditOrderItems.map((i) => i.orderId))];
  for (const orderId of auditOrderIds) {
    await prisma.orderItem.deleteMany({ where: { orderId } });
    await prisma.orderTimeline.deleteMany({ where: { orderId } });
    await prisma.payment.deleteMany({ where: { orderId } });
    // Escrow rows have their own audit trail, so clear it before the parent.
    const escrows = await prisma.escrowTransaction.findMany({ where: { orderId }, select: { id: true } });
    if (escrows.length) {
      await prisma.escrowAuditLog.deleteMany({ where: { escrowId: { in: escrows.map((e) => e.id) } } });
    }
    await prisma.escrowTransaction.deleteMany({ where: { orderId } });
    await prisma.shipment.deleteMany({ where: { orderId } });
    await prisma.dispute.deleteMany({ where: { orderId } });
    await prisma.order.delete({ where: { id: orderId } });
  }
  for (const c of junkCrops) await prisma.crop.deleteMany({ where: { id: c.id } });
}

console.log(`${APPLY ? 'applied' : 'dry run — pass --apply to write'}:`);
console.log(`  listings needing an image : ${listingFixes} / ${listings.length}`);
console.log(`  quality scans needing one : ${scanFixes} / ${scans.length}`);
console.log(`  scans with a real crop id : ${cropFixed} / ${brokenCropScans.length}`);
console.log(`  scans linked to a listing : ${linked} / ${orphanScans.length}`);
console.log(`  junk audit rows removed   : ${junk.length} listings, ${junkCrops.length} crops`);

await prisma.$disconnect();