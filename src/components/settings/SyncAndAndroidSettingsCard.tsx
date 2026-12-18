import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  Smartphone,
  Clock,
  ChevronDown,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  estimateNeonCuSavings,
  formatBackupTimeHHMM,
  getNextScheduledBackupLabel,
  normalizeWorkspaceSyncPolicy,
  parseBackupTimeInput,
} from '../../lib/offline/daily-backup-scheduler';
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
    activeWorkspace,
    updateWorkspaceSyncPolicy,
    triggerManualBackupNow,
    syncMasterCatalogLocalNow,
  } = useApp();

  const policy = useMemo(
    () => normalizeWorkspaceSyncPolicy(activeWorkspace.tenant.settings?.syncPolicy),
    [activeWorkspace.tenant.settings?.syncPolicy]
  );

  const [pendingTxCount, setPendingTxCount] = useState(0);
  const [pendingSnapCount, setPendingSnapCount] = useState(0);
  const [pendingContribCount, setPendingContribCount] = useState(0);
  const [localCatalogMeta, setLocalCatalogMeta] = useState(() => getLocalMasterCatalogMetaFast());
  const [backingUp, setBackingUp] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [showPlayStoreSteps, setShowPlayStoreSteps] = useState(false);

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
  const savings = estimateNeonCuSavings(policy.mode);
  const nextSchedule = getNextScheduledBackupLabel(policy);
  const pendingTotal = Math.max(pendingTxCount, pendingSnapCount) + pendingContribCount;

  const handleModeSwitch = (mode: 'REALTIME' | 'DAILY_SCHEDULED') => {
    updateWorkspaceSyncPolicy({ mode });
    onNotice(
      mode === 'DAILY_SCHEDULED'
        ? `Mode Hemat Database Neon aktif. Semua transaksi & barang disimpan lokal dan disinkronkan tiap pukul ${timeValue}.`
        : 'Mode Sinkronisasi Real-Time diaktifkan kembali.'
    );
  };

  const handleTimeChange = (hhmm: string) => {
    const parsed = parseBackupTimeInput(hhmm);
    updateWorkspaceSyncPolicy({
      dailyBackupHour: parsed.hour,
      dailyBackupMinute: parsed.minute,
    });
    onNotice(`Jadwal backup harian diubah ke pukul ${formatBackupTimeHHMM({ dailyBackupHour: parsed.hour, dailyBackupMinute: parsed.minute })}.`);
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

  const handleDownloadLocalJson = () => {
    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        tenantId: activeWorkspace.tenant.id,
        tenantName: activeWorkspace.tenant.name,
        workspace: activeWorkspace,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-${activeWorkspace.tenant.slug || activeWorkspace.tenant.id}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotice('Salinan data lokal (.json) berhasil diunduh ke perangkat Anda.');
    } catch {
      onNotice('Gagal membuat file backup lokal.');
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
                Mode Hemat Database (Local-First) &amp; Jadwal Backup Harian
              </h2>
              <p className="text-xs text-stone-600 mt-0.5 max-w-[70ch]">
                Simpan seluruh transaksi POS, produk baru, kategori, dan salinan Master Katalog secara lokal di perangkat agar koneksi ke database Neon hanya berjalan saat login dan jam backup harian.
              </p>
            </div>
          </div>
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
              ? `Hemat ~${savings.estimatedSavingsPct}% CU-Hour`
              : 'Mode Real-Time Aktif'}
          </span>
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
                Hemat Database Neon (Lokal Penuh + Backup Harian)
              </p>
              {policy.mode === 'DAILY_SCHEDULED' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={2} />
              )}
            </div>
            <p className="text-xs text-stone-600 mt-1">
              Transaksi, stok, dan pencarian barcode bekerja penuh dari memori lokal perangkat. Sinkron ke server hanya saat login &amp; pukul {timeValue}.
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
              <p className="text-sm font-bold">Sinkronisasi Real-Time (Multi-Kasir Live)</p>
              {policy.mode === 'REALTIME' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={2} />
              )}
            </div>
            <p
              className={`text-xs mt-1 ${
                policy.mode === 'REALTIME' ? 'text-stone-300' : 'text-stone-600'
              }`}
            >
              Transaksi dan stok dikirim ke server segera setelah tercatat, sementara scan barcode katalog master tetap lokal agar tidak membangunkan database saat kasir memindai barang baru.
            </p>
          </button>
        </div>

        {/* Schedule & Master Catalog Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-stone-50 border border-stone-200">
          <div>
            <label
              htmlFor="daily-backup-time"
              className="block text-xs font-semibold text-stone-700 mb-1.5"
            >
              Jam Backup Otomatis Harian (WIB/Lokal)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="daily-backup-time"
                data-testid="daily-backup-time-input"
                type="time"
                value={timeValue}
                onChange={(e) => handleTimeChange(e.target.value)}
                className="px-3 py-2 text-sm font-mono tabular-nums text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <span className="text-xs text-stone-500">
                Jadwal berikutnya:{' '}
                <strong className="text-stone-800">
                  {nextSchedule.isToday ? 'Hari ini' : 'Besok'} {nextSchedule.timeLabel}
                </strong>
              </span>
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
                Impor Master Katalog &amp; Kategori ke Lokal Saat Login
              </span>
              Scan barcode &amp; cari produk pusat membaca cache IndexedDB lokal (0 query ke Neon).
            </label>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl border border-stone-200 bg-white">
            <p className="text-[11px] font-medium text-stone-500">Katalog Pusat di Perangkat</p>
            <p
              data-testid="local-master-count"
              className="text-base font-bold font-mono tabular-nums text-stone-900 mt-0.5"
            >
              {localCatalogMeta.totalItems.toLocaleString('id-ID')} SKU
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5 truncate">
              {localCatalogMeta.syncedAt
                ? `Terakhir diunduh ${new Date(localCatalogMeta.syncedAt).toLocaleString('id-ID')}`
                : 'Belum diunduh ke cache lokal'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-stone-200 bg-white">
            <p className="text-[11px] font-medium text-stone-500">Antrean Lokal Siap Backup</p>
            <p
              data-testid="local-pending-backup-count"
              className="text-base font-bold font-mono tabular-nums text-stone-900 mt-0.5"
            >
              {pendingTotal} perubahan
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {pendingTxCount} transaksi · {pendingSnapCount} toko · {pendingContribCount} barcode baru
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-stone-200 bg-white">
            <p className="text-[11px] font-medium text-stone-500">Estimasi Beban Neon DB</p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
              ~{savings.estimatedActiveMinutesPerDay} mnt/hari
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {policy.lastAutoBackupAt
                ? `Backup terakhir ${new Date(policy.lastAutoBackupAt).toLocaleString('id-ID')}`
                : 'Belum pernah backup manual'}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            data-testid="manual-backup-now-btn"
            disabled={backingUp}
            onClick={() => void handleBackupNow()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            <CloudUpload className="w-4 h-4" strokeWidth={1.75} />
            <span>{backingUp ? 'Membackup ke Server...' : 'Backup Sekarang ke Server'}</span>
          </button>

          <button
            type="button"
            data-testid="sync-local-catalog-btn"
            disabled={syncingCatalog}
            onClick={() => void handleSyncCatalogNow()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-60 rounded-lg transition-colors"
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
            onClick={handleDownloadLocalJson}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Unduh Salinan Lokal (.json)</span>
          </button>
        </div>
      </section>

      {/* 2. Android Play Store / Capacitor Readiness Card */}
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
    </div>
  );
};
