/**
 * Master Admin — System Activity Logs & 7-Day Auto-Retention Backup Panel
 *
 * Allows Master Admin to:
 * - Inspect all user activities, Master Admin's own actions, login attempts (success/failed), and app errors
 * - Filter by user email, role (Master Admin / Pemilik / Pegawai / Tamu), category, status, and keyword
 * - Run immediate DB backup & 7-day cleanup (records > 7 days are automatically purged)
 * - Download a local copy of logs in CSV or JSON format
 * - Save a backup copy directly to Neon Object Storage
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { downloadExcelWorkbook } from '../../lib/export/excel-spreadsheet';

interface SystemLogItem {
  id: string;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  tenantId: string;
  category: string;
  action: string;
  status: string;
  summary: string;
  ipAddress: string;
  createdAt: string;
}

interface SystemLogBackup {
  id: string;
  triggerType: string;
  recordCount: number;
  purgedCount: number;
  storageType: string;
  objectKey: string | null;
  objectUrl: string | null;
  createdBy: string;
  createdAt: string;
}

interface LogsResponse {
  ok: boolean;
  items: SystemLogItem[];
  total: number;
  retentionDays: number;
  summary: {
    totalLast7Days: number;
    loginAttempts: number;
    failedLogins: number;
    masterActions: number;
    errorEvents: number;
    uniqueUsers: string[];
  };
  backups: SystemLogBackup[];
  lastAutoBackupAt: string | null;
  storageEngine: string;
}

interface SystemActivityLogsPanelProps {
  authToken: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  ALL: 'Semua Kategori',
  AUTH_LOGIN: 'Percobaan Login',
  MASTER_ACTION: 'Aktivitas Master Admin',
  USER_ACTION: 'Aktivitas Pengguna',
  TRANSACTION: 'Transaksi',
  DATA_CHANGE: 'Perubahan Data',
  APP_ERROR: 'Gangguan / Error',
  BACKUP: 'Backup & Retensi',
};

const ROLE_LABELS: Record<string, string> = {
  ALL: 'Semua Peran',
  MASTER_ADMIN: 'Master Admin',
  OWNER: 'Pemilik Usaha',
  STAFF: 'Pegawai / Kasir',
  GUEST: 'Percobaan Masuk (Belum Login)',
};

function formatDateTimeId(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const SystemActivityLogsPanel: React.FC<SystemActivityLogsPanelProps> = ({
  authToken,
}) => {
  const [data, setData] = useState<LogsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<'BACKUP' | 'ARCHIVE_JSON' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [emailFilter, setEmailFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchText, setSearchText] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (emailFilter) qs.set('email', emailFilter);
      if (roleFilter !== 'ALL') qs.set('actorRole', roleFilter);
      if (categoryFilter !== 'ALL') qs.set('category', categoryFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (searchText.trim()) qs.set('q', searchText.trim());
      qs.set('limit', '120');

      const res = await fetch(`/api/master/system-logs?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = (await res.json()) as LogsResponse & { error?: string };
      if (!res.ok) {
        setFeedback({ type: 'err', text: json.error || 'Gagal memuat catatan aktivitas.' });
        return;
      }
      setData(json);
    } catch {
      setFeedback({ type: 'err', text: 'Koneksi terputus saat memuat log aktivitas.' });
    } finally {
      setLoading(false);
    }
  }, [authToken, emailFilter, roleFilter, categoryFilter, statusFilter, searchText]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const handleBackupNow = async () => {
    setBusyAction('BACKUP');
    setFeedback(null);
    try {
      const res = await fetch('/api/master/system-logs/backup-now', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({ type: 'err', text: json.error || 'Backup log ke database gagal.' });
      } else {
        setFeedback({ type: 'ok', text: json.message || 'Backup log selesai.' });
        await fetchLogs();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gagal menghubungi server untuk backup log.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadExcel = () => {
    setFeedback(null);
    const items = data?.items || [];
    if (items.length === 0) {
      setFeedback({ type: 'err', text: 'Belum ada data log yang dapat diekspor ke Excel.' });
      return;
    }
    const filename = downloadExcelWorkbook(
      `kasirakun-log-sistem-${new Date().toISOString().slice(0, 10)}`,
      [
        {
          name: 'Log Aktivitas',
          headers: ['Waktu', 'Nama', 'Email', 'Peran', 'Kategori', 'Status', 'Keterangan', 'IP'],
          rows: items.map((item) => [
            formatDateTimeId(item.createdAt),
            item.actorName || '-',
            item.actorEmail || '-',
            ROLE_LABELS[item.actorRole] || item.actorRole,
            CATEGORY_LABELS[item.category] || item.category,
            item.status,
            item.summary,
            item.ipAddress || '-',
          ]),
        },
      ],
    );
    setFeedback({
      type: 'ok',
      text: `Salinan log Excel (${filename}) berhasil diunduh ke perangkat Anda.`,
    });
  };

  const handleDownloadJson = async () => {
    setFeedback(null);
    try {
      const qs = new URLSearchParams({ format: 'json' });
      if (emailFilter) qs.set('email', emailFilter);
      if (roleFilter !== 'ALL') qs.set('actorRole', roleFilter);
      if (categoryFilter !== 'ALL') qs.set('category', categoryFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (searchText.trim()) qs.set('q', searchText.trim());

      const res = await fetch(`/api/master/system-logs/export?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedback({ type: 'err', text: err.error || 'Gagal mengunduh salinan log.' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kasirakun-log-sistem-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setFeedback({
        type: 'ok',
        text: 'Salinan log (JSON) berhasil diunduh ke perangkat Anda.',
      });
      await fetchLogs();
    } catch {
      setFeedback({ type: 'err', text: 'Gagal mengunduh file salinan log.' });
    }
  };

  const handleArchiveToNeonStorage = async () => {
    setBusyAction('ARCHIVE_JSON');
    setFeedback(null);
    try {
      const res = await fetch('/api/master/system-logs/archive-storage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          format: 'json',
          email: emailFilter,
          actorRole: roleFilter,
          category: categoryFilter,
          status: statusFilter,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        objectKey?: string | null;
      };
      if (!res.ok || !json.ok) {
        setFeedback({
          type: 'err',
          text: json.message || json.error || 'Gagal menyimpan ke Neon Object Storage.',
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `${json.message || 'Tersimpan di Neon Object Storage.'}${json.objectKey ? ` (${json.objectKey})` : ''}`,
        });
        await fetchLogs();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Koneksi bermasalah saat mengunggah ke Neon Object Storage.' });
    } finally {
      setBusyAction(null);
    }
  };

  const summary = data?.summary;

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="rounded-xl border border-stone-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-[-0.02em] text-stone-900">
              Log Aktivitas Sistem &amp; Backup Otomatis (Retensi 7 Hari)
            </h2>
            <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-stone-500">
              Mencatat aktivitas pengguna, aksi Master Admin, percobaan masuk, dan gangguan aplikasi.
              Sinkronisasi otomatis berjalan 1x sehari pukul 00:00 WITA tanpa membangunkan Neon saat idle.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleBackupNow()}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <Database className="h-3.5 w-3.5" strokeWidth={1.75} />
              {busyAction === 'BACKUP' ? 'Memproses...' : 'Backup & Bersihkan >7 Hari'}
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />
              Unduh Excel
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadJson()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              Unduh JSON
            </button>
            <button
              type="button"
              onClick={() => void handleArchiveToNeonStorage()}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <CloudUpload className="h-3.5 w-3.5" strokeWidth={1.75} />
              {busyAction === 'ARCHIVE_JSON' ? 'Menyimpan...' : 'Arsip ke Neon Storage'}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-4 flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={1.75} />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" strokeWidth={1.75} />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-medium text-stone-500">Total Catatan (7 Hari)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-stone-900">
            {(summary?.totalLast7Days ?? 0).toLocaleString('id-ID')}
          </p>
          <p className="mt-1 text-[11px] text-stone-500">
            Backup terakhir: {data?.lastAutoBackupAt ? formatDateTimeId(data.lastAutoBackupAt) : 'Belum dijalankan'}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-stone-500">Percobaan Login</p>
            <UserCheck className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-stone-900">
            {(summary?.loginAttempts ?? 0).toLocaleString('id-ID')}
          </p>
          <p className="mt-1 text-[11px] font-medium tabular-nums text-rose-600">
            {summary?.failedLogins ?? 0} gagal / ditolak
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-stone-500">Aksi Master Admin</p>
            <ShieldCheck className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-stone-900">
            {(summary?.masterActions ?? 0).toLocaleString('id-ID')}
          </p>
          <p className="mt-1 text-[11px] text-stone-500">Tercatat terpisah &amp; transparan</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-stone-500">Gangguan / Error</p>
            <ShieldAlert className="h-4 w-4 text-amber-600" strokeWidth={1.75} />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-stone-900">
            {(summary?.errorEvents ?? 0).toLocaleString('id-ID')}
          </p>
          <p className="mt-1 text-[11px] text-stone-500">Semua notifikasi gagal tersimpan</p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-stone-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" strokeWidth={1.75} />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Cari aktivitas, email, atau IP..."
              className="w-full rounded-lg border border-stone-200 py-2 pl-9 pr-3 text-xs text-stone-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <select
            value={emailFilter}
            onChange={(e) => setEmailFilter(e.target.value)}
            className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            <option value="">Semua Akun Pengguna</option>
            {(summary?.uniqueUsers || []).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {Object.entries(ROLE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="ALL">Semua Status</option>
              <option value="SUCCESS">Berhasil</option>
              <option value="WARNING">Peringatan</option>
              <option value="FAILED">Gagal / Ditolak</option>
              <option value="ERROR">Error</option>
            </select>
            <button
              type="button"
              onClick={() => void fetchLogs()}
              disabled={loading}
              aria-label="Muat ulang log"
              className="rounded-lg border border-stone-200 px-3 py-2 text-stone-600 hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Log Table */}
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-200 text-left text-xs">
            <thead className="bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-3 py-2.5">Waktu</th>
                <th className="px-3 py-2.5">Pengguna &amp; Peran</th>
                <th className="px-3 py-2.5">Kategori</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Keterangan Aktivitas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {loading && !data ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-stone-500">
                    Memuat catatan aktivitas...
                  </td>
                </tr>
              ) : (data?.items || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-stone-500">
                    Belum ada catatan aktivitas yang cocok dengan filter ini.
                  </td>
                </tr>
              ) : (
                (data?.items || []).map((log) => {
                  const statusTone =
                    log.status === 'SUCCESS'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : log.status === 'WARNING'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200';
                  return (
                    <tr key={log.id} className="hover:bg-stone-50/80">
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-stone-500 tabular-nums">
                        {formatDateTimeId(log.createdAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-stone-800">{log.actorName || log.actorEmail}</div>
                        <div className="text-[11px] text-stone-500">
                          {log.actorEmail} · {ROLE_LABELS[log.actorRole] || log.actorRole}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-stone-700">
                        {CATEGORY_LABELS[log.category] || log.category}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusTone}`}
                        >
                          {log.status === 'SUCCESS'
                            ? 'Berhasil'
                            : log.status === 'WARNING'
                              ? 'Peringatan'
                              : log.status === 'FAILED'
                                ? 'Ditolak'
                                : 'Error'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-stone-700">
                        <div>{log.summary}</div>
                        {log.ipAddress && (
                          <div className="mt-0.5 font-mono text-[10px] text-stone-400">IP: {log.ipAddress}</div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Backup History */}
      {(data?.backups || []).length > 0 && (
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <h3 className="text-sm font-bold text-stone-900">Riwayat Backup &amp; Arsip Log</h3>
          <div className="mt-3 space-y-2">
            {(data?.backups || []).slice(0, 8).map((bk) => (
              <div
                key={bk.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-100 bg-stone-50 px-3.5 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-stone-800">
                    {bk.storageType === 'NEON_OBJECT_STORAGE'
                      ? 'Arsip Neon Object Storage'
                      : bk.triggerType === 'AUTO_BACKUP'
                        ? 'Backup Otomatis ke Database'
                        : 'Backup Manual ke Database'}
                  </span>
                  <span className="ml-2 text-stone-500 tabular-nums">
                    {bk.recordCount} catatan · {bk.purgedCount} dihapus (&gt;7 hari)
                  </span>
                </div>
                <div className="font-mono text-[11px] text-stone-500 tabular-nums">
                  {formatDateTimeId(bk.createdAt)} · oleh {bk.createdBy}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
