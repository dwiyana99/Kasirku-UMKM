import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Database,
  Radio,
  RefreshCw,
  UploadCloud,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import {
  formatBackupScheduleWithZone,
  normalizeWorkspaceSyncPolicy,
} from '../lib/offline/daily-backup-scheduler';
import {
  listOfflineTransactionRecords,
  listPendingMediaUploads,
  listPendingWorkspaceSnapshots,
  subscribeOfflineSnapshots,
  subscribeOfflineTransactions,
  subscribePendingMediaUploads,
} from '../lib/offline/offline-store';
import { resolveConnectionStatusPresentation } from '../lib/realtime/live-delta-engine';

/**
 * Calm, Plain-Indonesian Navbar Connection & Cloud Backup Indicator.
 * - For everyday UMKM Owners & Cashiers: calm neutral/emerald "Online · Aman" (only amber when truly offline
 *   or pending outbox), with a 3-row human popover (Status Internet, Backup Otomatis, Simpan ke Cloud).
 * - For Master Admin: preserves full technical diagnostics (Ably/SSE/Upstash, Device ID, DB mode).
 */
export const ConnectionSyncBadge: React.FC = () => {
  const {
    activeWorkspace,
    session,
    sseStatus,
    sseAblyEnabled,
    sseUpstashEnabled,
    ablySleepingSolo,
    activeDeviceCount,
    minDevicesToActivateAbly,
    lastLiveEventAt,
    localDeviceId,
    pendingRealtimeOutboxCount,
    refreshLiveCatchupNow,
  } = useApp();

  const isMasterAdmin = session.role === 'MASTER_ADMIN';
  const isOnline = useOnlineStatus();
  const [open, setOpen] = useState(false);
  const [pendingTxCount, setPendingTxCount] = useState(0);
  const [pendingSnapCount, setPendingSnapCount] = useState(0);
  const [pendingMediaCount, setPendingMediaCount] = useState(0);
  const [catchingUp, setCatchingUp] = useState(false);
  const [catchupNotice, setCatchupNotice] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const syncPolicy = normalizeWorkspaceSyncPolicy(activeWorkspace?.tenant?.settings?.syncPolicy);
  const backupTimeLabel = formatBackupScheduleWithZone(syncPolicy);

  const techStatusInfo = resolveConnectionStatusPresentation({
    isOnline,
    syncMode: syncPolicy.mode,
    sseStatus,
    ablyEnabled: sseAblyEnabled,
    ablySleepingSolo,
    activeDeviceCount,
    minDevicesToActivate: minDevicesToActivateAbly,
    upstashEnabled: sseUpstashEnabled,
    backupTimeLabel,
  });

  useEffect(() => {
    let active = true;
    const refreshCounts = async () => {
      try {
        const [txs, snaps, media] = await Promise.all([
          listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED', 'SYNCING'] }),
          listPendingWorkspaceSnapshots(),
          listPendingMediaUploads().catch(() => []),
        ]);
        if (!active) return;
        setPendingTxCount(txs.length);
        setPendingSnapCount(snaps.length);
        setPendingMediaCount(media.length);
      } catch {
        // ignore IndexedDB errors in private browsing
      }
    };
    void refreshCounts();
    const u1 = subscribeOfflineTransactions(() => void refreshCounts());
    const u2 = subscribeOfflineSnapshots(() => void refreshCounts());
    const u3 = subscribePendingMediaUploads(() => void refreshCounts());
    return () => {
      active = false;
      u1();
      u2();
      u3();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const pendingTotal = Math.max(pendingTxCount, pendingSnapCount) + pendingMediaCount;

  const handlePullLiveCatchup = async () => {
    if (!isOnline || catchingUp) return;
    setCatchingUp(true);
    setCatchupNotice(null);
    try {
      const res = await refreshLiveCatchupNow();
      const flushed = res.flushedCount ?? 0;
      if (!res.ok) {
        setCatchupNotice('Belum bisa menyegarkan data saat ini. Coba sebentar lagi.');
      } else if (flushed > 0 && res.appliedCount > 0) {
        setCatchupNotice(`${flushed} data terkirim & ${res.appliedCount} pembaruan diterima.`);
      } else if (flushed > 0) {
        setCatchupNotice(`${flushed} data tertunda berhasil dikirim.`);
      } else if (res.appliedCount > 0) {
        setCatchupNotice(`${res.appliedCount} pembaruan terbaru berhasil diterapkan.`);
      } else {
        setCatchupNotice('Data di perangkat ini sudah paling baru.');
      }
    } finally {
      setCatchingUp(false);
    }
  };

  const handleTriggerBackup = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kasirakun-trigger-offline-sync'));
    }
    setOpen(false);
  };

  // Calm visual tone for everyday UMKM users: amber ONLY when truly offline or outbox pending
  const effectiveTone: 'emerald' | 'blue' | 'amber' | 'stone' = isMasterAdmin
    ? techStatusInfo.tone
    : !isOnline || pendingRealtimeOutboxCount > 0
      ? 'amber'
      : sseStatus === 'CONNECTED' && activeDeviceCount >= 2
        ? 'emerald'
        : 'stone';

  const badgeToneClass =
    effectiveTone === 'blue'
      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-950'
      : effectiveTone === 'emerald'
        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950'
        : effectiveTone === 'amber'
          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950'
          : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700';

  const dotClass =
    effectiveTone === 'blue'
      ? 'bg-blue-600'
      : effectiveTone === 'emerald'
        ? 'bg-emerald-500'
        : effectiveTone === 'amber'
          ? 'bg-amber-500'
          : 'bg-emerald-500';

  const desktopLabel = isMasterAdmin
    ? techStatusInfo.shortLabel
    : !isOnline
      ? 'Offline · Aman di HP'
      : pendingRealtimeOutboxCount > 0
        ? 'Menyinkronkan...'
        : sseStatus === 'CONNECTED' && activeDeviceCount >= 2
          ? `Online · ${activeDeviceCount} Perangkat`
          : 'Online · Aman';

  const mobileLabel = !isOnline
    ? 'Offline'
    : isMasterAdmin
      ? ablySleepingSolo
        ? '1 Prg'
        : sseStatus === 'CONNECTED'
          ? activeDeviceCount >= 2
            ? `Live · ${activeDeviceCount}`
            : 'Live'
          : 'Sync'
      : sseStatus === 'CONNECTED' && activeDeviceCount >= 2
        ? `${activeDeviceCount} Prg`
        : 'Online';

  const badgeTitle = isMasterAdmin
    ? techStatusInfo.badgeTitle
    : !isOnline
      ? 'Offline: transaksi tetap berjalan dan tersimpan aman di perangkat'
      : 'Terhubung internet: data transaksi tersimpan aman dan siap disinkronkan';

  const lastLiveText = lastLiveEventAt
    ? new Date(lastLiveEventAt).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Belum ada aktivitas baru';

  return (
    <div className="relative shrink-0" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={badgeTitle}
        title={badgeTitle}
        data-testid="navbar-sync-status-btn"
        className={`ka-press inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap ${badgeToneClass}`}
      >
        {!isOnline ? (
          <WifiOff className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
        ) : (
          <span className="relative flex h-2 w-2 shrink-0">
            <span className={`relative inline-flex rounded-full h-2 w-2 ${dotClass}`} />
          </span>
        )}
        <span className="hidden md:inline">{desktopLabel}</span>
        <span className="md:hidden text-[11px]">{mobileLabel}</span>
        {pendingRealtimeOutboxCount > 0 && (
          <span
            data-testid="navbar-outbox-pending-count"
            title={`${pendingRealtimeOutboxCount} pembaruan tersimpan di perangkat & otomatis terkirim saat online`}
            className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-md bg-amber-600 text-white font-mono text-[10px] font-bold tabular-nums"
          >
            {pendingRealtimeOutboxCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Status Koneksi dan Penyimpanan Cloud"
          data-testid="navbar-sync-status-popover"
          className="ka-menu-origin-tr fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-80 max-h-[calc(100vh-5rem)] overflow-y-auto rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1C1917] shadow-lg z-50 text-xs"
        >
          <div className="px-4 py-3 bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-stone-900 dark:text-stone-100 truncate">
                {isMasterAdmin ? 'Status Koneksi & Live Sync' : 'Status Koneksi & Cloud'}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                {desktopLabel}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${badgeToneClass}`}
            >
              {!isOnline ? (
                <WifiOff className="w-3 h-3" strokeWidth={1.75} />
              ) : isMasterAdmin ? (
                <Radio className="w-3 h-3" strokeWidth={1.75} />
              ) : (
                <Wifi className="w-3 h-3" strokeWidth={1.75} />
              )}
              <span>
                {!isOnline
                  ? 'Offline'
                  : isMasterAdmin
                    ? ablySleepingSolo
                      ? 'Ably Tidur'
                      : sseStatus === 'CONNECTED'
                        ? sseAblyEnabled
                          ? 'Ably Aktif'
                          : 'SSE Aktif'
                        : 'Menyambung'
                    : 'Terhubung'}
              </span>
            </span>
          </div>

          <div className="p-4 space-y-3">
            <p className="text-[11px] leading-relaxed text-stone-600 dark:text-stone-300">
              {isMasterAdmin
                ? techStatusInfo.detailText
                : !isOnline
                  ? 'Tidak ada internet. Transaksi tetap lancar tersimpan di perangkat ini dan akan terkirim otomatis saat sinyal kembali.'
                  : 'Semua transaksi tersimpan aman di perangkat ini dan dicadangkan otomatis ke cloud sesuai jadwal harian.'}
            </p>

            {isMasterAdmin ? (
              <div className="rounded-lg border border-stone-200 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 bg-stone-50/50 dark:bg-stone-900/50">
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                    Mode Database
                  </span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100 text-right">
                    {techStatusInfo.dbModeLabel}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                    Jalur Live Internet
                  </span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100 text-right">
                    {techStatusInfo.liveChannelLabel}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400">Perangkat Online</span>
                  <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {activeDeviceCount} perangkat
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400">Update Live Terakhir</span>
                  <span className="font-mono tabular-nums text-stone-800 dark:text-stone-200">
                    {lastLiveText}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400">Antrean Kirim Live</span>
                  <span
                    data-testid="navbar-popover-outbox-count"
                    className={`font-mono font-semibold tabular-nums ${
                      pendingRealtimeOutboxCount > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {pendingRealtimeOutboxCount > 0
                      ? `${pendingRealtimeOutboxCount} pesan tertunda`
                      : '0 (Terkirim)'}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400">Antrean Backup Lokal</span>
                  <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {pendingTotal} data
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400">ID Perangkat</span>
                  <span className="font-mono text-[11px] text-stone-600 dark:text-stone-300">
                    {localDeviceId.slice(-8)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-stone-200 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 bg-stone-50/50 dark:bg-stone-900/50">
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                    Internet
                  </span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {isOnline
                      ? activeDeviceCount >= 2
                        ? `Aktif (${activeDeviceCount} perangkat)`
                        : 'Aktif'
                      : 'Tidak ada sinyal'}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5">
                    <Cloud className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                    Backup Cloud
                  </span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {syncPolicy.mode === 'REALTIME' ? 'Langsung' : `Otomatis ${backupTimeLabel}`}
                  </span>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400">Data Menunggu Cloud</span>
                  <span
                    data-testid="navbar-popover-outbox-count"
                    className={`font-mono font-semibold tabular-nums ${
                      pendingTotal + pendingRealtimeOutboxCount > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {pendingTotal + pendingRealtimeOutboxCount > 0
                      ? `${pendingTotal + pendingRealtimeOutboxCount} data`
                      : 'Semua tersimpan'}
                  </span>
                </div>
              </div>
            )}

            {pendingRealtimeOutboxCount > 0 && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                <strong>{pendingRealtimeOutboxCount} pembaruan tersimpan aman di perangkat.</strong>{' '}
                Otomatis terkirim ke perangkat lain begitu koneksi stabil.
              </div>
            )}

            {catchupNotice && (
              <div
                data-testid="navbar-sync-catchup-notice"
                className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                <span>{catchupNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                disabled={!isOnline || catchingUp}
                onClick={handlePullLiveCatchup}
                data-testid="navbar-pull-live-catchup-btn"
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-100 font-semibold text-[11px] disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${catchingUp ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                />
                <span>
                  {catchingUp ? 'Menyegarkan...' : isMasterAdmin ? 'Tarik Live' : 'Segarkan Data'}
                </span>
              </button>
              <button
                type="button"
                disabled={!isOnline}
                onClick={handleTriggerBackup}
                data-testid="navbar-backup-now-btn"
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] disabled:opacity-50 transition-colors"
              >
                <UploadCloud className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{isMasterAdmin ? 'Backup DB' : 'Simpan Cloud'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
