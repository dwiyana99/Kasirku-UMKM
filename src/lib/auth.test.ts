import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import {
  buildTrustedOrigins,
  getAuthConfigurationStatus,
  isGoogleOAuthConfigured,
  resolveBaseUrl,
} from './auth.ts';
import { resolveDefaultDataRoot } from './db/tenant-db.ts';
import {
  isDatabaseConfigured,
  isTransientNeonConnectionError,
  normalizeNeonDatabaseUrl,
} from './prisma.ts';
import {
  buildInitialMasterAdminAccounts,
  buildMasterProvisionedAccountAndWorkspace,
  canDeactivateOrDeleteMasterAdmin,
  hashAccountPassword,
  resolveBetterAuthLoginTarget,
  sanitizeCustomerForApi,
  sanitizeMasterAdminAccount,
  verifyAccountPassword,
} from './auth/account-management.ts';
import type { ManagedCustomerAccount } from '../types/domain.ts';

describe('Better Auth & Neon Deployment Configuration Helpers', () => {
  it('resolves baseURL across BETTER_AUTH_URL, NEXT_PUBLIC_APP_URL, VERCEL_URL, and localhost', () => {
    assert.equal(resolveBaseUrl({}), 'http://localhost:3000');
    assert.equal(
      resolveBaseUrl({ VERCEL_URL: 'kasirakun-preview.vercel.app' }),
      'https://kasirakun-preview.vercel.app',
    );
    assert.equal(
      resolveBaseUrl({
        NEXT_PUBLIC_APP_URL: 'https://kasirakun.id/',
        VERCEL_URL: 'kasirakun-preview.vercel.app',
      }),
      'https://kasirakun.id',
    );
    assert.equal(
      resolveBaseUrl({
        BETTER_AUTH_URL: 'https://app.kasirakun.id/',
        NEXT_PUBLIC_APP_URL: 'https://kasirakun.id',
      }),
      'https://app.kasirakun.id',
    );
  });

  it('builds trustedOrigins including Vercel preview URLs and wildcard root domains', () => {
    const origins = buildTrustedOrigins({
      BETTER_AUTH_URL: 'https://kasirakun.id',
      VERCEL_URL: 'kasirakun-git-main.vercel.app',
      ROOT_DOMAIN: 'kasirakun.id',
    });
    assert.ok(origins.includes('http://localhost:3000'));
    assert.ok(origins.includes('https://kasirakun.id'));
    assert.ok(origins.includes('https://kasirakun-git-main.vercel.app'));
    assert.ok(origins.includes('https://*.kasirakun.id'));
  });

  it('detects Google OAuth & PostgreSQL Neon configuration cleanly without crashing when empty', () => {
    assert.equal(isGoogleOAuthConfigured({}), false);
    assert.equal(isGoogleOAuthConfigured({ GOOGLE_CLIENT_ID: 'abc', GOOGLE_CLIENT_SECRET: '' }), false);
    assert.equal(
      isGoogleOAuthConfigured({
        GOOGLE_CLIENT_ID: '123.apps.googleusercontent.com',
        GOOGLE_CLIENT_SECRET: 'GOCSPX-secret',
      }),
      true,
    );

    assert.equal(isDatabaseConfigured({}), false);
    assert.equal(
      isDatabaseConfigured({
        DATABASE_URL: 'postgresql://neondb_owner:PASSWORD@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb',
      }),
      false,
    );
    assert.equal(
      isDatabaseConfigured({
        DATABASE_URL: 'postgresql://user:realpass@ep-cool-fire-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      }),
      true,
    );

    const status = getAuthConfigurationStatus({
      BETTER_AUTH_SECRET: '0123456789abcdef0123456789abcdef',
      GOOGLE_CLIENT_ID: '123.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'GOCSPX-secret',
      DATABASE_URL: 'postgresql://user:realpass@ep-cool-fire-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    });
    assert.equal(status.googleAuthConfigured, true);
    assert.equal(status.betterAuthSecretConfigured, true);
    assert.equal(status.databaseConfigured, true);
    assert.equal(status.betterAuthReady, true);
  });

  it('normalizes Neon DATABASE_URL with safe cold-start timeouts and classifies transient errors', () => {
    const normalized = normalizeNeonDatabaseUrl(
      'postgresql://user:pass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    );
    const parsed = new URL(normalized);
    assert.equal(parsed.searchParams.get('sslmode'), 'require');
    assert.equal(parsed.searchParams.get('connect_timeout'), '15');
    assert.equal(parsed.searchParams.get('pool_timeout'), '20');

    const preserved = normalizeNeonDatabaseUrl(
      'postgresql://user:pass@ep-demo.aws.neon.tech/neondb?connect_timeout=30&pool_timeout=45',
    );
    const parsedPreserved = new URL(preserved);
    assert.equal(parsedPreserved.searchParams.get('connect_timeout'), '30');
    assert.equal(parsedPreserved.searchParams.get('pool_timeout'), '45');

    assert.equal(isTransientNeonConnectionError({ code: 'P1001' }), true);
    assert.equal(isTransientNeonConnectionError({ code: 'P1017' }), true);
    assert.equal(
      isTransientNeonConnectionError(new Error('Server has closed the connection.')),
      true,
    );
    assert.equal(
      isTransientNeonConnectionError(new Error('Unique constraint failed on email')),
      false,
    );
  });
});

describe('Master / Real / Demo Account Management & Better Auth Resolution', () => {
  it('hashes and verifies passwords with scrypt and masks secrets during sanitization', async () => {
    const hash = await hashAccountPassword('Rahasia2026!');
    assert.ok(hash.includes(':'));
    assert.equal(await verifyAccountPassword('Rahasia2026!', hash), true);
    assert.equal(await verifyAccountPassword('Salah123', hash), false);

    const masters = await buildInitialMasterAdminAccounts();
    assert.equal(masters.length, 2);
    const sanitizedMaster = sanitizeMasterAdminAccount(masters[0]);
    assert.equal('passwordHash' in sanitizedMaster, false);
    assert.equal(sanitizedMaster.hasPassword, true);

    const realProv = buildMasterProvisionedAccountAndWorkspace({
      accountScope: 'REAL',
      fullName: 'Budi Santoso',
      email: 'budi@tokosumber.id',
      password: 'PasswordKuat1',
      businessName: 'Toko Sumber Makmur',
      vertical: 'WARUNG_SEMBAKO',
      planCode: 'PRO',
      billingCycle: 'MONTHLY',
      passwordHash: hash,
    });
    const safeReal = sanitizeCustomerForApi(realProv.customer);
    assert.equal(safeReal.passwordDemo, '••••••••');
    assert.equal(safeReal.passwordHash, undefined);
    assert.equal(realProv.workspace.tenant.accountScope, 'REAL');

    const demoProv = buildMasterProvisionedAccountAndWorkspace({
      accountScope: 'DEMO',
      fullName: 'Rina Demo',
      email: 'rina.demo@kasirakun.id',
      password: 'DemoUser123',
      businessName: 'Kost Melati Demo',
      vertical: 'KOST_KONTRAKAN',
      planCode: 'PRO',
      billingCycle: 'MONTHLY',
      demoDurationDays: 14,
      passwordHash: hash,
    });
    const safeDemo = sanitizeCustomerForApi(demoProv.customer);
    assert.equal(safeDemo.passwordDemo, 'DemoUser123');
    assert.equal(safeDemo.passwordHash, undefined);
    assert.equal(demoProv.workspace.tenant.accountScope, 'DEMO');
  });

  it('prevents self-lockout and deleting the last active Master Admin account', async () => {
    const masters = await buildInitialMasterAdminAccounts();
    const selfDelete = canDeactivateOrDeleteMasterAdmin({
      allMasters: masters,
      targetId: masters[0].id,
      actorEmail: masters[0].email,
      action: 'DELETE',
    });
    assert.equal(selfDelete.allowed, false);

    const otherDelete = canDeactivateOrDeleteMasterAdmin({
      allMasters: masters,
      targetId: masters[1].id,
      actorEmail: masters[0].email,
      action: 'DELETE',
    });
    assert.equal(otherDelete.allowed, true);

    const singleMaster = [masters[0]];
    const lastMasterSuspend = canDeactivateOrDeleteMasterAdmin({
      allMasters: singleMaster,
      targetId: singleMaster[0].id,
      actorEmail: 'other@kasirakun.id',
      action: 'SUSPEND',
    });
    assert.equal(lastMasterSuspend.allowed, false);
  });

  it('resolves Better Auth Google & Email login targets with strict status and method enforcement', async () => {
    const masters = await buildInitialMasterAdminAccounts();
    const hash = await hashAccountPassword('User2026!');

    // Master Admin Google login allowed
    const mRes = resolveBetterAuthLoginTarget({
      email: 'dwiyana99@gmail.com',
      authMethod: 'GOOGLE',
      masterAccounts: masters,
      customer: null,
      staffMatch: null,
    });
    assert.equal(mRes.allowed, true);
    assert.equal(mRes.targetRole, 'MASTER_ADMIN');

    // Suspended Master Admin blocked
    const suspendedMasters = masters.map((m) =>
      m.email === 'dwiyana99@gmail.com' ? { ...m, status: 'SUSPENDED' as const } : m,
    );
    const mBlocked = resolveBetterAuthLoginTarget({
      email: 'dwiyana99@gmail.com',
      authMethod: 'GOOGLE',
      masterAccounts: suspendedMasters,
      customer: null,
      staffMatch: null,
    });
    assert.equal(mBlocked.allowed, false);

    // Real customer with allowGoogleLogin = false blocked on Google, allowed on Email
    const realCust: ManagedCustomerAccount = buildMasterProvisionedAccountAndWorkspace({
      accountScope: 'REAL',
      fullName: 'Toko Jaya',
      email: 'jaya@toko.id',
      password: 'User2026!',
      businessName: 'Toko Jaya',
      vertical: 'TOKO_RETAIL',
      planCode: 'BASIC',
      billingCycle: 'MONTHLY',
      allowGoogleLogin: false,
      allowPasswordLogin: true,
      passwordHash: hash,
    }).customer;

    const cGoogleBlocked = resolveBetterAuthLoginTarget({
      email: 'jaya@toko.id',
      authMethod: 'GOOGLE',
      masterAccounts: masters,
      customer: realCust,
      staffMatch: null,
    });
    assert.equal(cGoogleBlocked.allowed, false);

    const cEmailAllowed = resolveBetterAuthLoginTarget({
      email: 'jaya@toko.id',
      authMethod: 'EMAIL',
      masterAccounts: masters,
      customer: realCust,
      staffMatch: null,
    });
    assert.equal(cEmailAllowed.allowed, true);
    assert.equal(cEmailAllowed.targetRole, 'CUSTOMER');

    // Expired Demo blocked
    const expiredDemo: ManagedCustomerAccount = {
      ...realCust,
      accountScope: 'DEMO',
      isDemoAccount: true,
      demoExpiresAt: '2020-01-01T00:00:00.000Z',
      allowGoogleLogin: true,
    };
    const dExpired = resolveBetterAuthLoginTarget({
      email: 'jaya@toko.id',
      authMethod: 'GOOGLE',
      masterAccounts: masters,
      customer: expiredDemo,
      staffMatch: null,
    });
    assert.equal(dExpired.allowed, false);

    // Brand-new Google user needs onboarding
    const newGoogle = resolveBetterAuthLoginTarget({
      email: 'baru@gmail.com',
      authMethod: 'GOOGLE',
      masterAccounts: masters,
      customer: null,
      staffMatch: null,
    });
    assert.equal(newGoogle.allowed, true);
    assert.equal(newGoogle.targetRole, 'NEEDS_ONBOARDING');
  });
});

describe('Vercel Serverless Runtime Compatibility', () => {
  it('uses writable tmpdir for DATA_ROOT on Vercel and trusts *.vercel.app origins', () => {
    const vercelRoot = resolveDefaultDataRoot({ VERCEL: '1' });
    assert.equal(vercelRoot, path.join(os.tmpdir(), 'kasirakun-data', 'db'));

    const localRoot = resolveDefaultDataRoot({});
    assert.equal(localRoot, path.resolve(process.cwd(), '.data', 'db'));

    assert.equal(
      resolveBaseUrl({
        VERCEL_ENV: 'production',
        VERCEL_PROJECT_PRODUCTION_URL: 'kasirakun-prod.vercel.app',
        VERCEL_URL: 'kasirakun-git-main.vercel.app',
      }),
      'https://kasirakun-prod.vercel.app',
    );

    const origins = buildTrustedOrigins({ VERCEL: '1' });
    assert.ok(origins.includes('https://*.vercel.app'));
  });

  it('serves /api/auth/config-status and /api/auth/master-login through api/index.ts without binding port', async () => {
    const fs = await import('node:fs');
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-vercel-test-'));
    process.env.KASIRAKUN_SERVERLESS_ONLY = '1';
    process.env.KASIRAKUN_DATA_ROOT = tempRoot;
    const http = await import('node:http');
    const { default: vercelHandler } = await import('../../api/index.ts');

    const srv = http.createServer((req, res) => {
      void vercelHandler(req, res);
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const addr = srv.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const cfgResp = await fetch(`${baseUrl}/api/auth/config-status`);
      assert.equal(cfgResp.status, 200);
      const cfgJson = (await cfgResp.json()) as Record<string, unknown>;
      assert.equal(typeof cfgJson.betterAuthReady, 'boolean');

      // Simulate Vercel rewrite `/api/:path* -> /api/index?__vercel_path=:path*`
      const rewrittenCfgResp = await fetch(
        `${baseUrl}/api/index?__vercel_path=${encodeURIComponent('auth/config-status')}`,
      );
      assert.equal(rewrittenCfgResp.status, 200);
      const rewrittenCfgJson = (await rewrittenCfgResp.json()) as Record<string, unknown>;
      assert.equal(typeof rewrittenCfgJson.betterAuthReady, 'boolean');

      // Verify diagnostic endpoint exposes safe Better Auth & Google OAuth readiness without leaking secrets
      const diagResp = await fetch(
        `${baseUrl}/api/index?__vercel_path=${encodeURIComponent('auth/diagnostics')}`,
      );
      assert.equal(diagResp.status, 200);
      const diagJson = (await diagResp.json()) as Record<string, unknown>;
      assert.equal(diagJson.status, 'ok');
      assert.equal(diagJson.matchedPath, '/api/auth/diagnostics');
      assert.equal(diagJson.masterGoogleAdminEmail, 'dwiyana99@gmail.com');
      assert.equal(diagJson.newUserGoogleOnboardingEnabled, true);
      assert.equal(typeof diagJson.betterAuthUrlMatchesRequestHost, 'boolean');
      assert.ok(String(diagJson.googleCallbackUrl).endsWith('/api/auth/callback/google'));
      assert.equal('BETTER_AUTH_SECRET' in diagJson, false);
      assert.equal('GOOGLE_CLIENT_SECRET' in diagJson, false);

      const loginResp = await fetch(
        `${baseUrl}/api/index?__vercel_path=${encodeURIComponent('auth/master-login')}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'master@kasirakun.id',
            password: 'Master2026!',
          }),
        },
      );
      assert.equal(loginResp.status, 200);
      const loginJson = (await loginResp.json()) as Record<string, unknown>;
      assert.equal(loginJson.authenticated, true);
      assert.equal(loginJson.role, 'MASTER_ADMIN');
      assert.ok(typeof loginJson.token === 'string' && loginJson.token.length > 10);

      // Verify Master Admin API & Env Keys includes all recommended keys and secure .env backup export
      const masterAuthHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${String(loginJson.token)}`,
      };
      const envListResp = await fetch(`${baseUrl}/api/master/env-secrets`, {
        headers: masterAuthHeaders,
      });
      assert.equal(envListResp.status, 200);
      const envListJson = (await envListResp.json()) as { items?: Array<{ key: string }> };
      const catalogKeys = new Set((envListJson.items ?? []).map((item) => item.key));
      for (const requiredKey of [
        'UPSTASH_REDIS_REST_URL',
        'UPSTASH_REDIS_REST_TOKEN',
        'MASTER_ADMIN_PASSWORD',
        'MASTER_ADMIN_GOOGLE_EMAIL',
      ]) {
        assert.ok(catalogKeys.has(requiredKey), `Master Admin env catalog missing ${requiredKey}`);
      }

      const unauthBackupResp = await fetch(`${baseUrl}/api/master/env-secrets/export-backup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmMasterBackup: true }),
      });
      assert.equal(unauthBackupResp.status, 403);

      const unconfirmedBackupResp = await fetch(`${baseUrl}/api/master/env-secrets/export-backup`, {
        method: 'POST',
        headers: masterAuthHeaders,
        body: JSON.stringify({}),
      });
      assert.equal(unconfirmedBackupResp.status, 400);

      const confirmedBackupResp = await fetch(`${baseUrl}/api/master/env-secrets/export-backup`, {
        method: 'POST',
        headers: masterAuthHeaders,
        body: JSON.stringify({ confirmMasterBackup: true }),
      });
      assert.equal(confirmedBackupResp.status, 200);
      assert.ok(
        String(confirmedBackupResp.headers.get('cache-control') || '').includes('no-store'),
      );
      const confirmedBackupJson = (await confirmedBackupResp.json()) as {
        ok?: boolean;
        fileName?: string;
        envContent?: string;
      };
      assert.equal(confirmedBackupJson.ok, true);
      assert.match(String(confirmedBackupJson.fileName || ''), /^kasirakun-env-backup-\d{4}-\d{2}-\d{2}\.env$/);
      assert.ok(String(confirmedBackupJson.envContent || '').includes('KasirAkun UMKM'));

      // Unified /api/auth/login must reject missing/invalid CAPTCHA with 400
      const noCaptchaResp = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'demo.sembako@kasirakun.id',
          password: 'Demo2026!',
        }),
      });
      assert.equal(noCaptchaResp.status, 400);

      // Valid CAPTCHA challenge works for both Customer and Master Admin on the single unified /api/auth/login endpoint
      const { generateCodeCaptchaChallenge } = await import('./auth/captcha-service.ts');
      const chCustomer = generateCodeCaptchaChallenge();
      const demoResp = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'demo.sembako@kasirakun.id',
          password: 'Demo2026!',
          captchaChallengeToken: chCustomer.challengeToken,
          captchaAnswer: chCustomer._codeForTestOnly,
        }),
      });
      assert.equal(demoResp.status, 200);
      const demoJson = (await demoResp.json()) as Record<string, unknown>;
      assert.equal(demoJson.authenticated, true);
      assert.equal(demoJson.role, 'CUSTOMER');

      const chMaster = generateCodeCaptchaChallenge();
      const unifiedMasterResp = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'master',
          password: 'Master2026!',
          captchaChallengeToken: chMaster.challengeToken,
          captchaAnswer: chMaster._codeForTestOnly,
        }),
      });
      assert.equal(unifiedMasterResp.status, 200);
      const unifiedMasterJson = (await unifiedMasterResp.json()) as Record<string, unknown>;
      assert.equal(unifiedMasterJson.authenticated, true);
      assert.equal(unifiedMasterJson.role, 'MASTER_ADMIN');

      // Android APK/AAB demo-instant MUST require registration + signed trialAuthToken
      const blockedLaunch = await fetch(`${baseUrl}/api/auth/demo-instant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vertical: 'WARUNG_SEMBAKO',
          selectedPlan: 'PRO',
          source: 'mobile_apk',
        }),
      });
      assert.equal(blockedLaunch.status, 403);
      const blockedBody = (await blockedLaunch.json()) as { requiresRegistration?: boolean };
      assert.equal(blockedBody.requiresRegistration, true);

      // Weak password without special symbol must be rejected (400)
      const weakRegResp = await fetch(`${baseUrl}/api/auth/demo-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Budi Uji Coba',
          email: 'budi-apk-weak@example.com',
          whatsappNumber: '081234567891',
          password: 'TrialPassword123',
          source: 'mobile_apk',
        }),
      });
      assert.equal(weakRegResp.status, 400);

      // Registering a mobile APK 7-day trial returns a signed trialAuthToken and 7-day duration
      const regResp = await fetch(`${baseUrl}/api/auth/demo-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Budi Uji Coba',
          email: 'budi-apk-trial@example.com',
          whatsappNumber: '081234567890',
          password: 'TrialPassword123!',
          source: 'mobile_apk',
        }),
      });
      assert.equal(regResp.status, 201);
      const regBody = (await regResp.json()) as {
        registered?: boolean;
        trialAuthToken?: string;
        registrant?: { durationDays?: number; demoExpiresAt?: string };
      };
      assert.equal(regBody.registered, true);
      assert.equal(regBody.registrant?.durationDays, 7);
      assert.ok(regBody.trialAuthToken && regBody.trialAuthToken.includes('.'));

      // Wrong password on existing active trial account must be rejected (401)
      const hijackAttempt = await fetch(`${baseUrl}/api/auth/demo-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Penyerang',
          email: 'budi-apk-trial@example.com',
          whatsappNumber: '081234567899',
          password: 'WrongPassword999',
          source: 'mobile_apk',
        }),
      });
      assert.equal(hijackAttempt.status, 401);

      // Passing valid trialAuthToken launches the isolated 7-day DEMO workspace
      const launchResp = await fetch(`${baseUrl}/api/auth/demo-instant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vertical: 'WARUNG_SEMBAKO',
          selectedPlan: 'PRO',
          selectedAddOns: ['ADDON_WA_FONNTE'],
          waFonnteQuotaTier: '1000',
          trialAuthToken: regBody.trialAuthToken,
          source: 'mobile_apk',
        }),
      });
      assert.equal(launchResp.status, 200);
      const launchBody = (await launchResp.json()) as {
        authenticated?: boolean;
        accountScope?: string;
        token?: string;
        customer?: { email?: string; demoExpiresAt?: string; passwordDemo?: string };
      };
      assert.equal(launchBody.authenticated, true);
      assert.equal(launchBody.accountScope, 'DEMO');
      assert.equal(launchBody.customer?.email, 'budi-apk-trial@example.com');
      assert.equal(launchBody.customer?.passwordDemo, '••••••••');
      assert.ok(launchBody.customer?.demoExpiresAt);
      assert.ok(launchBody.token);

      // Verify /api/auth/check-availability flags master collision and already-registered active demo
      const availMasterResp = await fetch(`${baseUrl}/api/auth/check-availability`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'master', email: 'master@kasirakun.id' }),
      });
      assert.equal(availMasterResp.status, 200);
      const availMaster = (await availMasterResp.json()) as {
        usernameStatus?: string;
        emailStatus?: string;
        canRegister?: boolean;
      };
      assert.equal(availMaster.usernameStatus, 'INVALID');
      assert.equal(availMaster.emailStatus, 'MASTER_EXISTS');
      assert.equal(availMaster.canRegister, false);

      const availDupResp = await fetch(`${baseUrl}/api/auth/check-availability`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'budi-apk-trial@example.com' }),
      });
      assert.equal(availDupResp.status, 200);
      const availDup = (await availDupResp.json()) as {
        emailStatus?: string;
        suggestLogin?: boolean;
      };
      assert.equal(availDup.emailStatus, 'DEMO_ACTIVE');
      assert.equal(availDup.suggestLogin, true);

      // Verify CUSTOM_BLANK demo starts with 0 dummy products and custom business name
      const customLaunchResp = await fetch(`${baseUrl}/api/auth/demo-instant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vertical: 'KEDAI_MAKAN',
          selectedPlan: 'STARTER',
          selectedAddOns: [],
          trialAuthToken: regBody.trialAuthToken,
          demoStyle: 'CUSTOM_BLANK',
          customBusinessName: 'Kopi Mandiri Budi',
          initialCapital: '3500000',
          source: 'web',
        }),
      });
      assert.equal(customLaunchResp.status, 200);
      const customLaunchBody = (await customLaunchResp.json()) as {
        customer?: { demoStyle?: string };
        workspaces?: Array<{ tenant?: { name?: string }; products?: unknown[] }>;
      };
      assert.equal(customLaunchBody.customer?.demoStyle, 'CUSTOM_BLANK');
      assert.equal(customLaunchBody.workspaces?.[0]?.tenant?.name, 'Kopi Mandiri Budi');
      assert.equal(customLaunchBody.workspaces?.[0]?.products?.length, 0);

      // Verify Master Admin can list registered 7-day demo accounts, extend +7d, impersonate, and bypass demo registration
      const demoAccountsResp = await fetch(`${baseUrl}/api/master/demo-accounts`, {
        headers: masterAuthHeaders,
      });
      assert.equal(demoAccountsResp.status, 200);
      const demoAccountsBody = (await demoAccountsResp.json()) as {
        accounts?: Array<{
          id: string;
          email: string;
          passwordDemo?: string;
          demoStyle?: string;
        }>;
      };
      const budiRow = (demoAccountsBody.accounts || []).find(
        (acc) => acc.email === 'budi-apk-trial@example.com',
      );
      assert.ok(budiRow?.id);
      assert.equal(budiRow?.passwordDemo, '••••••••');

      const extendResp = await fetch(
        `${baseUrl}/api/master/demo-accounts/${budiRow.id}/extend`,
        {
          method: 'POST',
          headers: masterAuthHeaders,
          body: JSON.stringify({ days: 7 }),
        },
      );
      assert.equal(extendResp.status, 200);

      const impersonateResp = await fetch(
        `${baseUrl}/api/master/demo-accounts/${budiRow.id}/impersonate`,
        {
          method: 'POST',
          headers: masterAuthHeaders,
          body: JSON.stringify({}),
        },
      );
      assert.equal(impersonateResp.status, 200);
      const impersonateBody = (await impersonateResp.json()) as {
        authenticated?: boolean;
        customer?: { email?: string };
      };
      assert.equal(impersonateBody.authenticated, true);
      assert.equal(impersonateBody.customer?.email, 'budi-apk-trial@example.com');

      const masterBypassResp = await fetch(`${baseUrl}/api/auth/demo-instant`, {
        method: 'POST',
        headers: masterAuthHeaders,
        body: JSON.stringify({
          vertical: 'CUCI_KENDARAAN',
          selectedPlan: 'PRO',
          selectedAddOns: [],
          demoStyle: 'PRESET_DATA',
        }),
      });
      assert.equal(masterBypassResp.status, 200);
      const masterBypassBody = (await masterBypassResp.json()) as {
        authenticated?: boolean;
        workspaces?: Array<{ products?: unknown[] }>;
      };
      assert.equal(masterBypassBody.authenticated, true);
      assert.ok((masterBypassBody.workspaces?.[0]?.products?.length ?? 0) > 0);

      // Platform module freeze controls: defaults to freezing WhatsApp Otomatis & QRIS Dinamis/DOKU
      const modResp = await fetch(`${baseUrl}/api/platform/modules`);
      assert.equal(modResp.status, 200);
      const modJson = (await modResp.json()) as {
        frozenAddOnCodes?: string[];
        qrisDokuFrozen?: boolean;
        whatsappAutoFrozen?: boolean;
      };
      assert.equal(modJson.qrisDokuFrozen, true);
      assert.equal(modJson.whatsappAutoFrozen, true);
      assert.ok(modJson.frozenAddOnCodes?.includes('ADDON_WA_FONNTE'));
      assert.ok(modJson.frozenAddOnCodes?.includes('ADDON_NON_CASH_PAYMENT'));

      // Unauthenticated caller cannot mutate Master Admin module freeze config
      const unauthMutate = await fetch(`${baseUrl}/api/master/platform-modules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frozenAddOnCodes: [] }),
      });
      assert.ok(unauthMutate.status === 401 || unauthMutate.status === 403);

      // Authenticated calls to frozen QRIS & WhatsApp Fonnte endpoints must be blocked server-side with 403
      const qrisBlocked = await fetch(`${baseUrl}/api/qris/generate`, {
        method: 'POST',
        headers: masterAuthHeaders,
        body: JSON.stringify({ tenantId: 't-1', orderId: 'o-1', amount: 25000 }),
      });
      assert.equal(qrisBlocked.status, 403);

      const waBlocked = await fetch(`${baseUrl}/api/whatsapp/fonnte/send`, {
        method: 'POST',
        headers: masterAuthHeaders,
        body: JSON.stringify({ tenantId: 't-1', targetPhone: '081234567890', message: 'Halo' }),
      });
      assert.equal(waBlocked.status, 403);

      // Master Admin can unfreeze QRIS and then restore default freeze cleanly
      const updateResp = await fetch(`${baseUrl}/api/master/platform-modules`, {
        method: 'POST',
        headers: masterAuthHeaders,
        body: JSON.stringify({ frozenAddOnCodes: ['ADDON_WA_FONNTE'] }),
      });
      assert.equal(updateResp.status, 200);
      const updatedJson = (await updateResp.json()) as {
        frozenAddOnCodes?: string[];
        qrisDokuFrozen?: boolean;
        whatsappAutoFrozen?: boolean;
      };
      assert.equal(updatedJson.qrisDokuFrozen, false);
      assert.equal(updatedJson.whatsappAutoFrozen, true);

      const restoreResp = await fetch(`${baseUrl}/api/master/platform-modules`, {
        method: 'POST',
        headers: masterAuthHeaders,
        body: JSON.stringify({ frozenAddOnCodes: ['ADDON_WA_FONNTE', 'ADDON_NON_CASH_PAYMENT'] }),
      });
      assert.equal(restoreResp.status, 200);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      fs.rmSync(tempRoot, { recursive: true, force: true });
      delete process.env.KASIRAKUN_DATA_ROOT;
    }
  });
});

describe('Environment Mapping, Gateway Env Fallback & Neon Workspace Snapshot Sync', () => {
  it('synchronizes STANDARD_ENV_CATALOG and buildProductionEnvSnippet to the 17 Vercel + Neon + DOKU + Fonnte + Google keys', async () => {
    const { STANDARD_ENV_CATALOG } = await import('../server/env-secrets-routes.ts');
    const { buildProductionEnvSnippet, DEFAULT_INFRA_MIGRATION_CONFIG } = await import(
      './infra/pg-migration-builder.ts'
    );

    const catalogKeys = new Set(STANDARD_ENV_CATALOG.map((item) => item.key));
    const expectedKeys = [
      'DATABASE_URL',
      'DIRECT_URL',
      'AWS_ENDPOINT_URL_S3',
      'AWS_REGION',
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
      'S3_BUCKET',
      'BETTER_AUTH_SECRET',
      'BETTER_AUTH_URL',
      'MASTER_ADMIN_EMAIL',
      'MASTER_ADMIN_GOOGLE_EMAIL',
      'MASTER_ADMIN_PASSWORD',
      'DOKU_CLIENT_ID',
      'DOKU_SECRET_KEY',
      'DOKU_ENVIRONMENT',
      'FONNTE_TOKEN',
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
      'TURNSTILE_SITE_KEY',
      'TURNSTILE_SECRET_KEY',
      'ABLY_API_KEY',
      'UPSTASH_REDIS_REST_URL',
      'UPSTASH_REDIS_REST_TOKEN',
    ];
    assert.equal(STANDARD_ENV_CATALOG.length, expectedKeys.length);
    for (const key of expectedKeys) {
      assert.ok(catalogKeys.has(key), `Missing ${key} in STANDARD_ENV_CATALOG`);
    }

    const removedKeys = [
      'SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'R2_ACCOUNT_ID',
      'R2_ACCESS_KEY_ID',
      'MIDTRANS_SERVER_KEY',
      'MIDTRANS_CLIENT_KEY',
      'DUITKU_MERCHANT_CODE',
      'DUITKU_API_KEY',
      'TRIPAY_MERCHANT_CODE',
      'TRIPAY_API_KEY',
      'TRIPAY_PRIVATE_KEY',
      'GEMINI_API_KEY',
    ];
    for (const removed of removedKeys) {
      assert.equal(catalogKeys.has(removed), false, `Unused key ${removed} should be removed`);
    }

    const snippet = buildProductionEnvSnippet({
      ...DEFAULT_INFRA_MIGRATION_CONFIG,
      targetDbProvider: 'NEON_POSTGRES',
      targetStorageProvider: 'NEON_OBJECT_STORAGE',
    });
    for (const token of [
      'DATABASE_URL=',
      'DIRECT_URL=',
      'BETTER_AUTH_SECRET=',
      'BETTER_AUTH_URL=',
      'MASTER_ADMIN_EMAIL=',
      'MASTER_ADMIN_GOOGLE_EMAIL=',
      'MASTER_ADMIN_PASSWORD=',
      'AWS_ENDPOINT_URL_S3=',
      'AWS_REGION=',
      'AWS_ACCESS_KEY_ID=',
      'AWS_SECRET_ACCESS_KEY=',
      'S3_BUCKET=',
      'DOKU_CLIENT_ID=',
      'DOKU_SECRET_KEY=',
      'DOKU_ENVIRONMENT=',
      'FONNTE_TOKEN=',
      'GOOGLE_CLIENT_ID=',
      'GOOGLE_CLIENT_SECRET=',
      'TURNSTILE_SITE_KEY=',
      'TURNSTILE_SECRET_KEY=',
      'UPSTASH_REDIS_REST_URL=',
      'UPSTASH_REDIS_REST_TOKEN=',
    ]) {
      assert.ok(snippet.includes(token), `Missing ${token} in buildProductionEnvSnippet`);
    }
    assert.equal(snippet.includes('MIDTRANS_'), false);
    assert.equal(snippet.includes('DUITKU_'), false);
    assert.equal(snippet.includes('TRIPAY_'), false);
    assert.equal(snippet.includes('SUPABASE_'), false);
    assert.equal(snippet.includes('R2_'), false);
    assert.equal(snippet.includes('GEMINI_'), false);
  });

  it('resolves per-tenant encrypted DOKU payment credentials and falls back to platform env vars safely', async () => {
    const { encryptSecret } = await import('./payments/crypto.ts');
    const { hasRequiredGatewayCredentials, resolveEffectiveGatewayCredentials } = await import(
      './payments/gateway-credentials.ts'
    );

    const emptyDokuCfg = {
      provider: 'DOKU' as const,
      environment: 'SANDBOX' as const,
      merchantCode: null,
      encryptedServerKey: null,
      encryptedClientKey: null,
      encryptedPrivateKey: null,
    };

    const dokuFallback = resolveEffectiveGatewayCredentials(emptyDokuCfg, {
      DOKU_CLIENT_ID: 'BRN-0210-PROD',
      DOKU_SECRET_KEY: 'SK-PROD-9999',
      DOKU_ENVIRONMENT: 'PRODUCTION',
    });
    assert.equal(dokuFallback.merchantCode, 'BRN-0210-PROD');
    assert.equal(dokuFallback.serverKey, 'SK-PROD-9999');
    assert.equal(dokuFallback.environment, 'PRODUCTION');
    assert.equal(hasRequiredGatewayCredentials('DOKU', dokuFallback), true);

    const tenantDokuOverride = resolveEffectiveGatewayCredentials(
      {
        ...emptyDokuCfg,
        merchantCode: 'BRN-TENANT-1',
        encryptedServerKey: encryptSecret('SK-TENANT-SECRET'),
      },
      {
        DOKU_CLIENT_ID: 'BRN-0210-PROD',
        DOKU_SECRET_KEY: 'SK-PROD-9999',
      },
    );
    assert.equal(tenantDokuOverride.merchantCode, 'BRN-TENANT-1');
    assert.equal(tenantDokuOverride.serverKey, 'SK-TENANT-SECRET');

    const emptyMidtransCfg = {
      ...emptyDokuCfg,
      provider: 'MIDTRANS' as const,
    };
    const midtransFallback = resolveEffectiveGatewayCredentials(emptyMidtransCfg, {
      MIDTRANS_SERVER_KEY: 'Mid-server-live123',
      MIDTRANS_CLIENT_KEY: 'Mid-client-live123',
    });
    assert.equal(midtransFallback.serverKey, 'Mid-server-live123');
    assert.equal(midtransFallback.environment, 'PRODUCTION');
    assert.equal(hasRequiredGatewayCredentials('MIDTRANS', midtransFallback), true);
  });

  it('preserves and extracts full workspaceSnapshot inside Neon Tenant settings payload', async () => {
    const { buildTenantSettingsPayload, extractWorkspaceSnapshotFromSettings } = await import(
      './auth/postgres-sync.ts'
    );
    const hash = await hashAccountPassword('Pass1234');
    const prov = buildMasterProvisionedAccountAndWorkspace({
      accountScope: 'REAL',
      fullName: 'Siti Warung',
      email: 'siti@warung.id',
      password: 'Pass1234',
      businessName: 'Warung Siti Berkah',
      vertical: 'WARUNG_SEMBAKO',
      planCode: 'PRO',
      billingCycle: 'MONTHLY',
      passwordHash: hash,
    });

    const settingsPayload = buildTenantSettingsPayload({
      customer: prov.customer,
      workspace: prov.workspace,
    });
    const restored = extractWorkspaceSnapshotFromSettings(settingsPayload);
    assert.ok(restored);
    assert.equal(restored.tenant.id, prov.workspace.tenant.id);
    assert.equal(restored.tenant.name, 'Warung Siti Berkah');
    assert.equal(restored.accounts.length, prov.workspace.accounts.length);
    assert.equal(extractWorkspaceSnapshotFromSettings({}), null);
  });

  it('keeps vault secrets readable after BETTER_AUTH_SECRET is hydrated and parses bulk .env text', async () => {
    const { encryptSecret, decryptSecretWithFallback } = await import('./payments/crypto.ts');
    const { parseBulkEnvText } = await import('../server/env-secrets-routes.ts');

    const prevSecret = process.env.BETTER_AUTH_SECRET;
    try {
      delete process.env.BETTER_AUTH_SECRET;
      const encryptedBeforeSecret = encryptSecret('SB-Mid-server-TestKey123');
      process.env.BETTER_AUTH_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

      const fallbackRes = decryptSecretWithFallback(encryptedBeforeSecret);
      assert.equal(fallbackRes.plaintext, 'SB-Mid-server-TestKey123');
      assert.equal(fallbackRes.usedFallbackKey, true);

      const encryptedAfterSecret = encryptSecret('GOCSPX-RealGoogleSecret999');
      const primaryRes = decryptSecretWithFallback(encryptedAfterSecret);
      assert.equal(primaryRes.plaintext, 'GOCSPX-RealGoogleSecret999');
      assert.equal(primaryRes.usedFallbackKey, false);
    } finally {
      if (prevSecret === undefined) {
        delete process.env.BETTER_AUTH_SECRET;
      } else {
        process.env.BETTER_AUTH_SECRET = prevSecret;
      }
    }

    const parsed = parseBulkEnvText(`
      # Comment line
      GOOGLE_CLIENT_ID="12345.apps.googleusercontent.com"
      export GOOGLE_CLIENT_SECRET='GOCSPX-abc123'
      MIDTRANS_SERVER_KEY=SB-Mid-server-xyz999
      FONNTE_TOKEN=REPLACE_WITH_TOKEN
      EMPTY_VAL=
    `);
    assert.deepEqual(parsed, [
      { key: 'GOOGLE_CLIENT_ID', value: '12345.apps.googleusercontent.com' },
      { key: 'GOOGLE_CLIENT_SECRET', value: 'GOCSPX-abc123' },
      { key: 'MIDTRANS_SERVER_KEY', value: 'SB-Mid-server-xyz999' },
    ]);
  });

  it('prevents local vault restart deadlock across BETTER_AUTH_SECRET changes and derives identical Neon sync keys for pooler/direct URLs', async () => {
    const {
      deriveNeonSyncKey,
      encryptLocalVaultSecret,
      decryptLocalVaultSecret,
      encryptNeonVaultSecret,
      decryptNeonVaultSecret,
    } = await import('./payments/crypto.ts');

    const prevSecret = process.env.BETTER_AUTH_SECRET;
    try {
      process.env.BETTER_AUTH_SECRET = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      const localCipher = encryptLocalVaultSecret('postgresql://user:pass@ep-cool-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require');

      // Simulate container restart where OS env BETTER_AUTH_SECRET is absent or changed
      delete process.env.BETTER_AUTH_SECRET;
      assert.equal(
        decryptLocalVaultSecret(localCipher).plaintext,
        'postgresql://user:pass@ep-cool-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      );

      process.env.BETTER_AUTH_SECRET = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
      assert.equal(
        decryptLocalVaultSecret(localCipher).plaintext,
        'postgresql://user:pass@ep-cool-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      );
    } finally {
      if (prevSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
      else process.env.BETTER_AUTH_SECRET = prevSecret;
    }

    const pooledUrl =
      'postgresql://neondb_owner:secret123@ep-icy-lake-1234-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
    const directUrl =
      'postgresql://neondb_owner:secret123@ep-icy-lake-1234.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
    assert.deepEqual(deriveNeonSyncKey(pooledUrl), deriveNeonSyncKey(directUrl));

    const neonCipher = encryptNeonVaultSecret('GOCSPX-SyncedFromVercel', pooledUrl);
    assert.equal(decryptNeonVaultSecret(neonCipher, directUrl).plaintext, 'GOCSPX-SyncedFromVercel');
  });

  it('honors AI Studio .run.app requestOrigin even when BETTER_AUTH_URL is synced from Vercel and serves iframe popup done HTML', async () => {
    const aiOrigin = 'https://ais-dev-demo123.asia-southeast1.run.app';
    assert.equal(
      resolveBaseUrl(
        { BETTER_AUTH_URL: 'https://kasirku-umkm.vercel.app' },
        aiOrigin,
      ),
      aiOrigin,
    );
    assert.equal(
      resolveBaseUrl(
        { VERCEL: '1', BETTER_AUTH_URL: 'https://kasirku-umkm.vercel.app' },
        aiOrigin,
      ),
      'https://kasirku-umkm.vercel.app',
    );
    const localOrigins = buildTrustedOrigins({}, aiOrigin);
    assert.ok(localOrigins.includes(aiOrigin));
    assert.ok(localOrigins.includes('https://*.run.app'));

    const fs = await import('node:fs');
    const http = await import('node:http');
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kasirakun-popup-test-'));
    process.env.KASIRAKUN_SERVERLESS_ONLY = '1';
    process.env.KASIRAKUN_DATA_ROOT = tempRoot;
    const { default: vercelHandler } = await import('../../api/index.ts');
    const srv = http.createServer((req, res) => {
      void vercelHandler(req, res);
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const addr = srv.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    try {
      const popupResp = await fetch(`http://127.0.0.1:${port}/api/auth/oauth-popup-done?error=oauth_failed`);
      assert.equal(popupResp.status, 200);
      assert.ok((popupResp.headers.get('content-type') || '').includes('text/html'));
      const html = await popupResp.text();
      assert.ok(html.includes('KASIRAKUN_OAUTH_SUCCESS'));
      assert.ok(html.includes('window.opener.postMessage'));
      assert.ok(html.includes('/login?oauth_callback=1'));

      // Native APK callback (?native=1) must return Android deep link redirect page
      const nativePopupResp = await fetch(
        `http://127.0.0.1:${port}/api/auth/oauth-popup-done?native=1&error=oauth_failed`,
      );
      assert.equal(nativePopupResp.status, 200);
      const nativeHtml = await nativePopupResp.text();
      assert.ok(nativeHtml.includes('id.kasirakun.umkm://oauth-callback?error='));
      assert.ok(nativeHtml.includes('Buka Aplikasi KasirAkun UMKM'));

      // Capacitor CORS preflight must allow x-oauth-handoff for native OAuth exchange
      const corsResp = await fetch(`http://127.0.0.1:${port}/api/auth/better-auth/exchange`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://localhost',
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'x-oauth-handoff',
        },
      });
      assert.equal(corsResp.status, 204);
      assert.ok(
        (corsResp.headers.get('access-control-allow-headers') || '')
          .toLowerCase()
          .includes('x-oauth-handoff'),
      );

      // Native Google start route returns graceful deep-link error page when OAuth/DB not configured
      const nativeStartResp = await fetch(`http://127.0.0.1:${port}/api/auth/native-google-start`);
      assert.equal(nativeStartResp.status, 200);
      const nativeStartHtml = await nativeStartResp.text();
      assert.ok(nativeStartHtml.includes('id.kasirakun.umkm://oauth-callback?error='));

      // Play Store Digital Asset Links endpoint validates SHA-256 format cleanly
      const emptyLinksResp = await fetch(`http://127.0.0.1:${port}/.well-known/assetlinks.json`);
      assert.equal(emptyLinksResp.status, 200);
      assert.deepEqual(await emptyLinksResp.json(), []);

      const prevFp = process.env.ANDROID_APP_SHA256_FINGERPRINTS;
      const sampleFp =
        'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';
      process.env.ANDROID_APP_SHA256_FINGERPRINTS = `${sampleFp}, invalid-fp`;
      try {
        const linksResp = await fetch(`http://127.0.0.1:${port}/.well-known/assetlinks.json`);
        assert.equal(linksResp.status, 200);
        const linksJson = (await linksResp.json()) as Array<{
          target?: { package_name?: string; sha256_cert_fingerprints?: string[] };
        }>;
        assert.equal(linksJson.length, 1);
        assert.equal(linksJson[0].target?.package_name, 'id.kasirakun.umkm');
        assert.deepEqual(linksJson[0].target?.sha256_cert_fingerprints, [sampleFp]);
      } finally {
        if (prevFp === undefined) delete process.env.ANDROID_APP_SHA256_FINGERPRINTS;
        else process.env.ANDROID_APP_SHA256_FINGERPRINTS = prevFp;
      }

      // Invalid/expired handoff code must be rejected with 401
      const badExchange = await fetch(`http://127.0.0.1:${port}/api/auth/better-auth/exchange`, {
        headers: { 'x-oauth-handoff': 'invalid-code-xyz' },
      });
      assert.equal(badExchange.status, 401);

      // Dedicated force-logout endpoint must expire both standard and __Secure- Better Auth cookies
      const logoutResp = await fetch(`http://127.0.0.1:${port}/api/auth/force-logout`, {
        method: 'POST',
      });
      assert.equal(logoutResp.status, 200);
      const logoutBody = (await logoutResp.json()) as { ok?: boolean; signedOut?: boolean };
      assert.equal(logoutBody.ok, true);
      assert.equal(logoutBody.signedOut, true);
      const setCookies =
        typeof logoutResp.headers.getSetCookie === 'function'
          ? logoutResp.headers.getSetCookie()
          : [logoutResp.headers.get('set-cookie') || ''];
      const joinedCookies = setCookies.join('\n');
      assert.ok(joinedCookies.includes('better-auth.session_token=;'));
      assert.ok(joinedCookies.includes('__Secure-better-auth.session_token=;'));
      assert.ok(joinedCookies.includes('Max-Age=0'));
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      fs.rmSync(tempRoot, { recursive: true, force: true });
      delete process.env.KASIRAKUN_DATA_ROOT;
    }
  });
});



