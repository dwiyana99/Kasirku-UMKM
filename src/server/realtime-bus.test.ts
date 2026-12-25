import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getBufferedEventsAfter,
  getDailyCatchupEvents,
  isValidRealtimeChannel,
  parseRealtimeChannel,
  publishRealtimeEvent,
  subscribeChannelEvents,
} from './realtime-bus.ts';

test('parseRealtimeChannel validates allowed prefixes and rejects unsafe channel names', () => {
  assert.deepEqual(parseRealtimeChannel('display:branch-utama'), {
    scope: 'display',
    targetId: 'branch-utama',
    channel: 'display:branch-utama',
  });
  assert.deepEqual(parseRealtimeChannel('tenant:tenant_warung_01'), {
    scope: 'tenant',
    targetId: 'tenant_warung_01',
    channel: 'tenant:tenant_warung_01',
  });
  assert.equal(isValidRealtimeChannel('order:ord-123'), true);
  assert.equal(isValidRealtimeChannel('admin:all'), false);
  assert.equal(isValidRealtimeChannel('tenant:../etc'), false);
  assert.equal(isValidRealtimeChannel(''), false);
});

test('publishRealtimeEvent delivers to active subscribers and buffers missed events by ID', () => {
  const received: Array<{ id: string; type: string }> = [];
  const unsub = subscribeChannelEvents('display:br-test-1', (evt) => {
    received.push({ id: evt.id, type: evt.type });
  });

  const e1 = publishRealtimeEvent('display:br-test-1', 'CUSTOMER_DISPLAY_UPDATE', {
    state: 'WAITING_PAYMENT',
  });
  const e2 = publishRealtimeEvent('display:br-test-1', 'CUSTOMER_DISPLAY_UPDATE', {
    state: 'PAID',
  });
  unsub();

  const e3 = publishRealtimeEvent('display:br-test-1', 'CUSTOMER_DISPLAY_UPDATE', {
    state: 'IDLE',
  });

  assert.ok(e1 && e2 && e3);
  assert.equal(received.length, 2);
  assert.equal(received[0]?.type, 'CUSTOMER_DISPLAY_UPDATE');

  const missedAfterE1 = getBufferedEventsAfter('display:br-test-1', e1.id);
  assert.equal(missedAfterE1.length, 2);
  assert.equal(missedAfterE1[0]?.id, e2.id);
  assert.equal(missedAfterE1[1]?.id, e3.id);
});

test('getDailyCatchupEvents returns tenant WORKSPACE_LIVE_DELTA history and supports sinceSeq cursor', async () => {
  const tenantId = `tenant-catchup-${Date.now().toString(36)}`;
  const d1 = publishRealtimeEvent(`tenant:${tenantId}`, 'WORKSPACE_LIVE_DELTA', {
    tenantId,
    originDeviceId: 'dev-cashier-a',
    action: 'POS_SALE',
  });
  const d2 = publishRealtimeEvent(`tenant:${tenantId}`, 'WORKSPACE_LIVE_DELTA', {
    tenantId,
    originDeviceId: 'dev-cashier-a',
    action: 'EXPENSE',
  });
  assert.ok(d1 && d2);

  const all = await getDailyCatchupEvents(tenantId, 0);
  assert.equal(all.events.length, 2);
  assert.equal(all.events[0]?.id, d1.id);
  assert.equal(all.events[1]?.id, d2.id);

  const incremental = await getDailyCatchupEvents(tenantId, d1.seq);
  assert.equal(incremental.events.length, 1);
  assert.equal(incremental.events[0]?.id, d2.id);
});
