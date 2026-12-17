import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getBufferedEventsAfter,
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
