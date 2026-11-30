import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import {
  PasskeyChallengeStore,
  buildPasskeyPrincipalKey,
  deriveWebAuthnUserId,
  isPasskeyAllowedForLoginTab,
  resolveRequestWebAuthnOriginAndRpId,
  sanitizePasskeyDeviceLabel,
  type UserPasskeyRecord,
} from './passkey-service.ts';
import {
  PartitionedTenantDatabase,
  signSessionToken,
  verifySessionToken,
  type SignedSessionPayload,
} from '../db/tenant-db.ts';
import { mountPasskeyRoutes } from '../../server/passkey-routes.ts';
import { mountMasterAccountsRoutes } from '../../server/master-accounts-routes.ts';
import type { ManagedCustomerAccount, TenantWorkspaceData } from '../../types/domain.ts';

function createTempDb(): { db: PartitionedTenantDatabase; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-passkey-test-'));
  const db = new PartitionedTenantDatabase(dir);
  return { db, dir };
}

function makeDummyPasskey(overrides: Partial<UserPasskeyRecord> = {}): UserPasskeyRecord {
  return {
    credentialId: 'cred-owner-1',
    publicKeyBase64Url: Buffer.from('dummy-public-key-bytes').toString('base64url'),
    counter: 0,
    transports: ['internal'],
    deviceType: 'singleDevice',
    backedUp: false,
    principalKey: 'CUSTOMER:REAL:cust-1',
    role: 'CUSTOMER',
    accountScope: 'REAL',
    ownerAccountId: 'cust-1',
    email: 'pemilik@warung.id',
    displayName: 'Budi Santoso',
    deviceLabel: 'HP Kasir Utama',
    rpId: 'localhost',
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    ...overrides,
  };
}

describe('Passkey Identity & Anti-Collision Service', () => {
  it('generates globally unique principal keys and 32-byte collision-free user handles across roles on shared devices', () => {
    const ownerKey = buildPasskeyPrincipalKey({
      role: 'CUSTOMER',
      accountScope: 'REAL',
      ownerAccountId: 'owner-1',
    });
    const demoOwnerKey = buildPasskeyPrincipalKey({
      role: 'CUSTOMER',
      accountScope: 'DEMO',
      ownerAccountId: 'owner-1',
    });
    const staff1Key = buildPasskeyPrincipalKey({
      role: 'STAFF',
      accountScope: 'REAL',
      ownerAccountId: 'owner-1',
      staffId: 'staff-shift-1',
    });
    const staff2Key = buildPasskeyPrincipalKey({
      role: 'STAFF',
      accountScope: 'REAL',
      ownerAccountId: 'owner-1',
      staffId: 'staff-shift-2',
    });
    const masterKey = buildPasskeyPrincipalKey({
      role: 'MASTER_ADMIN',
      accountScope: 'REAL',
      ownerAccountId: 'owner-1',
    });

    const keys = [ownerKey, demoOwnerKey, staff1Key, staff2Key, masterKey];
    assert.equal(new Set(keys).size, keys.length);

    const handles = keys.map((k) => Buffer.from(deriveWebAuthnUserId(k)).toString('hex'));
    assert.equal(new Set(handles).size, keys.length);
    for (const k of keys) {
      const uid = deriveWebAuthnUserId(k);
      assert.equal(uid.byteLength, 32);
    }
  });

  it('resolves rpID and expectedOrigins strictly from trusted host headers and rejects foreign Origin injection', () => {
    const prod = resolveRequestWebAuthnOriginAndRpId({
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'kasirakun.vercel.app',
      origin: 'https://evil-phishing.example',
    });
    assert.equal(prod.rpID, 'kasirakun.vercel.app');
    assert.deepEqual(prod.expectedOrigins, ['https://kasirakun.vercel.app']);

    const local = resolveRequestWebAuthnOriginAndRpId({
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
    });
    assert.equal(local.rpID, 'localhost');
    assert.ok(local.expectedOrigins.includes('http://localhost:3000'));
  });

  it('enforces role-tab login boundaries between MASTER and CUSTOMER/STAFF tabs', () => {
    assert.equal(isPasskeyAllowedForLoginTab('MASTER_ADMIN', 'MASTER').allowed, true);
    assert.equal(isPasskeyAllowedForLoginTab('MASTER_ADMIN', 'CUSTOMER').allowed, false);
    assert.equal(isPasskeyAllowedForLoginTab('CUSTOMER', 'CUSTOMER').allowed, true);
    assert.equal(isPasskeyAllowedForLoginTab('STAFF', 'CUSTOMER').allowed, true);
    assert.equal(isPasskeyAllowedForLoginTab('CUSTOMER', 'MASTER').allowed, false);
    assert.equal(isPasskeyAllowedForLoginTab('STAFF', 'MASTER').allowed, false);
  });

  it('enforces single-use atomic challenge consumption and TTL expiration', () => {
    const store = new PasskeyChallengeStore(5000);
    const issued = store.issue({
      challenge: 'abc-challenge-1',
      purpose: 'LOGIN',
      rpId: 'localhost',
      expectedOrigins: ['http://localhost:3000'],
      nowMs: 1000,
    });

    const first = store.consume(issued.challengeId, 'LOGIN', 2000);
    assert.ok(first);
    assert.equal(first.challenge, 'abc-challenge-1');

    // Second attempt must fail (replay blocked)
    const replay = store.consume(issued.challengeId, 'LOGIN', 2001);
    assert.equal(replay, null);

    // Expired challenge must fail
    const expiring = store.issue({
      challenge: 'exp-challenge',
      purpose: 'REGISTER',
      rpId: 'localhost',
      expectedOrigins: ['http://localhost:3000'],
      principalKey: 'CUSTOMER:REAL:c1',
      nowMs: 1000,
    });
    assert.equal(store.consume(expiring.challengeId, 'REGISTER', 7000), null);

    // Purpose mismatch must fail and consume
    const wrongPurpose = store.issue({
      challenge: 'purpose-challenge',
      purpose: 'REGISTER',
      rpId: 'localhost',
      expectedOrigins: ['http://localhost:3000'],
      nowMs: 1000,
    });
    assert.equal(store.consume(wrongPurpose.challengeId, 'LOGIN', 1500), null);
    assert.equal(store.consume(wrongPurpose.challengeId, 'REGISTER', 1501), null);
  });

  it('sanitizes device labels and derives readable fallback from User-Agent', () => {
    assert.equal(sanitizePasskeyDeviceLabel('  <b>HP Kasir 1</b>  '), 'bHP Kasir 1/b');
    assert.equal(
      sanitizePasskeyDeviceLabel('', 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0'),
      'HP Android · Chrome',
    );
  });

  it('isolates passkey storage per principal in PartitionedTenantDatabase', () => {
    const { db, dir } = createTempDb();
    try {
      const ownerRec = makeDummyPasskey({
        credentialId: 'cred-owner',
        principalKey: 'CUSTOMER:REAL:owner-1',
      });
      const staffRec = makeDummyPasskey({
        credentialId: 'cred-staff',
        principalKey: 'STAFF:REAL:owner-1:staff-1',
        role: 'STAFF',
        staffId: 'staff-1',
        email: 'kasir@warung.id',
      });
      db.upsertPasskey(ownerRec);
      db.upsertPasskey(staffRec);

      assert.equal(db.listPasskeysByPrincipal('CUSTOMER:REAL:owner-1').length, 1);
      assert.equal(db.listPasskeysByPrincipal('STAFF:REAL:owner-1:staff-1').length, 1);

      // Staff cannot revoke Owner's passkey
      assert.equal(db.deletePasskeyForPrincipal('cred-owner', 'STAFF:REAL:owner-1:staff-1'), false);
      assert.ok(db.findPasskeyByCredentialId('cred-owner'));

      // Owner can revoke their own passkey
      assert.equal(db.deletePasskeyForPrincipal('cred-owner', 'CUSTOMER:REAL:owner-1'), true);
      assert.equal(db.findPasskeyByCredentialId('cred-owner'), null);
      assert.ok(db.findPasskeyByCredentialId('cred-staff'));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Passkey HTTP API Routes Security & Ownership', () => {
  it('enforces authentication, per-principal revocation ownership, discoverable login options, and single-use challenges', async () => {
    const { db, dir } = createTempDb();
    const customer = {
      id: 'cust-1',
      accountScope: 'REAL',
      isDemoAccount: false,
      fullName: 'Budi Pemilik',
      email: 'budi@warung.id',
      phone: '081234567890',
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      activeAddOns: [],
      activeModules: ['POS_BASIC'],
      primaryTenantId: 'tenant-1',
      tenantIds: ['tenant-1'],
      createdAt: new Date().toISOString(),
    } as unknown as ManagedCustomerAccount;
    db.upsertCustomer(customer);

    const workspace = {
      tenant: {
        id: 'tenant-1',
        name: 'Warung Budi',
        slug: 'warung-budi',
        vertical: 'WARUNG_SEMBAKO',
        accountScope: 'REAL',
        ownerAccountId: 'cust-1',
      },
      staffAccounts: [
        {
          id: 'staff-1',
          fullName: 'Siti Kasir',
          email: 'siti@warung.id',
          password: 'secret',
          roleTitle: 'Kasir Shift 1',
          permissions: ['POS_CHECKOUT'],
          isActive: true,
        },
      ],
    } as unknown as TenantWorkspaceData;
    db.saveWorkspace('REAL', 'cust-1', workspace);

    db.upsertPasskey(
      makeDummyPasskey({
        credentialId: 'cred-budi-1',
        principalKey: 'CUSTOMER:REAL:cust-1',
        ownerAccountId: 'cust-1',
        email: 'budi@warung.id',
      }),
    );

    const app = express();
    app.use(express.json());
    const extractSession = (req: express.Request): SignedSessionPayload | null => {
      const auth = req.headers.authorization || '';
      if (!auth.startsWith('Bearer ')) return null;
      return verifySessionToken(auth.slice(7).trim());
    };
    mountPasskeyRoutes(app, { tenantDb: db, extractSessionFromRequest: extractSession });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      // 1. Unauthenticated access must fail with 401
      const unauthList = await fetch(`${baseUrl}/api/auth/passkey/list`);
      assert.equal(unauthList.status, 401);

      const unauthReg = await fetch(`${baseUrl}/api/auth/passkey/register/options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(unauthReg.status, 401);

      // 2. Authenticated Owner & Staff get distinct registration options with residentKey required
      const ownerToken = signSessionToken({
        role: 'CUSTOMER',
        accountScope: 'REAL',
        ownerAccountId: 'cust-1',
        email: 'budi@warung.id',
        allowedTenantIds: ['tenant-1'],
        issuedAt: Date.now(),
      });
      const staffToken = signSessionToken({
        role: 'STAFF',
        accountScope: 'REAL',
        ownerAccountId: 'cust-1',
        email: 'siti@warung.id',
        allowedTenantIds: ['tenant-1'],
        staffId: 'staff-1',
        staffTenantId: 'tenant-1',
        issuedAt: Date.now(),
      });

      const ownerOptRes = await fetch(`${baseUrl}/api/auth/passkey/register/options`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${ownerToken}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(ownerOptRes.status, 200);
      const ownerOpt = (await ownerOptRes.json()) as {
        challengeId: string;
        options: {
          user: { id: string; name: string };
          authenticatorSelection: { residentKey: string };
          excludeCredentials: Array<{ id: string }>;
        };
      };
      assert.equal(ownerOpt.options.authenticatorSelection.residentKey, 'required');
      assert.equal(ownerOpt.options.excludeCredentials[0]?.id, 'cred-budi-1');

      const staffOptRes = await fetch(`${baseUrl}/api/auth/passkey/register/options`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${staffToken}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(staffOptRes.status, 200);
      const staffOpt = (await staffOptRes.json()) as {
        options: { user: { id: string } };
      };
      assert.notEqual(ownerOpt.options.user.id, staffOpt.options.user.id);

      // 3. Cross-principal revocation must fail with 404
      const crossDel = await fetch(`${baseUrl}/api/auth/passkey/cred-budi-1`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      assert.equal(crossDel.status, 404);

      // 4. Discoverable login options work with empty identifier
      const loginOptRes = await fetch(`${baseUrl}/api/auth/passkey/login/options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetTab: 'CUSTOMER' }),
      });
      assert.equal(loginOptRes.status, 200);
      const loginOpt = (await loginOptRes.json()) as {
        challengeId: string;
        options: { allowCredentials?: unknown[] };
      };
      assert.ok(loginOpt.challengeId);
      assert.equal(loginOpt.options.allowCredentials?.length ?? 0, 0);

      // 5. Login verify with unknown credential consumes challenge and returns 401; replay returns 400
      const unknownCredRes = await fetch(`${baseUrl}/api/auth/passkey/login/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: loginOpt.challengeId,
          targetTab: 'CUSTOMER',
          response: { id: 'non-existent-cred' },
        }),
      });
      assert.equal(unknownCredRes.status, 401);

      const replayRes = await fetch(`${baseUrl}/api/auth/passkey/login/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: loginOpt.challengeId,
          targetTab: 'CUSTOMER',
          response: { id: 'cred-budi-1' },
        }),
      });
      assert.equal(replayRes.status, 400);

      // 6. Owner can delete their own passkey
      const ownerDel = await fetch(`${baseUrl}/api/auth/passkey/cred-budi-1`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      assert.equal(ownerDel.status, 200);
      const delJson = (await ownerDel.json()) as { ok: boolean; passkeys: unknown[] };
      assert.equal(delJson.ok, true);
      assert.equal(delJson.passkeys.length, 0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces allowPasskeyLogin policy and supports Master Admin bulk delete for Passkeys and Accounts', async () => {
    const { db, dir } = createTempDb();

    const realCust = {
      id: 'cust-real-1',
      accountScope: 'REAL',
      isDemoAccount: false,
      fullName: 'Rina Real',
      email: 'rina@usaha.id',
      phone: '081234567891',
      status: 'ACTIVE',
      allowGoogleLogin: true,
      allowPasswordLogin: true,
      allowPasskeyLogin: false,
      billingCycle: 'MONTHLY',
      activeAddOns: [],
      activeModules: ['POS_BASIC'],
      primaryTenantId: 'tenant-real-1',
      tenantIds: ['tenant-real-1'],
      createdAt: new Date().toISOString(),
    } as unknown as ManagedCustomerAccount;

    const demoCust1 = {
      id: 'cust-demo-1',
      accountScope: 'DEMO',
      isDemoAccount: true,
      fullName: 'Demo Warung 1',
      email: 'demo1@kasirakun.id',
      phone: '081200000001',
      status: 'TRIAL',
      allowGoogleLogin: true,
      allowPasswordLogin: true,
      allowPasskeyLogin: true,
      billingCycle: 'MONTHLY',
      activeAddOns: [],
      activeModules: ['POS_BASIC'],
      primaryTenantId: 'tenant-demo-1',
      tenantIds: ['tenant-demo-1'],
      createdAt: new Date().toISOString(),
    } as unknown as ManagedCustomerAccount;

    const demoCust2 = {
      id: 'cust-demo-2',
      accountScope: 'DEMO',
      isDemoAccount: true,
      fullName: 'Demo Warung 2',
      email: 'demo2@kasirakun.id',
      phone: '081200000002',
      status: 'TRIAL',
      allowGoogleLogin: true,
      allowPasswordLogin: true,
      allowPasskeyLogin: true,
      billingCycle: 'MONTHLY',
      activeAddOns: [],
      activeModules: ['POS_BASIC'],
      primaryTenantId: 'tenant-demo-2',
      tenantIds: ['tenant-demo-2'],
      createdAt: new Date().toISOString(),
    } as unknown as ManagedCustomerAccount;

    db.upsertCustomer(realCust);
    db.upsertCustomer(demoCust1);
    db.upsertCustomer(demoCust2);

    db.upsertPasskey(
      makeDummyPasskey({
        credentialId: 'cred-demo-1',
        principalKey: 'CUSTOMER:DEMO:cust-demo-1',
        accountScope: 'DEMO',
        ownerAccountId: 'cust-demo-1',
        email: 'demo1@kasirakun.id',
        displayName: 'Demo Warung 1',
      }),
    );
    db.upsertPasskey(
      makeDummyPasskey({
        credentialId: 'cred-demo-2',
        principalKey: 'CUSTOMER:DEMO:cust-demo-2',
        accountScope: 'DEMO',
        ownerAccountId: 'cust-demo-2',
        email: 'demo2@kasirakun.id',
        displayName: 'Demo Warung 2',
      }),
    );
    db.upsertPasskey(
      makeDummyPasskey({
        credentialId: 'cred-real-1',
        principalKey: 'CUSTOMER:REAL:cust-real-1',
        accountScope: 'REAL',
        ownerAccountId: 'cust-real-1',
        email: 'rina@usaha.id',
        displayName: 'Rina Real',
      }),
    );

    const app = express();
    app.use(express.json());
    const extractSession = (req: express.Request): SignedSessionPayload | null => {
      const auth = req.headers.authorization || '';
      if (!auth.startsWith('Bearer ')) return null;
      return verifySessionToken(auth.slice(7).trim());
    };
    mountPasskeyRoutes(app, { tenantDb: db, extractSessionFromRequest: extractSession });
    mountMasterAccountsRoutes(app, { tenantDb: db, extractSessionFromRequest: extractSession });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const realToken = signSessionToken({
        role: 'CUSTOMER',
        accountScope: 'REAL',
        ownerAccountId: 'cust-real-1',
        email: 'rina@usaha.id',
        allowedTenantIds: ['tenant-real-1'],
        issuedAt: Date.now(),
      });
      const masterToken = signSessionToken({
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        ownerAccountId: 'master-owner-1',
        email: 'master@kasirakun.id',
        allowedTenantIds: ['*'],
        issuedAt: Date.now(),
      });

      // 1. Account with allowPasskeyLogin: false is blocked from registering new Passkeys
      const blockedReg = await fetch(`${baseUrl}/api/auth/passkey/register/options`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${realToken}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(blockedReg.status, 403);

      const listWithPolicy = await fetch(`${baseUrl}/api/auth/passkey/list`, {
        headers: { Authorization: `Bearer ${realToken}` },
      });
      assert.equal(listWithPolicy.status, 200);
      const listJson = (await listWithPolicy.json()) as { allowPasskeyLogin: boolean };
      assert.equal(listJson.allowPasskeyLogin, false);

      // 2. Non-master cannot call Master Passkey endpoints
      const forbiddenMaster = await fetch(`${baseUrl}/api/master/passkeys`, {
        headers: { Authorization: `Bearer ${realToken}` },
      });
      assert.equal(forbiddenMaster.status, 403);

      // 3. Master Admin lists all 3 passkeys
      const masterListRes = await fetch(`${baseUrl}/api/master/passkeys`, {
        headers: { Authorization: `Bearer ${masterToken}` },
      });
      assert.equal(masterListRes.status, 200);
      const masterListJson = (await masterListRes.json()) as { passkeys: Array<{ credentialId: string }> };
      assert.equal(masterListJson.passkeys.length, 3);

      // 4. Master Admin bulk-deletes DEMO passkeys while keeping REAL passkey intact
      const bulkDemoPasskeys = await fetch(`${baseUrl}/api/master/passkeys/bulk-delete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${masterToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'DEMO' }),
      });
      assert.equal(bulkDemoPasskeys.status, 200);
      const bulkDemoJson = (await bulkDemoPasskeys.json()) as {
        ok: boolean;
        deletedCount: number;
        passkeys: Array<{ credentialId: string }>;
      };
      assert.equal(bulkDemoJson.ok, true);
      assert.equal(bulkDemoJson.deletedCount, 2);
      assert.equal(bulkDemoJson.passkeys.length, 1);
      assert.equal(bulkDemoJson.passkeys[0]?.credentialId, 'cred-real-1');

      // 5. Re-add a passkey on demoCust1 and bulk-delete demo accounts -> cascades passkey deletion
      db.upsertPasskey(
        makeDummyPasskey({
          credentialId: 'cred-demo-cascade',
          principalKey: 'CUSTOMER:DEMO:cust-demo-1',
          accountScope: 'DEMO',
          ownerAccountId: 'cust-demo-1',
          email: 'demo1@kasirakun.id',
        }),
      );
      const bulkDelAcc = await fetch(`${baseUrl}/api/master/accounts/bulk-delete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${masterToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targets: [
            { accountType: 'DEMO', id: 'cust-demo-1' },
            { accountType: 'DEMO', id: 'cust-demo-2' },
          ],
        }),
      });
      assert.equal(bulkDelAcc.status, 200);
      const bulkAccJson = (await bulkDelAcc.json()) as {
        ok: boolean;
        deletedAccounts: number;
        deletedPasskeys: number;
      };
      assert.equal(bulkAccJson.ok, true);
      assert.equal(bulkAccJson.deletedAccounts, 2);
      assert.equal(bulkAccJson.deletedPasskeys, 1);
      assert.equal(db.findPasskeyByCredentialId('cred-demo-cascade'), null);
      assert.ok(db.findPasskeyByCredentialId('cred-real-1'));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

