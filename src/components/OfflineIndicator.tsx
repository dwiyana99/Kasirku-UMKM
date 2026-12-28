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
  listPendingMediaUploads,
  listPendingWorkspaceSnapshots,
  subscribeOfflineSnapshots,
  subscribeOfflineTransactions,
  subscribePendingMediaUploads,
} from '../lib/offline/offline-store';
import type { IndexedDbOfflineTransaction } from '../lib/offline/offline-sync-engine';
import { formatRupiah } from '../lib/pos/checkout-service';

import { useApp } from '../context/AppContext';
import {
  formatBackupScheduleWithZone,
  isMissedScheduledBackupPending,
  normalizeWorkspaceSyncPolicy,
} from '../lib/offline/daily-backup-scheduler';

const FLOATING_POS_CLASS =
  'fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-40 sm:max-w-sm';

function isPublicCustomerOrMarketingPath(pathname: string): boolean {
  const cleanPath = pathname.split('?')[0] || '/';
  if (
    cleanPath === '/' ||
    cleanPath === '/login' ||
    cleanPath === '/register' ||
    cleanPath === '/demo' ||
    cleanPath === '/terms' ||
    cleanPath === '/privacy'
  ) {
    return true;
  }
  return (
    cleanPath.startsWith('/toko/') ||
    cleanPath.startsWith('/order/') ||
    cleanPath.startsWith('/menu/') ||
    cleanPath.startsWith('/qr/')
  );
}

export const OfflineIndicator: React.FC = () => {
  const { route: pathname, activeWorkspace } = useApp();
  const syncPolicy = normalizeWorkspaceSyncPolicy(activeWorkspace?.tenant?.settings?.syncPolicy);
  const isDailyScheduled = syncPolicy.mode === 'DAILY_SCHEDULED';
  const backupTimeLabel = formatBackupScheduleWithZone(syncPolicy);

  const isOnline = useOnlineStatus();
  const [queuedItems, setQueuedItems] = useState<OfflineQueuedTransaction[]>(() => readOfflineQueue());
  const [idbTransactions, setIdbTransactions] = useState<IndexedDbOfflineTransaction[]>([]);
  const [pendingSnapshotCount, setPendingSnapshotCount] = useState<number>(0);
  const [pendingMediaCount, setPendingMediaCount] = useState<number>(0);
  const [syncStatus, setSyncStatus] = useState<OfflineSyncStatusSnapshot>(() => getOfflineSyncStatus());
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const refreshIdb = async () => {
      const [snaps, txRecords, mediaRecords] = await Promise.all([
        listPendingWorkspaceSnapshots(),
        listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED', 'SYNCING'] }),
        listPendingMediaUploads().catch(() => []),
      ]);
      if (active) {
        setPendingSnapshotCount(snaps.length);
        setIdbTransactions(txRecords);
        setPendingMediaCount(mediaRecords.length);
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
    const unsubMedia = subscribePendingMediaUploads(() => {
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
      unsubMedia();
      unsubSync();
    };
  }, []);

  const triggerManualSync = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kasirakun-trigger-offline-sync'));
    }
  };

  const pendingTotal = Math.max(
    idbTransactions.length,
    queuedItems.length,
    pendingSnapshotCount
  ) + pendingMediaCount;
  const missedScheduledBackup =
    isDailyScheduled &&
    pendingTotal > 0 &&
    isMissedScheduledBackupPending({ policy: syncPolicy, hasPendingChanges: true });

  const lastBackupText = syncPolicy.lastAutoBackupAt
    ? new Date(syncPolicy.lastAutoBackupAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Belum pernah dibackup ke server';

  const renderQueueDrawer = () => {
    if (!drawerOpen) return null;
    return (
      <div
        data-testid="offline-idb-queue-drawer"
        className="mb-2 ml-auto w-80 sm:w-96 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1C1917] shadow-lg overflow-hidden text-xs"
      >
        <div className="px-3.5 py-2.5 bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              Detail Antrean Lokal ({pendingTotal})
            </span>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
              Backup terakhir: {lastBackupText}
            </p>
          </div>
          {isOnline && (
            <button
              type="button"
              data-testid="offline-drawer-sync-btn"
              onClick={triggerManualSync}
              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors shrink-0"
            >
              Backup Sekarang
            </button>
          )}
        </div>
        <div className="px-3.5 py-2 border-b border-stone-100 dark:border-stone-800 grid grid-cols-3 gap-2 text-[11px] bg-white dark:bg-[#1C1917]">
          <div>
            <span className="text-stone-500 block">Transaksi</span>
            <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {idbTransactions.length}
            </span>
          </div>
          <div>
            <span className="text-stone-500 block">Perubahan Data</span>
            <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {pendingSnapshotCount}
            </span>
          </div>
          <div>
            <span className="text-stone-500 block">Foto / PDF</span>
            <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {pendingMediaCount}
            </span>
          </div>
        </div>
        {idbTransactions.length > 0 ? (
          <div className="max-h-44 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800">
            {idbTransactions.map((tx) => (
              <div key={tx.clientTxId} className="px-3.5 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {tx.orderNumber}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                    {tx.customerName}
                  </p>
                </div>
                <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100 shrink-0">
                  {formatRupiah(tx.grandTotal)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-3.5 py-2.5 text-[11px] text-stone-500 dark:text-stone-400">
            Data tersimpan aman di perangkat dan akan dikirim ke server saat jadwal {backupTimeLabel} atau saat Anda tekan Backup Sekarang.
          </div>
        )}
      </div>
    );
  };

  if (!activeWorkspace || isPublicCustomerOrMarketingPath(pathname)) {
    return null;
  }

  if (!activeWorkspace || isPublicCustomerOrMarketingPath(pathname)) {
    return null;
  }

  if (!isOnline) {
    return (
      <div className={FLOATING_POS_CLASS}>
        {renderQueueDrawer()}
        <div
          role="status"
          data-testid="offline-status-banner"
          className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 shadow-sm"
        >
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
            <span className="truncate">
              Offline · Tersimpan lokal{pendingTotal > 0 ? ` (${pendingTotal})` : ''}
            </span>
          </span>
          {idbTransactions.length > 0 && (
            <button
              type="button"
              data-testid="offline-toggle-queue-btn"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label="Lihat antrean lokal"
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
        className={`${FLOATING_POS_CLASS} flex items-center gap-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1C1917] px-3 py-2 text-xs font-semibold text-stone-800 dark:text-stone-100 shadow-sm`}
      >
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600 shrink-0" strokeWidth={1.75} />
        <span>Membackup {syncStatus.pendingCount || pendingTotal} data...</span>
      </div>
    );
  }

  if (syncStatus.state === 'ERROR') {
    return (
      <div className={FLOATING_POS_CLASS}>
        {renderQueueDrawer()}
        <div
          role="alert"
          data-testid="offline-sync-error-banner"
          className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900 shadow-sm"
        >
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
            <span className="truncate">{syncStatus.lastError || 'Gagal backup data.'}</span>
          </span>
          <button
            type="button"
            onClick={triggerManualSync}
            className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold transition-colors shrink-0"
          >
            Ulangi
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
        className={`${FLOATING_POS_CLASS} flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 shadow-sm`}
      >
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
        <span>Backup selesai ({syncStatus.syncedCount} data).</span>
      </div>
    );
  }

  // Quiet during normal online daytime DAILY_SCHEDULED operation!
  // Only show pending banner if REALTIME mode has queued items OR scheduled midnight backup was missed.
  if (pendingTotal > 0 && (!isDailyScheduled || missedScheduledBackup)) {
    return (
      <div className={FLOATING_POS_CLASS}>
        {renderQueueDrawer()}
        <div
          role="status"
          data-testid="offline-pending-banner"
          className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 shadow-sm"
        >
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <Database className="h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={1.75} />
            <span className="truncate">
              {missedScheduledBackup
                ? `Backup ${backupTimeLabel} tertunda (${pendingTotal})`
                : `${pendingTotal} antrean menunggu sinkron`}
            </span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="offline-pending-toggle-btn"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label="Lihat detail antrean backup"
              className="p-1 rounded-md text-amber-900 hover:bg-amber-200/70"
            >
              {drawerOpen ? (
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
            </button>
            <button
              type="button"
              data-testid="offline-manual-sync-btn"
              onClick={triggerManualSync}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Backup
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
