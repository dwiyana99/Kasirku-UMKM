import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyUpstashKey,
  formatUpstashTtlHuman,
  inspectUpstashStorageSnapshot,
} from './upstash-monitor.ts';
import {
  acquireScheduleSlotLocks,
  reserveStorefrontStockAtomic,
  resetLocalAtomicStoresForTests,
} from './atomic-storefront-locks.ts';

test('Upstash Monitor: classifies all 5 KasirAkun key prefixes and formats TTL cleanly', () => {
  assert.equal(classifyUpstashKey('ka:pubbookings:tenant-1'), 'PUBLIC_BOOKINGS');
  assert.equal(classifyUpstashKey('ka:slotlock:tenant-1:crt-1:2026-12-31:10:00'), 'SCHEDULE_LOCKS');
  assert.equal(classifyUpstashKey('ka:stock:tenant-1:prod-1'), 'LIVE_STOCK');
  assert.equal(classifyUpstashKey('ka:pubdoc:ULqIw1L6T0wU7yH1'), 'WA_DOCUMENTS');
  assert.equal(classifyUpstashKey('ka:rt:daily:tenant:t1'), 'REALTIME_CATCHUP');
  assert.equal(classifyUpstashKey('other:key'), null);

  assert.equal(formatUpstashTtlHuman(5_184_000), '60 hari');
  assert.equal(formatUpstashTtlHuman(2_592_000), '30 hari');
  assert.equal(formatUpstashTtlHuman(93_600), '1 hari 2 jam');
  assert.equal(formatUpstashTtlHuman(3600), '1 jam');
  assert.equal(formatUpstashTtlHuman(-1), 'Permanen');
});

test('Upstash Monitor: inspects live Upstash REST SCAN/TTL/GET pipeline safely without leaking secrets', async () => {
  const mockStore = new Map<string, { val: string; ttl: number }>([
    [
      'ka:pubbookings:tenant-arena',
      {
        val: JSON.stringify([
          { id: 'b1', status: 'NEW', customerPhoneWa: '6281234567890' },
          { id: 'b2', status: 'CANCELLED', customerPhoneWa: '6281999999999' },
        ]),
        ttl: 5_180_000,
      },
    ],
    [
      'ka:slotlock:tenant-arena:crt-01:2026-12-31:10:00',
      { val: 'pbook-1234', ttl: 5_180_000 },
    ],
    ['ka:stock:tenant-warung:prod-beras', { val: '0', ttl: 5_100_000 }],
    [
      'ka:pubdoc:ULqIw1L6T0wU7yH1sfiqSSEp',
      {
        val: JSON.stringify({
          docType: 'SALES_RECEIPT',
          documentNumber: 'INV-20261230-2925',
          tenantName: 'Warung Makmur Jaya',
          recipientPhoneWa: '6281111111111',
        }),
        ttl: 2_590_000,
      },
    ],
  ]);

  const fakeFetch: typeof fetch = (async (_url, init) => {
    const cmds = JSON.parse(String(init?.body || '[]')) as Array<Array<string | number>>;
    const out = cmds.map((cmd) => {
      const op = String(cmd[0]).toUpperCase();
      if (op === 'PING') return { result: 'PONG' };
      if (op === 'DBSIZE') return { result: mockStore.size };
      if (op === 'SCAN') return { result: ['0', Array.from(mockStore.keys())] };
      if (op === 'TTL') return { result: mockStore.get(String(cmd[1]))?.ttl ?? -2 };
      if (op === 'GET') return { result: mockStore.get(String(cmd[1]))?.val ?? null };
      if (op === 'LLEN') return { result: 0 };
      return { result: null };
    });
    return new Response(JSON.stringify(out), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const snap = await inspectUpstashStorageSnapshot({
    upstashConfig: {
      url: 'https://kasirakun-sg.upstash.io',
      token: 'SUPER_SECRET_TOKEN_NEVER_EXPOSED',
    },
    fetchImpl: fakeFetch,
  });

  assert.equal(snap.configured, true);
  assert.equal(snap.status, 'CONNECTED');
  assert.equal(snap.hostLabel, 'kasirakun-sg.upstash.io');
  assert.equal(snap.totalDbKeys, 4);
  assert.equal(snap.scannedKeysCount, 4);

  const rawJson = JSON.stringify(snap);
  assert.ok(!rawJson.includes('SUPER_SECRET_TOKEN_NEVER_EXPOSED'));
  assert.ok(!rawJson.includes('6281234567890'));
  assert.ok(!rawJson.includes('ULqIw1L6T0wU7yH1sfiqSSEp')); // full WA doc token masked

  const stockEntry = snap.entries.find((e) => e.bucket === 'LIVE_STOCK');
  assert.ok(stockEntry);
  assert.match(stockEntry.summary, /Stok Habis/i);

  const bookingEntry = snap.entries.find((e) => e.bucket === 'PUBLIC_BOOKINGS');
  assert.ok(bookingEntry);
  assert.match(bookingEntry.summary, /2 riwayat booking \(1 aktif\)/i);

  const docEntry = snap.entries.find((e) => e.bucket === 'WA_DOCUMENTS');
  assert.ok(docEntry);
  assert.match(docEntry.summary, /INV-20261230-2925/);
});

test('Upstash Monitor: falls back gracefully to local atomic stores when Upstash env is absent', async () => {
  resetLocalAtomicStoresForTests();
  await acquireScheduleSlotLocks(
    {
      tenantId: 'tenant-local',
      resourceId: 'crt-1',
      date: '2026-12-31',
      timeSlot: '15:00',
      durationHours: 1,
      holderId: 'bk-1',
    },
    { upstashConfig: null },
  );
  await reserveStorefrontStockAtomic(
    {
      tenantId: 'tenant-local',
      lines: [
        {
          productId: 'prod-last',
          productName: 'Beras 5kg',
          qty: 1,
          currentWorkspaceStock: 1,
        },
      ],
    },
    { upstashConfig: null },
  );

  const snap = await inspectUpstashStorageSnapshot({ upstashConfig: null });
  assert.equal(snap.configured, false);
  assert.equal(snap.mode, 'local_fallback');
  assert.equal(snap.buckets.find((b) => b.id === 'SCHEDULE_LOCKS')?.keyCount, 1);
  assert.equal(snap.buckets.find((b) => b.id === 'LIVE_STOCK')?.keyCount, 1);
  assert.ok(snap.entries.some((e) => e.summary.includes('Stok Habis')));
  resetLocalAtomicStoresForTests();
});
