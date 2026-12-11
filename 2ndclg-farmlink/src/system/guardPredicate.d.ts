export type GuardRole = 'FARMER' | 'FPO' | 'BUYER' | 'ADMIN';

export const GUARD_ROLES: GuardRole[];
export function normaliseRole(role: unknown): GuardRole | null;
export function canAccessRole(role: unknown, allow: GuardRole): boolean;
export function landingForRole(role: unknown): string;
