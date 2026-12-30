import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  History,
  Loader2,
  Radio,
  RefreshCw,
  SlidersHorizontal,
  UploadCloud,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import {
  formatBackupScheduleWithZone,
  formatBackupTimeHHMM,
  isMissedScheduledBackupPending,
  normalizeWorkspaceSyncPolicy,
  parseBackupTimeInput,
} from '../lib/offline/daily-backup-scheduler';
import {
  listOfflineTransactionRecords,
  listPendingMediaUploads,
  listPendingWorkspaceSnapshots,
  subscribeOfflineSnapshots,
  subscribeOfflineTransactions,
  subscribePendingMediaUploads,
} from '../lib/offline/offline-store';
import {
  getOfflineSyncStatus,
  subscribeOfflineSyncStatus,
  type OfflineSyncStatusSnapshot,
} from '../lib/offline/offline-queue';
import {
  formatBackupTriggerLabel,
  readBackupHistoryLog,
  subscribeBackupHistoryLog,
  summarizeBackupStatus,
  type BackupLogEntry,
} from '../lib/offline/backup-history-log';
import type { BackupTimezoneId } from '../types/domain';

const SCHEDULE_PRESETS = ['21:00', '22:00', '23:00', '00:00'];

/**
 * Unified Top-Bar Sync (Ably/SSE) + Database Backup + History Log + Custom Backup Hour Popover.
 * Replaces the old bottom floating backup bar so owners & admin can inspect concise Ably status,
 * auto next-day catch-up backup progress, previous-day backup logs, custom backup schedule time,
 * and trigger manual Backup DB from one calm place.
 */
export const ConnectionSyncBadge: React.FC = () => {
  const {
    activeWorkspace,
    session,
    sseStatus,
    sseAblyEnabled,
    ablySleepingSolo,
    activeDeviceCount,
    lastLiveEventAt,
    pendingRealtimeOutboxCount,
    refreshLiveCatchupNow,
    updateWorkspaceSyncPolicy,
  } = useApp();

  const isMasterAdmin = session.role === 'MASTER_ADMIN';
  const canEditSchedule =
    session.role === 'MASTER_ADMIN' || session.role === 'CUSTOMER';
  const isOnline = useOnlineStatus();
  const [open, setOpen] = useState(false);
  const [scheduleEditorOpen, setScheduleEditorOpen] = useState(false);
  const [pendingTxCount, setPendingTxCount] = useState(0);
  const [pendingSnapCount, setPendingSnapCount] = useState(0);
  const [pendingMediaCount, setPendingMediaCount] = useState(0);
  const [syncStatus, setSyncStatus] = useState<OfflineSyncStatusSnapshot>(() =>
    getOfflineSyncStatus()
  );
  const [backupLogs, setBackupLogs] = useState<BackupLogEntry[]>([]);
  const [catchingUp, setCatchingUp] = useState(false);
  const [catchupNotice, setCatchupNotice] = useState<string | null>(null);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const tenantId = activeWorkspace?.tenant?.id ?? '';
  const syncPolicy = normalizeWorkspaceSyncPolicy(activeWorkspace?.tenant?.settings?.syncPolicy);
  const backupTimeHHMM = formatBackupTimeHHMM(syncPolicy);
  const backupTimeLabel = formatBackupScheduleWithZone(syncPolicy);

  const [draftTime, setDraftTime] = useState<string>(backupTimeHHMM);
  const [draftTimezone, setDraftTimezone] = useState<BackupTimezoneId>(
    syncPolicy.timezone ?? 'Asia/Makassar'
  );

  useEffect(() => {
    setDraftTime(backupTimeHHMM);
    setDraftTimezone(syncPolicy.timezone ?? 'Asia/Makassar');
  }, [backupTimeHHMM, syncPolicy.timezone]);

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
    const refreshLogs = () => {
      if (!active || !tenantId) return;
      setBackupLogs(readBackupHistoryLog(tenantId));
    };
    void refreshCounts();
    refreshLogs();
    const u1 = subscribeOfflineTransactions(() => void refreshCounts());
    const u2 = subscribeOfflineSnapshots(() => void refreshCounts());
    const u3 = subscribePendingMediaUploads(() => void refreshCounts());
    const u4 = subscribeOfflineSyncStatus((next) => {
      setSyncStatus(next);
      void refreshCounts();
      refreshLogs();
    });
    const u5 = subscribeBackupHistoryLog(refreshLogs);
    return () => {
      active = false;
      u1();
      u2();
      u3();
      u4();
      u5();
    };
  }, [tenantId]);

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
  const isSyncingNow = syncStatus.state === 'SYNCING';
  const missedScheduled =
    syncPolicy.mode === 'DAILY_SCHEDULED' &&
    pendingTotal > 0 &&
    isMissedScheduledBackupPending({ policy: syncPolicy, hasPendingChanges: true });

  const backupSummary = summarizeBackupStatus({
    entries: backupLogs,
    lastAutoBackupAt: syncPolicy.lastAutoBackupAt,
    pendingCount: pendingTotal,
    isSyncing: isSyncingNow,
    isMissed: missedScheduled,
    scheduleLabel: backupTimeLabel,
  });

  // Concise Ably / Live Sync status
  const ablyShortStatus = !isOnline
    ? 'Offline'
    : ablySleepingSolo
      ? `Ably Tidur (${activeDeviceCount} prg)`
      : sseStatus === 'CONNECTED'
        ? sseAblyEnabled
          ? `Ably Aktif (${activeDeviceCount} prg)`
          : `Live Aktif (${activeDeviceCount} prg)`
        : 'Menyambung...';

  const handlePullLiveCatchup = async () => {
    if (!isOnline || catchingUp) return;
    setCatchingUp(true);
    setCatchupNotice(null);
    try {
      const res = await refreshLiveCatchupNow();
      const flushed = res.flushedCount ?? 0;
      if (!res.ok) {
        setCatchupNotice('Belum bisa menyegarkan data saat ini.');
      } else if (flushed > 0 && res.appliedCount > 0) {
        setCatchupNotice(`${flushed} terkirim & ${res.appliedCount} pembaruan diterima.`);
      } else if (flushed > 0) {
        setCatchupNotice(`${flushed} data tertunda berhasil dikirim.`);
      } else if (res.appliedCount > 0) {
        setCatchupNotice(`${res.appliedCount} pembaruan terbaru diterapkan.`);
      } else {
        setCatchupNotice('Data di perangkat sudah paling baru.');
      }
    } finally {
      setCatchingUp(false);
    }
  };

  // Keep popover open on manual Backup DB so user sees live progress & updated log row
  const handleTriggerBackup = () => {
    if (!isOnline || isSyncingNow) return;
    setCatchupNotice(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kasirakun-trigger-offline-sync'));
    }
  };

  const handleSaveSchedule = (nextTimeStr: string, nextTz: BackupTimezoneId) => {
    const parsed = parseBackupTimeInput(nextTimeStr);
    updateWorkspaceSyncPolicy({
      mode: 'DAILY_SCHEDULED',
      dailyBackupHour: parsed.hour,
      dailyBackupMinute: parsed.minute,
      timezone: nextTz,
    });
    const hh = String(parsed.hour).padStart(2, '0');
    const mm = String(parsed.minute).padStart(2, '0');
    const tzShort = nextTz === 'Asia/Jakarta' ? 'WIB' : nextTz === 'Asia/Jayapura' ? 'WIT' : 'WITA';
    setScheduleNotice(`Jadwal backup otomatis diubah ke ${hh}:${mm} ${tzShort}.`);
    setScheduleEditorOpen(false);
    window.setTimeout(() => setScheduleNotice(null), 4000);
  };

  const effectiveTone: 'emerald' | 'blue' | 'amber' | 'rose' | 'stone' = !isOnline
    ? 'amber'
    : isSyncingNow
      ? 'blue'
      : backupSummary.tone === 'rose'
        ? 'rose'
        : pendingRealtimeOutboxCount > 0 || missedScheduled
          ? 'amber'
          : sseStatus === 'CONNECTED' && activeDeviceCount >= 2
            ? 'emerald'
            : 'stone';

  const badgeToneClass =
    effectiveTone === 'blue'
      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-950'
      : effectiveTone === 'emerald'
        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950'
        : effectiveTone === 'rose'
          ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-950'
          : effectiveTone === 'amber'
            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950'
            : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700';

  const dotClass =
    effectiveTone === 'blue'
      ? 'bg-blue-600'
      : effectiveTone === 'rose'
        ? 'bg-rose-500'
        : effectiveTone === 'amber'
          ? 'bg-amber-500'
          : 'bg-emerald-500';

  const desktopLabel = !isOnline
    ? 'Offline · Lokal'
    : isSyncingNow
      ? 'Membackup DB...'
      : backupSummary.tone === 'rose'
        ? 'Backup Gagal'
        : isMasterAdmin
          ? `${ablyShortStatus}`
          : activeDeviceCount >= 2
            ? `Online · ${activeDeviceCount} Prg`
            : pendingTotal > 0
              ? `Online · ${pendingTotal} antrean`
              : 'Online · Aman';

  const mobileLabel = !isOnline
    ? 'Offline'
    : isSyncingNow
      ? 'Backup...'
      : backupSummary.tone === 'rose'
        ? 'Gagal'
        : activeDeviceCount >= 2
          ? `${activeDeviceCount} Prg`
          : 'Sync';

  const lastLiveText = lastLiveEventAt
    ? new Date(lastLiveEventAt).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Belum ada';

  const badgeTitle = `Live Sync (${ablyShortStatus}) · Backup DB ${backupTimeLabel} (${backupSummary.badgeText})`;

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
        ) : isSyncingNow ? (
          <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
        ) : (
          <span className="relative flex h-2 w-2 shrink-0">
            <span className={`relative inline-flex rounded-full h-2 w-2 ${dotClass}`} />
          </span>
        )}
        <span className="hidden md:inline">{desktopLabel}</span>
        <span className="md:hidden text-[11px]">{mobileLabel}</span>
        {(pendingRealtimeOutboxCount > 0 || (missedScheduled && pendingTotal > 0)) && !isSyncingNow && (
          <span
            data-testid="navbar-outbox-pending-count"
            className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-md bg-amber-600 text-white font-mono text-[10px] font-bold tabular-nums"
          >
            {pendingRealtimeOutboxCount + pendingTotal}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Status Live Sync dan Backup Database"
          data-testid="navbar-sync-status-popover"
          className="ka-menu-origin-tr fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-[22rem] max-h-[calc(100vh-5rem)] overflow-y-auto rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1C1917] shadow-lg z-50 text-xs"
        >
          {/* Compact Header */}
          <div className="px-4 py-3 bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-stone-900 dark:text-stone-100 truncate">
                Live Sync &amp; Backup Database
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                {ablyShortStatus} · Jadwal {backupTimeLabel}
              </p>
            </div>
            <span
              data-testid="popover-backup-status-badge"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${
                backupSummary.tone === 'emerald'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : backupSummary.tone === 'blue'
                    ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                    : backupSummary.tone === 'rose'
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                      : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
              }`}
            >
              {isSyncingNow ? (
                <Loader2 className="w-3 h-3 animate-spin" strokeWidth={1.75} />
              ) : backupSummary.tone === 'rose' ? (
                <AlertCircle className="w-3 h-3" strokeWidth={1.75} />
              ) : (
                <Database className="w-3 h-3" strokeWidth={1.75} />
              )}
              <span>{backupSummary.badgeText}</span>
            </span>
          </div>

          <div className="p-3.5 space-y-3">
            {/* Concise 4-Row Unified Ably + DB Backup Summary */}
            <div className="rounded-lg border border-stone-200 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 bg-stone-50/50 dark:bg-stone-900/50">
              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                  Live Sync (Ably)
                </span>
                <span className="font-semibold text-stone-900 dark:text-stone-100 text-right">
                  {ablyShortStatus}
                  {lastLiveEventAt ? ` · ${lastLiveText}` : ''}
                </span>
              </div>

              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-stone-400">
                  Nota WA &amp; Booking
                </span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 text-right">
                  Upstash · 0 Wakeup DB
                </span>
              </div>

              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-stone-400 inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                  Jadwal Backup DB
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    data-testid="popover-backup-schedule-label"
                    className="font-mono font-semibold text-stone-900 dark:text-stone-100"
                  >
                    {syncPolicy.mode === 'REALTIME' ? 'Langsung' : backupTimeLabel}
                  </span>
                  {canEditSchedule && (
                    <button
                      type="button"
                      data-testid="popover-edit-schedule-btn"
                      onClick={() => setScheduleEditorOpen((v) => !v)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-[10px] font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700"
                    >
                      <SlidersHorizontal className="w-2.5 h-2.5" strokeWidth={1.75} />
                      <span>Atur</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-stone-500 dark:text-stone-400">Antrean Lokal → DB</span>
                <span
                  data-testid="navbar-popover-outbox-count"
                  className={`font-mono font-semibold tabular-nums ${
                    pendingTotal + pendingRealtimeOutboxCount > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {pendingTotal > 0 ? `${pendingTotal} data belum dibackup` : '0 (Semua aman)'}
                </span>
              </div>

              <div className="px-3 py-2 text-[11px] leading-relaxed text-stone-600 dark:text-stone-300">
                {backupSummary.detailText}
              </div>
            </div>

            {/* Inline Custom Backup Hour Picker */}
            {scheduleEditorOpen && canEditSchedule && (
              <div
                data-testid="popover-schedule-editor"
                className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-stone-900 dark:text-stone-100">
                    Atur Jam Backup Otomatis
                  </span>
                  <span className="text-[10px] text-stone-500 dark:text-stone-400">
                    Susulan jalan saat login besok jika offline
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SCHEDULE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDraftTime(preset)}
                      className={`px-2 py-1 rounded-md font-mono text-[11px] font-semibold border transition-colors ${
                        draftTime === preset
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="time"
                    data-testid="popover-schedule-time-input"
                    value={draftTime}
                    onChange={(e) => setDraftTime(e.target.value)}
                    aria-label="Jam backup otomatis"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 font-mono text-xs"
                  />
                  <select
                    data-testid="popover-schedule-tz-select"
                    value={draftTimezone}
                    onChange={(e) => setDraftTimezone(e.target.value as BackupTimezoneId)}
                    aria-label="Zona waktu backup"
                    className="w-full px-2 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-xs font-semibold"
                  >
                    <option value="Asia/Jakarta">WIB</option>
                    <option value="Asia/Makassar">WITA</option>
                    <option value="Asia/Jayapura">WIT</option>
                  </select>
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setScheduleEditorOpen(false)}
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    data-testid="popover-save-schedule-btn"
                    onClick={() => handleSaveSchedule(draftTime, draftTimezone)}
                    className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                  >
                    Simpan Jam
                  </button>
                </div>
              </div>
            )}

            {scheduleNotice && (
              <div
                data-testid="popover-schedule-saved-notice"
                className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" strokeWidth={1.75} />
                <span>{scheduleNotice}</span>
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

            {/* Action Buttons: Pull Live & Manual Backup DB */}
            <div className="grid grid-cols-2 gap-2">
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
                <span>{catchingUp ? 'Menyegarkan...' : 'Tarik Live'}</span>
              </button>
              <button
                type="button"
                disabled={!isOnline || isSyncingNow}
                onClick={handleTriggerBackup}
                data-testid="navbar-backup-now-btn"
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] disabled:opacity-50 transition-colors"
              >
                {isSyncingNow ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" strokeWidth={1.75} />
                ) : (
                  <UploadCloud className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                )}
                <span>{isSyncingNow ? 'Membackup...' : 'Backup DB'}</span>
              </button>
            </div>

            {/* Backup History Log */}
            <div
              data-testid="popover-backup-history-log"
              className="rounded-lg border border-stone-200 dark:border-stone-800 overflow-hidden"
            >
              <div className="px-3 py-2 bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[11px] text-stone-700 dark:text-stone-200">
                  <History className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                  Log Backup Database
                </span>
                <span className="text-[10px] text-stone-500 dark:text-stone-400">
                  {backupLogs.length > 0 ? `${backupLogs.length} riwayat` : 'Otomatis tercatat'}
                </span>
              </div>
              {backupLogs.length === 0 ? (
                <div className="px-3 py-2.5 text-[11px] text-stone-500 dark:text-stone-400">
                  Belum ada catatan backup di perangkat ini. Saat backup jadwal ({backupTimeLabel}),
                  susulan login, atau manual berjalan, statusnya muncul di sini.
                </div>
              ) : (
                <div className="divide-y divide-stone-100 dark:divide-stone-800 max-h-40 overflow-y-auto">
                  {backupLogs.slice(0, 5).map((entry) => {
                    const ts = new Date(entry.finishedAt || entry.startedAt).toLocaleString(
                      'id-ID',
                      {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      }
                    );
                    return (
                      <div key={entry.id} className="px-3 py-2 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[11px] text-stone-900 dark:text-stone-100">
                              {formatBackupTriggerLabel(entry.trigger)}
                            </span>
                            <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
                              {ts}
                            </span>
                          </div>
                          <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                            {entry.status === 'FAILED'
                              ? entry.errorMessage || 'Gagal mengirim data'
                              : entry.note || `${entry.itemCount} data diproses`}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            entry.status === 'SUCCESS'
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : entry.status === 'IN_PROGRESS'
                                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {entry.status === 'SUCCESS'
                            ? 'Berhasil'
                            : entry.status === 'IN_PROGRESS'
                              ? 'Proses'
                              : 'Gagal'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
