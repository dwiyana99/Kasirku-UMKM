import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

describe('Security Hardening & Regression Suite', () => {
  let tmpRoot: string;
  let prevDataRoot: string | undefined;
  let server: http.Server;
  let baseUrl: string;
  let masterToken: string;
  let demoToken: string;
  let verifySessionTokenFn: (token: string | undefined | null) => unknown;

  before(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-sec-test-'));
    prevDataRoot = process.env.KASIRAKUN_DATA_ROOT;
    process.env.KASIRAKUN_DATA_ROOT = tmpRoot;

    const [{ createExpressApp }, { verifySessionToken }] = await Promise.all([
      import('../../server.ts'),
      import('../lib/db/tenant-db.ts'),
    ]);
    verifySessionTokenFn = verifySessionToken;

    const app = await createExpressApp({
      enableVite: false,
      serveStatic: false,
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Obtain legitimate Master Admin + Customer tokens
    const masterRes = await fetch(`${baseUrl}/api/auth/master-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: process.env.MASTER_ADMIN_EMAIL || 'master@kasirakun.id',
        password: process.env.MASTER_ADMIN_PASSWORD || 'Master2026!',
      }),
    });
    assert.equal(masterRes.status, 200);
    const masterJson = (await masterRes.json()) as { token: string };
    masterToken = masterJson.token;

    const demoRes = await fetch(`${baseUrl}/api/auth/demo-instant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({ vertical: 'WARUNG_SEMBAKO', selectedPlan: 'PRO' }),
    });
    assert.equal(demoRes.status, 200);
    const demoJson = (await demoRes.json()) as {
      token: string;
      customer: Record<string, unknown>;
    };
    demoToken = demoJson.token;
    assert.equal(demoJson.customer.passwordHash, undefined, 'Demo login must never expose passwordHash');
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevDataRoot === undefined) {
      delete process.env.KASIRAKUN_DATA_ROOT;
    } else {
      process.env.KASIRAKUN_DATA_ROOT = prevDataRoot;
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('sets defensive HTTP security headers and strips x-powered-by', async () => {
    const res = await fetch(`${baseUrl}/api/auth/config-status`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(res.headers.get('permissions-policy'));
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  it('rejects session tokens forged with old static secret literals', async () => {
    const payloadB64 = Buffer.from(
      JSON.stringify({
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        ownerAccountId: 'attacker',
        email: 'attacker@evil.test',
        allowedTenantIds: [],
        issuedAt: Date.now(),
      }),
      'utf8',
    ).toString('base64url');
    const forgedSig = crypto
      .createHmac('sha256', 'kasirakun-privacy-isolation-secret-2026')
      .update(payloadB64)
      .digest('base64url');
    const forgedToken = `${payloadB64}.${forgedSig}`;

    assert.equal(verifySessionTokenFn(forgedToken), null);

    const res = await fetch(`${baseUrl}/api/master/catalog/stats`, {
      headers: { Authorization: `Bearer ${forgedToken}` },
    });
    assert.equal(res.status, 401);
  });

  it('blocks unauthenticated access to payment session, QRIS generate, and customer-display reset', async () => {
    const [resetRes, createSessRes, verifyAutoRes, qrisGenRes] = await Promise.all([
      fetch(`${baseUrl}/api/payments/customer-display/branch-1/reset`, { method: 'POST' }),
      fetch(`${baseUrl}/api/payments/create-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentMethod: 'QRIS_DYNAMIC', amount: '15000.0000' }),
      }),
      fetch(`${baseUrl}/api/payments/verify-auto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: 'sess-1234',
          paymentMethod: 'QRIS_DYNAMIC',
          amount: '15000.0000',
          gatewayRefId: 'REF-1234',
          signature: 'invalid-sig',
        }),
      }),
      fetch(`${baseUrl}/api/qris/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId: 'tenant-warung-berkah',
          tenantSlug: 'warung-berkah',
          orderId: 'ord-1',
          orderNumber: 'ORD-001',
          tableNumber: '01',
          customerName: 'Uji',
          grandTotal: '15000',
          items: [{ name: 'Teh Botol', qty: 1, unitPrice: '15000' }],
        }),
      }),
    ]);

    assert.equal(resetRes.status, 401);
    assert.equal(createSessRes.status, 401);
    assert.equal(verifyAutoRes.status, 401);
    assert.equal(qrisGenRes.status, 401);
  });

  it('enforces MASTER_ADMIN RBAC on master catalog management and allows authenticated user lookup', async () => {
    const unauthStats = await fetch(`${baseUrl}/api/master/catalog/stats`);
    assert.equal(unauthStats.status, 401);

    const customerSync = await fetch(`${baseUrl}/api/master/catalog/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${demoToken}`,
      },
      body: JSON.stringify({ fetchOpenFoodFacts: false }),
    });
    assert.equal(customerSync.status, 403);

    const masterSync = await fetch(`${baseUrl}/api/master/catalog/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${masterToken}`,
      },
      body: JSON.stringify({ fetchOpenFoodFacts: false }),
    });
    assert.equal(masterSync.status, 200);

    const userLookup = await fetch(`${baseUrl}/api/catalog/master/search?q=indomie`, {
      headers: { Authorization: `Bearer ${demoToken}` },
    });
    assert.equal(userLookup.status, 200);
    const userJson = (await userLookup.json()) as { items: unknown[] };
    assert.ok(userJson.items.length >= 1);
  });

  it('enforces rate limiting on authentication recovery endpoints after excessive attempts', async () => {
    let hit429 = false;
    let retryAfter: string | null = null;

    for (let i = 0; i < 42; i++) {
      const res = await fetch(`${baseUrl}/api/auth/recover-account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '081200009999', businessName: 'NonExistent' }),
      });
      if (res.status === 429) {
        hit429 = true;
        retryAfter = res.headers.get('retry-after');
        break;
      }
    }

    assert.equal(hit429, true, 'Expected 429 rate-limit response on repeated auth recovery requests');
    assert.ok(retryAfter && Number(retryAfter) >= 1);
  });
});
