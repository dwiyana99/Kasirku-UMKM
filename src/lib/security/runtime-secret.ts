/**
 * Runtime CSPRNG Secret Key Manager (Zero Hardcoded Secrets)
 *
 * When deployment environment variables are unset (e.g. local preview or pre-config),
 * generates a unique 256-bit cryptographically random key per installation/data-root
 * and stores it on disk with `0600` permissions (never committed or hardcoded in source).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

interface PersistedRuntimeKeys {
  version: number;
  keys: Record<string, string>;
}

const memoryKeysByRoot = new Map<string, Record<string, string>>();

function resolveSecretsDir(): string {
  const custom = (process.env.KASIRAKUN_DATA_ROOT || '').trim();
  if (custom) return path.resolve(custom);
  const isServerless = Boolean(
    process.env.VERCEL ||
      process.env.NOW_REGION ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT,
  );
  if (isServerless) {
    return path.join(os.tmpdir(), 'kasirakun-data', 'db');
  }
  return path.resolve(process.cwd(), '.data', 'db');
}

function loadOrInitKeysMap(dir: string): Record<string, string> {
  const normalizedDir = path.resolve(dir);
  const cached = memoryKeysByRoot.get(normalizedDir);
  if (cached) return cached;

  const keyFile = path.join(normalizedDir, '.runtime_hmac_keys.json');
  let keys: Record<string, string> = {};
  try {
    if (fs.existsSync(keyFile)) {
      const parsed = JSON.parse(fs.readFileSync(keyFile, 'utf8')) as PersistedRuntimeKeys;
      if (parsed && typeof parsed.keys === 'object' && parsed.keys) {
        keys = { ...parsed.keys };
      }
    }
  } catch {
    keys = {};
  }

  memoryKeysByRoot.set(normalizedDir, keys);
  return keys;
}

function persistKeysMap(dir: string, keys: Record<string, string>): void {
  const normalizedDir = path.resolve(dir);
  const keyFile = path.join(normalizedDir, '.runtime_hmac_keys.json');
  try {
    fs.mkdirSync(normalizedDir, { recursive: true });
    const tmp = `${keyFile}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ version: 1, keys } satisfies PersistedRuntimeKeys, null, 2),
      { encoding: 'utf8', mode: 0o600 },
    );
    fs.renameSync(tmp, keyFile);
  } catch {
    // Non-fatal on read-only containers; in-memory CSPRNG key stays active
  }
}

/**
 * Returns a stable, installation-unique 64-char hex (256-bit) CSPRNG key for `purpose`.
 * Never uses any static hardcoded string.
 */
export function getRuntimeSecretHex(purpose: string): string {
  const dir = resolveSecretsDir();
  const keys = loadOrInitKeysMap(dir);
  const existing = keys[purpose];
  if (typeof existing === 'string' && /^[0-9a-f]{64}$/i.test(existing)) {
    return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  keys[purpose] = generated;
  memoryKeysByRoot.set(path.resolve(dir), keys);
  persistKeysMap(dir, keys);
  return generated;
}

export function getRuntimeAes256KeyBuffer(purpose = 'local-aes256-vault'): Buffer {
  return Buffer.from(getRuntimeSecretHex(purpose), 'hex');
}
