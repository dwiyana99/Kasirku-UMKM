/**
 * KasirAkun UMKM — Permanent PostgreSQL Sync & Cold-Start Hydration for WebAuthn Passkeys
 *
 * Works seamlessly across Gemini AI Studio, Vercel Serverless, Neon PostgreSQL,
 * Google Cloud SQL, and self-hosted VPS/servers:
 * - When `DATABASE_URL` is configured, every Passkey registration, counter update,
 *   single revocation, and Master Admin bulk delete is synced immediately to `user_passkeys`.
 * - Auto-bootstraps `CREATE TABLE IF NOT EXISTS user_passkeys` idempotently so deployments
 *   never break even before a manual `prisma db push`.
 * - All queries use parameterized Prisma tagged templates (zero SQL interpolation).
 * - Gracefully degrades to atomic local JSON persistence when `DATABASE_URL` is not configured.
 */

import { Prisma } from '@prisma/client';
import { getPrismaClient, isDatabaseConfigured } from '../prisma.ts';
import type { PartitionedTenantDatabase } from '../db/tenant-db.ts';
import type { AccountScope } from '../../types/domain.ts';
import type { PasskeyRole, UserPasskeyRecord } from './passkey-service.ts';

interface PasskeyDbRow {
  credential_id: string;
  public_key_base64url: string;
  counter: number | bigint;
  transports_json: string;
  device_type: string;
  backed_up: boolean;
  principal_key: string;
  role: string;
  account_scope: string;
  owner_account_id: string;
  staff_id: string | null;
  staff_tenant_id: string | null;
  email: string;
  display_name: string;
  device_label: string;
  rp_id: string;
  created_at: Date | string;
  last_used_at: Date | string | null;
}

const ensuredSchemaByUrl = new Map<string, Promise<boolean>>();

async function ensurePasskeyTableExists(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const prisma = getPrismaClient();
  if (!prisma) return false;
  const dbUrlKey = (process.env.DATABASE_URL || '').trim();
  const existing = ensuredSchemaByUrl.get(dbUrlKey);
  if (existing) {
    return existing;
  }

  const task = (async () => {
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS user_passkeys (
          credential_id VARCHAR(512) PRIMARY KEY,
          public_key_base64url TEXT NOT NULL,
          counter INTEGER NOT NULL DEFAULT 0,
          transports_json TEXT NOT NULL DEFAULT '[]',
          device_type VARCHAR(30) NOT NULL DEFAULT 'singleDevice',
          backed_up BOOLEAN NOT NULL DEFAULT FALSE,
          principal_key VARCHAR(255) NOT NULL,
          role VARCHAR(30) NOT NULL,
          account_scope VARCHAR(20) NOT NULL DEFAULT 'REAL',
          owner_account_id VARCHAR(120) NOT NULL,
          staff_id VARCHAR(120),
          staff_tenant_id VARCHAR(120),
          email VARCHAR(255) NOT NULL,
          display_name VARCHAR(150) NOT NULL DEFAULT '',
          device_label VARCHAR(120) NOT NULL DEFAULT 'Perangkat Ini',
          rp_id VARCHAR(255) NOT NULL DEFAULT 'localhost',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_used_at TIMESTAMPTZ
        );
      `);
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_user_passkeys_principal ON user_passkeys (principal_key);`,
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_user_passkeys_email ON user_passkeys (email);`,
      );
      return true;
    } catch {
      ensuredSchemaByUrl.delete(dbUrlKey);
      return false;
    }
  })();

  ensuredSchemaByUrl.set(dbUrlKey, task);
  return task;
}

function rowToPasskeyRecord(row: PasskeyDbRow): UserPasskeyRecord {
  let transports: string[] = [];
  try {
    const parsed = JSON.parse(row.transports_json);
    if (Array.isArray(parsed)) {
      transports = parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    transports = [];
  }

  const createdIso =
    row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at);
  const lastUsedIso =
    row.last_used_at === null || row.last_used_at === undefined
      ? null
      : row.last_used_at instanceof Date
      ? row.last_used_at.toISOString()
      : String(row.last_used_at);

  return {
    credentialId: row.credential_id,
    publicKeyBase64Url: row.public_key_base64url,
    counter: Number(row.counter) || 0,
    transports,
    deviceType: row.device_type === 'multiDevice' ? 'multiDevice' : 'singleDevice',
    backedUp: Boolean(row.backed_up),
    principalKey: row.principal_key,
    role: (row.role === 'MASTER_ADMIN' || row.role === 'STAFF'
      ? row.role
      : 'CUSTOMER') as PasskeyRole,
    accountScope: (row.account_scope === 'DEMO' || row.account_scope === 'SIMULATION'
      ? row.account_scope
      : 'REAL') as AccountScope,
    ownerAccountId: row.owner_account_id,
    staffId: row.staff_id || undefined,
    staffTenantId: row.staff_tenant_id || undefined,
    email: row.email,
    displayName: row.display_name,
    deviceLabel: row.device_label,
    rpId: row.rp_id,
    createdAt: createdIso,
    lastUsedAt: lastUsedIso,
  };
}

export async function syncPasskeyToPostgres(record: UserPasskeyRecord): Promise<boolean> {
  if (!(await ensurePasskeyTableExists())) return false;
  const prisma = getPrismaClient();
  if (!prisma) return false;

  try {
    const transportsJson = JSON.stringify(record.transports ?? []);
    const createdAtDate = new Date(record.createdAt);
    const lastUsedDate = record.lastUsedAt ? new Date(record.lastUsedAt) : null;

    await prisma.$executeRaw`
      INSERT INTO user_passkeys (
        credential_id,
        public_key_base64url,
        counter,
        transports_json,
        device_type,
        backed_up,
        principal_key,
        role,
        account_scope,
        owner_account_id,
        staff_id,
        staff_tenant_id,
        email,
        display_name,
        device_label,
        rp_id,
        created_at,
        last_used_at
      ) VALUES (
        ${record.credentialId},
        ${record.publicKeyBase64Url},
        ${Math.max(0, Math.floor(record.counter))},
        ${transportsJson},
        ${record.deviceType},
        ${Boolean(record.backedUp)},
        ${record.principalKey},
        ${record.role},
        ${record.accountScope},
        ${record.ownerAccountId},
        ${record.staffId ?? null},
        ${record.staffTenantId ?? null},
        ${record.email.trim().toLowerCase()},
        ${record.displayName.slice(0, 150)},
        ${record.deviceLabel.slice(0, 120)},
        ${record.rpId.slice(0, 255)},
        ${Number.isNaN(createdAtDate.getTime()) ? new Date() : createdAtDate},
        ${lastUsedDate && !Number.isNaN(lastUsedDate.getTime()) ? lastUsedDate : null}
      )
      ON CONFLICT (credential_id) DO UPDATE SET
        public_key_base64url = EXCLUDED.public_key_base64url,
        counter = EXCLUDED.counter,
        transports_json = EXCLUDED.transports_json,
        device_type = EXCLUDED.device_type,
        backed_up = EXCLUDED.backed_up,
        display_name = EXCLUDED.display_name,
        device_label = EXCLUDED.device_label,
        last_used_at = EXCLUDED.last_used_at
    `;
    return true;
  } catch {
    return false;
  }
}

export async function deletePasskeyFromPostgres(
  credentialId: string,
  principalKey?: string,
): Promise<boolean> {
  if (!credentialId || !(await ensurePasskeyTableExists())) return false;
  const prisma = getPrismaClient();
  if (!prisma) return false;

  try {
    if (principalKey) {
      await prisma.$executeRaw`
        DELETE FROM user_passkeys
        WHERE credential_id = ${credentialId} AND principal_key = ${principalKey}
      `;
    } else {
      await prisma.$executeRaw`
        DELETE FROM user_passkeys
        WHERE credential_id = ${credentialId}
      `;
    }
    return true;
  } catch {
    return false;
  }
}

export async function bulkDeletePasskeysFromPostgres(credentialIds: string[]): Promise<number> {
  const cleanIds = Array.from(new Set(credentialIds.map((id) => id.trim()).filter(Boolean)));
  if (cleanIds.length === 0 || !(await ensurePasskeyTableExists())) return 0;
  const prisma = getPrismaClient();
  if (!prisma) return 0;

  try {
    const affected = await prisma.$executeRaw`
      DELETE FROM user_passkeys
      WHERE credential_id IN (${Prisma.join(cleanIds)})
    `;
    return Number(affected) || 0;
  } catch {
    return 0;
  }
}

export async function deletePasskeysByEmailFromPostgres(email: string): Promise<number> {
  const norm = email.trim().toLowerCase();
  if (!norm || !(await ensurePasskeyTableExists())) return 0;
  const prisma = getPrismaClient();
  if (!prisma) return 0;

  try {
    const affected = await prisma.$executeRaw`
      DELETE FROM user_passkeys
      WHERE LOWER(email) = ${norm}
    `;
    return Number(affected) || 0;
  } catch {
    return 0;
  }
}

export async function listAllPasskeysFromPostgres(): Promise<UserPasskeyRecord[] | null> {
  if (!(await ensurePasskeyTableExists())) return null;
  const prisma = getPrismaClient();
  if (!prisma) return null;

  try {
    const rows = await prisma.$queryRaw<PasskeyDbRow[]>`
      SELECT
        credential_id,
        public_key_base64url,
        counter,
        transports_json,
        device_type,
        backed_up,
        principal_key,
        role,
        account_scope,
        owner_account_id,
        staff_id,
        staff_tenant_id,
        email,
        display_name,
        device_label,
        rp_id,
        created_at,
        last_used_at
      FROM user_passkeys
      ORDER BY created_at DESC
    `;
    return rows.map(rowToPasskeyRecord);
  } catch {
    return null;
  }
}

/**
 * Hydrates all PostgreSQL passkeys into local `tenantDb` cache so Vercel/Cloud Run cold starts
 * recover every registered Passkey permanently.
 */
export async function hydrateAllPasskeysFromPostgres(
  tenantDb: PartitionedTenantDatabase,
): Promise<{ hydratedCount: number; syncedFromPg: boolean }> {
  const pgRows = await listAllPasskeysFromPostgres();
  if (!pgRows) {
    return { hydratedCount: 0, syncedFromPg: false };
  }
  for (const rec of pgRows) {
    const local = tenantDb.findPasskeyByCredentialId(rec.credentialId);
    if (!local || rec.counter > local.counter || (rec.lastUsedAt && !local.lastUsedAt)) {
      tenantDb.upsertPasskey(rec);
    }
  }
  return { hydratedCount: pgRows.length, syncedFromPg: true };
}

export async function findPasskeyWithPostgresFallback(
  tenantDb: PartitionedTenantDatabase,
  credentialId: string,
): Promise<UserPasskeyRecord | null> {
  const local = tenantDb.findPasskeyByCredentialId(credentialId);
  if (local) return local;

  if (!(await ensurePasskeyTableExists())) return null;
  const prisma = getPrismaClient();
  if (!prisma) return null;

  try {
    const rows = await prisma.$queryRaw<PasskeyDbRow[]>`
      SELECT
        credential_id,
        public_key_base64url,
        counter,
        transports_json,
        device_type,
        backed_up,
        principal_key,
        role,
        account_scope,
        owner_account_id,
        staff_id,
        staff_tenant_id,
        email,
        display_name,
        device_label,
        rp_id,
        created_at,
        last_used_at
      FROM user_passkeys
      WHERE credential_id = ${credentialId}
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    const record = rowToPasskeyRecord(rows[0]);
    tenantDb.upsertPasskey(record);
    return record;
  } catch {
    return null;
  }
}

export async function listPasskeysByPrincipalWithPostgresFallback(
  tenantDb: PartitionedTenantDatabase,
  principalKey: string,
): Promise<UserPasskeyRecord[]> {
  if (await ensurePasskeyTableExists()) {
    const prisma = getPrismaClient();
    if (prisma) {
      try {
        const rows = await prisma.$queryRaw<PasskeyDbRow[]>`
          SELECT
            credential_id,
            public_key_base64url,
            counter,
            transports_json,
            device_type,
            backed_up,
            principal_key,
            role,
            account_scope,
            owner_account_id,
            staff_id,
            staff_tenant_id,
            email,
            display_name,
            device_label,
            rp_id,
            created_at,
            last_used_at
          FROM user_passkeys
          WHERE principal_key = ${principalKey}
          ORDER BY created_at DESC
        `;
        for (const row of rows) {
          const rec = rowToPasskeyRecord(row);
          const local = tenantDb.findPasskeyByCredentialId(rec.credentialId);
          if (!local || rec.counter > local.counter || (rec.lastUsedAt && !local.lastUsedAt)) {
            tenantDb.upsertPasskey(rec);
          }
        }
      } catch {
        // Fallback to local store below
      }
    }
  }
  return tenantDb.listPasskeysByPrincipal(principalKey);
}

export async function syncAllPasskeysToPostgres(
  records: UserPasskeyRecord[],
): Promise<{ synced: number; failed: number }> {
  if (!(await ensurePasskeyTableExists())) {
    return { synced: 0, failed: 0 };
  }
  let synced = 0;
  let failed = 0;
  for (const rec of records) {
    const ok = await syncPasskeyToPostgres(rec);
    if (ok) synced += 1;
    else failed += 1;
  }
  return { synced, failed };
}

export async function countPostgresPasskeysSafe(): Promise<number | null> {
  if (!(await ensurePasskeyTableExists())) return null;
  const prisma = getPrismaClient();
  if (!prisma) return null;
  try {
    const rows = await prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
      SELECT COUNT(*)::bigint AS cnt FROM user_passkeys
    `;
    return rows.length > 0 ? Number(rows[0].cnt) : 0;
  } catch {
    return null;
  }
}
