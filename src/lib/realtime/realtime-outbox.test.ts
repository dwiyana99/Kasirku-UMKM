import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_REALTIME_OUTBOX_TTL_MS,
  RealtimeOutboxStore,
  type StorageLike,
} from './realtime-outbox.ts';

function createMockStorage(): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

test('RealtimeOutboxStore persists queued transactions across tab close / app restart and flushes strictly in FIFO order', async () => {
  const sharedDisk = createMockStorage();
  const t0 = 1_750_000_000_000;

  // Session 1: Cashier is offline and processes 2 POS orders, then closes browser tab / kills APK
  const storeBeforeClose = new RealtimeOutboxStore({ storage: sharedDisk });
  storeBeforeClose.enqueue(
    {
      id: 'ord-1',
      channel: 'tenant:resto-a',
      type: 'WORKSPACE_LIVE_DELTA',
      payload: { tenantId: 'resto-a', action: 'POS_SALE', orderNumber: 'INV-001' },
      lastError: 'Offline',
    },
    t0,
  );
  storeBeforeClose.enqueue(
    {
      id: 'ord-2',
      channel: 'tenant:resto-a',
      type: 'WORKSPACE_LIVE_DELTA',
      payload: { tenantId: 'resto-a', action: 'POS_SALE', orderNumber: 'INV-002' },
      lastError: 'Offline',
    },
    t0 + 5_000,
  );
  // Deduplication: re-enqueueing same ID should not create duplicate
  storeBeforeClose.enqueue(
    {
      id: 'ord-2',
      channel: 'tenant:resto-a',
      type: 'WORKSPACE_LIVE_DELTA',
      payload: { tenantId: 'resto-a', action: 'POS_SALE', orderNumber: 'INV-002' },
    },
    t0 + 6_000,
  );
  assert.equal(storeBeforeClose.count('resto-a', t0 + 10_000), 2);

  // Session 2: New store instance simulating reopened browser tab / PWA / Android APK 10 minutes later
  const storeAfterReopen = new RealtimeOutboxStore({ storage: sharedDisk });
  const tLater = t0 + 10 * 60_000;
  assert.equal(storeAfterReopen.count('resto-a', tLater), 2);

  const deliveredOrder: string[] = [];
  const res = await storeAfterReopen.flush({
    tenantId: 'resto-a',
    nowMs: () => tLater,
    sender: async (item) => {
      deliveredOrder.push(item.id);
      return { outcome: 'SENT' };
    },
  });

  assert.deepEqual(deliveredOrder, ['ord-1', 'ord-2']);
  assert.equal(res.sentCount, 2);
  assert.equal(res.remainingCount, 0);
  assert.equal(storeAfterReopen.count('resto-a', tLater), 0);
  // Ensure no auth tokens ever leaked onto disk
  assert.equal(JSON.stringify(sharedDisk.dump()).includes('Bearer'), false);
});

test('RealtimeOutboxStore preserves FIFO order on temporary disconnect, pauses on 401 auth error, and prunes >24h expired events', async () => {
  const sharedDisk = createMockStorage();
  const store = new RealtimeOutboxStore({ storage: sharedDisk });
  const t0 = 1_750_000_000_000;

  store.enqueue(
    {
      id: 'old-expired',
      channel: 'tenant:resto-a',
      type: 'WORKSPACE_LIVE_DELTA',
      payload: { tenantId: 'resto-a' },
    },
    t0 - MAX_REALTIME_OUTBOX_TTL_MS - 60_000,
  );
  store.enqueue(
    {
      id: 'msg-1',
      channel: 'tenant:resto-a',
      type: 'WORKSPACE_LIVE_DELTA',
      payload: { tenantId: 'resto-a' },
    },
    t0,
  );
  store.enqueue(
    {
      id: 'msg-2',
      channel: 'tenant:resto-a',
      type: 'WORKSPACE_LIVE_DELTA',
      payload: { tenantId: 'resto-a' },
    },
    t0 + 1000,
  );

  // Expired entry auto-pruned
  assert.equal(store.count('resto-a', t0 + 2000), 2);

  // Attempt 1: Network fails on msg-1 -> stops before msg-2 to preserve FIFO order
  const seenAttempt1: string[] = [];
  const r1 = await store.flush({
    tenantId: 'resto-a',
    nowMs: () => t0 + 5000,
    sender: async (item) => {
      seenAttempt1.push(item.id);
      return { outcome: 'RETRY_LATER', error: 'Connection reset' };
    },
  });
  assert.deepEqual(seenAttempt1, ['msg-1']);
  assert.equal(r1.sentCount, 0);
  assert.equal(r1.remainingCount, 2);
  assert.equal(store.list('resto-a', t0 + 5000)[0].attempts, 1);

  // Attempt 2: Auth paused (401) -> keeps both items intact without deleting
  const r2 = await store.flush({
    tenantId: 'resto-a',
    nowMs: () => t0 + 10_000,
    sender: async () => ({ outcome: 'AUTH_PAUSE', error: 'Token expired' }),
  });
  assert.equal(r2.pausedByAuth, true);
  assert.equal(r2.remainingCount, 2);

  // Attempt 3: Internet & auth restored -> flushes both cleanly
  const r3 = await store.flush({
    tenantId: 'resto-a',
    nowMs: () => t0 + 20_000,
    sender: async () => ({ outcome: 'SENT' }),
  });
  assert.equal(r3.sentCount, 2);
  assert.equal(r3.remainingCount, 0);
});
