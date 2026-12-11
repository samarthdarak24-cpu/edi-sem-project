import { Router } from 'express';
import crypto from 'crypto';
import { asyncHandler, ok, fail } from '../config/response.js';
import { cropImage } from '../lib/images.js';
import { authenticate } from '../middleware/auth.js';
import type { AuthRequest } from '../middleware/auth.js';
import { prisma, PUBLIC_USER_SELECT } from '../lib/prisma.js';
import { httpFetch } from '../lib/http.js';
import { gradeQualityImage, persistDetections } from '../services/quality-vision.js';
import { fpoScopeIds } from './fpoModule.js';

const router = Router();

const ONION_CLASSES = ['healthy', 'damaged', 'rotten', 'sprouted', 'undersized'];

const QUALITY_WEIGHT = {
  healthy: 1.0,
  undersized: 0.7,
  damaged: 0.6,
  sprouted: 0.3,
  rotten: 0.0,
};

function computeHash(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function generateCertificateId(): string {
  return `CERT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

/**
 * Scan rows can carry multi-megabyte base64 images. Returning those inline in
 * every list response made /api/quality/scans ~3 MB and stalled dashboards that
 * sync quality data on load. Lists now point at a small image route instead;
 * the bytes are streamed only when a detail view actually renders the image.
 */
export function publicScan<T extends { id: string; imageUrl?: string | null; annotatedImage?: string | null }>(scan: T) {
  const imageUrl = typeof scan.imageUrl === 'string' && scan.imageUrl.startsWith('data:')
    ? `/api/quality/scans/${scan.id}/image`
    : scan.imageUrl;
  const annotatedImage = typeof scan.annotatedImage === 'string' && scan.annotatedImage.startsWith('data:')
    ? `/api/quality/scans/${scan.id}/image?variant=annotated`
    : scan.annotatedImage;
  return { ...scan, imageUrl, annotatedImage };
}

async function resolveCropId(cropName: string): Promise<string> {
  const name = cropName.trim();
  const existing = await prisma.crop.findFirst({ where: { name }, select: { id: true } });
  if (existing) return existing.id;
  const created = await prisma.crop.create({
    data: { name, variety: name, category: 'Vegetable', unit: 'qtl' },
    select: { id: true },
  });
  return created.id;
}

function generateMockDetections(score: number) {
  const total = 12 + Math.floor(Math.random() * 8);
  const freshCount = Math.floor(total * (score / 100));
  const minorDamage = Math.floor((total - freshCount) * 0.6);
  const spoiled = total - freshCount - minorDamage;
  return [
    ...Array.from({ length: freshCount }, (_, i) => ({
      x: 10 + (i % 4) * 22,
      y: 15 + Math.floor(i / 4) * 25,
      w: 18 + Math.floor(Math.random() * 6),
      h: 16 + Math.floor(Math.random() * 6),
      label: 'Fresh',
      confidence: 0.88 + Math.random() * 0.1,
      color: '#22c55e',
    })),
    ...Array.from({ length: minorDamage }, (_, i) => ({
      x: 15 + (i % 3) * 26,
      y: 20 + Math.floor(i / 3) * 28,
      w: 16 + Math.floor(Math.random() * 5),
      h: 15 + Math.floor(Math.random() * 5),
      label: 'Minor Damage',
      confidence: 0.72 + Math.random() * 0.12,
      color: '#f97316',
    })),
    ...Array.from({ length: spoiled }, () => ({
      x: 20 + Math.random() * 55,
      y: 20 + Math.random() * 50,
      w: 14 + Math.random() * 6,
      h: 13 + Math.random() * 5,
      label: 'Spoiled',
      confidence: 0.65 + Math.random() * 0.2,
      color: '#ef4444',
    })),
  ];
}

/**
 * POST /quality/onion/scan and POST /quality/scan
 * Run produce quality verification using Roboflow inference + OpenCV grading.
 * Body: { crop, variety, imageUrl, imageBase64, modelId?, confidence?, batch? }
 */
const handleQualityScan = asyncHandler(async (req: AuthRequest, res) => {
    const { crop, variety, imageUrl, imageBase64, modelId, confidence } = req.body;

    if (!crop) return res.status(400).json(fail('Crop name is required', 'VALIDATION'));
    if (!imageUrl && !imageBase64) {
      return res.status(400).json(fail('imageUrl or imageBase64 is required', 'VALIDATION'));
    }

    const started = Date.now();
    const { batch } = req.body || {};
    let vision: any;
    try {
      // Real pipeline: Roboflow YOLO detector + condition model + OpenCV
      // feature analysis ported from the onion-spoilage codebase. No mock
      // detections and no random scores — a failed provider is an error.
      vision = await gradeQualityImage({
        imageBase64,
        imageUrl,
        crop: String(crop),
        confidence: confidence !== undefined ? Number(confidence) : 0.15,
        detectorModel: modelId,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[quality/scan] quality engine failed:', message);
      return res.status(502).json(fail(`Quality verification failed: ${message}`, 'INFERENCE_FAILED'));
    }

    const counts: Record<string, number> = vision.counts || {};
    const percentages: Record<string, number> = vision.percentages || {};
    const visionScore = Math.round(Number(vision.visionScore || 0));
    const total = Number(vision.total || 0);
    const detections = Array.isArray(vision.detections) ? vision.detections : [];
    const grade = String(vision.grade || 'REJECTED');
    const defectPct = Math.round(Number(vision.defectRate || 0));
    const colorQuality = Math.round(Number(vision.color ?? visionScore));
    const sizeUniformity = Math.round(Number(vision.size || 0));
    const freshnessScore = Math.round(Number(vision.freshness || 0));
    const avgScore = Math.round((colorQuality + sizeUniformity + freshnessScore) / 3);
    const damagePercent = Math.round(Number(vision.damage ?? defectPct));
    const defects = (Array.isArray(vision.issues) ? vision.issues : []).map((type: string) => ({
      type,
      severity: type.includes('Rot') ? 'High' as const : 'Medium' as const,
      count: Math.max(1, Math.round((Number(percentages[String(type).toLowerCase()]) || 0) / 100 * total)),
    }));
    const recommendations = Array.isArray(vision.recommendations)
      ? vision.recommendations.map(String)
      : ['Re-grade after sorting'];

    let farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.user!.id } });
    if (!farmer && req.user!.role === 'FPO') {
      // FPOs scan member produce: attribute the scan to the first member
      // farmer in scope (same convention as FPO listing creation).
      const scopeIds = await fpoScopeIds(req.user!.id);
      const member = await prisma.produceListing.findFirst({
        where: { fpoId: { in: scopeIds } },
        select: { farmerId: true },
      });
      if (member) farmer = await prisma.farmerProfile.findUnique({ where: { id: member.farmerId } });
    }
    if (!farmer) return res.status(403).json(fail('Farmer profile not found', 'FORBIDDEN'));

    const scan = await prisma.qualityScan.create({
      data: {
        farmerId: farmer.id,
        cropId: await resolveCropId(crop),
        imageUrl: imageUrl || (imageBase64 ? 'data:image/jpeg;base64,' + String(imageBase64).replace(/^data:[^,]+,/, '') : cropImage(crop)),
        status: 'COMPLETED',
        overallScore: avgScore,
        grade,
        confidence: Number(vision.confidence || 0.95),
        variety: variety ? String(variety) : null,
        batchId: batch ? String(batch) : null,
        detectionMode: String(vision.mode || 'UNKNOWN'),
        modelVersion: vision.modelVersion ? String(vision.modelVersion) : null,
        processingMs: Math.max(0, Date.now() - started),
        annotatedImage: vision.annotatedImage ? String(vision.annotatedImage) : null,
        visionScore,
        gradeAPercentage: Number(percentages.healthy || 0),
        ursPercentage: Number(vision.ursPercentage || 0),
        rejectedPercentage: Number(vision.rejectedPercentage || 0),
      },
    });

    await prisma.qualityResult.create({
      data: {
        scanId: scan.id,
        appearance: avgScore,
        color: colorQuality,
        size: sizeUniformity,
        damage: damagePercent,
        freshness: freshnessScore,
        issues: JSON.stringify(defects.map((d: any) => d.type)),
        recommendation: recommendations[0] || 'No specific recommendation',
      },
    });
    await persistDetections(scan.id, detections);

    const averageConfidence = detections.length
      ? Math.round((detections.reduce((sum: number, d: any) => sum + Number(d.confidence || 0), 0) / detections.length) * 100) / 100
      : 0;

    const response: any = {
      ...scan,
      crop,
      cropName: crop,
      variety: variety || null,
      batch: batch || null,
      score: avgScore,
      colorQuality,
      colorTexture: colorQuality,
      sizeUniformity,
      freshness: freshnessScore,
      freshnessScore,
      spoilage: damagePercent,
      defects,
      issues: defects.map((d: any) => d.type),
      damagePercent,
      recommendations,
      producedAt: scan.createdAt.toISOString(),
      detectionMethod: String(vision.mode || 'UNKNOWN'),
      modelVersion: vision.modelVersion || 'unknown',
      detectionConfidence: averageConfidence,
      processingTime: Number(vision.processingTime || 0).toFixed(2),
      // No sensor is connected in this deployment — never invent IoT numbers.
      iotQualityScore: null,
      iotVerified: false,
      imageQualityScore: visionScore,
      finalScore: avgScore,
      detections,
      annotatedImage: vision.annotatedImage || null,
      provider: vision.provider || 'unknown',
      ...(vision.providerError ? { providerError: String(vision.providerError) } : {}),
      onionAnalysis: {
        mode: String(vision.mode || 'UNKNOWN'),
        total,
        counts,
        percentages,
        visionScore,
        defectRate: defectPct,
        grade,
        gradeAPercentage: Number(percentages.healthy || 0),
        ursPercentage: Number(vision.ursPercentage || 0),
        rejectedPercentage: Number(vision.rejectedPercentage || 0),
        totalDefectsPercentage: defectPct,
      },
    };

    res.json(ok(response, 'Quality scan completed'));
});

router.post('/onion/scan', authenticate, handleQualityScan);
router.post('/scan', authenticate, handleQualityScan);

router.post(
  '/:scanId/certificate',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    const { scanId } = req.params;
    const scan = await prisma.qualityScan.findUnique({ where: { id: scanId } });
    if (!scan) return res.status(404).json(fail('Scan not found', 'NOT_FOUND'));

    const existingCert = await prisma.qualityCertificate.findUnique({ where: { scanId } });
    if (existingCert) return res.status(409).json(fail('Certificate already generated', 'ALREADY_EXISTS'));

    const certData = JSON.stringify({
      id: scan.id,
      cropId: scan.cropId,
      grade: scan.grade,
      score: scan.overallScore,
      producedAt: scan.createdAt,
      farmerId: scan.farmerId,
    });
    const hash = computeHash(certData + Date.now());
    const certificateId = generateCertificateId();

    const cert = await prisma.qualityCertificate.create({
      data: {
        scanId: scan.id,
        certificateNumber: certificateId,
        verificationHash: hash,
        status: 'VALID',
      },
    });

    res.json(ok({
      certificateId: cert.certificateNumber,
      blockchainHash: cert.verificationHash,
      qrCode: `KNXCERT-${certificateId}`,
      scan: { ...scan, certificateId: cert.certificateNumber, blockchainHash: cert.verificationHash },
    }, 'Blockchain certificate generated'));
  })
);

router.get(
  '/scans',
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    const farmer = await prisma.farmerProfile.findUnique({ where: { userId: req.user!.id } });
    let scanWhere: any;
    if (farmer) {
      scanWhere = { farmerId: farmer.id };
    } else if (req.user!.role === 'FPO') {
      // FPOs have no FarmerProfile: their feed is member farmers' scans
      // (previously this returned [] and the FPO quality page only ever
      // showed pre-seeded fixture rows).
      const scopeIds = await fpoScopeIds(req.user!.id);
      const members = await prisma.produceListing.findMany({
        where: { fpoId: { in: scopeIds } },
        select: { farmerId: true },
        distinct: ['farmerId'],
      });
      const memberIds = members.map((m) => m.farmerId).filter(Boolean);
      scanWhere = { farmerId: memberIds.length ? { in: memberIds } : '__no_members__' };
    } else {
      return res.json(ok([]));
    }
    const scans = await prisma.qualityScan.findMany({
      where: scanWhere,
      orderBy: { createdAt: 'desc' },
      include: { result: true, certificate: true },
    });
    // QualityScan stores cropId without a Prisma relation, so resolve display
    // names here. Legacy rows may point at old ids (`crop-tomato`) that no
    // longer exist; present those as "Tomato" instead of a raw cuid.
    const cropIds = [...new Set(scans.map((s) => s.cropId).filter(Boolean))];
    const crops = await prisma.crop.findMany({
      where: { id: { in: cropIds } },
      select: { id: true, name: true },
    });
    const cropName = new Map(crops.map((c) => [c.id, c.name]));
    const labeled = scans.map((s) => {
      const known = cropName.get(s.cropId);
      const legacy = s.cropId?.startsWith('crop-')
        ? s.cropId.slice(5).replace(/^./, (c) => c.toUpperCase())
        : null;
      return { ...publicScan(s), cropName: known ?? legacy ?? 'Unknown crop' };
    });
    res.json(ok(labeled));
  })
);

router.get(
  '/scans/:scanId/image',
  asyncHandler(async (req, res) => {
    const scan = await prisma.qualityScan.findUnique({
      where: { id: req.params.scanId },
      select: { imageUrl: true, annotatedImage: true },
    });
    if (!scan) return res.status(404).json(fail('Scan not found', 'NOT_FOUND'));

    const raw = req.query.variant === 'annotated'
      ? (scan.annotatedImage || scan.imageUrl)
      : scan.imageUrl;
    if (!raw) return res.status(404).json(fail('Scan has no image', 'NOT_FOUND'));

    if (raw.startsWith('data:')) {
      const match = raw.match(/^data:([^;,]+);base64,(.*)$/s);
      if (!match) return res.status(415).json(fail('Unsupported image encoding', 'UNSUPPORTED'));
      const bytes = Buffer.from(match[2], 'base64');
      // The stored data URL is sometimes mislabelled (WebP bytes tagged
      // image/jpeg). Sniff the magic number so browsers decode reliably.
      const magic = bytes.subarray(0, 12).toString('hex');
      const type = magic.startsWith('89504e47')
        ? 'image/png'
        : magic.startsWith('ffd8ff')
          ? 'image/jpeg'
          : magic.startsWith('52494646') && magic.slice(16, 24) === '57454250'
            ? 'image/webp'
            : match[1];
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(bytes);
    }

    // Remote seed images (Unsplash, etc.) are already browser-fetchable.
    return res.redirect(raw);
  })
);

router.get(
  '/scans/:scanId',
  asyncHandler(async (req, res) => {
    const scan = await prisma.qualityScan.findUnique({
      where: { id: req.params.scanId },
      include: { result: true, certificate: true, farmer: { include: { user: { select: PUBLIC_USER_SELECT } } } },
    });
    if (!scan) return res.status(404).json(fail('Scan not found', 'NOT_FOUND'));
    res.json(ok(scan));
  })
);

export default router;
