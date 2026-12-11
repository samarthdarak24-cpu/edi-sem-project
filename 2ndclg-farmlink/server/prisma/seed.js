import { PrismaClient, Role, UserStatus, VerificationStatus, ProduceStatus, OrderStatus, PaymentStatus, ShipmentStatus, MarketplaceListingStatus, AggregationBatchStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
const prisma = new PrismaClient();
async function main() {
    console.log('🌱 Seeding KisanNexus database with full demo data...\n');
    const hash = (p) => bcrypt.hash(p, 12);
    // ============================================================
    // CROPS
    // ============================================================
    console.log('📦 Creating crops...');
    const cropData = [
        { name: 'Tomato', category: 'Vegetables' },
        { name: 'Onion', category: 'Vegetables' },
        { name: 'Potato', category: 'Vegetables' },
        { name: 'Wheat', category: 'Grains' },
        { name: 'Rice', category: 'Grains' },
        { name: 'Corn', category: 'Grains' },
        { name: 'Soybean', category: 'Oilseeds' },
        { name: 'Cotton', category: 'Cash Crops' },
        { name: 'Grapes', category: 'Fruits' },
        { name: 'Mango', category: 'Fruits' },
        { name: 'Banana', category: 'Fruits' },
        { name: 'Pomegranate', category: 'Fruits' },
        { name: 'Orange', category: 'Fruits' },
        { name: 'Tur Dal', category: 'Pulses' },
        { name: 'Chickpea', category: 'Pulses' },
        { name: 'Garlic', category: 'Vegetables' },
        { name: 'Cauliflower', category: 'Vegetables' },
        { name: 'Spinach', category: 'Vegetables' },
    ];
    const crops = {};
    for (const c of cropData) {
        crops[c.name] = await prisma.crop.upsert({ where: { name: c.name }, update: {}, create: c });
    }
    console.log(`  ✅ ${Object.keys(crops).length} crops created`);
    // ============================================================
    // ADMIN
    // ============================================================
    console.log('👤 Creating admin...');
    const admin = await prisma.user.upsert({
        where: { email: 'admin@kisannexus.in' },
        update: {},
        create: {
            name: 'KisanNexus Admin',
            email: 'admin@kisannexus.in',
            phone: '+919820010000',
            passwordHash: await hash('admin123'),
            role: Role.ADMIN,
            status: UserStatus.ACTIVE,
        },
    });
    // ============================================================
    // FARMERS (5)
    // ============================================================
    console.log('🌾 Creating farmers...');
    const farmerData = [
        { name: 'Rajesh Kumar', email: 'farmer@kisannexus.in', phone: '+919820011223', password: 'farmer123', code: 'FRM-001', village: 'Ozar', district: 'Nashik', state: 'Maharashtra', pincode: '422206', lat: 20.0123, lng: 73.8567, soilType: 'Black / Regur', irrigation: 'Drip', water: 'Borewell', organic: false },
        { name: 'Vikram Singh', email: 'vikram@kisannexus.in', phone: '+919820011224', password: 'farmer123', code: 'FRM-002', village: 'Pimpalgaon', district: 'Nashik', state: 'Maharashtra', pincode: '423301', lat: 19.9234, lng: 73.7891, soilType: 'Deep Black', irrigation: 'Drip', water: 'Canal', organic: true },
        { name: 'Sunita Devi', email: 'sunita@kisannexus.in', phone: '+919820011225', password: 'farmer123', code: 'FRM-003', village: 'Yeola', district: 'Nashik', state: 'Maharashtra', pincode: '423401', lat: 20.0456, lng: 74.0123, soilType: 'Medium Black', irrigation: 'Flood', water: 'Well', organic: false },
        { name: 'Prakash Patel', email: 'prakash@kisannexus.in', phone: '+919820011226', password: 'farmer123', code: 'FRM-004', village: 'Kalwan', district: 'Nashik', state: 'Maharashtra', pincode: '423501', lat: 20.1567, lng: 73.9456, soilType: 'Sandy Loam', irrigation: 'Sprinkler', water: 'Borewell', organic: true },
        { name: 'Laxmi Narayan', email: 'laxmi@kisannexus.in', phone: '+919820011227', password: 'farmer123', code: 'FRM-005', village: 'Sgaon', district: 'Nashik', state: 'Maharashtra', pincode: '423502', lat: 20.2890, lng: 73.8234, soilType: 'Clay', irrigation: 'Drip', water: 'River', organic: false },
    ];
    const farmers = [];
    for (const fd of farmerData) {
        const u = await prisma.user.upsert({
            where: { email: fd.email },
            update: {},
            create: { name: fd.name, email: fd.email, phone: fd.phone, passwordHash: await hash(fd.password), role: Role.FARMER, status: UserStatus.ACTIVE },
        });
        const fp = await prisma.farmerProfile.upsert({
            where: { userId: u.id },
            update: {},
            create: { userId: u.id, code: fd.code, village: fd.village, district: fd.district, state: fd.state, pincode: fd.pincode, verificationStatus: VerificationStatus.VERIFIED, preferredLanguage: 'en', bankAccountNumber: `ACC${Math.floor(Math.random() * 900000) + 100000}`, bankIfsc: 'SBIN0001234', bankName: 'State Bank of India' },
        });
        // Create 1-2 farms per farmer
        const farms = [];
        for (let fi = 0; fi < (fd.code === 'FRM-001' ? 2 : 1); fi++) {
            const farm = await prisma.farm.create({
                data: {
                    farmerId: fp.id,
                    name: fi === 0 ? 'Main Field' : `Field ${String.fromCharCode(65 + fi)}`,
                    location: `${fd.village}, ${fd.district}`,
                    village: fd.village, district: fd.district, state: fd.state, pincode: fd.pincode,
                    latitude: fd.lat + (fi * 0.01),
                    longitude: fd.lng + (fi * 0.01),
                    totalAcreage: fd.code === 'FRM-001' ? (fi === 0 ? 4.5 : 2.0) : (3 + Math.random() * 4),
                    soilType: fd.soilType,
                    irrigationType: fd.irrigation,
                    waterSource: fd.water,
                    organicCertified: fd.organic,
                },
            });
            farms.push(farm);
            // Farm crops
            const cropNames = Object.keys(crops).slice(0, 3 + Math.floor(Math.random() * 2));
            for (const cn of cropNames) {
                await prisma.farmCrop.create({
                    data: {
                        farmId: farm.id, cropName: cn, variety: cn === 'Tomato' ? 'Hybrid' : cn === 'Onion' ? 'Red Onion' : cn === 'Grapes' ? 'Thompson Seedless' : 'Local',
                        acreage: 0.5 + Math.random() * 3,
                        season: 'Kharif 2026',
                        expectedYield: 50 + Math.random() * 200,
                        isActive: Math.random() > 0.3,
                    },
                });
            }
        }
        // Create produce listings
        const produceCrops = Object.keys(crops).slice(0, 3);
        for (const cn of produceCrops) {
            const qty = 200 + Math.floor(Math.random() * 2000);
            const unitPrice = 1000 + Math.floor(Math.random() * 5000);
            const score = 70 + Math.floor(Math.random() * 30);
            const grade = score >= 90 ? 'A+' : score >= 80 ? 'A' : score >= 70 ? 'B+' : 'B';
            const farm = farms[0];
            await prisma.produce.upsert({
                where: { id: `${fd.code}-${cn}`.toLowerCase() },
                update: {},
                create: {
                    id: `${fd.code}-${cn}`.toLowerCase(),
                    farmerId: fp.id,
                    farmId: farm.id,
                    cropId: crops[cn].id,
                    cropName: cn,
                    variety: cn === 'Tomato' ? 'Hybrid' : cn === 'Onion' ? 'Red Onion' : cn === 'Grapes' ? 'Thompson Seedless' : cn === 'Wheat' ? 'Sharbati' : 'Local',
                    quantity: qty,
                    availableQuantity: qty,
                    unit: 'KG',
                    expectedPrice: unitPrice,
                    minimumPrice: Math.round(unitPrice * 0.75),
                    qualityGrade: grade,
                    qualityScore: score,
                    harvestDate: new Date(Date.now() - Math.random() * 30 * 86400000),
                    location: `${fd.village}, ${fd.district}, ${fd.state}`,
                    description: `Fresh ${cn.toLowerCase()} from ${fd.village} farms. ${score >= 85 ? 'Premium quality, ideal for export.' : 'Good quality, suitable for domestic market.'}`,
                    images: [`https://images.unsplash.com/photo-${cn === 'Tomato' ? '1592924357228-91a4daadcfea' : cn === 'Onion' ? '1618512495732-799b6856dc97' : cn === 'Grapes' ? '1563285536-9e1b8b5e8b2e' : '1596040033229-a9821ebd058d'}?auto=format&fit=crop&w=600&q=80`],
                    status: ProduceStatus.ACTIVE,
                    publishedAt: new Date(),
                },
            });
        }
        farmers.push({ user: u, profile: fp, farms });
        console.log(`  ✅ Farmer: ${fd.name} (${farmerData.indexOf(fd) + 1}/5)`);
    }
    // ============================================================
    // FPOs (3)
    // ============================================================
    console.log('\n🏢 Creating FPOs...');
    const fpoData = [
        { name: 'Sahyadri Producer Company Ltd.', email: 'fpo@sahyadri.coop', phone: '+919820011224', password: 'fpo123', code: 'FPO-001', regNo: 'MH-2020-12345', contact: 'Sunil Patil', district: 'Nashik', state: 'Maharashtra' },
        { name: 'Mahagrapes FPO', email: 'mahagrapes@fpo.in', phone: '+919820011228', password: 'fpo123', code: 'FPO-002', regNo: 'MH-2021-54321', contact: 'Meena Shinde', district: 'Nashik', state: 'Maharashtra' },
        { name: 'AgriConnect FPO', email: 'agrifpo@kisan.in', phone: '+919820011229', password: 'fpo123', code: 'FPO-003', regNo: 'MH-2022-98765', contact: 'Ramesh Jadhav', district: 'Pune', state: 'Maharashtra' },
    ];
    const fpos = [];
    for (const fd of fpoData) {
        const u = await prisma.user.upsert({
            where: { email: fd.email },
            update: {},
            create: { name: fd.name, email: fd.email, phone: fd.phone, passwordHash: await hash(fd.password), role: Role.FPO, status: UserStatus.ACTIVE },
        });
        const fpo = await prisma.fpo.upsert({
            where: { userId: u.id },
            update: {},
            create: { userId: u.id, name: fd.name, code: fd.code, registrationNumber: fd.regNo, location: fd.district, district: fd.district, state: fd.state, contactPerson: fd.contact },
        });
        // Link 2-3 farmers to each FPO
        const linkedFarmers = farmers.slice(fpoData.indexOf(fd), fpoData.indexOf(fd) + 2);
        for (const f of linkedFarmers) {
            await prisma.fpoFarmer.upsert({
                where: { fpoId_farmerId: { fpoId: fpo.id, farmerId: f.profile.id } },
                update: {},
                create: { fpoId: fpo.id, farmerId: f.profile.id },
            });
        }
        // FPO Inventory
        for (const [cn, cc] of Object.entries(crops).slice(0, 4)) {
            await prisma.inventory.upsert({
                where: { fpoId_cropId: { fpoId: fpo.id, cropId: cc.id } },
                update: {},
                create: { fpoId: fpo.id, cropId: cc.id, cropName: cn, available: 500 + Math.floor(Math.random() * 2000), reserved: Math.floor(Math.random() * 200), sold: Math.floor(Math.random() * 500), damaged: Math.floor(Math.random() * 50) },
            });
        }
        // Aggregation batches
        const batchCrops = Object.keys(crops).slice(0, 2);
        for (const cn of batchCrops) {
            await prisma.aggregationBatch.upsert({
                where: { id: `${fd.code}-BATCH-${cn}`.toLowerCase() },
                update: {},
                create: {
                    id: `${fd.code}-BATCH-${cn}`.toLowerCase(),
                    fpoId: fpo.id,
                    cropId: crops[cn].id,
                    cropName: cn,
                    totalQuantity: 500 + Math.floor(Math.random() * 1500),
                    qualityGrade: 'A',
                    status: AggregationBatchStatus.LISTED,
                },
            });
        }
        fpos.push({ user: u, fpo });
        console.log(`  ✅ FPO: ${fd.name} (${fpos.length}/3)`);
    }
    // ============================================================
    // BUYERS (5)
    // ============================================================
    console.log('\n🏪 Creating buyers...');
    const buyerData = [
        { name: 'FreshRoots Pvt Ltd', email: 'buyer@freshroots.com', phone: '+919820011225', password: 'buyer123', businessName: 'FreshRoots Pvt Ltd', businessType: 'Private Limited', gstin: '27AABCF1234C1ZA', address: 'Sector 12, Vashi', district: 'Mumbai', state: 'Maharashtra', pincode: '400703' },
        { name: 'Organic Basket Co.', email: 'organic@basket.com', phone: '+919820011230', password: 'buyer123', businessName: 'Organic Basket Co.', businessType: 'Partnership', gstin: '27AABCO5678D2ZB', address: 'Koramangala, 5th Block', district: 'Bengaluru', state: 'Karnataka', pincode: '560095' },
        { name: 'FarmToTable Foods', email: 'farmtotable@ftt.in', phone: '+919820011231', password: 'buyer123', businessName: 'FarmToTable Foods Ltd', businessType: 'Public Limited', gstin: '27AABCF8765E3ZC', address: 'MIDC, Andheri East', district: 'Mumbai', state: 'Maharashtra', pincode: '400093' },
        { name: 'AgriMart Solutions', email: 'agrimart@solutions.com', phone: '+919820011232', password: 'buyer123', businessName: 'AgriMart Solutions Pvt Ltd', businessType: 'Private Limited', gstin: '27AABCA4321F4ZD', address: 'FC Road, Deccan', district: 'Pune', state: 'Maharashtra', pincode: '411004' },
        { name: 'GreenHarvest Exports', email: 'export@greenharvest.com', phone: '+919820011233', password: 'buyer123', businessName: 'GreenHarvest Exports', businessType: 'Export House', gstin: '27AABCG1357G5ZE', address: 'Kalina, Santacruz East', district: 'Mumbai', state: 'Maharashtra', pincode: '400098' },
    ];
    const buyers = [];
    for (const bd of buyerData) {
        const u = await prisma.user.upsert({
            where: { email: bd.email },
            update: {},
            create: { name: bd.name, email: bd.email, phone: bd.phone, passwordHash: await hash(bd.password), role: Role.BUYER, status: UserStatus.ACTIVE },
        });
        await prisma.buyerProfile.upsert({
            where: { userId: u.id },
            update: {},
            create: { userId: u.id, businessName: bd.businessName, businessType: bd.businessType, gstin: bd.gstin, address: bd.address, district: bd.district, state: bd.state, pincode: bd.pincode },
        });
        buyers.push({ user: u });
        console.log(`  ✅ Buyer: ${bd.name} (${buyers.length}/5)`);
    }
    // ============================================================
    // MARKETPLACE LISTINGS
    // ============================================================
    console.log('\n🏪 Creating marketplace listings...');
    const listings = [];
    for (const cn of ['Tomato', 'Onion', 'Grapes', 'Wheat', 'Rice']) {
        const crop = crops[cn];
        const produce = await prisma.produce.findFirst({ where: { cropName: cn } });
        if (produce) {
            const listing = await prisma.marketplaceListing.upsert({
                where: { produceId: produce.id },
                update: {},
                create: {
                    produceId: produce.id,
                    title: `${cn} - ${Math.floor(Math.random() * 1000) + 500} KG needed`,
                    description: `Looking for fresh ${cn} with quality grade A. Delivery to Mumbai/Pune required within 3 days of confirmation.`,
                    requiredQuantity: 500 + Math.floor(Math.random() * 1500),
                    qualityRequired: 'A',
                    expectedPrice: produce.expectedPrice || 2000,
                    deliveryLocation: 'Mumbai APMC',
                    deliveryDate: new Date(Date.now() + 5 * 86400000),
                    status: MarketplaceListingStatus.ACTIVE,
                },
            });
            listings.push(listing);
        }
    }
    console.log(`  ✅ ${listings.length} marketplace listings created`);
    // ============================================================
    // ORDERS
    // ============================================================
    console.log('\n📋 Creating orders...');
    const orderStatuses = [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.COMPLETED];
    const allProduce = await prisma.produce.findMany({ take: 10 });
    const orders = [];
    for (let i = 0; i < 12; i++) {
        const produce = allProduce[i % allProduce.length];
        const buyer = buyers[i % buyers.length].user;
        const seller = farmers[i % farmers.length].user;
        const status = orderStatuses[i % orderStatuses.length];
        const qty = 100 + Math.floor(Math.random() * 400);
        const price = produce.expectedPrice || 2000;
        const total = qty * price / 100; // per quintal conversion
        const order = await prisma.order.upsert({
            where: { id: `ORD-2026-${String(1000 + i).padStart(4, '0')}` },
            update: {},
            create: {
                id: `ORD-2026-${String(1000 + i).padStart(4, '0')}`,
                buyerId: buyer.id,
                sellerId: seller.id,
                sellerType: 'FARMER',
                fpoId: i % 3 === 0 ? fpos[0]?.fpo.id : null,
                status,
                totalAmount: total,
                deliveryLocation: buyer.email.includes('mumbai') ? 'Mumbai, Maharashtra' : buyer.email.includes('pune') ? 'Pune, Maharashtra' : 'Bengaluru, Karnataka',
                deliveryAddress: `Warehouse ${Math.floor(Math.random() * 50) + 1}, APMC Market, ${buyer.email.includes('mumbai') ? 'Mumbai' : buyer.email.includes('pune') ? 'Pune' : 'Bengaluru'}`,
                expectedDelivery: new Date(Date.now() + (3 + i) * 86400000),
                actualDelivery: status === 'DELIVERED' || status === 'COMPLETED' ? new Date(Date.now() - 2 * 86400000) : null,
            },
        });
        // Order item
        await prisma.orderItem.upsert({
            where: { id: `${order.id}-ITEM-1` },
            update: {},
            create: {
                id: `${order.id}-ITEM-1`,
                orderId: order.id,
                produceId: produce.id,
                quantity: qty,
                pricePerUnit: price / 100,
                subtotal: total,
            },
        });
        // Order status history
        await prisma.orderStatusHistory.createMany({
            data: [
                { orderId: order.id, toStatus: OrderStatus.PENDING, note: 'Order placed' },
                ...(status !== 'PENDING' ? [{ orderId: order.id, fromStatus: OrderStatus.PENDING, toStatus: OrderStatus.CONFIRMED, note: 'Order confirmed by seller' }] : []),
                ...(['PROCESSING', 'SHIPPED', 'DELIVERED', 'COMPLETED'].includes(status) ? [{ orderId: order.id, fromStatus: OrderStatus.CONFIRMED, toStatus: OrderStatus.PROCESSING, note: 'Order being prepared' }] : []),
                ...(['SHIPPED', 'DELIVERED', 'COMPLETED'].includes(status) ? [{ orderId: order.id, fromStatus: OrderStatus.PROCESSING, toStatus: OrderStatus.SHIPPED, note: 'Shipment dispatched' }] : []),
                ...(['DELIVERED', 'COMPLETED'].includes(status) ? [{ orderId: order.id, fromStatus: OrderStatus.SHIPPED, toStatus: OrderStatus.DELIVERED, note: 'Delivered to buyer' }] : []),
                ...(status === 'COMPLETED' ? [{ orderId: order.id, fromStatus: OrderStatus.DELIVERED, toStatus: OrderStatus.COMPLETED, note: 'Order completed and payment released' }] : []),
            ],
            skipDuplicates: true,
        });
        // Payment
        const paymentStatuses = [PaymentStatus.PENDING, PaymentStatus.PROCESSING, PaymentStatus.PAID, PaymentStatus.PAID];
        const pStatus = paymentStatuses[i % paymentStatuses.length];
        await prisma.payment.upsert({
            where: { id: `PAY-${order.id}` },
            update: {},
            create: {
                id: `PAY-${order.id}`,
                orderId: order.id,
                buyerId: buyer.id,
                sellerId: seller.id,
                amount: total,
                gateway: 'ESCROW',
                gatewayTxnId: `TXN${Date.now()}${i}`,
                status: pStatus,
                method: 'UPI',
                paidAt: pStatus === 'PAID' ? new Date() : null,
            },
        });
        // Shipment
        if (['SHIPPED', 'DELIVERED', 'COMPLETED'].includes(status)) {
            await prisma.shipment.upsert({
                where: { orderId: order.id },
                update: {},
                create: {
                    orderId: order.id,
                    pickupLocation: `${produce.location}`,
                    deliveryLocation: order.deliveryLocation,
                    trackingNumber: `TRK${Date.now()}${i}`,
                    carrier: ['DTDC', 'Delhivery', 'IndiaPost', 'BlueDart'][i % 4],
                    status: status === 'SHIPPED' ? ShipmentStatus.IN_TRANSIT : status === 'DELIVERED' ? ShipmentStatus.DELIVERED : ShipmentStatus.DELIVERED,
                    estimatedDelivery: new Date(Date.now() + 3 * 86400000),
                    actualDelivery: status !== 'SHIPPED' ? new Date() : null,
                },
            });
        }
        orders.push(order);
    }
    console.log(`  ✅ ${orders.length} orders created`);
    // ============================================================
    // QUALITY CHECKS
    // ============================================================
    console.log('\n🔬 Creating quality checks...');
    const allProduceQC = await prisma.produce.findMany({ take: 8, include: { farmer: true } });
    for (let i = 0; i < allProduceQC.length; i++) {
        const p = allProduceQC[i];
        const score = 72 + Math.floor(Math.random() * 28);
        await prisma.qualityCheck.create({
            data: {
                produceId: p.id,
                farmerId: p.farmer.userId,
                imageUrl: `https://images.unsplash.com/photo-${i % 2 === 0 ? '1592924357228-91a4daadcfea' : '1618512495732-799b6856dc97'}?auto=format&fit=crop&w=400&q=80`,
                qualityScore: score,
                grade: score >= 90 ? 'A+' : score >= 80 ? 'A' : score >= 70 ? 'B+' : 'B',
                color: score >= 85 ? 'Excellent' : 'Good',
                size: score >= 80 ? 'Uniform' : 'Acceptable',
                damage: `${Math.floor(Math.random() * 5)}%`,
                defects: score < 80 ? 'Minor discoloration observed' : null,
                freshness: score >= 85 ? 'Very Fresh' : 'Fresh',
                confidence: 0.85 + Math.random() * 0.14,
                modelVersion: 'v2.1.0',
                status: 'COMPLETED',
                completedAt: new Date(),
            },
        });
    }
    console.log(`  ✅ ${allProduceQC.length} quality checks created`);
    // ============================================================
    // TRACEABILITY BATCHES
    // ============================================================
    console.log('\n🔗 Creating traceability batches...');
    const traceProduce = await prisma.produce.findMany({ take: 4, where: { status: 'ACTIVE' } });
    for (let i = 0; i < traceProduce.length; i++) {
        const p = traceProduce[i];
        const batchCode = `KNX-${p.cropName.toUpperCase().slice(0, 3)}-2026-${String(1000 + i).padStart(5, '0')}`;
        const tb = await prisma.traceabilityBatch.upsert({
            where: { batchCode },
            update: {},
            create: {
                produceId: p.id,
                farmerId: p.farmerId,
                batchCode,
                qrCode: `KNX-QR-${batchCode}`,
                harvestDate: p.harvestDate || new Date(Date.now() - 10 * 86400000),
                origin: p.location,
                destination: 'Mumbai APMC',
                qualityId: `QC-${Date.now()}`,
            },
        });
        // Trace events
        const traceEvents = [
            { eventType: 'FARM_REGISTRATION', location: p.location || '', description: 'Farm registered on KisanNexus platform', actor: 'Farmer' },
            { eventType: 'CULTIVATION', location: p.location || '', description: 'Crop cultivated using modern farming practices', actor: 'Farmer' },
            { eventType: 'HARVESTED', location: p.location || '', description: 'Harvest completed', actor: 'Farmer' },
            { eventType: 'QUALITY_CHECK', location: 'FPO Center', description: `AI quality check completed. Grade: ${p.qualityGrade || 'A'}`, actor: 'AI System' },
            { eventType: 'PACKED', location: 'FPO Packing Unit', description: 'Produce packed in standard packaging', actor: 'FPO Staff' },
            { eventType: 'PICKED_UP', location: 'FPO Hub', description: 'Shipment picked up for transport', actor: 'Logistics Partner' },
            { eventType: 'IN_TRANSIT', location: 'Mumbai Highway', description: 'In transit to destination', actor: 'GPS Tracker' },
            { eventType: 'DELIVERED', location: 'Mumbai APMC', description: 'Delivered to market', actor: 'Delivery Agent' },
        ];
        const numEvents = Math.min(traceEvents.length, 3 + i * 2);
        for (let e = 0; e < numEvents; e++) {
            const ev = traceEvents[e];
            await prisma.traceabilityEvent.create({
                data: {
                    batchId: tb.id,
                    eventType: ev.eventType,
                    location: ev.location,
                    description: ev.description,
                    actor: ev.actor,
                    timestamp: new Date(Date.now() - (traceEvents.length - e) * 86400000),
                },
            });
        }
    }
    console.log(`  ✅ ${traceProduce.length} traceability batches created`);
    // ============================================================
    // DEMAND FORECASTS & PRICE PREDICTIONS
    // ============================================================
    console.log('\n📊 Creating AI insights (demand & price)...');
    for (const f of farmers) {
        for (const cn of ['Tomato', 'Onion', 'Grapes']) {
            const demandChange = -15 + Math.random() * 40;
            await prisma.demandForecast.create({
                data: {
                    farmerId: f.user.id,
                    cropName: cn,
                    region: f.profile.state || 'Maharashtra',
                    currentDemand: Math.floor(50 + Math.random() * 100),
                    predictedDemand: Math.floor(60 + Math.random() * 120),
                    percentageChange: Math.round(demandChange * 10) / 10,
                    forecastPeriod: 'Next 30 days',
                    confidence: 0.72 + Math.random() * 0.2,
                    historyData: { months: ['May', 'Jun', 'Jul'], values: [65, 72, 80] },
                    modelVersion: 'v1.3.0',
                },
            });
            const currentPrice = 1500 + Math.floor(Math.random() * 4000);
            const priceChange = -10 + Math.random() * 25;
            await prisma.pricePrediction.create({
                data: {
                    farmerId: f.user.id,
                    cropName: cn,
                    region: f.profile.state || 'Maharashtra',
                    currentPrice,
                    predictedPrice: Math.round(currentPrice * (1 + priceChange / 100)),
                    minPrice: Math.round(currentPrice * 0.8),
                    maxPrice: Math.round(currentPrice * 1.25),
                    confidence: 0.68 + Math.random() * 0.25,
                    priceTrend: priceChange > 5 ? 'RISING' : priceChange < -5 ? 'FALLING' : 'STABLE',
                    modelVersion: 'v2.0.1',
                },
            });
        }
    }
    console.log(`  ✅ Demand forecasts & price predictions created for ${farmers.length} farmers`);
    // ============================================================
    // GOVERNMENT SCHEMES
    // ============================================================
    console.log('\n🏛️ Creating government schemes...');
    const schemes = [
        { name: 'PM-KISAN', description: 'Direct income support of ₹6,000 per year to farmer families in three equal installments.', eligibility: 'All landholding farmer families with cultivable land.', benefits: '₹6,000 per year in three equal installments of ₹2,000 each', deadline: 'Rolling', requiredDocuments: 'Aadhaar Card, Land Records, Bank Account', officialSource: 'pmkisan.gov.in', targetRole: 'FARMER' },
        { name: 'Agri Infrastructure Fund', description: 'Financing facility for agriculture infrastructure including cold storage, pack houses, warehouses, and silos.', eligibility: 'FPOs, cooperatives, agri-entrepreneurs, private companies', benefits: '3% interest subvention on loans up to ₹2 Crores', deadline: '2027-03-31', requiredDocuments: 'Business registration, Project report, Land documents', officialSource: 'agriinfra.dac.gov.in', targetRole: 'FPO' },
        { name: 'PMFBY Crop Insurance', description: 'Comprehensive crop insurance covering yield losses due to natural calamities, pests, and diseases.', eligibility: 'Farmers growing notified crops in notified areas', benefits: 'Satellite-indexed claims, low premium rates', deadline: 'Sowing window', requiredDocuments: 'Aadhaar, Bank account, Land records, Sowing certificate', officialSource: 'pmfby.gov.in', targetRole: 'CROP' },
        { name: 'Kisan Credit Card', description: 'Credit facility for farmers to meet their cultivation expenses, investment needs, and contingencies.', eligibility: 'All farmers - individual or joint owners of cultivable land', benefits: 'Credit limit up to ₹3 lakhs at 4% effective interest rate', deadline: 'Open', requiredDocuments: 'Aadhaar, Land records, Passport photo', officialSource: 'nabard.org', targetRole: 'FARMER' },
        { name: 'Soil Health Card', description: 'Free soil testing and issuance of Soil Health Card with crop-wise nutrient recommendations.', eligibility: 'All farmers with cultivated land', benefits: 'Crop-wise fertilizer recommendations, micronutrient balance', deadline: 'Rolling', requiredDocuments: 'Land records, Aadhaar', officialSource: 'soilhealth.dac.gov.in', targetRole: 'FARMER' },
        { name: 'FPO Promotion Scheme', description: 'Financial and technical support for formation and promotion of Farmer Producer Organizations.', eligibility: 'Groups of 300+ farmers, registered as FPO', benefits: '₹12.5 lakhs per FPO over 3 years for handholding', deadline: '2027-12-31', requiredDocuments: 'FPO registration, Member list, Business plan', officialSource: 'mfpi.gov.in', targetRole: 'FPO' },
        { name: 'e-NAM Integration', description: 'Electronic trading platform connecting APMC mandis across states for national market access.', eligibility: 'Registered traders and farmers in e-NAM enabled states', benefits: 'National market access, competitive pricing, real-time bidding', deadline: 'Open', requiredDocuments: 'Trader license, e-NAM registration, Bank account', officialSource: 'enam.gov.in', targetRole: 'STATE' },
        { name: 'Solar Pump Subsidy', description: 'Subsidy on solar agricultural pumps for irrigation, reducing dependency on grid electricity.', eligibility: 'Farmers with irrigated land up to 10 acres', benefits: 'Up to 90% subsidy on solar pump installation', deadline: '2026-12-31', requiredDocuments: 'Land ownership proof, Electricity bill, Bank account', officialSource: 'mnre.gov.in', targetRole: 'FARMER' },
        { name: 'Grape Export Promotion', description: 'Financial assistance for quality certification, cold chain, and export documentation for grape growers.', eligibility: 'FPOs and individual farmers in grape-growing regions', benefits: '50% subsidy on export certification and cold storage', deadline: '2026-11-30', requiredDocuments: 'FPO registration, Farm registration, GAP certification', officialSource: 'apeda.gov.in', targetRole: 'FPO' },
        { name: 'National Agriculture Market', description: 'Integration of agricultural produce markets across India into a unified national platform for better price discovery.', eligibility: 'All farmers and traders in e-NAM mandis', benefits: ' pan-India trading, reduced intermediation, transparent pricing', deadline: 'Open', requiredDocuments: 'Aadhaar, Bank account, e-NAM registration', officialSource: 'enam.gov.in', targetRole: 'ALL' },
    ];
    for (const s of schemes) {
        await prisma.governmentScheme.upsert({
            where: { id: s.name.toLowerCase().replace(/ /g, '-') },
            update: {},
            create: { ...s, isActive: true },
        });
    }
    console.log(`  ✅ ${schemes.length} government schemes created`);
    // ============================================================
    // MARKET PRICES (for mandi data)
    // ============================================================
    console.log('\n💹 Creating market prices...');
    const mandiRegions = [
        { crop: 'Tomato', mandis: [{ name: 'Nashik APMC', price: 2850 }, { name: 'Mumbai APMC', price: 3200 }, { name: 'Pune APMC', price: 2700 }, { name: 'Surat APMC', price: 2650 }] },
        { crop: 'Onion', mandis: [{ name: 'Lasalgaon', price: 1850 }, { name: 'Nashik APMC', price: 1780 }, { name: 'Ahmedabad', price: 1920 }, { name: 'Indore APMC', price: 1650 }] },
        { crop: 'Grapes', mandis: [{ name: 'Nashik APMC', price: 5200 }, { name: 'Sangli APMC', price: 5800 }, { name: 'Solapur APMC', price: 5500 }, { name: 'Pune APMC', price: 6100 }] },
        { crop: 'Wheat', mandis: [{ name: 'Ludhiana APMC', price: 2650 }, { name: 'Indore APMC', price: 2450 }, { name: 'Jaipur APMC', price: 2550 }, { name: 'Lucknow APMC', price: 2380 }] },
        { crop: 'Rice', mandis: [{ name: 'Kurnool APMC', price: 3100 }, { name: 'Cuttack APMC', price: 3300 }, { name: 'Hyderabad APMC', price: 3450 }, { name: 'Coimbatore APMC', price: 3500 }] },
        { crop: 'Cotton', mandis: [{ name: 'Rajkot APMC', price: 6350 }, { name: 'Nashik APMC', price: 6200 }, { name: 'Guntur APMC', price: 6500 }, { name: 'Baramati APMC', price: 6150 }] },
        { crop: 'Soybean', mandis: [{ name: 'Indore APMC', price: 4500 }, { name: 'Nagpur APMC', price: 4350 }, { name: 'Bhopal APMC', price: 4450 }, { name: 'Akola APMC', price: 4280 }] },
        { crop: 'Potato', mandis: [{ name: 'Ahmedabad APMC', price: 1200 }, { name: 'Kolkata APMC', price: 1050 }, { name: 'Delhi APMC', price: 1350 }, { name: 'Nashik APMC', price: 1150 }] },
    ];
    for (const mr of mandiRegions) {
        const crop = crops[mr.crop];
        if (!crop)
            continue;
        for (const m of mr.mandis) {
            await prisma.marketPrice.create({
                data: {
                    cropId: crop.id,
                    cropName: mr.crop,
                    region: m.name.split(' ')[0],
                    mandi: m.name,
                    price: m.price + Math.floor(Math.random() * 200 - 100),
                    unit: 'QUINTAL',
                    date: new Date(),
                },
            });
        }
    }
    console.log(`  ✅ Market prices created for ${mandiRegions.length} crops`);
    // ============================================================
    // NOTIFICATIONS
    // ============================================================
    console.log('\n🔔 Creating notifications...');
    const notifTemplates = [
        { type: 'NEW_ORDER', title: 'New Order Received!', message: 'You have received a new order for {crop}. Please review and confirm.' },
        { type: 'ORDER_SHIPPED', title: 'Order Shipped', message: 'Your order #{orderId} has been shipped and is on its way.' },
        { type: 'PAYMENT_RECEIVED', title: 'Payment Received', message: 'Payment of ₹{amount} has been credited to your account.' },
        { type: 'QUALITY_CHECK_DONE', title: 'Quality Check Complete', message: 'Your produce has been graded as {grade} with a score of {score}/100.' },
        { type: 'DEMAND_ALERT', title: 'High Demand Alert', message: '{crop} demand is surging in {region}. Consider listing your produce.' },
        { type: 'PRICE_ALERT', title: 'Price Alert', message: '{crop} prices have increased by {change}% this week in {region}.' },
        { type: 'MARKETPLACE_INTEREST', title: 'Marketplace Interest', message: '{buyer} has shown interest in your {crop} listing.' },
        { type: 'SCHEME_DEADLINE', title: 'Scheme Deadline Reminder', message: 'Last date to apply for {scheme} is approaching.' },
    ];
    for (const f of farmers) {
        for (let i = 0; i < 4; i++) {
            const t = notifTemplates[i % notifTemplates.length];
            await prisma.notification.create({
                data: {
                    userId: f.user.id,
                    type: t.type,
                    title: t.title,
                    message: t.message.replace('{crop}', 'Tomato').replace('{region}', 'Mumbai').replace('{change}', '12').replace('{amount}', '12500').replace('{grade}', 'A').replace('{score}', '88').replace('{buyer}', 'FreshRoots').replace('{scheme}', 'PM-KISAN').replace('{orderId}', `ORD-2026-${1000 + i}`),
                    read: i > 2,
                    createdAt: new Date(Date.now() - i * 86400000),
                },
            });
        }
    }
    for (const b of buyers) {
        for (let i = 0; i < 3; i++) {
            const t = notifTemplates[i % notifTemplates.length];
            await prisma.notification.create({
                data: {
                    userId: b.user.id,
                    type: t.type,
                    title: t.title,
                    message: t.message.replace('{crop}', 'Grapes').replace('{region}', 'Nashik').replace('{change}', '8').replace('{amount}', '25000').replace('{grade}', 'A+').replace('{score}', '95').replace('{buyer}', 'FreshRoots').replace('{scheme}', 'Agri Fund').replace('{orderId}', `ORD-2026-${2000 + i}`),
                    read: i > 1,
                    createdAt: new Date(Date.now() - i * 86400000),
                },
            });
        }
    }
    console.log(`  ✅ Notifications created for all users`);
    // ============================================================
    // AI CONVERSATIONS
    // ============================================================
    console.log('\n🤖 Creating AI conversations...');
    const convTemplates = [
        { title: 'Best time to sell tomato?', messages: [{ role: 'USER', content: 'When is the best time to sell tomatoes this season?' }, { role: 'AI', content: 'Based on current market trends and demand forecasts, the best window to sell tomatoes is between October-November when supply is lower and prices typically rise by 15-25%.' }] },
        { title: 'Grape export requirements', messages: [{ role: 'USER', content: 'What certifications do I need for grape export?' }, { role: 'AI', content: 'For grape export, you need: GAP certification, Phytosanitary certificate, FSSAI license, and APEDA registration. I recommend obtaining GLOBALG.AP certification for EU markets.' }] },
        { title: 'Onion storage tips', messages: [{ role: 'USER', content: 'How can I store onions to minimize losses?' }, { role: 'AI', content: 'Store onions in a cool, dry, well-ventilated area. Ideal temperature is 0-4°C with 65-70% humidity. Avoid plastic bags - use mesh bags or crates. Do not wash before storage.' }] },
    ];
    for (const f of farmers.slice(0, 3)) {
        const conv = await prisma.aIConversation.create({
            data: {
                userId: f.user.id,
                role: 'FARMER',
                title: convTemplates[farmers.indexOf(f) % convTemplates.length].title,
                messages: {
                    create: convTemplates[farmers.indexOf(f) % convTemplates.length].messages.map((m, i) => ({
                        ...m,
                        createdAt: new Date(Date.now() - (convTemplates.length - i) * 3600000),
                    })),
                },
            },
        });
    }
    console.log(`  ✅ AI conversations created`);
    // ============================================================
    // REVIEWS
    // ============================================================
    console.log('\n⭐ Creating reviews...');
    const reviewComments = [
        'Excellent quality produce. Will order again.',
        'Good communication and timely delivery.',
        'Slightly below expected grade but overall satisfied.',
        'Very professional handling. Highly recommended.',
        'Fresh produce as described. Fair pricing.',
    ];
    for (let i = 0; i < 8; i++) {
        const order = orders[i % orders.length];
        const buyer = buyers[i % buyers.length].user;
        const seller = farmers[i % farmers.length].user;
        if (order && buyer && seller) {
            await prisma.review.create({
                data: {
                    orderId: order.id,
                    fromUserId: buyer.id,
                    toUserId: seller.id,
                    toRole: 'FARMER',
                    category: 'PRODUCT_QUALITY',
                    rating: 3 + Math.floor(Math.random() * 3),
                    comment: reviewComments[i % reviewComments.length],
                },
            });
        }
    }
    console.log(`  ✅ Reviews created`);
    console.log('\n✅ Seeding complete!\n');
    console.log('📋 Demo Credentials:');
    console.log('   Farmer: farmer@kisannexus.in / farmer123 (Rajesh Kumar)');
    console.log('   Farmer: vikram@kisannexus.in / farmer123 (Vikram Singh)');
    console.log('   FPO:     fpo@sahyadri.coop / fpo123 (Sahyadri Producer Co.)');
    console.log('   Buyer:   buyer@freshroots.com / buyer123 (FreshRoots Pvt Ltd)');
    console.log('   Admin:   admin@kisannexus.in / admin123');
    console.log('\n🌾 Farmers: farmer@kisannexus.in, vikram@kisannexus.in, sunita@kisannexus.in, prakash@kisannexus.in, laxmi@kisannexus.in (all password: farmer123)');
    console.log('🏪 Buyers:  buyer@freshroots.com, organic@basket.com, farmtotable@ftt.in, agrimart@solutions.com, export@greenharvest.com (all password: buyer123)');
}
main()
    .catch((e) => { console.error('❌ Seed error:', e.message); process.exit(1); })
    .finally(() => prisma.$disconnect());
//# sourceMappingURL=seed.js.map