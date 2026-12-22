/**
 * KasirAkun UMKM — Partitioned Multi-Tenant Database Store & Privacy Isolation Engine
 *
 * Guarantees strict data separation between:
 *  1. DEMO accounts (namespace: `demo`, IDs prefixed `demo-` / `accountScope: 'DEMO'`)
 *  2. REAL production user accounts (namespace: `real`, IDs prefixed `real-` / `accountScope: 'REAL'`)
 *  3. Individual users within each namespace (User A can NEVER read/write User B's tenant records)
 *
 * Uses atomic JSON-file persistence on disk under `.data/db/{demo|real}/` and HMAC-SHA256
 * signed session tokens verified on every API call.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AccountScope,
  AddOnModuleCode,
  ManagedCustomerAccount,
  TenantWorkspaceData,
} from '../../types/domain.ts';
import type { MasterAdminAccountRecord } from '../auth/account-management.ts';
import type { UserPasskeyRecord } from '../auth/passkey-service.ts';
import { getRuntimeSecretHex } from '../security/runtime-secret.ts';
import {
  createDefaultPlatformModuleConfig,
  normalizeFrozenAddOnCodes,
  type PlatformModuleConfig,
} from '../saas/platform-modules.ts';

export function resolveDefaultDataRoot(env: NodeJS.ProcessEnv = process.env): string {
  const custom = (env.KASIRAKUN_DATA_ROOT || '').trim();
  if (custom) {
    return path.resolve(custom);
  }
  const isServerless = Boolean(
    env.VERCEL ||
      env.NOW_REGION ||
      env.AWS_LAMBDA_FUNCTION_NAME ||
      env.LAMBDA_TASK_ROOT
  );
  if (isServerless) {
    return path.join(os.tmpdir(), 'kasirakun-data', 'db');
  }
  return path.resolve(process.cwd(), '.data', 'db');
}

export interface SignedSessionPayload {
  role: 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';
  accountScope: AccountScope;
  ownerAccountId: string;
  email: string;
  allowedTenantIds: string[];
  staffId?: string;
  staffTenantId?: string;
  sessionId?: string;
  issuedAt: number;
}

function getSessionSecret(): string {
  const explicit = (process.env.KASIRAKUN_DB_SESSION_SECRET || '').trim();
  if (explicit && !explicit.includes('REPLACE_WITH_')) {
    return explicit;
  }
  const betterAuthSecret = (process.env.BETTER_AUTH_SECRET || '').trim();
  if (betterAuthSecret && !betterAuthSecret.includes('REPLACE_WITH_')) {
    return crypto
      .createHmac('sha256', betterAuthSecret)
      .update('kasirakun:db-session:v1', 'utf8')
      .digest('hex');
  }
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (
    dbUrl &&
    !dbUrl.includes('USER:PASSWORD') &&
    !dbUrl.includes('YOUR_PASSWORD') &&
    !dbUrl.includes('neondb_owner:PASSWORD@ep-xxx') &&
    !dbUrl.includes('<PASSWORD>')
  ) {
    return crypto
      .createHmac('sha256', dbUrl)
      .update('kasirakun:db-session:v1', 'utf8')
      .digest('hex');
  }
  return getRuntimeSecretHex('db-session-hmac');
}

export function resolveAccountScope(
  customer?: Pick<ManagedCustomerAccount, 'isDemoAccount' | 'accountScope' | 'id'> | null,
  tenantId?: string
): AccountScope {
  if (
    customer?.accountScope === 'DEMO' ||
    customer?.accountScope === 'REAL' ||
    customer?.accountScope === 'SIMULATION'
  ) {
    return customer.accountScope;
  }
  if (customer?.isDemoAccount) return 'DEMO';
  if (customer?.id?.startsWith('cust-sim-') || customer?.id?.startsWith('sim-')) return 'SIMULATION';
  if (tenantId?.startsWith('sim-')) return 'SIMULATION';
  if (customer?.id?.startsWith('cust-demo-') || customer?.id?.startsWith('demo-')) return 'DEMO';
  if (tenantId?.startsWith('demo-')) return 'DEMO';
  return 'REAL';
}

export function normalizeIdSegment(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) {
    throw new Error('Identifier tidak valid untuk partisi database.');
  }
  return cleaned;
}

export function signSessionToken(payload: SignedSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('hex');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SignedSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('hex');
  if (sig.length !== expected.length) return null;
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedSessionPayload;
    if (!parsed || !parsed.role || !parsed.ownerAccountId) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Enforces strict tenant authorization:
 * - MASTER_ADMIN can access any tenant for SaaS management & support impersonation.
 * - CUSTOMER can access ONLY tenants inside their `allowedTenantIds` AND matching their `accountScope`.
 * - STAFF can access ONLY their assigned `staffTenantId`.
 */
export function assertTenantAccess(
  session: SignedSessionPayload,
  targetTenantId: string,
  targetScope?: AccountScope
): boolean {
  if (session.role === 'MASTER_ADMIN') return true;
  if (session.role === 'STAFF') {
    return session.staffTenantId === targetTenantId && (!targetScope || targetScope === session.accountScope);
  }
  if (session.role === 'CUSTOMER') {
    const ownsTenant = session.allowedTenantIds.includes(targetTenantId);
    const scopeMatches = !targetScope || targetScope === session.accountScope;
    return ownsTenant && scopeMatches;
  }
  return false;
}

interface PartitionedDbSnapshot {
  version: number;
  customers: ManagedCustomerAccount[];
}

export class PartitionedTenantDatabase {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    this.rootDir = rootDir || resolveDefaultDataRoot();
    this.ensureDirs();
  }

  private ensureDirs(): void {
    fs.mkdirSync(path.join(this.rootDir, 'demo'), { recursive: true });
    fs.mkdirSync(path.join(this.rootDir, 'real'), { recursive: true });
    fs.mkdirSync(path.join(this.rootDir, 'simulation'), { recursive: true });
  }

  private getCustomersIndexPath(scope: AccountScope): string {
    return path.join(this.rootDir, scope.toLowerCase(), '_customers.json');
  }

  private getTenantFilePath(scope: AccountScope, ownerAccountId: string, tenantId: string): string {
    const safeOwner = normalizeIdSegment(ownerAccountId);
    const safeTenant = normalizeIdSegment(tenantId);
    const dir = path.join(this.rootDir, scope.toLowerCase(), safeOwner);
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, `${safeTenant}.json`);
  }

  private writeJsonAtomic(filePath: string, data: unknown): void {
    const tmp = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    const serialized = JSON.stringify(data, null, 2);
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeFileSync(fd, serialized, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, filePath);
  }

  private readJsonSafe<T>(filePath: string): T | null {
    try {
      if (!fs.existsSync(filePath)) return null;
      const raw = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  /**
   * Seeds initial demo & baseline customers/workspaces once if the DB directory is empty.
   * Strictly separates DEMO records into `.data/db/demo/` and REAL records into `.data/db/real/`.
   */
  public seedIfEmpty(params: {
    initialCustomers: ManagedCustomerAccount[];
    initialWorkspaces: TenantWorkspaceData[];
  }): void {
    const demoIndex = this.readJsonSafe<PartitionedDbSnapshot>(this.getCustomersIndexPath('DEMO'));
    const realIndex = this.readJsonSafe<PartitionedDbSnapshot>(this.getCustomersIndexPath('REAL'));
    if (demoIndex || realIndex) {
      // Additive sync: ensure newly introduced DEMO accounts (e.g., Kost & Agro) and upgraded multi-branch demo data exist
      const existingDemo = demoIndex?.customers ?? [];
      const existingDemoIds = new Set(existingDemo.map((c) => c.id));
      let demoChanged = false;
      const mergedDemo = [...existingDemo];

      for (const rawCust of params.initialCustomers) {
        if (resolveAccountScope(rawCust) !== 'DEMO') continue;
        if (!existingDemoIds.has(rawCust.id)) {
          mergedDemo.push({ ...rawCust, accountScope: 'DEMO', isDemoAccount: true });
          demoChanged = true;
        }
      }
      if (demoChanged) {
        this.writeJsonAtomic(this.getCustomersIndexPath('DEMO'), {
          version: 1,
          customers: mergedDemo,
        });
      }

      for (const ws of params.initialWorkspaces) {
        const owner = mergedDemo.find((c) => c.tenantIds.includes(ws.tenant.id));
        if (!owner) continue;
        const existingWs = this.getWorkspace('DEMO', owner.id, ws.tenant.id);
        if (!existingWs || !existingWs.branches || existingWs.branches.length === 0) {
          this.saveWorkspace('DEMO', owner.id, {
            ...ws,
            tenant: { ...ws.tenant, accountScope: 'DEMO', ownerAccountId: owner.id },
          });
        }
      }
      return;
    }

    const demoCustomers: ManagedCustomerAccount[] = [];
    const realCustomers: ManagedCustomerAccount[] = [];

    for (const rawCust of params.initialCustomers) {
      const scope = resolveAccountScope(rawCust);
      const taggedCust: ManagedCustomerAccount = {
        ...rawCust,
        accountScope: scope,
        isDemoAccount: scope === 'DEMO',
      };
      if (scope === 'DEMO') {
        demoCustomers.push(taggedCust);
      } else {
        realCustomers.push(taggedCust);
      }
    }

    this.writeJsonAtomic(this.getCustomersIndexPath('DEMO'), {
      version: 1,
      customers: demoCustomers,
    });
    this.writeJsonAtomic(this.getCustomersIndexPath('REAL'), {
      version: 1,
      customers: realCustomers,
    });

    const allTaggedCustomers = [...demoCustomers, ...realCustomers];
    for (const ws of params.initialWorkspaces) {
      const owner = allTaggedCustomers.find((c) => c.tenantIds.includes(ws.tenant.id));
      const scope: AccountScope = owner ? resolveAccountScope(owner) : 'DEMO';
      const ownerId = owner ? owner.id : 'demo-shared';
      const taggedWs: TenantWorkspaceData = {
        ...ws,
        tenant: {
          ...ws.tenant,
          accountScope: scope,
          ownerAccountId: ownerId,
        },
      };
      this.saveWorkspace(scope, ownerId, taggedWs);
    }
  }

  public listCustomers(scope?: AccountScope): ManagedCustomerAccount[] {
    if (scope) {
      return this.readJsonSafe<PartitionedDbSnapshot>(this.getCustomersIndexPath(scope))?.customers ?? [];
    }
    return [
      ...this.listCustomers('DEMO'),
      ...this.listCustomers('REAL'),
      ...this.listCustomers('SIMULATION'),
    ];
  }

  public upsertCustomer(customer: ManagedCustomerAccount): ManagedCustomerAccount {
    const scope = resolveAccountScope(customer);
    const tagged: ManagedCustomerAccount = {
      ...customer,
      accountScope: scope,
      isDemoAccount: scope === 'DEMO',
    };
    const existing = this.listCustomers(scope);
    const idx = existing.findIndex((c) => c.id === tagged.id);
    const next = idx >= 0 ? existing.map((c) => (c.id === tagged.id ? tagged : c)) : [tagged, ...existing];
    this.writeJsonAtomic(this.getCustomersIndexPath(scope), {
      version: 1,
      customers: next,
    });
    return tagged;
  }

  public findCustomerByEmail(email: string): ManagedCustomerAccount | null {
    const norm = email.trim().toLowerCase();
    return this.listCustomers().find((c) => c.email.trim().toLowerCase() === norm) ?? null;
  }

  public findCustomerByUsernameOrEmail(identifier: string): ManagedCustomerAccount | null {
    const norm = identifier.trim().toLowerCase().replace(/^@/, '');
    if (!norm) return null;
    const all = this.listCustomers();
    // Exact email or explicit username match first
    const exact = all.find(
      (c) =>
        c.email.trim().toLowerCase() === norm ||
        (c.username && c.username.trim().toLowerCase() === norm),
    );
    if (exact) return exact;
    // Fallback for legacy seeded accounts that don't have an explicit username stored yet
    if (!norm.includes('@')) {
      return (
        all.find(
          (c) =>
            !c.username &&
            c.email.trim().toLowerCase().split('@')[0] === norm,
        ) ?? null
      );
    }
    return null;
  }

  public findCustomerByPhoneAndBusiness(
    phone: string,
    businessName?: string,
  ): Array<{ customer: ManagedCustomerAccount; businessName: string }> {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7) return [];
    const suffix = digits.slice(-8);
    const bizQuery = (businessName || '').trim().toLowerCase();
    const workspaces = this.listAllWorkspaces();
    const wsByTenant = new Map(workspaces.map((w) => [w.tenant.id, w]));

    const hits: Array<{ customer: ManagedCustomerAccount; businessName: string }> = [];
    for (const c of this.listCustomers()) {
      const custDigits = (c.phone || '').replace(/\D/g, '');
      if (!custDigits || !custDigits.endsWith(suffix)) continue;
      const ws = wsByTenant.get(c.primaryTenantId);
      const bName = ws?.tenant.name || c.fullName;
      if (bizQuery && !bName.toLowerCase().includes(bizQuery) && !c.fullName.toLowerCase().includes(bizQuery)) {
        continue;
      }
      hits.push({ customer: c, businessName: bName });
    }
    return hits;
  }

  public isUsernameTaken(username: string, excludeId?: string): boolean {
    const norm = username.trim().toLowerCase().replace(/^@/, '');
    if (!norm) return false;
    const masterHit = this.listMasterAccounts().find(
      (m) => m.id !== excludeId && m.username?.trim().toLowerCase() === norm,
    );
    if (masterHit) return true;
    const custHit = this.listCustomers().find(
      (c) => c.id !== excludeId && c.username?.trim().toLowerCase() === norm,
    );
    if (custHit) return true;
    return false;
  }

  public findCustomerById(customerId: string): ManagedCustomerAccount | null {
    return this.listCustomers().find((c) => c.id === customerId) ?? null;
  }

  public saveWorkspace(
    scope: AccountScope,
    ownerAccountId: string,
    workspace: TenantWorkspaceData
  ): TenantWorkspaceData {
    const tagged: TenantWorkspaceData = {
      ...workspace,
      tenant: {
        ...workspace.tenant,
        accountScope: scope,
        ownerAccountId,
      },
    };
    const filePath = this.getTenantFilePath(scope, ownerAccountId, tagged.tenant.id);
    this.writeJsonAtomic(filePath, tagged);
    return tagged;
  }

  public getWorkspace(
    scope: AccountScope,
    ownerAccountId: string,
    tenantId: string
  ): TenantWorkspaceData | null {
    const filePath = this.getTenantFilePath(scope, ownerAccountId, tenantId);
    return this.readJsonSafe<TenantWorkspaceData>(filePath);
  }

  public listWorkspacesForOwner(scope: AccountScope, ownerAccountId: string): TenantWorkspaceData[] {
    const safeOwner = normalizeIdSegment(ownerAccountId);
    const dir = path.join(this.rootDir, scope.toLowerCase(), safeOwner);
    if (!fs.existsSync(dir)) return [];
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    const result: TenantWorkspaceData[] = [];
    for (const file of files) {
      const parsed = this.readJsonSafe<TenantWorkspaceData>(path.join(dir, file));
      if (parsed && parsed.tenant?.id) {
        result.push(parsed);
      }
    }
    return result;
  }

  public listAllWorkspaces(scope?: AccountScope): TenantWorkspaceData[] {
    const scopes: AccountScope[] = scope ? [scope] : ['DEMO', 'REAL', 'SIMULATION'];
    const result: TenantWorkspaceData[] = [];
    for (const sc of scopes) {
      const scopeDir = path.join(this.rootDir, sc.toLowerCase());
      if (!fs.existsSync(scopeDir)) continue;
      for (const entry of fs.readdirSync(scopeDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        result.push(...this.listWorkspacesForOwner(sc, entry.name));
      }
    }
    return result;
  }

  public findWorkspaceByTenantId(tenantId: string): {
    scope: AccountScope;
    ownerAccountId: string;
    workspace: TenantWorkspaceData;
  } | null {
    for (const sc of ['DEMO', 'REAL', 'SIMULATION'] as const) {
      const scopeDir = path.join(this.rootDir, sc.toLowerCase());
      if (!fs.existsSync(scopeDir)) continue;
      for (const entry of fs.readdirSync(scopeDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const candidate = this.getWorkspace(sc, entry.name, tenantId);
        if (candidate) {
          return {
            scope: sc,
            ownerAccountId: entry.name,
            workspace: candidate,
          };
        }
      }
    }
    return null;
  }

  public findStaffLogin(identifier: string, password: string): {
    scope: AccountScope;
    ownerAccountId: string;
    workspace: TenantWorkspaceData;
    staff: NonNullable<TenantWorkspaceData['staffAccounts']>[number];
    ownerAccount: ManagedCustomerAccount | null;
  } | null {
    const norm = identifier.trim().toLowerCase().replace(/^@/, '');
    for (const sc of ['DEMO', 'REAL', 'SIMULATION'] as const) {
      const scopeDir = path.join(this.rootDir, sc.toLowerCase());
      if (!fs.existsSync(scopeDir)) continue;
      for (const entry of fs.readdirSync(scopeDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const ownerWorkspaces = this.listWorkspacesForOwner(sc, entry.name);
        for (const ws of ownerWorkspaces) {
          const staff = (ws.staffAccounts ?? []).find(
            (s) =>
              (s.email.trim().toLowerCase() === norm ||
                (s.username && s.username.trim().toLowerCase() === norm)) &&
              s.password !== '••••••••' &&
              s.password === password,
          );
          if (staff) {
            const ownerAccount = this.findCustomerById(entry.name);
            return {
              scope: sc,
              ownerAccountId: entry.name,
              workspace: ws,
              staff,
              ownerAccount,
            };
          }
        }
      }
    }
    return null;
  }

  public async findStaffLoginAsync(identifier: string, password: string): Promise<{
    scope: AccountScope;
    ownerAccountId: string;
    workspace: TenantWorkspaceData;
    staff: NonNullable<TenantWorkspaceData['staffAccounts']>[number];
    ownerAccount: ManagedCustomerAccount | null;
    upgradedPasswordHash?: boolean;
  } | null> {
    const { verifyStaffAccountPassword } = await import('../auth/staff-password.ts');
    const { hashAccountPassword } = await import('../auth/account-management.ts');
    const norm = identifier.trim().toLowerCase().replace(/^@/, '');
    if (!norm || !password) return null;

    for (const sc of ['DEMO', 'REAL', 'SIMULATION'] as const) {
      const scopeDir = path.join(this.rootDir, sc.toLowerCase());
      if (!fs.existsSync(scopeDir)) continue;
      for (const entry of fs.readdirSync(scopeDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const ownerWorkspaces = this.listWorkspacesForOwner(sc, entry.name);
        for (const ws of ownerWorkspaces) {
          const candidate = (ws.staffAccounts ?? []).find(
            (s) =>
              s.email.trim().toLowerCase() === norm ||
              (s.username && s.username.trim().toLowerCase() === norm),
          );
          if (!candidate) continue;

          const check = await verifyStaffAccountPassword(password, candidate);
          if (!check.valid) continue;

          let finalWorkspace = ws;
          let finalStaff = candidate;
          if (check.needsRehash) {
            const hashed = await hashAccountPassword(password);
            finalStaff = {
              ...candidate,
              password: '••••••••',
              passwordHash: hashed,
            };
            finalWorkspace = {
              ...ws,
              staffAccounts: (ws.staffAccounts ?? []).map((s) =>
                s.id === candidate.id ? finalStaff : s,
              ),
            };
            this.saveWorkspace(sc, entry.name, finalWorkspace);
          }

          const ownerAccount = this.findCustomerById(entry.name);
          return {
            scope: sc,
            ownerAccountId: entry.name,
            workspace: finalWorkspace,
            staff: finalStaff,
            ownerAccount,
            upgradedPasswordHash: check.needsRehash,
          };
        }
      }
    }
    return null;
  }

  public findWorkspaceBySlug(slug: string): TenantWorkspaceData | null {
    return this.listAllWorkspaces().find((w) => w.tenant.slug === slug) ?? null;
  }

  public deleteCustomer(customerId: string): boolean {
    let deleted = false;
    for (const sc of ['DEMO', 'REAL', 'SIMULATION'] as const) {
      const existing = this.listCustomers(sc);
      const target = existing.find((c) => c.id === customerId);
      if (!target) continue;
      const next = existing.filter((c) => c.id !== customerId);
      this.writeJsonAtomic(this.getCustomersIndexPath(sc), {
        version: 1,
        customers: next,
      });
      const safeOwner = normalizeIdSegment(customerId);
      const ownerDir = path.join(this.rootDir, sc.toLowerCase(), safeOwner);
      if (fs.existsSync(ownerDir)) {
        fs.rmSync(ownerDir, { recursive: true, force: true });
      }
      deleted = true;
    }
    return deleted;
  }

  public deleteWorkspace(scope: AccountScope, ownerAccountId: string, tenantId: string): boolean {
    const filePath = this.getTenantFilePath(scope, ownerAccountId, tenantId);
    if (!fs.existsSync(filePath)) return false;
    fs.unlinkSync(filePath);
    return true;
  }

  public findStaffByEmail(identifier: string): {
    scope: AccountScope;
    ownerAccountId: string;
    workspace: TenantWorkspaceData;
    staff: NonNullable<TenantWorkspaceData['staffAccounts']>[number];
    ownerAccount: ManagedCustomerAccount | null;
  } | null {
    const norm = identifier.trim().toLowerCase().replace(/^@/, '');
    for (const sc of ['DEMO', 'REAL', 'SIMULATION'] as const) {
      const scopeDir = path.join(this.rootDir, sc.toLowerCase());
      if (!fs.existsSync(scopeDir)) continue;
      for (const entry of fs.readdirSync(scopeDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const ownerWorkspaces = this.listWorkspacesForOwner(sc, entry.name);
        for (const ws of ownerWorkspaces) {
          const staff = (ws.staffAccounts ?? []).find(
            (s) =>
              s.email.trim().toLowerCase() === norm ||
              (s.username && s.username.trim().toLowerCase() === norm),
          );
          if (staff) {
            const ownerAccount = this.findCustomerById(entry.name);
            return {
              scope: sc,
              ownerAccountId: entry.name,
              workspace: ws,
              staff,
              ownerAccount,
            };
          }
        }
      }
    }
    return null;
  }

  private getMasterAccountsPath(): string {
    return path.join(this.rootDir, '_master_accounts.json');
  }

  public listMasterAccounts(): MasterAdminAccountRecord[] {
    const data = this.readJsonSafe<{ version: number; accounts: MasterAdminAccountRecord[] }>(
      this.getMasterAccountsPath()
    );
    return data?.accounts ?? [];
  }

  public saveMasterAccounts(accounts: MasterAdminAccountRecord[]): void {
    this.writeJsonAtomic(this.getMasterAccountsPath(), {
      version: 1,
      accounts,
    });
  }

  public findMasterAccountByEmail(email: string): MasterAdminAccountRecord | null {
    const norm = email.trim().toLowerCase();
    return this.listMasterAccounts().find((m) => m.email.trim().toLowerCase() === norm) ?? null;
  }

  public findMasterAccountByUsernameOrEmail(identifier: string): MasterAdminAccountRecord | null {
    const norm = identifier.trim().toLowerCase().replace(/^@/, '');
    if (!norm) return null;
    const all = this.listMasterAccounts();
    const exact = all.find(
      (m) =>
        m.email.trim().toLowerCase() === norm ||
        (m.username && m.username.trim().toLowerCase() === norm),
    );
    if (exact) return exact;
    if (!norm.includes('@')) {
      return (
        all.find(
          (m) =>
            !m.username &&
            m.email.trim().toLowerCase().split('@')[0] === norm,
        ) ?? null
      );
    }
    return null;
  }

  public findMasterAccountById(id: string): MasterAdminAccountRecord | null {
    return this.listMasterAccounts().find((m) => m.id === id) ?? null;
  }

  public upsertMasterAccount(account: MasterAdminAccountRecord): MasterAdminAccountRecord {
    const existing = this.listMasterAccounts();
    const idx = existing.findIndex((m) => m.id === account.id);
    const next = idx >= 0 ? existing.map((m) => (m.id === account.id ? account : m)) : [account, ...existing];
    this.saveMasterAccounts(next);
    return account;
  }

  public deleteMasterAccount(id: string): boolean {
    const existing = this.listMasterAccounts();
    const next = existing.filter((m) => m.id !== id);
    if (next.length === existing.length) return false;
    this.saveMasterAccounts(next);
    return true;
  }

  // ==================== WEBAUTHN / PASSKEY CREDENTIALS STORE ====================

  private getPasskeysPath(): string {
    return path.join(this.rootDir, '_passkeys.json');
  }

  public listAllPasskeys(): UserPasskeyRecord[] {
    const data = this.readJsonSafe<{ version: number; passkeys: UserPasskeyRecord[] }>(
      this.getPasskeysPath(),
    );
    return data?.passkeys ?? [];
  }

  private saveAllPasskeys(passkeys: UserPasskeyRecord[]): void {
    this.writeJsonAtomic(this.getPasskeysPath(), {
      version: 1,
      passkeys,
    });
  }

  public listPasskeysByPrincipal(principalKey: string): UserPasskeyRecord[] {
    return this.listAllPasskeys().filter((p) => p.principalKey === principalKey);
  }

  public findPasskeyByCredentialId(credentialId: string): UserPasskeyRecord | null {
    if (!credentialId) return null;
    return this.listAllPasskeys().find((p) => p.credentialId === credentialId) ?? null;
  }

  public upsertPasskey(record: UserPasskeyRecord): UserPasskeyRecord {
    const existing = this.listAllPasskeys();
    const idx = existing.findIndex((p) => p.credentialId === record.credentialId);
    const next =
      idx >= 0
        ? existing.map((p) => (p.credentialId === record.credentialId ? record : p))
        : [record, ...existing];
    this.saveAllPasskeys(next);
    return record;
  }

  public deletePasskeyForPrincipal(credentialId: string, principalKey: string): boolean {
    const existing = this.listAllPasskeys();
    const next = existing.filter(
      (p) => !(p.credentialId === credentialId && p.principalKey === principalKey),
    );
    if (next.length === existing.length) return false;
    this.saveAllPasskeys(next);
    return true;
  }

  public deleteAllPasskeysForPrincipal(principalKey: string): number {
    const existing = this.listAllPasskeys();
    const next = existing.filter((p) => p.principalKey !== principalKey);
    const removed = existing.length - next.length;
    if (removed > 0) {
      this.saveAllPasskeys(next);
    }
    return removed;
  }

  public deletePasskeysByCredentialIds(credentialIds: string[]): number {
    const idSet = new Set(credentialIds.map((id) => id.trim()).filter(Boolean));
    if (idSet.size === 0) return 0;
    const existing = this.listAllPasskeys();
    const next = existing.filter((p) => !idSet.has(p.credentialId));
    const removed = existing.length - next.length;
    if (removed > 0) {
      this.saveAllPasskeys(next);
    }
    return removed;
  }

  public deletePasskeysByEmail(email: string): number {
    const norm = email.trim().toLowerCase();
    if (!norm) return 0;
    const existing = this.listAllPasskeys();
    const next = existing.filter((p) => p.email.trim().toLowerCase() !== norm);
    const removed = existing.length - next.length;
    if (removed > 0) {
      this.saveAllPasskeys(next);
    }
    return removed;
  }

  // ==================== ACID IDEMPOTENCY RECORDS STORE ====================

  private getIdempotencyPath(): string {
    return path.join(this.rootDir, '_idempotency.json');
  }

  private listAllIdempotencyRecords(): LocalIdempotencyRecord[] {
    const data = this.readJsonSafe<{ version: number; records: LocalIdempotencyRecord[] }>(
      this.getIdempotencyPath(),
    );
    return data?.records ?? [];
  }

  public getIdempotencyRecord(
    tenantId: string,
    idempotencyKey: string,
  ): LocalIdempotencyRecord | null {
    const nowMs = Date.now();
    const rec =
      this.listAllIdempotencyRecords().find(
        (r) =>
          r.tenantId === tenantId &&
          r.idempotencyKey === idempotencyKey &&
          new Date(r.expiresAt).getTime() > nowMs,
      ) ?? null;
    return rec;
  }

  public saveIdempotencyRecord(record: LocalIdempotencyRecord): void {
    const nowMs = Date.now();
    const existing = this.listAllIdempotencyRecords().filter(
      (r) =>
        new Date(r.expiresAt).getTime() > nowMs &&
        !(r.tenantId === record.tenantId && r.idempotencyKey === record.idempotencyKey),
    );
    // Cap retained entries to prevent unbounded file growth while keeping recent 24h transactions
    const next = [record, ...existing].slice(0, 2000);
    this.writeJsonAtomic(this.getIdempotencyPath(), {
      version: 1,
      records: next,
    });
  }

  // ==================== PLATFORM GLOBAL MODULE VISIBILITY ====================

  private getPlatformModulesPath(): string {
    return path.join(this.rootDir, '_platform-modules.json');
  }

  public getPlatformModuleConfig(): PlatformModuleConfig {
    const stored = this.readJsonSafe<PlatformModuleConfig>(this.getPlatformModulesPath());
    if (!stored || !Array.isArray(stored.frozenAddOnCodes)) {
      return createDefaultPlatformModuleConfig();
    }
    return {
      frozenAddOnCodes: normalizeFrozenAddOnCodes(stored.frozenAddOnCodes, false),
      updatedAt: stored.updatedAt || new Date().toISOString(),
      updatedBy: stored.updatedBy,
      note: stored.note,
    };
  }

  public savePlatformModuleConfig(input: {
    frozenAddOnCodes: AddOnModuleCode[];
    updatedBy?: string;
    note?: string;
  }): PlatformModuleConfig {
    const next: PlatformModuleConfig = {
      frozenAddOnCodes: normalizeFrozenAddOnCodes(input.frozenAddOnCodes, false),
      updatedAt: new Date().toISOString(),
      updatedBy: input.updatedBy?.trim() || 'Master Admin',
      note: input.note?.trim() || undefined,
    };
    this.writeJsonAtomic(this.getPlatformModulesPath(), next);
    return next;
  }
}

export interface LocalIdempotencyRecord {
  tenantId: string;
  idempotencyKey: string;
  requestHash: string;
  responseStatus: number;
  workspaceVersion: number;
  createdAt: string;
  expiresAt: string;
}


