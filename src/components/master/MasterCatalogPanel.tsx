import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Globe,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  MasterCatalogRecord,
  MasterCatalogStats,
} from '../../lib/catalog/master-catalog-db';
import type { MasterCatalogVerticalScope } from '../../lib/catalog/master-catalog-seed';
import {
  buildMasterCatalogQueryKey,
  clearMasterAdminCatalogCache,
  readMasterAdminCatalogCache,
  upsertMasterAdminCatalogCacheEntry,
  writeMasterAdminCatalogCache,
  type MasterAdminCatalogCacheEntry,
} from '../../lib/offline/master-admin-catalog-cache';
import { ModalShell } from '../ui/ModalShell';
import { FieldCharCounter, reportClientActivityLog } from '../ui/FormFieldMeta';

interface CsvImportSummary {
  filename: string;
  detectedFormat: string;
  totalDataRows: number;
  completeCount: number;
  barcodeOnlyCount: number;
  categoryGroups: Array<{ category: string; count: number; sampleNames: string[] }>;
  barcodeOnlySample: Array<{ barcode: string; sourceRow: number; rawCategory: string }>;
  syncOutcome: { inserted: number; updated: number; skipped: number; totalAfter: number };
}

interface MasterCatalogPanelProps {
  authToken?: string | null;
}

interface MasterCatalogSessionCache {
  tokenKey: string;
  stats: MasterCatalogStats | null;
  pages: Map<string, { items: MasterCatalogRecord[]; total: number; cachedAt: number }>;
  hydratedFromIdb: boolean;
  revalidatedStatsOnce: boolean;
}

const masterCatalogSessionCache: MasterCatalogSessionCache = {
  tokenKey: '',
  stats: null,
  pages: new Map(),
  hydratedFromIdb: false,
  revalidatedStatsOnce: false,
};

function clearMasterCatalogMemoryCache() {
  masterCatalogSessionCache.stats = null;
  masterCatalogSessionCache.pages.clear();
  masterCatalogSessionCache.hydratedFromIdb = false;
  masterCatalogSessionCache.revalidatedStatsOnce = false;
}

function clearMasterCatalogSessionCache() {
  clearMasterCatalogMemoryCache();
  void clearMasterAdminCatalogCache();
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
    // Reset only in-memory cache when JWT rotates; preserve IndexedDB snapshot for instant next-day paint
    clearMasterCatalogMemoryCache();
  }

  const [stats, setStats] = useState<MasterCatalogStats | null>(
    () => masterCatalogSessionCache.stats,
  );
  const [items, setItems] = useState<MasterCatalogRecord[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loading, setLoading] = useState(true);
  const [revalidating, setRevalidating] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [servedFromCache, setServedFromCache] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [importing, setImporting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'UPDATED' | 'CATEGORY' | 'NAME'>('CATEGORY');
  const [page, setPage] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const pageSize = 20;

  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const idbSnapshotRef = useRef<MasterAdminCatalogCacheEntry | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [csvSummary, setCsvSummary] = useState<CsvImportSummary | null>(null);
  const [syncingUploadedCsv, setSyncingUploadedCsv] = useState(false);
  const [enrichingBarcodes, setEnrichingBarcodes] = useState(false);
  const [enrichResults, setEnrichResults] = useState<
    Array<{
      barcode: string;
      found: boolean;
      saved: boolean;
      source: string;
      name: string;
      categoryName: string;
    }>
  >([]);

  // Add/Edit Modal State
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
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
  const [importError, setImportError] = useState<string | null>(null);
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState('upload.csv');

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
    const queryKey = buildMasterCatalogQueryKey({
      searchQuery,
      categoryFilter,
      sortBy,
      pageSize,
      page,
    });
    const memPage = masterCatalogSessionCache.pages.get(queryKey);
    if (
      memPage &&
      masterCatalogSessionCache.stats &&
      masterCatalogSessionCache.revalidatedStatsOnce
    ) {
      setStats(masterCatalogSessionCache.stats);
      setItems(memPage.items);
      setTotalMatches(memPage.total);
      setLoadError(null);
      setServedFromCache(true);
      setRevalidating(false);
      setLoading(false);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestSeqRef.current;

    // Hydrate from persistent IndexedDB snapshot (instant next-day paint before Neon wakes up)
    let paintedFromIdb = false;
    if (!masterCatalogSessionCache.hydratedFromIdb) {
      const idbEntry = await readMasterAdminCatalogCache();
      if (reqId !== requestSeqRef.current) return;
      masterCatalogSessionCache.hydratedFromIdb = true;
      idbSnapshotRef.current = idbEntry;
      if (idbEntry) {
        if (idbEntry.stats) {
          masterCatalogSessionCache.stats = idbEntry.stats;
          setStats(idbEntry.stats);
        }
        for (const [k, v] of Object.entries(idbEntry.pages)) {
          masterCatalogSessionCache.pages.set(k, v);
        }
      }
    }

    const hydratedPage = masterCatalogSessionCache.pages.get(queryKey);
    if (hydratedPage && masterCatalogSessionCache.stats) {
      setStats(masterCatalogSessionCache.stats);
      setItems(hydratedPage.items);
      setTotalMatches(hydratedPage.total);
      setLoadError(null);
      setServedFromCache(true);
      setLoading(false);
      setRevalidating(true);
      paintedFromIdb = true;
    } else {
      setLoading(true);
      setRevalidating(false);
      setLoadError(null);
      setServedFromCache(false);
    }

    try {
      const qs = new URLSearchParams({
        q: searchQuery.trim(),
        category: categoryFilter,
        sortBy,
        limit: String(pageSize),
        offset: String(page * pageSize),
      });
      const needStats =
        !masterCatalogSessionCache.stats || !masterCatalogSessionCache.revalidatedStatsOnce;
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
        if (!paintedFromIdb) {
          setLoadError(
            errPayload.error ||
              `Gagal memuat ringkasan Katalog Pusat dari database (HTTP ${statsRes.status}).`,
          );
        }
        return;
      }

      if (!itemsRes.ok) {
        const errPayload = (await itemsRes.json().catch(() => ({}))) as { error?: string };
        if (reqId !== requestSeqRef.current) return;
        if (!paintedFromIdb) {
          setLoadError(
            errPayload.error ||
              `Gagal memuat daftar barang Katalog Pusat dari database (HTTP ${itemsRes.status}).`,
          );
        }
        return;
      }

      let latestStats = masterCatalogSessionCache.stats;
      if (statsRes) {
        const sData = (await statsRes.json()) as MasterCatalogStats;
        if (reqId !== requestSeqRef.current) return;
        masterCatalogSessionCache.stats = sData;
        masterCatalogSessionCache.revalidatedStatsOnce = true;
        latestStats = sData;
        setStats(sData);
      }

      const iData = (await itemsRes.json()) as {
        items: MasterCatalogRecord[];
        total: number;
      };
      if (reqId !== requestSeqRef.current) return;
      const nextItems = iData.items || [];
      const nextTotal = iData.total || 0;
      const pageEntry = {
        items: nextItems,
        total: nextTotal,
        cachedAt: Date.now(),
      };
      masterCatalogSessionCache.pages.set(queryKey, pageEntry);
      setItems(nextItems);
      setTotalMatches(nextTotal);
      setLoadError(null);
      setServedFromCache(false);

      // Persist updated catalog snapshot into IndexedDB for instant next-day paint
      const nextSnapshot = upsertMasterAdminCatalogCacheEntry({
        prev: idbSnapshotRef.current,
        stats: latestStats,
        queryKey,
        pageData: pageEntry,
      });
      idbSnapshotRef.current = nextSnapshot;
      void writeMasterAdminCatalogCache(nextSnapshot);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (reqId !== requestSeqRef.current) return;
      if (!paintedFromIdb) {
        setLoadError('Koneksi ke server Katalog Produk Pusat gagal atau terputus.');
      }
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
        setRevalidating(false);
      }
    }
  }, [buildHeaders, searchQuery, categoryFilter, sortBy, page]);

  useEffect(() => {
    void loadData();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadData, refreshTick]);

  const handleForceReloadFromDb = () => {
    idbSnapshotRef.current = null;
    clearMasterCatalogSessionCache();
    setStats(null);
    setItems([]);
    setTotalMatches(0);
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
    setEditorError(null);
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
    setEditorError(null);
    setFormBarcode(item.barcode || '');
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
    setEditorError(null);

    const cleanBarcode = formBarcode.trim();
    const cleanName = formName.trim();
    const cleanCat = formCategory.trim();

    if (cleanBarcode && cleanBarcode.length < 4) {
      setEditorError(
        'Jika barcode diisi, panjangnya minimal 4 karakter. Atau kosongkan saja bila barang belum memiliki barcode.',
      );
      return;
    }
    if (cleanName.length < 2) {
      setEditorError('Nama produk wajib diisi minimal 2 karakter.');
      return;
    }
    if (cleanCat.length < 2) {
      setEditorError('Kategori wajib diisi minimal 2 karakter.');
      return;
    }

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
          barcode: cleanBarcode,
          name: cleanName,
          categoryName: cleanCat || 'Umum',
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
        const errMsg = data.error || 'Gagal menyimpan produk pusat. Periksa kembali isian Anda.';
        setEditorError(errMsg);
        reportClientActivityLog({
          token: authToken,
          category: 'APP_ERROR',
          action: 'MASTER_CATALOG_SAVE_FAILED',
          status: 'FAILED',
          summary: `Gagal menyimpan produk katalog "${cleanName}": ${errMsg}`,
        });
      } else {
        clearMasterCatalogSessionCache();
        setEditorOpen(false);
        setEditorError(null);
        setFeedback({
          type: 'ok',
          text: editingItem
            ? `Produk "${cleanName}" berhasil diperbarui.`
            : `Produk "${cleanName}" berhasil ditambahkan ke Katalog Pusat${cleanBarcode ? '' : ' (tanpa barcode)'}.`,
        });
        setRefreshTick((t) => t + 1);
      }
    } catch {
      setEditorError('Koneksi ke server terputus. Silakan coba simpan kembali.');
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
    setImportError(null);
    if (!csvText.trim()) {
      setImportError('Tempel isi CSV atau pilih file CSV/TSV terlebih dahulu.');
      return;
    }

    setImporting(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/master/catalog/import-file', {
        method: 'POST',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({
          csvText,
          filename: csvFileName || 'upload.csv',
          syncToDb: true,
        }),
      });
      const data = (await resp.json()) as Partial<CsvImportSummary> & {
        ok?: boolean;
        error?: string;
        stats?: MasterCatalogStats;
      };
      if (!resp.ok || !data.ok) {
        setImportError(data.error || 'Impor CSV gagal. Periksa format kolom file Anda.');
      } else {
        clearMasterCatalogSessionCache();
        if (data.stats) {
          masterCatalogSessionCache.stats = data.stats;
          setStats(data.stats);
        }
        setCsvSummary(data as CsvImportSummary);
        setImportOpen(false);
        setCsvText('');
        setFeedback({
          type: 'ok',
          text: `CSV "${data.filename}" tersinkron: +${data.syncOutcome?.inserted ?? 0} baru, ${data.syncOutcome?.updated ?? 0} diperbarui, dikelompokkan ke ${data.categoryGroups?.length ?? 0} kategori. Ditemukan ${data.barcodeOnlyCount ?? 0} barcode tanpa nama (siap dilengkapi via Google/Web).`,
        });
        setPage(0);
        setRefreshTick((t) => t + 1);
      }
    } catch {
      setImportError('Koneksi bermasalah saat mengimpor data CSV.');
    } finally {
      setImporting(false);
    }
  };

  const handleSyncUploadedOpenFoodFactsCsv = async () => {
    setSyncingUploadedCsv(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/master/catalog/import-uploaded-csv', {
        method: 'POST',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ syncToDb: true }),
      });
      const data = (await resp.json()) as Partial<CsvImportSummary> & {
        ok?: boolean;
        error?: string;
        stats?: MasterCatalogStats;
      };
      if (!resp.ok || !data.ok) {
        setFeedback({ type: 'err', text: data.error || 'Gagal membaca file CSV terlampir.' });
      } else {
        clearMasterCatalogSessionCache();
        if (data.stats) {
          masterCatalogSessionCache.stats = data.stats;
          setStats(data.stats);
        }
        setCsvSummary(data as CsvImportSummary);
        setFeedback({
          type: 'ok',
          text: `Sinkronisasi CSV selesai: ${data.completeCount?.toLocaleString('id-ID')} barang lengkap disortir ke ${data.categoryGroups?.length ?? 0} kategori (+${data.syncOutcome?.inserted ?? 0} baru). ${data.barcodeOnlyCount?.toLocaleString('id-ID')} baris hanya memiliki barcode dan siap dicari detailnya di web.`,
        });
        setPage(0);
        setRefreshTick((t) => t + 1);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gagal menghubungi server untuk menyinkronkan CSV.' });
    } finally {
      setSyncingUploadedCsv(false);
    }
  };

  const handleEnrichBarcodeBatch = async (barcodes: string[]) => {
    if (barcodes.length === 0) return;
    setEnrichingBarcodes(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/master/catalog/enrich-barcode', {
        method: 'POST',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({ barcodes: barcodes.slice(0, 6), autoSave: true }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        foundCount?: number;
        results?: Array<{
          barcode: string;
          found: boolean;
          saved: boolean;
          source: string;
          name: string;
          categoryName: string;
        }>;
        stats?: MasterCatalogStats;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setFeedback({ type: 'err', text: data.error || 'Pencarian detail barcode gagal.' });
      } else {
        setEnrichResults(data.results || []);
        if (data.stats) {
          masterCatalogSessionCache.stats = data.stats;
          setStats(data.stats);
        }
        clearMasterCatalogSessionCache();
        setFeedback({
          type: 'ok',
          text: `Pencarian web selesai: ${data.foundCount ?? 0} dari ${barcodes.slice(0, 6).length} kode barcode berhasil ditemukan dan otomatis disimpan ke Katalog Pusat.`,
        });
        setRefreshTick((t) => t + 1);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Koneksi pencarian web terputus.' });
    } finally {
      setEnrichingBarcodes(false);
    }
  };

  const handleFileInputSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setCsvFileName(file.name);
    try {
      const text = await file.text();
      setCsvText(text);
    } catch {
      setImportError('File tidak dapat dibaca. Pastikan formatnya CSV atau TSV.');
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
                  !stats && loading
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : stats?.storageEngine === 'NEON_POSTGRES_INDEXED'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-stone-100 text-stone-700 border-stone-200'
                }`}
              >
                {!stats && loading
                  ? 'Menghubungkan DB...'
                  : stats?.storageEngine === 'NEON_POSTGRES_INDEXED'
                  ? 'Database Pusat Aktif'
                  : 'Penyimpanan Cepat Lokal'}
              </span>
              {servedFromCache && (
                <span
                  data-testid="master-catalog-cache-badge"
                  className="text-[11px] font-medium px-2 py-0.5 rounded border bg-stone-50 text-stone-600 border-stone-200 inline-flex items-center gap-1"
                >
                  {revalidating && <Loader2 className="w-3 h-3 animate-spin text-emerald-700" />}
                  <span>{revalidating ? 'Cache Perangkat · Menyegarkan...' : 'Cache Perangkat'}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500">
              Daftar produk rujukan bersama untuk kasir &amp; pemilik usaha. Ringkasan &amp; halaman
              katalog disimpan otomatis di perangkat agar cepat tampil saat login berikutnya.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="master-catalog-reload-btn"
              disabled={loading || syncing || revalidating}
              onClick={handleForceReloadFromDb}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-stone-600 ${loading || revalidating ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              <span>{revalidating ? 'Menyegarkan...' : 'Muat Ulang'}</span>
            </button>
            <button
              type="button"
              data-testid="master-catalog-sync-csv-btn"
              disabled={syncingUploadedCsv}
              onClick={() => void handleSyncUploadedOpenFoodFactsCsv()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50"
            >
              {syncingUploadedCsv ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span>{syncingUploadedCsv ? 'Menyinkronkan CSV...' : 'Sinkronkan CSV OpenFoodFacts'}</span>
            </button>
            <button
              type="button"
              data-testid="master-catalog-import-btn"
              onClick={() => {
                setImportError(null);
                setImportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-stone-600" strokeWidth={1.75} />
              <span>Impor File CSV</span>
            </button>
            <button
              type="button"
              data-testid="master-catalog-add-btn"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tambah Produk</span>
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
              <span>{syncing ? 'Memperbarui...' : 'Update Katalog (1-Klik)'}</span>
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
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1" data-testid="master-catalog-stats-grid">
          <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
            <p className="text-[11px] font-medium text-stone-500">Produk Terindeks</p>
            {!stats && loading ? (
              <div className="mt-1.5 space-y-2" data-testid="master-catalog-stats-loading">
                <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                  <span>Memuat...</span>
                </div>
                <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden">
                  <div className="h-full w-1/3 bg-emerald-500/60 rounded-full animate-pulse" />
                </div>
              </div>
            ) : (
              <>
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
              </>
            )}
          </div>

          <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
            <p className="text-[11px] font-medium text-stone-500">Estimasi Ukuran Database</p>
            {!stats && loading ? (
              <div className="mt-1.5 space-y-1.5">
                <div className="h-5 w-20 bg-stone-200 rounded animate-pulse" />
                <p className="text-[11px] text-stone-400">Menghitung ukuran...</p>
              </div>
            ) : (
              <>
                <p className="text-lg font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                  {stats?.estimatedStorageMb?.toFixed(2) ?? '0.10'} MB
                </p>
                <p className="text-[11px] text-stone-500 mt-1">Ringan di Neon Free Tier (512 MB)</p>
              </>
            )}
          </div>

          <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
            <p className="text-[11px] font-medium text-stone-500">Kategori Tersedia</p>
            {!stats && loading ? (
              <div className="mt-1.5 space-y-1.5">
                <div className="h-5 w-12 bg-stone-200 rounded animate-pulse" />
                <p className="text-[11px] text-stone-400">Memuat kategori...</p>
              </div>
            ) : (
              <>
                <p className="text-lg font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                  {stats?.byCategory?.length ?? 0}
                </p>
                <p className="text-[11px] text-stone-500 mt-1 truncate">
                  Sembako, ATK, Obat Bebas, Kesehatan &amp; Rumah
                </p>
              </>
            )}
          </div>

          <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
            <p className="text-[11px] font-medium text-stone-500">Sinkronisasi Terakhir</p>
            {!stats && loading ? (
              <div className="mt-1.5 space-y-1.5">
                <div className="h-4 w-28 bg-stone-200 rounded animate-pulse" />
                <p className="text-[11px] text-stone-400">Memuat status...</p>
              </div>
            ) : (
              <>
                <p className="text-xs font-semibold text-stone-900 mt-1 truncate">
                  {stats?.syncState?.lastSyncAt
                    ? new Date(stats.syncState.lastSyncAt).toLocaleString('id-ID')
                    : 'Belum dijalankan'}
                </p>
                <p className="text-[11px] text-emerald-700 mt-1 truncate">
                  {stats?.syncState?.lastSyncSource ?? 'CURATED_ID'}
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* CSV Category Grouping & Web/Google Barcode Enrichment Result Card */}
      {csvSummary && (
        <section className="bg-white border border-emerald-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Hasil Pengelompokan CSV: {csvSummary.filename}
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                {csvSummary.completeCount.toLocaleString('id-ID')} barang lengkap telah disortir ke{' '}
                {csvSummary.categoryGroups.length} kategori. Ditemukan{' '}
                <strong>{csvSummary.barcodeOnlyCount.toLocaleString('id-ID')}</strong> kode yang hanya
                memiliki barcode tanpa nama barang.
              </p>
            </div>
            {csvSummary.barcodeOnlySample.length > 0 && (
              <button
                type="button"
                disabled={enrichingBarcodes}
                onClick={() =>
                  void handleEnrichBarcodeBatch(
                    csvSummary.barcodeOnlySample.slice(0, 5).map((b) => b.barcode),
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg disabled:opacity-60"
              >
                {enrichingBarcodes ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                <span>
                  {enrichingBarcodes
                    ? 'Mencari di Google & Web...'
                    : 'Cari Detail 5 Barcode Pertama di Google/Web'}
                </span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {csvSummary.categoryGroups.map((grp) => (
              <button
                key={grp.category}
                type="button"
                onClick={() => {
                  setCategoryFilter(grp.category);
                  setSortBy('CATEGORY');
                  setPage(0);
                }}
                className="text-left p-3 rounded-lg border border-stone-200 bg-stone-50 hover:border-emerald-400 hover:bg-emerald-50/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-900 truncate">{grp.category}</span>
                  <span className="text-[11px] font-mono font-semibold text-emerald-700">
                    {grp.count.toLocaleString('id-ID')}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 mt-1 truncate">
                  {grp.sampleNames.join(', ') || 'Lihat daftar produk'}
                </p>
              </button>
            ))}
          </div>

          {enrichResults.length > 0 && (
            <div className="pt-3 border-t border-stone-200 space-y-2">
              <p className="text-xs font-semibold text-stone-800">
                Hasil Pencarian Kelengkapan Barcode di Google &amp; Basis Data Web:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {enrichResults.map((r) => (
                  <div
                    key={r.barcode}
                    className={`p-2.5 rounded-lg border text-xs ${
                      r.found
                        ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                        : 'bg-stone-50 border-stone-200 text-stone-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold">{r.barcode}</span>
                      <span className="text-[10px] font-semibold">
                        {r.found ? (r.saved ? 'Tersimpan' : 'Ditemukan') : 'Belum ditemukan'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate">
                      {r.found ? `${r.name} · ${r.categoryName} (${r.source})` : 'Silakan lengkapi manual jika perlu.'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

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

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Urutkan katalog pusat"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as 'UPDATED' | 'CATEGORY' | 'NAME');
                setPage(0);
              }}
              className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            >
              <option value="CATEGORY">Urutkan: per Kategori (A–Z)</option>
              <option value="NAME">Urutkan: Nama Barang (A–Z)</option>
              <option value="UPDATED">Urutkan: Terbaru Diubah</option>
            </select>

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
              <option value="ALL">
                Semua Kategori ({!stats && loading ? 'Memuat...' : (stats?.totalItems ?? totalMatches).toLocaleString('id-ID')})
              </option>
              {(stats?.byCategory ?? []).map((cat) => (
                <option key={cat.categoryName} value={cat.categoryName}>
                  {cat.categoryName} ({cat.count.toLocaleString('id-ID')})
                </option>
              ))}
            </select>
          </div>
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
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-stone-500">
                    <div className="inline-flex flex-col items-center gap-1.5">
                      <span className="inline-flex items-center gap-2 font-medium text-stone-700">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                        Menghubungkan ke database pusat &amp; memuat katalog produk...
                      </span>
                      <span className="text-[11px] text-stone-400">
                        Setelah termuat, ringkasan katalog disimpan di perangkat agar cepat tampil besok.
                      </span>
                    </div>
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
                      {item.barcode ? (
                        item.barcode
                      ) : (
                        <span className="font-sans text-[11px] italic text-stone-400">Tanpa barcode</span>
                      )}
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
            {loading && items.length === 0
              ? 'Memuat daftar produk pusat...'
              : `Menampilkan ${items.length} dari ${totalMatches.toLocaleString('id-ID')} produk`}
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

      {/* Add/Edit Master Item Modal — uses ModalShell so errors render INSIDE the modal */}
      <ModalShell
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditorError(null);
        }}
        headerId="master-catalog-editor-header"
        testId="master-catalog-editor-modal"
        maxWidthClass="max-w-lg"
        title={editingItem ? 'Edit Produk Katalog Pusat' : 'Tambah Produk ke Katalog Pusat'}
        subtitle="Barcode boleh dikosongkan bila barang tidak memiliki kode batang."
        error={editorError}
        onDismissError={() => setEditorError(null)}
      >
        <form onSubmit={handleSaveItem} className="p-5 space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mc-barcode" className="block font-semibold text-stone-700 mb-1">
                Barcode / Kode Barang <span className="font-normal text-stone-400">(Opsional)</span>
              </label>
              <input
                id="mc-barcode"
                data-testid="master-catalog-form-barcode"
                maxLength={40}
                value={formBarcode}
                onChange={(e) => {
                  setFormBarcode(e.target.value);
                  if (editorError) setEditorError(null);
                }}
                placeholder="Kosongkan jika belum ada barcode"
                className="w-full px-3 py-2 font-mono border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={formBarcode} min={4} max={40} optional />
            </div>
            <div>
              <label htmlFor="mc-unit" className="block font-semibold text-stone-700 mb-1">
                Satuan Dasar *
              </label>
              <input
                id="mc-unit"
                required
                maxLength={30}
                value={formUnit}
                onChange={(e) => setFormUnit(e.target.value)}
                placeholder="pcs, botol, pack, kg..."
                className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={formUnit} min={1} max={30} />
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
              maxLength={200}
              value={formName}
              onChange={(e) => {
                setFormName(e.target.value);
                if (editorError) setEditorError(null);
              }}
              placeholder="mis. Kecap Bango Manis Refill 520 ml"
              className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
            <FieldCharCounter value={formName} min={2} max={200} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mc-cat" className="block font-semibold text-stone-700 mb-1">
                Kategori *
              </label>
              <input
                id="mc-cat"
                required
                maxLength={120}
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={formCategory} min={2} max={120} />
            </div>
            <div>
              <label htmlFor="mc-type" className="block font-semibold text-stone-700 mb-1">
                Jenis Barang <span className="font-normal text-stone-400">(Opsional)</span>
              </label>
              <input
                id="mc-type"
                maxLength={120}
                value={formProductType}
                onChange={(e) => setFormProductType(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={formProductType} max={120} optional />
            </div>
            <div>
              <label htmlFor="mc-brand" className="block font-semibold text-stone-700 mb-1">
                Merek <span className="font-normal text-stone-400">(Opsional)</span>
              </label>
              <input
                id="mc-brand"
                maxLength={120}
                value={formBrand}
                onChange={(e) => setFormBrand(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={formBrand} max={120} optional />
            </div>
            <div>
              <label htmlFor="mc-variant" className="block font-semibold text-stone-700 mb-1">
                Varian / Rasa <span className="font-normal text-stone-400">(Opsional)</span>
              </label>
              <input
                id="mc-variant"
                data-testid="master-catalog-form-variant"
                maxLength={120}
                value={formVariant}
                onChange={(e) => setFormVariant(e.target.value)}
                placeholder="mis. Original, Pedas, Cokelat..."
                className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={formVariant} max={120} optional />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mc-size" className="block font-semibold text-stone-700 mb-1">
                Ukuran / Berat <span className="font-normal text-stone-400">(Opsional)</span>
              </label>
              <input
                id="mc-size"
                maxLength={80}
                value={formSizeLabel}
                onChange={(e) => setFormSizeLabel(e.target.value)}
                placeholder="mis. 500 ml, 250 g, 1 kg"
                className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
              <FieldCharCounter value={formSizeLabel} max={80} optional />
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
            <span>Termasuk bahan pokok bebas PPN</span>
          </label>

          <div className="pt-3 border-t border-stone-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditorOpen(false);
                setEditorError(null);
              }}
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
      </ModalShell>

      {/* Bulk CSV / OpenFoodFacts Import Modal — inline errors via ModalShell */}
      <ModalShell
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          setImportError(null);
        }}
        headerId="master-catalog-import-header"
        testId="master-catalog-import-modal"
        maxWidthClass="max-w-lg"
        title="Impor & Kelompokkan File CSV Katalog"
        subtitle="Mendukung file CSV biasa maupun ekspor OpenFoodFacts (otomatis disortir per kategori)."
        error={importError}
        onDismissError={() => setImportError(null)}
      >
        <form onSubmit={handleCsvImport} className="p-5 space-y-3.5 text-xs">
          <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-3.5">
            <label htmlFor="mc-csv-file" className="block font-semibold text-stone-800 mb-1">
              Pilih File CSV / TSV dari Perangkat
            </label>
            <input
              id="mc-csv-file"
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={(e) => void handleFileInputSelect(e)}
              className="block w-full text-xs text-stone-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-700"
            />
            <p className="mt-1.5 text-[11px] text-stone-500">
              Baris yang hanya berisi kode barcode tanpa nama otomatis dipisahkan agar bisa dicari
              detailnya via Google/Web.
            </p>
          </div>

          <div>
            <label htmlFor="mc-csv-text" className="block font-semibold text-stone-700 mb-1">
              Atau Tempel Data CSV Langsung
            </label>
            <textarea
              id="mc-csv-text"
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                if (importError) setImportError(null);
              }}
              placeholder={`barcode,nama,kategori,jenis,merek,varian,ukuran,satuan\n8996001321188,Kopiko Coffee Candy 5 gram,Makanan Ringan,Permen,Kopiko,Coffee Candy,5 gram,pcs`}
              className="w-full p-3 font-mono text-[11px] border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="pt-2 border-t border-stone-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setImportOpen(false);
                setImportError(null);
              }}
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
              <span>{importing ? 'Menyinkronkan...' : 'Impor & Kelompokkan'}</span>
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
