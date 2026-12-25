import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkPublicDocRateLimit,
  createStoredPublicDoc,
  getStoredPublicDoc,
} from './public-doc-store.ts';

test('createStoredPublicDoc validates input via Zod and retrieves snapshot by unguessable token', () => {
  const invalid = createStoredPublicDoc({ docType: 'UNKNOWN_TYPE' });
  assert.equal(invalid.ok, false);

  const created = createStoredPublicDoc({
    docType: 'PURCHASE_ORDER',
    documentNumber: 'PO-202612-009',
    title: 'Purchase Order ke PT Pangan',
    issuedAt: '2026-12-23',
    tenantName: 'Warung Makmur',
    tenantPhoneWa: '081234567890',
    recipientName: 'PT Pangan',
    kpis: [{ label: 'Total PO', value: 'Rp1.500.000' }],
    sections: [
      {
        title: 'Daftar Barang',
        headers: ['Barang', 'Qty', 'Subtotal'],
        rows: [{ cols: ['Beras 5kg', '20 karung', 'Rp1.500.000'] }],
      },
    ],
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.ok(created.doc.token.length >= 20);

  const fetched = getStoredPublicDoc(created.doc.token);
  assert.ok(fetched);
  assert.equal(fetched?.documentNumber, 'PO-202612-009');
  assert.equal(getStoredPublicDoc('bad!token'), null);
});

test('checkPublicDocRateLimit enforces per-key request budget', () => {
  const key = `test-limit-${Date.now()}`;
  assert.equal(checkPublicDocRateLimit(key, 2), true);
  assert.equal(checkPublicDocRateLimit(key, 2), true);
  assert.equal(checkPublicDocRateLimit(key, 2), false);
});
