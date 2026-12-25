import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUrlWithSyncedTab,
  resolveTabFromSearch,
  tabValueToUrlSlug,
} from './url-tab-sync.ts';

test('resolveTabFromSearch restores exact Master Admin and UMKM tab from URL query string across refreshes', () => {
  const masterTabs = [
    'CUSTOMERS',
    'ACCOUNTS',
    'ABLY_REALTIME',
    'ENV_SECRETS',
    'ENV_CHECK',
    'DOCS_GUIDE',
  ] as const;

  // Exact kebab-case slug (default format written to URL)
  assert.equal(
    resolveTabFromSearch({
      search: '?tab=env-secrets',
      allowedTabs: masterTabs,
      defaultTab: 'CUSTOMERS',
    }),
    'ENV_SECRETS',
  );

  // Uppercase / underscore variant also resolves cleanly
  assert.equal(
    resolveTabFromSearch({
      search: '?tab=ABLY_REALTIME',
      allowedTabs: masterTabs,
      defaultTab: 'CUSTOMERS',
    }),
    'ABLY_REALTIME',
  );

  // Unknown or empty tab safely falls back to default
  assert.equal(
    resolveTabFromSearch({
      search: '?tab=non-existent-tab',
      allowedTabs: masterTabs,
      defaultTab: 'CUSTOMERS',
    }),
    'CUSTOMERS',
  );
  assert.equal(
    resolveTabFromSearch({
      search: '',
      allowedTabs: masterTabs,
      defaultTab: 'CUSTOMERS',
    }),
    'CUSTOMERS',
  );

  // Legacy aliases in SettingsPage (?tab=wa, ?tab=whatsapp, ?tab=plan)
  const settingsTabs = ['PROFILE_RECEIPT', 'PAYMENTS_WA', 'PLAN_ADVANCED'] as const;
  assert.equal(
    resolveTabFromSearch({
      search: '?tab=whatsapp',
      allowedTabs: settingsTabs,
      defaultTab: 'PROFILE_RECEIPT',
      aliases: { wa: 'PAYMENTS_WA', whatsapp: 'PAYMENTS_WA', plan: 'PLAN_ADVANCED' },
    }),
    'PAYMENTS_WA',
  );
  assert.equal(
    resolveTabFromSearch({
      search: '?tab=plan',
      allowedTabs: settingsTabs,
      defaultTab: 'PROFILE_RECEIPT',
      aliases: { wa: 'PAYMENTS_WA', whatsapp: 'PAYMENTS_WA', plan: 'PLAN_ADVANCED' },
    }),
    'PLAN_ADVANCED',
  );
});

test('buildUrlWithSyncedTab preserves unrelated query params and strips param when returning to defaultTab', () => {
  assert.equal(tabValueToUrlSlug('ENV_SECRETS'), 'env-secrets');

  // Adds ?tab=env-secrets on Master Admin
  assert.equal(
    buildUrlWithSyncedTab({
      pathname: '/master',
      search: '',
      nextTab: 'ENV_SECRETS',
      defaultTab: 'CUSTOMERS',
    }),
    '/master?tab=env-secrets',
  );

  // Preserves existing unrelated query params (e.g., sub-tab or filter)
  assert.equal(
    buildUrlWithSyncedTab({
      pathname: '/master',
      search: '?tab=docs-guide',
      paramKey: 'doc',
      nextTab: 'API_KEYS',
      defaultTab: 'PROMPT',
    }),
    '/master?tab=docs-guide&doc=api-keys',
  );

  // Removes query param cleanly when returning to defaultTab
  assert.equal(
    buildUrlWithSyncedTab({
      pathname: '/master',
      search: '?tab=env-secrets',
      nextTab: 'CUSTOMERS',
      defaultTab: 'CUSTOMERS',
    }),
    '/master',
  );
});
