import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStorefrontLineKey,
  buildStorefrontWhatsAppOrderMessage,
  buildStorefrontWhatsAppOrderUrl,
  computeStorefrontCartSummary,
  computeStorefrontCustomizedUnitPrice,
  upsertStorefrontCartLine,
} from './wa-order-cart.ts';

describe('Public Storefront WhatsApp Order Cart Engine', () => {
  it('adds, increments, decrements, and removes cart lines cleanly', () => {
    const kopi = {
      productId: 'p-1',
      name: 'Es Kopi Susu Gula Aren',
      unit: 'cup',
      unitPrice: '22000.0000',
    };
    const nasi = {
      productId: 'p-2',
      name: 'Nasi Goreng Kampung',
      unit: 'porsi',
      unitPrice: '28500.0000',
    };

    let cart = upsertStorefrontCartLine([], kopi, 1);
    cart = upsertStorefrontCartLine(cart, kopi, 1);
    cart = upsertStorefrontCartLine(cart, nasi, 1);

    const summary = computeStorefrontCartSummary(cart);
    assert.equal(summary.lineCount, 2);
    assert.equal(summary.totalQty, 3);
    assert.equal(summary.subtotal, '72500.0000');

    // Decrement nasi to 0 -> removed
    cart = upsertStorefrontCartLine(cart, nasi, -1);
    assert.equal(cart.length, 1);
    assert.equal(computeStorefrontCartSummary(cart).subtotal, '44000.0000');
  });

  it('separates different variants/modifiers of the same product and prints them cleanly in WA text', () => {
    const lineKeyA = buildStorefrontLineKey({
      productId: 'p-kopi',
      modifierOptionIds: ['cup-l', 'sugar-less'],
    });
    const lineKeyB = buildStorefrontLineKey({
      productId: 'p-kopi',
      modifierOptionIds: ['cup-r', 'sugar-normal'],
    });

    const priceA = computeStorefrontCustomizedUnitPrice({
      basePrice: '22000.0000',
      modifierPriceDeltas: ['4000.0000', '0.0000'],
    });
    assert.equal(priceA, '26000.0000');

    let cart = upsertStorefrontCartLine(
      [],
      {
        lineKey: lineKeyA,
        productId: 'p-kopi',
        name: 'Es Kopi Susu',
        unit: 'cup',
        unitPrice: priceA,
        modifierSummary: 'Large, Less Sugar',
        itemNotes: 'Es sedikit saja',
      },
      1
    );
    cart = upsertStorefrontCartLine(
      cart,
      {
        lineKey: lineKeyB,
        productId: 'p-kopi',
        name: 'Es Kopi Susu',
        unit: 'cup',
        unitPrice: '22000.0000',
        modifierSummary: 'Regular, Normal Sugar',
      },
      2
    );

    assert.equal(cart.length, 2);
    const summary = computeStorefrontCartSummary(cart);
    assert.equal(summary.totalQty, 3);
    assert.equal(summary.subtotal, '70000.0000');

    const msg = buildStorefrontWhatsAppOrderMessage({
      businessName: 'Kopi Kenangan Kita',
      lines: cart,
      customerName: 'Mas Andi',
      fulfillmentMode: 'PICKUP',
    });

    assert.equal(msg.includes('1. Es Kopi Susu [Large, Less Sugar]'), true);
    assert.equal(msg.includes('Catatan item: Es sedikit saja'), true);
    assert.equal(msg.includes('2. Es Kopi Susu [Regular, Normal Sugar]'), true);
  });

  it('builds a clean WhatsApp order message and valid wa.me URL', () => {
    const lines = [
      {
        productId: 'p-1',
        name: 'Ayam Betutu Bali',
        unit: 'porsi',
        unitPrice: '45000.0000',
        qty: 2,
      },
    ];
    const msg = buildStorefrontWhatsAppOrderMessage({
      businessName: 'Resto Rasa Bali',
      lines,
      customerName: 'Ibu Rina',
      fulfillmentMode: 'DELIVERY',
      deliveryAddress: 'Jl. Tukad Yeh Aya No. 12',
      notes: 'Sambal dipisah',
    });

    assert.equal(msg.includes('Halo Resto Rasa Bali'), true);
    assert.equal(msg.includes('1. Ayam Betutu Bali (2 porsi'), true);
    assert.equal(msg.includes('90.000'), true);
    assert.equal(msg.includes('Nama Pemesan: Ibu Rina'), true);
    assert.equal(msg.includes('Alamat Antar: Jl. Tukad Yeh Aya No. 12'), true);
    assert.equal(msg.includes('Catatan: Sambal dipisah'), true);

    const url = buildStorefrontWhatsAppOrderUrl('081234567890', {
      businessName: 'Resto Rasa Bali',
      lines,
      fulfillmentMode: 'PICKUP',
    });
    assert.equal(url?.startsWith('https://wa.me/6281234567890?text='), true);
  });

  it('returns null URL when cart is empty', () => {
    const url = buildStorefrontWhatsAppOrderUrl('081234567890', {
      businessName: 'Resto Rasa Bali',
      lines: [],
      fulfillmentMode: 'PICKUP',
    });
    assert.equal(url, null);
  });
});
