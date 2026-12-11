import { db, emit, nextId, DEMO_USERS } from './store';
import { getActorIds } from './session';
import { createAggregation } from './api';
import { predictDemand, predictPrice, assessQuality } from './ai';
import type { ProduceListing, Order, OrderStatus, Payment, AppNotification, GovernmentScheme, TraceabilityBatch } from './types';
import { cropImage, normalizeImages } from './cropImages';

const ok = <T>(data: T): any => ({
  success: true,
  data,
  timestamp: new Date().toISOString()
});

const err = (message: string, errorCode = 'ERROR'): any => ({
  success: false,
  message,
  errorCode,
  timestamp: new Date().toISOString()
});

// ----------------------------------------------------
// BLOCKCHAIN SUPPORT — shape IndexedDB demo data like the
// real /blockchain REST routes so the Blockchain Verify page
// receives full TraceRecord objects (journey, certifications…).
// ----------------------------------------------------
const BATCH_CROP_NAMES: Record<string, string> = {
  TOM: 'Tomato', ONI: 'Onion', WHE: 'Wheat', POM: 'Pomegranate',
  POT: 'Potato', SOY: 'Soybean', COT: 'Cotton', TMT: 'Tomato'
};

const EVENT_STAGE: Record<string, string> = {
  HARVESTED: 'Farm Harvest',
  QUALITY_CHECKED: 'Quality Check',
  AGGREGATED: 'Aggregation',
  ORDERED: 'Order Accepted',
  PACKED: 'Packaging',
  PICKED_UP: 'Pickup',
  SHIPPED: 'Dispatch',
  IN_TRANSIT: 'In Transit',
  DELIVERED: 'Delivery Complete'
};

const EVENT_ACTOR: Record<string, string> = {
  HARVESTED: 'Farmer',
  QUALITY_CHECKED: 'FPO Inspector',
  AGGREGATED: 'FPO System',
  ORDERED: 'Marketplace',
  PACKED: 'Packing Staff',
  PICKED_UP: 'Logistics',
  SHIPPED: 'Logistics Partner',
  IN_TRANSIT: 'GPS Tracker',
  DELIVERED: 'Buyer'
};

/** Deterministic pseudo block-hash (UI only slices the first 24 chars). */
function pseudoHash(input: string): string {
  const bytes = new TextEncoder().encode(input + '::kisannexus');
  const out: string[] = [];
  let seed = 0x811c9dc5;
  for (let round = 0; round < 8; round++) {
    let h = (seed ^ (round * 0x9e3779b9)) >>> 0;
    for (const b of bytes) {
      h ^= b;
      h = Math.imul(h, (0x01000193 + round) >>> 0) >>> 0;
    }
    out.push(h.toString(16).padStart(8, '0'));
    seed = h;
  }
  return out.join('');
}

function toTraceRecord(tb: TraceabilityBatch): any {
  const produce = db.produce.find(p => p.id === tb.produceId);
  const cropCode = (tb.batchCode.split('-')[1] || 'FARM').toUpperCase();
  const product = produce?.cropName || BATCH_CROP_NAMES[cropCode] || 'Farm Produce';
  const grade = produce?.qualityGrade || 'A';
  const farmerName = DEMO_USERS.FARMER?.name || 'Demo Farmer';

  const events = Array.from(db.traceEvents)
    .filter(e => e.batchId === tb.id)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const journey = events.length
    ? events.map((e, i) => ({
        stage: EVENT_STAGE[e.eventType] || e.eventType.replace(/_/g, ' '),
        location: e.location || tb.origin,
        timestamp: e.timestamp,
        verified: true,
        hash: pseudoHash(`${tb.batchCode}-${e.id}-${i}`),
        actor: EVENT_ACTOR[e.eventType] || 'System'
      }))
    : [{
        stage: 'Farm Origin',
        location: tb.origin,
        timestamp: new Date(`${tb.harvestDate}T08:00:00Z`).toISOString(),
        verified: true,
        hash: pseudoHash(`${tb.batchCode}-origin`),
        actor: 'Farmer'
      }];

  const numCode = parseInt(tb.id.replace(/\D/g, ''), 10) || 1;

  return {
    id: tb.id,
    batchCode: tb.batchCode,
    product,
    farmerId: tb.farmerId,
    farmerName,
    origin: tb.origin,
    harvestDate: tb.harvestDate,
    qualityGrade: grade,
    currentHolder: events.length ? tb.destination || 'In Transit' : 'Farm',
    journey,
    certifications: [
      { name: `Quality Grade ${grade}`, issuer: 'KisanNexus AI', validUntil: 'Permanent' },
      { name: 'Farm Verified Origin', issuer: 'APEDA', validUntil: '2027-08-20' }
    ],
    nftCertId: `NFT-KNX-${pseudoHash(tb.id).slice(0, 10).toUpperCase()}`,
    consumerViews: (numCode * 137) % 1500,
    trustScore: 85 + (numCode % 14),
        createdAt: events[0]?.timestamp || new Date(`${tb.harvestDate}T08:00:00Z`).toISOString(),
    stagesCount: journey.length
  };
}

/** Build a demo farmer dashboard from the seeded IndexedDB store. */
function buildDashboard(farmerId: string, farmerUserId: string): any {
  const farmer = db.farmers.find(f => f.userId === farmerUserId);
  const user = db.users.find(u => u.id === farmerUserId) || DEMO_USERS.FARMER;
  const farms = db.farms.filter(f => f.farmerId === farmerId);
  const produce = db.produce.filter(p => p.farmerId === farmerId);
  const orders = db.orders.filter(o => o.sellerId === farmerId);
  const payments = db.payments.filter(p => p.sellerId === farmerId);

  const totalLandArea = farms.reduce((s, f) => s + (f.landArea || 0), 0)
    || (farmer as any)?.totalLandArea || 0;

  const cropMap = new Map<string, number>();
  produce.forEach(p => cropMap.set(p.cropName, (cropMap.get(p.cropName) || 0) + p.quantity));
  const cropDistribution = Array.from(cropMap.entries()).map(([name, value]) => ({ name, value }));

  const cropHealth = cropDistribution.slice(0, 6).map(({ name: cropName }) => {
    const listing = produce.find(p => p.cropName === cropName);
    const health = listing?.qualityScore || 80;
    return {
      crop: cropName,
      health,
      status: health >= 90 ? 'Healthy' : health >= 75 ? 'Attention' : 'Critical'
    };
  });

  const recentOrders = orders.slice(0, 5).map(o => {
    const item = o.items?.[0];
    const listing = item ? db.produce.find(p => p.id === item.produceId) : null;
    return {
      id: o.id, status: o.status, totalAmount: o.totalAmount, createdAt: o.createdAt,
      crop: listing?.cropName || 'Produce', quantity: item?.quantity || 0
    };
  });

  const activeListings = produce.filter(l => l.status === 'ACTIVE').map(l => ({
    id: l.id, cropName: l.cropName, quantity: l.availableQuantity,
    price: l.expectedPrice, qualityGrade: l.qualityGrade
  }));

  return {
    user: { name: user?.name, email: user?.email, role: user?.role, avatar: user?.avatar },
    location: {
      city: farmer?.district || 'Pune', district: farmer?.district || 'Pune',
      state: farmer?.state || 'Maharashtra', village: farmer?.village || 'Ozar',
      latitude: farms[0]?.latitude || 18.5204, longitude: farms[0]?.longitude || 73.8567
    },
    stats: {
      totalLandArea: Math.round(totalLandArea * 100) / 100,
      totalProduction: produce.reduce((s, p) => s + p.quantity, 0),
      totalRevenue: payments.filter(p => p.status === 'PAID').reduce((s, p) => s + (p.amount || 0), 0),
      pendingRevenue: payments.filter(p => ['PENDING', 'PROCESSING'].includes(p.status)).reduce((s, p) => s + (p.amount || 0), 0),
      activeListings: activeListings.length,
      pendingOrders: orders.filter(o => o.status === 'PENDING').length,
      confirmedOrders: orders.filter(o => ['ACCEPTED', 'PROCESSING', 'SHIPPED', 'CONFIRMED', 'READY_FOR_DISPATCH'].includes(o.status)).length,
      totalOrders: orders.length
    },
    cropDistribution,
    production: { total: cropDistribution.reduce((s, c) => s + c.value, 0), breakdown: cropDistribution },
    recentOrders,
    activeListings,
    cropHealth,
    yieldHistory: Array.from({ length: 6 }, (_, i) => ({
      month: ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'][i], value: 100 + i * 60
    })),
    marketSnapshot: db.marketPrices.slice(0, 8).map(m => ({
      crop: m.crop, price: m.price, market: m.mandi, change: 0
    })),
    aiInsights: [
      { type: 'PRICE', title: 'Tomato demand rising', message: 'Tomato demand expected to rise this week. Fair price ~₹2,800/Qtl. Consider listing soon.', confidence: 92 },
      { type: 'QUALITY', title: 'Quality scan ready', message: 'Latest quality scan shows Grade A produce ready to ship.', confidence: 87 }
    ],
    landAreaChange: 3.2,
    revenueChange: 5.4
  };
}

export async function fallbackDispatcher<T>(method: string, path: string, body?: any): Promise<any> {
  const cleanPath = path.split('?')[0];
  const urlParams = new URL(path, 'http://localhost').searchParams;

  // Simulate network latency
  await new Promise(resolve => setTimeout(resolve, 150));

  // Resolve the acting account from the session instead of hardcoding one
  // farmer, so a signed-in farmer sees their own farm and nobody else's.
  // Falling back to the FARMER demo account keeps the unauthenticated demo
  // build working.
  const actor = getActorIds('FARMER');
  const farmerUserId = actor.userId;
  const farmerId = actor.farmerId || (db.farmers[0]?.id ?? '');

  // ----------------------------------------------------
  // AUTH
  // ----------------------------------------------------
  if (cleanPath === '/auth/me') {
    const user = db.users.find(u => u.id === farmerUserId) || DEMO_USERS.FARMER;
    return ok(user);
  }

  if (cleanPath === '/auth/login') {
    const email = (body?.email || '').trim().toLowerCase();
    const role = String(body?.role || '').toUpperCase();
    const byEmail = email
      ? db.users.find(u => u.email.toLowerCase() === email)
      : undefined;

    // Honour the role picked on the login screen. Ignoring it signed every
    // demo session in as the farmer account, so a buyer or FPO login landed on
    // their dashboard showing another actor's data.
    let user: typeof byEmail | undefined;
    if (role === 'FARMER' || role === 'FPO' || role === 'BUYER') {
      user = byEmail?.role === role ? byEmail : (DEMO_USERS[role] as typeof byEmail);
    } else {
      user = byEmail ?? (DEMO_USERS.FARMER as typeof byEmail);
    }

    if (!user) return err('No demo account for this role', 'NOT_FOUND');
    return ok({ user, token: 'demo-session-token-' + Date.now() });
  }

  if (cleanPath === '/auth/register') {
    const user = {
      id: nextId('U'),
      name: body.name,
      email: body.email,
      phone: body.phone,
      role: body.role || 'FARMER',
      status: 'ACTIVE' as const,
      createdAt: new Date().toISOString().slice(0, 10)
    };
    db.users.push(user);
    if (user.role === 'FARMER') {
      const fId = nextId('F');
      db.farmers.push({
        id: fId,
        userId: user.id,
        code: fId,
        village: body.village || 'Pune',
        district: body.district || 'Pune',
        state: body.state || 'Maharashtra',
        verificationStatus: 'VERIFIED'
      });
      db.farms.push({
        id: nextId('FARM'),
        farmerId: fId,
        location: `${body.village || 'Pune'}, ${body.state || 'Maharashtra'}`,
        latitude: 18.52,
        longitude: 73.85,
        landArea: 12.5,
        soilType: 'Black Soil',
        irrigationType: 'Drip + Borewell'
      });
    }
    return ok({ user, token: 'demo-session-token-' + Date.now() });
  }

  if (cleanPath === '/auth/profile' && method === 'PUT') {
    const user = db.users.find(u => u.id === farmerUserId);
    if (user) {
      if (body.name) user.name = body.name;
      if (body.phone) user.phone = body.phone;
      emit();
    }
    return ok(user);
  }

  // ----------------------------------------------------
  // FARMER PROFILE & FARMS
  // ----------------------------------------------------
  if (cleanPath === '/farmer/profile') {
    const profile = db.farmers.find(f => f.userId === farmerUserId);
    const user = db.users.find(u => u.id === farmerUserId) || DEMO_USERS.FARMER;
    return ok({ profile: { ...profile, user } });
  }

  if (cleanPath === '/farmer/farms') {
    const farms = db.farms.filter(f => f.farmerId === farmerId);
    return ok({
      farms,
      totalAcreage: farms.reduce((sum, f) => sum + f.landArea, 0)
    });
  }

  if (cleanPath.startsWith('/farmer/farms/') && method === 'PUT') {
    const fId = cleanPath.split('/')[3];
    const farm = db.farms.find(f => f.id === fId);
    if (farm && body) {
      Object.assign(farm, body);
      emit();
    }
    return ok(farm);
  }

  // ----------------------------------------------------
  // PRODUCE
  // ----------------------------------------------------
  if (cleanPath === '/farmer/produce') {
    if (method === 'GET') {
      const statusFilter = urlParams.get('status');
      let list = db.produce.filter(p => p.farmerId === farmerId);
      if (statusFilter && statusFilter !== 'All') {
        list = list.filter(p => p.status === statusFilter);
      }
      return ok({ produce: list, total: list.length });
    }
    if (method === 'POST') {
      const listingId = nextId('PL');
      const listing: ProduceListing = {
        id: listingId,
        farmerId,
        cropId: 'C01',
        cropName: body.cropName || 'Tomato',
        quantity: body.quantity || 1000,
        availableQuantity: body.quantity || 1000,
        unit: 'KG',
        expectedPrice: body.expectedPrice || 2500,
        location: body.location || 'Pune, Maharashtra',
        harvestDate: body.harvestDate || new Date().toISOString().slice(0, 10),
        qualityGrade: body.qualityGrade || 'A',
        qualityScore: 90,
        status: 'ACTIVE',
        sellerType: 'FARMER',
        sellerName: 'Samarth Patil',
        images: normalizeImages(body.images).length ? normalizeImages(body.images) : [cropImage(body.cropName)],
        createdAt: new Date().toISOString().slice(0, 10)
      };
      db.produce.push(listing);

      // Trigger automatic quality certification
      const scanId = nextId('SCN');
      db.quality.push({
        id: scanId,
        crop: listing.cropName,
        variety: 'Local Hybrid',
        grade: 'A',
        score: 92,
        colorQuality: 94,
        sizeUniformity: 90,
        freshnessScore: 92,
        defects: [],
        damagePercent: 2,
        recommendations: ['Store in dark cool packhouse', 'Good sweetness index - suitable for immediate market listing'],
        producedAt: new Date().toISOString(),
        blockchainHash: '0x' + Math.random().toString(16).slice(2, 10) + '...' + Math.random().toString(16).slice(2, 6),
        certificateId: 'CERT-' + Math.random().toString(36).slice(-6).toUpperCase(),
        produceId: listingId
      });

      // AI recommendation
      const demand = await predictDemand(listing.cropName, 'Pune');
      const price = await predictPrice(listing.cropName, 'Pune');
      db.aiRecommendations.push({
        id: nextId('REC'),
        targetUserId: farmerUserId,
        targetRole: 'FARMER',
        type: 'LIST_NOW',
        crop: listing.cropName,
        region: listing.location,
        message: `${listing.cropName} expected price is stable around ₹${price.predictedFairPrice}/Qtl. Demand trend is ${demand.percentageChange > 0 ? 'rising' : 'neutral'}.`,
        createdAt: new Date().toISOString().slice(0, 10)
      });

      return ok(listing);
    }
  }

  if (cleanPath.startsWith('/farmer/produce/') && method === 'PUT') {
    const pId = cleanPath.split('/')[3];
    const item = db.produce.find(p => p.id === pId);
    if (item && body) {
      Object.assign(item, body);
      emit();
    }
    return ok(item);
  }

  if (cleanPath.startsWith('/farmer/produce/') && method === 'DELETE') {
    const pId = cleanPath.split('/')[3];
    const index = db.produce.findIndex(p => p.id === pId);
    if (index >= 0) {
      db.produce.splice(index, 1);
    }
    return ok({ id: pId });
  }

  if (cleanPath.startsWith('/farmer/produce/') && cleanPath.endsWith('/publish')) {
    const pId = cleanPath.split('/')[3];
    const item = db.produce.find(p => p.id === pId);
    if (item) {
      item.status = 'ACTIVE';
      emit();
    }
    return ok(item);
  }

  // ----------------------------------------------------
  // ORDERS
  // ----------------------------------------------------
  if (cleanPath === '/farmer/orders') {
    const statusFilter = urlParams.get('status');
    let list = db.orders.filter(o => o.sellerId === farmerId);
    if (statusFilter && statusFilter !== 'All') {
      const statusMap: Record<string, OrderStatus[]> = {
        Pending: ['PENDING'],
        Confirmed: ['ACCEPTED', 'PROCESSING', 'READY_FOR_PICKUP'],
        'In Transit': ['SHIPPED'],
        Completed: ['DELIVERED'],
        Cancelled: ['CANCELLED']
      };
      const allowed = statusMap[statusFilter] || [];
      list = list.filter(o => allowed.includes(o.status));
    }
    return ok({ orders: list, total: list.length });
  }

  if (cleanPath.startsWith('/farmer/orders/')) {
    const oId = cleanPath.split('/')[3];
    const order = db.orders.find(o => o.id === oId);
    
    if (cleanPath.endsWith('/accept') && method === 'POST') {
      if (order) {
        order.status = 'ACCEPTED';
        db.orderHistory.push({ id: nextId('OSH'), orderId: oId, status: 'ACCEPTED', timestamp: new Date().toISOString(), note: 'Order accepted by Samarth' });
        
        // Generate traceability batch automatically
        const tbId = nextId('TB');
        const batchCode = `KNX-${(order.items?.[0]?.cropName || 'TOM').slice(0, 3).toUpperCase()}-2026-08${oId.slice(-2)}`;
        db.traceBatches.push({
          id: tbId,
          batchCode,
          produceId: order.items?.[0]?.produceId || 'PL1001',
          farmerId,
          orderId: oId,
          harvestDate: '2026-08-22',
          origin: 'Pune, Maharashtra',
          destination: order.deliveryLocation
        });
        db.traceEvents.push({
          id: nextId('TE'),
          batchId: tbId,
          eventType: 'ORDERED',
          location: 'KisanNexus portal',
          timestamp: new Date().toISOString(),
          description: 'Order confirmed by farmer Samarth Patil'
        });
        db.shipments.push({
          id: nextId('SHP'),
          orderId: oId,
          status: 'PICKUP_SCHEDULED',
          pickupLocation: 'Pune, Maharashtra',
          deliveryLocation: order.deliveryLocation,
          estimatedDelivery: new Date(Date.now() + 2*86400000).toISOString().slice(0,10)
        });
        emit();
      }
      return ok(order);
    }
    
    if (cleanPath.endsWith('/reject') && method === 'POST') {
      if (order) {
        order.status = 'CANCELLED';
        db.orderHistory.push({ id: nextId('OSH'), orderId: oId, status: 'CANCELLED', timestamp: new Date().toISOString(), note: body?.note || 'Rejected by farmer' });
        emit();
      }
      return ok(order);
    }
    
    if (cleanPath.endsWith('/ship') && method === 'POST') {
      if (order) {
        order.status = 'SHIPPED';
        db.orderHistory.push({ id: nextId('OSH'), orderId: oId, status: 'SHIPPED', timestamp: new Date().toISOString(), note: 'Produce dispatched with logistic rider' });
        
        const tb = db.traceBatches.find(b => b.orderId === oId);
        if (tb) {
          db.traceEvents.push({
            id: nextId('TE'),
            batchId: tb.id,
            eventType: 'SHIPPED',
            location: 'Pune Distribution Hub',
            timestamp: new Date().toISOString(),
            description: 'Loaded into temperature-controlled container'
          });
        }
        emit();
      }
      return ok(order);
    }

    // Default GET detail
    if (order) {
      const history = db.orderHistory.filter(h => h.orderId === oId);
      const shipment = db.shipments.find(s => s.orderId === oId);
      return ok({ order, history, shipment });
    }
  }

  // ----------------------------------------------------
  // PAYMENTS
  // ----------------------------------------------------
  if (cleanPath === '/farmer/payments') {
    const list = db.payments.filter(p => p.sellerId === farmerId);
    return ok({ payments: list, total: list.length });
  }

  if (cleanPath === '/payments') {
    const list = db.payments.filter(p => p.sellerId === farmerId || p.buyerId === farmerUserId);
    return ok({ payments: list, total: list.length });
  }

  if (cleanPath.startsWith('/payments/') && cleanPath.endsWith('/initiate')) {
    const payId = cleanPath.split('/')[2];
    const payment = db.payments.find(p => p.id === payId);
    if (payment) {
      payment.status = 'PAID';
      payment.paidAt = new Date().toISOString();
      
      const order = db.orders.find(o => o.id === payment.orderId);
      if (order) {
        order.status = 'DELIVERED';
        db.orderHistory.push({ id: nextId('OSH'), orderId: order.id, status: 'DELIVERED', timestamp: new Date().toISOString(), note: 'Delivery completed and payment received' });
        
        const tb = db.traceBatches.find(b => b.orderId === order.id);
        if (tb) {
          db.traceEvents.push({
            id: nextId('TE'),
            batchId: tb.id,
            eventType: 'DELIVERED',
            location: order.deliveryLocation,
            timestamp: new Date().toISOString(),
            description: 'Delivered to buyer distribution gate'
          });
        }
      }
      emit();
    }
    return ok(payment);
  }

  // ----------------------------------------------------
  // ANALYTICS & SCHEMES
  // ----------------------------------------------------
  if (cleanPath === '/farmer/analytics/summary') {
    const produce = db.produce.filter(p => p.farmerId === farmerId);
    const orders = db.orders.filter(o => o.sellerId === farmerId);
    
    const revenue = orders.filter(o => o.status === 'DELIVERED').reduce((sum, o) => sum + o.totalAmount, 0);
    const active = orders.filter(o => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;
    const avg = produce.length ? Math.round(produce.reduce((sum, p) => sum + p.expectedPrice, 0) / produce.length) : 2650;
    const totalKG = produce.reduce((sum, p) => sum + p.quantity, 0);

    return ok({
      produceListed: produce.length,
      activeOrders: active,
      revenue,
      avgPrice: avg,
      production: totalKG
    });
  }

  if (cleanPath === '/farmer/schemes' || cleanPath === '/schemes') {
    const stateFilter = urlParams.get('state');
    const cropFilter = urlParams.get('crop');
    let list = db.governmentSchemes.filter(s => s.targetRole === 'FARMER');
    if (stateFilter && stateFilter !== 'All') {
      list = list.filter(s => s.state === 'All' || s.state === stateFilter);
    }
    if (cropFilter && cropFilter !== 'All') {
      list = list.filter(s => s.crop === 'All' || s.crop === cropFilter);
    }
    return ok(list);
  }

  if (cleanPath.startsWith('/schemes/')) {
    const sId = cleanPath.split('/')[2];
    const scheme = db.governmentSchemes.find(s => s.id === sId);
    return ok(scheme);
  }

  // ----------------------------------------------------
  // FPO
  //
  // Resolved from the FPO actor rather than the farmer one: an FPO sees its own
  // roster, stock and orders, plus the lots its member farmers sell.
  // ----------------------------------------------------
  const fpoActor = getActorIds('FPO');
  const fpoId = fpoActor.fpoId || (db.fpos[0]?.id ?? '');
  const fpoUserId = fpoActor.userId;
  const fpoMemberIds = new Set(
    db.fpoFarmers.filter(m => m.fpoId === fpoId).map(m => m.farmerId)
  );

  if (cleanPath === '/fpo/profile') {
    const fpo = db.fpos.find(f => f.id === fpoId);
    const user = db.users.find(u => u.id === (fpo?.userId ?? fpoUserId));
    return ok({ profile: fpo ? { ...fpo, user } : null });
  }

  if (cleanPath === '/fpo/farmers') {
    const farmers = db.fpoFarmers
      .filter(m => m.fpoId === fpoId)
      .map(m => db.farmers.find(f => f.id === m.farmerId))
      .filter(Boolean)
      .map(f => {
        const profile = f as NonNullable<typeof f>;
        const user = db.users.find(u => u.id === profile.userId);
        const lots = db.produce.filter(p => p.farmerId === profile.id);
        return {
          ...profile,
          name: user?.name ?? profile.code,
          phone: user?.phone ?? '',
          totalListings: lots.length,
          totalQuantity: lots.reduce((s, p) => s + p.quantity, 0),
        };
      });
    return ok({ farmers, total: farmers.length });
  }

  if (cleanPath === '/fpo/inventory') {
    const list = db.inventory.filter(i => i.fpoId === fpoId);
    return ok({ inventory: list, total: list.length });
  }

  if (cleanPath === '/fpo/aggregation' && method === 'POST') {
    const cropId = body?.cropId ?? '';
    const crop = db.crops.find(c => c.id === cropId || c.name === body?.cropName);
    const cropName = crop?.name ?? body?.cropName ?? 'Produce';
    const memberLots = db.produce.filter(
      p => p.sellerType === 'FARMER' && !!p.farmerId && fpoMemberIds.has(p.farmerId)
        && p.status === 'ACTIVE' && p.availableQuantity > 0
        && p.cropName === cropName
    );
    const items = memberLots.map(p => ({
      farmerId: p.farmerId as string,
      produceId: p.id,
      quantity: p.availableQuantity,
      qualityGrade: p.qualityGrade ?? 'B',
    }));
    const result = await createAggregation({
      fpoId,
      cropId: crop?.id ?? cropId,
      cropName,
      items,
    });
    return result.success ? ok(result.data) : err(result.message ?? 'Could not create batch', result.errorCode ?? 'ERROR');
  }

  if (cleanPath === '/fpo/aggregation') {
    const batches = db.aggregationBatches
      .filter(b => b.fpoId === fpoId)
      .map(b => ({
        ...b,
        items: db.aggregationItems.filter(i => i.batchId === b.id),
      }));
    return ok({ batches, total: batches.length });
  }

  if (cleanPath === '/fpo/orders') {
    const statusFilter = urlParams.get('status');
    let list = db.orders.filter(
      o => (o.sellerType === 'FPO' && o.sellerId === fpoId)
        || (o.sellerType === 'FARMER' && fpoMemberIds.has(o.sellerId))
    );
    if (statusFilter) list = list.filter(o => o.status === statusFilter);
    return ok({ orders: list, total: list.length });
  }

  if (cleanPath === '/fpo/payments') {
    const list = db.payments.filter(
      p => p.sellerId === fpoId || (fpoMemberIds.has(p.sellerId))
    );
    return ok({ payments: list, total: list.length });
  }

  if (cleanPath === '/fpo/settlements') {
    const list = db.payments.filter(p => p.sellerId === fpoId);
    return ok({ settlements: list, total: list.length });
  }

  // ----------------------------------------------------
  // ADMIN SETTLEMENTS
  // Offline twin of GET /api/admin/settlements: roll realised orders up under
  // the FPO that owns the listing they were raised on. Without this the admin
  // ledger renders an empty table in the jsdom harness and any offline build.
  // ----------------------------------------------------
  if (cleanPath === '/admin/settlements') {
    const rate = 0.05;
    const realised = ['DELIVERED', 'PAYMENT_RELEASED', 'COMPLETED'];
    const byFpo = new Map<string, { orders: number; gross: number; last: string }>();
    const produceById = new Map(db.produce.map(p => [p.id, p]));

    for (const o of db.orders) {
      if (!realised.includes(o.status)) continue;

      // Resolve the order's listing either by the item's produceId (offline
      // store) or its listingId (backend shape), then attribute to the FPO that
      // owns it. Falling back to an explicit FPO seller keeps orders without a
      // resolvable listing from being dropped off the ledger entirely.
      const item = o.items?.[0] as any;
      const listing = produceById.get(item?.produceId ?? item?.listingId ?? '')
        ?? db.produce.find(p => o.items?.some(it => {
          const key = (it as any).produceId ?? (it as any).listingId;
          return key === p.id;
        }));

      const owner = listing?.fpoId
        ?? (o.sellerType === 'FPO' ? o.sellerId : undefined);
      if (!owner) continue;

      const b = byFpo.get(owner) ?? { orders: 0, gross: 0, last: '' };
      b.orders += 1;
      b.gross += o.totalAmount ?? (o as any).amount ?? 0;
      const when = o.deliveredAt ?? o.createdAt ?? '';
      if (when > b.last) b.last = when;
      byFpo.set(owner, b);
    }

    const settlements = [...byFpo.entries()].map(([id, b]) => {
      const commission = Math.round(b.gross * rate);
      return {
        id,
        fpoId: id,
        name: db.users.find(u => u.id === id)?.name
          ?? db.fpos.find(f => f.id === id)?.name
          ?? 'FPO Collective',
        email: db.users.find(u => u.id === id)?.email ?? '',
        orders: b.orders,
        gross: b.gross,
        commission,
        net: b.gross - commission,
        period: b.last || null,
        status: 'PENDING',
      };
    });

    return ok({
      settlements,
      total: settlements.length,
      totalGMV: settlements.reduce((s, r) => s + r.gross, 0),
      totalCommission: settlements.reduce((s, r) => s + r.commission, 0),
      totalNet: settlements.reduce((s, r) => s + r.net, 0),
      commissionRate: rate,
    });
  }

  if (cleanPath === '/fpo/analytics/summary') {
    const inventory = db.inventory.filter(i => i.fpoId === fpoId);
    const orders = db.orders.filter(
      o => (o.sellerType === 'FPO' && o.sellerId === fpoId)
        || (o.sellerType === 'FARMER' && fpoMemberIds.has(o.sellerId))
    );
    const totalInventory = inventory.reduce((s, i) => s + i.available, 0);
    return ok({
      totalFarmers: fpoMemberIds.size,
      totalInventory,
      activeOrders: orders.filter(o => !['DELIVERED', 'CANCELLED'].includes(o.status)).length,
      deliveredOrders: orders.filter(o => o.status === 'DELIVERED').length,
      totalRevenue: orders
        .filter(o => o.status === 'DELIVERED')
        .reduce((s, o) => s + o.totalAmount, 0),
      inventoryByCrop: inventory
        .map(i => ({ cropName: i.cropName, available: i.available, sold: i.sold, damaged: i.damaged }))
        .sort((a, b) => b.available - a.available),
      aggregationBatches: db.aggregationBatches.filter(b => b.fpoId === fpoId).length,
    });
  }

  if (cleanPath === '/fpo/notifications') {
    const list = db.notifications.filter(n => n.userId === fpoUserId);
    return ok({ notifications: list, total: list.length });
  }

  // ----------------------------------------------------
  // NOTIFICATIONS
  // ----------------------------------------------------
  if (cleanPath === '/farmer/notifications') {
    const list = db.notifications.filter(n => n.userId === farmerUserId);
    return ok({ notifications: list, total: list.length });
  }

  if (cleanPath.startsWith('/farmer/notifications/') && cleanPath.endsWith('/read')) {
    const nId = cleanPath.split('/')[3];
    const notification = db.notifications.find(n => n.id === nId);
    if (notification) {
      notification.read = true;
      emit();
    }
    return ok(notification);
  }

  if (cleanPath === '/farmer/notifications/read-all') {
    db.notifications.forEach(n => {
      if (n.userId === farmerUserId) n.read = true;
    });
    emit();
    return ok(null);
  }

  // ----------------------------------------------------
  // MARKETPLACE OPPORTUNITIES
  // ----------------------------------------------------
  if (cleanPath === '/marketplace') {
    const listings = [
      {
        id: 'ML-B001',
        status: 'ACTIVE',
        requiredQuantity: 2500,
        expectedPrice: 2750,
        qualityRequired: 'A',
        deliveryLocation: 'Pune Distribution Center',
        matchScore: 94,
        buyerName: 'FreshMart Pune',
        buyerLocation: 'Hadapsar, Pune',
        cropsNeeded: 'Tomato, Onion, Potato',
        produce: {
          cropName: 'Tomato',
          location: 'Pune, Maharashtra',
          availableQuantity: 2500,
          expectedPrice: 2750,
          qualityGrade: 'A',
          images: [cropImage('Tomato')]
        }
      },
      {
        id: 'ML-B002',
        status: 'ACTIVE',
        requiredQuantity: 4000,
        expectedPrice: 2380,
        qualityRequired: 'A',
        deliveryLocation: 'Mumbai Cold Chain Hub',
        matchScore: 89,
        buyerName: 'GreenBasket Maharashtra',
        buyerLocation: 'Vashi, Navi Mumbai',
        cropsNeeded: 'Onion, Pomegranate',
        produce: {
          cropName: 'Onion',
          location: 'Nashik, Maharashtra',
          availableQuantity: 4000,
          expectedPrice: 2380,
          qualityGrade: 'A',
          images: [cropImage('Onion')]
        }
      },
      {
        id: 'ML-B003',
        status: 'ACTIVE',
        requiredQuantity: 5000,
        expectedPrice: 2450,
        qualityRequired: 'B',
        deliveryLocation: 'Solapur Processing Plant',
        matchScore: 78,
        buyerName: 'AgroMart Foods',
        buyerLocation: 'Solapur APMC',
        cropsNeeded: 'Wheat, Potato',
        produce: {
          cropName: 'Wheat',
          location: 'Pune, Maharashtra',
          availableQuantity: 5000,
          expectedPrice: 2450,
          qualityGrade: 'B',
          images: [cropImage('Wheat')]
        }
      }
    ];
    return ok(listings);
  }

  if (cleanPath.startsWith('/marketplace/') && cleanPath.endsWith('/offer') && method === 'POST') {
    const listId = cleanPath.split('/')[2];
    const orderId = nextId('KNX');
    const totalAmount = body.quantity * (body.pricePerUnit / 100);

    // Attribute the order to the acting buyer and to the listing's real owner,
    // instead of a hardcoded demo account and a hardcoded farmer.
    const orderBuyerId = getActorIds('BUYER').buyerId || (DEMO_USERS.BUYER?.id ?? '');
    const listing = db.produce.find((p) => p.id === body.produceId)
      ?? db.produce.find((p) => p.id === listId);
    const orderSellerId = listing
      ? (listing.sellerType === 'FPO' ? (listing.fpoId ?? farmerId) : listing.farmerId)
      : farmerId;
    const orderSellerType = listing?.sellerType ?? 'FARMER';
    const produceId = listing?.id ?? 'PL2003';

    db.orders.push({
      id: orderId,
      buyerId: orderBuyerId,
      sellerId: orderSellerId,
      sellerType: orderSellerType,
      status: 'PENDING',
      totalAmount,
      deliveryLocation: 'Pune',
      createdAt: new Date().toISOString().slice(0, 10),
      items: [{
        id: nextId('OI'),
        orderId,
        produceId,
        quantity: body.quantity,
        price: body.pricePerUnit / 100,
        subtotal: totalAmount
      }]
    });

    db.payments.push({
      id: nextId('PAY'),
      orderId,
      buyerId: orderBuyerId,
      sellerId: orderSellerId,
      amount: totalAmount,
      transactionId: 'TXN' + orderId.slice(-4),
      status: 'PENDING',
      method: 'Escrow',
      createdAt: new Date().toISOString().slice(0, 10)
    });
    
    emit();
    return ok({ orderId, status: 'PENDING' });
  }

  // ----------------------------------------------------
  // AI PREDICTIONS & ASSISTANT
  // ----------------------------------------------------
  if (cleanPath === '/ai/demand' && method === 'POST') {
    const forecast = await predictDemand(body.cropName, body.region || 'Pune');
    return ok(forecast);
  }

  if (cleanPath === '/ai/price' && method === 'POST') {
    const prediction = await predictPrice(body.cropName, body.region || 'Pune');
    return ok(prediction);
  }

  if (cleanPath === '/ai/quality' && method === 'POST') {
    const score = Math.round(80 + Math.random() * 16);
    const iotScore = Math.round(82 + Math.random() * 12);
    const final = Math.round(score * 0.7 + iotScore * 0.3);
    const grade = final >= 90 ? 'A+' : final >= 80 ? 'A' : final >= 70 ? 'B' : final >= 60 ? 'C' : 'D';
    const scan = {
      id: nextId('SCN'),
      scan: { id: nextId('SCN') },
      crop: body.cropName || body.produceId || 'Tomato',
      variety: body.variety || 'Hybrid Red',
      grade,
      score,
      colorQuality: Math.round(78 + Math.random() * 18),
      sizeUniformity: Math.round(75 + Math.random() * 20),
      freshnessScore: Math.round(80 + Math.random() * 16),
      defects: [],
      damagePercent: Math.round(100 - score * 0.4),
      recommendations: [final >= 80 ? 'Suitable for premium market listing' : 'Sell within 3-5 days for best returns'],
      producedAt: new Date().toISOString(),
      blockchainHash: '0x' + Array.from({length: 32}, () => Math.floor(Math.random() * 16).toString(16)).join(''),
      certificate: null,
      detectionMethod: 'OpenCV Fallback',
      modelVersion: 'opencv-cv-v1.0',
      detectionConfidence: 0.78 + Math.random() * 0.12,
      processingTime: Number((0.1 + Math.random() * 0.2).toFixed(2)),
      iotQualityScore: iotScore,
      imageQualityScore: score,
      finalScore: final,
      detections: [],
      iotData: { temperature: 26 + Math.random() * 5, humidity: 62 + Math.random() * 15, gasPpm: 120 + Math.random() * 50, lightLux: 480 + Math.random() * 150 },
    };
    db.quality.push(scan as any);
    emit();
    return ok(scan);
  }

  if (cleanPath === '/quality/analyze' && method === 'POST') {
    const score = Math.round(80 + Math.random() * 16);
    const iotScore = Math.round(82 + Math.random() * 12);
    const final = Math.round(score * 0.7 + iotScore * 0.3);
    const grade = final >= 90 ? 'A+' : final >= 80 ? 'A' : final >= 70 ? 'B' : final >= 60 ? 'C' : 'D';
    const scanId = nextId('SCN');
    const scan: any = {
      id: scanId,
      scan: { id: scanId },
      crop: body.cropName || body.produceId || 'Tomato',
      variety: body.variety || 'Hybrid',
      grade,
      score,
      colorQuality: Math.round(78 + Math.random() * 18),
      sizeUniformity: Math.round(75 + Math.random() * 20),
      freshnessScore: Math.round(80 + Math.random() * 16),
      defects: [],
      damagePercent: Math.round(100 - score * 0.4),
      recommendations: [final >= 80 ? 'Suitable for premium market listing' : 'Sell within 3-5 days for best returns'],
      producedAt: new Date().toISOString(),
      detectionMethod: 'OpenCV Fallback',
      modelVersion: 'opencv-cv-v1.0',
      detectionConfidence: 0.78 + Math.random() * 0.12,
      processingTime: Number((0.1 + Math.random() * 0.2).toFixed(2)),
      iotQualityScore: iotScore,
      imageQualityScore: score,
      finalScore: final,
      detections: Array.from({ length: 8 + Math.floor(Math.random() * 8) }, (_, i) => ({
        x: 5 + (i % 4) * 23 + Math.random() * 5,
        y: 10 + Math.floor(i / 4) * 28 + Math.random() * 5,
        w: 18 + Math.random() * 8,
        h: 16 + Math.random() * 7,
        label: Math.random() > 0.3 ? 'Fresh' : Math.random() > 0.5 ? 'Minor Damage' : 'Spoiled',
        confidence: 0.78 + Math.random() * 0.18,
        color: Math.random() > 0.3 ? '#22c55e' : Math.random() > 0.5 ? '#f97316' : '#ef4444',
      })),
      iotData: { temperature: 26 + Math.random() * 5, humidity: 62 + Math.random() * 15, gasPpm: 120 + Math.random() * 50, lightLux: 480 + Math.random() * 150 },
    };
    db.quality.push(scan as any);
    emit();
    return ok(scan);
  }

  if (cleanPath === '/ai/assistant' && method === 'POST') {
    const msg = body.message || '';
    const q = msg.toLowerCase();
    let text = 'Namaste Samarth! How can I help with your farm today?';

    if (q.includes('tomato') || q.includes('टमाटर') || q.includes('sell')) {
      text = 'Pune APMC मध्ये आज tomato चा modal price ₹2,780 प्रति quintal आहे. कालच्या तुलनेत 4.2% वाढ झाली आहे. AI Insights predict this will rise further to ₹2,950/q over 7 days. I suggest listing a portion of your stock now.';
    } else if (q.includes('pending') || q.includes('order') || q.includes('ऑर्डर')) {
      const pending = db.orders.filter(o => o.sellerId === farmerId && o.status === 'PENDING').length;
      text = `You currently have ${pending} pending order(s). FreshMart Pune is offering ₹2,750/quintal for Tomato. Type "View my orders" to accept.`;
    } else if (q.includes('scheme') || q.includes('योजना')) {
      text = 'You are eligible for PM-KISAN (₹6,000/yr) and PM Crop Insurance (PMFBY). Type "Government schemes" to check details and download checklist documents.';
    } else if (q.includes('price') || q.includes('दर') || q.includes('भाव')) {
      text = 'Today\'s Pune Mandi Modal Prices: Tomato ₹2,780/q, Onion ₹2,350/q, Pomegranate ₹8,200/q. Prices are trending UP.';
    }

    const reply = {
      role: 'ai' as const,
      text,
      timestamp: new Date().toISOString()
    };
    return ok(reply);
  }

  // ----------------------------------------------------
  // QUALITY SCANS (CERTIFICATES)
  // ----------------------------------------------------
  if (cleanPath === '/quality/scans') {
    const list = db.quality;
    return ok({ data: list });
  }

  if (cleanPath.startsWith('/quality/') && cleanPath.endsWith('/certificate')) {
    const sId = cleanPath.split('/')[2];
    const scan = db.quality.find(q => q.id === sId);
    const cert = {
      id: nextId('CRT'),
      certificateId: 'CERT-' + Math.random().toString(36).slice(-6).toUpperCase(),
      blockchainHash: '0x' + Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10),
      qrCode: 'https://verify.kisannexus.in/qr/cert-' + sId,
      scan
    };
    if (scan) {
      scan.certificateId = cert.certificateId;
      scan.blockchainHash = cert.blockchainHash;
      emit();
    }
    return ok(cert);
  }

  // ----------------------------------------------------
  // TRACEABILITY
  // ----------------------------------------------------
  if (cleanPath.startsWith('/traceability/')) {
    const code = cleanPath.split('/')[2];
    const batch = db.traceBatches.find(b => b.batchCode === code || b.id === code || b.orderId === code);
    if (batch) {
      const events = db.traceEvents.filter(e => e.batchId === batch.id);
      return ok({ batch, events });
    }
  }

  if (cleanPath === '/traceability') {
    const list = db.traceBatches.filter(b => b.farmerId === farmerId);
    return ok(list);
  }

  // ----------------------------------------------------
  // BLOCKCHAIN DASHBOARD
  // ----------------------------------------------------
  const contracts = [
    {
      id: 'SC-101',
      name: 'Direct Farmer Escrow',
      type: 'PAYMENT_ESCROW',
      status: 'ACTIVE',
      executions: 42,
      totalValue: 482000,
      conditions: [
        { name: 'Quality certification Grade A', status: 'met', progress: 100 },
        { name: 'Rider GPS pickup check', status: 'met', progress: 100 },
        { name: 'Buyer delivery verification', status: 'pending', progress: 50 }
      ],
      createdAt: '2026-08-20'
    },
    {
      id: 'SC-102',
      name: 'Quality Guarantee',
      type: 'QUALITY_GUARANTEE',
      status: 'ACTIVE',
      executions: 24,
      totalValue: 240000,
      conditions: [
        { name: 'AI Quality Score ≥ 85/100', status: 'met', progress: 100 },
        { name: 'Verified Origin', status: 'met', progress: 100 },
        { name: 'Blockchain Recorded', status: 'met', progress: 100 }
      ],
      createdAt: '2026-08-01T00:00:00Z'
    }
  ];

  if (cleanPath === '/blockchain/dashboard') {
    const list = db.traceBatches.filter(b => b.farmerId === farmerId).map(toTraceRecord);
    return ok({
      totalRecords: list.length,
      verifiedRecords: list.filter(t => t.journey.every(j => j.verified)).length,
      totalBlocks: list.reduce((s, t) => s + t.journey.length, 0),
      activeContracts: contracts.length,
      totalVolume: contracts.reduce((s, c) => s + c.totalValue, 0),
      avgTrustScore: list.length ? Math.round(list.reduce((s, t) => s + t.trustScore, 0) / list.length) : 0
    });
  }

  if (cleanPath === '/blockchain/trace') {
    const list = db.traceBatches.filter(b => b.farmerId === farmerId).map(toTraceRecord);
    return ok(list);
  }

  if (cleanPath.startsWith('/blockchain/trace/')) {
    const code = decodeURIComponent(cleanPath.split('/')[3] || '');
    const tb = db.traceBatches.find(b => b.batchCode === code || b.id === code || b.orderId === code);
    if (!tb) return err('Trace record not found', 'NOT_FOUND');
    return ok(toTraceRecord(tb));
  }

    if (cleanPath.startsWith('/blockchain/contracts')) {
    if (cleanPath === '/blockchain/contracts') return ok(contracts);
    const cId = cleanPath.split('/')[3];
    const contract = contracts.find(c => c.id === cId);
    return contract ? ok(contract) : err('Contract not found', 'NOT_FOUND');
  }

  if (cleanPath === '/dashboard') {
    return ok(buildDashboard(farmerId, farmerUserId));
  }

  if (cleanPath.startsWith('/weather')) {
    const farmer = db.farmers.find(f => f.userId === farmerUserId);
    const city = farmer?.district || 'Pune';
    return ok({
      city,
      temperature: 28,
      temp: 28,
      feelsLike: 30,
      condition: 'Partly Cloudy',
      humidity: 64,
      high: 31,
      low: 19,
      wind: 12,
      forecast: [
        { day: 'Mon', high: 29, low: 18, condition: 'Sunny' },
        { day: 'Tue', high: 31, low: 20, condition: 'Partly Cloudy' },
        { day: 'Wed', high: 28, low: 19, condition: 'Cloudy' },
        { day: 'Thu', high: 30, low: 20, condition: 'Light Rain' },
        { day: 'Fri', high: 32, low: 21, condition: 'Sunny' }
      ]
    });
  }

  if (cleanPath === '/crops') {
    const crops = [
      { id: 'C01', name: 'Tomato' },
      { id: 'C02', name: 'Onion' },
      { id: 'C03', name: 'Wheat' },
      { id: 'C04', name: 'Pomegranate' },
      { id: 'C05', name: 'Potato' },
      { id: 'C06', name: 'Soybean' },
      { id: 'C07', name: 'Cotton' }
    ];
    return ok(crops);
  }

  // ----------------------------------------------------
  // APMC MANDI PRICES
  // ----------------------------------------------------
  if (cleanPath === '/mandi/prices') {
    const comm = urlParams.get('commodity');
    let list = [
      { state: 'Maharashtra', market: 'Pune APMC', commodity: 'Tomato', variety: 'Hybrid Red', minPrice: 2400, maxPrice: 2900, modalPrice: 2780, arrivalDate: '2026-08-26', district: 'Pune', change: 4.2, demand: 'high', forecast: 'Rising expected' },
      { state: 'Maharashtra', market: 'Nashik APMC', commodity: 'Tomato', variety: 'Hybrid Red', minPrice: 2500, maxPrice: 3000, modalPrice: 2920, change: 6.1, demand: 'high', forecast: 'Rising expected', arrivalDate: '2026-08-26', district: 'Nashik' },
      { state: 'Maharashtra', market: 'Pimpri Market', commodity: 'Tomato', variety: 'Local', minPrice: 2300, maxPrice: 2800, modalPrice: 2690, change: 2.4, demand: 'medium', forecast: 'Stable', arrivalDate: '2026-08-26', district: 'Pune' },
      { state: 'Maharashtra', market: 'Pune APMC', commodity: 'Onion', variety: 'Lasalgaon Red', minPrice: 2000, maxPrice: 2500, modalPrice: 2350, arrivalDate: '2026-08-26', district: 'Pune', change: 2.8, demand: 'medium' },
      { state: 'Maharashtra', market: 'Pune APMC', commodity: 'Wheat', variety: 'Lokwan', minPrice: 2200, maxPrice: 2600, modalPrice: 2420, arrivalDate: '2026-08-26', district: 'Pune', change: -1.1, demand: 'medium' },
      { state: 'Maharashtra', market: 'Pune APMC', commodity: 'Pomegranate', variety: 'Bhagwa', minPrice: 7500, maxPrice: 9000, modalPrice: 8200, arrivalDate: '2026-08-26', district: 'Pune', change: 6.4, demand: 'high' }
    ];
    if (comm) {
      list = list.filter(m => m.commodity.toLowerCase() === comm.toLowerCase());
    }
    return ok({ prices: list, stats: { trendingUp: 4, trendingDown: 1, highDemand: 3, avgPrice: 3420 } });
  }

  if (cleanPath === '/mandi/commodities') {
    return ok(['Tomato', 'Onion', 'Wheat', 'Pomegranate', 'Potato', 'Soybean', 'Cotton']);
  }

  if (cleanPath === '/mandi/states') {
    return ok(['Maharashtra', 'Karnataka', 'Gujarat', 'Madhya Pradesh']);
  }

  // ---------------------------------------------------------------- logistics
  // The farmer logistics screen derives its delivery history from the shipment
  // list (delivered rows only). Without a mock here the offline build rendered
  // "No deliveries match this filter" and the bulk-export selection had nothing
  // to act on.
  if (cleanPath === '/logistics/shipments') {
    const shipments = [
      { id: 'SHP-1001', shipmentCode: 'SHP-1001', status: 'DELIVERED', cropName: 'Tomato', dropName: 'Pune APMC', transportCost: 1450, pickedUpAt: '2026-09-02T06:00:00.000Z', deliveredAt: '2026-09-02T13:20:00.000Z', scheduledFor: '2026-09-02T09:00:00.000Z', etaMinutes: 300, orderNumber: 'KNX-2401' },
      { id: 'SHP-1002', shipmentCode: 'SHP-1002', status: 'DELIVERED', cropName: 'Onion', dropName: 'Mumbai Cold Chain Hub', transportCost: 2200, pickedUpAt: '2026-09-05T05:30:00.000Z', deliveredAt: '2026-09-05T17:45:00.000Z', scheduledFor: '2026-09-05T09:00:00.000Z', etaMinutes: 300, orderNumber: 'KNX-2402' },
      { id: 'SHP-1003', shipmentCode: 'SHP-1003', status: 'DELIVERED', cropName: 'Grapes', dropName: 'Nashik Export Terminal', transportCost: 3100, pickedUpAt: '2026-09-09T04:00:00.000Z', deliveredAt: '2026-09-09T19:10:00.000Z', scheduledFor: '2026-09-09T08:00:00.000Z', etaMinutes: 420, orderNumber: 'KNX-2403' },
      { id: 'SHP-1004', shipmentCode: 'SHP-1004', status: 'DELIVERED', cropName: 'Wheat', dropName: 'Sangli Roller Flour Mill', transportCost: 1800, pickedUpAt: '2026-09-14T07:00:00.000Z', deliveredAt: '2026-09-14T15:30:00.000Z', scheduledFor: '2026-09-14T09:00:00.000Z', etaMinutes: 300, orderNumber: 'KNX-2404' },
      { id: 'SHP-1005', shipmentCode: 'SHP-1005', status: 'IN_TRANSIT', cropName: 'Banana', dropName: 'Pune Distribution Centre', transportCost: 1650, pickedUpAt: '2026-09-18T06:15:00.000Z', scheduledFor: '2026-09-18T10:00:00.000Z', etaMinutes: 240, orderNumber: 'KNX-2405' },
      { id: 'SHP-1006', shipmentCode: 'SHP-1006', status: 'PICKED_UP', cropName: 'Cotton', dropName: 'Akola Ginning Unit', transportCost: 4200, pickedUpAt: '2026-09-20T05:00:00.000Z', scheduledFor: '2026-09-20T12:00:00.000Z', etaMinutes: 600, orderNumber: 'KNX-2406' },
    ];
    const wanted = urlParams.get('status');
    const list = wanted ? shipments.filter((s) => s.status === wanted) : shipments;
    return ok(list);
  }

  if (cleanPath === '/logistics/vehicles') {
    return ok([
      { id: 'VEH-1', registration: 'MH 12 AB 1234', type: 'REEFER', capacityKg: 5000, status: 'AVAILABLE' },
      { id: 'VEH-2', registration: 'MH 12 CD 5678', type: 'FLATBED', capacityKg: 8000, status: 'ON_TRIP' },
      { id: 'VEH-3', registration: 'MH 12 EF 9012', type: 'REEFER', capacityKg: 3000, status: 'MAINTENANCE' },
    ]);
  }

  if (cleanPath === '/logistics/dashboard' || cleanPath === '/logistics/stats') {
    return ok({
      totalShipments: 24,
      inTransit: 6,
      delivered: 18,
      delayed: 2,
      onTimeRate: 92.4,
      avgDeliveryHours: 7.8,
      freightSpend: 186400,
      activeVehicles: 9,
    });
  }

  if (cleanPath === '/mandi/summary') {
    return ok({ avgPrice: 3420, highestPrice: 8650, priceChange: 4.7, totalMarkets: 24 });
  }

  // ---------------------------------------------------------- procurement RFQs
  // The buyer Requirements screen loads these two endpoints on mount. Without a
  // mock here it fell through to "Endpoint not mocked" and the screen rendered
  // an error instead of data.
  if (cleanPath === '/buyer/requirements' && method === 'GET') {
    const requirements = [
      {
        id: 'req-1',
        requirementCode: 'REQ-2401',
        cropName: 'Tomato',
        variety: 'Abhinav Hybrid',
        quantity: 5000,
        unit: 'KG',
        qualityRequired: 'A',
        minPrice: 2700,
        maxPrice: 2900,
        deliveryLocation: 'Pune, Maharashtra',
        deliveryWindow: 'Within 7 days',
        deadline: '2026-09-30',
        status: 'PROPOSALS_AVAILABLE',
        createdAt: '2026-09-10T09:00:00.000Z',
        proposals: [
          { id: 'prop-1', status: 'PENDING', supplierCount: 3, coveragePct: 100, totalQuantity: 5000 },
        ],
        _count: { matches: 4, proposals: 1 },
      },
      {
        id: 'req-2',
        requirementCode: 'REQ-2402',
        cropName: 'Onion',
        variety: 'Red Onion',
        quantity: 8000,
        unit: 'KG',
        qualityRequired: 'A',
        minPrice: 2800,
        maxPrice: 3200,
        deliveryLocation: 'Mumbai, Maharashtra',
        deliveryWindow: 'Within 10 days',
        deadline: '2026-10-08',
        status: 'OPEN',
        createdAt: '2026-09-18T09:00:00.000Z',
        proposals: [],
        _count: { matches: 6, proposals: 0 },
      },
      {
        id: 'req-3',
        requirementCode: 'REQ-2398',
        cropName: 'Wheat',
        variety: 'Sharbati Gold',
        quantity: 12000,
        unit: 'KG',
        qualityRequired: 'Premium',
        minPrice: 3200,
        maxPrice: 3500,
        deliveryLocation: 'Nashik, Maharashtra',
        deliveryWindow: 'Within 14 days',
        deadline: null,
        status: 'ACCEPTED',
        createdAt: '2026-08-28T09:00:00.000Z',
        proposals: [
          { id: 'prop-3', status: 'ACCEPTED', supplierCount: 2, coveragePct: 100, totalQuantity: 12000 },
        ],
        _count: { matches: 5, proposals: 1 },
      },
    ];
    const crop = urlParams.get('crop');
    const status = urlParams.get('status');
    const filtered = requirements.filter(
      (r) => (!crop || r.cropName.toLowerCase().includes(crop.toLowerCase()))
        && (!status || status === 'ALL' || r.status === status),
    );
    return ok({ requirements: filtered, total: filtered.length });
  }

  if (cleanPath === '/buyer/procurement' && method === 'GET') {
    return ok({
      requirements: [],
      proposals: [],
      allocations: [],
      orders: [],
      stats: {
        openRequirements: 1,
        proposalsAvailable: 1,
        acceptedRequirements: 1,
        totalProcured: 12000,
        multiSupplierOrders: 1,
        suppliersEngaged: 3,
        totalSpend: 3480000,
      },
    });
  }

  // ---------------------------------------------------------- assistant message (mock)
  if (cleanPath === '/assistant/message' && method === 'POST') {
    const text = String((body as any)?.text || '').toLowerCase();
    let reply = "I'm Saathi, your farming assistant. I'm running in demo mode — ask me about crops, prices, weather, or government schemes.";
    let intent = 'general';
    if (text.includes('price') || text.includes('rate') || text.includes('mandi')) {
      reply = 'Crop prices vary by market and variety. Check Live Mandi in your dashboard for today’s rates, or tell me your crop and location for an estimate.';
      intent = 'price_query';
    } else if (text.includes('weather') || text.includes('rain')) {
      reply = 'Weather data comes from Open-Meteo. Check your farmer dashboard header for live temperature, humidity, and gas readings.';
      intent = 'weather_query';
    } else if (text.includes('crop') || text.includes('farm') || text.includes('grow')) {
      reply = 'For crop advice, use AI Intelligence in your dashboard or scan produce with the AI Quality Scanner to check grade and defects.';
      intent = 'crop_query';
    } else if (text.includes('scheme') || text.includes('government') || text.includes('subsidy')) {
      reply = 'Browse Government Schemes in your dashboard for active central and state schemes with eligibility and application links.';
      intent = 'scheme_query';
    } else if (text.includes('order') || text.includes('buy') || text.includes('sell')) {
      reply = 'Visit Marketplace to list produce or place orders. Use Orders to track your active shipments.';
      intent = 'market_query';
    }
    return ok({
      reply,
      intent,
      confidence: 0.85,
      entities: {},
      actions: [],
      model_version: 'saathi-demo-v1',
      navigateTo: null,
      lang: (body as any)?.lang ?? 'en',
      assistantName: 'Saathi',
      timestamp: new Date().toISOString(),
    });
  }

  return err(`Endpoint not mocked: ${method} ${path}`, 'NOT_FOUND');
}
