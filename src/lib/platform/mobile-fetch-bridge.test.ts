import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNativeGoogleStartUrl,
  buildNativeOAuthCallbackUrl,
  extractOAuthHandoffFromDeepLink,
  normalizeMobileApiBaseUrl,
  resolveMobileApiUrl,
  resolveMobileRealtimeUrl,
} from './mobile-fetch-bridge.ts';

test('normalizeMobileApiBaseUrl strips trailing slash and rejects unsafe schemes', () => {
  assert.equal(normalizeMobileApiBaseUrl('https://kasirakun.vercel.app/'), 'https://kasirakun.vercel.app');
  assert.equal(normalizeMobileApiBaseUrl('http://10.0.2.2:3000///'), 'http://10.0.2.2:3000');
  assert.equal(normalizeMobileApiBaseUrl('javascript:alert(1)'), '');
  assert.equal(normalizeMobileApiBaseUrl('   '), '');
});

test('resolveMobileApiUrl rewrites /api routes only when mobile API base URL is configured', () => {
  assert.equal(resolveMobileApiUrl('/api/catalog/master/bundle', ''), '/api/catalog/master/bundle');
  assert.equal(
    resolveMobileApiUrl('/api/catalog/master/bundle', 'https://kasirakun.vercel.app/'),
    'https://kasirakun.vercel.app/api/catalog/master/bundle',
  );
  assert.equal(
    resolveMobileApiUrl('/api/auth/session', 'https://kasirakun.vercel.app'),
    'https://kasirakun.vercel.app/api/auth/session',
  );
  assert.equal(
    resolveMobileRealtimeUrl('/api/realtime/events?channel=display:b-1', 'https://kasirakun.vercel.app'),
    'https://kasirakun.vercel.app/api/realtime/events?channel=display:b-1',
  );
  // Non-API local bundle assets stay local inside Capacitor
  assert.equal(resolveMobileApiUrl('/pwa-192x192.png', 'https://kasirakun.vercel.app'), '/pwa-192x192.png');
  assert.equal(resolveMobileApiUrl('/assets/app.js', 'https://kasirakun.vercel.app'), '/assets/app.js');
});

test('native Android OAuth URLs and deep link parser match only id.kasirakun.umkm://oauth-callback', () => {
  assert.equal(
    buildNativeGoogleStartUrl('https://kasirku-umkm-psi.vercel.app/'),
    'https://kasirku-umkm-psi.vercel.app/api/auth/native-google-start',
  );
  assert.equal(
    buildNativeOAuthCallbackUrl('https://kasirku-umkm-psi.vercel.app/'),
    'https://kasirku-umkm-psi.vercel.app/api/auth/oauth-popup-done?native=1',
  );
  assert.deepEqual(
    extractOAuthHandoffFromDeepLink('id.kasirakun.umkm://oauth-callback?handoffCode=abc.def'),
    { matched: true, handoffCode: 'abc.def' },
  );
  assert.deepEqual(
    extractOAuthHandoffFromDeepLink('id.kasirakun.umkm://oauth-callback?error=Dibatalkan'),
    { matched: true, error: 'Dibatalkan' },
  );
  assert.deepEqual(
    extractOAuthHandoffFromDeepLink('https://evil.example/oauth-callback?handoffCode=abc'),
    { matched: false },
  );
  assert.deepEqual(
    extractOAuthHandoffFromDeepLink('id.kasirakun.umkm://other-host?handoffCode=abc'),
    { matched: false },
  );
});
