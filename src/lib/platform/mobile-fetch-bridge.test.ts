import assert from 'node:assert/strict';
import test from 'node:test';
import {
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
