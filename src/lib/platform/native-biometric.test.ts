import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NATIVE_BIOMETRIC_META_KEY,
  readNativeBiometricMeta,
  removeNativeBiometricMeta,
  translateNativeBiometricError,
  writeNativeBiometricMeta,
} from './native-biometric.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('native biometric metadata persists only non-sensitive display fields', () => {
  const store = createMemoryStorage();
  writeNativeBiometricMeta(
    {
      enabled: true,
      email: ' Owner@Warung.ID ',
      fullName: 'Budi Santoso',
      role: 'CUSTOMER',
      deviceLabel: '<b>HP Kasir</b>',
      enabledAt: '2026-12-18T10:00:00.000Z',
    },
    store,
  );

  const raw = store.getItem(NATIVE_BIOMETRIC_META_KEY) || '';
  assert.ok(!raw.includes('token'));
  assert.ok(!raw.includes('password'));
  assert.ok(!raw.includes('<b>'));

  const parsed = readNativeBiometricMeta(store);
  assert.deepEqual(parsed, {
    enabled: true,
    email: 'owner@warung.id',
    fullName: 'Budi Santoso',
    role: 'CUSTOMER',
    deviceLabel: 'bHP Kasir/b',
    enabledAt: '2026-12-18T10:00:00.000Z',
  });

  removeNativeBiometricMeta(store);
  assert.equal(readNativeBiometricMeta(store), null);
});

test('readNativeBiometricMeta rejects malformed or unknown role entries', () => {
  const store = createMemoryStorage();
  store.setItem(NATIVE_BIOMETRIC_META_KEY, '{"enabled":true,"email":"a@b.id","role":"GUEST"}');
  assert.equal(readNativeBiometricMeta(store), null);

  store.setItem(NATIVE_BIOMETRIC_META_KEY, 'not-json');
  assert.equal(readNativeBiometricMeta(store), null);
});

test('translateNativeBiometricError returns clear Indonesian messages', () => {
  assert.equal(
    translateNativeBiometricError(new Error('User canceled authentication'), 'UNLOCK'),
    'Verifikasi sidik jari dibatalkan.',
  );
  assert.equal(
    translateNativeBiometricError(new Error('Biometry not enrolled'), 'ENABLE'),
    'Belum ada sidik jari yang terdaftar di Pengaturan HP Anda.',
  );
  assert.equal(
    translateNativeBiometricError(new Error('Too many attempts lockout'), 'UNLOCK'),
    'Terlalu banyak percobaan gagal. Coba lagi sebentar atau masuk dengan kata sandi.',
  );
});
