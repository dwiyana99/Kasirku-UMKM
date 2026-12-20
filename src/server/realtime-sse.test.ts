import test from 'node:test';
import assert from 'node:assert/strict';
import { RealtimeSseHub, type SseClientWriter } from './realtime-sse.ts';

function createMockWriter() {
  const chunks: string[] = [];
  const writer: SseClientWriter = {
    write: (chunk: string) => {
      chunks.push(chunk);
      return true;
    },
  };
  return { writer, chunks };
}

test('RealtimeSseHub isolates tenant streams and removes disconnected clients cleanly', () => {
  const hub = new RealtimeSseHub();
  const tenantAClient = createMockWriter();
  const tenantBClient = createMockWriter();

  const unsubA = hub.subscribeTenant('tenant-a', tenantAClient.writer);
  const unsubB = hub.subscribeTenant('tenant-b', tenantBClient.writer);

  const deliveredA = hub.publishTenantEvent('tenant-a', 'kitchen:ticket', {
    ticketId: 'ord-100',
    orderNumber: 'POS-100',
  });

  assert.equal(deliveredA, 1);
  assert.equal(tenantAClient.chunks.length, 1);
  assert.equal(tenantBClient.chunks.length, 0);
  assert.ok(tenantAClient.chunks[0].includes('event: kitchen:ticket'));
  assert.ok(tenantAClient.chunks[0].includes('POS-100'));

  unsubA();
  const deliveredAfterClose = hub.publishTenantEvent('tenant-a', 'kitchen:status', {
    orderId: 'ord-100',
    kitchenStatus: 'READY',
  });
  assert.equal(deliveredAfterClose, 0);

  unsubB();
  assert.deepEqual(hub.getConnectedCounts(), { tenants: 0, displays: 0, orders: 0 });
});

test('RealtimeSseHub broadcasts customer display & order status SSE frames independently', () => {
  const hub = new RealtimeSseHub();
  const displayClient = createMockWriter();
  const orderClient = createMockWriter();

  const unsubDisp = hub.subscribeDisplay('branch-1', displayClient.writer);
  const unsubOrder = hub.subscribeOrderStatus('ptx-99', orderClient.writer);

  const dCount = hub.publishCustomerDisplay('branch-1', {
    branchId: 'branch-1',
    tenantId: 'tenant-1',
    tenantName: 'Kopi Nusantara',
    branchName: 'Kasir Depan',
    state: 'PAID',
    transaction: null,
    itemsSummary: [],
    updatedAt: '2026-12-16T00:00:00.000Z',
  });
  const oCount = hub.publishOrderStatus('ptx-99', {
    transactionId: 'ptx-99',
    orderId: 'ord-99',
    status: 'PAID',
    paidAt: '2026-12-16T00:00:00.000Z',
    kitchenStatus: 'COOKING',
  });

  assert.equal(dCount, 1);
  assert.equal(oCount, 1);
  assert.ok(displayClient.chunks[0].includes('event: display:update'));
  assert.ok(orderClient.chunks[0].includes('event: payment:update'));
  assert.ok(orderClient.chunks[0].includes('COOKING'));

  unsubDisp();
  unsubOrder();
});
