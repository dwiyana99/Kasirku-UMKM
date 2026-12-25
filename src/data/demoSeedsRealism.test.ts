/**
 * Comprehensive Financial Realism & Double-Entry Audit across ALL 23 Demo UMKM Workspaces
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import { createInitialCustomers, createInitialWorkspaces } from './seedData.ts';
import {
  computeCashReconciliationBreakdown,
  generateThreeTierFinancialReport,
} from '../lib/accounting/journal-engine.ts';
import { computeTier1PeriodReport } from '../lib/accounting/tier1-period-report.ts';
import { computePhysicalInventoryValuation, getDemoDateContext } from './demoRealismBuilder.ts';

test('All 25 demo workspaces satisfy double-entry balance, cash reconciliation, inventory traceability, and non-empty period transactions', () => {
  const workspaces = createInitialWorkspaces();
  const customers = createInitialCustomers();
  const dateCtx = getDemoDateContext();

  assert.ok(workspaces.length >= 24, `Expected at least 24 demo workspaces, got ${workspaces.length}`);
  assert.ok(customers.length >= 24, `Expected at least 24 demo customers, got ${customers.length}`);

  const buahWs = workspaces.find((w) => w.tenant.vertical === 'TOKO_BUAH_SAYUR');
  const dupaWs = workspaces.find((w) => w.tenant.vertical === 'TOKO_DUPA_SEMBAHYANG');
  assert.ok(buahWs, 'TOKO_BUAH_SAYUR demo workspace must exist');
  assert.ok(dupaWs, 'TOKO_DUPA_SEMBAHYANG demo workspace must exist');
  assert.ok((buahWs.promotions ?? []).length >= 2, 'TOKO_BUAH_SAYUR demo must include time-limited promos');
  assert.ok((dupaWs.promotions ?? []).length >= 2, 'TOKO_DUPA_SEMBAHYANG demo must include time-limited promos');

  for (const ws of workspaces) {
    const label = `${ws.tenant.name} (${ws.tenant.vertical} / ${ws.tenant.id})`;

    // 1. Every journal entry must be POSTED and balanced
    assert.ok(ws.journalEntries.length >= 2, `${label}: expected >= 2 journal entries`);
    for (const je of ws.journalEntries) {
      assert.equal(je.status, 'POSTED', `${label}: journal ${je.entryNumber} must be POSTED`);
      let d = new Decimal(0);
      let c = new Decimal(0);
      for (const line of je.lines) {
        d = d.plus(new Decimal(line.debit || '0'));
        c = c.plus(new Decimal(line.credit || '0'));
      }
      assert.ok(
        d.equals(c),
        `${label}: journal ${je.entryNumber} unbalanced D=${d.toFixed(4)} C=${c.toFixed(4)}`
      );
    }

    // 2. Three-tier report accounting equation must balance (Aset = Liabilitas + Ekuitas)
    const report = generateThreeTierFinancialReport(
      ws.accounts,
      ws.journalEntries,
      ws.orders,
      ws.expenses,
      ws.fixedAssets
    );
    assert.equal(
      report.tier2.isEquationBalanced,
      true,
      `${label}: Neraca equation diff = ${report.tier2.equationDiff}`
    );
    assert.ok(
      new Decimal(report.tier1.netProfit).gt(0),
      `${label}: netProfit must be > 0, got ${report.tier1.netProfit} (grossProfit=${report.tier1.grossProfit}, opEx=${report.tier1.operatingExpenses})`
    );
    assert.ok(
      new Decimal(report.tier1.netProfit).gt(0),
      `${label}: netProfit must be > 0, got ${report.tier1.netProfit} (grossProfit=${report.tier1.grossProfit}, opEx=${report.tier1.operatingExpenses})`
    );

    // 3. Non-empty orders & expenses anchored inside the active calendar month
    assert.ok(ws.orders.length >= 3, `${label}: expected >= 3 itemized orders, got ${ws.orders.length}`);
    assert.ok(ws.expenses.length >= 2, `${label}: expected >= 2 operational expenses, got ${ws.expenses.length}`);

    const paidOrders = ws.orders.filter((o) => o.paymentStatus === 'PAID');
    assert.ok(paidOrders.length >= 3, `${label}: expected >= 3 PAID orders`);
    for (const ord of paidOrders) {
      assert.ok(
        ord.createdAt.startsWith(dateCtx.monthPrefix),
        `${label}: order ${ord.orderNumber} (${ord.createdAt}) should be in ${dateCtx.monthPrefix}`
      );
      assert.ok(ord.items.length >= 1, `${label}: order ${ord.orderNumber} must have items`);
    }

    for (const exp of ws.expenses) {
      assert.ok(
        exp.expenseDate.startsWith(dateCtx.monthPrefix),
        `${label}: expense ${exp.id} (${exp.expenseDate}) should be in ${dateCtx.monthPrefix}`
      );
    }

    // 4. Cash & Bank Reconciliation: Opening + CashIn - CashOut === Ending Cash
    const cashRecon = computeCashReconciliationBreakdown(ws.journalEntries);
    assert.equal(
      cashRecon.reconciledDiff,
      '0.0000',
      `${label}: cash reconciliation diff must be 0.0000, got ${cashRecon.reconciledDiff}`
    );
    assert.equal(
      cashRecon.endingCashTotal,
      report.tier3.endingCashBalance,
      `${label}: cashRecon ending (${cashRecon.endingCashTotal}) != tier3 ending (${report.tier3.endingCashBalance})`
    );
    assert.ok(new Decimal(cashRecon.endingKas).gte(0), `${label}: negative 1101 Kas (${cashRecon.endingKas})`);
    assert.ok(new Decimal(cashRecon.endingBank).gte(0), `${label}: negative 1102 Bank (${cashRecon.endingBank})`);
    assert.ok(new Decimal(cashRecon.endingQris).gte(0), `${label}: negative 1103 QRIS (${cashRecon.endingQris})`);

    // 5. Tier-1 Monthly Period Report consistency
    const tier1Monthly = computeTier1PeriodReport({
      orders: ws.orders,
      expenses: ws.expenses,
      products: ws.products,
      accounts: ws.accounts,
      period: 'MONTHLY',
    });
    assert.ok(new Decimal(tier1Monthly.netSales).gt(0), `${label}: Monthly netSales must be > 0`);
    assert.equal(
      tier1Monthly.orderCount,
      paidOrders.length,
      `${label}: Tier1 monthly orderCount (${tier1Monthly.orderCount}) != paidOrders (${paidOrders.length})`
    );

    // 6. Fixed Asset 1201 / 1202 reconciliation with active fixedAssets list
    if (ws.fixedAssets.length > 0) {
      const ledger1201 = new Decimal(
        report.tier2.assets.find((a) => a.code === '1201')?.amount ?? '0'
      );
      const ledger1202 = new Decimal(
        report.tier2.assets.find((a) => a.code === '1202')?.amount ?? '0'
      ).abs();
      const assetsCost = ws.fixedAssets.reduce(
        (s, fa) => s.plus(new Decimal(fa.acquisitionCost || '0')),
        new Decimal(0)
      );
      const assetsDepr = ws.fixedAssets.reduce(
        (s, fa) => s.plus(new Decimal(fa.accumulatedDepreciation || '0')),
        new Decimal(0)
      );
      assert.ok(
        ledger1201.minus(assetsCost).abs().lte('1'),
        `${label}: 1201 ledger (${ledger1201}) != fixedAssets cost (${assetsCost})`
      );
      assert.ok(
        ledger1202.minus(assetsDepr).abs().lte('1'),
        `${label}: 1202 ledger (${ledger1202}) != fixedAssets accumDepr (${assetsDepr})`
      );
    }

    // 7. Inventory stock qty non-negative & branchStocks reconcile with product.stockQty
    for (const prod of ws.products) {
      assert.ok(
        new Decimal(prod.stockQty || '0').gte(0),
        `${label}: negative stockQty for ${prod.name}: ${prod.stockQty}`
      );
      if (prod.itemType !== 'SERVICE_FREELANCE' && prod.itemType !== 'MENU_ITEM' && (ws.branches ?? []).length > 0) {
        const bsRows = (ws.branchStocks ?? []).filter((bs) => bs.productId === prod.id);
        const bsSum = bsRows.reduce((s, r) => s.plus(new Decimal(r.stockQty || '0')), new Decimal(0));
        assert.ok(
          bsSum.minus(new Decimal(prod.stockQty || '0')).abs().lte('0.01'),
          `${label}: branchStocks sum (${bsSum}) != product.stockQty (${prod.stockQty}) for ${prod.name}`
        );
      }
    }

    // 8. Inventory ledger (1105 + 1108 + 1110) reconciles with physical stock valuation (+ in-transit transfers)
    const ledger1105 = new Decimal(report.tier2.assets.find((a) => a.code === '1105')?.amount ?? '0');
    const ledger1108 = new Decimal(report.tier2.assets.find((a) => a.code === '1108')?.amount ?? '0');
    const ledger1110 = new Decimal(report.tier2.assets.find((a) => a.code === '1110')?.amount ?? '0');
    const inTransitValue = (ws.stockTransfers ?? [])
      .filter((t) => t.status === 'IN_TRANSIT')
      .reduce(
        (s, t) =>
          s.plus(
            t.items.reduce(
              (is, item) =>
                is.plus(new Decimal(item.shippedQty || '0').times(new Decimal(item.unitCostAtShip || '0'))),
              new Decimal(0)
            )
          ),
        new Decimal(0)
      );
    const physicalVal = new Decimal(computePhysicalInventoryValuation(ws.products));
    const totalInvLedger = ledger1105.plus(ledger1108).plus(ledger1110);
    const expectedTotalInv = physicalVal.plus(inTransitValue);
    assert.ok(
      totalInvLedger.minus(expectedTotalInv).abs().lte('5'),
      `${label}: inventory ledger 1105+1108+1110 (${totalInvLedger.toFixed(2)}) != physical+transit (${expectedTotalInv.toFixed(2)})`
    );
  }
});
