import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  Smartphone,
  Clock,
  ChevronDown,
  Upload,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  detectNativeOrStandaloneRuntime,
  estimateNeonCuSavings,
  formatBackupScheduleWithZone,
  formatBackupTimeHHMM,
  getBackupTimezoneShortLabel,
  getNextScheduledBackupLabel,
  getVerticalOfflineClassification,
  normalizeWorkspaceSyncPolicy,
  parseBackupTimeInput,
} from '../../lib/offline/daily-backup-scheduler';
import type { BackupTimezoneId } from '../../types/domain';
import {
  parseAndValidateBackupJson,
  type ParsedBackupFileSummary,
} from '../../lib/offline/workspace-delta-sync';
import { exportLocalBackupJsonFile } from '../../lib/platform/local-backup-io';
import { ACTIVE_VERTICAL_DEFINITIONS, VERTICAL_LABELS_MAP } from '../../lib/verticals/vertical-registry';
import {
  getLocalMasterCatalogMetaFast,
  listPendingMasterContributions,
  loadLocalMasterCatalogBundle,
  subscribeLocalMasterCatalogUpdates,
} from '../../lib/offline/local-master-catalog';
import {
  listOfflineTransactionRecords,
  listPendingWorkspaceSnapshots,
  subscribeOfflineSnapshots,
  subscribeOfflineTransactions,
} from '../../lib/offline/offline-store';

interface SyncAndAndroidSettingsCardProps {
  onNotice: (message: string) => void;
}

export const SyncAndAndroidSettingsCard: React.FC<SyncAndAndroidSettingsCardProps> = ({
  onNotice,
}) => {
  const {
    session,
    activeWorkspace,
    hasAddOn,
    updateWorkspaceSyncPolicy,
    triggerManualBackupNow,
    syncMasterCatalogLocalNow,
    restoreWorkspaceFromBackup,
  } = useApp();
  const isMasterAdmin = session.role === 'MASTER_ADMIN';

  const policy = useMemo(
    () => normalizeWorkspaceSyncPolicy(activeWorkspace.tenant.settings?.syncPolicy),
    [activeWorkspace.tenant.settings?.syncPolicy]
  );

  const detectedRuntime = useMemo(() => detectNativeOrStandaloneRuntime(), []);
  const verticalOfflineMeta = useMemo(() => {
    const base = getVerticalOfflineClassification(activeWorkspace.tenant.vertical);
    if (hasAddOn('ADDON_EXTRA_BRANCH')) {
      return {
        ...base,
        offlineClass: 'REALTIME_RECOMMENDED' as const,
        label: 'Sinkron Langsung (Multi-Cabang Aktif)',
        reason:
          'Karena fitur Multi-Cabang aktif, Anda bisa memilih mode Kirim Langsung agar stok semua cabang langsung cocok, atau tetap memakai Backup Harian (00:00 WITA) jika laporan digabung setiap tutup toko.',
      };
    }
    if (hasAddOn('ADDON_RESTO_QR_KDS')) {
      return {
        ...base,
        offlineClass: 'REALTIME_RECOMMENDED' as const,
        label: 'Pesanan Meja & Dapur Langsung + Backup 00:00 WITA',
        reason:
          'Pesanan QR Meja dan Layar Dapur sudah langsung tampil tanpa jeda. Tetap gunakan Backup Harian (00:00 WITA) agar aplikasi ringan dan hemat koneksi internet.',
      };
    }
    return base;
  }, [activeWorkspace.tenant.vertical, hasAddOn]);

  const groupedVerticalOffline = useMemo(() => {
    const groups: Record<'FULL_LOCAL_DAILY' | 'HYBRID_PERIODIC' | 'REALTIME_RECOMMENDED', string[]> = {
      FULL_LOCAL_DAILY: [],
      HYBRID_PERIODIC: [],
      REALTIME_RECOMMENDED: [],
    };
    for (const def of ACTIVE_VERTICAL_DEFINITIONS) {
      const cls = getVerticalOfflineClassification(def.id);
      groups[cls.offlineClass].push(def.shortLabel);
    }
    return groups;
  }, []);

  const [pendingTxCount, setPendingTxCount] = useState(0);
  const [pendingSnapCount, setPendingSnapCount] = useState(0);
  const [pendingContribCount, setPendingContribCount] = useState(0);
  const [localCatalogMeta, setLocalCatalogMeta] = useState(() => getLocalMasterCatalogMetaFast());
  const [backingUp, setBackingUp] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [restorePreview, setRestorePreview] = useState<ParsedBackupFileSummary | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [showPlayStoreSteps, setShowPlayStoreSteps] = useState(false);
  const [showOfflineMatrix, setShowOfflineMatrix] = useState(false);
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshLocalCounts = async () => {
    const [txs, snaps, contribs, bundle] = await Promise.all([
      listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED'] }),
      listPendingWorkspaceSnapshots(),
      listPendingMasterContributions(),
      loadLocalMasterCatalogBundle(),
    ]);
    setPendingTxCount(txs.length);
    setPendingSnapCount(snaps.length);
    setPendingContribCount(contribs.length);
    if (bundle) {
      setLocalCatalogMeta({
        revision: bundle.revision,
        syncedAt: bundle.syncedAt,
        totalItems: bundle.items.length,
      });
    } else {
      setLocalCatalogMeta(getLocalMasterCatalogMetaFast());
    }
  };

  useEffect(() => {
    void refreshLocalCounts();
    const unsub1 = subscribeOfflineTransactions(() => void refreshLocalCounts());
    const unsub2 = subscribeOfflineSnapshots(() => void refreshLocalCounts());
    const unsub3 = subscribeLocalMasterCatalogUpdates(() => void refreshLocalCounts());
    return () => {
      unsub1();
      unsub2();
      unsub3();
    };
  }, [activeWorkspace.tenant.id]);

  const timeValue = formatBackupTimeHHMM(policy);
  const scheduleWithZone = formatBackupScheduleWithZone(policy);
  const zoneShort = getBackupTimezoneShortLabel(policy.timezone);
  const savings = estimateNeonCuSavings(policy.mode);
  const nextSchedule = getNextScheduledBackupLabel(policy);
  const pendingTotal = Math.max(pendingTxCount, pendingSnapCount) + pendingContribCount;

  const handleModeSwitch = (mode: 'REALTIME' | 'DAILY_SCHEDULED') => {
    updateWorkspaceSyncPolicy({ mode });
    onNotice(
      mode === 'DAILY_SCHEDULED'
        ? `Mode Hemat Koneksi aktif. Semua transaksi & barang disimpan di perangkat dan dibackup otomatis pukul ${scheduleWithZone} (atau menyusul otomatis saat online).`
        : 'Mode Sinkronisasi Langsung diaktifkan.'
    );
  };

  const handleTimeChange = (hhmm: string) => {
    const parsed = parseBackupTimeInput(hhmm);
    updateWorkspaceSyncPolicy({
      dailyBackupHour: parsed.hour,
      dailyBackupMinute: parsed.minute,
    });
    onNotice(
      `Jadwal backup harian diubah ke pukul ${formatBackupTimeHHMM({ dailyBackupHour: parsed.hour, dailyBackupMinute: parsed.minute })} ${zoneShort}.`
    );
  };

  const handleTimezoneChange = (tz: BackupTimezoneId) => {
    updateWorkspaceSyncPolicy({ timezone: tz });
    onNotice(`Zona waktu jadwal backup diubah ke ${getBackupTimezoneShortLabel(tz)} (${timeValue}).`);
  };

  const handleBackupNow = async () => {
    setBackingUp(true);
    try {
      const res = await triggerManualBackupNow({ refreshMasterCatalog: true });
      await refreshLocalCounts();
      if (res.ok) {
        onNotice(
          `Backup ke server berhasil (${res.syncedOrders} transaksi, ${res.syncedSnapshots} data usaha, ${res.syncedMasterItems} barcode baru).`
        );
      } else {
        onNotice(res.error || 'Backup selesai sebagian, silakan coba lagi saat koneksi stabil.');
      }
    } finally {
      setBackingUp(false);
    }
  };

  const handleSyncCatalogNow = async () => {
    setSyncingCatalog(true);
    try {
      const res = await syncMasterCatalogLocalNow();
      await refreshLocalCounts();
      if (res.ok) {
        onNotice(
          `Bundel Master Katalog lokal siap (${res.totalItems.toLocaleString('id-ID')} SKU tersimpan di perangkat).`
        );
      } else {
        onNotice('Gagal mengunduh bundel Master Katalog. Pastikan terhubung ke internet.');
      }
    } finally {
      setSyncingCatalog(false);
    }
  };

  const handleDownloadLocalJson = async () => {
    setExportingBackup(true);
    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        tenantId: activeWorkspace.tenant.id,
        tenantName: activeWorkspace.tenant.name,
        workspace: activeWorkspace,
      };
      const fileName = `backup-${activeWorkspace.tenant.slug || activeWorkspace.tenant.id}-${new Date().toISOString().slice(0, 10)}.json`;
      const res = await exportLocalBackupJsonFile({ fileName, payload });
      onNotice(res.message);
    } catch {
      onNotice('Gagal membuat file backup lokal.');
    } finally {
      setExportingBackup(false);
    }
  };

  const handleRestoreFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setRestorePreview(null);
    try {
      const rawText = await file.text();
      const parsed = parseAndValidateBackupJson(rawText, {
        tenantId: activeWorkspace.tenant.id,
        accountScope: activeWorkspace.tenant.accountScope,
        ownerAccountId: activeWorkspace.tenant.ownerAccountId,
        slug: activeWorkspace.tenant.slug,
      });
      if (!parsed.ok) {
        setRestoreError(parsed.error);
        return;
      }
      setRestorePreview(parsed);
    } catch {
      setRestoreError('Gagal membaca file backup dari perangkat.');
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!restorePreview) return;
    setRestoringBackup(true);
    setRestoreError(null);
    try {
      const res = await restoreWorkspaceFromBackup(restorePreview.workspace);
      if (res.ok) {
        setRestorePreview(null);
        await refreshLocalCounts();
        onNotice(
          res.syncedToServer
            ? 'Data usaha berhasil dipulihkan dari file backup dan tersimpan aman di server.'
            : 'Data usaha berhasil dipulihkan ke perangkat. Klik Backup Sekarang saat online untuk menyimpan ke server.'
        );
      } else {
        setRestoreError(res.error || 'Gagal memulihkan data backup.');
      }
    } finally {
      setRestoringBackup(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Local-First & Daily Neon Backup Scheduler */}
      <section
        data-testid="settings-sync-backup-card"
        className="bg-white border border-stone-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 shrink-0">
              <Database className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Cadangan Data (Backup) &amp; Sinkronisasi
              </h2>
              <p className="text-xs text-stone-600 mt-0.5">
                Simpan di perangkat seharian, backup otomatis ke server pukul {scheduleWithZone} atau kapan saja.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              data-testid="detected-runtime-badge"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border border-stone-200 bg-stone-50 text-stone-700 whitespace-nowrap"
            >
              <Smartphone className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              {detectedRuntime === 'CAPACITOR_ANDROID'
                ? 'Aplikasi Android'
                : detectedRuntime === 'PWA_STANDALONE'
                ? 'Aplikasi Terpasang'
                : 'Browser Web'}
            </span>
            <span
              data-testid="sync-savings-badge"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap shrink-0 ${
                policy.mode === 'DAILY_SCHEDULED'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-stone-50 border-stone-200 text-stone-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
              {policy.mode === 'DAILY_SCHEDULED'
                ? 'Mode Hemat Aktif'
                : 'Kirim Langsung Aktif'}
            </span>
          </div>
        </div>

        {/* Active Vertical Offline Policy Classification */}
        <div
          data-testid="vertical-offline-classification-box"
          className="p-4 rounded-xl border border-stone-200 bg-stone-50/70 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-stone-900">
                Rekomendasi Sinkronisasi {VERTICAL_LABELS_MAP[activeWorkspace.tenant.vertical]}:
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  verticalOfflineMeta.offlineClass === 'FULL_LOCAL_DAILY'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : verticalOfflineMeta.offlineClass === 'HYBRID_PERIODIC'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-stone-900 border-stone-900 text-white'
                }`}
              >
                {verticalOfflineMeta.label}
              </span>
            </div>
            <button
              type="button"
              data-testid="toggle-22-offline-matrix-btn"
              onClick={() => setShowOfflineMatrix((prev) => !prev)}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline"
            >
              {showOfflineMatrix ? 'Tutup Peta 22 UMKM' : 'Lihat Peta Offline 22 UMKM'}
            </button>
          </div>
          <p className="text-xs text-stone-600 leading-relaxed">{verticalOfflineMeta.reason}</p>

          {showOfflineMatrix && (
            <div
              data-testid="offline-22-matrix-panel"
              className="pt-2.5 border-t border-stone-200 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs"
            >
              <div className="p-3 rounded-lg bg-white border border-emerald-200 space-y-1">
                <p className="font-bold text-emerald-900">
                  1. Full Lokal + Backup Harian ({groupedVerticalOffline.FULL_LOCAL_DAILY.length} UMKM)
                </p>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  Semua transaksi, stok &amp; struk jalan 100% lokal di perangkat. Database Neon disinkronkan saat login dan jam backup harian.
                </p>
                <p className="text-[11px] font-medium text-stone-800 pt-1">
                  {groupedVerticalOffline.FULL_LOCAL_DAILY.join(' · ')}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white border border-amber-200 space-y-1">
                <p className="font-bold text-amber-900">
                  2. Hybrid SSE + Backup Harian ({groupedVerticalOffline.HYBRID_PERIODIC.length} UMKM)
                </p>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  Kasir &amp; cek stok berjalan lokal cepat; notifikasi QRIS Dinamis &amp; antar-layar dikirim via SSE real-time tanpa membangunkan Neon DB.
                </p>
                <p className="text-[11px] font-medium text-stone-800 pt-1">
                  {groupedVerticalOffline.HYBRID_PERIODIC.join(' · ')}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-white border border-stone-300 space-y-1">
                <p className="font-bold text-stone-900">
                  3. SSE Live + Backup Harian ({groupedVerticalOffline.REALTIME_RECOMMENDED.length} UMKM + QR Meja/KDS)
                </p>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  Default tetap Hemat Database Neon! Tiket QR Meja, Layar Dapur (KDS), dan Layar Pelanggan terkirim detik itu juga via SSE di memori server, sementara pembukuan dibackup terjadwal.
                </p>
                <p className="text-[11px] font-medium text-stone-800 pt-1">
                  {groupedVerticalOffline.REALTIME_RECOMMENDED.join(' · ')}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            data-testid="sync-mode-daily-btn"
            onClick={() => handleModeSwitch('DAILY_SCHEDULED')}
            className={`text-left p-4 rounded-xl border transition-colors ${
              policy.mode === 'DAILY_SCHEDULED'
                ? 'bg-emerald-50/70 border-emerald-500 ring-1 ring-emerald-500'
                : 'bg-white border-stone-200 hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-stone-900">
                Mode Hemat (Backup Harian)
              </p>
              {policy.mode === 'DAILY_SCHEDULED' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={2} />
              )}
            </div>
            <p className="text-xs text-stone-600 mt-1">
              Otomatis pukul {scheduleWithZone}; jika sedang offline akan langsung menyusul saat online.
            </p>
          </button>

          <button
            type="button"
            data-testid="sync-mode-realtime-btn"
            onClick={() => handleModeSwitch('REALTIME')}
            className={`text-left p-4 rounded-xl border transition-colors ${
              policy.mode === 'REALTIME'
                ? 'bg-stone-900 border-stone-900 text-white'
                : 'bg-white border-stone-200 text-stone-900 hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold">Kirim Langsung (Multi-Kasir)</p>
              {policy.mode === 'REALTIME' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={2} />
              )}
            </div>
            <p
              className={`text-xs mt-1 ${
                policy.mode === 'REALTIME' ? 'text-stone-300' : 'text-stone-600'
              }`}
            >
              Langsung simpan ke server setiap kali transaksi selesai.
            </p>
          </button>
        </div>

        {/* Schedule & Master Catalog Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-stone-50 border border-stone-200">
          <div className="space-y-2">
            <label
              htmlFor="daily-backup-time"
              className="block text-xs font-semibold text-stone-700"
            >
              Jam Backup Otomatis Harian (Default 00:00 WITA)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="daily-backup-time"
                data-testid="daily-backup-time-input"
                type="time"
                value={timeValue}
                onChange={(e) => handleTimeChange(e.target.value)}
                className="px-3 py-2 text-sm font-mono tabular-nums text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <select
                aria-label="Zona waktu jadwal backup"
                data-testid="daily-backup-timezone-select"
                value={policy.timezone || 'Asia/Makassar'}
                onChange={(e) => handleTimezoneChange(e.target.value as BackupTimezoneId)}
                className="px-2.5 py-2 text-xs font-semibold text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="Asia/Makassar">WITA (UTC+8)</option>
                <option value="Asia/Jakarta">WIB (UTC+7)</option>
                <option value="Asia/Jayapura">WIT (UTC+9)</option>
              </select>
              <span className="text-xs text-stone-500">
                Jadwal berikutnya:{' '}
                <strong className="text-stone-800">
                  {nextSchedule.isToday ? 'Hari ini' : 'Besok'} {nextSchedule.timeLabel} {nextSchedule.zoneLabel}
                </strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: '00:00 (12 Malam)', val: '00:00' },
                { label: '22:00', val: '22:00' },
                { label: '23:00', val: '23:00' },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() => handleTimeChange(preset.val)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                    timeValue === preset.val
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-2.5 pt-1 md:pt-5">
            <input
              id="sync-master-on-login"
              data-testid="sync-master-on-login-checkbox"
              type="checkbox"
              checked={policy.syncMasterCatalogOnLogin}
              onChange={(e) =>
                updateWorkspaceSyncPolicy({ syncMasterCatalogOnLogin: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
            />
            <label htmlFor="sync-master-on-login" className="text-xs text-stone-700 leading-relaxed">
              <span className="font-semibold text-stone-900 block">
                Simpan Katalog Barcode ke Perangkat Saat Masuk
              </span>
              Scan barcode dan cari barang langsung cepat dari HP/komputer tanpa boros kuota internet.
            </label>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl border border-stone-200 bg-white">
            <p className="text-[11px] font-medium text-stone-500">Katalog Barang di Perangkat</p>
            <p
              data-testid="local-master-count"
              className="text-base font-bold font-mono tabular-nums text-stone-900 mt-0.5"
            >
              {localCatalogMeta.totalItems.toLocaleString('id-ID')} Barang
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5 truncate">
              {localCatalogMeta.syncedAt
                ? `Terakhir diperbarui ${new Date(localCatalogMeta.syncedAt).toLocaleString('id-ID')}`
                : 'Belum diunduh ke perangkat'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-stone-200 bg-white">
            <p className="text-[11px] font-medium text-stone-500">Data Menunggu Backup</p>
            <p
              data-testid="local-pending-backup-count"
              className="text-base font-bold font-mono tabular-nums text-stone-900 mt-0.5"
            >
              {pendingTotal} perubahan
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {pendingTxCount} transaksi · {pendingSnapCount} data toko · {pendingContribCount} barcode baru
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-stone-200 bg-white">
            <p className="text-[11px] font-medium text-stone-500">Status Backup Terakhir</p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
              {policy.mode === 'DAILY_SCHEDULED'
                ? `Hemat ~${savings.estimatedSavingsPct}%`
                : 'Kirim Langsung'}
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {policy.lastAutoBackupAt
                ? `Terakhir ${new Date(policy.lastAutoBackupAt).toLocaleString('id-ID')}`
                : 'Belum pernah backup manual'}
            </p>
          </div>
        </div>

        {/* Compact Sync Info */}
        <div
          data-testid="delta-gzip-optimization-strip"
          className="flex items-center gap-2 px-3 py-2 rounded-lg border border-stone-200 bg-stone-50 text-xs text-stone-600"
        >
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
          <span>
            Pengiriman data ringkas &amp; hemat kuota · Jika sedang offline pukul {scheduleWithZone}, backup otomatis menyusul saat online.
          </span>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            data-testid="manual-backup-now-btn"
            disabled={backingUp}
            onClick={() => void handleBackupNow()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <CloudUpload className="w-4 h-4" strokeWidth={1.75} />
            <span>{backingUp ? 'Membackup ke Server...' : 'Backup Sekarang ke Server'}</span>
          </button>

          <button
            type="button"
            data-testid="sync-local-catalog-btn"
            disabled={syncingCatalog}
            onClick={() => void handleSyncCatalogNow()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-60 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${syncingCatalog ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>{syncingCatalog ? 'Mengunduh Katalog...' : 'Muat Ulang Katalog Lokal'}</span>
          </button>

          <button
            type="button"
            data-testid="download-local-backup-btn"
            disabled={exportingBackup}
            onClick={() => void handleDownloadLocalJson()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{exportingBackup ? 'Menyiapkan File...' : 'Unduh Salinan Lokal (.json)'}</span>
          </button>

          <button
            type="button"
            data-testid="restore-local-backup-btn"
            disabled={restoringBackup}
            onClick={() => restoreFileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-60 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Pulihkan Backup (.json)</span>
          </button>
          <input
            ref={restoreFileInputRef}
            data-testid="restore-local-backup-input"
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleRestoreFileSelected(e)}
            className="hidden"
          />
        </div>

        {/* Restore Error State */}
        {restoreError && (
          <div
            data-testid="restore-backup-error"
            className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{restoreError}</span>
            </div>
            <button
              type="button"
              onClick={() => setRestoreError(null)}
              className="text-red-700 font-semibold hover:underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Restore Confirmation Preview Box */}
        {restorePreview && (
          <div
            data-testid="restore-backup-preview"
            className="p-4 rounded-xl border border-amber-300 bg-amber-50/70 space-y-3 text-xs"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div className="space-y-1">
                <p className="font-bold text-stone-900">
                  Konfirmasi Pemulihan Data Backup (.json)
                </p>
                <p className="text-stone-700 leading-relaxed">
                  Memulihkan file ini akan mengganti data produk, transaksi, dan pembukuan di usaha aktif{' '}
                  <strong className="text-stone-900">{activeWorkspace.tenant.name}</strong> dengan isi file backup berikut.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 rounded-lg bg-white border border-stone-200">
                <p className="text-[11px] text-stone-500">Asal Usaha</p>
                <p className="font-semibold text-stone-900 truncate">{restorePreview.sourceTenantName}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-stone-200">
                <p className="text-[11px] text-stone-500">Produk</p>
                <p className="font-bold font-mono tabular-nums text-stone-900">
                  {restorePreview.productCount.toLocaleString('id-ID')} SKU
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-stone-200">
                <p className="text-[11px] text-stone-500">Transaksi</p>
                <p className="font-bold font-mono tabular-nums text-stone-900">
                  {restorePreview.orderCount.toLocaleString('id-ID')} nota
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-stone-200">
                <p className="text-[11px] text-stone-500">Jurnal &amp; COA</p>
                <p className="font-bold font-mono tabular-nums text-stone-900">
                  {restorePreview.journalCount.toLocaleString('id-ID')} / {restorePreview.accountCount}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-stone-600">
                {restorePreview.exportedAt
                  ? `Tanggal ekspor: ${new Date(restorePreview.exportedAt).toLocaleString('id-ID')}`
                  : 'Tanggal ekspor tidak tercatat di file'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="cancel-restore-backup-btn"
                  disabled={restoringBackup}
                  onClick={() => setRestorePreview(null)}
                  className="px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  data-testid="confirm-restore-backup-btn"
                  disabled={restoringBackup}
                  onClick={() => void handleConfirmRestoreBackup()}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  {restoringBackup ? 'Memulihkan Data...' : 'Konfirmasi Pulihkan Data'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Android Play Store / Capacitor Readiness Card (Master Admin only to keep tenant settings clean) */}
      {isMasterAdmin && (
      <section
        data-testid="settings-android-capacitor-card"
        className="bg-white border border-stone-200 rounded-xl overflow-hidden"
      >
        <div className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-stone-100 border border-stone-200 text-stone-800 shrink-0">
                <Smartphone className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Aplikasi Android (Google Play Store &amp; Capacitor)
                </h2>
                <p className="text-xs text-stone-600 mt-0.5 max-w-[70ch]">
                  Proyek ini telah dilengkapi konfigurasi Capacitor Android, jembatan API domain produksi, dan alur build otomatis untuk menghasilkan file <span className="font-mono">.aab</span> siap rilis ke Google Play Console.
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="toggle-playstore-guide-btn"
              onClick={() => setShowPlayStoreSteps((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors shrink-0"
            >
              <span>{showPlayStoreSteps ? 'Tutup Panduan Build' : 'Lihat Panduan Build .AAB'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  showPlayStoreSteps ? 'rotate-180' : ''
                }`}
                strokeWidth={1.75}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {[
              {
                label: 'UI Lokal Dalam APK',
                detail: 'Aset React/Vite dimuat lokal tanpa request ke server',
              },
              {
                label: 'IndexedDB & Katalog Offline',
                detail: 'Menyimpan produk, kategori & transaksi seharian di HP',
              },
              {
                label: 'Bridge URL API Vercel',
                detail: 'Membaca VITE_API_BASE_URL saat build Android',
              },
              {
                label: 'Workflow Play Store (.aab)',
                detail: 'Siap build via Android Studio atau GitHub Actions',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="p-3 rounded-lg border border-stone-200 bg-stone-50/70 flex items-start gap-2"
              >
                <HardDrive className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <p className="font-semibold text-stone-900">{item.label}</p>
                  <p className="text-[11px] text-stone-600 mt-0.5">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>

          {showPlayStoreSteps && (
            <div
              data-testid="playstore-guide-steps"
              className="p-4 rounded-xl bg-stone-900 text-stone-100 text-xs space-y-2 leading-relaxed"
            >
              <p className="font-semibold text-emerald-400">
                Langkah Build File .AAB untuk Google Play Store:
              </p>
              <ol className="list-decimal pl-4 space-y-1 text-stone-300">
                <li>
                  Isi variabel <code className="text-white">VITE_API_BASE_URL</code> dengan URL Vercel aplikasi Anda (misal <code className="text-white">https://kasirakun-anda.vercel.app</code>).
                </li>
                <li>
                  Jalankan <code className="text-white">npm run build:mobile-web</code> lalu sinkronkan ke Capacitor Android (<code className="text-white">npx cap add android &amp;&amp; npx cap sync android</code>) atau jalankan workflow GitHub Actions <code className="text-white">Build Android AAB (Play Store)</code>.
                </li>
                <li>
                  Tanda tangani bundle rilis dengan keystore Anda (<code className="text-white">./gradlew bundleRelease</code>) dan unggah file <code className="text-white">app-release.aab</code> ke Google Play Console.
                </li>
              </ol>
            </div>
          )}
        </div>
      </section>
      )}
    </div>
  );
};
