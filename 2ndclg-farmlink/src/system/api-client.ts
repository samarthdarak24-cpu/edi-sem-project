// Frontend API Service Layer
// Connects to KisanNexus backend API

import { clearSession, handleUnauthorized, isEphemeralSessionExpired } from './session-expiry';

// Configurable via VITE_API_BASE for deployments where the API lives on another
// origin. Defaults to the relative '/api', which the Vite dev server proxies to
// the Express API (see vite.config.ts / API_PROXY_TARGET).
//
// This used to default to the absolute 'http://localhost:3001/api', which
// bypassed the proxy entirely — so login hit whatever else owned port 3001
// while the rest of the app went through the proxy, and the two disagreed.
const API_BASE = import.meta.env.VITE_API_BASE || '/api';

// Get auth token from localStorage. A previous version stored the literal
// string "undefined" when the backend used a different token key; ignore it so
// a stale value never turns into `Authorization: Bearer undefined`.
function getToken(): string | null {
  if (isEphemeralSessionExpired()) return null;
  const raw = localStorage.getItem('kisanexus_token');
  return raw && raw !== 'undefined' ? raw : null;
}

// Set auth token
function setToken(token: string) {
  if (!token || token === 'undefined') {
    throw new Error('Login response did not include a usable token');
  }
  localStorage.setItem('kisanexus_token', token);
}

/**
 * Record the "Remember me" choice. When unchecked, a marker is written to
 * localStorage and sessionStorage; the missing sessionStorage copy after a
 * browser restart is what expires the session (see session-expiry.ts).
 */
function applyRememberMe(remember: boolean) {
  try {
    if (remember) {
      localStorage.removeItem('kn_ephemeral');
      sessionStorage.removeItem('kn_ephemeral');
    } else {
      localStorage.setItem('kn_ephemeral', '1');
      sessionStorage.setItem('kn_ephemeral', '1');
    }
  } catch {
    /* storage disabled — the session simply behaves as remembered */
  }
}

// Clear auth token
function clearToken() {
  // Delegated so this and http.ts can never disagree about which keys exist.
  clearSession();
}

// Generic fetch wrapper
async function apiFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });

    if (res.status === 401) {
      // A 401 from a sign-in attempt means bad credentials, not an expired
      // session. Surface the server's message instead of clearing/redirecting.
      if (/^\/auth\/(login|register|forgot-password|reset-password|otp\/)/.test(endpoint)) {
        const data = await res.json().catch(() => ({} as any));
        throw new Error(data.error || data.message || 'Invalid email or password');
      }
      // Drop the dead session and, if the user is on a page that needs one,
      // send them to sign in. Public pages are left alone (see session-expiry).
      handleUnauthorized();
      throw new Error('Session expired');
    }

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data as T;
  } catch (err: any) {
    // Auth attempts must never fall back to invented credentials. A 401 or a
    // network failure has to reach the login form as an error.
    if (/^\/auth\/(login|register|forgot-password|reset-password|otp\/)/.test(endpoint)) throw err;
    if (err.message === 'Session expired') throw err;
    try {
      const { fallbackDispatcher } = await import('./fallbackDispatcher');
      const method = options.method || 'GET';
      const body = options.body ? JSON.parse(options.body as string) : undefined;
      const result = await fallbackDispatcher(method, endpoint, body);
      if (result.success) return result as T;
      throw new Error(result.message || 'Request failed');
    } catch {
      throw err;
    }
  }
}

/**
 * Strict fetch for endpoints that must never silently downgrade to mock data.
 * Quality verification is a certification feature: a failed YOLO/OpenCV run
 * must show an error, never a fabricated scan.
 */
export async function apiFetchLive<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('kisanexus_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token && token !== 'undefined') headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || data?.error || `Request failed (HTTP ${res.status})`);
  }
  return data as T;
}

// ============ AUTH ============

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar?: string;
  shgMember?: boolean;
}

export async function login(
  email: string,
  password: string,
  role?: string,
  remember = true,
): Promise<{ token: string; user: AuthUser }> {
  // FastAPI returns `access_token`; the older Express-shaped envelope used
  // `token`. Accept both so the session is never stored as "undefined".
  const data = await apiFetch<{ token?: string; access_token?: string; user: AuthUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, role }),
  });
  const token = data.token || data.access_token || '';
  setToken(token);
  localStorage.setItem('kisanexus_user', JSON.stringify(data.user));
  applyRememberMe(remember);
  return { token, user: data.user };
}

export interface OtpRequestResult {
  sent: boolean;
  delivery: 'inline';
  expiresInSeconds: number;
  resendAfterSeconds: number;
  devCode: string;
  devNotice: string;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

/**
 * Ask the server for a one-time code for a registered mobile number.
 *
 * The API stores only a hash of the code and enforces TTL, cooldown and
 * attempt limits. This deployment has no SMS gateway, so the server returns
 * the code inline (`devCode`) and the login screen discloses that. No code is
 * ever invented on the client.
 */
export async function requestOtp(phone: string): Promise<OtpRequestResult> {
  const res = await apiFetchLive<ApiEnvelope<OtpRequestResult>>('/auth/otp/request', {
    method: 'POST',
    body: JSON.stringify({ phone }),
  });
  if (!res?.data) throw new Error('The server did not return an OTP');
  return res.data;
}

/** Verify a server-issued OTP and store the resulting session. */
export async function verifyOtp(
  phone: string,
  code: string,
  remember = true,
): Promise<{ token: string; user: AuthUser }> {
  const res = await apiFetchLive<ApiEnvelope<{ token: string; user: AuthUser }>>(
    '/auth/otp/verify',
    {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    },
  );
  const data = res?.data;
  if (!data?.token || !data?.user) {
    throw new Error('OTP verification did not return a session');
  }
  setToken(data.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(data.user));
  applyRememberMe(remember);
  return { token: data.token, user: data.user };
}

export interface RegisterProfile {
  language?: string;
  state?: string;
  district?: string;
  gender?: string;
  shg_member?: boolean;
  land_hectares?: number;
  consents?: { purpose: string; granted: boolean; language: string }[];
}

export async function register(
  name: string,
  email: string,
  password: string,
  role: string,
  phone?: string,
  profile: RegisterProfile = {},
): Promise<{ token: string; user: AuthUser }> {
  // FastAPI returns `access_token` plus a `user` object; the legacy Express
  // route returned `token`. Accept both so registration never stores
  // "undefined" as the session token or user.
  const data = await apiFetch<{
    token?: string;
    access_token?: string;
    user?: AuthUser;
    id?: string;
    role?: string;
  }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password, role, phone, ...profile }),
  });
  const token = data.token || data.access_token || '';
  const user: AuthUser = data.user || ({ id: data.id || '', name, role: data.role || role } as AuthUser);
  setToken(token);
  localStorage.setItem('kisanexus_user', JSON.stringify(user));
  return { token, user };
}

export function logout() {
  clearToken();
}

export function getCurrentUser(): AuthUser | null {
  if (isEphemeralSessionExpired()) return null;
  const stored = localStorage.getItem('kisanexus_user');
  return stored ? JSON.parse(stored) : null;
}

export function isAuthenticated(): boolean {
  return !!getToken();
}

// ============ DASHBOARD ============

export async function getDashboardStats() {
  return apiFetch<any>('/dashboard');
}

// ============ MARKETPLACE ============

export async function getListings(params?: { crop?: string; location?: string; page?: number; limit?: number }) {
  const qs = new URLSearchParams();
  if (params?.crop) qs.set('crop', params.crop);
  if (params?.location) qs.set('location', params.location);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  return apiFetch<any>(`/marketplace/listings?${qs}`);
}

export async function getListing(id: string) {
  return apiFetch<any>(`/marketplace/listings/${id}`);
}

export async function createListing(data: any) {
  return apiFetch<any>('/marketplace/listings', { method: 'POST', body: JSON.stringify(data) });
}

export async function updateListing(id: string, data: any) {
  return apiFetch<any>(`/marketplace/listings/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
}

export async function deleteListing(id: string) {
  return apiFetch<any>(`/marketplace/listings/${id}`, { method: 'DELETE' });
}

// ============ FARMER PROFILE ============

export interface FarmerProfile {
  id: string;
  userId: string;
  village: string;
  district: string;
  state: string;
  pincode: string;
  preferredLanguage: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankName?: string;
  user: {
    id: string;
    name: string;
    email: string;
    phone: string;
    status: string;
    createdAt: string;
    avatar?: string | null;
  };
}

export async function getFarmerProfile() {
  return apiFetch<any>('/farmer/profile');
}

export async function updateFarmerProfile(data: Partial<FarmerProfile>) {
  return apiFetch<any>('/farmer/profile', { method: 'PUT', body: JSON.stringify(data) });
}

// ============ ORDERS ============

export async function getOrders(params?: { status?: string; page?: number }) {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.page) qs.set('page', String(params.page));
  return apiFetch<any>(`/orders?${qs}`);
}

export async function getOrder(id: string) {
  return apiFetch<any>(`/orders/${id}`);
}

export async function createOrder(data: any) {
  return apiFetch<any>('/orders', { method: 'POST', body: JSON.stringify(data) });
}

export async function updateOrderStatus(id: string, status: string) {
  return apiFetch<any>(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}

// ============ PAYMENTS ============

export async function getPayments() {
  return apiFetch<any>('/payments');
}

export async function updatePaymentStatus(id: string, status: string) {
  return apiFetch<any>(`/payments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}

// ============ QUALITY ============

export async function analyzeQuality(data: {
  imageUrl?: string;
  imageBase64?: string;
  cropId?: string;
  cropName: string;
  listingId?: string;
  variety?: string;
  batch?: string;
}) {
  return apiFetchLive<any>('/quality/analyze', { method: 'POST', body: JSON.stringify(data) });
}

export async function getQualityScans() {
  return apiFetch<any>('/quality/scans');
}

export async function getCertificate(certNumber: string) {
  return apiFetch<any>(`/quality/certificates/${certNumber}`);
}

// ============ ONION QUALITY VERIFICATION ============

export async function onionScan(data: {
  crop: string;
  variety?: string;
  batch?: string;
  imageUrl?: string;
  imageBase64?: string;
  modelId?: string;
  confidence?: number;
}) {
  return apiFetchLive<any>('/quality/onion/scan', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ============ ROBOFLOW FUSION ============

export async function roboflowFuse(data: { vision: any; gas: any; environment: any }) {
  return apiFetch<any>('/roboflow/fuse', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ============ ROBOFLOW (onion detection) ============

export async function roboflowInfer(
  imageUrl?: string,
  imageBase64?: string,
  confidence?: number,
) {
  return apiFetch<any>('/roboflow/infer', {
    method: 'POST',
    body: JSON.stringify({ imageUrl, imageBase64, confidence }),
  });
}

// ============ MARKET / MANDI ============

export async function getMarkets() {
  return apiFetch<any>('/mandi/markets');
}

export async function getMarketPrices(params?: { crop?: string; market?: string }) {
  const qs = new URLSearchParams();
  if (params?.crop) qs.set('crop', params.crop);
  if (params?.market) qs.set('market', params.market);
  return apiFetch<any>(`/mandi/prices?${qs}`);
}

export async function getPriceHistory(cropId: string, marketId: string, days?: number) {
  return apiFetch<any>(`/mandi/prices/history?cropId=${cropId}&marketId=${marketId}&days=${days || 30}`);
}

// ============ AI ============

export async function getDemandForecast(crop: string) {
  return apiFetch<any>(`/ai/demand-forecast?crop=${encodeURIComponent(crop)}`);
}

export async function getPricePrediction(crop: string, currentPrice: number) {
  return apiFetch<any>(`/ai/price-prediction?crop=${encodeURIComponent(crop)}&currentPrice=${currentPrice}`);
}

export async function getAIInsights() {
  return apiFetch<any>('/ai/insights');
}

// ============ NOTIFICATIONS ============

export async function getNotifications() {
  return apiFetch<any>('/notifications');
}

export async function markNotificationRead(id: string) {
  return apiFetch<any>(`/notifications/${id}/read`, { method: 'PATCH' });
}

export async function markAllNotificationsRead() {
  return apiFetch<any>('/notifications/read-all', { method: 'PATCH' });
}

// ============ CROPS & PRODUCE ============

export async function getCrops() {
  return apiFetch<any>('/crops');
}

export async function getProduce() {
  return apiFetch<any>('/produce');
}

export async function addProduce(data: any) {
  return apiFetch<any>('/produce', { method: 'POST', body: JSON.stringify(data) });
}

// ============ FPO PROFILE ============

export interface FpoProfile {
  id: string;
  userId: string;
  name: string;
  contactPerson: string;
  address: string;
  district: string;
  state: string;
  pincode: string;
  user: {
    id: string;
    name: string;
    email: string;
    phone: string;
    status: string;
  };
}

export async function getFpoProfile() {
  return apiFetch<any>('/fpo/profile');
}

export async function updateFpoProfile(data: Partial<FpoProfile>) {
  return apiFetch<any>('/fpo/profile', { method: 'PUT', body: JSON.stringify(data) });
}

// ============ BUYER PROFILE ============

export interface BuyerProfile {
  id: string;
  userId: string;
  businessName: string;
  businessType: string;
  gstin: string;
  address: string;
  district: string;
  state: string;
  pincode: string;
  user: {
    id: string;
    name: string;
    email: string;
    phone: string;
    status: string;
  };
}

export async function getBuyerProfile() {
  return apiFetch<any>('/buyer/profile');
}

export async function updateBuyerProfile(data: Partial<BuyerProfile>) {
  return apiFetch<any>('/buyer/profile', { method: 'PUT', body: JSON.stringify(data) });
}

// ============ VOICE (N-09 flag-gated server provider) ============
// These calls intentionally bypass fallbackDispatcher: a missing provider key
// must surface as an explicit error, never as a fabricated transcript.

export async function voiceTranscribe(
  audioBase64: string,
  language: string,
): Promise<{ transcript: string }> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/voice/stt`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ audio_base64: audioBase64, language }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || data.error || `Voice transcription failed (${res.status})`);
  return data as { transcript: string };
}

export async function voiceSynthesize(
  text: string,
  language: string,
): Promise<{ audio_base64: string; mime_type: string }> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/voice/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ text, language }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || data.error || `Voice synthesis failed (${res.status})`);
  return data as { audio_base64: string; mime_type: string };
}

/**
 * Download a server-rendered document (invoice / certificate) as a real file.
 *
 * The download buttons used to only raise a toast, so nothing was ever saved.
 * This fetches the bytes with the auth header (a plain <a href> would arrive
 * without a token and 401), then hands them to the browser as a blob.
 */
export async function downloadDocument(path: string, fallbackName: string): Promise<string> {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401) {
    handleUnauthorized();
    throw new Error('Session expired');
  }
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }

  // Prefer the filename the server chose; fall back to the caller's.
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] || fallbackName;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking immediately can cancel the save in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return filename;
}

export { apiFetch };
