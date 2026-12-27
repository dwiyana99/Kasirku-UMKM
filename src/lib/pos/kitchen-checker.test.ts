import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../../types/domain.ts';
import {
  buildKitchenCheckerEscPosBytes,
  buildKitchenCheckerEscPosText,
  isFoodAndBeverageVertical,
} from './kitchen-checker.ts';

function makeSampleOrder(): Order {
  return {
    id: 'ord-chk-1',
    tenantId: 'ten-resto',
    orderNumber: 'INV-2026-0091',
    orderSource: 'POS_CASHIER',
    customerName: 'Bapak Dimas',
    tableId: 'tbl-5',
    tableNumber: '05',
    subtotal: '78000.0000',
    discountAmount: '0.0000',
    serviceCharge: '3900.0000',
    dppNilaiLain: '0.0000',
    taxType: 'PB1_RESTO_10',
    taxAmount: '8190.0000',
    grandTotal: '90090.0000',
    totalCogs: '32000.0000',
    paymentStatus: 'PAID',
    kitchenStatus: 'PENDING',
    isReceiptPrinted: false,
    customAttributes: {},
    createdAt: '2026-06-01T12:15:00.000Z',
    items: [
      {
        id: 'oi-1',
        orderId: 'ord-chk-1',
        productId: 'p-1',
        itemNameSnapshot: 'Es Kopi Susu Gula Aren',
        qty: '2.0000',
        unitPrice: '24000.0000',
        unitCogs: '9000.0000',
        selectedModifiers: [
          { groupId: 'g1', groupName: 'Ukuran Cup', optionId: 'o1', optionLabel: 'Large', priceDelta: '4000.0000' },
          { groupId: 'g2', groupName: 'Gula', optionId: 'o2', optionLabel: 'Less Sugar', priceDelta: '0.0000' },
          { groupId: 'g3', groupName: 'Es', optionId: 'o3', optionLabel: 'Less Ice', priceDelta: '0.0000' },
        ],
        notes: 'Pisah es batu di gelas lain',
      },
      {
        id: 'oi-2',
        orderId: 'ord-chk-1',
        productId: 'p-2',
        itemNameSnapshot: 'Ayam Geprek Sambal Matah',
        qty: '1.0000',
        unitPrice: '30000.0000',
        unitCogs: '14000.0000',
        selectedModifiers: [
          { groupId: 'g4', groupName: 'Level Pedas', optionId: 'o4', optionLabel: 'Level 3 (Pedas)', priceDelta: '0.0000' },
        ],
      },
    ],
  };
}

describe('Kitchen & Barista Checker Ticket Builder', () => {
  it('detects F&B verticals accurately', () => {
    assert.equal(isFoodAndBeverageVertical('RESTORAN'), true);
    assert.equal(isFoodAndBeverageVertical('KEDAI_MAKAN'), true);
    assert.equal(isFoodAndBeverageVertical('BAKERY_CATERING'), true);
    assert.equal(isFoodAndBeverageVertical('WARUNG_SEMBAKO'), false);
    assert.equal(isFoodAndBeverageVertical('KOST_KONTRAKAN'), false);
  });

  it('includes table, quantities, modifiers, and notes while omitting all prices', () => {
    const text = buildKitchenCheckerEscPosText(
      makeSampleOrder(),
      { name: 'Kopi & Resto Rasa Bali' },
      '58mm'
    );
    assert.equal(text.includes('CHECKER DAPUR / BARISTA'), true);
    assert.equal(text.includes('MEJA 05'), true);
    assert.equal(text.includes('[ 2x ] Es Kopi Susu Gula Aren'), true);
    assert.equal(text.includes('Large'), true);
    assert.equal(text.includes('Less Sugar'), true);
    assert.equal(text.includes('Less Ice'), true);
    assert.equal(text.includes('CATATAN: Pisah es batu di gelas lain'), true);
    assert.equal(text.includes('Level 3 (Pedas)'), true);
    assert.equal(text.includes('TOTAL PORSI: 3 item'), true);

    // Must NOT leak Rupiah prices or totals to kitchen staff
    assert.equal(text.includes('Rp'), false);
    assert.equal(text.includes('90090'), false);
    assert.equal(text.includes('24000'), false);
    assert.equal(text.includes('30000'), false);
  });

  it('produces valid ESC/POS init + cut byte sequences', () => {
    const bytes = buildKitchenCheckerEscPosBytes(
      makeSampleOrder(),
      { name: 'Kopi & Resto Rasa Bali' },
      '80mm'
    );
    assert.equal(bytes[0], 0x1b);
    assert.equal(bytes[1], 0x40);
    assert.equal(bytes[bytes.length - 4], 0x1d);
    assert.equal(bytes[bytes.length - 3], 0x56);
  });
});
