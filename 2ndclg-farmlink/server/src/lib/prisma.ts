import { PrismaClient } from '@prisma/client';

/**
 * The subset of User columns that are safe to serialise to a client.
 *
 * Prisma's `include: { user: true }` returns *every* column of the row, which
 * meant marketplace listings, quality scans and matching results all shipped the
 * seller's bcrypt password hash inside their JSON payload. Use this select
 * whenever a User is eager-loaded into a response.
 */
export const PUBLIC_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  avatar: true,
  language: true,
  status: true,
  createdAt: true,
} as const;

declare global {
  var prisma: PrismaClient | undefined;
}

// `PRISMA_LOG_QUERIES=1` opts back into the very chatty per-query logging;
// off by default because it floods the dev console and slows SQLite down.
const logQueries = process.env.PRISMA_LOG_QUERIES === '1';

export const prisma = global.prisma || new PrismaClient({
  log: logQueries ? ['query', 'error'] : ['error'],
});

if (process.env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}
