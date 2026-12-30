import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearInMemoryPublicDocCacheForTests,
  createStoredPublicDocDurable,
  decodeStatelessPublicDocToken,
  encodeStatelessPublicDocToken,
  getStoredPublicDocDurable,
} from './public-doc-store.ts';

const SAMPLE_RECEIPT = {
  docType: 'SALES_RECEIPT' as const,
  tenantName: 'Warung Makmur Jaya',
  tenantAddress: 'Jl. Merdeka No. 12',
  tenantPhoneWa: '628123456789',
  documentNumber: 'INV-20261230-2925',
  title: 'Nota Transaksi',
  issuedAt: '30 Des 2026, 14:20',
  recipientName: 'Pelanggan Umum',
  statusLabel: 'LUNAS',
  kpis: [{ label: 'Total Belanja', value: 'Rp38.500', tone: 'positive' as const }],
  sections: [
    {
      title: 'Rincian Belanja',
      headers: ['Item', 'Qty', 'Subtotal'],
      rows: [
        { cols: ['Beras 2kg', '1', 'Rp28.500'] },
        { cols: ['Teh Kotak', '2', 'Rp10.000'] },
        { cols: ['Total', '', 'Rp38.500'], bold: true },
      ],
    },
  ],
};

describe('public-doc-store durable & stateless fallback', () => {
  it('encodes and decodes HMAC-signed stateless tokens surviving cold starts', () => {
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const token = encodeStatelessPublicDocToken({
      ...SAMPLE_RECEIPT,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    });
    assert.ok(token && token.startsWith('s1.'), 'Expected s1 stateless token');

    clearInMemoryPublicDocCacheForTests();
    const decoded = decodeStatelessPublicDocToken(token);
    assert.ok(decoded, 'Expected decoded document after cold start');
    assert.equal(decoded.documentNumber, 'INV-20261230-2925');
    assert.equal(decoded.tenantName, 'Warung Makmur Jaya');
    assert.equal(decoded.sections[0]?.rows.length, 3);
  });

  it('rejects tampered stateless signatures', () => {
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const token = encodeStatelessPublicDocToken({
      ...SAMPLE_RECEIPT,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    });
    assert.ok(token);
    const tampered = `${token.slice(0, -4)}XXXX`;
    assert.equal(decodeStatelessPublicDocToken(tampered), null);
  });

  it('rejects expired stateless tokens', () => {
    const past = new Date(Date.now() - 60_000);
    const token = encodeStatelessPublicDocToken({
      ...SAMPLE_RECEIPT,
      createdAt: new Date(Date.now() - 120_000).toISOString(),
      expiresAt: past.toISOString(),
    });
    assert.ok(token);
    assert.equal(decodeStatelessPublicDocToken(token), null);
  });

  it('creates and retrieves documents durably via serverless stateless fallback when VERCEL=1 without external DB', async () => {
    const prevVercel = process.env.VERCEL;
    const prevDb = process.env.DATABASE_URL;
    const prevRedis = process.env.UPSTASH_REDIS_REST_URL;
    process.env.VERCEL = '1';
    delete process.env.DATABASE_URL;
    delete process.env.UPSTASH_REDIS_REST_URL;

    try {
      const created = await createStoredPublicDocDurable(SAMPLE_RECEIPT);
      assert.equal(created.ok, true);
      if (!created.ok) return;
      assert.equal(created.storageTier, 'stateless_signed');
      assert.ok(created.doc.token.startsWith('s1.'));

      // Simulate hitting a fresh Lambda container with empty RAM
      clearInMemoryPublicDocCacheForTests();
      const loaded = await getStoredPublicDocDurable(created.doc.token);
      assert.ok(loaded, 'Expected document to resolve on fresh serverless instance');
      assert.equal(loaded.documentNumber, 'INV-20261230-2925');
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
      if (prevRedis !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevRedis;
    }
  });

  it('never wakes Neon PostgreSQL even when DATABASE_URL is set and Upstash is unavailable', async () => {
    const prevVercel = process.env.VERCEL;
    const prevDb = process.env.DATABASE_URL;
    const prevRedis = process.env.UPSTASH_REDIS_REST_URL;
    process.env.VERCEL = '1';
    process.env.DATABASE_URL = 'postgresql://user:pass@unreachable-neon.invalid/db?sslmode=require';
    delete process.env.UPSTASH_REDIS_REST_URL;

    try {
      const created = await createStoredPublicDocDurable(SAMPLE_RECEIPT);
      assert.equal(created.ok, true);
      if (!created.ok) return;
      assert.equal(created.storageTier, 'stateless_signed');
      assert.ok(created.doc.token.startsWith('s1.'));
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDb;
      if (prevRedis !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevRedis;
    }
  });

  it('rejects invalid payloads cleanly', async () => {
    const res = await createStoredPublicDocDurable({ docType: 'INVALID', tenantName: '' });
    assert.equal(res.ok, false);
  });
});
