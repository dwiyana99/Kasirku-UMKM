import type {
  InventoryMovement,
  JournalEntry,
  OperationalExpense,
  Order,
  Product,
  SalesReturnRecord,
  TenantWorkspaceData,
  WorkspaceSyncPolicy,
} from '../../types/domain.ts';

export type WorkspaceSyncMode = WorkspaceSyncPolicy['mode'];

export type LiveDeltaAction =
  | 'POS_SALE'
  | 'ORDER_SETTLED'
  | 'ORDER_VOID'
  | 'SALES_RETURN'
  | 'EXPENSE'
  | 'STOCK_UPDATE';

export interface ProductStockDeltaSnapshot {
  productId: string;
  stockQty: string;
  warehouseQty?: string;
  shelfQty?: string;
  costPriceAvg?: string;
  sellingPrice?: string;
}

export interface WorkspaceLiveDeltaPayload {
  originDeviceId: string;
  tenantId: string;
  action: LiveDeltaAction;
  actorName?: string;
  orders?: Order[];
  journalEntries?: JournalEntry[];
  reversedJournalIds?: string[];
  inventoryMovements?: InventoryMovement[];
  stockUpdates?: ProductStockDeltaSnapshot[];
  expenses?: OperationalExpense[];
  salesReturns?: SalesReturnRecord[];
  emittedAt: string;
}

export type SseConnectionState = 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';

export interface ConnectionStatusPresentation {
  tone: 'blue' | 'emerald' | 'amber' | 'stone';
  shortLabel: string;
  badgeTitle: string;
  dbModeLabel: string;
  liveChannelLabel: string;
  detailText: string;
}

const DEVICE_ID_STORAGE_KEY = 'kasirakun_local_device_id_v1';

let cachedFallbackDeviceId: string | null = null;

export function getOrCreateLocalDeviceId(): string {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && existing.length >= 6) {
        return existing;
      }
      const generated = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
      return generated;
    } catch {
      // fall back to in-memory device id
    }
  }
  if (!cachedFallbackDeviceId) {
    cachedFallbackDeviceId = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
  return cachedFallbackDeviceId;
}

export function extractStockUpdatesFromProducts(
  before: Product[],
  after: Product[],
): ProductStockDeltaSnapshot[] {
  const beforeMap = new Map(before.map((p) => [p.id, p]));
  const updates: ProductStockDeltaSnapshot[] = [];
  for (const next of after) {
    const prev = beforeMap.get(next.id);
    if (
      !prev ||
      prev.stockQty !== next.stockQty ||
      prev.warehouseQty !== next.warehouseQty ||
      prev.shelfQty !== next.shelfQty ||
      prev.costPriceAvg !== next.costPriceAvg ||
      prev.sellingPrice !== next.sellingPrice
    ) {
      updates.push({
        productId: next.id,
        stockQty: next.stockQty,
        ...(next.warehouseQty !== undefined ? { warehouseQty: next.warehouseQty } : {}),
        ...(next.shelfQty !== undefined ? { shelfQty: next.shelfQty } : {}),
        costPriceAvg: next.costPriceAvg,
        sellingPrice: next.sellingPrice,
      });
    }
  }
  return updates;
}

function mergeByIdPrepend<T extends { id: string }>(
  existing: T[],
  incoming: T[] | undefined,
  replaceExisting = false,
): { list: T[]; changed: boolean } {
  if (!incoming || incoming.length === 0) {
    return { list: existing, changed: false };
  }
  const map = new Map<string, number>();
  existing.forEach((item, idx) => map.set(item.id, idx));

  const next = [...existing];
  const toPrepend: T[] = [];
  let changed = false;

  for (const item of incoming) {
    if (!item || !item.id) continue;
    const foundIdx = map.get(item.id);
    if (foundIdx === undefined) {
      if (!toPrepend.some((x) => x.id === item.id)) {
        toPrepend.push(item);
        changed = true;
      }
    } else if (replaceExisting) {
      const current = next[foundIdx];
      if (JSON.stringify(current) !== JSON.stringify(item)) {
        next[foundIdx] = item;
        changed = true;
      }
    }
  }

  if (toPrepend.length === 0 && !changed) {
    return { list: existing, changed: false };
  }
  return {
    list: [...toPrepend, ...next],
    changed: true,
  };
}

/**
 * Pure, idempotent live-delta merger for multi-device Zero-Neon sync.
 *
 * - Ignores own echoes (`delta.originDeviceId === localDeviceId`) so a device that
 *   both transacts and monitors (e.g. Owner phone used as POS) never double-applies.
 * - Updates orders, accounting journals, inventory movements, product stock, expenses,
 *   and sales returns in-memory so Ringkasan, Stok, Kartu Stok, Laba Rugi, Neraca,
 *   and Arus Kas stay live in real time without waking Neon PostgreSQL.
 */
export function applyWorkspaceLiveDelta(
  ws: TenantWorkspaceData,
  delta: WorkspaceLiveDeltaPayload,
  localDeviceId: string,
): { workspace: TenantWorkspaceData; changed: boolean; ignoredOwnEcho: boolean } {
  if (!delta || delta.tenantId !== ws.tenant.id) {
    return { workspace: ws, changed: false, ignoredOwnEcho: false };
  }
  if (localDeviceId && delta.originDeviceId && delta.originDeviceId === localDeviceId) {
    return { workspace: ws, changed: false, ignoredOwnEcho: true };
  }

  let changed = false;

  const ordersRes = mergeByIdPrepend(ws.orders, delta.orders, true);
  if (ordersRes.changed) changed = true;

  const movementsRes = mergeByIdPrepend(ws.inventoryMovements, delta.inventoryMovements, false);
  if (movementsRes.changed) changed = true;

  const expensesRes = mergeByIdPrepend(ws.expenses, delta.expenses, true);
  if (expensesRes.changed) changed = true;

  const returnsRes = mergeByIdPrepend(ws.salesReturns ?? [], delta.salesReturns, true);
  if (returnsRes.changed) changed = true;

  let nextJournals = ws.journalEntries;
  const journalsRes = mergeByIdPrepend(ws.journalEntries, delta.journalEntries, false);
  if (journalsRes.changed) {
    nextJournals = journalsRes.list;
    changed = true;
  }

  if (delta.reversedJournalIds && delta.reversedJournalIds.length > 0) {
    const revSet = new Set(delta.reversedJournalIds);
    let revChanged = false;
    nextJournals = nextJournals.map((je) => {
      if (revSet.has(je.id) && je.status !== 'REVERSED') {
        revChanged = true;
        return { ...je, status: 'REVERSED' as const };
      }
      return je;
    });
    if (revChanged) changed = true;
  }

  let nextProducts = ws.products;
  if (delta.stockUpdates && delta.stockUpdates.length > 0) {
    const stockMap = new Map(delta.stockUpdates.map((u) => [u.productId, u]));
    let prodChanged = false;
    nextProducts = ws.products.map((p) => {
      const upd = stockMap.get(p.id);
      if (!upd) return p;
      const nextStockQty = upd.stockQty ?? p.stockQty;
      const nextWh = upd.warehouseQty !== undefined ? upd.warehouseQty : p.warehouseQty;
      const nextShelf = upd.shelfQty !== undefined ? upd.shelfQty : p.shelfQty;
      const nextCost = upd.costPriceAvg !== undefined ? upd.costPriceAvg : p.costPriceAvg;
      const nextSell = upd.sellingPrice !== undefined ? upd.sellingPrice : p.sellingPrice;
      if (
        nextStockQty === p.stockQty &&
        nextWh === p.warehouseQty &&
        nextShelf === p.shelfQty &&
        nextCost === p.costPriceAvg &&
        nextSell === p.sellingPrice
      ) {
        return p;
      }
      prodChanged = true;
      return {
        ...p,
        stockQty: nextStockQty,
        warehouseQty: nextWh,
        shelfQty: nextShelf,
        costPriceAvg: nextCost,
        sellingPrice: nextSell,
      };
    });
    if (prodChanged) changed = true;
  }

  if (!changed) {
    return { workspace: ws, changed: false, ignoredOwnEcho: false };
  }

  return {
    workspace: {
      ...ws,
      orders: ordersRes.list,
      inventoryMovements: movementsRes.list,
      expenses: expensesRes.list,
      salesReturns: returnsRes.list,
      journalEntries: nextJournals,
      products: nextProducts,
    },
    changed: true,
    ignoredOwnEcho: false,
  };
}

/**
 * Adaptive polling interval for Upstash Redis REST replication.
 * Cuts Upstash command usage by 80-90% during idle periods while keeping active
 * restaurant/POS bursts responsive at 2.5 seconds.
 */
export function computeAdaptivePollIntervalMs(params: {
  scope: 'display' | 'order' | 'tenant' | 'user';
  lastActivityMs: number;
  nowMs?: number;
}): number {
  if (params.scope === 'user') {
    return 25_000;
  }
  const now = params.nowMs ?? Date.now();
  const idleMs = Math.max(0, now - params.lastActivityMs);
  if (idleMs <= 60_000) {
    return 2_500;
  }
  if (idleMs <= 5 * 60_000) {
    return 6_000;
  }
  return 15_000;
}

export function resolveConnectionStatusPresentation(params: {
  isOnline: boolean;
  syncMode: WorkspaceSyncMode;
  sseStatus: SseConnectionState;
  ablyEnabled?: boolean;
  ablySleepingSolo?: boolean;
  activeDeviceCount?: number;
  minDevicesToActivate?: number;
  upstashEnabled: boolean;
  backupTimeLabel: string;
}): ConnectionStatusPresentation {
  const dbModeLabel =
    params.syncMode === 'DAILY_SCHEDULED'
      ? `Hemat DB (${params.backupTimeLabel})`
      : 'Real-Time DB';
  const minDevices = Math.max(1, params.minDevicesToActivate ?? 2);
  const devCount = Math.max(1, params.activeDeviceCount ?? 1);

  if (!params.isOnline) {
    return {
      tone: 'amber',
      shortLabel: 'Offline · Lokal',
      badgeTitle: 'Mode Offline: transaksi disimpan di perangkat',
      dbModeLabel,
      liveChannelLabel: 'Offline (tidak ada internet)',
      detailText:
        'Transaksi tetap jalan 100% di perangkat dan akan tersinkron otomatis saat internet kembali aktif.',
    };
  }

  const liveChannelText = params.ablyEnabled
    ? `Ably Push Aktif (${devCount} Perangkat)`
    : params.upstashEnabled
      ? 'SSE Aktif (Upstash)'
      : 'SSE Aktif (Server Langsung)';

  if (params.syncMode === 'DAILY_SCHEDULED') {
    if (params.ablySleepingSolo) {
      return {
        tone: 'blue',
        shortLabel: 'Hemat DB · 1 Perangkat',
        badgeTitle: `Mode Hemat Database aktif. Hanya 1 perangkat online; Ably otomatis tidur hingga >=${minDevices} perangkat aktif.`,
        dbModeLabel,
        liveChannelLabel: `Ably Tidur (aktif otomatis saat ≥${minDevices} perangkat)`,
        detailText: `Hanya 1 perangkat aktif di usaha ini. Ably otomatis tidur untuk menghemat kuota gratis; semua transaksi aman di lokal & dibackup saat jadwal harian.`,
      };
    }
    if (params.sseStatus === 'CONNECTED') {
      return {
        tone: 'blue',
        shortLabel:
          params.ablyEnabled && devCount >= 2 ? `Hemat DB · Live (${devCount})` : 'Hemat DB · Live',
        badgeTitle: 'Mode Hemat Database aktif, pantauan live antarperangkat terhubung',
        dbModeLabel,
        liveChannelLabel: liveChannelText,
        detailText:
          'Database utama tetap tidur (0 query). Transaksi, stok, dan laporan tetap tampil live antarperangkat lewat internet, lalu dibackup otomatis saat jadwal harian.',
      };
    }
    return {
      tone: 'amber',
      shortLabel: 'Hemat DB · Menyambung',
      badgeTitle: 'Mode Hemat Database aktif, sedang menyambung jalur live',
      dbModeLabel,
      liveChannelLabel: 'Menyambung jalur live...',
      detailText:
        'Transaksi lokal tetap aman dan lancar. Sistem sedang menyambung ulang jalur pantauan live antarperangkat.',
    };
  }

  if (params.ablySleepingSolo) {
    return {
      tone: 'emerald',
      shortLabel: 'Real-Time · 1 Perangkat',
      badgeTitle: `Mode Real-Time Database aktif. Hanya 1 perangkat online; Ably tidur hingga >=${minDevices} perangkat.`,
      dbModeLabel,
      liveChannelLabel: `Ably Tidur (aktif saat ≥${minDevices} perangkat)`,
      detailText:
        'Perubahan langsung disimpan ke database utama. Jalur Ably antarperangkat tidur karena hanya 1 perangkat aktif.',
    };
  }

  if (params.sseStatus === 'CONNECTED') {
    return {
      tone: 'emerald',
      shortLabel: 'Real-Time · Live',
      badgeTitle: 'Mode Real-Time Database & live sync aktif',
      dbModeLabel,
      liveChannelLabel: liveChannelText,
      detailText:
        'Perubahan langsung disimpan ke database sekaligus dipancarkan live ke perangkat lain.',
    };
  }

  return {
    tone: 'stone',
    shortLabel: 'Real-Time · Menyambung',
    badgeTitle: 'Mode Real-Time Database, menyambung jalur live',
    dbModeLabel,
    liveChannelLabel: 'Menyambung jalur live...',
    detailText: 'Database langsung tersinkron; jalur live antarperangkat sedang menyambung ulang.',
  };
}
