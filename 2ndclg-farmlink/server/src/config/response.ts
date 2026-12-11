import { Request, Response, NextFunction } from 'express';

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  errorCode?: string;
  timestamp: string;
}

export function ok<T>(data: T, message?: string): ApiResponse<T> {
  return { success: true, data, message, timestamp: new Date().toISOString() };
}

export function fail(message: string, errorCode?: string): ApiResponse<never> {
  return { success: false, message, errorCode, timestamp: new Date().toISOString() };
}

export function errorHandler(
  err: Error & { statusCode?: number; errorCode?: string },
  _req: Request,
  res: Response<ApiResponse>,
  _next: NextFunction
) {
  console.error('[Error]', err.message, err.errorCode);
  const statusCode = err.statusCode || 500;
  const errorCode = err.errorCode || 'INTERNAL_ERROR';
  res.status(statusCode).json(fail(err.message || 'Internal server error', errorCode));
}

/**
 * Map a thrown error onto an HTTP status code.
 *
 * Several handlers wrapped both validation and lookup failures in a single
 * `catch` that always returned 400, so requesting a nonexistent escrow, dispute
 * or notification reported a client *input* problem rather than a missing
 * resource. Clients (and the frontend fallback layer) treat those differently,
 * so the distinction matters.
 *
 *   404 — the addressed resource does not exist
 *   409 — the resource exists but is in the wrong state for the operation
 *   400 — malformed input (Zod, bad enum value, …) and the default
 */
export function statusForError(err: any): number {
  const msg = String(err?.message ?? '');

  // Prisma throws P2025 when an update/delete targets a missing row.
  if (err?.code === 'P2025') return 404;
  if (/not found/i.test(msg)) return 404;
  if (/no .* (profile|account|record)/i.test(msg)) return 404;

  // Valid resource, invalid state transition (e.g. releasing an unheld escrow).
  if (/^cannot /i.test(msg)) return 409;
  if (/already (resolved|paid|cancelled|completed)/i.test(msg)) return 409;

  if (err?.name === 'ZodError') return 400;
  if (typeof err?.statusCode === 'number') return err.statusCode;
  return 400;
}

export function asyncHandler(
  // Loosen return type so handlers can early-return `res.json(...)`.
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
