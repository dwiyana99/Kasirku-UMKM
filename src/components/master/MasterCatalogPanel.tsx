import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  MasterCatalogRecord,
  MasterCatalogStats,
} from '../../lib/catalog/master-catalog-db';
import type { MasterCatalogVerticalScope } from '../../lib/catalog/master-catalog-seed';
import { ViewportPortal } from '../ui/ModalShell';

interface MasterCatalogPanelProps {
  authToken?: string | null;
}

interface MasterCatalogSessionCache {
  tokenKey: string;
  stats: MasterCatalogStats | null;
  pages: Map<string, { items: MasterCatalogRecord[]; total: number; cachedAt: number }>;
}

const masterCatalogSessionCache: MasterCatalogSessionCache = {
  tokenKey: '',
  stats: null,
  pages: new Map(),
};

function clearMasterCatalogSessionCache() {
  masterCatalogSessionCache.stats = null;
  masterCatalogSessionCache.pages.clear();
}

const SCOPE_LABELS: Record<MasterCatalogVerticalScope, string> = {
  RETAIL_SEMBAKO: 'Retail & Warung Sembako',
  ATK_ALAT_TULIS: 'ATK & Alat Tulis Kantor',
  OBAT_KESEHATAN: 'Obat Bebas, P3K & Kesehatan',
  RUMAH_TANGGA: 'Rumah Tangga & Listrik Harian',
  FNB_BAHAN_BAKU: 'Bahan Baku F&B & Bakery',
  BUMBU_POKOK: 'Bumbu & Bahan Pokok',
  LAUNDRY_HOME: 'Kebersihan & Laundry',
  PET_CARE: 'Pet Shop & Hewan',
  BANGUNAN_UMUM: 'Material & Umum',
};

const SOURCE_BADGES: Record<string, string> = {
  CURATED_ID: 'Kurasi Indonesia',
  OPEN_FOOD_FACTS: 'Open Food Facts',
  CSV_IMPORT: 'Impor Massal',
  MASTER_MANUAL: 'Edit Admin',
  USER_CONTRIBUTED: 'Kontribusi Pengguna',
};

export function MasterCatalogPanel({ authToken }: MasterCatalogPanelProps) {
  const tokenKey = authToken || '__cookie__';
  if (masterCatalogSessionCache.tokenKey !== tokenKey) {
    masterCatalogSessionCache.tokenKey = tokenKey;
    clearMasterCatalogSessionCache();
  }

  const [stats, setStats] = useState<MasterCatalogStats | null>(
    () => masterCatalogSessionCache.stats,
  );
  const [items, setItems] = useState<MasterCatalogRecord[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [servedFromCache, setServedFromCache] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [importing, setImporting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [page, setPage] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const pageSize = 20;

  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add/Edit Modal State
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MasterCatalogRecord | null>(null);
  const [formBarcode, setFormBarcode] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('Bahan Pokok');
  const [formProductType, setFormProductType] = useState('');
  const [formBrand, setFormBrand] = useState('');
  const [formVariant, setFormVariant] = useState('');
  const [formSizeLabel, setFormSizeLabel] = useState('');
  const [formUnit, setFormUnit] = useState('pcs');
  const [formScope, setFormScope] = useState<MasterCatalogVerticalScope>('RETAIL_SEMBAKO');
  const [formItemType, setFormItemType] = useState<'RETAIL_GOODS' | 'RAW_MATERIAL'>('RETAIL_GOODS');
  const [formTaxExempt, setFormTaxExempt] = useState(false);
  const [savingForm, setSavingForm] = useState(false);

  // Bulk CSV Import Modal State
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('');

  const buildHeaders = useCallback(
    (isJson = false): Record<string, string> => {
      const headers: Record<string, string> = {};
      if (isJson) headers['Content-Type'] = 'application/json';
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      return headers;
    },
    [authToken],
  );

  const loadData = useCallback(async () => {
    const queryKey = `${searchQuery.trim()}|${categoryFilter}|${pageSize}|${page}`;
    const cachedPage = masterCatalogSessionCache.pages.get(queryKey);
    if (cachedPage && masterCatalogSessionCache.stats) {
      setStats(masterCatalogSessionCache.stats);
      setItems(cachedPage.items);
      setTotalMatches(cachedPage.total);
      setLoadError(null);
      setServedFromCache(true);
      setLoading(false);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestSeqRef.current;

    setLoading(true);
    setLoadError(null);
    setServedFromCache(false);
    try {
      const qs = new URLSearchParams({
        q: searchQuery.trim(),
        category: categoryFilter,
        limit: String(pageSize),
        offset: String(page * pageSize),
      });
      const needStats = !masterCatalogSessionCache.stats;
      const [statsRes, itemsRes] = await Promise.all([
        needStats
          ? fetch('/api/master/catalog/stats', {
              headers: buildHeaders(),
              credentials: 'include',
              signal: controller.signal,
            })
          : Promise.resolve(null),
        fetch(`/api/master/catalog/items?${qs.toString()}`, {
          headers: buildHeaders(),
          credentials: 'include',
          signal: controller.signal,
        }),
      ]);
      if (reqId !== requestSeqRef.current) return;

      if (statsRes && !statsRes.ok) {
        const errPayload = (await statsRes.json().catch(() => ({}))) as { error?: string };
        if (reqId !== requestSeqRef.current) return;
        setLoadError(
          errPayload.error ||
            `Gagal memuat ringkasan Katalog Pusat dari database (HTTP ${statsRes.status}).`,
        );
        return;
      }

      if (!itemsRes.ok) {
        const errPayload = (await itemsRes.json().catch(() => ({}))) as { error?: string };
        if (reqId !== requestSeqRef.current) return;
        setLoadError(
          errPayload.error ||
            `Gagal memuat daftar barang Katalog Pusat dari database (HTTP ${itemsRes.status}).`,
        );
        return;
      }

      if (statsRes) {
        const sData = (await statsRes.json()) as MasterCatalogStats;
        if (reqId !== requestSeqRef.current) return;
        masterCatalogSessionCache.stats = sData;
        setStats(sData);
      }

      const iData = (await itemsRes.json()) as {
        items: MasterCatalogRecord[];
        total: number;
      };
      if (reqId !== requestSeqRef.current) return;
      const nextItems = iData.items || [];
      const nextTotal = iData.total || 0;
      masterCatalogSessionCache.pages.set(queryKey, {
        items: nextItems,
        total: nextTotal,
        cachedAt: Date.now(),
      });
      setItems(nextItems);
      setTotalMatches(nextTotal);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (reqId !== requestSeqRef.current) return;
      setLoadError('Koneksi ke server Katalog Produk Pusat gagal atau terputus.');
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [buildHeaders, searchQuery, categoryFilter, page]);

  useEffect(() => {
    void loadData();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadData, refreshTick]);

  const handleForceReloadFromDb = () => {
    clearMasterCatalogSessionCache();
    setFeedback(null);
    setRefreshTick((t) => t + 1);
  };

  const handleOneClickSync = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/master/catalog/sync', {
        method: 'POST',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ fetchOpenFoodFacts: true, maxRemotePages: 2 }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        stats?: MasterCatalogStats;
      };
      if (!resp.ok) {
        setFeedback({ type: 'err', text: data.error || 'Sinkronisasi gagal.' });
      } else {
        clearMasterCatalogSessionCache();
        if (data.stats) {
          masterCatalogSessionCache.stats = data.stats;
          setStats(data.stats);
        }
        setFeedback({ type: 'ok', text: data.message || 'Katalog Produk Pusat berhasil diperbarui.' });
        setPage(0);
        setRefreshTick((t) => t + 1);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Koneksi sinkronisasi ke pusat terputus.' });
    } finally {
      setSyncing(false);
    }
  };

  const openAddModal = () => {
    setEditingItem(null);
    setFormBarcode('');
    setFormName('');
    setFormCategory('Bahan Pokok');
    setFormProductType('');
    setFormBrand('');
    setFormVariant('');
    setFormSizeLabel('');
    setFormUnit('pcs');
    setFormScope('RETAIL_SEMBAKO');
    setFormItemType('RETAIL_GOODS');
    setFormTaxExempt(false);
    setEditorOpen(true);
  };

  const openEditModal = (item: MasterCatalogRecord) => {
    setEditingItem(item);
    setFormBarcode(item.barcode);
    setFormName(item.name);
    setFormCategory(item.categoryName);
    setFormProductType(item.productType);
    setFormBrand(item.brand);
    setFormVariant(item.variant || '');
    setFormSizeLabel(item.sizeLabel);
    setFormUnit(item.unit);
    setFormScope(item.verticalScope);
    setFormItemType(item.itemType);
    setFormTaxExempt(item.isTaxExempt);
    setEditorOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingForm(true);
    setFeedback(null);
    try {
      const endpoint = editingItem
        ? `/api/master/catalog/items/${encodeURIComponent(editingItem.id)}`
        : '/api/master/catalog/items';
      const resp = await fetch(endpoint, {
        method: editingItem ? 'PATCH' : 'POST',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({
          barcode: formBarcode.trim(),
          name: formName.trim(),
          categoryName: formCategory.trim() || 'Umum',
          productType: formProductType.trim(),
          brand: formBrand.trim(),
          variant: formVariant.trim(),
          sizeLabel: formSizeLabel.trim(),
          unit: formUnit.trim() || 'pcs',
          verticalScope: formScope,
          itemType: formItemType,
          isTaxExempt: formTaxExempt,
        }),
      });
      const data = (await resp.json()) as { error?: string };
      if (!resp.ok) {
        setFeedback({ type: 'err', text: data.error || 'Gagal menyimpan produk pusat.' });
      } else {
        clearMasterCatalogSessionCache();
        setEditorOpen(false);
        setFeedback({
          type: 'ok',
          text: editingItem
            ? `Produk "${formName.trim()}" berhasil diperbarui.`
            : `Produk "${formName.trim()}" berhasil ditambahkan ke Katalog Pusat.`,
        });
        setRefreshTick((t) => t + 1);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gagal menghubungi server.' });
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteItem = async (item: MasterCatalogRecord) => {
    setFeedback(null);
    try {
      const resp = await fetch(`/api/master/catalog/items/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers: buildHeaders(),
        credentials: 'include',
      });
      if (resp.ok) {
        clearMasterCatalogSessionCache();
        setFeedback({ type: 'ok', text: `Produk "${item.name}" dihapus dari Katalog Pusat.` });
        setRefreshTick((t) => t + 1);
      } else {
        setFeedback({ type: 'err', text: 'Gagal menghapus produk.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gagal menghubungi server.' });
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsedItems: Array<{
      barcode: string;
      name: string;
      categoryName: string;
      productType: string;
      brand: string;
      variant: string;
      sizeLabel: string;
      unit: string;
      verticalScope: MasterCatalogVerticalScope;
      isTaxExempt: boolean;
    }> = [];

    for (let idx = 0; idx < lines.length; idx++) {
      const cols = lines[idx].split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (idx === 0 && cols[0]?.toLowerCase() === 'barcode') continue;
      if (cols.length < 2 || cols[0].length < 4 || !cols[1]) continue;
      const hasVariantCol = cols.length >= 8;
      parsedItems.push({
        barcode: cols[0],
        name: cols[1],
        categoryName: cols[2] || 'Bahan Pokok',
        productType: cols[3] || '',
        brand: cols[4] || '',
        variant: hasVariantCol ? cols[5] || '' : '',
        sizeLabel: hasVariantCol ? cols[6] || '' : cols[5] || '',
        unit: hasVariantCol ? cols[7] || 'pcs' : cols[6] || 'pcs',
        verticalScope: 'RETAIL_SEMBAKO',
        isTaxExempt: false,
      });
    }

    if (parsedItems.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Format CSV belum sesuai. Gunakan: barcode,nama,kategori,jenis,merek,varian,ukuran,satuan',
      });
      return;
    }

    setImporting(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/master/catalog/import', {
        method: 'POST',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ items: parsedItems, source: 'CSV_IMPORT' }),
      });
      const data = (await resp.json()) as {
        inserted?: number;
        updated?: number;
        error?: string;
      };
      if (!resp.ok) {
        setFeedback({ type: 'err', text: data.error || 'Impor CSV gagal.' });
      } else {
        clearMasterCatalogSessionCache();
        setImportOpen(false);
        setCsvText('');
        setFeedback({
          type: 'ok',
          text: `Impor CSV berhasil: +${data.inserted ?? 0} produk baru, ${data.updated ?? 0} diperbarui.`,
        });
        setPage(0);
        setRefreshTick((t) => t + 1);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gagal mengimpor data.' });
    } finally {
      setImporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalMatches / pageSize));

  return (
    <div className="space-y-6" data-testid="master-catalog-panel">
      {/* Summary & 1-Click Sync Strip */}
      <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Database className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
              <h2 className="text-sm font-bold text-stone-900">
                Database Katalog Produk Pusat (Skala 50.000 Produk)
              </h2>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  stats?.storageEngine === 'NEON_POSTGRES_INDEXED'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-stone-100 text-stone-700 border-stone-200'
                }`}
              >
                {stats?.storageEngine === 'NEON_POSTGRES_INDEXED'
                  ? 'Neon PostgreSQL Terindeks'
                  : 'Indeks Lokal Cepat (Siap Neon)'}
              </span>
              {servedFromCache && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded border bg-stone-50 text-stone-600 border-stone-200">
                  Cache Sesi (Mode Hemat DB)
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500">
              Rujukan lengkap saat kasir atau pemilik toko memindai barcode / mencari sembako, F&amp;B, ATK, obat bebas, kesehatan, &amp; rumah tangga.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="master-catalog-reload-btn"
              disabled={loading || syncing}
              onClick={handleForceReloadFromDb}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-stone-600 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
              <span>Muat Ulang</span>
            </button>
            <button
              type="button"
              data-testid="master-catalog-import-btn"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-stone-600" strokeWidth={1.75} />
              <span>Impor CSV</span>
            </button>
            <button
              type="button"
              data-testid="master-catalog-add-btn"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tambah Produk Pusat</span>
            </button>
            <button
              type="button"
              data-testid="master-catalog-sync-btn"
              disabled={syncing}
              onClick={() => void handleOneClickSync()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span>{syncing ? 'Memperbarui...' : 'Update Katalog Pusat (1-Klik)'}</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div
            data-testid="master-catalog-load-error"
            className="px-3.5 py-2.5 rounded-lg border bg-rose-50 border-rose-200 text-rose-900 text-xs flex flex-wrap items-center justify-between gap-2"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={handleForceReloadFromDb}
              className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-rose-300 text-rose-800 hover:bg-rose-100 rounded-md"
            >
              Coba Muat Ulang dari DB
            </button>
          </div>
        )}

        {feedback && (
          <div
            data-testid="master-catalog-feedback"
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {feedback.type === 'ok' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Capacity & Stats Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
            <p className="text-[11px] font-medium text-stone-500">Produk Terindeks</p>
            <p className="text-lg font-bold font-mono tabular-nums text-stone-900 mt-0.5">
              {(stats?.totalItems ?? items.length).toLocaleString('id-ID')}{' '}
              <span className="text-xs font-normal text-stone-500">
                / {(stats?.scaleTarget ?? 50000).toLocaleString('id-ID')}
              </span>
            </p>
            <div className="mt-2 h-1.5 bg-stone-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full"
                style={{ width: `${Math.min(100, Math.max(2, stats?.utilizationPct ?? 2))}%` }}
              />
            </div>
          </div>

          <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
            <p className="text-[11px] font-medium text-stone-500">Estimasi Ukuran Database</p>
            <p className="text-lg font-bold font-mono tabular-nums text-stone-900 mt-0.5">
              {stats?.estimatedStorageMb?.toFixed(2) ?? '0.10'} MB
            </p>
            <p className="text-[11px] text-stone-500 mt-1">Ringan di Neon Free Tier (512 MB)</p>
          </div>

          <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
            <p className="text-[11px] font-medium text-stone-500">Kategori Tersedia</p>
            <p className="text-lg font-bold font-mono tabular-nums text-stone-900 mt-0.5">
              {stats?.byCategory?.length ?? 0}
            </p>
            <p className="text-[11px] text-stone-500 mt-1 truncate">
              Sembako, ATK, Obat Bebas, Kesehatan &amp; Rumah
            </p>
          </div>

          <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
            <p className="text-[11px] font-medium text-stone-500">Sinkronisasi Terakhir</p>
            <p className="text-xs font-semibold text-stone-900 mt-1 truncate">
              {stats?.syncState?.lastSyncAt
                ? new Date(stats.syncState.lastSyncAt).toLocaleString('id-ID')
                : 'Belum dijalankan'}
            </p>
            <p className="text-[11px] text-emerald-700 mt-1 truncate">
              {stats?.syncState?.lastSyncSource ?? 'CURATED_ID'}
            </p>
          </div>
        </div>
      </section>

      {/* Search, Category Filter & Data Table */}
      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-stone-200 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2"
              strokeWidth={1.75}
            />
            <input
              type="text"
              data-testid="master-catalog-search-input"
              aria-label="Cari produk di katalog pusat"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Cari barcode, merek, nama barang, atau bahan baku..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
            />
          </div>

          <select
            aria-label="Filter kategori katalog pusat"
            data-testid="master-catalog-category-filter"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
          >
            <option value="ALL">Semua Kategori ({stats?.totalItems ?? totalMatches})</option>
            {(stats?.byCategory ?? []).map((cat) => (
              <option key={cat.categoryName} value={cat.categoryName}>
                {cat.categoryName} ({cat.count})
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                <th className="px-4 py-3">Barcode / Kode</th>
                <th className="px-4 py-3">Nama Produk</th>
                <th className="px-4 py-3">Kategori &amp; Jenis</th>
                <th className="px-4 py-3">Merek, Varian &amp; Ukuran</th>
                <th className="px-4 py-3">Sumber</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-stone-500">
                    <Loader2 className="w-5 h-5 animate-spin inline-block mr-2 text-emerald-700" />
                    Memuat katalog produk pusat...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-rose-700 space-y-2">
                    <p>{loadError}</p>
                    <button
                      type="button"
                      onClick={handleForceReloadFromDb}
                      className="px-3 py-1.5 text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-800 hover:bg-rose-100 rounded-lg"
                    >
                      Coba Muat Ulang
                    </button>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-stone-500">
                    <Package className="w-5 h-5 inline-block mr-1.5 text-stone-400" />
                    Belum ada produk yang cocok dengan pencarian Anda.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-stone-50/80 transition-colors">
                    <td className="px-4 py-3 font-mono text-[11px] text-stone-700 whitespace-nowrap">
                      {item.barcode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-stone-900">{item.name}</p>
                      <p className="text-[11px] text-stone-500">
                        {item.itemType === 'RAW_MATERIAL' ? 'Bahan Baku / Dapur' : 'Barang Jual'} · Satuan {item.unit}
                        {item.isTaxExempt ? ' · Bebas PPN' : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-stone-800">{item.categoryName}</p>
                      <p className="text-[11px] text-stone-500">{item.productType || '-'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-stone-800">
                        {item.brand || '-'}
                        {item.variant ? ` · ${item.variant}` : ''}
                      </p>
                      <p className="text-[11px] text-stone-500">{item.sizeLabel || '-'}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-stone-100 text-stone-700 border border-stone-200">
                        {SOURCE_BADGES[item.source] || item.source}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          aria-label={`Edit ${item.name}`}
                          className="p-1.5 text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-md"
                        >
                          <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteItem(item)}
                          aria-label={`Hapus ${item.name}`}
                          className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-stone-200 bg-stone-50 flex items-center justify-between text-xs text-stone-600">
          <span>
            Menampilkan {items.length} dari {totalMatches.toLocaleString('id-ID')} produk
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-2.5 py-1 bg-white border border-stone-200 rounded-md disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <span className="font-mono text-[11px]">
              Hal {page + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-2.5 py-1 bg-white border border-stone-200 rounded-md disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </section>

      {/* Add/Edit Master Item Modal */}
      {editorOpen && (
        <ViewportPortal>
          <div className="ka-backdrop-enter fixed inset-0 z-[90] bg-stone-900/60 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-5 overscroll-contain">
            <div className="ka-modal-enter bg-white border border-stone-200 rounded-xl max-w-lg w-full max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">
                {editingItem ? 'Edit Produk Katalog Pusat' : 'Tambah Produk ke Katalog Pusat'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-xs font-semibold text-stone-500 hover:text-stone-900"
              >
                Tutup
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="p-5 space-y-3 text-xs overflow-y-auto flex-1 overscroll-contain">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mc-barcode" className="block font-semibold text-stone-700 mb-1">
                    Barcode / Kode Referensi *
                  </label>
                  <input
                    id="mc-barcode"
                    data-testid="master-catalog-form-barcode"
                    required
                    value={formBarcode}
                    onChange={(e) => setFormBarcode(e.target.value)}
                    placeholder="mis. 8996001600146 atau REF-..."
                    className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="mc-unit" className="block font-semibold text-stone-700 mb-1">
                    Satuan Dasar *
                  </label>
                  <input
                    id="mc-unit"
                    required
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="pcs, botol, pack, kg..."
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="mc-name" className="block font-semibold text-stone-700 mb-1">
                  Nama Produk Lengkap *
                </label>
                <input
                  id="mc-name"
                  data-testid="master-catalog-form-name"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="mis. Kecap Bango Manis Refill 520 ml"
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mc-cat" className="block font-semibold text-stone-700 mb-1">
                    Kategori *
                  </label>
                  <input
                    id="mc-cat"
                    required
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="mc-type" className="block font-semibold text-stone-700 mb-1">
                    Jenis Barang
                  </label>
                  <input
                    id="mc-type"
                    value={formProductType}
                    onChange={(e) => setFormProductType(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="mc-brand" className="block font-semibold text-stone-700 mb-1">
                    Merek
                  </label>
                  <input
                    id="mc-brand"
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="mc-variant" className="block font-semibold text-stone-700 mb-1">
                    Varian / Rasa / Seri
                  </label>
                  <input
                    id="mc-variant"
                    data-testid="master-catalog-form-variant"
                    value={formVariant}
                    onChange={(e) => setFormVariant(e.target.value)}
                    placeholder="mis. Coffee Candy, Mi Goreng Original..."
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="mc-size" className="block font-semibold text-stone-700 mb-1">
                    Ukuran / Berat
                  </label>
                  <input
                    id="mc-size"
                    value={formSizeLabel}
                    onChange={(e) => setFormSizeLabel(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mc-scope" className="block font-semibold text-stone-700 mb-1">
                    Cakupan Usaha
                  </label>
                  <select
                    id="mc-scope"
                    value={formScope}
                    onChange={(e) => setFormScope(e.target.value as MasterCatalogVerticalScope)}
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                  >
                    {Object.entries(SCOPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="mc-itype" className="block font-semibold text-stone-700 mb-1">
                    Tipe Barang
                  </label>
                  <select
                    id="mc-itype"
                    value={formItemType}
                    onChange={(e) =>
                      setFormItemType(e.target.value as 'RETAIL_GOODS' | 'RAW_MATERIAL')
                    }
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                  >
                    <option value="RETAIL_GOODS">Barang Dagangan / Eceran</option>
                    <option value="RAW_MATERIAL">Bahan Baku Dapur / Usaha</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formTaxExempt}
                  onChange={(e) => setFormTaxExempt(e.target.checked)}
                  className="rounded border-stone-300 text-emerald-600"
                />
                <span>Termasuk bahan pokok bebas PPN (PP 49/2022)</span>
              </label>

              <div className="pt-3 border-t border-stone-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-3.5 py-2 font-semibold text-stone-600 hover:bg-stone-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  data-testid="master-catalog-form-submit"
                  disabled={savingForm}
                  className="px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  {savingForm ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ViewportPortal>
      )}

      {/* Bulk CSV Import Modal */}
      {importOpen && (
        <ViewportPortal>
          <div className="ka-backdrop-enter fixed inset-0 z-[90] bg-stone-900/60 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-5 overscroll-contain">
            <div className="ka-modal-enter bg-white border border-stone-200 rounded-xl max-w-lg w-full max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">
                Impor Massal Katalog Pusat (CSV)
              </h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="text-xs font-semibold text-stone-500 hover:text-stone-900"
              >
                Tutup
              </button>
            </div>
            <form onSubmit={handleCsvImport} className="p-5 space-y-3 text-xs">
              <p className="text-stone-600">
                Tempel baris CSV dengan urutan kolom:{' '}
                <code className="font-mono text-[11px] bg-stone-100 px-1.5 py-0.5 rounded">
                  barcode,nama,kategori,jenis,merek,varian,ukuran,satuan
                </code>
              </p>
              <textarea
                rows={7}
                required
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={`barcode,nama,kategori,jenis,merek,varian,ukuran,satuan\n8996001321188,Kopiko Coffee Candy 5 gram,Camilan & Biskuit,Permen & Es Krim,Kopiko,Coffee Candy,5 gram,pcs`}
                className="w-full p-3 font-mono text-[11px] border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <div className="pt-2 border-t border-stone-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="px-3.5 py-2 font-semibold text-stone-600 hover:bg-stone-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={importing}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{importing ? 'Mengimpor...' : 'Mulai Impor'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
        </ViewportPortal>
      )}
    </div>
  );
}
