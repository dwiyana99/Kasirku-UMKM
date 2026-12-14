import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateCodeCaptchaChallenge,
  isTurnstileConfigured,
  issueHumanVerifiedTicket,
  verifyCodeCaptchaAnswer,
  verifyHumanChallengePayload,
  verifyHumanVerifiedTicket,
  verifyTurnstileToken,
} from './captcha-service.ts';

describe('Human Verification Service (Simple Code CAPTCHA + Cloudflare Turnstile)', () => {
  it('generates a readable 5-char SVG captcha and verifies case-insensitively with single-use replay protection', () => {
    const ch = generateCodeCaptchaChallenge();
    assert.equal(ch._codeForTestOnly.length, 5);
    assert.ok(ch.svgDataUrl.startsWith('data:image/svg+xml;base64,'));
    assert.ok(ch.challengeToken.includes('.'));

    // Wrong answer rejected
    const wrong = verifyCodeCaptchaAnswer(ch.challengeToken, 'ZZZZZ');
    assert.equal(wrong.ok, false);

    // Correct answer accepted (even lowercase with spaces)
    const ok = verifyCodeCaptchaAnswer(ch.challengeToken, ` ${ch._codeForTestOnly.toLowerCase()} `);
    assert.equal(ok.ok, true);
    assert.equal(ok.mode, 'code');

    // Replay of same challenge token rejected
    const replay = verifyCodeCaptchaAnswer(ch.challengeToken, ch._codeForTestOnly);
    assert.equal(replay.ok, false);
  });

  it('rejects tampered or expired captcha tokens', () => {
    const pastTime = Date.now() - 10 * 60 * 1000;
    const expired = generateCodeCaptchaChallenge(pastTime);
    const expiredRes = verifyCodeCaptchaAnswer(expired.challengeToken, expired._codeForTestOnly);
    assert.equal(expiredRes.ok, false);

    const fresh = generateCodeCaptchaChallenge();
    const tamperedToken = `${fresh.challengeToken.slice(0, -4)}AAAA`;
    const tamperedRes = verifyCodeCaptchaAnswer(tamperedToken, fresh._codeForTestOnly);
    assert.equal(tamperedRes.ok, false);
  });

  it('issues and validates single-use human verification tickets', () => {
    const issued = issueHumanVerifiedTicket('code');
    assert.ok(issued.ticket.includes('.'));

    const first = verifyHumanVerifiedTicket(issued.ticket);
    assert.equal(first.ok, true);

    const second = verifyHumanVerifiedTicket(issued.ticket);
    assert.equal(second.ok, false);
  });

  it('detects Cloudflare Turnstile configuration and verifies Turnstile tokens cleanly', async () => {
    assert.equal(isTurnstileConfigured({}), false);
    assert.equal(
      isTurnstileConfigured({ TURNSTILE_SITE_KEY: '0x4AAAAAA', TURNSTILE_SECRET_KEY: '' }),
      false
    );
    assert.equal(
      isTurnstileConfigured({
        TURNSTILE_SITE_KEY: '0x4AAAAAA-real-site-key',
        TURNSTILE_SECRET_KEY: '0x4AAAAAA-real-secret-key',
      }),
      true
    );

    const mockFetchOk = (async () =>
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;

    const okRes = await verifyTurnstileToken(
      'cf-token-valid',
      '127.0.0.1',
      {
        TURNSTILE_SITE_KEY: '0x4AAAAAA-real-site-key',
        TURNSTILE_SECRET_KEY: '0x4AAAAAA-real-secret-key',
      },
      mockFetchOk
    );
    assert.equal(okRes.ok, true);
    assert.equal(okRes.mode, 'turnstile');

    const mockFetchFail = (async () =>
      new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;

    const failRes = await verifyTurnstileToken(
      'cf-token-bad',
      '127.0.0.1',
      {
        TURNSTILE_SITE_KEY: '0x4AAAAAA-real-site-key',
        TURNSTILE_SECRET_KEY: '0x4AAAAAA-real-secret-key',
      },
      mockFetchFail
    );
    assert.equal(failRes.ok, false);

    // Unified payload verifier rejects empty payload
    const emptyRes = await verifyHumanChallengePayload({}, { env: {} });
    assert.equal(emptyRes.ok, false);
  });
});
