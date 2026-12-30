import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAndroidDeviceUserAgent,
  isInAppBrowserUserAgent,
  isIosDeviceUserAgent,
  resolvePwaInstallStrategy,
} from './install-platform';

test('resolvePwaInstallStrategy suppresses direct install when already in standalone mode', () => {
  const strategy = resolvePwaInstallStrategy({
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/125.0.0.0 Mobile Safari/537.36',
    isStandalone: true,
    hasNativePrompt: true,
  });
  assert.equal(strategy.channel, 'INSTALLED');
  assert.equal(strategy.canTriggerDirectPrompt, false);
});

test('resolvePwaInstallStrategy enables 1-click native prompt whenever beforeinstallprompt is available', () => {
  const strategy = resolvePwaInstallStrategy({
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/125.0.0.0 Mobile Safari/537.36',
    isStandalone: false,
    hasNativePrompt: true,
  });
  assert.equal(strategy.channel, 'NATIVE_PROMPT');
  assert.equal(strategy.buttonLabel, 'Download Aplikasi');
  assert.equal(strategy.canTriggerDirectPrompt, true);
});

test('resolvePwaInstallStrategy detects iPhone Safari and returns 3-step iOS guide', () => {
  const ua =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  assert.equal(isIosDeviceUserAgent(ua), true);
  assert.equal(isInAppBrowserUserAgent(ua), false);

  const strategy = resolvePwaInstallStrategy({
    userAgent: ua,
    isStandalone: false,
    hasNativePrompt: false,
  });
  assert.equal(strategy.channel, 'IOS_SAFARI');
  assert.equal(strategy.steps.length, 3);
  assert.equal(strategy.canTriggerDirectPrompt, false);
});

test('resolvePwaInstallStrategy detects WhatsApp/Instagram in-app WebView and provides copy-link recovery', () => {
  const ua =
    'Mozilla/5.0 (Linux; Android 13; SM-A525F Build/TP1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 Instagram 298.0.0.31.110';
  assert.equal(isInAppBrowserUserAgent(ua), true);
  assert.equal(isAndroidDeviceUserAgent(ua), true);

  const strategy = resolvePwaInstallStrategy({
    userAgent: ua,
    isStandalone: false,
    hasNativePrompt: false,
  });
  assert.equal(strategy.channel, 'IN_APP_BROWSER');
  assert.equal(strategy.showCopyLinkAction, true);
  assert.ok(strategy.steps.length >= 3);
});

test('resolvePwaInstallStrategy falls back to clear desktop install steps when native prompt has not fired', () => {
  const ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
  const strategy = resolvePwaInstallStrategy({
    userAgent: ua,
    isStandalone: false,
    hasNativePrompt: false,
  });
  assert.equal(strategy.channel, 'BROWSER_MENU_FALLBACK');
  assert.equal(strategy.buttonLabel, 'Download Aplikasi');
  assert.equal(strategy.showCopyLinkAction, true);
});
