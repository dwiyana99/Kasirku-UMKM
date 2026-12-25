import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import { createInitialWorkspaces } from '../../data/seedData.ts';
import { buildProductStockCard } from './stock-card-engine.ts';
import {
  computeTotalVariantStock,
  generateVariantCombinations,
} from '../catalog/variant-matrix-engine.ts';
import {
  buildCatalogXlsxTemplateBytes,
  parseCatalogSpreadsheetBuffer,
} from '../catalog/excel-catalog-engine.ts';
import { computeSalesIntelligence } from '../analytics/sales-intelligence-engine.ts';
import {
  evaluateMonthlyClosingReadiness,
  isDateInLockedPeriod,
} from '../accounting/period-lock-engine.ts';
import { processOrderCheckout } from '../pos/checkout-service.ts';

describe('Retail Modern POS Engines (Stock Card, Variants, Excel, Sales Intel, Period Lock, EDC/Marketplace)', () => {
  it('builds exact chronological Stock Card running balance from InventoryMovements', () => {
    const ws = createInitialWorkspaces()[0];
    const prod = { ...ws.products[0], stockQty: '15.0000' };
    const report = buildProductStockCard({
      product: prod,
      inventoryMovements: [
        {
          id: 'm1',
          tenantId: ws.tenant.id,
          productId: prod.id,
          movementType: 'IN_PURCHASE',
          qtyChange: '10.0000',
          unitCost: prod.costPriceAvg,
          referenceId: 'po-1',
          createdAt: '2026-12-20T09:00:00.000Z',
        },
        {
          id: 'm2',
          tenantId: ws.tenant.id,
          productId: prod.id,
          movementType: 'OUT_SALE',
          qtyChange: '-3.0000',
          unitCost: prod.costPriceAvg,
          referenceId: 'ord-1',
          createdAt: '2026-12-21T14:00:00.000Z',
        },
      ],
    });

    // Opening should be 15 - (10 - 3) = 8
    assert.equal(new Decimal(report.openingBalance).toNumber(), 8);
    assert.equal(new Decimal(report.totalIn).toNumber(), 10);
    assert.equal(new Decimal(report.totalOut).toNumber(), 3);
    assert.equal(new Decimal(report.closingBalance).toNumber(), 15);
    assert.equal(report.rows.length, 2);
    // Newest first in rows: row[0] is m2 with runningBalance 15, row[1] is m1 with runningBalance 18
    assert.equal(new Decimal(report.rows[0].runningBalance).toNumber(), 15);
    assert.equal(new Decimal(report.rows[1].runningBalance).toNumber(), 18);
  });

  it('generates variant matrix combinations and deducts exact variant stock during checkout', () => {
    const ws = createInitialWorkspaces()[0];
    const variants = generateVariantCombinations({
      groups: [
        { name: 'Ukuran', values: ['M', 'L'] },
        { name: 'Warna', values: ['Hitam', 'Putih'] },
      ],
      baseSku: 'KAOS',
      baseSellingPrice: '75000',
      baseCostPrice: '45000',
    });
    assert.equal(variants.length, 4);
    variants[0].stockQty = '10.0000';
    variants[1].stockQty = '5.0000';
    assert.equal(new Decimal(computeTotalVariantStock(variants)).toNumber(), 15);

    const parentProd = {
      ...ws.products[0],
      id: 'prod-kaos',
      name: 'Kaos Polos',
      itemType: 'RETAIL_GOODS' as const,
      sellingPrice: '75000.0000',
      costPriceAvg: '45000.0000',
      stockQty: '15.0000',
      variantMatrix: variants,
    };

    const checkout = processOrderCheckout({
      tenant: ws.tenant,
      products: [parentProd],
      recipes: [],
      accounts: ws.accounts,
      cart: [
        {
          productId: parentProd.id,
          qty: 2,
          variantId: variants[0].id,
          variantName: variants[0].name,
        },
      ],
      orderSource: 'POS_CASHIER',
      paymentMethod: 'EDC_CARD',
      paymentNote: 'BCA EDC #4421',
      salesChannel: 'SHOPEE',
      channelCommissionFee: '7500',
      customerName: 'Budi',
      journalSeqStart: 1,
    });

    // Variant 0 stock reduced 10 -> 8, parent total reduced 15 -> 13
    const updatedParent = checkout.updatedProducts.find((p) => p.id === parentProd.id)!;
    assert.equal(new Decimal(updatedParent.stockQty).toNumber(), 13);
    assert.equal(
      new Decimal(updatedParent.variantMatrix!.find((v) => v.id === variants[0].id)!.stockQty).toNumber(),
      8
    );
    assert.ok(checkout.order.items[0].itemNameSnapshot.includes(variants[0].name));
    assert.equal(checkout.order.salesChannel, 'SHOPEE');

    // Journal MUST be strictly balanced (SUM(debit) === SUM(credit)) including marketplace commission
    for (const je of checkout.newJournalEntries) {
      let dr = new Decimal(0);
      let cr = new Decimal(0);
      for (const l of je.lines) {
        dr = dr.plus(new Decimal(l.debit));
        cr = cr.plus(new Decimal(l.credit));
      }
      assert.ok(dr.eq(cr), `Journal ${je.entryNumber} imbalanced: DR ${dr} vs CR ${cr}`);
    }
    // Revenue journal should route net received to 1102 and commission to 6104
    const revJe = checkout.newJournalEntries[0];
    assert.ok(revJe.lines.some((l) => l.accountCodeSnapshot === '1102' && new Decimal(l.debit).gt(0)));
    assert.ok(revJe.lines.some((l) => l.accountCodeSnapshot === '6104' && new Decimal(l.debit).eq(7500)));
  });

  it('builds real .xlsx catalog template and parses it back cleanly', () => {
    const bytes = buildCatalogXlsxTemplateBytes();
    assert.ok(bytes.byteLength > 500, 'Expected valid .xlsx zip payload');
    const parsed = parseCatalogSpreadsheetBuffer(bytes);
    assert.equal(parsed.errorRows.length, 0);
    assert.equal(parsed.validRows.length, 3);
    assert.equal(parsed.validRows[0].sku, 'BRG-001');
    assert.equal(new Decimal(parsed.validRows[1].sellingPrice).toNumber(), 38500);
    assert.equal(parsed.validRows[1].expiryDate, '2027-06-30');
  });

  it('computes Sales Intelligence (peak hour, top products, slow movers, days of cover, channels)', () => {
    const ws = createInitialWorkspaces()[0];
    const intel = computeSalesIntelligence({
      orders: ws.orders,
      products: ws.products,
      nowIso: '2026-12-24T15:00:00.000Z',
    });
    assert.equal(intel.hourlyTraffic.length, 18); // 06:00..23:00
    assert.ok(intel.paidOrderCount >= 0);
    assert.ok(Array.isArray(intel.topProducts));
    assert.ok(Array.isArray(intel.channelBreakdown));
  });

  it('evaluates Monthly Period Lock guard and closing readiness checklist', () => {
    const ws = createInitialWorkspaces()[0];
    const lockedCheck = isDateInLockedPeriod('2026-11-15', [
      {
        monthKey: '2026-11',
        closedAt: '2026-12-01T00:00:00.000Z',
        closedBy: 'owner@demo.id',
        netProfitSnapshot: '5000000.0000',
        totalRevenueSnapshot: '20000000.0000',
      },
    ]);
    assert.equal(lockedCheck.locked, true);
    assert.equal(isDateInLockedPeriod('2026-12-15', [lockedCheck.period!]).locked, false);

    const readiness = evaluateMonthlyClosingReadiness({
      monthKey: '2026-12',
      orders: ws.orders,
      expenses: ws.expenses,
      cashierShifts: [],
      recurringExpenses: [],
      closedPeriods: [],
    });
    assert.equal(readiness.isLocked, false);
    assert.equal(readiness.checklist.length, 3);
  });
});
