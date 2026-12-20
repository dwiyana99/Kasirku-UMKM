import test from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import { DEFAULT_CHART_OF_ACCOUNTS } from '../../../prisma/seed.ts';
import { ACTIVE_VERTICAL_DEFINITIONS } from '../verticals/vertical-registry.ts';
import { buildBlankRealWorkspace } from './blank-workspace-builder.ts';

test('buildBlankRealWorkspace creates zero-dummy clean real structure for every UMKM vertical', () => {
  for (const v of ACTIVE_VERTICAL_DEFINITIONS) {
    const ws = buildBlankRealWorkspace({
      tenantId: `trial-tnt-${v.id.toLowerCase()}`,
      ownerAccountId: 'cust-trial-1',
      businessName: `${v.shortLabel} Uji Coba`,
      vertical: v.id,
      accountScope: 'REAL',
      subscriptionPlan: 'PRO',
      runtime: 'CAPACITOR_ANDROID',
    });

    assert.equal(ws.products.length, 0, `${v.id} trial workspace must start with 0 dummy products`);
    assert.equal(ws.orders.length, 0, `${v.id} trial workspace must start with 0 dummy orders`);
    assert.equal(ws.expenses.length, 0, `${v.id} trial workspace must start with 0 dummy expenses`);
    assert.equal(ws.accounts.length, DEFAULT_CHART_OF_ACCOUNTS.length);
    assert.ok(ws.categories.length >= 1, `${v.id} must initialize categories`);
    assert.equal(ws.branches?.length, 1);
    assert.equal(ws.tenant.accountScope, 'REAL');
    assert.equal(ws.tenant.settings.syncPolicy?.mode, 'DAILY_SCHEDULED');
  }
});

test('buildBlankRealWorkspace initializes balanced opening capital ledger and keeps RESTORAN+QR on DAILY_SCHEDULED with SSE live relay', () => {
  const ws = buildBlankRealWorkspace({
    tenantId: 'real-tnt-resto-1',
    ownerAccountId: 'cust-owner-1',
    businessName: 'Resto Nusantara 2',
    vertical: 'RESTORAN',
    accountScope: 'REAL',
    subscriptionPlan: 'PRO',
    activeAddOns: ['ADDON_RESTO_QR_KDS'],
    runtime: 'CAPACITOR_ANDROID',
    initialCapital: '10000000',
  });

  assert.equal(ws.tenant.settings.syncPolicy?.mode, 'DAILY_SCHEDULED');
  assert.equal(ws.tables.length, 4);
  assert.equal(ws.journalEntries.length, 1);

  const debitSum = ws.journalEntries[0].lines.reduce(
    (acc, l) => acc.plus(new Decimal(l.debit)),
    new Decimal(0)
  );
  const creditSum = ws.journalEntries[0].lines.reduce(
    (acc, l) => acc.plus(new Decimal(l.credit)),
    new Decimal(0)
  );
  assert.equal(debitSum.toFixed(4), '10000000.0000');
  assert.equal(creditSum.toFixed(4), '10000000.0000');
});
