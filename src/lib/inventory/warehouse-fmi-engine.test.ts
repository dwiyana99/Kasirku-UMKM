import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import type { Order, Product } from '../../types/domain.ts';
import {
  applyStockDeltaToSplit,
  classifyInventoryMovementSpeed,
  resolveProductStockSplit,
  transferWarehouseAndShelf,
} from './warehouse-fmi-engine.ts';

function makeProduct(overrides: Partial<Product> & { id: string; name: string }): Product {
  return {
    id: overrides.id,
    tenantId: 't-1',
    sku: overrides.sku ?? overrides.id.toUpperCase(),
    barcodeQr: overrides.barcodeQr ?? `BC-${overrides.id.toUpperCase()}`,
    name: overrides.name,
    description: overrides.description ?? '',
    categoryId: overrides.categoryId ?? 'cat-umum',
    itemType: overrides.itemType ?? 'RETAIL_GOODS',
    unit: overrides.unit ?? 'pcs',
    costPriceAvg: overrides.costPriceAvg ?? '10000.0000',
    sellingPrice: overrides.sellingPrice ?? '15000.0000',
    stockQty: overrides.stockQty ?? '50.0000',
    warehouseQty: overrides.warehouseQty,
    shelfQty: overrides.shelfQty,
    minStockAlert: overrides.minStockAlert ?? '5.0000',
    isAvailable: overrides.isAvailable ?? true,
    isLuxuryGoods: false,
    isTaxExempt: false,
    customAttributes: overrides.customAttributes ?? {},
    createdAt: overrides.createdAt ?? '2026-08-01T00:00:00.000Z',
  };
}

function makeOrder(
  id: string,
  items: Array<{ productId: string; qty: string; unitPrice: string }>,
  createdAt: string,
  paymentStatus: Order['paymentStatus'] = 'PAID'
): Order {
  return {
    id,
    tenantId: 't-1',
    orderNumber: `INV-${id}`,
    orderSource: 'POS_CASHIER',
    tableId: null,
    customerName: 'Pelanggan',
    subtotal: '100000.0000',
    discountAmount: '0.0000',
    serviceCharge: '0.0000',
    taxType: 'NONE',
    dppNilaiLain: '0.0000',
    taxAmount: '0.0000',
    grandTotal: '100000.0000',
    totalCogs: '50000.0000',
    paymentStatus,
    kitchenStatus: 'SERVED',
    isReceiptPrinted: true,
    customAttributes: {},
    items: items.map((it, idx) => ({
      id: `oi-${id}-${idx}`,
      orderId: id,
      productId: it.productId,
      itemNameSnapshot: it.productId,
      qty: it.qty,
      unitPrice: it.unitPrice,
      unitCogs: '10000.0000',
    })),
    createdAt,
  };
}

describe('Pergudangan Pro Engine — Gudang vs Rak & FMI/SMI/DMI', () => {
  it('resolves explicit warehouseQty and shelfQty accurately', () => {
    const prod = makeProduct({
      id: 'p1',
      name: 'Beras 5kg',
      stockQty: '40.0000',
      warehouseQty: '30.0000',
      shelfQty: '10.0000',
    });
    const split = resolveProductStockSplit(prod);
    assert.equal(split.totalQty, '40.0000');
    assert.equal(split.warehouseQty, '30.0000');
    assert.equal(split.shelfQty, '10.0000');
    assert.equal(split.shelfRatioPct, 25);
    assert.equal(split.needsShelfRefill, false);
  });

  it('auto-splits legacy product without explicit warehouseQty/shelfQty so sum === total', () => {
    const prod = makeProduct({
      id: 'p2',
      name: 'Minyak Goreng 1L',
      stockQty: '20.0000',
      minStockAlert: '4.0000',
    });
    const split = resolveProductStockSplit(prod);
    const sum = new Decimal(split.warehouseQty).plus(new Decimal(split.shelfQty));
    assert.equal(sum.toFixed(4), '20.0000');
    assert.ok(new Decimal(split.shelfQty).gt(0));
    assert.ok(new Decimal(split.warehouseQty).gt(0));
  });

  it('transfers stock cleanly between Gudang and Rak without changing totalQty', () => {
    const prod = makeProduct({
      id: 'p3',
      name: 'Gula Pasir 1kg',
      stockQty: '50.0000',
      warehouseQty: '40.0000',
      shelfQty: '10.0000',
    });

    const toShelf = transferWarehouseAndShelf({
      product: prod,
      qty: '15',
      direction: 'TO_SHELF',
    });
    assert.equal(toShelf.warehouseQty, '25.0000');
    assert.equal(toShelf.shelfQty, '25.0000');
    assert.equal(toShelf.totalQty, '50.0000');

    const backToWh = transferWarehouseAndShelf({
      product: { ...prod, warehouseQty: toShelf.warehouseQty, shelfQty: toShelf.shelfQty },
      qty: '5',
      direction: 'TO_WAREHOUSE',
    });
    assert.equal(backToWh.warehouseQty, '30.0000');
    assert.equal(backToWh.shelfQty, '20.0000');
    assert.equal(backToWh.totalQty, '50.0000');
  });

  it('throws when transferring more than available warehouse or shelf stock', () => {
    const prod = makeProduct({
      id: 'p4',
      name: 'Teh Celup',
      stockQty: '12.0000',
      warehouseQty: '4.0000',
      shelfQty: '8.0000',
    });
    assert.throws(() =>
      transferWarehouseAndShelf({ product: prod, qty: '10', direction: 'TO_SHELF' })
    );
    assert.throws(() =>
      transferWarehouseAndShelf({ product: prod, qty: '9', direction: 'TO_WAREHOUSE' })
    );
  });

  it('applies POS sales delta to shelf first then overflows into warehouse', () => {
    const prod = makeProduct({
      id: 'p5',
      name: 'Mie Instan',
      stockQty: '25.0000',
      warehouseQty: '20.0000',
      shelfQty: '5.0000',
    });
    const afterSale = applyStockDeltaToSplit({ product: prod, delta: '-8' });
    assert.equal(afterSale.shelfQty, '0.0000');
    assert.equal(afterSale.warehouseQty, '17.0000');
    assert.equal(afterSale.stockQty, '17.0000');

    const afterRestock = applyStockDeltaToSplit({
      product: { ...prod, ...afterSale },
      delta: '10',
      preferredAddBucket: 'WAREHOUSE',
    });
    assert.equal(afterRestock.warehouseQty, '27.0000');
    assert.equal(afterRestock.shelfQty, '0.0000');
    assert.equal(afterRestock.stockQty, '27.0000');
  });

  it('classifies FMI, SMI, and DMI accurately with Decimal.js stock value & velocity', () => {
    const nowIso = '2026-08-20T12:00:00.000Z';
    const recentIso = '2026-08-18T10:00:00.000Z';

    const products: Product[] = [
      makeProduct({
        id: 'fast',
        name: 'Galon Air Mineral',
        stockQty: '30.0000',
        warehouseQty: '25.0000',
        shelfQty: '5.0000',
        costPriceAvg: '15000.0000',
        sellingPrice: '20000.0000',
      }),
      makeProduct({
        id: 'slow',
        name: 'Kecap Manis Botol',
        stockQty: '20.0000',
        warehouseQty: '10.0000',
        shelfQty: '10.0000',
        costPriceAvg: '12000.0000',
        sellingPrice: '16000.0000',
      }),
      makeProduct({
        id: 'dead',
        name: 'Pembersih Kaca Jadul',
        stockQty: '15.0000',
        warehouseQty: '10.0000',
        shelfQty: '5.0000',
        costPriceAvg: '20000.0000',
        sellingPrice: '28000.0000',
      }),
    ];

    const orders: Order[] = [
      makeOrder('o1', [{ productId: 'fast', qty: '45.0000', unitPrice: '20000.0000' }], recentIso),
      makeOrder('o2', [{ productId: 'slow', qty: '2.0000', unitPrice: '16000.0000' }], recentIso),
    ];

    const summary = classifyInventoryMovementSpeed({
      products,
      orders,
      lookbackDays: 30,
      nowIso,
    });

    assert.equal(summary.totalTrackedItems, 3);
    assert.equal(summary.fmiCount, 1);
    assert.equal(summary.smiCount, 1);
    assert.equal(summary.dmiCount, 1);
    assert.equal(summary.dmiStockValue, '300000.0000');

    const fastItem = summary.items.find((i) => i.productId === 'fast')!;
    const slowItem = summary.items.find((i) => i.productId === 'slow')!;
    const deadItem = summary.items.find((i) => i.productId === 'dead')!;

    assert.equal(fastItem.classification, 'FMI');
    assert.equal(slowItem.classification, 'SMI');
    assert.equal(deadItem.classification, 'DMI');
    assert.equal(deadItem.daysOfStockRemaining, null);
    assert.equal(fastItem.dailyVelocity, '1.5000');
  });

  it('ignores VOID orders and excludes SERVICE_FREELANCE items from FMI/SMI/DMI', () => {
    const retail = makeProduct({ id: 'p-retail', name: 'Beras 5kg' });
    const service = makeProduct({
      id: 'p-svc',
      name: 'Jasa Desain',
      itemType: 'SERVICE_FREELANCE',
    });
    const voidOrd = makeOrder(
      'o-void',
      [{ productId: 'p-retail', qty: '99.0000', unitPrice: '15000.0000' }],
      '2026-08-19T10:00:00.000Z',
      'VOID'
    );

    const summary = classifyInventoryMovementSpeed({
      products: [retail, service],
      orders: [voidOrd],
      lookbackDays: 30,
      nowIso: '2026-08-20T12:00:00.000Z',
    });

    assert.equal(summary.totalTrackedItems, 1);
    assert.equal(summary.items[0]?.productId, 'p-retail');
    assert.equal(summary.items[0]?.classification, 'DMI');
    assert.equal(summary.items[0]?.unitsSold, '0.0000');
  });
});

