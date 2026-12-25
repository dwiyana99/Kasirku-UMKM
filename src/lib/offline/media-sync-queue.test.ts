import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  flushPendingMediaUploads,
  replaceWorkspaceMediaUrls,
} from './media-sync-queue.ts';
import type { PendingMediaUploadRecord } from './offline-store.ts';
import type { TenantWorkspaceData } from '../../types/domain.ts';

describe('Local-First Media Sync Queue Engine', () => {
  it('drains queued media to Object Storage and swaps DataURLs inside workspace cleanly', async () => {
    const localPhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2w==';
    const localPdf = 'data:application/pdf;base64,JVBERi0xLjQK';

    const store = new Map<string, PendingMediaUploadRecord>([
      [
        'm-1',
        {
          id: 'm-1',
          tenantId: 'tenant-resto-1',
          folder: 'products',
          fileName: 'nasi-goreng.jpg',
          mimeType: 'image/jpeg',
          byteLength: 145000,
          dataUrl: localPhoto,
          status: 'PENDING',
          retries: 0,
          createdAt: '2026-12-22T01:00:00.000Z',
        },
      ],
      [
        'm-2',
        {
          id: 'm-2',
          tenantId: 'tenant-resto-1',
          folder: 'receipts',
          fileName: 'nota-kulakan.pdf',
          mimeType: 'application/pdf',
          byteLength: 180000,
          dataUrl: localPdf,
          status: 'PENDING',
          retries: 0,
          createdAt: '2026-12-22T01:05:00.000Z',
        },
      ],
    ]);

    const flushRes = await flushPendingMediaUploads({
      tenantId: 'tenant-resto-1',
      authToken: 'test-token',
      listFn: async (tid) => Array.from(store.values()).filter((x) => x.tenantId === tid),
      saveFn: async (rec) => {
        store.set(rec.id, rec);
      },
      deleteFn: async (id) => {
        store.delete(id);
      },
      transport: async (rec) => ({
        ok: true,
        configured: true,
        url: `https://storage.example.com/kasirakun-assets/${rec.tenantId}/${rec.folder}/${rec.id}.${rec.mimeType === 'application/pdf' ? 'pdf' : 'jpg'}`,
      }),
    });

    assert.equal(flushRes.uploadedCount, 2);
    assert.equal(flushRes.failedCount, 0);
    assert.equal(store.size, 0);

    const mockWorkspace = {
      tenant: {
        id: 'tenant-resto-1',
        name: 'Resto Nusantara',
        logoUrl: localPhoto,
        settings: {},
      },
      products: [
        {
          id: 'p-1',
          name: 'Nasi Goreng',
          imageUrl: localPhoto,
          purchaseReceiptImageUrl: localPdf,
        },
      ],
      inventoryMovements: [
        {
          id: 'sm-1',
          receiptImageUrl: localPdf,
        },
      ],
    } as unknown as TenantWorkspaceData;

    const swapped = replaceWorkspaceMediaUrls(mockWorkspace, flushRes.replacements);
    assert.equal(swapped.replacedCount, 4);
    assert.equal(
      swapped.workspace.products[0].imageUrl,
      'https://storage.example.com/kasirakun-assets/tenant-resto-1/products/m-1.jpg',
    );
    assert.equal(
      swapped.workspace.products[0].purchaseReceiptImageUrl,
      'https://storage.example.com/kasirakun-assets/tenant-resto-1/receipts/m-2.pdf',
    );
    assert.equal(
      swapped.workspace.inventoryMovements[0].receiptImageUrl,
      'https://storage.example.com/kasirakun-assets/tenant-resto-1/receipts/m-2.pdf',
    );
  });

  it('stops cleanly without deleting local items when Object Storage is unconfigured', async () => {
    const store = new Map<string, PendingMediaUploadRecord>([
      [
        'm-unconf',
        {
          id: 'm-unconf',
          tenantId: 'tenant-warung',
          folder: 'proofs',
          fileName: 'bukti.jpg',
          mimeType: 'image/jpeg',
          byteLength: 120000,
          dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
          status: 'PENDING',
          retries: 0,
          createdAt: '2026-12-22T02:00:00.000Z',
        },
      ],
    ]);

    const res = await flushPendingMediaUploads({
      tenantId: 'tenant-warung',
      listFn: async () => Array.from(store.values()),
      saveFn: async (rec) => {
        store.set(rec.id, rec);
      },
      deleteFn: async (id) => {
        store.delete(id);
      },
      transport: async () => ({
        ok: false,
        configured: false,
        url: null,
      }),
    });

    assert.equal(res.skippedUnconfigured, true);
    assert.equal(res.uploadedCount, 0);
    assert.equal(store.size, 1);
  });
});
