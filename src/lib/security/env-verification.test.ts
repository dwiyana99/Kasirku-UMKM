import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateEnvVerification, maskEnvPreview } from './env-verification.ts';

test('maskEnvPreview never exposes full secret values', () => {
  const masked = maskEnvPreview('AXxxAA1234567890secretToken99', true);
  assert.ok(masked.includes('••••'));
  assert.ok(!masked.includes('secretToken'));
  assert.equal(maskEnvPreview('', true), 'Belum diisi');
});

test('evaluateEnvVerification accurately reports active Upstash SSE, Vercel domain match, and missing keys without leaking secrets', () => {
  const report = evaluateEnvVerification({
    env: {
      VERCEL: '1',
      VERCEL_ENV: 'production',
      UPSTASH_REDIS_REST_URL: 'https://demo-sg.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'AXxxVerySecretToken123456',
      DATABASE_URL: 'postgresql://user:pass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      DIRECT_URL: 'postgresql://user:pass@ep-demo.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      BETTER_AUTH_SECRET: 'super_secret_random_32_chars_long_key',
      BETTER_AUTH_URL: 'https://kasirakun.vercel.app',
      MASTER_ADMIN_EMAIL: 'master@kasirakun.id',
      MASTER_ADMIN_PASSWORD: 'StrongMasterPassword2026!',
      GOOGLE_CLIENT_ID: 'your-google-client-id', // placeholder!
    },
    host: 'kasirakun.vercel.app',
    origin: 'https://kasirakun.vercel.app',
    neonDbWokenDuringCheck: false,
  });

  assert.equal(report.runtimeEnvironment, 'VERCEL_PRODUCTION');
  assert.equal(report.betterAuthUrlMatchesHost, true);
  assert.equal(report.neonDbWokenDuringCheck, false);
  assert.equal(report.summary.sseUpstashConfigured, true);
  assert.equal(report.summary.neonDatabaseConfigured, true);
  assert.equal(report.summary.googleOAuthConfigured, false);
  assert.equal(report.summary.requiredActive, report.summary.requiredTotal);

  const sseGroup = report.groups.find((g) => g.id === 'SSE_UPSTASH');
  assert.ok(sseGroup);
  assert.equal(sseGroup.status, 'READY');
  assert.equal(sseGroup.wakesNeonDb, false);

  // Ensure no raw secret value appears anywhere in serialized report
  const serialized = JSON.stringify(report);
  assert.ok(!serialized.includes('AXxxVerySecretToken123456'));
  assert.ok(!serialized.includes('super_secret_random_32_chars_long_key'));
  assert.ok(!serialized.includes('StrongMasterPassword2026!'));
});
