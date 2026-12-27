import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  classifyInventoryMovementSpeed,
  resolveProductStockSplit,
  type InventorySpeedClass,
} from '../../lib/inventory/warehouse-fmi-engine';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { ModalShell } from '../ui/ModalShell';
import { SearchableSelect } from '../ui/SearchableSelect';
import type { Product } from '../../types/domain';

export type WarehouseProSubTab = 'GUDANG_RAK' | 'FMI_SMI_DMI' | 'OPNAME';

interface WarehouseProPanelProps {
  activeSubTab: WarehouseProSubTab;
  onChangeSubTab: (tab: WarehouseProSubTab) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  renderOpnameContent: () => React.ReactNode;
}

export function WarehouseProPanel({
  activeSubTab,
  onChangeSubTab,
  onNotify,
  renderOpnameContent,
}: WarehouseProPanelProps) {
  const { activeWorkspace, transferProductShelfWarehouse, navigate } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [speedFilter, setSpeedFilter] = useState<'ALL' | InventorySpeedClass>('ALL');
  const [lookbackDays, setLookbackDays] = useState<number>(30);

  // Transfer Gudang <-> Rak modal state
  const [transferTarget, setTransferTarget] = useState<Product | null>(null);
  const [transferDirection, setTransferDirection] = useState<'TO_SHELF' | 'TO_WAREHOUSE'>('TO_SHELF');
  const [transferQty, setTransferQty] = useState('5');
  const [transferNotes, setTransferNotes] = useState('');

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of activeWorkspace.categories ?? []) {
      map.set(c.id, c.name);
    }
    return map;
  }, [activeWorkspace.categories]);

  const trackedProducts = useMemo(
    () =>
      activeWorkspace.products.filter(
        (p) => p.itemType !== 'SERVICE_FREELANCE'
      ),
    [activeWorkspace.products]
  );

  const categoryOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of trackedProducts) {
      if (!p.categoryId) continue;
      const label = categoryNameById.get(p.categoryId) || p.categoryId;
      seen.set(p.categoryId, label);
    }
    return Array.from(seen.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id-ID'));
  }, [trackedProducts, categoryNameById]);

  const splitRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trackedProducts
      .filter((p) => {
        if (categoryFilter && p.categoryId !== categoryFilter) return false;
        if (!q) return true;
        const catLabel = p.categoryId ? categoryNameById.get(p.categoryId) || '' : '';
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          catLabel.toLowerCase().includes(q)
        );
      })
      .map((product) => {
        const split = resolveProductStockSplit(product);
        const valueDec = new Decimal(split.totalQty).times(new Decimal(product.costPriceAvg || '0'));
        return {
          product,
          categoryName: product.categoryId ? categoryNameById.get(product.categoryId) || '' : '',
          split,
          stockValue: valueDec.toFixed(4),
        };
      });
  }, [trackedProducts, searchQuery, categoryFilter, categoryNameById]);

  const warehouseSummary = useMemo(() => {
    let totalWarehouse = new Decimal(0);
    let totalShelf = new Decimal(0);
    let totalValue = new Decimal(0);
    let needRefillCount = 0;

    for (const prod of trackedProducts) {
      const split = resolveProductStockSplit(prod);
      totalWarehouse = totalWarehouse.plus(new Decimal(split.warehouseQty));
      totalShelf = totalShelf.plus(new Decimal(split.shelfQty));
      totalValue = totalValue.plus(
        new Decimal(split.totalQty).times(new Decimal(prod.costPriceAvg || '0'))
      );
      if (split.needsShelfRefill) needRefillCount += 1;
    }

    return {
      totalWarehouse: totalWarehouse.toDecimalPlaces(1).toString(),
      totalShelf: totalShelf.toDecimalPlaces(1).toString(),
      totalValue: totalValue.toFixed(4),
      needRefillCount,
    };
  }, [trackedProducts]);

  const speedSummary = useMemo(
    () =>
      classifyInventoryMovementSpeed({
        products: activeWorkspace.products,
        orders: activeWorkspace.orders,
        lookbackDays,
      }),
    [activeWorkspace.products, activeWorkspace.orders, lookbackDays]
  );

  const filteredSpeedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return speedSummary.items.filter((it) => {
      if (speedFilter !== 'ALL' && it.classification !== speedFilter) return false;
      if (categoryFilter) {
        const prod = trackedProducts.find((p) => p.id === it.productId);
        if (prod && prod.categoryId !== categoryFilter) return false;
      }
      if (!q) return true;
      return it.name.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q);
    });
  }, [speedSummary.items, speedFilter, categoryFilter, searchQuery, trackedProducts]);

  const openTransferModal = (prod: Product, defaultDir: 'TO_SHELF' | 'TO_WAREHOUSE') => {
    const split = resolveProductStockSplit(prod);
    const available = defaultDir === 'TO_SHELF' ? new Decimal(split.warehouseQty) : new Decimal(split.shelfQty);
    const suggested = available.gte(5) ? '5' : available.gt(0) ? available.toDecimalPlaces(1).toString() : '1';
    setTransferTarget(prod);
    setTransferDirection(defaultDir);
    setTransferQty(suggested);
    setTransferNotes('');
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget) return;
    try {
      transferProductShelfWarehouse({
        productId: transferTarget.id,
        qty: transferQty,
        direction: transferDirection,
        notes: transferNotes,
      });
      const dirText =
        transferDirection === 'TO_SHELF' ? 'Gudang ke Rak Pajangan' : 'Rak Pajangan ke Gudang';
      onNotify(
        'success',
        `Berhasil memindahkan ${transferQty} ${transferTarget.unit} "${transferTarget.name}" dari ${dirText}.`
      );
      setTransferTarget(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memindahkan stok.');
    }
  };

  return (
    <div className="space-y-5" data-testid="warehouse-pro-panel">
      {/* Focused Warehouse bar + direct links to dedicated Opname & FMI pages (no duplicate tabs) */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="tab-warehouse-split"
            onClick={() => onChangeSubTab('GUDANG_RAK')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white"
          >
            <Boxes className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Stok Gudang &amp; Rak</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="link-warehouse-fmi"
            onClick={() => navigate('/reports/fmi-smi-dmi')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors"
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            <span>Barang Laris &amp; Mengendap</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-stone-400" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            data-testid="link-warehouse-opname"
            onClick={() => navigate('/stock-opname')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            <span>Stok Opname (Cek Fisik)</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-stone-400" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* TAB A: STOK GUDANG & RAK */}
      {activeSubTab === 'GUDANG_RAK' && (
        <div className="space-y-4">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
            <div className="bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Sisa Stok Gudang
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-stone-900">
                {warehouseSummary.totalWarehouse}
              </p>
              <p className="mt-0.5 text-xs text-stone-500">Cadangan siap isi rak</p>
            </div>
            <div className="bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                Stok di Rak Pajangan
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
                {warehouseSummary.totalShelf}
              </p>
              <p className="mt-0.5 text-xs text-stone-500">Siap dijual di kasir</p>
            </div>
            <div className="bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                Rak Perlu Diisi
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700">
                {warehouseSummary.needRefillCount}
              </p>
              <p className="mt-0.5 text-xs text-stone-500">Ada stok di gudang</p>
            </div>
            <div className="bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Total Nilai Stok (Modal)
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                {formatRupiah(warehouseSummary.totalValue)}
              </p>
              <p className="mt-0.5 text-xs text-stone-500">{trackedProducts.length} barang aktif</p>
            </div>
          </div>

          {/* Search & Optional Filter Toolbar */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-stone-900">
                  Pantau Sisa Stok Gudang &amp; Stok di Rak
                </h2>
                <p className="text-xs text-stone-500">
                  Penjualan kasir otomatis memotong stok rak terlebih dahulu; belanja stok masuk ke gudang.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-56">
                  <Search
                    className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama barang atau SKU..."
                    className="w-full pl-8 pr-3 py-2 text-xs border border-stone-300 rounded-lg bg-white text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="w-full sm:w-48">
                  <SearchableSelect
                    value={categoryFilter}
                    onChange={setCategoryFilter}
                    options={categoryOptions}
                    placeholder="Semua Kategori (Opsional)"
                    searchPlaceholder="Cari kategori..."
                    ariaLabel="Filter kategori produk"
                  />
                </div>
              </div>
            </div>

            {splitRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-stone-500">
                Belum ada barang yang cocok dengan filter pencarian.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500">
                      <th className="px-4 py-3">Barang</th>
                      <th className="px-4 py-3 text-right">Sisa di Gudang</th>
                      <th className="px-4 py-3 text-right">Stok di Rak</th>
                      <th className="px-4 py-3 text-right">Total Stok</th>
                      <th className="px-4 py-3 text-right">Nilai Modal</th>
                      <th className="px-4 py-3">Status Rak</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {splitRows.map(({ product, split, stockValue }) => {
                      const whQty = new Decimal(split.warehouseQty).toDecimalPlaces(1).toString();
                      const shQty = new Decimal(split.shelfQty).toDecimalPlaces(1).toString();
                      const totQty = new Decimal(split.totalQty).toDecimalPlaces(1).toString();
                      const catLabel = product.categoryId
                        ? categoryNameById.get(product.categoryId) || ''
                        : '';
                      return (
                        <tr key={product.id} className="hover:bg-stone-50/70">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-stone-900">{product.name}</p>
                            <p className="text-[11px] font-mono text-stone-500">
                              {product.sku}
                              {catLabel ? ` · ${catLabel}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-stone-800">
                            {whQty} <span className="text-[11px] font-normal text-stone-500">{product.unit}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                            {shQty} <span className="text-[11px] font-normal text-stone-500">{product.unit}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700">
                            {totQty} {product.unit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700">
                            {formatRupiah(stockValue)}
                          </td>
                          <td className="px-4 py-3">
                            {split.needsShelfRefill ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                Perlu Isi Rak
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Rak Aman</span>
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              data-testid={`transfer-shelf-${product.id}`}
                              onClick={() =>
                                openTransferModal(
                                  product,
                                  new Decimal(split.warehouseQty).gt(0) ? 'TO_SHELF' : 'TO_WAREHOUSE'
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
                            >
                              <ArrowLeftRight className="w-3 h-3" strokeWidth={1.75} />
                              <span>Pindah Stok</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB B: ANALISIS BARANG FMI / SMI / DMI */}
      {activeSubTab === 'FMI_SMI_DMI' && (
        <div className="space-y-4">
          {/* Plain-Indonesian KPI Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setSpeedFilter(speedFilter === 'FMI' ? 'ALL' : 'FMI')}
              className={`text-left rounded-xl border p-4 transition-colors ${
                speedFilter === 'FMI'
                  ? 'border-emerald-600 bg-emerald-50/60'
                  : 'border-stone-200 bg-white hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-800">
                  FMI · Cepat Laku
                </span>
                <span className="font-mono text-lg font-bold tabular-nums text-emerald-700">
                  {speedSummary.fmiCount} barang
                </span>
              </div>
              <p className="mt-1 text-[11px] text-stone-600 leading-relaxed">
                Produk paling laris dalam {lookbackDays} hari terakhir. Pastikan rak selalu terisi.
              </p>
              <p className="mt-2 font-mono text-xs font-semibold tabular-nums text-stone-800">
                Nilai stok: {formatRupiah(speedSummary.fmiStockValue)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSpeedFilter(speedFilter === 'SMI' ? 'ALL' : 'SMI')}
              className={`text-left rounded-xl border p-4 transition-colors ${
                speedFilter === 'SMI'
                  ? 'border-amber-600 bg-amber-50/60'
                  : 'border-stone-200 bg-white hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-800">
                  SMI · Gerak Lambat
                </span>
                <span className="font-mono text-lg font-bold tabular-nums text-amber-700">
                  {speedSummary.smiCount} barang
                </span>
              </div>
              <p className="mt-1 text-[11px] text-stone-600 leading-relaxed">
                Terjual rutin tetapi santai. Atur belanja ulang secukupnya agar modal lancar.
              </p>
              <p className="mt-2 font-mono text-xs font-semibold tabular-nums text-stone-800">
                Nilai stok: {formatRupiah(speedSummary.smiStockValue)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSpeedFilter(speedFilter === 'DMI' ? 'ALL' : 'DMI')}
              className={`text-left rounded-xl border p-4 transition-colors ${
                speedFilter === 'DMI'
                  ? 'border-rose-600 bg-rose-50/60'
                  : 'border-stone-200 bg-white hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-rose-800">
                  DMI · Stok Mati
                </span>
                <span className="font-mono text-lg font-bold tabular-nums text-rose-700">
                  {speedSummary.dmiCount} barang
                </span>
              </div>
              <p className="mt-1 text-[11px] text-stone-600 leading-relaxed">
                Belum terjual selama {lookbackDays} hari. Pertimbangkan diskon cuci gudang atau bundling.
              </p>
              <p className="mt-2 font-mono text-xs font-semibold tabular-nums text-rose-700">
                Modal mengendap: {formatRupiah(speedSummary.dmiStockValue)}
              </p>
            </button>
          </div>

          {/* FMI / SMI / DMI Table */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', 'FMI', 'SMI', 'DMI'] as const).map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setSpeedFilter(cls)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      speedFilter === cls
                        ? 'bg-stone-900 text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    {cls === 'ALL'
                      ? 'Semua Barang'
                      : cls === 'FMI'
                      ? 'FMI (Cepat)'
                      : cls === 'SMI'
                      ? 'SMI (Lambat)'
                      : 'DMI (Stok Mati)'}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={lookbackDays}
                  onChange={(e) => setLookbackDays(Number(e.target.value))}
                  aria-label="Periode analisis FMI SMI DMI"
                  className="px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-lg bg-white text-stone-800"
                >
                  <option value={30}>Periode 30 Hari Terakhir</option>
                  <option value={60}>Periode 60 Hari Terakhir</option>
                  <option value={90}>Periode 90 Hari Terakhir</option>
                </select>
                <div className="relative w-48">
                  <Search
                    className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari produk..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                  />
                </div>
              </div>
            </div>

            {filteredSpeedItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-stone-500">
                Tidak ada barang pada kelompok pergerakan ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500">
                      <th className="px-4 py-3">Barang</th>
                      <th className="px-4 py-3">Kelompok</th>
                      <th className="px-4 py-3 text-right">Terjual ({lookbackDays}h)</th>
                      <th className="px-4 py-3 text-right">Gudang / Rak</th>
                      <th className="px-4 py-3 text-right">Est. Habis</th>
                      <th className="px-4 py-3 text-right">Nilai Modal</th>
                      <th className="px-4 py-3">Saran Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredSpeedItems.map((it) => {
                      const badgeCls =
                        it.classification === 'FMI'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : it.classification === 'SMI'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-rose-50 text-rose-800 border-rose-200';
                      return (
                        <tr key={it.productId} className="hover:bg-stone-50/70">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-stone-900">{it.name}</p>
                            <p className="text-[11px] font-mono text-stone-500">{it.sku}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${badgeCls}`}
                            >
                              {it.classificationLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-stone-900">
                            {new Decimal(it.unitsSold).toDecimalPlaces(1).toString()} {it.unit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700 whitespace-nowrap">
                            {new Decimal(it.warehouseQty).toDecimalPlaces(1).toString()} /{' '}
                            <span className="font-semibold text-emerald-700">
                              {new Decimal(it.shelfQty).toDecimalPlaces(1).toString()}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700 whitespace-nowrap">
                            {it.daysOfStockRemaining === null
                              ? 'Tidak bergerak'
                              : `${it.daysOfStockRemaining} hari`}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-800">
                            {formatRupiah(it.stockValue)}
                          </td>
                          <td className="px-4 py-3 max-w-xs">
                            <p className="text-xs text-stone-600 leading-snug">{it.recommendation}</p>
                            {it.classification === 'DMI' && new Decimal(it.totalQty).gt(0) && (
                              <button
                                type="button"
                                onClick={() => navigate('/promo-crm')}
                                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                              >
                                <Tag className="w-3 h-3" strokeWidth={1.75} />
                                <span>Buat Promo Diskon</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB C: STOK OPNAME */}
      {activeSubTab === 'OPNAME' && renderOpnameContent()}

      {/* Transfer Gudang <-> Rak Modal */}
      <ModalShell
        open={Boolean(transferTarget)}
        onClose={() => setTransferTarget(null)}
        headerId="transfer-shelf-modal-title"
        title={`Pindah Stok Gudang & Rak · ${transferTarget?.name ?? ''}`}
        subtitle="Memindahkan barang antara gudang penyimpanan dan rak pajangan toko tanpa mengubah total nilai modal."
      >
        {transferTarget && (() => {
          const split = resolveProductStockSplit(transferTarget);
          return (
            <form onSubmit={handleTransferSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                <div>
                  <p className="text-stone-500">Sisa di Gudang</p>
                  <p className="font-mono text-base font-bold tabular-nums text-stone-900">
                    {new Decimal(split.warehouseQty).toDecimalPlaces(1).toString()} {transferTarget.unit}
                  </p>
                </div>
                <div>
                  <p className="text-stone-500">Stok di Rak</p>
                  <p className="font-mono text-base font-bold tabular-nums text-emerald-700">
                    {new Decimal(split.shelfQty).toDecimalPlaces(1).toString()} {transferTarget.unit}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Arah Perpindahan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTransferDirection('TO_SHELF')}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg border text-center transition-colors ${
                      transferDirection === 'TO_SHELF'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    Gudang → Rak Toko
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransferDirection('TO_WAREHOUSE')}
                    className={`px-3 py-2 text-xs font-semibold rounded-lg border text-center transition-colors ${
                      transferDirection === 'TO_WAREHOUSE'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    Rak Toko → Gudang
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Jumlah Dipindah ({transferTarget.unit})
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="Contoh: Isi ulang rak depan pagi hari"
                  className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setTransferTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  data-testid="confirm-shelf-transfer-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Simpan Perpindahan</span>
                </button>
              </div>
            </form>
          );
        })()}
      </ModalShell>
    </div>
  );
}
