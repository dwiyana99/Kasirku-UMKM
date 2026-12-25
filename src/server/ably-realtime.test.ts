import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  buildAblySseUrl,
  createAblyScopedJwt,
  parseAblyApiKey,
  parseAblyStatsPayload,
  TenantPresenceRegistry,
  toAblyChannelName,
} from './ably-realtime.ts';

test('parseAblyApiKey validates key format, strips quotes/whitespace/prefix, and masks secret safely', () => {
  const valid = parseAblyApiKey('xVLyHw.abc123:SuperSecretAblyKey9876');
  assert.ok(valid);
  assert.equal(valid.appId, 'xVLyHw');
  assert.equal(valid.keyId, 'abc123');
  assert.equal(valid.keyName, 'xVLyHw.abc123');
  assert.equal(valid.maskedKey, 'xVLyHw.abc123:••••••9876');
  assert.equal(valid.maskedKey.includes('SuperSecret'), false);

  // Handles accidental quotes, prefix, or line breaks pasted in Vercel
  const quoted = parseAblyApiKey('  "xVLyHw.abc123:SuperSecretAblyKey9876"\n');
  assert.ok(quoted);
  assert.equal(quoted.raw, 'xVLyHw.abc123:SuperSecretAblyKey9876');

  const prefixed = parseAblyApiKey("ABLY_API_KEY='xVLyHw.abc123:SuperSecretAblyKey9876'");
  assert.ok(prefixed);
  assert.equal(prefixed.raw, 'xVLyHw.abc123:SuperSecretAblyKey9876');

  assert.equal(parseAblyApiKey(''), null);
  assert.equal(parseAblyApiKey('invalid-no-colon'), null);
  assert.equal(parseAblyApiKey('nodot:secret123456'), null);
  assert.equal(parseAblyApiKey('app.key:short'), null);
});

test('fetchAblyLiveStats treats 403/40160 (missing stats capability) as CONNECTED with warningMessage and reports exact 401 error code', async () => {
  const { fetchAblyLiveStats, resetAblyStatsCache } = await import('./ably-realtime.ts');
  resetAblyStatsCache();

  // Case 1: 403 (code 40160) on /stats while channel probe returns 200 -> CONNECTED + warningMessage
  const res403 = await fetchAblyLiveStats({
    forceRefresh: true,
    env: { ABLY_API_KEY: 'appRest1.key01:ValidSecretKey2026' },
    fetchImpl: (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('/stats')) {
        return new Response(
          JSON.stringify({ error: { code: 40160, statusCode: 403, message: 'Action not permitted' } }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });
  assert.equal(res403.status, 'CONNECTED');
  assert.equal(res403.ablyErrorCode, 40160);
  assert.ok(res403.warningMessage?.includes('40160'));

  // Case 2: 401 (code 40101) -> AUTH_ERROR with exact code and masked key
  resetAblyStatsCache();
  const res401 = await fetchAblyLiveStats({
    forceRefresh: true,
    env: { ABLY_API_KEY: 'appBad1.key01:InvalidSecretKey2026' },
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({ error: { code: 40101, statusCode: 401, message: 'Key not found' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch,
  });
  assert.equal(res401.status, 'AUTH_ERROR');
  assert.equal(res401.ablyErrorCode, 40101);
  assert.ok(res401.errorMessage?.includes('40101'));
  assert.equal(res401.errorMessage?.includes('InvalidSecretKey2026'), false);
});

test('all server-side Ably REST calls include clientType=server to comply with Ably MAU pricing (prevents error 40169)', async () => {
  const {
    fetchAblyChannelHistory,
    fetchAblyLiveStats,
    publishAblyRestMessage,
    resetAblyStatsCache,
  } = await import('./ably-realtime.ts');

  const capturedUrls: string[] = [];
  const fakeEnv = { ABLY_API_KEY: 'appMau1.key01:FakeMauTestSecret2026' };

  const recordingFetch = (async (url: string | URL | Request) => {
    const urlStr = String(url);
    capturedUrls.push(urlStr);
    if (urlStr.includes('/stats')) {
      return new Response(
        JSON.stringify([{ all: { messages: { count: 42 } }, connections: { all: { peak: 3 } } }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify([{ data: JSON.stringify({ id: 'evt-1', type: 'SALE_CREATED' }) }]),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const pubRes = await publishAblyRestMessage({
    internalChannel: 'tenant:resto-mau',
    eventName: 'SALE_CREATED',
    payload: { id: 'evt-1' },
    env: fakeEnv,
    fetchImpl: recordingFetch,
  });
  assert.equal(pubRes.ok, true);

  const history = await fetchAblyChannelHistory<{ id: string }>({
    internalChannel: 'tenant:resto-mau',
    limit: 10,
    env: fakeEnv,
    fetchImpl: recordingFetch,
  });
  assert.equal(history.length, 1);
  assert.equal(history[0].id, 'evt-1');

  resetAblyStatsCache();
  const stats = await fetchAblyLiveStats({
    forceRefresh: true,
    env: fakeEnv,
    fetchImpl: recordingFetch,
  });
  assert.equal(stats.status, 'CONNECTED');

  // Also test the 403 health probe path
  resetAblyStatsCache();
  const stats403 = await fetchAblyLiveStats({
    forceRefresh: true,
    env: fakeEnv,
    fetchImpl: (async (url: string | URL | Request) => {
      const urlStr = String(url);
      capturedUrls.push(urlStr);
      if (urlStr.includes('/stats')) {
        return new Response(
          JSON.stringify({ error: { code: 40160, statusCode: 403, message: 'Forbidden' } }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });
  assert.equal(stats403.status, 'CONNECTED');

  assert.ok(capturedUrls.length >= 7);
  for (const rawUrl of capturedUrls) {
    const parsed = new URL(rawUrl);
    assert.equal(
      parsed.searchParams.get('clientType'),
      'server',
      `Expected clientType=server on Ably REST request: ${rawUrl}`,
    );
  }
});

test('createAblyScopedJwt signs valid HS256 Ably JWT locked to read-only subscribe capability', () => {
  const apiKey = parseAblyApiKey('appDemo1.key01:VerySecretSigningKey2026')!;
  const channel = toAblyChannelName('tenant:resto-a');
  const issued = createAblyScopedJwt({
    apiKey,
    channels: [channel],
    clientId: 'dev-owner-01',
    ttlSeconds: 1800,
    nowSec: 1_700_000_000,
  });

  const parts = issued.token.split('.');
  assert.equal(parts.length, 3);

  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  assert.equal(header.alg, 'HS256');
  assert.equal(header.kid, 'appDemo1.key01');
  assert.equal(payload.iat, 1_700_000_000);
  assert.equal(payload.exp, 1_700_001_800);
  assert.equal(payload['x-ably-clientId'], 'dev-owner-01');
  assert.deepEqual(JSON.parse(payload['x-ably-capability']), {
    'kasirakun:tenant:resto-a': ['subscribe'],
  });

  // Cryptographic HMAC-SHA256 verification
  const expectedSig = crypto
    .createHmac('sha256', apiKey.keySecret)
    .update(`${parts[0]}.${parts[1]}`)
    .digest('base64url');
  assert.equal(parts[2], expectedSig);

  const sseUrl = buildAblySseUrl({ channels: [channel], jwtToken: issued.token, rewind: 5 });
  assert.ok(sseUrl.startsWith('https://main.realtime.ably.net/sse?'));
  assert.ok(sseUrl.includes('v=1.2'));
  assert.ok(sseUrl.includes('rewind=5'));
});

test('TenantPresenceRegistry activates Ably ONLY when >= 2 devices are online for the same tenant', () => {
  const reg = new TenantPresenceRegistry({
    autoActivateOnMultiDevice: true,
    minDevicesToActivate: 2,
    deviceTtlSeconds: 90,
  });
  const t0 = 1_700_000_000_000;

  // Device 1 of Restoran A opens -> Ably stays SLEEPING (0 Ably connections!)
  reg.heartbeat(
    {
      tenantId: 'resto-a',
      tenantName: 'Restoran A',
      deviceId: 'dev-kasir-1',
      deviceLabel: 'Kasir Utama',
      role: 'KASIR',
    },
    t0,
  );
  const soloEval = reg.evaluateTenantActivation('resto-a', true, t0);
  assert.equal(soloEval.activeDeviceCount, 1);
  assert.equal(soloEval.ablyEnabledForTenant, false);
  assert.equal(soloEval.reason, 'SINGLE_DEVICE_LOCAL_ONLY');

  // Toko B also opens 1 device -> does NOT trigger Ably for Restoran A or Toko B
  reg.heartbeat(
    {
      tenantId: 'toko-b',
      tenantName: 'Toko B',
      deviceId: 'dev-toko-b-1',
      deviceLabel: 'HP Pemilik Toko B',
      role: 'OWNER',
    },
    t0 + 1000,
  );
  assert.equal(reg.evaluateTenantActivation('resto-a', true, t0 + 1000).ablyEnabledForTenant, false);
  assert.equal(reg.evaluateTenantActivation('toko-b', true, t0 + 1000).ablyEnabledForTenant, false);

  // Device 2 of Restoran A (HP Owner) opens -> Ably ACTIVATES for Restoran A ONLY!
  reg.heartbeat(
    {
      tenantId: 'resto-a',
      tenantName: 'Restoran A',
      deviceId: 'dev-owner-hp',
      deviceLabel: 'HP Owner',
      role: 'OWNER',
      ablyAttached: true,
    },
    t0 + 2000,
  );
  const multiEval = reg.evaluateTenantActivation('resto-a', true, t0 + 2000);
  assert.equal(multiEval.activeDeviceCount, 2);
  assert.equal(multiEval.ablyEnabledForTenant, true);
  assert.equal(multiEval.reason, 'MULTI_DEVICE_ACTIVE');
  assert.equal(reg.evaluateTenantActivation('toko-b', true, t0 + 2000).ablyEnabledForTenant, false);

  // Verify Master Admin global snapshot counts active vs solo-saved devices accurately
  const snap = reg.getGlobalMonitorSnapshot(true, t0 + 2000);
  assert.equal(snap.totalOnlineDevices, 3);
  assert.equal(snap.totalActiveTenants, 2);
  assert.equal(snap.ablyActiveTenantsCount, 1);
  assert.equal(snap.ablyActiveDevicesCount, 2);
  assert.equal(snap.soloSavedTenantsCount, 1);
  assert.equal(snap.soloSavedDevicesCount, 1);

  // Device 2 leaves -> Restoran A drops back to 1 device -> Ably SLEEPS again!
  reg.leave('resto-a', 'dev-owner-hp', t0 + 3000);
  const afterLeave = reg.evaluateTenantActivation('resto-a', true, t0 + 3000);
  assert.equal(afterLeave.activeDeviceCount, 1);
  assert.equal(afterLeave.ablyEnabledForTenant, false);
  assert.equal(afterLeave.reason, 'SINGLE_DEVICE_LOCAL_ONLY');

  // Master Admin toggles off multi-device gate -> 1-device tenant can activate immediately
  reg.updatePolicy({ autoActivateOnMultiDevice: false });
  const alwaysOn = reg.evaluateTenantActivation('resto-a', true, t0 + 4000);
  assert.equal(alwaysOn.ablyEnabledForTenant, true);
  assert.equal(alwaysOn.reason, 'ALWAYS_ON_POLICY');
});

test('parseAblyStatsPayload reads Ably REST /stats message counts and peak connections', () => {
  const parsed = parseAblyStatsPayload({
    monthlyRows: [
      {
        all: { messages: { count: 145_200 } },
        connections: { all: { peak: 38 } },
      },
    ],
    minuteRows: [
      {
        connections: { all: { peak: 14 } },
      },
    ],
  });
  assert.equal(parsed.monthlyMessagesUsed, 145_200);
  assert.equal(parsed.peakConnectionsMonth, 38);
  assert.equal(parsed.activeConnectionsRecent, 14);
});

test('mountRealtimeRoutes enforces 2-device Ably gate on /api/realtime/presence and MASTER_ADMIN RBAC on /api/master/realtime-monitor', async () => {
  const expressMod = await import('express');
  const express = expressMod.default;
  const { mountRealtimeRoutes } = await import('./realtime-bus.ts');

  const prevAblyKey = process.env.ABLY_API_KEY;
  process.env.ABLY_API_KEY = 'appTest9.key01:TestSecretKeyForIntegration2026';

  const app = express();
  app.use(express.json());
  mountRealtimeRoutes(app, {
    extractSessionFromRequest: (req) => {
      const auth = String(req.headers.authorization || '');
      if (auth === 'Bearer master-tok') {
        return {
          role: 'MASTER_ADMIN',
          accountScope: 'REAL',
          ownerAccountId: 'master-1',
          email: 'master@kasirakun.id',
          allowedTenantIds: ['resto-integ-1'],
          issuedAt: Date.now(),
        };
      }
      if (auth === 'Bearer owner-tok') {
        return {
          role: 'CUSTOMER',
          accountScope: 'REAL',
          ownerAccountId: 'cust-1',
          email: 'owner@resto.id',
          allowedTenantIds: ['resto-integ-1'],
          issuedAt: Date.now(),
        };
      }
      return null;
    },
    verifyToken: () => null,
    assertTenantAccess: (session, tenantId) =>
      session.role === 'MASTER_ADMIN' || session.allowedTenantIds.includes(tenantId),
    findTenantScope: () => 'REAL',
  });

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Device 1 joins resto-integ-1 -> Ably stays sleeping (null ablySseUrl)
    const r1 = await fetch(`${base}/api/realtime/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-tok' },
      body: JSON.stringify({
        tenantId: 'resto-integ-1',
        tenantName: 'Resto Integ',
        deviceId: 'dev-integ-1',
        deviceLabel: 'Kasir 1',
      }),
    });
    assert.equal(r1.status, 200);
    const j1 = (await r1.json()) as {
      activeDeviceCount: number;
      ablyEnabledForTenant: boolean;
      reason: string;
      ablySseUrl: string | null;
    };
    assert.equal(j1.activeDeviceCount, 1);
    assert.equal(j1.ablyEnabledForTenant, false);
    assert.equal(j1.reason, 'SINGLE_DEVICE_LOCAL_ONLY');
    assert.equal(j1.ablySseUrl, null);

    // 2. Device 2 joins same tenant -> Ably activates and issues scoped HS256 SSE URL!
    const r2 = await fetch(`${base}/api/realtime/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-tok' },
      body: JSON.stringify({
        tenantId: 'resto-integ-1',
        tenantName: 'Resto Integ',
        deviceId: 'dev-integ-2',
        deviceLabel: 'HP Owner',
      }),
    });
    assert.equal(r2.status, 200);
    const j2 = (await r2.json()) as {
      activeDeviceCount: number;
      ablyEnabledForTenant: boolean;
      reason: string;
      ablySseUrl: string | null;
    };
    assert.equal(j2.activeDeviceCount, 2);
    assert.equal(j2.ablyEnabledForTenant, true);
    assert.equal(j2.reason, 'MULTI_DEVICE_ACTIVE');
    assert.ok(j2.ablySseUrl?.startsWith('https://main.realtime.ably.net/sse?'));

    // 3. Non-master user blocked from /api/master/realtime-monitor (403)
    const rForbidden = await fetch(`${base}/api/master/realtime-monitor`, {
      headers: { Authorization: 'Bearer owner-tok' },
    });
    assert.equal(rForbidden.status, 403);

    // 4. Master Admin can update policy & read presence snapshot
    const rPolicy = await fetch(`${base}/api/master/realtime-monitor/policy`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer master-tok' },
      body: JSON.stringify({ autoActivateOnMultiDevice: true, minDevicesToActivate: 2 }),
    });
    assert.equal(rPolicy.status, 200);
    const jPolicy = (await rPolicy.json()) as { ok: boolean; policy: { minDevicesToActivate: number } };
    assert.equal(jPolicy.ok, true);
    assert.equal(jPolicy.policy.minDevicesToActivate, 2);

    // Clean up presence records
    for (const devId of ['dev-integ-1', 'dev-integ-2']) {
      await fetch(`${base}/api/realtime/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner-tok' },
        body: JSON.stringify({ tenantId: 'resto-integ-1', deviceId: devId, action: 'leave' }),
      });
    }
  } finally {
    server.close();
    if (prevAblyKey === undefined) delete process.env.ABLY_API_KEY;
    else process.env.ABLY_API_KEY = prevAblyKey;
  }
});

test('GET /api/realtime/public-token issues read-only Ably JWT strictly for display: and order: channels and blocks tenant:/user:', async () => {
  const expressMod = await import('express');
  const express = expressMod.default;
  const { mountRealtimeRoutes } = await import('./realtime-bus.ts');

  const prevAblyKey = process.env.ABLY_API_KEY;
  process.env.ABLY_API_KEY = 'appPub1.key02:PublicTokenTestSecretKey2026';

  const app = express();
  app.use(express.json());
  mountRealtimeRoutes(app, {
    extractSessionFromRequest: () => null,
    verifyToken: () => null,
    assertTenantAccess: () => false,
    findTenantScope: () => 'REAL',
  });

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. display:<branchId> succeeds and issues scoped subscribe-only Ably SSE URL
    const rDisplay = await fetch(`${base}/api/realtime/public-token?channel=display:br-utama-1`);
    assert.equal(rDisplay.status, 200);
    const jDisplay = (await rDisplay.json()) as {
      ok: boolean;
      ablyEnabled: boolean;
      ablyChannel: string;
      ablySseUrl: string | null;
    };
    assert.equal(jDisplay.ok, true);
    assert.equal(jDisplay.ablyEnabled, true);
    assert.equal(jDisplay.ablyChannel, 'kasirakun:display:br-utama-1');
    assert.ok(jDisplay.ablySseUrl?.startsWith('https://main.realtime.ably.net/sse?'));

    // Verify issued JWT capability is strictly read-only subscribe on that exact channel
    const tokenParam = new URL(jDisplay.ablySseUrl!).searchParams.get('accessToken') || '';
    const jwtParts = tokenParam.split('.');
    assert.equal(jwtParts.length, 3);
    const jwtPayload = JSON.parse(Buffer.from(jwtParts[1], 'base64url').toString('utf8'));
    assert.deepEqual(JSON.parse(jwtPayload['x-ably-capability']), {
      'kasirakun:display:br-utama-1': ['subscribe'],
    });

    // 2. order:<orderId> succeeds
    const rOrder = await fetch(`${base}/api/realtime/public-token?channel=order:ord-qr-99`);
    assert.equal(rOrder.status, 200);
    const jOrder = (await rOrder.json()) as { ok: boolean; ablyEnabled: boolean; ablySseUrl: string | null };
    assert.equal(jOrder.ok, true);
    assert.equal(jOrder.ablyEnabled, true);
    assert.ok(jOrder.ablySseUrl?.startsWith('https://main.realtime.ably.net/sse?'));

    // 3. Private tenant:* and user:* channels MUST be rejected with 403
    const rTenant = await fetch(`${base}/api/realtime/public-token?channel=tenant:resto-rahasia`);
    assert.equal(rTenant.status, 403);
    const rUser = await fetch(`${base}/api/realtime/public-token?channel=user:owner-1`);
    assert.equal(rUser.status, 403);

    // 4. Invalid channel format rejected with 400
    const rBad = await fetch(`${base}/api/realtime/public-token?channel=invalid!!`);
    assert.equal(rBad.status, 400);

    // 5. When ABLY_API_KEY is unset, gracefully returns ablyEnabled: false (so client falls back to server SSE)
    delete process.env.ABLY_API_KEY;
    const rNoKey = await fetch(`${base}/api/realtime/public-token?channel=display:br-utama-1`);
    assert.equal(rNoKey.status, 200);
    const jNoKey = (await rNoKey.json()) as { ok: boolean; ablyEnabled: boolean; ablySseUrl: string | null };
    assert.equal(jNoKey.ok, true);
    assert.equal(jNoKey.ablyEnabled, false);
    assert.equal(jNoKey.ablySseUrl, null);
  } finally {
    server.close();
    if (prevAblyKey === undefined) delete process.env.ABLY_API_KEY;
    else process.env.ABLY_API_KEY = prevAblyKey;
  }
});

