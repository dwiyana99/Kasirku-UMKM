/**
 * Prisma Singleton Client for Vercel Serverless & Neon PostgreSQL
 * - Reuses a single PrismaClient instance via globalThis to prevent connection exhaustion
 *   across Vercel Serverless warm invocations and local development reloads.
 * - Gracefully handles environments where DATABASE_URL is not yet configured (zero-config preview).
 */

import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  __kasirAkunPrisma?: PrismaClient;
  __kasirAkunPrismaUrl?: string;
  __kasirAkunNeonAwakeAt?: number;
  __kasirAkunNeonWakePromise?: Promise<boolean> | null;
};

const NEON_DEFAULT_CONNECT_TIMEOUT_SEC = '15';
const NEON_DEFAULT_POOL_TIMEOUT_SEC = '20';
const NEON_WARM_WINDOW_MS = 60_000;

export function isDatabaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const url = (env.DATABASE_URL || '').trim();
  if (!url) return false;
  if (
    url.includes('USER:PASSWORD') ||
    url.includes('YOUR_PASSWORD') ||
    url.includes('neondb_owner:PASSWORD@ep-xxx')
  ) {
    return false;
  }
  return url.startsWith('postgresql://') || url.startsWith('postgres://');
}

/**
 * Ensures PostgreSQL/Neon connection strings include safe cold-start timeouts
 * (`connect_timeout=15`, `pool_timeout=20`) when not already specified, so
 * Prisma waits smoothly while Neon auto-suspended compute nodes wake up (~2-4s)
 * instead of failing on the first login query.
 */
export function normalizeNeonDatabaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return trimmed;
  if (!trimmed.startsWith('postgresql://') && !trimmed.startsWith('postgres://')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', NEON_DEFAULT_CONNECT_TIMEOUT_SEC);
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', NEON_DEFAULT_POOL_TIMEOUT_SEC);
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Detects transient Neon cold-start / auto-suspend socket errors where
 * resetting the cached Prisma client and retrying succeeds immediately.
 */
export function isTransientNeonConnectionError(err: unknown): boolean {
  if (!err) return false;
  const code =
    typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  if (code === 'P1001' || code === 'P1008' || code === 'P1017' || code === 'P2024') {
    return true;
  }
  const msg = String(err instanceof Error ? err.message : err).toLowerCase();
  return (
    msg.includes('server has closed the connection') ||
    msg.includes('can\'t reach database server') ||
    msg.includes('connection terminated') ||
    msg.includes('connection closed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('socket') ||
    msg.includes('timed out') ||
    msg.includes('compute time') === false && msg.includes('endpoint is starting')
  );
}

/**
 * Returns the global singleton PrismaClient when DATABASE_URL is configured.
 * Returns null if DATABASE_URL has not been configured yet so the app stays
 * operational in zero-config preview / local fallback mode.
 */
export function getPrismaClient(): PrismaClient | null {
  if (!isDatabaseConfigured()) {
    return null;
  }

  const currentUrl = normalizeNeonDatabaseUrl(process.env.DATABASE_URL || '');
  if (globalForPrisma.__kasirAkunPrisma && globalForPrisma.__kasirAkunPrismaUrl === currentUrl) {
    return globalForPrisma.__kasirAkunPrisma;
  }

  const client = new PrismaClient({
    datasources: {
      db: { url: currentUrl },
    },
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

  globalForPrisma.__kasirAkunPrisma = client;
  globalForPrisma.__kasirAkunPrismaUrl = currentUrl;
  return client;
}

/**
 * Standard named export `prisma` for direct Prisma ORM usage when DATABASE_URL is set.
 * Uses a Proxy so importing `prisma` never throws during static build or zero-config boot.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    if (!client) {
      throw new Error('DATABASE_URL PostgreSQL belum dikonfigurasi.');
    }
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export function resetPrismaClientCache(): void {
  if (globalForPrisma.__kasirAkunPrisma) {
    void globalForPrisma.__kasirAkunPrisma.$disconnect().catch(() => {});
  }
  globalForPrisma.__kasirAkunPrisma = undefined;
  globalForPrisma.__kasirAkunPrismaUrl = undefined;
  globalForPrisma.__kasirAkunNeonAwakeAt = undefined;
}

/**
 * Returns true ONLY if Neon PostgreSQL was already woken within `warmWindowMs`
 * (default 60s) and has an active cached Prisma client.
 * Never opens a socket or wakes suspended Neon compute.
 */
export function isNeonWarm(warmWindowMs: number = NEON_WARM_WINDOW_MS): boolean {
  if (!isDatabaseConfigured()) return false;
  const lastAwake = globalForPrisma.__kasirAkunNeonAwakeAt ?? 0;
  return (
    lastAwake > 0 &&
    Date.now() - lastAwake < warmWindowMs &&
    Boolean(globalForPrisma.__kasirAkunPrisma)
  );
}

/**
 * Wakes an auto-suspended Neon compute node with retry & stale-socket recovery
 * ONLY when explicitly called by interactive auth/DB routes. Uses a 60s warm
 * cache window so consecutive queries incur zero extra DB hits and Neon can
 * still scale-to-zero cleanly during idle periods.
 */
export async function ensureNeonAwake(options?: {
  maxAttempts?: number;
  warmWindowMs?: number;
}): Promise<boolean> {
  if (!isDatabaseConfigured()) {
    return false;
  }
  const warmWindowMs = options?.warmWindowMs ?? NEON_WARM_WINDOW_MS;
  if (isNeonWarm(warmWindowMs)) {
    return true;
  }

  if (globalForPrisma.__kasirAkunNeonWakePromise) {
    return globalForPrisma.__kasirAkunNeonWakePromise;
  }

  const maxAttempts = Math.max(1, Math.min(4, options?.maxAttempts ?? 3));
  const wakePromise = (async (): Promise<boolean> => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const client = getPrismaClient();
        if (!client) return false;
        await client.$queryRaw`SELECT 1`;
        globalForPrisma.__kasirAkunNeonAwakeAt = Date.now();
        return true;
      } catch (err) {
        const transient = isTransientNeonConnectionError(err);
        if (transient) {
          resetPrismaClientCache();
        }
        if (attempt < maxAttempts) {
          await new Promise<void>((resolve) => setTimeout(resolve, attempt * 450));
        }
      }
    }
    return false;
  })();

  globalForPrisma.__kasirAkunNeonWakePromise = wakePromise;
  try {
    return await wakePromise;
  } finally {
    if (globalForPrisma.__kasirAkunNeonWakePromise === wakePromise) {
      globalForPrisma.__kasirAkunNeonWakePromise = null;
    }
  }
}

export interface DatabaseHealthResult {
  status: 'connected' | 'local_fallback' | 'error';
  latencyMs?: number;
}

/**
 * Safe database connectivity check running `SELECT 1` without ever leaking
 * connection strings or raw PostgreSQL error details.
 */
export async function checkDatabaseHealth(): Promise<DatabaseHealthResult> {
  if (!isDatabaseConfigured()) {
    return { status: 'local_fallback' };
  }
  const startedAt = Date.now();
  try {
    const awake = await ensureNeonAwake({ maxAttempts: 2, warmWindowMs: 0 });
    if (!awake) {
      return { status: 'error' };
    }
    return {
      status: 'connected',
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  } catch {
    return { status: 'error' };
  }
}
