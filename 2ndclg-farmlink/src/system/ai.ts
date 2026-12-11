import type { DemandForecast, PricePrediction, QualityAssessment, MatchResult } from './types';

// ============================================================================
// REAL AI services backed by Express backend /api/ai/* endpoints.
// These replace the previous deterministic mocks.
// ============================================================================

const API_BASE = '/api';

async function request(path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`AI API ${res.status}: ${text}`);
  }
  return res.json();
}

export async function predictDemand(cropName: string, region?: string): Promise<DemandForecast> {
  const data = await request('/ai/demand', { cropName, region: region ?? undefined });
  const d = data.data ?? data;
  return {
    crop: cropName,
    region: region ?? d.region ?? 'all',
    currentDemand: d.currentDemand ?? 0,
    predictedDemand: d.predictedDemand ?? 0,
    percentageChange: d.percentageChange ?? 0,
    forecastPeriod: d.horizonDays ? `Next ${d.horizonDays} Days` : 'Next 30 Days',
    confidence: d.confidence ?? 0.5,
    history: (d.history ?? []).map((h: any) => ({
      day: h.day,
      predicted: h.predicted,
    })),
  };
}

export async function predictPrice(cropName: string, region?: string): Promise<PricePrediction> {
  const data = await request('/ai/price', { cropName, market: region });
  const d = data.data ?? data;
  return {
    crop: d.crop ?? cropName,
    region: region ?? d.market ?? 'all',
    currentPrice: d.currentPrice ?? 0,
    predictedFairPrice: d.predictedFairPrice ?? d.predictedPrice ?? 0,
    minPrice: d.minPrice ?? 0,
    maxPrice: d.maxPrice ?? 0,
    confidence: d.confidence ?? 0.5,
  };
}

export async function assessQuality(imageUrl: string): Promise<QualityAssessment> {
  const data = await request('/ai/quality', { imageUrl });
  const d = data.data ?? data;
  return {
    id: `QA-${Date.now()}`,
    produceId: '',
    imageUrl,
    qualityScore: d.score ?? 0,
    grade: d.grade ?? 'D',
    color: d.grade === 'A' || d.grade === 'A+' ? 'Excellent' : 'Good',
    size: 'Good',
    damage: d.score ?? 0 >= 80 ? 'Low' : 'Moderate',
    confidence: d.confidence ?? 0.5,
    modelVersion: d.modelVersion ?? 'ai-quality-v1',
  };
}

export async function matchSuppliers(
  crop: string,
  requiredQuantity: number,
  requiredQuality: string,
  location: string,
  budget: [number, number]
): Promise<MatchResult[]> {
  const data = await request('/matching/preview', {
    cropName: crop,
    quantity: requiredQuantity,
    qualityRequired: requiredQuality,
    deliveryLocation: location,
    minPrice: budget[0],
    maxPrice: budget[1],
  });
  const d = data.data ?? data;
  return (d.matches ?? []).map((m: any) => ({
    supplierName: m.supplierName,
    supplierType: m.supplierType,
    score: m.matchScore ?? 0,
    distanceKm: m.distanceKm ?? 0,
    available: m.availableQuantity ?? 0,
    price: m.pricePerUnit ?? 0,
  }));
}
