import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCrmRetention, pickDefaultPromoOfferLabel } from './crm-retention-engine.ts';
import type { CrmCustomer, Order, Promotion } from '../../types/domain';

function makeOrder(partial: Partial<Order>): Order {
  return {
    id: partial.id ?? 'o-1',
    tenantId: 't-1',
    orderNumber: 'INV-001',
    orderSource: 'POS_CASHIER',
    tableId: null,
    customerName: partial.customerName ?? 'Umum',
    customerId: partial.customerId,
    customerPhoneWa: partial.customerPhoneWa,
    subtotal: partial.grandTotal ?? '100000.0000',
    discountAmount: '0.0000',
    serviceCharge: '0.0000',
    taxType: 'NONE',
    dppNilaiLain: '0.0000',
    taxAmount: '0.0000',
    grandTotal: partial.grandTotal ?? '100000.0000',
    totalCogs: '50000.0000',
    paymentStatus: partial.paymentStatus ?? 'PAID',
    kitchenStatus: 'SERVED',
    isReceiptPrinted: true,
    items: [],
    customAttributes: {},
    createdAt: partial.createdAt ?? '2026-06-01T10:00:00Z',
  };
}

test('computeCrmRetention classifies dormant 30+ day customers, VIP spenders, and generates valid wa.me links', () => {
  const customers: CrmCustomer[] = [
    {
      id: 'c-dormant',
      tenantId: 't-1',
      name: 'Ibu Dewi',
      phoneWa: '081234567890',
      totalSpend: '200000.0000',
      loyaltyPoints: 20,
      receivableBalance: '0.0000',
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'c-vip',
      tenantId: 't-1',
      name: 'Pak Hendra',
      phoneWa: '081987654321',
      totalSpend: '850000.0000',
      loyaltyPoints: 85,
      receivableBalance: '0.0000',
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'c-new',
      tenantId: 't-1',
      name: 'Sinta Baru',
      phoneWa: '',
      totalSpend: '0.0000',
      loyaltyPoints: 0,
      receivableBalance: '0.0000',
      createdAt: '2026-06-18T00:00:00Z',
    },
  ];

  const orders: Order[] = [
    makeOrder({
      id: 'o-old',
      customerId: 'c-dormant',
      customerName: 'Ibu Dewi',
      grandTotal: '200000.0000',
      createdAt: '2026-05-01T10:00:00Z', // 50 days before ref
    }),
    makeOrder({
      id: 'o-recent-vip',
      customerId: 'c-vip',
      customerName: 'Pak Hendra',
      grandTotal: '600000.0000',
      createdAt: '2026-06-15T10:00:00Z', // 5 days before ref
    }),
  ];

  const promos: Promotion[] = [
    {
      id: 'pr-1',
      tenantId: 't-1',
      name: 'Diskon Kangen 10%',
      code: 'KANGEN10',
      promoType: 'PERCENT',
      discountValue: '10.0000',
      minPurchase: '0.0000',
      isActive: true,
      autoApply: false,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];

  const promoLabel = pickDefaultPromoOfferLabel(promos);
  assert.equal(promoLabel, 'Diskon Kangen 10% (Kode: KANGEN10)');

  const summary = computeCrmRetention({
    customers,
    orders,
    businessName: 'Kedai Kopi Nusantara',
    promoOfferLabel: promoLabel,
    dormantDaysThreshold: 30,
    referenceDate: new Date('2026-06-20T10:00:00Z'),
  });

  assert.equal(summary.dormantCount, 1);
  assert.equal(summary.vipCount, 1);
  assert.equal(summary.reachableFollowUpCount, 2);

  // Dormant customer prioritized first
  assert.equal(summary.candidates[0].customerId, 'c-dormant');
  assert.equal(summary.candidates[0].segment, 'DORMANT');
  assert.equal(summary.candidates[0].daysSinceLastOrder, 50);
  assert.equal(summary.candidates[0].waFollowUpUrl?.startsWith('https://wa.me/6281234567890?text='), true);
  assert.equal(summary.candidates[0].suggestedMessage.includes('KANGEN10'), true);

  // VIP prioritized second
  assert.equal(summary.candidates[1].customerId, 'c-vip');
  assert.equal(summary.candidates[1].segment, 'VIP');
  assert.equal(summary.candidates[1].waFollowUpUrl?.startsWith('https://wa.me/6281987654321?text='), true);

  // New contact without phone has null WA url
  assert.equal(summary.candidates[2].segment, 'NEW_CONTACT');
  assert.equal(summary.candidates[2].waFollowUpUrl, null);
});
