import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  Barcode,
  Edit3,
  Eye,
  History,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  calculateRecipeFormulationMetrics,
  getVerticalCapabilities,
  isValidProductImageSource,
} from '../../lib/catalog/recipe-bom-utils';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { isWeightDecimalUnit } from '../../lib/pos/barcode-scanner-engine';
import { computePricePer100Gram } from '../../lib/pos/weight-scale-barcode-engine';
import { ShelfBarcodeLabelModal } from '../pos/ShelfBarcodeLabelModal';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { ReceiptPreviewModal } from '../ui/ModalShell';
import type { Product } from '../../types/domain';

interface ProductManagerProps {
  onOpenAddModal: () => void;
  onEditProduct: (product: Product) => void;
  onOpenStockCard?: (product: Product) => void;
  onNotify: (msg: string) => void;
  canManageCatalog?: boolean;
}

export function ProductManager({
  onOpenAddModal,
  onEditProduct,
  onOpenStockCard,
  onNotify,
  canManageCatalog = true,
}: ProductManagerProps) {
  const { activeWorkspace, deleteProduct } = useApp();

  const isCleanRetailCatalog =
    activeWorkspace.tenant.vertical === 'WARUNG_SEMBAKO' ||
    activeWorkspace.tenant.vertical === 'TOKO_RETAIL' ||
    activeWorkspace.tenant.vertical === 'TOKO_BANGUNAN' ||
    activeWorkspace.tenant.vertical === 'TOKO_BUAH_SAYUR' ||
    activeWorkspace.tenant.vertical === 'TOKO_FROZEN_FOOD' ||
    activeWorkspace.tenant.vertical === 'TOKO_DUPA_SEMBAHYANG';

  const verticalCaps = useMemo(
    () => getVerticalCapabilities(activeWorkspace.tenant.vertical),
    [activeWorkspace.tenant.vertical]
  );

  const sellableProducts = useMemo(
    () => activeWorkspace.products.filter((p) => p.itemType !== 'RAW_MATERIAL'),
    [activeWorkspace.products]
  );

  const categoryMap = useMemo(
    () => new Map(activeWorkspace.categories.map((c) => [c.id, c.name])),
    [activeWorkspace.categories]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewReceiptProd, setPreviewReceiptProd] = useState<Product | null>(null);
  const [barcodeModalOpen, setBarcodeModalOpen] = useState(false);
  const [barcodeTargetProdId, setBarcodeTargetProdId] = useState<string | null>(null);

  const openBarcodeModal = (productId: string | null) => {
    setBarcodeTargetProdId(productId);
    setBarcodeModalOpen(true);
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sellableProducts;
    return sellableProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcodeQr.toLowerCase().includes(q) ||
        (p.pluCode ?? '').toLowerCase().includes(q) ||
        (p.brand ?? '').toLowerCase().includes(q) ||
        (p.variant ?? '').toLowerCase().includes(q) ||
        (p.productType ?? '').toLowerCase().includes(q)
    );
  }, [sellableProducts, searchQuery]);

  const columns: DataTableColumn<Product>[] = [
    {
      key: 'product',
      header:
        verticalCaps.defaultSellableItemType === 'RETAIL_GOODS'
          ? 'Barang & Spesifikasi'
          : verticalCaps.defaultSellableItemType === 'MENU_ITEM'
          ? 'Menu & Keterangan'
          : 'Layanan / Produk',
      sortValue: (prod) => prod.name,
      csvHeader: 'Nama Produk',
      csvValue: (prod) => prod.name,
      render: (prod) => {
        const specLine = [prod.productType, prod.brand, prod.variant, prod.sizeLabel]
          .filter(Boolean)
          .join(' · ');
        const hasPhoto = isValidProductImageSource(prod.imageUrl);
        return (
          <div className="flex items-center gap-3 min-w-0">
            {!isCleanRetailCatalog && hasPhoto && (
              <div className="w-10 h-10 rounded-lg border border-stone-200 bg-stone-50 overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={prod.imageUrl}
                  alt={prod.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="font-semibold text-stone-900 dark:text-stone-100 truncate">{prod.name}</p>
                {prod.variantMatrix && prod.variantMatrix.length > 0 && (
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    ({prod.variantMatrix.length} varian)
                  </span>
                )}
                {!prod.isAvailable && (
                  <span className="text-[11px] font-semibold text-rose-600">Nonaktif</span>
                )}
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                {specLine || prod.description || '-'}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'category',
      header: 'Kategori & Kode',
      sortValue: (prod) => (prod.categoryId && categoryMap.get(prod.categoryId)) || 'Umum',
      csvHeader: 'Kategori & Kode',
      csvValue: (prod) =>
        `${(prod.categoryId && categoryMap.get(prod.categoryId)) || 'Umum'} | ${prod.sku}`,
      render: (prod) => (
        <div>
          <p className="font-medium text-stone-800">
            {(prod.categoryId && categoryMap.get(prod.categoryId)) || 'Umum'}
          </p>
          <p className="text-[11px] font-mono tabular-nums text-stone-500">
            {prod.sku} · {prod.unit}
            {prod.pluCode ? ` · PLU ${prod.pluCode}` : ''}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5 font-mono tabular-nums">
            {prod.barcodeQr?.trim()
              ? `Barcode: ${prod.barcodeQr}`
              : 'Barcode Custom Otomatis'}
          </p>
        </div>
      ),
    },
    {
      key: 'stock_bom',
      header: verticalCaps.supportsRawMaterialsAndBom ? 'Stok / Resep' : 'Sisa Stok',
      sortValue: (prod) => Number(prod.stockQty || 0),
      csvHeader: 'Stok',
      csvValue: (prod) => `${new Decimal(prod.stockQty || '0').toFixed(2)} ${prod.unit}`,
      render: (prod) => {
        const linkedRecipes = activeWorkspace.recipes.filter(
          (r) => r.menuProductId === prod.id
        );
        const recipeMetrics =
          prod.itemType === 'MENU_ITEM' && linkedRecipes.length > 0
            ? calculateRecipeFormulationMetrics(
                linkedRecipes.map((r) => ({
                  ingredientProductId: r.ingredientProductId,
                  quantityRequired: r.quantityRequired,
                })),
                activeWorkspace.products,
                1
              )
            : null;
        const stockDec = new Decimal(prod.stockQty || '0');
        const minDec = new Decimal(prod.minStockAlert || '0');
        const isLow = prod.itemType === 'RETAIL_GOODS' && stockDec.lte(minDec);

        return (
          <div className="space-y-1">
            {prod.itemType === 'RETAIL_GOODS' ? (
              <div>
                <p
                  data-testid={`prod-stock-qty-${prod.id}`}
                  className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                    isLow
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-stone-800 dark:text-stone-100'
                  }`}
                >
                  {Number(stockDec.toFixed(2)).toLocaleString('id-ID')} {prod.unit}
                </p>
                {isLow && (
                  <p className="text-[10px] font-medium text-rose-600 dark:text-rose-400">
                    Stok menipis
                  </p>
                )}
              </div>
            ) : recipeMetrics ? (
              <p className="text-emerald-700 font-medium whitespace-nowrap">
                Resep ({linkedRecipes.length} bahan · {recipeMetrics.maxCraftablePortions} porsi)
              </p>
            ) : (
              <span className="text-stone-400">-</span>
            )}
            {prod.purchaseReceiptImageUrl && (
              <button
                type="button"
                onClick={() => setPreviewReceiptProd(prod)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:underline"
              >
                <Eye className="w-3 h-3" strokeWidth={1.75} />
                <span>Lihat Nota</span>
              </button>
            )}
          </div>
        );
      },
    },
    {
      key: 'pricing',
      header: 'Harga Jual & Modal',
      align: 'right',
      sortValue: (prod) => Number(prod.sellingPrice || 0),
      csvHeader: 'Harga Jual (Rp)',
      csvValue: (prod) => new Decimal(prod.sellingPrice || '0').toFixed(2),
      render: (prod) => {
        const sell = new Decimal(prod.sellingPrice || '0');
        const cost = new Decimal(prod.costPriceAvg || '0');
        const profit = sell.minus(cost);
        const per100g =
          prod.unit.trim().toLowerCase() === 'kg'
            ? computePricePer100Gram(prod.sellingPrice)
            : null;
        return (
          <div className="font-mono tabular-nums whitespace-nowrap">
            <p className="font-bold text-stone-900">
              {formatRupiah(sell)}
              {isWeightDecimalUnit(prod.unit) && (
                <span className="text-[11px] font-normal text-stone-500"> /{prod.unit}</span>
              )}
            </p>
            {per100g && (
              <p className="text-[11px] text-emerald-700 font-medium">
                {formatRupiah(per100g)} / 100g
              </p>
            )}
            <p className="text-[11px] text-stone-500">
              Modal {formatRupiah(cost)} ·{' '}
              <span className={profit.gte(0) ? 'text-emerald-700 font-semibold' : 'text-rose-600'}>
                +{formatRupiah(profit)}
              </span>
            </p>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (prod) =>
        canManageCatalog ? (
          <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
            {onOpenStockCard && prod.itemType !== 'SERVICE_FREELANCE' && (
              <button
                type="button"
                data-testid={`prod-stock-card-${prod.id}`}
                onClick={() => onOpenStockCard(prod)}
                title="Kartu Stok & Pergerakan Barang"
                aria-label={`Kartu Stok ${prod.name}`}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 rounded-lg"
              >
                <History className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span className="hidden xl:inline">Kartu Stok</span>
              </button>
            )}
            {prod.itemType !== 'SERVICE_FREELANCE' && (
              <button
                type="button"
                data-testid={`prod-print-label-${prod.id}`}
                onClick={() => openBarcodeModal(prod.id)}
                title="Cetak Barcode (Label Rak / Tag Barang)"
                aria-label={`Cetak Barcode ${prod.name}`}
                className="p-1.5 text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg"
              >
                <Barcode className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
            <button
              type="button"
              onClick={() => onEditProduct(prod)}
              aria-label={`Edit ${prod.name}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
            >
              <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Edit</span>
            </button>
            {confirmDeleteId === prod.id ? (
              <button
                type="button"
                onClick={() => {
                  deleteProduct(prod.id);
                  setConfirmDeleteId(null);
                  onNotify(`Item "${prod.name}" telah dihapus.`);
                }}
                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Ya, Hapus
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(prod.id)}
                aria-label={`Hapus ${prod.name}`}
                className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-stone-400">Hanya Lihat</span>
        ),
    },
  ];

  const hasPrintableItems = sellableProducts.some((p) => p.itemType !== 'SERVICE_FREELANCE');

  return (
    <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
      {/* Toolbar: Search & Barcode Label Button */}
      <div className="p-4 sm:px-5 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <label htmlFor="catalog-product-search" className="sr-only">
            Cari nama, jenis, merek, kode, atau barcode
          </label>
          <input
            id="catalog-product-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, jenis, merek, kode, atau barcode..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
          />
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {hasPrintableItems && (
            <button
              type="button"
              data-testid="catalog-print-shelf-labels-btn"
              onClick={() => openBarcodeModal(null)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Cetak Barcode &amp; Label</span>
            </button>
          )}
          <span className="text-xs font-mono tabular-nums text-stone-500">
            {filteredProducts.length} item
          </span>
        </div>
      </div>

      <DataTable
        data={filteredProducts}
        columns={columns}
        getRowKey={(prod) => prod.id}
        defaultPageSize={10}
        testId="products-datatable"
        emptyState={
          <div className="space-y-3">
            <p className="text-sm text-stone-500">
              {searchQuery.trim()
                ? `Tidak ada item yang cocok dengan "${searchQuery}".`
                : 'Belum ada item katalog terdaftar.'}
            </p>
            {!searchQuery.trim() && canManageCatalog && (
              <button
                type="button"
                onClick={onOpenAddModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Tambah Item Pertama</span>
              </button>
            )}
          </div>
        }
      />

      <ReceiptPreviewModal
        receipt={
          previewReceiptProd?.purchaseReceiptImageUrl
            ? {
                imageUrl: previewReceiptProd.purchaseReceiptImageUrl,
                title: previewReceiptProd.name,
                receiptNumber: previewReceiptProd.purchaseReceiptNumber,
                supplierName: previewReceiptProd.supplierName,
              }
            : null
        }
        onClose={() => setPreviewReceiptProd(null)}
      />

      {hasPrintableItems && (
        <ShelfBarcodeLabelModal
          open={barcodeModalOpen}
          onClose={() => setBarcodeModalOpen(false)}
          tenantName={activeWorkspace.tenant.name}
          products={sellableProducts}
          categories={activeWorkspace.categories}
          initialProductId={barcodeTargetProdId}
        />
      )}
    </section>
  );
}
