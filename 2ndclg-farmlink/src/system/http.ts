// ============================================================================
// HTTP API Client for KisanNexus Backend
// Replaces the mock IndexedDB layer with real REST API calls.
// When the backend is unavailable, operations gracefully fall back.
// ============================================================================

import { handleUnauthorized, isEphemeralSessionExpired } from './session-expiry';

const API_BASE = '/api';

interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  errorCode?: string;
  timestamp: string;
}

interface PaginatedResponse<T> {
  success: boolean;
  data: { produce: T[]; total: number; page: number; limit: number };
}

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
  if (token) {
    localStorage.setItem('kn_token', token);
    // Keep legacy key in sync (used by api-client login)
    localStorage.setItem('kisanexus_token', token);
  } else {
    localStorage.removeItem('kn_token');
    localStorage.removeItem('kisanexus_token');
  }
}

export function getAuthToken(): string | null {
  // Read localStorage on EVERY call — deliberately not memoised.
  //
  // This used to cache the value in a module variable and only re-read it when
  // the cache was empty. So once a token was loaded, clearing the session
  // (logout, or a 401 handled elsewhere) left this still returning the dead
  // token, and every later request went out with it and 401'd again. That is
  // what made a single page view fire /api/logistics/shipments over and over.
  if (isEphemeralSessionExpired()) return null;
  try {
    authToken = localStorage.getItem('kn_token') || localStorage.getItem('kisanexus_token');
  } catch {
    authToken = null;
  }
  return authToken;
}

/**
 * The backend's Saathi assistant resolves the caller by user *id* (not by JWT),
 * so the widget has to send the persisted user id along with the message.
 */
export function getCurrentUserId(): string | null {
  try {
    const raw = localStorage.getItem('kisanexus_user') || localStorage.getItem('kn_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.id ?? parsed?.user?.id ?? null;
  } catch {
    return null;
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  const token = getAuthToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

      try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'include',
      ...options,
    });

    const data = await res.json() as ApiResponse<T>;

    if (!res.ok) {
      // A 401 is not "backend unavailable" — it means the stored token was
      // refused. Clear the session so the UI stops re-requesting forever.
      // Sign-in attempts are the exception: their 401 means bad credentials,
      // and clearing an unrelated stored session would hide that message.
      if (res.status === 401 && !/^\/auth\/(login|register|forgot-password|reset-password|otp\/)/.test(path)) {
        handleUnauthorized();
      }

      // NEVER substitute mock data for a real HTTP response. A 409 on
      // "generate certificate", a 400 on validation, or a 404 on a missing
      // batch are meaningful answers from the backend: swallowing them made
      // every write look successful on screen while nothing was persisted.
      // Return the server's message verbatim so the caller can act on it.
      return {
        success: false,
        message: data.message || (data as any).error || `HTTP ${res.status}`,
        errorCode: data.errorCode || (data as any).code || `HTTP_${res.status}`,
        timestamp: new Date().toISOString(),
      };
    }

    // Normalise the success shape. Most handlers answer with the documented
    // `{ success, data }` envelope, but a number of older ones return the bare
    // payload — an array of batches, a single order, a `{ listings, total }`
    // page. Those used to render as *empty* rather than broken: the caller's
    // `if (!resp.success)` guard saw `undefined`, took the failure branch, and
    // then rendered nothing because `message` was undefined too. Wrapping the
    // bare payload in the envelope here makes every endpoint usable whichever
    // shape it happens to return. Mirrors `unwrap()` on the strict path.
    if (data && typeof data === 'object' && typeof (data as ApiResponse<T>).success === 'boolean') {
      return data;
    }
    return { success: true, data: data as unknown as T, timestamp: new Date().toISOString() };
  } catch (err) {
    // A network failure is different from a backend answer. The explicit
    // demo sandbox may use local fixtures for READS only; live mode and all
    // mutations must fail loudly rather than pretend a write succeeded.
    const demo = (() => { try { return localStorage.getItem('kisanexus_mode') === 'demo'; } catch { return false; } })();
    if (demo && method === 'GET') {
      try {
        const { fallbackDispatcher } = await import('./fallbackDispatcher');
        const fb = await fallbackDispatcher<T>(method, path, body);
        if (fb?.success) return fb;
      } catch { /* fall through to a real error */ }
    }
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Backend unavailable.',
      errorCode: 'NETWORK_ERROR',
      timestamp: new Date().toISOString(),
    };
  }
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body);
const patch = <T>(path: string, body?: unknown) => request<T>('PATCH', path, body);
const put = <T>(path: string, body?: unknown) => request<T>('PUT', path, body);
const del = <T>(path: string) => request<T>('DELETE', path);

// ============================================================================
// STRICT READS — no mock fallback.
//
// `request()` above degrades to `fallbackDispatcher` whenever the backend is
// unreachable or answers 4xx/5xx. That keeps the older demo screens populated
// when nothing is running, but it means a broken endpoint can still render
// plausible-looking numbers that were never in the database — the exact
// "React → mock → fake dashboard" path this project is meant to avoid.
//
// The new data screens call `strictGet`/`strictPost` instead: they either return
// real database-backed rows or throw, so the page can show a genuine error
// state with a Retry button. Nothing in this file is invented.
// ============================================================================

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getAuthToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

/** Unwraps `{success, data}`; bare arrays/objects (a few legacy routes) pass through. */
function unwrap<T>(parsed: unknown): T {
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'success' in (parsed as object)) {
    return (parsed as { data?: T }).data as T;
  }
  return parsed as T;
}

async function strictRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: authHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'include',
  });

  const text = await res.text();
  let parsed: unknown = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* non-JSON error body */ }

  if (!res.ok) {
    // A rejected session must clear itself, otherwise the page keeps retrying
    // with a token the server has already refused (endless 401s, no data).
    // Auth attempts are exempt: a 401 there is a credential error to display.
    if (res.status === 401 && !/^\/auth\/(login|register|forgot-password|reset-password|otp\/)/.test(path)) handleUnauthorized();
    const msg = (parsed as any)?.message || (parsed as any)?.error || `Request failed (HTTP ${res.status})`;
    throw new ApiError(String(msg), res.status);
  }
  return unwrap<T>(parsed);
}

export const strictGet = <T>(path: string) => strictRequest<T>('GET', path);
export const strictPost = <T>(path: string, body?: unknown) => strictRequest<T>('POST', path, body);
export const strictPut = <T>(path: string, body?: unknown) => strictRequest<T>('PUT', path, body);

// ============================================================================
// AUTH
// ============================================================================
export const httpAuth = {
  register: (data: {
    name: string; email: string; phone: string; password: string; role: string;
    village?: string; district?: string; state?: string; fpoName?: string; businessName?: string;
  }) => post<{ user: any; token: string }>('/auth/register', data),

  login: (email: string, password: string) =>
    post<{ user: any; token: string }>('/auth/login', { email, password }),

  me: () => get<any>('/auth/me'),

  updateProfile: (data: {
    name?: string; phone?: string; avatar?: string; language?: string;
    address?: string; village?: string; district?: string; state?: string;
    pincode?: string; businessName?: string; businessType?: string; gstin?: string;
  }) => put<any>('/auth/profile', data),

  changePassword: (currentPassword: string, newPassword: string) =>
    put<null>('/auth/password', { currentPassword, newPassword }),

  /**
   * Request a password-reset token for a registered email/phone (no auth).
   * This deployment has no mail transport, so the response also carries
   * `resetToken` — the UI surfaces it rather than pretending an email was sent.
   */
  forgotPassword: (identifier: string) =>
    post<{ message: string; resetToken?: string; expiresInMinutes?: number }>(
      '/auth/forgot-password',
      { identifier }
    ),

  /** Redeem a reset token and set a new password (no auth). */
  resetPassword: (token: string, newPassword: string) =>
    post<{ message: string }>('/auth/reset-password', { token, newPassword }),
};

// ============================================================================
// FARMER
// ============================================================================
export const httpFarmer = {
  // Profile
  getProfile: () => get<any>('/farmer/profile'),
  updateProfile: (data: any) => put<any>('/farmer/profile', data),

  // Farms
  getFarms: () => get<{ farms: any[]; totalAcreage: number }>('/farmer/farms'),
  createFarm: (data: any) => post<any>('/farmer/farms', data),
  updateFarm: (id: string, data: any) => put<any>(`/farmer/farms/${id}`, data),
  deleteFarm: (id: string) => del<null>(`/farmer/farms/${id}`),
  addFarmCrop: (farmId: string, data: any) => post<any>(`/farmer/farms/${farmId}/crops`, data),
  removeFarmCrop: (farmId: string, cropId: string) =>
    del<null>(`/farmer/farms/${farmId}/crops/${cropId}`),

  // Produce
  getProduce: (params?: { status?: string; crop?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.crop) q.set('crop', params.crop);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/farmer/produce${qs ? `?${qs}` : ''}`);
  },
  createProduce: (data: any) => post<any>('/farmer/produce', data),
  updateProduce: (id: string, data: any) => put<any>(`/farmer/produce/${id}`, data),
  deleteProduce: (id: string) => del<null>(`/farmer/produce/${id}`),
  publishProduce: (id: string) => post<any>(`/farmer/produce/${id}/publish`, {}),
  /** Quote against a buyer's open requirement (creates a real proposal). */
  submitRequirementQuote: (
    requirementId: string,
    data: { pricePerKg: number; quantityKg: number; listingId?: string; notes?: string },
  ) => post<any>(`/farmer/requirements/${requirementId}/quotes`, data),
  updateQuantity: (id: string, availableQuantity: number) =>
    put<any>(`/farmer/produce/${id}/quantity`, { availableQuantity }),

  // Orders
  getOrders: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/farmer/orders${qs ? `?${qs}` : ''}`);
  },
  getOrder: (id: string) => get<any>(`/farmer/orders/${id}`),
  acceptOrder: (id: string) => post<any>(`/farmer/orders/${id}/accept`, {}),
  rejectOrder: (id: string, note?: string) => post<any>(`/farmer/orders/${id}/reject`, { note }),
  shipOrder: (id: string) => post<any>(`/farmer/orders/${id}/ship`, {}),

  // Payments
  getPayments: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/farmer/payments${qs ? `?${qs}` : ''}`);
  },

  // Schemes
  getSchemes: (params?: { state?: string; crop?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.state) q.set('state', params.state);
    if (params?.crop) q.set('crop', params.crop);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/farmer/schemes${qs ? `?${qs}` : ''}`);
  },
  getSchemeRecommendations: (params?: {
    role?: string; q?: string; category?: string; status?: string; page?: number; limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.role) q.set('role', params.role);
    if (params?.q) q.set('q', params.q);
    if (params?.category) q.set('category', params.category);
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/schemes/recommendations${qs ? `?${qs}` : ''}`);
  },

  // Notifications
  getNotifications: (params?: { unreadOnly?: boolean; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.unreadOnly) q.set('unreadOnly', 'true');
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/farmer/notifications${qs ? `?${qs}` : ''}`);
  },
  markNotificationRead: (id: string) => put<null>(`/farmer/notifications/${id}/read`),
  markAllRead: () => put<null>('/farmer/notifications/read-all'),

  // Analytics
  getAnalytics: () => get<any>('/farmer/analytics/summary'),
};

// ============================================================================
// MARKETPLACE
// ============================================================================
export const httpMarketplace = {
  getListings: (params?: {
    crop?: string; location?: string; minQty?: number; maxPrice?: number;
    quality?: string; page?: number; limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.crop) q.set('crop', params.crop);
    if (params?.location) q.set('location', params.location);
    if (params?.minQty) q.set('minQty', String(params.minQty));
    if (params?.maxPrice) q.set('maxPrice', String(params.maxPrice));
    if (params?.quality) q.set('quality', params.quality);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/marketplace${qs ? `?${qs}` : ''}`);
  },
  getListing: (id: string) => get<any>(`/marketplace/${id}`),
  makeOffer: (listingId: string, data: { quantity: number; pricePerUnit: number; message?: string; produceId?: string }) =>
    post<any>(`/marketplace/${listingId}/offer`, data),
};

// ============================================================================
// ORDERS
// ============================================================================
export const httpOrders = {
  getOrders: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/orders${qs ? `?${qs}` : ''}`);
  },
  getOrder: (id: string) => get<any>(`/orders/${id}`),
  placeOrder: (data: { produceId: string; quantity: number; deliveryLocation: string; deliveryAddress?: string; notes?: string }) =>
    post<any>('/orders', data),
  cancelOrder: (id: string) => post<null>(`/orders/${id}/cancel`, {}),
  /** Charge the buyer and lock the funds in escrow (mock gateway). */
  payOrder: (id: string, method = 'UPI') => post<any>(`/orders/${id}/pay`, { method }),
  /** Buyer confirms receipt, which releases the escrow to the seller. */
  confirmDelivery: (id: string) => post<any>(`/orders/${id}/confirm-delivery`, {}),
  updateStatus: (id: string, status: string, note?: string) =>
    patch<any>(`/orders/${id}/status`, { status, note }),
};

// ============================================================================
// PAYMENTS
// ============================================================================
export const httpPayments = {
  getPayments: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/payments${qs ? `?${qs}` : ''}`);
  },
  // The backend settles an order through POST /orders/:id/pay. The old
  // `/payments/:id/initiate` route never existed, so "Pay Now" always failed.
  initiatePayment: (orderId: string, method?: string) =>
    post<any>(`/orders/${orderId}/pay`, { method: method || 'UPI' }),
  confirmDelivery: (orderId: string) =>
    post<any>(`/orders/${orderId}/confirm-delivery`, {}),
};

// ============================================================================
// AI SERVICES
// ============================================================================
export const httpAI = {
  demandForecast: (data: { cropName: string; region?: string; period?: string }) =>
    post<any>('/ai/demand', data),
  demandHistory: (params?: { crop?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.crop) q.set('crop', params.crop);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/ai/demand/history${qs ? `?${qs}` : ''}`);
  },
  pricePrediction: (data: { cropName: string; region?: string; market?: string; quality?: string }) =>
    post<any>('/ai/price', data),
  priceHistory: (params?: { crop?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.crop) q.set('crop', params.crop);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/ai/price/history${qs ? `?${qs}` : ''}`);
  },
  /**
   * AI recommendations addressed to the signed-in account (GET /ai/insights).
   * Backed by the AIInsight table — demand, price and quality advisories that
   * the platform generated from live marketplace data.
   */
  insights: (params?: { limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/ai/insights${qs ? `?${qs}` : ''}`);
  },
  qualityCheck: (data: { produceId?: string; imageUrl: string }) =>
    post<any>('/ai/quality', data),
  /**
   * Saathi conversational assistant, backed by the authenticated FastAPI route.
   */
  assistant: async (
    message: string,
    lang = 'en',
    _conversationHistory: Array<{ role: string; text: string }> = []
  ) => {
    // The Express Saathi route reads `message`, not `text`. Sending `text`
    // alone made every live request 400 and silently routed the widget into
    // the frontend's offline demo fallback. Keep `text` as an alias for older
    // clients, and forward the user id + history so CRUD actions and context
    // work on the live backend.
    const res = await post<any>('/assistant/message', {
      message,
      text: message,
      lang,
      userId: getCurrentUserId() || undefined,
      conversationHistory: _conversationHistory
        .slice(-12)
        .map((h) => ({ role: h.role, text: String(h.text || '').slice(0, 2000) })),
    });
    if (!res.success) {
      return res as ApiResponse<{ reply: string; navigateTo: string | null }>;
    }
    // The assistant endpoint answers flat ({success, reply, navigateTo, ...})
    // rather than wrapping its payload in `data`, so normalise it into the
    // standard envelope that every other httpAI caller returns.
    const flat = res as any;
    return {
      success: true,
      data: {
        reply: flat.reply ?? res.data?.reply ?? '',
        navigateTo: flat.navigateTo ?? res.data?.navigateTo ?? null,
        lang: flat.lang ?? lang,
        assistantName: flat.assistantName ?? 'Saathi',
      },
      timestamp: flat.timestamp ?? new Date().toISOString(),
    } as ApiResponse<{
      reply: string;
      navigateTo: string | null;
      lang: string;
      assistantName: string;
    }>;
  },
};

// ============================================================================
// TRACEABILITY
// ============================================================================
export const httpTrace = {
  getBatch: (batchCode: string) => get<any>(`/traceability/${batchCode}`),
  getMyBatches: () => get<any>('/traceability'),
  addEvent: (batchCode: string, data: { eventType: string; location?: string; description?: string }) =>
    post<any>(`/traceability/${batchCode}/events`, data),
};

// ============================================================================
// SCHEMES
// ============================================================================
export const httpSchemes = {
  getSchemes: (params?: { state?: string; crop?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.state) q.set('state', params.state);
    if (params?.crop) q.set('crop', params.crop);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/schemes${qs ? `?${qs}` : ''}`);
  },
  getSchemeRecommendations: (params?: {
    role?: string; q?: string; category?: string; status?: string; page?: number; limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.role) q.set('role', params.role);
    if (params?.q) q.set('q', params.q);
    if (params?.category) q.set('category', params.category);
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/schemes/recommendations${qs ? `?${qs}` : ''}`);
  },
  getScheme: (id: string) => get<any>(`/schemes/${id}`),
};

// ============================================================================
// BUYER
// ============================================================================
export const httpBuyer = {
  // Profile
  getProfile: () => get<any>('/buyer/profile'),
  updateProfile: (data: any) => put<any>('/buyer/profile', data),

  // Marketplace
  getMarketplace: (params?: { crop?: string; location?: string; minQty?: number; maxPrice?: number; quality?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.crop) q.set('crop', params.crop);
    if (params?.location) q.set('location', params.location);
    if (params?.minQty) q.set('minQty', String(params.minQty));
    if (params?.maxPrice) q.set('maxPrice', String(params.maxPrice));
    if (params?.quality) q.set('quality', params.quality);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/buyer/marketplace${qs ? `?${qs}` : ''}`);
  },
  getMarketplaceItem: (id: string) => get<any>(`/buyer/marketplace/${id}`),

  // Orders
  getOrders: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/buyer/orders${qs ? `?${qs}` : ''}`);
  },
  getOrder: (id: string) => get<any>(`/buyer/orders/${id}`),
  placeOrder: (data: { produceId: string; quantity: number; deliveryLocation: string; deliveryAddress?: string; notes?: string }) =>
    post<any>('/buyer/orders', data),
  cancelOrder: (id: string) => post<null>(`/buyer/orders/${id}/cancel`, {}),
  confirmDelivery: (id: string) => post<any>(`/buyer/orders/${id}/confirm-delivery`, {}),

  // Suppliers
  getSuppliers: (params?: { crop?: string; location?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.crop) q.set('crop', params.crop);
    if (params?.location) q.set('location', params.location);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/buyer/suppliers${qs ? `?${qs}` : ''}`);
  },

  // Payments
  getPayments: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/buyer/payments${qs ? `?${qs}` : ''}`);
  },

  // Analytics
  getAnalytics: () => get<any>('/buyer/analytics/summary'),

  // Notifications
  getNotifications: (params?: { unreadOnly?: boolean; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.unreadOnly) q.set('unreadOnly', 'true');
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/buyer/notifications${qs ? `?${qs}` : ''}`);
  },
  markNotificationRead: (id: string) => put<null>(`/buyer/notifications/${id}/read`),
};

// ============================================================================
// FPO
// ============================================================================
export const httpFpo = {
  // Profile
  getProfile: () => get<any>('/fpo/profile'),
  updateProfile: (data: any) => put<any>('/fpo/profile', data),

  // Farmers
  getFarmers: () => get<any>('/fpo/farmers'),
  addFarmer: (farmerCode: string) => post<any>('/fpo/farmers', { farmerCode }),
  removeFarmer: (farmerId: string) => del<null>(`/fpo/farmers/${farmerId}`),

  // Inventory
  getInventory: () => get<any>('/fpo/inventory'),

  // Listings (produce the FPO offers on the marketplace)
  getListings: () => get<any>('/fpo/listings'),
  patchListing: (id: string, data: any) => patch<any>(`/fpo/listings/${id}`, data),
  createListing: (data: any) => post<any>('/fpo/listings', data),

  // Aggregation
  getAggregation: () => get<any>('/fpo/aggregation'),
  createBatch: (data: {
    cropId: string;
    cropName: string;
    items?: Array<{
      farmerId: string;
      produceId: string;
      quantity: number; // kilograms
      qualityGrade?: string;
      pricePerKg?: number;
    }>;
  }) => post<any>('/fpo/aggregation', data),
  addBatchItem: (batchId: string, data: { farmerId: string; produceId?: string; quantity: number; qualityGrade?: string; pricePerKg?: number }) =>
    post<any>(`/fpo/aggregation/${batchId}/items`, data),
  updateBatchStatus: (batchId: string, data: { status: string; qualityGrade?: string }) =>
    put<any>(`/fpo/aggregation/${batchId}/status`, data),

  // Quotations against a buyer requirement. Creates a real proposal the buyer
  // can accept from /buyer/bids.
  submitQuote: (
    requirementId: string,
    data: { pricePerKg: number; quantityKg: number; listingId?: string; notes?: string },
  ) => post<any>(`/fpo/requirements/${requirementId}/quotes`, data),

  // Orders
  getOrders: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/fpo/orders${qs ? `?${qs}` : ''}`);
  },
  getOrder: (id: string) => get<any>(`/fpo/orders/${id}`),
  acceptOrder: (id: string) => post<any>(`/fpo/orders/${id}/accept`, {}),
  rejectOrder: (id: string, note?: string) => post<any>(`/fpo/orders/${id}/reject`, { note }),
  shipOrder: (id: string) => post<any>(`/fpo/orders/${id}/ship`, {}),

  // Payments
  getPayments: () => get<any>('/fpo/payments'),

  // Settlements
  getSettlements: () => get<any>('/fpo/settlements'),

  // Analytics
  getAnalytics: () => get<any>('/fpo/analytics/summary'),

  // Notifications
  getNotifications: (params?: { unreadOnly?: boolean; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.unreadOnly) q.set('unreadOnly', 'true');
    if (params?.page) q.set('page', String(params.page));
    const qs = q.toString();
    return get<any>(`/fpo/notifications${qs ? `?${qs}` : ''}`);
  },
  markNotificationRead: (id: string) => put<null>(`/fpo/notifications/${id}/read`),
};

// ============================================================================
// ADMIN
// ============================================================================
export const httpAdmin = {
  getOverview: () => get<any>('/admin/overview'),
  getListings: (params?: { status?: string; crop?: string; q?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.crop) q.set('crop', params.crop);
    if (params?.q) q.set('q', params.q);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/admin/listings${qs ? `?${qs}` : ''}`);
  },
  // `limit` was accepted but never sent, so every call silently fell back to
  // the server's default page of 20 — 47 of 67 users never reached the screen.
  getUsers: (params?: { role?: string; status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.role) q.set('role', params.role);
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/admin/users${qs ? `?${qs}` : ''}`);
  },
  updateUserStatus: (id: string, status: string) =>
    put<any>(`/admin/users/${id}/status`, { status }),
  getOrders: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/admin/orders${qs ? `?${qs}` : ''}`);
  },
  getPayments: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/admin/payments${qs ? `?${qs}` : ''}`);
  },
  // Platform-side settlement ledger: one row per FPO with realised orders.
  getSettlements: () => get<any>('/admin/settlements'),
  /** Persist settlement batches for the given FPOs (amounts recomputed server-side). */
  createSettlementBatch: (fpoIds: string[]) => post<any>('/admin/settlements/batch', { fpoIds }),
  getPendingVerifications: () => get<any>('/admin/verify/farmers'),
  verifyFarmer: (id: string, action: 'approve' | 'reject') =>
    post<any>(`/admin/verify/farmers/${id}`, { action }),
  // U-06: real governance queues. These FastAPI routes read PostgreSQL; the
  // Express demo has no grievance screen at all.
  getVerificationQueue: () => get<any>('/admin/verification-queue'),
  verifyUser: (id: string) => post<any>(`/admin/verify/${id}`),
  getFraudQueue: () => get<any>('/admin/fraud-queue'),
  reviewOrder: (id: string, decision: 'APPROVE' | 'REJECT', reason = '') =>
    post<any>(`/admin/orders/${id}/review`, { decision, reason }),
  getGrievances: () => get<any>('/grievances'),
  resolveGrievance: (id: string) => post<any>(`/grievances/${id}/resolve`),
};

export const httpCrops = {
  getAll: () => get<any>('/crops'),
};

/** Public contact enquiries and the admin inbox (both persisted server-side). */
export const httpContact = {
  send: (payload: { name: string; email: string; phone?: string; organization?: string; message: string }) =>
    post<any>('/contact', payload),
  list: (params?: { status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return get<any>(`/admin/contact-messages${qs ? `?${qs}` : ''}`);
  },
};

// ============================================================================
// BUYER REQUIREMENTS / AI MATCHING / BULK PROCUREMENT
// ============================================================================
export const httpRequirements = {
  /** Create a procurement requirement (RFQ). */
  create: (data: {
    cropName: string; variety?: string; quantity: number; unit?: string;
    qualityRequired?: string; minPrice?: number | null; maxPrice?: number | null;
    deliveryLocation: string; deliveryDistrict?: string; deliveryWindow?: string;
    deadline?: string | null; packaging?: string; minShelfLifeDays?: number | null;
    requirements?: string; status?: string;
  }) => post<any>('/buyer/requirements', data),

  list: (params?: { status?: string; crop?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.crop) q.set('crop', params.crop);
    const qs = q.toString();
    return get<any>(`/buyer/requirements${qs ? `?${qs}` : ''}`);
  },

  get: (id: string) => get<any>(`/buyer/requirements/${id}`),

  update: (id: string, data: any) => patch<any>(`/buyer/requirements/${id}`, data),

  cancel: (id: string) => del<any>(`/buyer/requirements/${id}`),

  /** Recurring procurement subscriptions (real BuyerSubscription rows). */
  listSubscriptions: () => get<any>('/buyer/subscriptions'),
  createSubscription: (data: {
    cropName: string; quantity: number; frequency?: string;
    startDate?: string | null; endDate?: string | null; deliveryLocation: string;
  }) => post<any>('/buyer/subscriptions', data),
  updateSubscription: (id: string, data: any) => patch<any>(`/buyer/subscriptions/${id}`, data),
  cancelSubscription: (id: string) => del<any>(`/buyer/subscriptions/${id}`),

  /** Recompute + persist ranked supplier matches. */
  match: (id: string) => post<any>(`/buyer/requirements/${id}/match`, {}),

  /** Read persisted matches without recomputing. */
  getMatches: (id: string) => get<any>(`/buyer/requirements/${id}/matches`),

  /** Build a procurement proposal (auto-aggregated when no allocations sent). */
  createProposal: (id: string, data?: { notes?: string; allocations?: any[] }) =>
    post<any>(`/buyer/requirements/${id}/proposals`, data ?? {}),

  getProposals: (id: string) => get<any>(`/buyer/requirements/${id}/proposals`),

  /** Accept a proposal → reserve inventory + create the procurement order(s). */
  acceptProposal: (proposalId: string) => post<any>(`/buyer/proposals/${proposalId}/accept`, {}),

  rejectProposal: (proposalId: string, reason?: string) =>
    post<any>(`/buyer/proposals/${proposalId}/reject`, { reason }),

  /** Procurement hub aggregate for the buyer dashboard. */
  procurement: () => get<any>('/buyer/procurement'),

  /** Open requirements visible to suppliers (FPO / farmer demand board). */
  openBoard: () => get<any>('/requirements/open'),

  /** Ad-hoc matching with no persisted requirement. */
  previewMatch: (data: {
    cropName: string; quantity: number; qualityRequired?: string;
    minPrice?: number | null; maxPrice?: number | null;
    deliveryLocation?: string; deadline?: string | null;
  }) => post<any>('/matching/preview', data),
};

// ============================================================================
// SMART LOGISTICS
// ============================================================================
export const httpLogistics = {
  dashboard: () => get<any>('/logistics/dashboard'),
  shipments: (params?: { status?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    const qs = q.toString();
    return get<any>(`/logistics/shipments${qs ? `?${qs}` : ''}`);
  },
  shipment: (id: string) => get<any>(`/logistics/shipments/${id}`),
  createShipment: (data: { orderId: string; scheduledFor?: string; vehicleId?: string; dropLocation?: string }) =>
    post<any>('/logistics/shipments', data),
  updateShipmentStatus: (id: string, status: string, note?: string) =>
    patch<any>(`/logistics/shipments/${id}/status`, { status, note }),
  optimizeShipment: (id: string) => post<any>(`/logistics/shipments/${id}/optimize`, {}),
  optimizeFleet: (persist = false) => post<any>('/logistics/optimize-fleet', { persist }),
  vehicles: () => get<any>('/logistics/vehicles'),
  planRoute: (data: {
    vehicleId?: string; capacityKg?: number;
    start?: { name: string; lat: number; lng: number };
    stops: Array<{ shipmentId?: string; stopType: 'PICKUP' | 'DELIVERY'; name: string; lat: number; lng: number; loadDeltaKg: number; perishability?: number; timeWindow?: string }>;
    persist?: boolean;
  }) => post<any>('/logistics/routes/plan', data),
  getRoute: (id: string) => get<any>(`/logistics/routes/${id}`),
};


export const httpMandi = {
  getPrices: (params?: { commodity?: string; state?: string; market?: string }) => {
    const q = new URLSearchParams();
    if (params?.commodity) q.set('commodity', params.commodity);
    if (params?.state) q.set('state', params.state);
    if (params?.market) q.set('market', params.market);
    const qs = q.toString();
    return get<any>(`/mandi/prices${qs ? `?${qs}` : ''}`);
  },
  getPricesByCommodity: (commodity: string) => get<any>(`/mandi/prices/${encodeURIComponent(commodity)}`),
  getCommodities: () => get<any>('/mandi/commodities'),
  getStates: () => get<any>('/mandi/states'),
  getSummary: () => get<any>('/mandi/summary'),
};

export const httpQuality = {
  scan: (data: { crop: string; variety?: string; imageUrl?: string }) =>
    post<any>('/quality/scan', data),
  getCertificate: (scanId: string) =>
    post<any>(`/quality/${scanId}/certificate`, {}),
  getScans: () => get<any>('/quality/scans'),
  getScan: (scanId: string) => get<any>(`/quality/scans/${scanId}`),
};

export const httpEscrow = {
  getEscrow: (orderId: string) => get<any>(`/escrow/${orderId}`),
  holdFunds: (orderId: string, gateway?: { provider?: string; reference?: string }) =>
    post<any>(`/escrow/${orderId}/hold`, gateway || {}),
  verifyDelivery: (orderId: string) => post<any>(`/escrow/${orderId}/verify-delivery`, {}),
  releaseFunds: (orderId: string) => post<any>(`/escrow/${orderId}/release`, {}),
  refundFunds: (orderId: string, reason: string) => post<any>(`/escrow/${orderId}/refund`, { reason }),
  raiseDispute: (orderId: string, reason: string, description?: string, evidence?: string[]) =>
    post<any>(`/escrow/${orderId}/dispute`, { reason, description, evidence }),
  getDispute: (orderId: string) => get<any>(`/disputes/order/${orderId}`),
  listDisputes: () => get<any>('/disputes'),
  resolveDispute: (disputeId: string, resolution: string, opts?: { refundAmount?: number; releaseAmount?: number; notes?: string }) =>
    post<any>(`/disputes/${disputeId}/resolve`, { resolution, ...opts }),
};

export const httpBlockchain = {
  getDashboard: () => get<any>('/blockchain/dashboard'),
  getTraces: () => get<any>('/blockchain/trace'),
  getTrace: (batchCode: string) => get<any>(`/blockchain/trace/${encodeURIComponent(batchCode)}`),
  createTrace: (data: { product: string; farmerName?: string; origin: string; harvestDate?: string; qualityGrade?: string }) =>
    post<any>('/blockchain/trace', data),
  verifyTrace: (batchCode: string) => post<any>(`/blockchain/trace/${encodeURIComponent(batchCode)}/verify`, {}),
  getContracts: () => get<any>('/blockchain/contracts'),
  getContract: (id: string) => get<any>(`/blockchain/contracts/${id}`),
  getPayments: () => get<any>('/blockchain/payments'),
  simulateContract: (id: string) => post<any>(`/blockchain/contracts/${id}/simulate`, {}),
  // Ledger / order proofs
  verifyChain: () => get<any>('/blockchain/verify'),
  getRecords: () => get<any>('/blockchain/records'),
  getOrderEvents: (orderId: string) => get<any>(`/blockchain/orders/${orderId}/events`),
  // QR traceability
  getBatchByCode: (batchCode: string) => get<any>(`/traceability/batches/${encodeURIComponent(batchCode)}`),
};
