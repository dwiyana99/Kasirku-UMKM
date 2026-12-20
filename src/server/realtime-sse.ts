/**
 * KasirAkun UMKM — Lightweight Multi-Tenant SSE (Server-Sent Events) Live Relay
 *
 * Architectural Purpose:
 * - Layer 1 (Real-Time Live Push in Server RAM — ZERO Neon PostgreSQL wakeups):
 *   Instantly delivers Kitchen Tickets (KDS), Kitchen Status updates, Customer Display
 *   QRIS screens, and QR Meja Self-Order confirmations across Web, PWA, and Android APK.
 * - Layer 2 (Scheduled Daily Neon Backup):
 *   Heavy ledger, stock, and order writes stay local (IndexedDB) and batch-flush to Neon
 *   at the scheduled backup hour (default 22:00), saving ~95% database CU-hours.
 */

import type express from 'express';
import { z } from 'zod';
import type { CustomerDisplaySnapshot, PaymentTransaction, TenantWorkspaceData } from '../types/domain.ts';

export type RealtimeSseEventName =
  | 'connected'
  | 'kitchen:ticket'
  | 'kitchen:status'
  | 'payment:update'
  | 'qr_order:paid'
  | 'pos:order_synced'
  | 'staff:updated'
  | 'display:update';

export interface LiveTicketPayload {
  id: string;
  tenantId: string;
  tenantSlug: string;
  orderNumber: string;
  tableNumber: string;
  customerName: string;
  grandTotal: string;
  mdrFee: string;
  paymentStatus: 'PENDING_QRIS' | 'PAID';
  kitchenStatus: 'PENDING' | 'COOKING' | 'READY' | 'SERVED';
  items: Array<{ name: string; qty: number; unitPrice: string; notes?: string }>;
  autoPrintTriggered: boolean;
  gatewayRefId: string;
  createdAt: string;
  paidAt: string | null;
}

export interface SseClientWriter {
  write: (chunk: string) => boolean | void;
  end?: () => void;
}

export class RealtimeSseHub {
  private tenantStreams = new Map<string, Set<SseClientWriter>>();
  private displayStreams = new Map<string, Set<SseClientWriter>>();
  private orderStatusStreams = new Map<string, Set<SseClientWriter>>();

  private addClient(map: Map<string, Set<SseClientWriter>>, key: string, client: SseClientWriter): void {
    const existing = map.get(key) ?? new Set<SseClientWriter>();
    existing.add(client);
    map.set(key, existing);
  }

  private removeClient(map: Map<string, Set<SseClientWriter>>, key: string, client: SseClientWriter): void {
    const existing = map.get(key);
    if (!existing) return;
    existing.delete(client);
    if (existing.size === 0) {
      map.delete(key);
    }
  }

  private broadcast(
    map: Map<string, Set<SseClientWriter>>,
    key: string,
    eventName: RealtimeSseEventName,
    payload: unknown
  ): number {
    const clients = map.get(key);
    if (!clients || clients.size === 0) return 0;
    const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    let delivered = 0;
    for (const client of Array.from(clients)) {
      try {
        client.write(serialized);
        delivered++;
      } catch {
        this.removeClient(map, key, client);
      }
    }
    return delivered;
  }

  subscribeTenant(tenantId: string, client: SseClientWriter): () => void {
    this.addClient(this.tenantStreams, tenantId, client);
    return () => this.removeClient(this.tenantStreams, tenantId, client);
  }

  subscribeDisplay(branchId: string, client: SseClientWriter): () => void {
    this.addClient(this.displayStreams, branchId, client);
    return () => this.removeClient(this.displayStreams, branchId, client);
  }

  subscribeOrderStatus(transactionId: string, client: SseClientWriter): () => void {
    this.addClient(this.orderStatusStreams, transactionId, client);
    return () => this.removeClient(this.orderStatusStreams, transactionId, client);
  }

  publishTenantEvent(tenantId: string, eventName: RealtimeSseEventName, payload: unknown): number {
    if (!tenantId) return 0;
    return this.broadcast(this.tenantStreams, tenantId, eventName, payload);
  }

  publishCustomerDisplay(branchId: string, snapshot: CustomerDisplaySnapshot): number {
    if (!branchId) return 0;
    return this.broadcast(this.displayStreams, branchId, 'display:update', snapshot);
  }

  publishOrderStatus(
    transactionId: string,
    payload: {
      transactionId: string;
      orderId?: string | null;
      status: PaymentTransaction['status'];
      paidAt: string | null;
      kitchenStatus?: 'PENDING' | 'COOKING' | 'READY' | 'SERVED' | null;
    }
  ): number {
    if (!transactionId) return 0;
    return this.broadcast(this.orderStatusStreams, transactionId, 'payment:update', payload);
  }

  getConnectedCounts(): { tenants: number; displays: number; orders: number } {
    return {
      tenants: Array.from(this.tenantStreams.values()).reduce((sum, s) => sum + s.size, 0),
      displays: Array.from(this.displayStreams.values()).reduce((sum, s) => sum + s.size, 0),
      orders: Array.from(this.orderStatusStreams.values()).reduce((sum, s) => sum + s.size, 0),
    };
  }
}

export interface SessionLike {
  email: string;
  role: 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF' | 'GUEST';
  accountScope: 'DEMO' | 'REAL' | 'SIMULATION';
  ownerAccountId: string;
  allowedTenantIds: string[];
  tenantId?: string;
}

export interface RealtimeRoutesDeps {
  hub: RealtimeSseHub;
  liveTickets: Map<string, LiveTicketPayload>;
  verifyToken: (token: string) => SessionLike | null;
  extractSessionFromRequest: (req: express.Request) => SessionLike | null;
  assertTenantAccess: (session: SessionLike, tenantId: string, targetScope?: 'DEMO' | 'REAL' | 'SIMULATION') => boolean;
  findWorkspaceByTenantId: (tenantId: string) => { scope: 'DEMO' | 'REAL' | 'SIMULATION'; workspace: TenantWorkspaceData } | undefined;
  getCustomerDisplaySnapshot: (branchId: string) => CustomerDisplaySnapshot;
  getOrderStatusSnapshot: (transactionId: string) => {
    found: boolean;
    transactionId: string;
    orderId?: string | null;
    status?: PaymentTransaction['status'];
    paidAt?: string | null;
    kitchenStatus?: 'PENDING' | 'COOKING' | 'READY' | 'SERVED' | null;
  };
}

function initSseResponseHeaders(res: express.Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
}

const kitchenTicketRelaySchema = z.object({
  id: z.string().min(1).max(120),
  tenantId: z.string().min(1).max(120),
  tenantSlug: z.string().min(1).max(140).default('umkm'),
  orderNumber: z.string().min(1).max(80),
  tableNumber: z.string().max(40).default('KASIR'),
  customerName: z.string().max(120).default('Pelanggan Umum'),
  grandTotal: z.string().regex(/^\d+(\.\d+)?$/).default('0'),
  mdrFee: z.string().regex(/^\d+(\.\d+)?$/).default('0'),
  paymentStatus: z.enum(['PENDING_QRIS', 'PAID']).default('PAID'),
  kitchenStatus: z.enum(['PENDING', 'COOKING', 'READY', 'SERVED']).default('PENDING'),
  items: z
    .array(
      z.object({
        productId: z.string().optional(),
        name: z.string().min(1).max(160),
        qty: z.number().positive(),
        unitPrice: z.string().default('0'),
        notes: z.string().max(240).optional(),
      })
    )
    .min(1)
    .max(200),
  orderSource: z.enum(['POS_CASHIER', 'QR_SELF_ORDER', 'FREELANCE_INVOICE']).optional(),
  paymentMethod: z.string().max(40).optional(),
  gatewayRefId: z.string().max(120).optional(),
  createdAt: z.string().optional(),
  paidAt: z.string().nullable().optional(),
});

export function mountRealtimeSseRoutes(app: express.Express, deps: RealtimeRoutesDeps): void {
  const {
    hub,
    liveTickets,
    verifyToken,
    extractSessionFromRequest,
    assertTenantAccess,
    findWorkspaceByTenantId,
    getCustomerDisplaySnapshot,
    getOrderStatusSnapshot,
  } = deps;

  // 1. Authenticated Tenant SSE Stream (Web, PWA & Capacitor APK)
  app.get('/api/realtime/stream', (req, res) => {
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const session = extractSessionFromRequest(req) ?? (queryToken ? verifyToken(queryToken) : null);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk stream SSE real-time.' });
    }

    const tenantId = String(req.query.tenantId || '').trim();
    if (!tenantId) {
      return res.status(400).json({ error: 'Parameter tenantId wajib diisi.' });
    }

    const rec = findWorkspaceByTenantId(tenantId);
    if (!rec || !assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk stream usaha ini.' });
    }

    initSseResponseHeaders(res);
    const unsubscribe = hub.subscribeTenant(tenantId, res);

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        ok: true,
        tenantId,
        syncMode: rec.workspace.tenant.settings?.syncPolicy?.mode ?? 'DAILY_SCHEDULED',
        serverTime: new Date().toISOString(),
      })}\n\n`
    );

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
        unsubscribe();
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // 2. Public Counter Customer Facing Display SSE Stream (/customer-display/:branchId)
  app.get('/api/realtime/customer-display/:branchId', (req, res) => {
    const branchId = String(req.params.branchId || '').trim();
    if (!branchId) {
      return res.status(400).json({ error: 'branchId wajib diisi.' });
    }

    initSseResponseHeaders(res);
    const unsubscribe = hub.subscribeDisplay(branchId, res);

    const initialSnapshot = getCustomerDisplaySnapshot(branchId);
    res.write(`event: display:update\ndata: ${JSON.stringify(initialSnapshot)}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
        unsubscribe();
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // 3. Public QR Self-Order Status & Kitchen Progress SSE Stream
  app.get('/api/realtime/order-status/:transactionId', (req, res) => {
    const transactionId = String(req.params.transactionId || '').trim();
    if (!transactionId) {
      return res.status(400).json({ error: 'transactionId wajib diisi.' });
    }

    initSseResponseHeaders(res);
    const unsubscribe = hub.subscribeOrderStatus(transactionId, res);

    const initialStatus = getOrderStatusSnapshot(transactionId);
    if (initialStatus.found && initialStatus.status) {
      res.write(
        `event: payment:update\ndata: ${JSON.stringify({
          transactionId: initialStatus.transactionId,
          orderId: initialStatus.orderId ?? null,
          status: initialStatus.status,
          paidAt: initialStatus.paidAt ?? null,
          kitchenStatus: initialStatus.kitchenStatus ?? null,
        })}\n\n`
      );
    } else {
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, transactionId })}\n\n`);
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
        unsubscribe();
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // 4. Lightweight RAM-Only POS -> KDS SSE Relay (ZERO Neon DB queries!)
  app.post('/api/realtime/kitchen-ticket', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan untuk mengirim tiket dapur.' });
    }
    const parsed = kitchenTicketRelaySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Payload tiket dapur tidak valid.',
        details: parsed.error.flatten(),
      });
    }
    const d = parsed.data;
    const rec = findWorkspaceByTenantId(d.tenantId);
    if (!rec || !assertTenantAccess(session, d.tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk tenant ini.' });
    }

    const nowIso = new Date().toISOString();
    const ticket: LiveTicketPayload = {
      id: d.id,
      tenantId: d.tenantId,
      tenantSlug: d.tenantSlug || rec.workspace.tenant.slug,
      orderNumber: d.orderNumber,
      tableNumber: d.tableNumber,
      customerName: d.customerName,
      grandTotal: d.grandTotal,
      mdrFee: d.mdrFee,
      paymentStatus: d.paymentStatus,
      kitchenStatus: d.kitchenStatus,
      items: d.items.map((item) => ({
        name: item.name,
        qty: item.qty,
        unitPrice: item.unitPrice,
        notes: item.notes,
      })),
      autoPrintTriggered: true,
      gatewayRefId: d.gatewayRefId || d.id,
      createdAt: d.createdAt || nowIso,
      paidAt: d.paidAt ?? (d.paymentStatus === 'PAID' ? nowIso : null),
    };

    liveTickets.set(ticket.id, ticket);

    const delivered = hub.publishTenantEvent(d.tenantId, 'kitchen:ticket', {
      ticket,
      orderSource: d.orderSource ?? 'POS_CASHIER',
      paymentMethod: d.paymentMethod ?? 'CASH',
      rawItems: d.items,
      emittedAt: nowIso,
    });

    return res.status(200).json({
      ok: true,
      ticket,
      deliveredClients: delivered,
      neonDbTouched: false,
    });
  });
}
