import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  Download,
  Percent,
  Plus,
  Upload,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { AddEditItemModal } from '../components/catalog/AddEditItemModal';
import { ProductManager } from '../components/catalog/ProductManager';
import { RecipeBomManager } from '../components/catalog/RecipeBomManager';
import { RawMaterialStockManager } from '../components/catalog/RawMaterialStockManager';
import { SellingPriceSimulator } from '../components/catalog/SellingPriceSimulator';
import { TaxonomyManager } from '../components/catalog/TaxonomyManager';
import { StockCardModal } from '../components/catalog/StockCardModal';
import { ExcelImportModal } from '../components/catalog/ExcelImportModal';
import { ShoppingNotePanel } from '../components/inventory/ShoppingNotePanel';
import { ModalShell } from '../components/ui/ModalShell';
import type { ParsedExcelCatalogRow } from '../lib/catalog/excel-catalog-engine';
import { useApp } from '../context/AppContext';
import { canUsePricingSimulator } from '../lib/catalog/pricing-simulator';
import { getVerticalCapabilities } from '../lib/catalog/recipe-bom-utils';
import {
  computeBulkRepricingPreview,
  type BulkRepriceMode,
} from '../lib/analytics/owner-insights-engine';
import { formatRupiah } from '../lib/pos/checkout-service';
import { downloadExcelWorkbook } from '../lib/export/excel-spreadsheet';
import { hasStaffPermission } from '../lib/rbac/staff-rbac';
import type { Product, RecipeTemplate } from '../types/domain';

export type CatalogSectionId =
  | 'PRODUCTS'
  | 'CATEGORIES'
  | 'STOCK_RAW'
  | 'BOM_RECIPES'
  | 'RESTOCK_FAST';

export function CatalogInventoryPage({
  activeSection = 'PRODUCTS',
}: {
  activeSection?: CatalogSectionId;
}) {
  const { activeWorkspace, session, navigate, addProduct, addCategory, updateProduct } = useApp();

  const verticalCaps = useMemo(
    () => getVerticalCapabilities(activeWorkspace.tenant.vertical),
    [activeWorkspace.tenant.vertical]
  );

  const canManageCatalog = hasStaffPermission(session, 'CATALOG_MANAGE');
  const hasPricingSim = canUsePricingSimulator(
    activeWorkspace.tenant.subscriptionPlan,
    activeWorkspace.tenant.activeAddOns
  );

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [preselectedTemplate, setPreselectedTemplate] = useState<RecipeTemplate | null>(null);
  const [pricingSimOpen, setPricingSimOpen] = useState(false);
  const [simHpp, setSimHpp] = useState('20000');
  const [simSellingPrice, setSimSellingPrice] = useState('28000');
  const [stockCardProduct, setStockCardProduct] = useState<Product | null>(null);
  const [excelImportOpen, setExcelImportOpen] = useState(false);

  // Bulk Repricing Modal State (Available for all catalog managers)
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkCategoryId, setBulkCategoryId] = useState<string>('ALL');
  const [bulkMode, setBulkMode] = useState<BulkRepriceMode>('MARKUP_FROM_HPP');
  const [bulkValue, setBulkValue] = useState<string>('20');
  const [bulkRounding, setBulkRounding] = useState<0 | 100 | 500 | 1000>(500);

  const bulkPreviewRows = useMemo(
    () =>
      bulkModalOpen
        ? computeBulkRepricingPreview(activeWorkspace.products, activeWorkspace.categories, {
            categoryIdFilter: bulkCategoryId,
            mode: bulkMode,
            value: bulkValue,
            roundingStep: bulkRounding,
          })
        : [],
    [
      bulkModalOpen,
      activeWorkspace.products,
      activeWorkspace.categories,
      bulkCategoryId,
      bulkMode,
      bulkValue,
      bulkRounding,
    ]
  );

  const flashNotice = (msg: string) => {
    setErrorMsg(null);
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 5000);
  };

  const flashError = (msg: string) => {
    setNotice(null);
    setErrorMsg(msg);
  };

  const openAddNewItemModal = () => {
    setEditingProduct(null);
    setPreselectedTemplate(null);
    setItemModalOpen(true);
  };

  const openEditItemModal = (prod: Product) => {
    setPreselectedTemplate(null);
    setEditingProduct(prod);
    setItemModalOpen(true);
  };

  const handleCreateMenuFromTemplate = (tpl: RecipeTemplate) => {
    setEditingProduct(null);
    setPreselectedTemplate(tpl);
    setItemModalOpen(true);
  };

  const handleApplyBulkReprice = () => {
    if (bulkPreviewRows.length === 0) return;
    let updatedCount = 0;
    for (const row of bulkPreviewRows) {
      if (row.newPrice !== row.currentPrice) {
        updateProduct(row.productId, { sellingPrice: row.newPrice });
        updatedCount += 1;
      }
    }
    setBulkModalOpen(false);
    flashNotice(
      updatedCount > 0
        ? `Harga jual ${updatedCount} produk berhasil diperbarui secara massal.`
        : 'Tidak ada perubahan harga yang perlu disimpan.'
    );
  };

  const handleExportCatalogExcel = () => {
    const safeSlug = activeWorkspace.tenant.slug || 'katalog';
    const catMap = new Map(activeWorkspace.categories.map((c) => [c.id, c.name]));
    downloadExcelWorkbook(`katalog-${safeSlug}.xls`, [
      {
        name: 'Daftar Katalog',
        headers: [
          'SKU',
          'Barcode / PLU',
          'Nama Barang',
          'Kategori',
          'Satuan',
          'Harga Modal (Rp)',
          'Harga Jual (Rp)',
          'Stok',
          'Stok Minimum',
        ],
        rows: activeWorkspace.products.map((p) => [
          p.sku,
          p.barcodeQr || p.pluCode || '-',
          p.name,
          (p.categoryId && catMap.get(p.categoryId)) || 'Umum',
          p.unit,
          Number(p.costPriceAvg || '0'),
          Number(p.sellingPrice || '0'),
          Number(p.stockQty || '0'),
          Number(p.minStockAlert || '0'),
        ]),
      },
    ]);
    flashNotice(`Daftar ${activeWorkspace.products.length} item berhasil diekspor ke file Excel.`);
  };

  const handleConfirmExcelImport = (rows: ParsedExcelCatalogRow[], filename: string) => {
    const defaultItemType: Product['itemType'] =
      activeWorkspace.tenant.vertical === 'FREELANCE'
        ? 'SERVICE_FREELANCE'
        : verticalCaps.supportsRawMaterialsAndBom
        ? 'MENU_ITEM'
        : 'RETAIL_GOODS';

    const categoryMap = new Map<string, string>();
    for (const cat of activeWorkspace.categories) {
      categoryMap.set(cat.name.trim().toLowerCase(), cat.id);
    }

    let importedCount = 0;
    for (const row of rows) {
      let categoryId: string | null = activeWorkspace.categories[0]?.id ?? null;
      if (row.categoryName) {
        const key = row.categoryName.trim().toLowerCase();
        const existingCatId = categoryMap.get(key);
        if (existingCatId) {
          categoryId = existingCatId;
        } else {
          const created = addCategory(row.categoryName.trim());
          categoryMap.set(key, created.id);
          categoryId = created.id;
        }
      }
      addProduct({
        categoryId,
        sku: row.sku,
        barcodeQr: row.barcodeQr,
        name: row.name,
        description: 'Diimpor dari file Excel katalog.',
        itemType: defaultItemType,
        unit: row.unit,
        sellingPrice: row.sellingPrice,
        costPriceAvg: row.costPriceAvg,
        stockQty: row.stockQty,
        minStockAlert: row.minStockAlert,
        expiryDate: row.expiryDate || undefined,
        isLuxuryGoods: false,
        isTaxExempt: false,
        isAvailable: true,
        customAttributes: {},
      });
      importedCount += 1;
    }
    flashNotice(`${importedCount} barang berhasil diimpor dari "${filename}".`);
  };

  const headerMeta = useMemo(() => {
    switch (activeSection) {
      case 'CATEGORIES':
        return {
          title: 'Kategori, Jenis, Merek & Ukuran',
          subtitle: 'Atur pengelompokan barang agar pencarian dan input produk lebih cepat.',
        };
      case 'STOCK_RAW':
        return {
          title: 'Bahan Baku & Stok Dapur',
          subtitle: 'Catat stok bahan mentah dan modal beli rata-rata untuk dipakai pada resep.',
        };
      case 'BOM_RECIPES':
        return {
          title: 'Resep & Takaran Bahan',
          subtitle: 'Atur takaran bahan per porsi agar modal dan pemotongan stok terhitung otomatis.',
        };
      case 'RESTOCK_FAST':
        return {
          title: verticalCaps.supportsRawMaterialsAndBom
            ? 'Belanja Bahan Cepat'
            : 'Kulakan Barang Cepat',
          subtitle: 'Catat belanja langsung dari pasar atau agen, otomatis memperbarui stok dan pembukuan.',
        };
      case 'PRODUCTS':
      default:
        return {
          title: verticalCaps.catalogTitle,
          subtitle: verticalCaps.catalogSubtitle,
        };
    }
  }, [activeSection, verticalCaps]);

  return (
    <AppShell
      title={headerMeta.title}
      subtitle={headerMeta.subtitle}
      primaryAction={
        activeSection === 'PRODUCTS' && canManageCatalog ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              data-testid="bulk-reprice-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Percent className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Ubah Harga Massal</span>
            </button>
            <button
              type="button"
              onClick={openAddNewItemModal}
              data-testid="navbar-add-item-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>
                {verticalCaps.defaultSellableItemType === 'RETAIL_GOODS'
                  ? 'Tambah Barang'
                  : verticalCaps.defaultSellableItemType === 'MENU_ITEM'
                  ? 'Tambah Menu'
                  : 'Tambah Layanan'}
              </span>
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-6" data-testid={`catalog-section-${activeSection.toLowerCase()}`}>
        {notice && (
          <div
            role="status"
            className="flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-medium text-rose-900 bg-rose-50 border border-rose-200 rounded-xl"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Dedicated View 1: Master Produk / Menu / Layanan */}
        {activeSection === 'PRODUCTS' && (
          <div className="space-y-4">
            {canManageCatalog && (
              <div
                data-testid="catalog-csv-toolbar"
                className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Kelola Data Katalog
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Impor/ekspor Excel atau hitung simulasi harga jual. Untuk koreksi stok fisik, gunakan menu Stok Opname.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="cat-open-excel-import-btn"
                    onClick={() => setExcelImportOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 rounded-lg whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                    <span>Impor Excel</span>
                  </button>
                  <button
                    type="button"
                    data-testid="catalog-excel-export-btn"
                    onClick={handleExportCatalogExcel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                    <span>Ekspor Excel</span>
                  </button>
                  {hasPricingSim && (
                    <button
                      type="button"
                      onClick={() => setPricingSimOpen(true)}
                      data-testid="navbar-pricing-sim-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 hover:bg-stone-50 border border-stone-200 dark:border-stone-700 rounded-lg whitespace-nowrap"
                    >
                      <Calculator className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                      <span>Simulasi Harga</span>
                    </button>
                  )}
                </div>
              </div>
            )}
            <ProductManager
              onOpenAddModal={openAddNewItemModal}
              onEditProduct={openEditItemModal}
              onOpenStockCard={(prod) => setStockCardProduct(prod)}
              onNotify={flashNotice}
              canManageCatalog={canManageCatalog}
            />
          </div>
        )}

        {/* Dedicated View 2: Kategori, Merek & Satuan */}
        {activeSection === 'CATEGORIES' && (
          <TaxonomyManager
            categoryTabLabel={verticalCaps.categoryTabLabel}
            onNotify={flashNotice}
          />
        )}

        {/* Dedicated View 3: Bahan Mentah Dapur (F&B) */}
        {activeSection === 'STOCK_RAW' && (
          <RawMaterialStockManager
            mode="FB_RAW_MATERIALS"
            onNotify={flashNotice}
            onError={flashError}
          />
        )}

        {/* Dedicated View 4: Kulakan Cepat / Belanja Tunai + Daftar Catatan Belanja Siap Cetak */}
        {activeSection === 'RESTOCK_FAST' && (
          <div className="space-y-6">
            <ShoppingNotePanel onNotify={flashNotice} />
            <RawMaterialStockManager
              mode={verticalCaps.supportsRawMaterialsAndBom ? 'FB_RAW_MATERIALS' : 'RETAIL_PROCUREMENT'}
              onNotify={flashNotice}
              onError={flashError}
            />
          </div>
        )}

        {/* Dedicated View 5: Resep BOM & HPP */}
        {activeSection === 'BOM_RECIPES' && verticalCaps.supportsRawMaterialsAndBom && (
          <RecipeBomManager
            onNotify={flashNotice}
            onError={flashError}
            onCreateMenuFromTemplate={handleCreateMenuFromTemplate}
            onGoToRawMaterials={() => navigate('/catalog/raw-materials')}
          />
        )}
      </div>

      {/* Add / Edit Item Modal */}
      <AddEditItemModal
        open={itemModalOpen}
        editingProduct={editingProduct}
        preselectedTemplate={preselectedTemplate}
        onClose={() => {
          setItemModalOpen(false);
          setEditingProduct(null);
          setPreselectedTemplate(null);
        }}
        onSwitchToEditProduct={(existing) => {
          setPreselectedTemplate(null);
          setEditingProduct(existing);
        }}
        onNotify={flashNotice}
        onError={flashError}
        onGoToBomTab={
          verticalCaps.supportsRawMaterialsAndBom
            ? () => navigate('/catalog/recipes')
            : undefined
        }
        onGoToCategoriesTab={() => navigate('/catalog/taxonomy')}
      />

      {/* Standalone Quick Selling Price & Anti-Minus Simulator Modal (Only when unlocked) */}
      {hasPricingSim && (
        <ModalShell
          open={pricingSimOpen}
          onClose={() => setPricingSimOpen(false)}
          headerId="pricing-simulator-modal-title"
          title="Simulasi Harga Jual & Untung Bersih"
          subtitle="Hitung harga jual aman berdasarkan modal, biaya usaha, dan potongan QRIS."
          maxWidthClass="max-w-2xl"
        >
          <div className="p-6 space-y-4">
            <SellingPriceSimulator
              planCode={activeWorkspace.tenant.subscriptionPlan}
              activeAddOns={activeWorkspace.tenant.activeAddOns}
              vertical={activeWorkspace.tenant.vertical}
              isPkp={activeWorkspace.tenant.isPkp}
              costPrice={simHpp}
              currentSellingPrice={simSellingPrice}
              allowEditCostPrice
              onCostPriceChange={setSimHpp}
              onApplySellingPrice={(recommended) => {
                setSimSellingPrice(recommended);
                flashNotice(
                  `Hasil simulasi harga jual aman: Rp${Number(recommended).toLocaleString('id-ID')}.`
                );
              }}
              onUpgradePlan={() => {
                setPricingSimOpen(false);
                navigate('/subscription');
              }}
            />
          </div>
        </ModalShell>
      )}

      {/* Stock Card Ledger Modal (A1) */}
      <StockCardModal
        open={Boolean(stockCardProduct)}
        onClose={() => setStockCardProduct(null)}
        product={stockCardProduct}
        movements={activeWorkspace.inventoryMovements}
        tenantName={activeWorkspace.tenant.name}
      />

      {/* Native Excel (.xlsx) Import Modal (A5) */}
      <ExcelImportModal
        open={excelImportOpen}
        onClose={() => setExcelImportOpen(false)}
        onConfirmImport={handleConfirmExcelImport}
      />

      {/* Bulk Repricing Modal (Unlocked for all catalog managers - A5) */}
      {canManageCatalog && (
        <ModalShell
          open={bulkModalOpen}
          onClose={() => setBulkModalOpen(false)}
          headerId="bulk-reprice-modal-header"
          testId="bulk-reprice-modal"
          title="Ubah Harga Jual Massal"
          subtitle="Sesuaikan harga banyak barang sekaligus berdasarkan persen modal atau nominal Rupiah."
          maxWidthClass="max-w-3xl"
          footer={
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-stone-500">
                Menampilkan pratinjau {bulkPreviewRows.length} produk sebelum disimpan.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-stone-700 border border-stone-200 hover:bg-stone-50 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={bulkPreviewRows.length === 0}
                  onClick={handleApplyBulkReprice}
                  data-testid="bulk-reprice-apply-btn"
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-lg"
                >
                  Terapkan ke {bulkPreviewRows.length} Produk
                </button>
              </div>
            </div>
          }
        >
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Kategori</label>
                <select
                  value={bulkCategoryId}
                  onChange={(e) => setBulkCategoryId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                >
                  <option value="ALL">Semua Kategori</option>
                  {activeWorkspace.categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Cara Hitung</label>
                <select
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value as BulkRepriceMode)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                >
                  <option value="MARKUP_FROM_HPP">Naikkan % dari Modal</option>
                  <option value="PCT_CURRENT_PRICE">Ubah % dari Harga Kini</option>
                  <option value="ADD_FIXED_RP">Tambah / Kurang Rp</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  {bulkMode === 'ADD_FIXED_RP' ? 'Nominal (Rp)' : 'Persentase (%)'}
                </label>
                <input
                  type="number"
                  step={bulkMode === 'ADD_FIXED_RP' ? '500' : '1'}
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-stone-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Pembulatan</label>
                <select
                  value={bulkRounding}
                  onChange={(e) =>
                    setBulkRounding(Number(e.target.value) as 0 | 100 | 500 | 1000)
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                >
                  <option value={0}>Tanpa pembulatan</option>
                  <option value={100}>Rp100</option>
                  <option value={500}>Rp500</option>
                  <option value={1000}>Rp1.000</option>
                </select>
              </div>
            </div>

            <div className="border border-stone-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Produk</th>
                    <th className="py-2 px-3 text-right">Modal</th>
                    <th className="py-2 px-3 text-right">Harga Lama</th>
                    <th className="py-2 px-3 text-right">Harga Baru</th>
                    <th className="py-2 px-3 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {bulkPreviewRows.map((row) => (
                    <tr key={row.productId}>
                      <td className="py-2 px-3">
                        <p className="font-medium text-stone-900">{row.name}</p>
                        <p className="text-[11px] text-stone-500">{row.categoryName}</p>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-600">
                        {formatRupiah(row.costPrice)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-600">
                        {formatRupiah(row.currentPrice)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatRupiah(row.newPrice)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-700">
                        {row.marginPctAfter}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </ModalShell>
      )}
    </AppShell>
  );
}
