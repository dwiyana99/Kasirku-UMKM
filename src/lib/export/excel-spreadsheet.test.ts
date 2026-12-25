import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExcelWorkbookXml,
  sanitizeSpreadsheetText,
  toNumericExcelValue,
} from './excel-spreadsheet.ts';
import {
  buildWaMeDirectUrl,
  formatKasbonReceiptWaMessage,
  formatPoSupplierWaMessage,
} from '../whatsapp/shareable-wa-doc.ts';

test('sanitizeSpreadsheetText neutralizes formula injection prefixes', () => {
  assert.equal(sanitizeSpreadsheetText('=HYPERLINK("http://evil")'), '\'=HYPERLINK("http://evil")');
  assert.equal(sanitizeSpreadsheetText('+1+2'), "'+1+2");
  assert.equal(sanitizeSpreadsheetText('-cmd'), "'-cmd");
  assert.equal(sanitizeSpreadsheetText('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(sanitizeSpreadsheetText('Beras Pandan Wangi'), 'Beras Pandan Wangi');
});

test('buildExcelWorkbookXml outputs valid multi-sheet XML with escaped entities', () => {
  const xml = buildExcelWorkbookXml([
    {
      name: 'Laba & Rugi / 2026',
      headers: ['Akun', 'Jumlah (Rp)'],
      rows: [
        ['Penjualan & Retur', toNumericExcelValue('1500000.0000')],
        [{ value: '=SUM(B2:B2)', bold: true }, { value: 1500000, type: 'Number', bold: true }],
      ],
    },
    {
      name: 'Neraca',
      headers: ['Pos', 'Saldo'],
      rows: [['Kas', 500000]],
    },
  ]);

  assert.ok(xml.includes('<?mso-application progid="Excel.Sheet"?>'));
  assert.ok(xml.includes('ss:Name="Laba &amp; Rugi 2026"'));
  assert.ok(xml.includes('ss:Name="Neraca"'));
  assert.ok(xml.includes('<Data ss:Type="String">Penjualan &amp; Retur</Data>'));
  assert.ok(xml.includes('<Data ss:Type="String">&apos;=SUM(B2:B2)</Data>'));
  assert.ok(xml.includes('<Data ss:Type="Number">1500000</Data>'));
});

test('buildWaMeDirectUrl normalizes Indonesian numbers and includes shareable doc link', () => {
  const msg = formatPoSupplierWaMessage({
    tenantName: 'Warung Makmur',
    poNumber: 'PO-202612-001',
    supplierName: 'PT Sembako Nusantara',
    itemCount: 3,
    totalAmount: '1250000.0000',
    paymentTypeLabel: 'Tempo 14 Hari',
    shareUrl: 'https://kasirakun.id/dokumen/abc1234567890123',
  });
  const url = buildWaMeDirectUrl({ phoneWa: '0812-3456-7890', message: msg });
  assert.ok(url.startsWith('https://wa.me/6281234567890?text='));
  const decoded = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(decoded.includes('PO-202612-001'));
  assert.ok(decoded.includes('https://kasirakun.id/dokumen/abc1234567890123'));

  const kasbonMsg = formatKasbonReceiptWaMessage({
    tenantName: 'Warung Makmur',
    customerName: 'Bu Sari',
    receiptNumber: 'KUI-001',
    paidNow: '200000.0000',
    remainingBalance: '300000.0000',
    paymentMethodLabel: 'Tunai',
    shareUrl: 'https://kasirakun.id/dokumen/kui1234567890123',
  });
  assert.ok(kasbonMsg.includes('Sisa Tagihan: Rp300.000'));
  assert.ok(kasbonMsg.includes('https://kasirakun.id/dokumen/kui1234567890123'));
});
