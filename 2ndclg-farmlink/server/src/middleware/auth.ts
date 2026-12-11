import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import { verifySessionToken } from '../lib/session-token.js';

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      userId?: string;
      userRole?: string;
      user?: {
        id: string;
        name: string;
        email: string;
        role: string;
      };
    }
  }
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace('Bearer ', '') || req.cookies?.token;
  
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  // The token is an HMAC-signed reference to the user id, never the raw id.
  const userId = verifySessionToken(token);
  if (!userId) {
    return res.status(401).json({ error: 'Invalid token' });
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return res.status(401).json({ error: 'Invalid token' });
  }

  req.userId = user.id;
  req.userRole = user.role;
  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
  next();
}

// Optional auth - doesn't fail if no token, but attaches user if present
export async function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  const userId = verifySessionToken(token);
  if (userId) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user) {
      req.userId = user.id;
      req.userRole = user.role;
      req.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
    }
  }
  next();
}

// Alias for backwards compatibility
export { authMiddleware as authenticate };

/**
 * Role gate. Must run AFTER authMiddleware, which is what populates
 * `req.userRole`. Checks the DB user on every request so a role change takes
 * effect immediately rather than being trusted from the token.
 *
 *   router.use(authMiddleware);
 *   router.use(requireRole('ADMIN'));
 *   router.use(requireRole('FPO', 'FARMER'));  // any of these roles
 */
export function requireRole(...roles: string[]) {
  const allowed = roles.map((r) => r.toUpperCase());
  return function roleGuard(req: Request, res: Response, next: NextFunction) {
    if (!req.userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const role = (req.userRole || '').toUpperCase();
    if (!allowed.includes(role)) {
      return res.status(403).json({
        error: `Access denied. Requires role: ${allowed.join(' or ')}`,
      });
    }
    next();
  };
}

// Convenience type for handlers that read `req.userId` / `req.userRole`
// (declared globally on Express.Request above).
export type AuthRequest = Request;
