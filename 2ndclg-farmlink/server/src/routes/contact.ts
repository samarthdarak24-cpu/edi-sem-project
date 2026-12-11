/** Public contact enquiries and the admin review queue. */
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { asyncHandler, fail, ok, statusForError } from '../config/response.js';

const router = Router();

// Small in-memory limiter for the unauthenticated public form. A distributed
// deployment should replace this with Redis/nginx rate limiting.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_IP = 5;
const hits = new Map<string, { count: number; resetAt: number }>();
function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt <= now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    if (hits.size > 500) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_IP;
}

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  organization: z.string().trim().max(160).optional().or(z.literal('')),
  message: z.string().trim().min(10).max(5000),
});

/** POST /api/contact — no authentication required; the enquiry is persisted. */
router.post('/contact', asyncHandler(async (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(ip)) {
    res.setHeader('Retry-After', '600');
    return res.status(429).json(fail('Too many messages from this address. Please try again later.', 'RATE_LIMITED'));
  }
  try {
    const data = contactSchema.parse(req.body ?? {});
    const saved = await prisma.contactMessage.create({
      data: {
        name: data.name,
        email: data.email,
        phone: data.phone || null,
        organization: data.organization || null,
        message: data.message,
      },
      select: { id: true, createdAt: true },
    });
    res.status(201).json(ok(saved, 'Message received. Our team will reply to your email.'));
  } catch (err: any) {
    if (err?.name === 'ZodError') {
      return res.status(400).json(fail('Please check the form fields and try again.', 'VALIDATION_ERROR'));
    }
    res.status(statusForError(err)).json(fail('Could not save your message. Please try again.', 'CONTACT_SAVE_FAILED'));
  }
}));

/** GET /api/admin/contact-messages — operator queue for persisted enquiries. */
router.get('/admin/contact-messages', authMiddleware, requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const status = req.query.status ? String(req.query.status) : undefined;
  const where = status ? { status } : {};
  const [messages, total] = await Promise.all([
    prisma.contactMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.contactMessage.count({ where }),
  ]);
  res.json(ok({ messages, total, page, limit }));
}));

export default router;
