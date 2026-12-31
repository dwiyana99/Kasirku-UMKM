import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  acquireScheduleSlotLocks,
  expandScheduleSlotLockKeys,
  hydrateStorefrontStockOverrides,
  releaseScheduleSlotLocks,
  reserveStorefrontStockAtomic,
  resetLocalAtomicStoresForTests,
  syncAuthoritativeStocksToStorefrontCache,
} from './atomic-storefront-locks.ts';

describe('Atomic Storefront Schedule Slot Locks & Stock Reservation', () => {
  beforeEach(() => {
    resetLocalAtomicStoresForTests();
  });

  it('expands multi-hour schedule bookings into individual hour lock keys', () => {
    const keys = expandScheduleSlotLockKeys({
      tenantId: 't-futsal-1',
      resourceId: 'lap-a',
      date: '2026-12-31',
      timeSlot: '18:00',
      durationHours: 3,
    });
    assert.deepEqual(keys, [
      'ka:slotlock:t-futsal-1:lap-a:2026-12-31:18:00',
      'ka:slotlock:t-futsal-1:lap-a:2026-12-31:19:00',
      'ka:slotlock:t-futsal-1:lap-a:2026-12-31:20:00',
    ]);
  });

  it('allows strictly 1 winner when 10 buyers race for the exact same schedule slot at the same millisecond', async () => {
    const attempts = Array.from({ length: 10 }, (_, idx) =>
      acquireScheduleSlotLocks(
        {
          tenantId: 't-futsal-1',
          resourceId: 'lap-1',
          date: '2026-12-31',
          timeSlot: '19:00',
          durationHours: 1,
          holderId: `BK-USER-${idx}`,
        },
        { upstashConfig: null },
      ),
    );

    const results = await Promise.all(attempts);
    const winners = results.filter((r) => r.ok);
    const losers = results.filter((r) => !r.ok);

    assert.equal(winners.length, 1);
    assert.equal(losers.length, 9);
    assert.ok(losers.every((l) => l.conflictedKey?.includes('19:00')));
  });

  it('rolls back partial multi-hour locks cleanly and reopens slot after owner cancellation', async () => {
    // Lock 11:00 first
    const lock11 = await acquireScheduleSlotLocks(
      {
        tenantId: 't-futsal-1',
        resourceId: 'lap-1',
        date: '2026-12-31',
        timeSlot: '11:00',
        durationHours: 1,
        holderId: 'BK-FIRST',
      },
      { upstashConfig: null },
    );
    assert.equal(lock11.ok, true);

    // Attempt 10:00 for 2 hours (10:00 + 11:00) -> must fail and NOT hold 10:00
    const lock10to12 = await acquireScheduleSlotLocks(
      {
        tenantId: 't-futsal-1',
        resourceId: 'lap-1',
        date: '2026-12-31',
        timeSlot: '10:00',
        durationHours: 2,
        holderId: 'BK-SECOND',
      },
      { upstashConfig: null },
    );
    assert.equal(lock10to12.ok, false);

    // 10:00 alone must still be available
    const lock10Only = await acquireScheduleSlotLocks(
      {
        tenantId: 't-futsal-1',
        resourceId: 'lap-1',
        date: '2026-12-31',
        timeSlot: '10:00',
        durationHours: 1,
        holderId: 'BK-THIRD',
      },
      { upstashConfig: null },
    );
    assert.equal(lock10Only.ok, true);

    // Release 11:00 (owner cancels) -> 11:00 can be booked again
    await releaseScheduleSlotLocks(
      {
        tenantId: 't-futsal-1',
        resourceId: 'lap-1',
        date: '2026-12-31',
        timeSlot: '11:00',
        durationHours: 1,
      },
      { upstashConfig: null },
    );
    const rebook11 = await acquireScheduleSlotLocks(
      {
        tenantId: 't-futsal-1',
        resourceId: 'lap-1',
        date: '2026-12-31',
        timeSlot: '11:00',
        durationHours: 1,
        holderId: 'BK-REBOOK',
      },
      { upstashConfig: null },
    );
    assert.equal(rebook11.ok, true);
  });

  it('allows strictly 1 winner when 10 buyers race for a product with stock = 1, then reports Out of Stock (0)', async () => {
    const attempts = Array.from({ length: 10 }, () =>
      reserveStorefrontStockAtomic(
        {
          tenantId: 't-retail-1',
          lines: [
            {
              productId: 'prod-last-1',
              productName: 'Sepatu Limited Edition 42',
              qty: 1,
              currentWorkspaceStock: 1,
            },
          ],
        },
        { upstashConfig: null },
      ),
    );

    const results = await Promise.all(attempts);
    const winners = results.filter((r) => r.ok);
    const losers = results.filter((r) => !r.ok);

    assert.equal(winners.length, 1);
    assert.equal(winners[0]?.updatedStocks['prod-last-1'], 0);
    assert.equal(losers.length, 9);
    assert.ok(losers.every((l) => l.remainingQty === 0 && l.failedProductId === 'prod-last-1'));

    const hydrated = await hydrateStorefrontStockOverrides('t-retail-1', ['prod-last-1'], {
      upstashConfig: null,
    });
    assert.equal(hydrated['prod-last-1'], 0);

    // Owner restocks to 5 -> storefront cache immediately restores availability
    await syncAuthoritativeStocksToStorefrontCache(
      't-retail-1',
      [{ id: 'prod-last-1', stockQty: '5.0000', trackStock: true }],
      { upstashConfig: null },
    );
    const afterRestock = await hydrateStorefrontStockOverrides('t-retail-1', ['prod-last-1'], {
      upstashConfig: null,
    });
    assert.equal(afterRestock['prod-last-1'], 5);
  });

  it('rolls back entire multi-item cart atomically if one item has insufficient stock', async () => {
    const res = await reserveStorefrontStockAtomic(
      {
        tenantId: 't-retail-2',
        lines: [
          { productId: 'p-a', productName: 'Beras 5kg', qty: 2, currentWorkspaceStock: 5 },
          { productId: 'p-b', productName: 'Minyak 2L', qty: 2, currentWorkspaceStock: 1 },
        ],
      },
      { upstashConfig: null },
    );
    assert.equal(res.ok, false);
    assert.equal(res.failedProductId, 'p-b');
    assert.equal(res.remainingQty, 1);

    // p-a must NOT have been decremented (still 5!)
    const okNext = await reserveStorefrontStockAtomic(
      {
        tenantId: 't-retail-2',
        lines: [{ productId: 'p-a', productName: 'Beras 5kg', qty: 5, currentWorkspaceStock: 5 }],
      },
      { upstashConfig: null },
    );
    assert.equal(okNext.ok, true);
    assert.equal(okNext.updatedStocks['p-a'], 0);
  });

  it('executes atomic Redis SET NX / DECRBY / INCRBY rollback over Upstash REST pipeline', async () => {
    const redisStore = new Map<string, string>();
    const mockFetch: typeof fetch = async (_input, init) => {
      const cmds = JSON.parse(String(init?.body || '[]')) as Array<Array<string | number>>;
      const out = cmds.map((cmd) => {
        const op = String(cmd[0]).toUpperCase();
        if (op === 'GET') {
          return { result: redisStore.get(String(cmd[1])) ?? null };
        }
        if (op === 'SET') {
          const key = String(cmd[1]);
          const val = String(cmd[2]);
          const hasNx = cmd.includes('NX');
          if (hasNx && redisStore.has(key)) return { result: null };
          redisStore.set(key, val);
          return { result: 'OK' };
        }
        if (op === 'DEL') {
          const existed = redisStore.delete(String(cmd[1])) ? 1 : 0;
          return { result: existed };
        }
        if (op === 'DECRBY') {
          const key = String(cmd[1]);
          const cur = Number(redisStore.get(key) ?? 0);
          const next = cur - Number(cmd[2]);
          redisStore.set(key, String(next));
          return { result: next };
        }
        if (op === 'INCRBY') {
          const key = String(cmd[1]);
          const cur = Number(redisStore.get(key) ?? 0);
          const next = cur + Number(cmd[2]);
          redisStore.set(key, String(next));
          return { result: next };
        }
        return { result: null };
      });
      return new Response(JSON.stringify(out), { status: 200 });
    };

    const cfg = { url: 'https://fake-upstash.example.com', token: 'secret-token' };
    const win = await reserveStorefrontStockAtomic(
      {
        tenantId: 't-upstash',
        lines: [{ productId: 'sku-1', productName: 'Kue Terakhir', qty: 1, currentWorkspaceStock: 1 }],
      },
      { upstashConfig: cfg, fetchImpl: mockFetch },
    );
    assert.equal(win.ok, true);
    assert.equal(win.mode, 'upstash');
    assert.equal(win.updatedStocks['sku-1'], 0);

    // Second buyer 1ms later gets rejected AND Redis counter rolls back to 0 (not -1!)
    const lose = await reserveStorefrontStockAtomic(
      {
        tenantId: 't-upstash',
        lines: [{ productId: 'sku-1', productName: 'Kue Terakhir', qty: 1, currentWorkspaceStock: 1 }],
      },
      { upstashConfig: cfg, fetchImpl: mockFetch },
    );
    assert.equal(lose.ok, false);
    assert.equal(lose.mode, 'upstash');
    assert.equal(lose.remainingQty, 0);
    assert.equal(redisStore.get('ka:stock:t-upstash:sku-1'), '0');
  });
});
