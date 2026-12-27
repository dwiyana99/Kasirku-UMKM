import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Decimal from 'decimal.js';
import {
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  LayoutGrid,
  Pencil,
  Plus,
  Printer,
  QrCode,
  ShoppingCart,
  Split,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ModuleGate } from '../components/ModuleGate';
import { useApp } from '../context/AppContext';
import { formatRupiah } from '../lib/pos/checkout-service';
import type { Order } from '../types/domain';

type TableViewMode = 'FLOOR_PLAN' | 'QR_CARDS';
type LiveTableOccupancy = 'AVAILABLE' | 'OCCUPIED' | 'WAITING_PAYMENT' | 'INACTIVE';

interface LiveTableInfo {
  status: LiveTableOccupancy;
  activeOrder: Order | null;
  activeOrders: Order[];
  totalGrandAmount: string;
  itemCount: number;
  minutesElapsed: number;
}

function formatElapsedDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  if (minutes >= 1440) {
    const days = Math.floor(minutes / 1440);
    return `${days}h+`;
  }
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hrs}j ${rem}m` : `${hrs}j`;
}

function resolveLiveTableInfo(
  tableId: string,
  tableNumber: string,
  isActive: boolean,
  orders: Order[]
): LiveTableInfo {
  if (!isActive) {
    return {
      status: 'INACTIVE',
      activeOrder: null,
      activeOrders: [],
      totalGrandAmount: '0.0000',
      itemCount: 0,
      minutesElapsed: 0,
    };
  }

  // Match active dine-in orders (Open Bill UNPAID or currently being prepared/served in kitchen)
  const matchingOrders = orders.filter((o) => {
    const matchesTable =
      o.tableId === tableId ||
      (o.tableNumber &&
        o.tableNumber.trim().toUpperCase() === tableNumber.trim().toUpperCase());
    if (!matchesTable) return false;
    if (o.paymentStatus === 'VOID') return false;
    if (o.paymentStatus === 'UNPAID') return true;
    if (o.kitchenStatus && o.kitchenStatus !== 'SERVED') return true;
    return false;
  });

  if (matchingOrders.length === 0) {
    return {
      status: 'AVAILABLE',
      activeOrder: null,
      activeOrders: [],
      totalGrandAmount: '0.0000',
      itemCount: 0,
      minutesElapsed: 0,
    };
  }

  const latest = matchingOrders[0];
  const itemCount = matchingOrders.reduce(
    (sum, ord) => sum + ord.items.reduce((acc, it) => acc + Number(it.qty || 0), 0),
    0
  );
  const totalGrandAmount = matchingOrders
    .reduce((sum, ord) => sum.plus(new Decimal(ord.grandTotal || '0')), new Decimal(0))
    .toFixed(4);
  const elapsedMs = Math.max(0, Date.now() - new Date(latest.createdAt).getTime());
  const minutesElapsed = Math.floor(elapsedMs / 60_000);

  const status: LiveTableOccupancy = matchingOrders.some((o) => o.paymentStatus === 'UNPAID')
    ? 'WAITING_PAYMENT'
    : 'OCCUPIED';

  return {
    status,
    activeOrder: latest,
    activeOrders: matchingOrders,
    totalGrandAmount,
    itemCount,
    minutesElapsed,
  };
}

export function TablesQrPage() {
  const {
    activeWorkspace,
    addTable,
    updateTable,
    deleteTable,
    moveOrMergeTable,
    splitOpenBill,
    navigate,
  } = useApp();

  const [viewMode, setViewMode] = useState<TableViewMode>('FLOOR_PLAN');
  const [newTableNumber, setNewTableNumber] = useState('');
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [editingNumber, setEditingNumber] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Move / Merge Table Modal state
  const [moveSource, setMoveSource] = useState<{
    tableId: string;
    tableNumber: string;
    order: Order;
  } | null>(null);
  const [selectedTargetTableId, setSelectedTargetTableId] = useState<string>('');

  // Split Bill Modal state
  const [splitSource, setSplitSource] = useState<{
    tableNumber: string;
    order: Order;
  } | null>(null);
  const [splitTab, setSplitTab] = useState<'BY_ITEMS' | 'EQUAL'>('BY_ITEMS');
  const [splitSelectedItemIds, setSplitSelectedItemIds] = useState<string[]>([]);
  const [splitEqualCount, setSplitEqualCount] = useState<number>(2);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4500);
  };

  const handleAddTable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNumber.trim()) return;
    const created = addTable(newTableNumber);
    flash(`Meja "${created.tableNumber}" & QR Self-Order unik berhasil dibuat.`);
    setNewTableNumber('');
  };

  const handleSaveRename = (tableId: string) => {
    if (!editingNumber.trim()) return;
    updateTable(tableId, { tableNumber: editingNumber.trim().toUpperCase() });
    setEditingTableId(null);
    flash('Nomor meja berhasil diperbarui.');
  };

  const tableLiveRows = useMemo(
    () =>
      activeWorkspace.tables.map((t) => ({
        table: t,
        live: resolveLiveTableInfo(t.id, t.tableNumber, t.isActive, activeWorkspace.orders),
      })),
    [activeWorkspace.tables, activeWorkspace.orders]
  );

  const summary = useMemo(() => {
    let available = 0;
    let occupied = 0;
    let waitingPayment = 0;
    let activeBillTotal = new Decimal(0);
    for (const row of tableLiveRows) {
      if (row.live.status === 'AVAILABLE') available += 1;
      else if (row.live.status === 'OCCUPIED') occupied += 1;
      else if (row.live.status === 'WAITING_PAYMENT') waitingPayment += 1;
      if (row.live.activeOrders.length > 0) {
        activeBillTotal = activeBillTotal.plus(new Decimal(row.live.totalGrandAmount || '0'));
      }
    }
    return {
      totalActive: activeWorkspace.tables.filter((t) => t.isActive).length,
      available,
      occupied,
      waitingPayment,
      activeBillTotal: activeBillTotal.toFixed(4),
    };
  }, [tableLiveRows, activeWorkspace.tables]);

  const openMoveModal = (tableId: string, tableNumber: string, order: Order) => {
    setMoveSource({ tableId, tableNumber, order });
    const firstCandidate = tableLiveRows.find((r) => r.table.isActive && r.table.id !== tableId);
    setSelectedTargetTableId(firstCandidate?.table.id ?? '');
  };

  const handleConfirmMoveOrMerge = () => {
    if (!moveSource || !selectedTargetTableId) return;
    const targetRow = tableLiveRows.find((r) => r.table.id === selectedTargetTableId);
    if (!targetRow) return;
    const mergeOrderId = targetRow.live.activeOrder?.id;
    moveOrMergeTable(
      moveSource.order.id,
      targetRow.table.id,
      targetRow.table.tableNumber,
      mergeOrderId
    );
    flash(
      mergeOrderId
        ? `Tagihan Meja ${moveSource.tableNumber} berhasil digabung ke Meja ${targetRow.table.tableNumber}.`
        : `Pesanan Meja ${moveSource.tableNumber} dipindahkan ke Meja ${targetRow.table.tableNumber}.`
    );
    setMoveSource(null);
    setSelectedTargetTableId('');
  };

  const openSplitModal = (tableNumber: string, order: Order) => {
    setSplitSource({ tableNumber, order });
    if (order.items.length >= 2) {
      setSplitTab('BY_ITEMS');
      setSplitSelectedItemIds([order.items[0].id]);
    } else {
      setSplitTab('EQUAL');
      setSplitSelectedItemIds([]);
    }
    setSplitEqualCount(2);
  };

  const toggleSplitItem = (itemId: string) => {
    setSplitSelectedItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const handleConfirmSplit = () => {
    if (!splitSource) return;
    if (splitTab === 'BY_ITEMS') {
      if (
        splitSelectedItemIds.length === 0 ||
        splitSelectedItemIds.length >= splitSource.order.items.length
      ) {
        return;
      }
      const parts = splitOpenBill(splitSource.order.id, 'BY_ITEMS', splitSelectedItemIds);
      if (parts.length > 1) {
        flash(
          `Tagihan Meja ${splitSource.tableNumber} berhasil dipecah menjadi ${parts.length} nota (A & B). Lanjutkan pembayaran di Kasir.`
        );
      }
    } else {
      const parts = splitOpenBill(splitSource.order.id, 'EQUAL', splitEqualCount);
      if (parts.length > 1) {
        flash(
          `Tagihan Meja ${splitSource.tableNumber} berhasil dibagi rata untuk ${parts.length} orang. Lanjutkan pembayaran di Kasir.`
        );
      }
    }
    setSplitSource(null);
  };

  return (
    <AppShell
      title="Denah Meja & QR Self-Order"
      subtitle="Pantau status meja restoran secara langsung, buka pesanan meja di kasir, dan cetak QR Code pemesanan mandiri"
      primaryAction={
        <div className="flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Mode tampilan meja"
            className="inline-flex p-1 bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'FLOOR_PLAN'}
              data-testid="tables-tab-floor-plan"
              onClick={() => setViewMode('FLOOR_PLAN')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'FLOOR_PLAN'
                  ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Denah Meja</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'QR_CARDS'}
              data-testid="tables-tab-qr-cards"
              onClick={() => setViewMode('QR_CARDS')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'QR_CARDS'
                  ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kartu QR</span>
            </button>
          </div>
          {viewMode === 'QR_CARDS' && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 min-h-[38px] px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" strokeWidth={1.75} />
              <span className="hidden sm:inline">Cetak Semua QR</span>
            </button>
          )}
        </div>
      }
    >
      <ModuleGate requiredModule="QR_TABLE_KITCHEN" featureTitle="Denah Meja & QR Self-Order">
        <div className="space-y-5">
          {notice && (
            <div
              role="status"
              className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 text-xs font-medium text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
              <span>{notice}</span>
            </div>
          )}

          {/* Live KPI Summary Strip */}
          <div
            data-testid="tables-live-summary"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl px-4 py-3">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Meja Kosong / Siap</p>
              <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {summary.available}
                <span className="text-xs font-normal text-stone-400 dark:text-stone-500 ml-1">
                  / {summary.totalActive}
                </span>
              </p>
            </div>
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl px-4 py-3">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Sedang Makan / Proses</p>
              <p className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-0.5">
                {summary.occupied}
              </p>
            </div>
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl px-4 py-3">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Open Bill / Menunggu Bayar</p>
              <p className="text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                {summary.waitingPayment}
              </p>
            </div>
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl px-4 py-3">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Nilai Tagihan Meja Aktif</p>
              <p className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                {formatRupiah(summary.activeBillTotal)}
              </p>
            </div>
          </div>

          {/* Create New QR Table Bar */}
          <form
            onSubmit={handleAddTable}
            className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-end gap-3"
          >
            <div className="flex-1">
              <label
                htmlFor="new-table-num"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Tambah Meja / Area QR Baru
              </label>
              <input
                id="new-table-num"
                type="text"
                required
                value={newTableNumber}
                onChange={(e) => setNewTableNumber(e.target.value)}
                placeholder="Contoh: 08, VIP-1, OUTDOOR-2, BAR-1"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              <span>Tambah Meja</span>
            </button>
          </form>

          {/* Empty State */}
          {activeWorkspace.tables.length === 0 ? (
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-12 text-center space-y-2">
              <UtensilsCrossed className="w-10 h-10 text-stone-300 dark:text-stone-600 mx-auto" strokeWidth={1.75} />
              <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                Belum ada meja terdaftar
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Tambahkan nomor meja di atas untuk langsung melihat denah meja dan menghasilkan QR Code unik.
              </p>
            </div>
          ) : viewMode === 'FLOOR_PLAN' ? (
            /* LIVE VISUAL FLOOR PLAN GRID */
            <div
              data-testid="tables-floor-plan-grid"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5"
            >
              {tableLiveRows.map(({ table: t, live }) => {
                const relPath = `/order/${activeWorkspace.tenant.slug}/${t.qrToken}`;
                const isEditing = editingTableId === t.id;

                const statusStyles =
                  live.status === 'WAITING_PAYMENT'
                    ? {
                        card: 'border-amber-300 dark:border-amber-700/80 bg-amber-50/40 dark:bg-amber-950/20',
                        badge: 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200',
                        label: 'Menunggu Bayar',
                      }
                    : live.status === 'OCCUPIED'
                      ? {
                          card: 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/40 dark:bg-emerald-950/20',
                          badge: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200',
                          label: 'Terisi · Dapur',
                        }
                      : live.status === 'AVAILABLE'
                        ? {
                            card: 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917]',
                            badge: 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300',
                            label: 'Tersedia',
                          }
                        : {
                            card: 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 opacity-65',
                            badge: 'bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-400',
                            label: 'Nonaktif',
                          };

                return (
                  <article
                    key={t.id}
                    data-testid={`floor-table-card-${t.tableNumber}`}
                    className={`border rounded-xl p-4 flex flex-col justify-between gap-3.5 transition-colors ${statusStyles.card}`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {isEditing ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={editingNumber}
                                onChange={(e) => setEditingNumber(e.target.value)}
                                aria-label="Ubah nomor meja"
                                className="w-24 px-2 py-1 text-xs bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveRename(t.id)}
                                aria-label="Simpan nama meja"
                                className="p-1 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded"
                              >
                                <Check className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTableId(null)}
                                aria-label="Batal ubah meja"
                                className="p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 rounded"
                              >
                                <X className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <div className="w-9 h-9 rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center font-mono font-bold text-sm text-stone-900 dark:text-stone-100 shrink-0">
                                {t.tableNumber}
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                                  Meja {t.tableNumber}
                                </h3>
                                <span
                                  className={`inline-block mt-0.5 text-[11px] font-semibold px-2 py-0.5 rounded ${statusStyles.badge}`}
                                >
                                  {statusStyles.label}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTableId(t.id);
                              setEditingNumber(t.tableNumber);
                            }}
                            aria-label={`Edit Meja ${t.tableNumber}`}
                            className="p-1.5 text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 rounded"
                          >
                            <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              deleteTable(t.id);
                              flash(`Meja "${t.tableNumber}" telah dihapus.`);
                            }}
                            aria-label={`Hapus Meja ${t.tableNumber}`}
                            className="p-1.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>

                      {/* Active Order Snapshot or Ready Prompt */}
                      {live.activeOrder ? (
                        <div className="rounded-lg bg-white/90 dark:bg-[#141312] border border-stone-200/80 dark:border-stone-800 p-2.5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 font-medium text-stone-800 dark:text-stone-200 truncate">
                              <Users className="w-3.5 h-3.5 text-stone-400 shrink-0" strokeWidth={1.75} />
                              <span className="truncate">{live.activeOrder.customerName}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0">
                              <Clock className="w-3 h-3" strokeWidth={1.75} />
                              {formatElapsedDuration(live.minutesElapsed)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-1 border-t border-stone-100 dark:border-stone-800">
                            <span className="text-[11px] text-stone-500 dark:text-stone-400">
                              {live.itemCount} item
                              {live.activeOrders.length > 1
                                ? ` · ${live.activeOrders.length} tagihan`
                                : ` · ${live.activeOrder.orderNumber}`}
                            </span>
                            <span className="font-mono font-bold tabular-nums text-stone-900 dark:text-stone-100">
                              {formatRupiah(live.totalGrandAmount)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-stone-500 dark:text-stone-400 py-2">
                          {t.isActive
                            ? 'Siap menerima tamu baru atau pesanan mandiri via QR.'
                            : 'Meja dinonaktifkan sementara.'}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        disabled={!t.isActive}
                        data-testid={`floor-table-open-pos-${t.tableNumber}`}
                        onClick={() => navigate(`/pos?tableId=${encodeURIComponent(t.id)}`)}
                        className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 dark:disabled:bg-stone-800 disabled:text-stone-500 rounded-lg transition-colors"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>{live.activeOrder ? 'Proses / Bayar di Kasir' : 'Buka di Kasir'}</span>
                      </button>

                      {live.activeOrder && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            data-testid={`floor-table-move-${t.tableNumber}`}
                            title="Pindah atau gabung meja"
                            onClick={() => openMoveModal(t.id, t.tableNumber, live.activeOrder!)}
                            className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-stone-800 dark:text-stone-200 bg-white dark:bg-[#141312] hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>Pindah</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`floor-table-split-${t.tableNumber}`}
                            disabled={
                              live.activeOrder.paymentStatus !== 'UNPAID' && !live.activeOrder.isOpenBill
                            }
                            onClick={() => openSplitModal(t.tableNumber, live.activeOrder!)}
                            className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-45 border border-amber-200 dark:border-amber-800 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Split className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>Split Bill</span>
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(relPath)}
                          className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200/80 dark:border-emerald-800 rounded-lg transition-colors"
                        >
                          <QrCode className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Menu QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateTable(t.id, { isActive: !t.isActive })}
                          className="min-h-[38px] px-2.5 py-1.5 text-[11px] font-medium text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-lg transition-colors"
                        >
                          {t.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* PRINTABLE QR TABLE CARDS GRID */
            <div
              data-testid="tables-qr-cards-grid"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              {activeWorkspace.tables.map((t) => {
                const relPath = `/order/${activeWorkspace.tenant.slug}/${t.qrToken}`;
                const fullUrl = `${originUrl}${relPath}`;
                const isEditing = editingTableId === t.id;

                return (
                  <article
                    key={t.id}
                    className={`bg-white dark:bg-[#1C1917] border rounded-xl p-4 flex flex-col items-center text-center gap-3 transition-colors ${
                      t.isActive
                        ? 'border-stone-200 dark:border-stone-800'
                        : 'border-stone-200 dark:border-stone-800 opacity-65 bg-stone-50 dark:bg-stone-900/50'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between text-xs">
                      <span
                        className={`font-semibold px-2 py-0.5 rounded ${
                          t.isActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        {t.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTableId(t.id);
                            setEditingNumber(t.tableNumber);
                          }}
                          aria-label={`Edit Meja ${t.tableNumber}`}
                          className="p-1 text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 rounded"
                        >
                          <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteTable(t.id);
                            flash(`Meja "${t.tableNumber}" telah dihapus.`);
                          }}
                          aria-label={`Hapus Meja ${t.tableNumber}`}
                          className="p-1 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>

                    <div className="bg-white p-3 border border-stone-200 rounded-xl">
                      <QRCodeSVG value={fullUrl} size={132} level="M" />
                    </div>

                    {isEditing ? (
                      <div className="w-full flex items-center gap-1">
                        <input
                          type="text"
                          value={editingNumber}
                          onChange={(e) => setEditingNumber(e.target.value)}
                          aria-label="Ubah nomor meja"
                          className="flex-1 min-w-0 px-2 py-1 text-xs bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveRename(t.id)}
                          aria-label="Simpan nama meja"
                          className="p-1 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded"
                        >
                          <Check className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTableId(null)}
                          aria-label="Batal ubah meja"
                          className="p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 rounded"
                        >
                          <X className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0 w-full">
                        <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          Meja {t.tableNumber}
                        </h3>
                        <p className="text-[11px] font-mono text-stone-400 dark:text-stone-500 truncate">
                          {t.qrToken}
                        </p>
                      </div>
                    )}

                    <div className="w-full flex flex-col gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => navigate(relPath)}
                        className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-lg transition-colors"
                      >
                        <QrCode className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Buka Menu QR</span>
                        <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTable(t.id, { isActive: !t.isActive })}
                        className="w-full min-h-[38px] py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-lg transition-colors"
                      >
                        {t.isActive ? 'Nonaktifkan Meja' : 'Aktifkan Kembali'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Move / Merge Table Modal */}
        {moveSource && (
          <div
            className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Pindah atau gabung meja"
            data-testid="move-merge-table-modal"
          >
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
              <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                    Pindah / Gabung Meja {moveSource.tableNumber}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    {moveSource.order.orderNumber} · {formatRupiah(moveSource.order.grandTotal)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMoveSource(null)}
                  aria-label="Tutup modal pindah meja"
                  className="p-2 text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 rounded-lg"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <div className="p-5 space-y-3 max-h-[60vh] overflow-y-auto">
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Pilih meja tujuan. Jika meja tujuan kosong maka pesanan dipindahkan; jika terisi maka tagihan digabungkan.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {tableLiveRows
                    .filter((r) => r.table.isActive && r.table.id !== moveSource.tableId)
                    .map((r) => {
                      const isSelected = selectedTargetTableId === r.table.id;
                      const isMerge = Boolean(r.live.activeOrder);
                      return (
                        <button
                          key={r.table.id}
                          type="button"
                          data-testid={`move-target-table-${r.table.tableNumber}`}
                          onClick={() => setSelectedTargetTableId(r.table.id)}
                          className={`min-h-[54px] p-2.5 rounded-lg border text-left transition-colors ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100'
                              : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141312] text-stone-800 dark:text-stone-200 hover:border-stone-300 dark:hover:border-stone-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold">Meja {r.table.tableNumber}</span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                isMerge
                                  ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                              }`}
                            >
                              {isMerge ? 'Gabung' : 'Kosong'}
                            </span>
                          </div>
                          {r.live.activeOrder && (
                            <p className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400 mt-1">
                              {formatRupiah(r.live.activeOrder.grandTotal)}
                            </p>
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMoveSource(null)}
                  className="min-h-[42px] px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!selectedTargetTableId}
                  data-testid="confirm-move-merge-table-btn"
                  onClick={handleConfirmMoveOrMerge}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 dark:disabled:bg-stone-700 rounded-lg"
                >
                  Konfirmasi
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Split Bill Modal */}
        {splitSource && (
          <div
            className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Split bill meja"
            data-testid="split-bill-table-modal"
          >
            <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
              <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                    Split Bill · Meja {splitSource.tableNumber}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Total {formatRupiah(splitSource.order.grandTotal)} ({splitSource.order.items.length} baris menu)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSplitSource(null)}
                  aria-label="Tutup modal split bill"
                  className="p-2 text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 rounded-lg"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[62vh] overflow-y-auto">
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-100 dark:bg-stone-800 rounded-lg">
                  <button
                    type="button"
                    data-testid="split-tab-by-items"
                    onClick={() => setSplitTab('BY_ITEMS')}
                    className={`min-h-[38px] text-xs font-semibold rounded-md transition-colors ${
                      splitTab === 'BY_ITEMS'
                        ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    Pisah per Item
                  </button>
                  <button
                    type="button"
                    data-testid="split-tab-equal"
                    onClick={() => setSplitTab('EQUAL')}
                    className={`min-h-[38px] text-xs font-semibold rounded-md transition-colors ${
                      splitTab === 'EQUAL'
                        ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    Bagi Rata
                  </button>
                </div>

                {splitTab === 'BY_ITEMS' ? (
                  splitSource.order.items.length < 2 ? (
                    <p className="text-xs text-stone-600 dark:text-stone-400 bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-lg p-3">
                      Pesanan hanya memiliki 1 baris item. Gunakan tab <span className="font-semibold">Bagi Rata</span> untuk membagi tagihan ke beberapa orang.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-stone-600 dark:text-stone-400">
                        Centang menu yang akan dipisahkan ke <span className="font-semibold text-stone-900 dark:text-stone-100">Tagihan A</span> (sisanya masuk Tagihan B):
                      </p>
                      <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-lg overflow-hidden">
                        {splitSource.order.items.map((item) => {
                          const checked = splitSelectedItemIds.includes(item.id);
                          const lineTotal = new Decimal(item.qty).times(new Decimal(item.unitPrice));
                          return (
                            <label
                              key={item.id}
                              className="flex items-center justify-between gap-3 px-3 py-2.5 bg-white dark:bg-[#141312] hover:bg-stone-50 dark:hover:bg-stone-900 cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSplitItem(item.id)}
                                  className="w-4 h-4 accent-emerald-600 rounded shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate">
                                    {Number(item.qty)}x {item.itemNameSnapshot}
                                  </p>
                                  {(item.selectedModifiers?.length || item.variantName) && (
                                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                                      {item.selectedModifiers?.length
                                        ? item.selectedModifiers.map((m) => m.optionLabel).join(', ')
                                        : item.variantName}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <span className="text-xs font-mono tabular-nums font-semibold text-stone-800 dark:text-stone-200 shrink-0">
                                {formatRupiah(lineTotal.toFixed(4))}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Terpilih untuk Nota A: <span className="font-mono font-semibold">{splitSelectedItemIds.length}</span> dari {splitSource.order.items.length} baris. Pajak & layanan dibagi proporsional.
                      </p>
                    </div>
                  )
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-stone-600 dark:text-stone-400">
                      Bagi total tagihan sama rata menjadi beberapa nota terpisah:
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {[2, 3, 4, 5, 6].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setSplitEqualCount(cnt)}
                          className={`min-h-[42px] text-xs font-mono font-bold rounded-lg border transition-colors ${
                            splitEqualCount === cnt
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141312] text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800'
                          }`}
                        >
                          {cnt}x
                        </button>
                      ))}
                    </div>
                    <div className="rounded-lg bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 px-3.5 py-2.5 flex items-center justify-between text-xs">
                      <span className="text-stone-600 dark:text-stone-400">Perkiraan per orang</span>
                      <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatRupiah(
                          new Decimal(splitSource.order.grandTotal || '0')
                            .div(splitEqualCount)
                            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
                            .toFixed(4)
                        )}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSplitSource(null)}
                  className="min-h-[42px] px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  data-testid="confirm-split-bill-table-btn"
                  disabled={
                    splitTab === 'BY_ITEMS' &&
                    (splitSource.order.items.length < 2 ||
                      splitSelectedItemIds.length === 0 ||
                      splitSelectedItemIds.length >= splitSource.order.items.length)
                  }
                  onClick={handleConfirmSplit}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 dark:disabled:bg-stone-700 rounded-lg"
                >
                  Pecah Tagihan
                </button>
              </div>
            </div>
          </div>
        )}
      </ModuleGate>
    </AppShell>
  );
}
