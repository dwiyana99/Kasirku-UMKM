import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { PasskeyChallengeStore } from '../lib/auth/passkey-service.ts';

function collectTsFiles(targetPath: string, out: string[]): void {
  if (!fs.existsSync(targetPath)) return;
  const stat = fs.statSync(targetPath);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(targetPath)) {
      collectTsFiles(path.join(targetPath, entry), out);
    }
    return;
  }
  if ((targetPath.endsWith('.ts') || targetPath.endsWith('.mts')) && !targetPath.endsWith('.test.ts')) {
    out.push(targetPath);
  }
}

test('all server & shared ESM TypeScript modules use explicit file extensions on relative imports', () => {
  const root = process.cwd();
  const scanRoots = [
    path.join(root, 'api'),
    path.join(root, 'server.ts'),
    path.join(root, 'src', 'middleware.ts'),
    path.join(root, 'src', 'data'),
    path.join(root, 'src', 'lib'),
    path.join(root, 'src', 'server'),
    path.join(root, 'src', 'types'),
  ];

  const files: string[] = [];
  for (const r of scanRoots) {
    collectTsFiles(r, files);
  }
  assert.ok(files.length >= 20, `Expected at least 20 backend/shared TS files, found ${files.length}`);

  const offenders: Array<{ file: string; line: number; specifier: string }> = [];
  const importStatementRe = /^(?:import|export)\s+.*?\sfrom\s+['"](\.[^'"]+)['"]|^(?:import|export)\s+['"](\.[^'"]+)['"]/;

  for (const filePath of files) {
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    let multilineImportSpec = '';
    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      const singleLineMatch = importStatementRe.exec(trimmed);
      if (singleLineMatch) {
        const spec = singleLineMatch[1] || singleLineMatch[2];
        if (spec && !/\.(?:ts|mts|js|mjs|cjs|json)$/.test(spec)) {
          offenders.push({
            file: path.relative(root, filePath),
            line: i + 1,
            specifier: spec,
          });
        }
        continue;
      }

      if (/^}\s*from\s+['"](\.[^'"]+)['"]/.test(trimmed)) {
        const multiMatch = /^}\s*from\s+['"](\.[^'"]+)['"]/.exec(trimmed);
        multilineImportSpec = multiMatch?.[1] || '';
        if (multilineImportSpec && !/\.(?:ts|mts|js|mjs|cjs|json)$/.test(multilineImportSpec)) {
          offenders.push({
            file: path.relative(root, filePath),
            line: i + 1,
            specifier: multilineImportSpec,
          });
        }
      }
    }
  }

  assert.deepEqual(
    offenders,
    [],
    `Found extensionless relative imports that break Node ESM on Vercel: ${JSON.stringify(offenders)}`,
  );
});

test('PasskeyChallengeStore verifies HMAC-signed challenges across separate serverless instances and blocks replay', () => {
  const prevSecret = process.env.KASIRAKUN_DB_SESSION_SECRET;
  process.env.KASIRAKUN_DB_SESSION_SECRET = 'test-cross-lambda-passkey-secret-0123456789abcdef';

  try {
    const lambdaA = new PasskeyChallengeStore(60_000);
    const lambdaB = new PasskeyChallengeStore(60_000);

    const issued = lambdaA.issue({
      challenge: 'webauthn-challenge-xyz',
      purpose: 'LOGIN',
      rpId: 'kasirakun.vercel.app',
      expectedOrigins: ['https://kasirakun.vercel.app'],
      targetTab: 'CUSTOMER',
      nowMs: 1_000_000,
    });

    // Separate Lambda instance B verifies the challenge even without sharing in-memory Map
    const consumed = lambdaB.consume(issued.challengeId, 'LOGIN', 1_010_000);
    assert.ok(consumed, 'Expected Lambda B to verify HMAC-signed challengeId issued by Lambda A');
    assert.equal(consumed.challenge, 'webauthn-challenge-xyz');
    assert.equal(consumed.rpId, 'kasirakun.vercel.app');

    // Replay on Lambda B must be rejected
    const replay = lambdaB.consume(issued.challengeId, 'LOGIN', 1_011_000);
    assert.equal(replay, null, 'Replaying the same challengeId on Lambda B must be blocked');
  } finally {
    if (prevSecret === undefined) {
      delete process.env.KASIRAKUN_DB_SESSION_SECRET;
    } else {
      process.env.KASIRAKUN_DB_SESSION_SECRET = prevSecret;
    }
  }
});

test('GitHub Actions Android APK/AAB workflow never references secrets.* inside step/job if: expressions', () => {
  const wfPath = path.join(process.cwd(), '.github', 'workflows', 'android-playstore-aab.yml');
  const content = fs.readFileSync(wfPath, 'utf8');
  const lines = content.split(/\r?\n/);

  const badIfLines = lines
    .map((line, idx) => ({ line: line.trim(), num: idx + 1 }))
    .filter((item) => /^if\s*:/.test(item.line) && item.line.includes('secrets.'));

  assert.deepEqual(
    badIfLines,
    [],
    `Found invalid GitHub Actions if: expression referencing secrets.*: ${JSON.stringify(badIfLines)}`,
  );
  assert.ok(content.includes('assembleDebug bundleRelease'), 'Workflow must build both debug APK and release AAB');
  assert.ok(content.includes('app-debug.apk'), 'Workflow must upload debug APK artifact');
  assert.ok(content.includes('app-release.aab'), 'Workflow must upload release AAB artifact');
  assert.ok(content.includes('android.permission.BLUETOOTH_CONNECT'), 'Workflow must declare Android 12+ BLUETOOTH_CONNECT permission');
  assert.ok(
    content.includes('android.permission.BLUETOOTH_SCAN') && content.includes('neverForLocation'),
    'Workflow must declare BLUETOOTH_SCAN with neverForLocation for Play Store compliance',
  );
  assert.ok(
    content.includes('android.permission.BLUETOOTH\\"') && content.includes('maxSdkVersion=\\"30\\"'),
    'Workflow must declare legacy Android <= 11 Bluetooth permission capped at maxSdkVersion 30',
  );
  assert.ok(
    content.includes('android.hardware.bluetooth\\"') && content.includes('android.hardware.bluetooth_le') && content.includes('required=\\"false\\"'),
    'Workflow must mark Bluetooth hardware features as optional (required=false) for Play Store compatibility',
  );
});
