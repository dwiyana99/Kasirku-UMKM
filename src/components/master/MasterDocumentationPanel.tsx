import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  KeyRound,
  Layers,
  Radio,
  Search,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import {
  API_KEY_DOCS,
  AUDIT_FIXES_LOG,
  buildEnvTemplate22Keys,
  buildFullMarkdownExport,
  GOOGLE_APPS_SCRIPT_CODE,
  INFRA_THREE_LAYER_MAP,
  MASTER_FULL_PROMPT_TEXT,
  NEON_WAKEUP_MATRIX,
  SETUP_AUTOMATION_SECTIONS,
  SYSTEM_LIMITS_GUARDRAILS,
} from '../../data/masterDocumentationContent';
import { ACTIVE_VERTICAL_DEFINITIONS, VERTICAL_GROUP_LABELS } from '../../lib/verticals/vertical-registry';
import { useUrlSyncedTab } from '../../lib/navigation/url-tab-sync';

type DocSubTab = 'PROMPT' | 'API_KEYS' | 'AUTO_SETUP' | 'GOOGLE_SCRIPT' | 'AUDIT_22_UMKM';

interface MasterDocumentationPanelProps {
  onOpenEnvSecrets: () => void;
  onOpenEnvChecker?: () => void;
  onOpenRealtimeMonitor?: () => void;
}

export function MasterDocumentationPanel({
  onOpenEnvSecrets,
  onOpenEnvChecker,
  onOpenRealtimeMonitor,
}: MasterDocumentationPanelProps) {
  const [activeTab, setActiveTab] = useUrlSyncedTab<DocSubTab>({
    allowedTabs: ['PROMPT', 'API_KEYS', 'AUTO_SETUP', 'GOOGLE_SCRIPT', 'AUDIT_22_UMKM'],
    defaultTab: 'PROMPT',
    paramKey: 'doc',
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [keyQuery, setKeyQuery] = useState('');
  const [verticalQuery, setVerticalQuery] = useState('');

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    } catch {
      // Fallback copy via temporary textarea
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    }
  };

  const handleDownloadFile = (fileName: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const filteredKeys = useMemo(() => {
    const q = keyQuery.trim().toLowerCase();
    if (!q) return API_KEY_DOCS;
    return API_KEY_DOCS.filter(
      (item) =>
        item.key.toLowerCase().includes(q) ||
        item.groupLabel.toLowerCase().includes(q) ||
        item.howToGet.toLowerCase().includes(q) ||
        item.portalName.toLowerCase().includes(q),
    );
  }, [keyQuery]);

  const filteredVerticals = useMemo(() => {
    const q = verticalQuery.trim().toLowerCase();
    if (!q) return ACTIVE_VERTICAL_DEFINITIONS;
    return ACTIVE_VERTICAL_DEFINITIONS.filter(
      (v) =>
        v.id.toLowerCase().includes(q) ||
        v.label.toLowerCase().includes(q) ||
        v.demoBusinessName.toLowerCase().includes(q) ||
        v.recommendedPlan.toLowerCase().includes(q),
    );
  }, [verticalQuery]);

  const tabs: { id: DocSubTab; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }[] = [
    { id: 'PROMPT', label: 'Prompt Awal-Akhir', icon: BookOpen },
    { id: 'API_KEYS', label: 'API Keys & Sumber', icon: KeyRound },
    { id: 'AUTO_SETUP', label: 'Setting Otomatis', icon: Settings2 },
    { id: 'GOOGLE_SCRIPT', label: 'Google Apps Script', icon: FileCode2 },
    { id: 'AUDIT_22_UMKM', label: 'Peta Neon/Ably/Upstash & Batasan', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-6 min-w-0" data-testid="master-documentation-panel">
      {/* Top Action Strip */}
      <section className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-base font-bold text-stone-900 tracking-[-0.02em]">
            Arsip Dokumentasi Master &amp; Panduan Produksi
          </h2>
          <p className="text-xs text-stone-600 max-w-[68ch] leading-relaxed">
            Salinan lengkap juga tersimpan di repositori GitHub pada{' '}
            <code className="font-mono text-[11px] bg-stone-100 px-1.5 py-0.5 rounded text-stone-800">
              /docs/KASIRAKUN_MASTER_DOCUMENTATION.md
            </code>{' '}
            dan{' '}
            <code className="font-mono text-[11px] bg-stone-100 px-1.5 py-0.5 rounded text-stone-800">
              /docs/GOOGLE_APPS_SCRIPT_BACKUP.gs
            </code>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              handleDownloadFile(
                'KASIRAKUN_MASTER_DOCUMENTATION.md',
                buildFullMarkdownExport(),
                'text/markdown;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            Unduh Dokumentasi (.md)
          </button>
          <button
            type="button"
            onClick={() =>
              handleDownloadFile(
                'GOOGLE_APPS_SCRIPT_BACKUP.gs',
                GOOGLE_APPS_SCRIPT_CODE,
                'text/javascript;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Code2 className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
            Unduh Script (.gs)
          </button>
          {onOpenRealtimeMonitor && (
            <button
              type="button"
              onClick={onOpenRealtimeMonitor}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <Layers className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              Monitor Ably &amp; Upstash
            </button>
          )}
          {onOpenEnvChecker && (
            <button
              type="button"
              onClick={onOpenEnvChecker}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <Radio className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              Cek Status Env &amp; SSE
            </button>
          )}
          <button
            type="button"
            onClick={onOpenEnvSecrets}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-stone-900 hover:bg-stone-800 text-white rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <KeyRound className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />
            Buka Brankas API Keys
          </button>
        </div>
      </section>

      {/* Clean Sub-Navigation Bar */}
      <div className="bg-white border border-stone-200 rounded-xl p-1.5 flex flex-wrap gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`docs-subtab-${tab.id.toLowerCase()}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                isActive
                  ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                  : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900 border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PROMPT AWAL-AKHIR */}
      {activeTab === 'PROMPT' && (
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Cetak Biru Prompt Lengkap (Fase 1 sampai Fase 13 · Terbaru)
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Dokumentasi arsitektur dari awal inisiasi hingga audit akhir Web, PWA, Android APK, dan Play Store AAB.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('prompt', MASTER_FULL_PROMPT_TEXT)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg transition-colors"
            >
              {copiedId === 'prompt' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                  Tersalin
                </>
              ) : (
                <>
                  <ClipboardCopy className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Salin Prompt Lengkap
                </>
              )}
            </button>
          </div>
          <div className="p-5 bg-stone-50/70">
            <pre className="font-mono text-xs text-stone-800 leading-relaxed whitespace-pre-wrap break-words bg-white border border-stone-200 rounded-lg p-4 max-h-[600px] overflow-y-auto">
              {MASTER_FULL_PROMPT_TEXT}
            </pre>
          </div>
        </section>
      )}

      {/* TAB 2: 22 API KEYS & CARA MENDAPATKANNYA */}
      {activeTab === 'API_KEYS' && (
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Katalog Lengkap 22 API Keys &amp; Sumber Pengambilan
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Seluruh 22 variabel ini terhubung ke Brankas Master Admin (enkripsi AES-256-GCM) untuk backup sewaktu-waktu.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                <input
                  type="text"
                  value={keyQuery}
                  onChange={(e) => setKeyQuery(e.target.value)}
                  placeholder="Cari key atau layanan..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white w-52"
                />
              </div>
              <button
                type="button"
                onClick={() => handleCopy('env22', buildEnvTemplate22Keys())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
              >
                {copiedId === 'env22' ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Template .env Tersalin
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Salin Template .env (22 Key)
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  <th className="py-2.5 px-4 w-10 text-right tabular-nums">#</th>
                  <th className="py-2.5 px-4">Nama Variable</th>
                  <th className="py-2.5 px-4">Layanan &amp; Status</th>
                  <th className="py-2.5 px-4">Cara Mendapatkan Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {filteredKeys.map((item) => (
                  <tr key={item.key} className="hover:bg-stone-50/80 align-top">
                    <td className="py-3 px-4 text-right font-mono text-stone-400 tabular-nums">
                      {item.no}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <code className="font-mono font-semibold text-stone-900 text-[12px]">
                          {item.key}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.key, item.key)}
                          title="Salin nama variabel"
                          className="text-stone-400 hover:text-emerald-700 p-0.5 rounded"
                        >
                          {copiedId === item.key ? (
                            <Check className="w-3 h-3 text-emerald-700" strokeWidth={1.75} />
                          ) : (
                            <ClipboardCopy className="w-3 h-3" strokeWidth={1.75} />
                          )}
                        </button>
                      </div>
                      <p className="font-mono text-[11px] text-stone-400 mt-1 truncate max-w-[240px]">
                        {item.exampleValue}
                      </p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-semibold text-stone-800">{item.groupLabel}</p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        Status:{' '}
                        <span
                          className={
                            item.requiredLabel === 'Wajib' || item.requiredLabel === 'Wajib Jualan'
                              ? 'font-semibold text-emerald-700'
                              : 'text-stone-600'
                          }
                        >
                          {item.requiredLabel}
                        </span>
                      </p>
                      {item.portalUrl ? (
                        <a
                          href={item.portalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 mt-1"
                        >
                          <span>{item.portalName}</span>
                          <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                        </a>
                      ) : (
                        <p className="text-[11px] text-stone-400 mt-1">{item.portalName}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-stone-700 leading-relaxed max-w-md">
                      {item.howToGet}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: SETTING OTOMATIS & LANGKAH DEPLOY */}
      {activeTab === 'AUTO_SETUP' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {SETUP_AUTOMATION_SECTIONS.map((sec) => (
            <section
              key={sec.id}
              className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-stone-900">{sec.title}</h3>
                  <p className="text-xs text-stone-500 mt-0.5">{sec.summary}</p>
                </div>
                <div className="border-l-2 border-emerald-600 bg-emerald-50/50 px-3 py-2 text-xs text-emerald-950 leading-relaxed">
                  {sec.autoNote}
                </div>
                <ol className="space-y-2 text-xs text-stone-700 list-decimal list-inside leading-relaxed">
                  {sec.steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              </div>
            </section>
          ))}
        </div>
      )}

      {/* TAB 4: GOOGLE APPS SCRIPT */}
      {activeTab === 'GOOGLE_SCRIPT' && (
        <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Google Apps Script: Backup JSON Drive ke Google Sheets Otomatis
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Otomatis membaca file backup JSON terbaru dari folder Drive <span className="font-mono text-stone-700">KasirAkun-Backups</span> dan mengisi 5 tab laporan (Omzet, POS, Stok, Jurnal, Pajak PP 20/2026) tiap malam pukul 00:30 WITA.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('gas', GOOGLE_APPS_SCRIPT_CODE)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
              >
                {copiedId === 'gas' ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Kode .gs Tersalin
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Salin Kode Google Script
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadFile(
                    'GOOGLE_APPS_SCRIPT_BACKUP.gs',
                    GOOGLE_APPS_SCRIPT_CODE,
                    'text/javascript;charset=utf-8',
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 rounded-lg transition-colors"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                Unduh .gs
              </button>
            </div>
          </div>

          <div className="px-5 py-4 border-b border-stone-200 bg-stone-50/70">
            <p className="text-xs font-semibold text-stone-800 mb-2">Langkah Pemasangan (3 Menit):</p>
            <ol className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-stone-700 list-decimal list-inside">
              <li>Buka sheets.google.com lalu buat Spreadsheet baru bernama Arsip KasirAkun UMKM.</li>
              <li>Klik menu Extensions -&gt; Apps Script, lalu tempel seluruh kode di bawah.</li>
              <li>Klik Save, pilih fungsi pasangTriggerHarian0030Wita, klik Run dan beri izin akses Drive &amp; Sheets.</li>
              <li>Buat folder Google Drive bernama KasirAkun-Backups lalu unggah file ekspor backup .json ke sana.</li>
            </ol>
          </div>

          <div className="p-5">
            <pre className="font-mono text-[11px] text-stone-800 leading-relaxed whitespace-pre-wrap break-words bg-stone-50 border border-stone-200 rounded-lg p-4 max-h-[520px] overflow-y-auto">
              {GOOGLE_APPS_SCRIPT_CODE}
            </pre>
          </div>
        </section>
      )}

      {/* TAB 5: PETA 3-LAPIS (NEON / ABLY / UPSTASH), BATASAN SISTEM & AUDIT 25 UMKM */}
      {activeTab === 'AUDIT_22_UMKM' && (
        <div className="space-y-6">
          {/* 3-Layer Architecture Map: Neon vs Ably vs Upstash */}
          <section
            className="bg-white border border-stone-200 rounded-xl overflow-hidden"
            data-testid="docs-three-layer-map"
          >
            <div className="px-5 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    Pemetaan Aksi: Neon PostgreSQL vs Ably Push vs Upstash Redis
                  </h3>
                  <p className="text-xs text-stone-500">
                    Arsitektur Hibrida Opsi 2: operasional harian, booking landing page, stok sisa 1, dan nota WA berjalan tanpa membangunkan Neon DB.
                  </p>
                </div>
              </div>
              {onOpenRealtimeMonitor && (
                <button
                  type="button"
                  onClick={onOpenRealtimeMonitor}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                >
                  Lihat Isi Upstash &amp; Ably Live
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    <th className="py-2.5 px-4">Aksi / Alur Aplikasi</th>
                    <th className="py-2.5 px-4">Neon PostgreSQL</th>
                    <th className="py-2.5 px-4">Ably Realtime</th>
                    <th className="py-2.5 px-4">Upstash Redis</th>
                    <th className="py-2.5 px-4">Masa Simpan / Retensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {INFRA_THREE_LAYER_MAP.map((row, idx) => {
                    const isNeonSleeping = row.neon.startsWith('TIDUR');
                    return (
                      <tr key={idx} className="hover:bg-stone-50/70 align-top">
                        <td className="py-3 px-4 font-semibold text-stone-900">{row.action}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-mono text-[11px] font-semibold ${
                              isNeonSleeping ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {row.neon}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-stone-700">{row.ably}</td>
                        <td className="py-3 px-4 text-stone-700">{row.upstash}</td>
                        <td className="py-3 px-4 text-stone-600">{row.retention}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* System Limits & Guardrails */}
          <section
            className="bg-white border border-stone-200 rounded-xl overflow-hidden"
            data-testid="docs-system-limits"
          >
            <div className="px-5 py-4 border-b border-stone-200 flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" strokeWidth={1.75} />
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Batasan Sistem &amp; Guardrails Kapasitas Saat Ini
                </h3>
                <p className="text-xs text-stone-500">
                  Batas teknis layanan gratis/cloud yang dipakai beserta pengaman otomatis yang sudah dibangun di KasirAkun UMKM.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    <th className="py-2.5 px-4 w-52">Lapisan / Komponen</th>
                    <th className="py-2.5 px-4">Batasan Teknis</th>
                    <th className="py-2.5 px-4">Penanganan &amp; Pengaman Sistem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {SYSTEM_LIMITS_GUARDRAILS.map((row, idx) => (
                    <tr key={idx} className="hover:bg-stone-50/70 align-top">
                      <td className="py-3 px-4 font-semibold text-stone-900 whitespace-nowrap">
                        {row.layer}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-stone-800 tabular-nums">
                        {row.limitSpec}
                      </td>
                      <td className="py-3 px-4 text-stone-600 leading-relaxed">
                        {row.currentGuardrail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Neon Wakeup Matrix */}
          <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center gap-2.5">
              <Database className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Matriks Mode Hemat Database Neon (Kapan Tidur vs Bangun)
                </h3>
                <p className="text-xs text-stone-500">
                  Default di Web, PWA, Android APK &amp; AAB adalah DAILY_SCHEDULED (jam backup bisa diatur sendiri; hemat ~95% CU-hour).
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    <th className="py-2.5 px-4">Aktivitas / Kondisi</th>
                    <th className="py-2.5 px-4 w-48">Status Neon DB</th>
                    <th className="py-2.5 px-4">Mekanisme Teknis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {NEON_WAKEUP_MATRIX.map((row, idx) => {
                    const isSleeping = row.neonStatus.startsWith('TIDUR');
                    return (
                      <tr key={idx} className="hover:bg-stone-50/70">
                        <td className="py-2.5 px-4 font-medium text-stone-900">{row.activity}</td>
                        <td className="py-2.5 px-4 whitespace-nowrap font-mono text-[11px]">
                          <span className={isSleeping ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                            {row.neonStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-stone-600">{row.mechanism}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* 4 Audit Fixes Log */}
          <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  {AUDIT_FIXES_LOG.length} Temuan Audit &amp; Optimasi yang Sudah Diterapkan
                </h3>
                <p className="text-xs text-stone-500">
                  Seluruh perbaikan telah terverifikasi pada pengujian otomatis dan simulasi live.
                </p>
              </div>
            </div>
            <div className="divide-y divide-stone-100">
              {AUDIT_FIXES_LOG.map((item, idx) => (
                <div key={idx} className="p-4 grid grid-cols-1 md:grid-cols-12 gap-2 text-xs min-w-0">
                  <div className="md:col-span-3 min-w-0 break-words">
                    <span className="font-mono text-[11px] font-bold text-stone-900">{item.severity}</span>
                    <p className="text-stone-600 font-medium mt-0.5">{item.scope}</p>
                  </div>
                  <div className="md:col-span-4 text-stone-600 min-w-0 break-words">
                    <span className="font-semibold text-stone-800">Temuan: </span>
                    {item.issue}
                  </div>
                  <div className="md:col-span-5 text-emerald-900 min-w-0 break-words">
                    <span className="font-semibold">Perbaikan: </span>
                    {item.fix}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Live 22 UMKM Registry Matrix */}
          <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Matriks Terverifikasi 25 Vertikal UMKM ({ACTIVE_VERTICAL_DEFINITIONS.length} Aktif)
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Diambil langsung dari registry tunggal aplikasi (ACTIVE_VERTICAL_DEFINITIONS).
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                <input
                  type="text"
                  value={verticalQuery}
                  onChange={(e) => setVerticalQuery(e.target.value)}
                  placeholder="Cari vertikal atau usaha..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white w-56"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    <th className="py-2.5 px-4 w-10 text-right tabular-nums">#</th>
                    <th className="py-2.5 px-4">Vertikal &amp; Demo</th>
                    <th className="py-2.5 px-4">Kelompok</th>
                    <th className="py-2.5 px-4">Rute Khusus</th>
                    <th className="py-2.5 px-4">Paket &amp; Add-On</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredVerticals.map((v, idx) => (
                    <tr key={v.id} className="hover:bg-stone-50/70 align-top">
                      <td className="py-2.5 px-4 text-right font-mono text-stone-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-stone-900">{v.label}</p>
                        <p className="text-[11px] text-stone-500">{v.demoBusinessName}</p>
                        <code className="font-mono text-[10px] text-stone-400">{v.id}</code>
                      </td>
                      <td className="py-2.5 px-4 text-stone-600 whitespace-nowrap">
                        {VERTICAL_GROUP_LABELS[v.categoryGroup]}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-stone-700 whitespace-nowrap">
                        {v.dedicatedRoute || '/pos'}
                        {v.supportsRawMaterialsAndBom ? ' + BOM' : ''}
                        {v.supportsQrTablesAndKitchen ? ' + QR/KDS' : ''}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-mono font-semibold text-emerald-700">{v.recommendedPlan}</span>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          {v.recommendedAddOns.length > 0 ? v.recommendedAddOns.join(', ') : 'Paket Inti'}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
