import type { Request, Response, NextFunction } from 'express';
import { fail } from '../config/response.js';

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  console.error('[Error]', err.message || err);

  if (err.name === 'ZodError') {
    const first = Array.isArray(err.issues) ? err.issues[0]?.message : undefined;
    return res.status(400).json(fail(first || 'Validation failed', 'VALIDATION_ERROR'));
  }
  if (err.name === 'ValidationError') {
    return res.status(400).json(fail(err.message, 'VALIDATION_ERROR'));
  }
  if (err.code === 'P2002') {
    return res.status(409).json(fail('A record with this value already exists.', 'DUPLICATE'));
  }
  if (err.code === 'P2025') {
    return res.status(404).json(fail('Record not found.', 'NOT_FOUND'));
  }

  const status = err.status || err.statusCode || 500;
  const message = status === 500 ? 'Internal server error' : err.message || 'Something went wrong';

  res.status(status).json(fail(message, err.code || 'SERVER_ERROR'));
}
