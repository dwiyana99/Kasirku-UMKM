import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStructuredReportPdfDoc,
  buildTransactionReceiptPdfDoc,
  formatPaymentMethodLabelSimple,
  sanitizeWhatsAppPhone,
} from './pdf-share-service.ts';
import type { Order } from '../../types/domain.ts';

describe('Universal Receipt & Report PDF Share Service', () => {
  it('generates a valid PDF document for a transaction receipt', () => {
    const sampleOrder: Order = {
      id: 'ord-test-1',
      tenantId: 'ten-1',
      orderNumber: 'INV-20261220-001',
      orderSource: 'POS_CASHIER',
      tableId: null,
      paymentStatus: 'PAID',
      kitchenStatus: 'SERVED',
      taxType: 'NONE',
      dppNilaiLain: '0.0000',
      subtotal: '45000.0000',
      discountAmount: '0.0000',
      taxAmount: '0.0000',
      serviceCharge: '0.0000',
      grandTotal: '45000.0000',
      totalCogs: '38000.0000',
      isReceiptPrinted: false,
      customAttributes: {},
      customerName: 'Ibu Ani',
      createdAt: '2026-12-20T08:30:00.000Z',
      items: [
        {
          id: 'item-1',
          orderId: 'ord-test-1',
          productId: 'prod-1',
          itemNameSnapshot: 'Beras Pandan Wangi 5kg',
          qty: '1.0000',
          unitPrice: '45000.0000',
          unitCogs: '38000.0000',
        },
      ],
      payment: {
        id: 'pay-test-1',
        tenantId: 'ten-1',
        orderId: 'ord-test-1',
        paymentMethod: 'CASH',
        amountPaid: '50000.0000',
        mdrFee: '0.0000',
        gatewayRefId: null,
        paidAt: '2026-12-20T08:30:00.000Z',
      },
    };

    const doc = buildTransactionReceiptPdfDoc({
      tenant: { name: 'Warung Makmur Jaya', address: 'Jl. Merdeka No. 12', phone: '081234567890' },
      order: sampleOrder,
      cashierName: 'Siti',
    });

    const buf = Buffer.from(doc.output('arraybuffer'));
    assert.ok(buf.byteLength > 1000);
    assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
  });

  it('generates a valid structured A4 PDF report', () => {
    const doc = buildStructuredReportPdfDoc({
      tenantName: 'Warung Makmur Jaya',
      reportTitle: 'Laporan Laba Rugi Bulanan',
      periodLabel: 'Desember 2026',
      kpis: [
        { label: 'Total Penjualan', value: 'Rp12.500.000' },
        { label: 'Untung Bersih', value: 'Rp3.200.000' },
      ],
      sections: [
        {
          title: 'Ringkasan',
          rows: [
            { label: 'Penjualan Tunai', value: 'Rp12.500.000', tone: 'positive' },
            { label: 'Biaya Operasional', value: '-Rp1.800.000', tone: 'negative' },
            { label: 'Untung Bersih', value: 'Rp3.200.000', bold: true, tone: 'positive' },
          ],
        },
      ],
    });
    const buf = Buffer.from(doc.output('arraybuffer'));
    assert.ok(buf.byteLength > 1000);
    assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
  });

  it('normalizes Indonesian WhatsApp numbers and formats payment labels simply', () => {
    assert.equal(sanitizeWhatsAppPhone('0812-3456-7890'), '6281234567890');
    assert.equal(sanitizeWhatsAppPhone('+62 812 9999 0000'), '6281299990000');
    assert.equal(formatPaymentMethodLabelSimple('CASH'), 'Tunai');
    assert.equal(formatPaymentMethodLabelSimple('QRIS_DYNAMIC'), 'QRIS');
  });
});
