import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUpgradeFromTrialUrl,
  detectStandalonePwaMode,
  evaluateDemoTrialStatus,
  isRouteAllowedWhenTrialExpired,
  MOBILE_TRIAL_DURATION_DAYS,
} from './app-experience';

test('MOBILE_TRIAL_DURATION_DAYS is 7 days', () => {
  assert.equal(MOBILE_TRIAL_DURATION_DAYS, 7);
});

test('detectStandalonePwaMode detects installed PWA across display-mode, iOS, and TWA', () => {
  assert.equal(
    detectStandalonePwaMode({
      matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
      navigator: { standalone: false },
      documentReferrer: '',
    }),
    true,
  );
  assert.equal(
    detectStandalonePwaMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true },
      documentReferrer: '',
    }),
    true,
  );
  assert.equal(
    detectStandalonePwaMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
      documentReferrer: 'android-app://com.android.chrome/',
    }),
    true,
  );
  assert.equal(
    detectStandalonePwaMode({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
      documentReferrer: 'https://google.com/',
    }),
    false,
  );
});

test('evaluateDemoTrialStatus returns ok state for active 7-day trial', () => {
  const now = Date.parse('2026-12-01T00:00:00.000Z');
  const expires = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
  const res = evaluateDemoTrialStatus(expires, now);
  assert.equal(res.hasExpiry, true);
  assert.equal(res.isExpired, false);
  assert.equal(res.daysLeft, 7);
  assert.equal(res.urgency, 'ok');
  assert.equal(res.shortLabel, 'Sisa 7 hari uji coba');
});

test('evaluateDemoTrialStatus marks <= 2 days remaining as ending_soon', () => {
  const now = Date.parse('2026-12-01T00:00:00.000Z');
  const expires = new Date(now + 36 * 60 * 60 * 1000).toISOString();
  const res = evaluateDemoTrialStatus(expires, now);
  assert.equal(res.isExpired, false);
  assert.equal(res.daysLeft, 2);
  assert.equal(res.urgency, 'ending_soon');
  assert.equal(res.shortLabel, 'Sisa 2 hari uji coba');
});

test('evaluateDemoTrialStatus shows hours remaining when < 24h left', () => {
  const now = Date.parse('2026-12-01T00:00:00.000Z');
  const expires = new Date(now + 5 * 60 * 60 * 1000).toISOString();
  const res = evaluateDemoTrialStatus(expires, now);
  assert.equal(res.isExpired, false);
  assert.equal(res.hoursLeft, 5);
  assert.equal(res.urgency, 'ending_soon');
  assert.equal(res.shortLabel, 'Sisa 5 jam uji coba');
});

test('evaluateDemoTrialStatus flags expired trial when past expiry', () => {
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  const expires = '2026-12-08T00:00:00.000Z';
  const res = evaluateDemoTrialStatus(expires, now);
  assert.equal(res.hasExpiry, true);
  assert.equal(res.isExpired, true);
  assert.equal(res.daysLeft, 0);
  assert.equal(res.urgency, 'expired');
  assert.equal(res.shortLabel, 'Masa percobaan habis');
});

test('evaluateDemoTrialStatus handles missing or invalid expiry gracefully', () => {
  assert.equal(evaluateDemoTrialStatus(null).hasExpiry, false);
  assert.equal(evaluateDemoTrialStatus('not-a-date').hasExpiry, false);
});

test('isRouteAllowedWhenTrialExpired allows purchase, billing, auth and legal routes only', () => {
  assert.equal(isRouteAllowedWhenTrialExpired('/onboarding?mode=real'), true);
  assert.equal(isRouteAllowedWhenTrialExpired('/billing'), true);
  assert.equal(isRouteAllowedWhenTrialExpired('/login'), true);
  assert.equal(isRouteAllowedWhenTrialExpired('/dashboard'), false);
  assert.equal(isRouteAllowedWhenTrialExpired('/pos'), false);
  assert.equal(isRouteAllowedWhenTrialExpired('/accounting'), false);
});

test('buildUpgradeFromTrialUrl builds clean upgrade URL preserving selections', () => {
  const url = buildUpgradeFromTrialUrl({
    vertical: 'KEDAI_MAKAN',
    plan: 'PRO',
    addOns: ['ADDON_RESTO_QR_KDS', 'ADDON_WA_FONNTE'],
    waTier: '10000',
    reason: 'expired',
  });
  assert.ok(url.startsWith('/onboarding?'));
  assert.ok(url.includes('mode=real'));
  assert.ok(url.includes('from=demo_expired'));
  assert.ok(url.includes('vertical=KEDAI_MAKAN'));
  assert.ok(url.includes('plan=PRO'));
  assert.ok(url.includes('waTier=10000'));
});
