import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChefHat,
  Clock,
  CheckCircle2,
  Flame,
  BellRing,
  Printer,
  QrCode,
  Radio,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ModuleGate } from '../components/ModuleGate';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';
import { useApp } from '../context/AppContext';
import type { KitchenStatus, Order } from '../types/domain';

const STATUS_FLOW: KitchenStatus[] = ['PENDING', 'COOKING', 'READY', 'SERVED'];

const STATUS_META: Record<
  KitchenStatus,
  { label: string; shortLabel: string; nextAction: string | null; toneClass: string }
> = {
  PENDING: {
    label: 'Menunggu Dapur',
    shortLabel: 'Menunggu',
    nextAction: 'Mulai Masak',
    toneClass: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
  },
  COOKING: {
    label: 'Sedang Dimasak',
    shortLabel: 'Dimasak',
    nextAction: 'Siap Saji',
    toneClass: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800',
  },
  READY: {
    label: 'Siap Diantar',
    shortLabel: 'Siap',
    nextAction: 'Tandai Disajikan',
    toneClass: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800',
  },
  SERVED: {
    label: 'Sudah Disajikan',
    shortLabel: 'Disajikan',
    nextAction: null,
    toneClass: 'text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700',
  },
};

function playKitchenBellChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [659.25, 880]; // E5 -> A5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.14);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.34);
    });
  } catch {
    // Ignore autoplay restriction errors
  }
}

export function KitchenPage() {
  const {
    activeWorkspace,
    updateKitchenStatus,
    hydrateLiveKitchenTickets,
    sseConnected,
    navigate,
  } = useApp();
  const [filterStatus, setFilterStatus] = useState<'ACTIVE' | 'ALL' | KitchenStatus>('ACTIVE');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [checkerOrder, setCheckerOrder] = useState<Order | null>(null);
  const seenPendingIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    void hydrateLiveKitchenTickets(activeWorkspace.tenant.id);
  }, [activeWorkspace.tenant.id, hydrateLiveKitchenTickets]);

  useEffect(() => {
    const pendingIds = activeWorkspace.orders
      .filter((o) => o.paymentStatus === 'PAID' && o.kitchenStatus === 'PENDING')
      .map((o) => o.id);
    if (seenPendingIdsRef.current === null) {
      seenPendingIdsRef.current = new Set(pendingIds);
      return;
    }
    const hasNewTicket = pendingIds.some((id) => !seenPendingIdsRef.current!.has(id));
    seenPendingIdsRef.current = new Set(pendingIds);
    if (hasNewTicket && soundEnabled) {
      playKitchenBellChime();
    }
  }, [activeWorkspace.orders, soundEnabled]);

  const paidOrders = useMemo(
    () =>
      activeWorkspace.orders.filter((o) => {
        if (o.paymentStatus !== 'PAID') return false;
        if (filterStatus === 'ACTIVE') return o.kitchenStatus !== 'SERVED';
        if (filterStatus === 'ALL') return true;
        return o.kitchenStatus === filterStatus;
      }),
    [activeWorkspace.orders, filterStatus]
  );

  // Group paid tickets by table number
  const groupedByTable = useMemo(() => {
    const groups = new Map<string, typeof paidOrders>();
    for (const order of paidOrders) {
      const key = order.tableNumber ? `Meja ${order.tableNumber}` : 'Takeaway / Kasir';
      const existing = groups.get(key) ?? [];
      groups.set(key, [...existing, order]);
    }
    return Array.from(groups.entries());
  }, [paidOrders]);

  const counts = useMemo(() => {
    const paid = activeWorkspace.orders.filter((o) => o.paymentStatus === 'PAID');
    return {
      PENDING: paid.filter((o) => o.kitchenStatus === 'PENDING').length,
      COOKING: paid.filter((o) => o.kitchenStatus === 'COOKING').length,
      READY: paid.filter((o) => o.kitchenStatus === 'READY').length,
      SERVED: paid.filter((o) => o.kitchenStatus === 'SERVED').length,
    };
  }, [activeWorkspace.orders]);

  const firstTable = activeWorkspace.tables[0];

  return (
    <AppShell
      title="Layar Dapur & Barista"
      subtitle="Antrean pesanan masuk per meja lengkap dengan pilihan rasa dan cetak checker"
      primaryAction={
        firstTable ? (
          <button
            type="button"
            onClick={() => navigate(`/order/${activeWorkspace.tenant.slug}/${firstTable.qrToken}`)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-stone-900 dark:bg-emerald-600 hover:bg-stone-800 dark:hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" strokeWidth={1.75} />
            <span>QR Meja {firstTable.tableNumber}</span>
          </button>
        ) : undefined
      }
    >
      <ModuleGate requiredModule="QR_TABLE_KITCHEN" featureTitle="Layar Dapur & Barista">
      <div className="space-y-6">
        {/* Status Counter & Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ACTIVE', label: `Antrean Aktif (${counts.PENDING + counts.COOKING + counts.READY})` },
                { id: 'PENDING', label: `Menunggu (${counts.PENDING})` },
                { id: 'COOKING', label: `Dimasak (${counts.COOKING})` },
                { id: 'READY', label: `Siap (${counts.READY})` },
                { id: 'SERVED', label: `Disajikan (${counts.SERVED})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  filterStatus === tab.id
                    ? 'bg-stone-900 dark:bg-emerald-600 text-white'
                    : 'bg-stone-100 dark:bg-[#141312] text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white border border-transparent dark:border-stone-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="kitchen-sse-status"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${
                sseConnected
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              }`}
            >
              <Radio className="w-3.5 h-3.5" strokeWidth={1.75} />
              {sseConnected ? 'Terhubung Langsung' : 'Menyambungkan...'}
            </span>
            <button
              type="button"
              data-testid="kitchen-sound-toggle"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap ${
                soundEnabled
                  ? 'bg-white border-stone-300 text-stone-800 hover:bg-stone-50'
                  : 'bg-stone-100 border-stone-200 text-stone-500'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              ) : (
                <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span>{soundEnabled ? 'Bel Pesanan Aktif' : 'Bel Senyap'}</span>
            </button>
          </div>
        </div>

        {/* Grouped Kitchen Tickets */}
        {groupedByTable.length === 0 ? (
          <div className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl p-12 text-center space-y-3">
            <ChefHat className="w-10 h-10 text-stone-300 dark:text-stone-700 mx-auto" />
            <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
              Tidak ada pesanan pada filter ini
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
              Buat pesanan dari Kasir POS atau selesaikan pembayaran QR Self-Order agar tiket dapur
              muncul otomatis di sini.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedByTable.map(([tableLabel, tickets]) => (
              <section key={tableLabel} className="space-y-3">
                <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-2">
                  <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">{tableLabel}</h2>
                  <span className="text-xs text-stone-500 dark:text-stone-400">{tickets.length} tiket pesanan</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {tickets.map((order) => {
                    const meta = STATUS_META[order.kitchenStatus];
                    const nextIdx = STATUS_FLOW.indexOf(order.kitchenStatus) + 1;
                    const nextStatus =
                      nextIdx < STATUS_FLOW.length ? STATUS_FLOW[nextIdx] : null;

                    return (
                      <article
                        key={order.id}
                        data-testid={`kds-ticket-${order.orderNumber}`}
                        className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2 bg-stone-50/70 dark:bg-[#141312]">
                            <div>
                              <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                                {order.tableNumber ? `Meja ${order.tableNumber}` : 'Takeaway'} ·{' '}
                                <span className="font-mono text-xs font-medium text-stone-600 dark:text-stone-400">
                                  {order.orderNumber}
                                </span>
                              </p>
                              <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5 mt-0.5">
                                <Clock className="w-3 h-3" />
                                <span>{new Date(order.createdAt).toLocaleTimeString('id-ID')}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {order.orderSource === 'QR_SELF_ORDER' ? 'QR Self-Order' : 'POS'}
                                </span>
                              </p>
                            </div>
                            <span className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${meta.toneClass}`}>
                              {meta.shortLabel}
                            </span>
                          </div>

                          <div className="p-4 space-y-2.5">
                            <p className="text-xs text-stone-500 dark:text-stone-400">
                              Pelanggan: <span className="text-stone-900 dark:text-stone-100 font-medium">{order.customerName}</span>
                            </p>
                            <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                              {order.items.map((item) => (
                                <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                                  <div className="flex items-baseline gap-2">
                                    <span className="text-sm font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                      {Number(item.qty)}×
                                    </span>
                                    <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                                      {item.itemNameSnapshot}
                                    </span>
                                  </div>
                                  {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                                    <ul
                                      data-testid={`kds-item-modifiers-${item.id}`}
                                      className="mt-1.5 ml-6 space-y-0.5 text-xs text-stone-700 dark:text-stone-300"
                                    >
                                      {item.selectedModifiers.map((m) => (
                                        <li
                                          key={`${m.groupId}-${m.optionId}`}
                                          className="flex items-baseline gap-1.5"
                                        >
                                          <span className="text-stone-400 dark:text-stone-500 font-medium">
                                            {m.groupName}:
                                          </span>
                                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                                            {m.optionLabel}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  {item.notes && (
                                    <p className="text-xs text-amber-900 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded px-2.5 py-1 mt-1.5 ml-6">
                                      Request: {item.notes}
                                    </p>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        {/* Status Workflow Action Bar */}
                        <div className="p-3.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/50 dark:bg-[#141312] space-y-2">
                          <div className="flex items-center gap-1.5">
                            {nextStatus ? (
                              <button
                                type="button"
                                onClick={() =>
                                  updateKitchenStatus(
                                    activeWorkspace.tenant.id,
                                    order.id,
                                    nextStatus
                                  )
                                }
                                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                              >
                                {nextStatus === 'COOKING' && <Flame className="w-3.5 h-3.5" strokeWidth={1.75} />}
                                {nextStatus === 'READY' && <BellRing className="w-3.5 h-3.5" strokeWidth={1.75} />}
                                {nextStatus === 'SERVED' && <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />}
                                <span>{meta.nextAction}</span>
                              </button>
                            ) : (
                              <div className="flex-1 text-center text-xs font-medium text-stone-500 dark:text-stone-400 py-1.5">
                                Selesai Disajikan
                              </div>
                            )}
                            <button
                              type="button"
                              data-testid={`kds-print-checker-${order.orderNumber}`}
                              onClick={() => setCheckerOrder(order)}
                              title="Cetak Checker Dapur / Barista (tanpa harga)"
                              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 dark:text-stone-200 bg-white dark:bg-[#1C1917] hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Checker</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-4 gap-1">
                            {STATUS_FLOW.map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  updateKitchenStatus(activeWorkspace.tenant.id, order.id, st)
                                }
                                className={`py-1 text-[10px] font-medium rounded border transition-colors ${
                                  order.kitchenStatus === st
                                    ? 'bg-stone-900 dark:bg-emerald-600 text-white border-stone-900 dark:border-emerald-600'
                                    : 'bg-white dark:bg-[#1C1917] text-stone-500 dark:text-stone-400 border-stone-200 dark:border-stone-700 hover:text-stone-900 dark:hover:text-stone-100'
                                }`}
                              >
                                {STATUS_META[st].shortLabel}
                              </button>
                            ))}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {checkerOrder && (
        <ThermalReceiptModal
          order={checkerOrder}
          tenant={activeWorkspace.tenant}
          initialMode="CHECKER"
          onClose={() => setCheckerOrder(null)}
        />
      )}
      </ModuleGate>
    </AppShell>
  );
}
