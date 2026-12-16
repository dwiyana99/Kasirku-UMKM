import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import {
  getOfflineSyncStatus,
  readOfflineQueue,
  subscribeOfflineQueue,
  subscribeOfflineSyncStatus,
  type OfflineQueuedTransaction,
  type OfflineSyncStatusSnapshot,
} from '../lib/offline/offline-queue';
import {
  listOfflineTransactionRecords,
  listPendingWorkspaceSnapshots,
  subscribeOfflineSnapshots,
  subscribeOfflineTransactions,
} from '../lib/offline/offline-store';
import type { IndexedDbOfflineTransaction } from '../lib/offline/offline-sync-engine';
import { formatRupiah } from '../lib/pos/checkout-service';

import { useApp } from '../context/AppContext';
import { formatBackupTimeHHMM, normalizeWorkspaceSyncPolicy } from '../lib/offline/daily-backup-scheduler';

export const OfflineIndicator: React.FC = () => {
  const { activeWorkspace } = useApp();
  const syncPolicy = normalizeWorkspaceSyncPolicy(activeWorkspace?.tenant?.settings?.syncPolicy);
  const isDailyScheduled = syncPolicy.mode === 'DAILY_SCHEDULED';
  const backupTimeLabel = formatBackupTimeHHMM(syncPolicy);

  const isOnline = useOnlineStatus();
  const [queuedItems, setQueuedItems] = useState<OfflineQueuedTransaction[]>(() => readOfflineQueue());
  const [idbTransactions, setIdbTransactions] = useState<IndexedDbOfflineTransaction[]>([]);
  const [pendingSnapshotCount, setPendingSnapshotCount] = useState<number>(0);
  const [syncStatus, setSyncStatus] = useState<OfflineSyncStatusSnapshot>(() => getOfflineSyncStatus());
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const refreshIdb = async () => {
      const [snaps, txRecords] = await Promise.all([
        listPendingWorkspaceSnapshots(),
        listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED', 'SYNCING'] }),
      ]);
      if (active) {
        setPendingSnapshotCount(snaps.length);
        setIdbTransactions(txRecords);
      }
    };
    void refreshIdb();

    const unsubQueue = subscribeOfflineQueue(() => {
      setQueuedItems(readOfflineQueue());
    });
    const unsubSnap = subscribeOfflineSnapshots(() => {
      void refreshIdb();
    });
    const unsubTx = subscribeOfflineTransactions(() => {
      void refreshIdb();
    });
    const unsubSync = subscribeOfflineSyncStatus((next) => {
      setSyncStatus(next);
      void refreshIdb();
    });
    return () => {
      active = false;
      unsubQueue();
      unsubSnap();
      unsubTx();
      unsubSync();
    };
  }, []);

  const triggerManualSync = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kasirakun-trigger-offline-sync'));
    }
  };

  const pendingTotal = Math.max(idbTransactions.length, queuedItems.length, pendingSnapshotCount);

  const renderQueueDrawer = () => {
    if (!drawerOpen || idbTransactions.length === 0) return null;
    return (
      <div
        data-testid="offline-idb-queue-drawer"
        className="mb-2 ml-auto w-80 sm:w-96 rounded-xl border border-stone-200 bg-white shadow-lg overflow-hidden text-xs"
      >
        <div className="px-3.5 py-2.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-2">
          <span className="font-semibold text-stone-800 inline-flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
            Antrean Lokal IndexedDB ({idbTransactions.length})
          </span>
          {isOnline && (
            <button
              type="button"
              data-testid="offline-drawer-sync-btn"
              onClick={triggerManualSync}
              className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors"
            >
              {isDailyScheduled ? 'Backup Sekarang' : 'Sinkronkan'}
            </button>
          )}
        </div>
        <div className="max-h-52 overflow-y-auto divide-y divide-stone-100">
          {idbTransactions.map((tx) => (
            <div key={tx.clientTxId} className="px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono font-semibold text-stone-900 truncate">{tx.orderNumber}</p>
                <p className="text-[11px] text-stone-500 truncate">
                  {tx.customerName} · {tx.status === 'FAILED' ? 'Gagal, siap ulang' : 'Tersimpan lokal'}
                </p>
              </div>
              <span className="font-mono font-semibold tabular-nums text-stone-900 shrink-0">
                {formatRupiah(tx.grandTotal)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (!isOnline) {
    return (
      <div className="fixed bottom-4 right-4 z-50 max-w-md">
        {renderQueueDrawer()}
        <div
          role="status"
          data-testid="offline-status-banner"
          className="flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-sm"
        >
          <WifiOff className="h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
          <span className="leading-snug">
            Mode Offline (IndexedDB aktif) · Transaksi tetap berjalan &amp;{' '}
            {isDailyScheduled
              ? `siap dibackup pukul ${backupTimeLabel}`
              : 'otomatis tersinkron saat koneksi stabil'}
            {pendingTotal > 0 ? ` (${pendingTotal} antrean lokal)` : ''}.
          </span>
          {idbTransactions.length > 0 && (
            <button
              type="button"
              data-testid="offline-toggle-queue-btn"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label="Lihat daftar antrean offline IndexedDB"
              className="p-1 rounded-md text-amber-900 hover:bg-amber-200/70 shrink-0"
            >
              {drawerOpen ? (
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (syncStatus.state === 'SYNCING') {
    return (
      <div
        role="status"
        data-testid="offline-syncing-banner"
        className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 shadow-sm"
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600 shrink-0" strokeWidth={1.75} />
        <span>
          Menyinkronkan {syncStatus.pendingCount || pendingTotal} data lokal ke database...
        </span>
      </div>
    );
  }

  if (syncStatus.state === 'ERROR') {
    return (
      <div className="fixed bottom-4 right-4 z-50 max-w-md">
        {renderQueueDrawer()}
        <div
          role="alert"
          data-testid="offline-sync-error-banner"
          className="flex flex-wrap items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-900 shadow-sm"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
          <span>{syncStatus.lastError || 'Gagal menyinkronkan data offline.'}</span>
          <button
            type="button"
            onClick={triggerManualSync}
            className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold transition-colors"
          >
            Coba Sinkronkan Lagi
          </button>
        </div>
      </div>
    );
  }

  if (syncStatus.state === 'SYNCED' && syncStatus.syncedCount > 0) {
    return (
      <div
        role="status"
        data-testid="offline-synced-banner"
        className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 shadow-sm"
      >
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
        <span>
          Backup selesai · {syncStatus.syncedCount} perubahan lokal berhasil tersimpan ke database.
        </span>
      </div>
    );
  }

  if (pendingTotal > 0) {
    return (
      <div className="fixed bottom-4 right-4 z-50 max-w-md">
        {renderQueueDrawer()}
        <div
          role="status"
          data-testid="offline-pending-banner"
          className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-sm ${
            isDailyScheduled
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-amber-200 bg-amber-50 text-amber-950'
          }`}
        >
          <Database
            className={`h-3.5 w-3.5 shrink-0 ${
              isDailyScheduled ? 'text-emerald-700' : 'text-amber-700'
            }`}
            strokeWidth={1.75}
          />
          <span>
            {isDailyScheduled
              ? `Mode Hemat DB · ${pendingTotal} data tersimpan lokal (backup pukul ${backupTimeLabel})`
              : `${pendingTotal} transaksi lokal IndexedDB menunggu sinkronisasi.`}
          </span>
          {idbTransactions.length > 0 && (
            <button
              type="button"
              data-testid="offline-toggle-queue-btn"
              onClick={() => setDrawerOpen((v) => !v)}
              className="px-2 py-1 rounded-md border border-stone-300 bg-white text-[11px] font-semibold text-stone-800 hover:bg-stone-100"
            >
              {drawerOpen ? 'Tutup' : 'Detail'}
            </button>
          )}
          <button
            type="button"
            data-testid="offline-manual-sync-btn"
            onClick={triggerManualSync}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
          >
            {isDailyScheduled ? 'Backup Sekarang' : 'Sinkronkan'}
          </button>
        </div>
      </div>
    );
  }

  return null;
};
