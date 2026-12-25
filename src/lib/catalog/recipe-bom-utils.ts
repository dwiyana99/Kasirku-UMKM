import Decimal from 'decimal.js';
import type {
  AppSession,
  BusinessVertical,
  ItemType,
  ManagedCustomerAccount,
  Product,
  ProductRecipe,
  RecipeTemplate,
  RecipeTemplateIngredient,
  TenantWorkspaceData,
} from '../../types/domain.ts';

export interface VerticalCapabilityConfig {
  vertical: BusinessVertical;
  catalogNavLabel: string;
  catalogTitle: string;
  catalogSubtitle: string;
  supportsRawMaterialsAndBom: boolean;
  supportsQrTablesAndKitchen: boolean;
  supportsStockProcurement: boolean;
  supportsKostManagement: boolean;
  supportsAgroManagement: boolean;
  defaultSellableItemType: ItemType;
  allowedSellableItemTypes: ItemType[];
  sellableTabLabel: string;
  stockTabLabel: string;
  categoryTabLabel: string;
}

export function getVerticalCapabilities(vertical: BusinessVertical): VerticalCapabilityConfig {
  switch (vertical) {
    case 'WARUNG_SEMBAKO':
      return {
        vertical,
        catalogNavLabel: 'Barang, Stok & Kulakan',
        catalogTitle: 'Daftar Barang Warung Sembako',
        catalogSubtitle:
          'Atur barang dagangan, harga eceran & grosir, sisa stok, dan catatan kulakan.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS'],
        sellableTabLabel: 'Daftar Barang & Harga',
        stockTabLabel: 'Kulakan & Stok Opname',
        categoryTabLabel: 'Kategori Barang',
      };
    case 'FREELANCE':
      return {
        vertical,
        catalogNavLabel: 'Layanan & Paket Jasa',
        catalogTitle: 'Daftar Layanan & Paket Jasa',
        catalogSubtitle: 'Atur jenis layanan, paket proyek, dan tarif jasa Anda.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: false,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE', 'RETAIL_GOODS'],
        sellableTabLabel: 'Daftar Layanan & Tarif',
        stockTabLabel: 'Produk Pendukung',
        categoryTabLabel: 'Kategori Layanan',
      };
    case 'KOST_KONTRAKAN':
      return {
        vertical,
        catalogNavLabel: 'Layanan & Fasilitas Kost',
        catalogTitle: 'Fasilitas & Biaya Tambahan Kost',
        catalogSubtitle: 'Atur tarif layanan tambahan seperti laundry, parkir, atau utilitas kamar.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: false,
        supportsKostManagement: true,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE'],
        sellableTabLabel: 'Layanan Tambahan Kost',
        stockTabLabel: 'Perlengkapan Kamar',
        categoryTabLabel: 'Kategori Fasilitas',
      };
    case 'PETERNAKAN_PERTANIAN':
      return {
        vertical,
        catalogNavLabel: 'Pakan, Bibit & Hasil Panen',
        catalogTitle: 'Stok Pakan, Bibit & Hasil Panen',
        catalogSubtitle: 'Catat stok pakan, bibit, pupuk, obat ternak, serta hasil panen siap jual.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: true,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS', 'RAW_MATERIAL'],
        sellableTabLabel: 'Hasil Panen & Produk Jual',
        stockTabLabel: 'Stok Pakan, Bibit & Pupuk',
        categoryTabLabel: 'Kategori Agro',
      };
    case 'TOKO_RETAIL':
      return {
        vertical,
        catalogNavLabel: 'Barang, Merek & Stok',
        catalogTitle: 'Katalog Barang Retail & Minimarket',
        catalogSubtitle:
          'Kelola barang harian, merek, ukuran kemasan, barcode, harga grosir, dan stok rak.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS'],
        sellableTabLabel: 'Daftar Barang & Harga',
        stockTabLabel: 'Kulakan & Stok Opname',
        categoryTabLabel: 'Kategori Barang',
      };
    case 'TOKO_FASHION':
      return {
        vertical,
        catalogNavLabel: 'Pakaian, Sepatu & Stok',
        catalogTitle: 'Katalog Fashion, Ukuran & Warna',
        catalogSubtitle: 'Atur stok pakaian, sepatu, hijab, dan aksesoris berdasarkan ukuran dan warna.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS'],
        sellableTabLabel: 'Daftar Produk & Ukuran',
        stockTabLabel: 'Restock & Stok Opname',
        categoryTabLabel: 'Kategori Fashion',
      };
    case 'TOKO_BANGUNAN':
      return {
        vertical,
        catalogNavLabel: 'Material & Stok Gudang',
        catalogTitle: 'Katalog Material Bangunan',
        catalogSubtitle:
          'Atur semen, pasir, besi, keramik, dan cat dengan harga eceran maupun grosir proyek.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS'],
        sellableTabLabel: 'Daftar Material & Harga',
        stockTabLabel: 'Restock & Stok Gudang',
        categoryTabLabel: 'Kategori Material',
      };
    case 'TOKO_BUAH_SAYUR':
      return {
        vertical,
        catalogNavLabel: 'Buah, Sayur & Stok',
        catalogTitle: 'Katalog Buah & Sayuran Segar',
        catalogSubtitle:
          'Atur buah lokal, buah impor, sayuran ikat, bumbu dapur, dan parcel tanpa kewajiban barcode. Dukung satuan kg, ons, ikat, dan paket.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS'],
        sellableTabLabel: 'Daftar Buah & Sayur',
        stockTabLabel: 'Belanja Pasar & Stok',
        categoryTabLabel: 'Kategori & Satuan Timbang',
      };
    case 'TOKO_DUPA_SEMBAHYANG':
      return {
        vertical,
        catalogNavLabel: 'Dupa, Canang & Alat Altar',
        catalogTitle: 'Katalog Dupa & Alat Persembahyangan',
        catalogSubtitle:
          'Atur dupa aromaterapi, bunga & canang, bokor, keben, sokasi, kain wastra, dan paket hari raya tanpa kewajiban barcode.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS'],
        sellableTabLabel: 'Daftar Dupa & Alat',
        stockTabLabel: 'Belanja Pengrajin & Stok',
        categoryTabLabel: 'Kategori & Satuan',
      };
    case 'TOKO_FROZEN_FOOD':
      return {
        vertical,
        catalogNavLabel: 'Produk Frozen Food & Saos',
        catalogTitle: 'Katalog Frozen Food, Daging & Saos',
        catalogSubtitle:
          'Kelola produk pabrikan ber-barcode (nugget, sosis, saos, mayones) sekaligus produk repack/curah tanpa barcode (dimsum homemade, daging slice, bakso timbang).',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS'],
        sellableTabLabel: 'Daftar Produk Beku & Saos',
        stockTabLabel: 'Stok Freezer & Kulakan',
        categoryTabLabel: 'Kategori & Satuan',
      };
    case 'MANUFAKTUR_KECIL':
      return {
        vertical,
        catalogNavLabel: 'Bahan Baku, Resep & Produk Jadi',
        catalogTitle: 'Bahan Baku, Takaran & Produk Jadi',
        catalogSubtitle: 'Catat stok bahan mentah, takaran bahan per produk, dan daftar barang jadi.',
        supportsRawMaterialsAndBom: true,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS', 'RAW_MATERIAL'],
        sellableTabLabel: 'Produk Jadi Siap Jual',
        stockTabLabel: 'Bahan Baku Produksi',
        categoryTabLabel: 'Kategori Produk',
      };
    case 'BAKERY_CATERING':
      return {
        vertical,
        catalogNavLabel: 'Menu Kue, Bahan & Resep',
        catalogTitle: 'Katalog Kue, Catering & Hampers',
        catalogSubtitle: 'Atur menu siap jual, paket pre-order, bahan dapur, dan takaran resep.',
        supportsRawMaterialsAndBom: true,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'MENU_ITEM',
        allowedSellableItemTypes: ['MENU_ITEM', 'RETAIL_GOODS'],
        sellableTabLabel: 'Kue, Nasi Kotak & Hampers',
        stockTabLabel: 'Bahan Dapur & Kemasan',
        categoryTabLabel: 'Kategori Bakery',
      };
    case 'BARBERSHOP':
      return {
        vertical,
        catalogNavLabel: 'Layanan Cukur & Produk',
        catalogTitle: 'Daftar Layanan Barbershop & Produk',
        catalogSubtitle: 'Atur tarif potong rambut, perawatan pria, dan stok pomade atau haircare.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE', 'RETAIL_GOODS'],
        sellableTabLabel: 'Layanan & Produk Barber',
        stockTabLabel: 'Stok Pomade & Perlengkapan',
        categoryTabLabel: 'Kategori Layanan',
      };
    case 'SALON_KECANTIKAN':
      return {
        vertical,
        catalogNavLabel: 'Perawatan Salon & Produk',
        catalogTitle: 'Daftar Perawatan Salon & Produk',
        catalogSubtitle: 'Atur tarif perawatan rambut, kuku, wajah, serta stok produk salon.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE', 'RETAIL_GOODS'],
        sellableTabLabel: 'Perawatan & Produk Salon',
        stockTabLabel: 'Stok Obat & Produk Salon',
        categoryTabLabel: 'Kategori Perawatan',
      };
    case 'SPA_WELLNESS':
      return {
        vertical,
        catalogNavLabel: 'Paket SPA & Produk',
        catalogTitle: 'Daftar Paket SPA & Aromaterapi',
        catalogSubtitle: 'Atur paket pijat, refleksi, lulur, serta stok minyak dan produk perawatan.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE', 'RETAIL_GOODS'],
        sellableTabLabel: 'Paket SPA & Produk',
        stockTabLabel: 'Stok Minyak & Lulur',
        categoryTabLabel: 'Kategori SPA',
      };
    case 'LAUNDRY':
      return {
        vertical,
        catalogNavLabel: 'Tarif Laundry & Bahan',
        catalogTitle: 'Daftar Tarif Laundry & Bahan',
        catalogSubtitle: 'Atur tarif kiloan, satuan, express, serta stok deterjen, parfum, dan plastik.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE', 'RETAIL_GOODS'],
        sellableTabLabel: 'Tarif Layanan Laundry',
        stockTabLabel: 'Stok Deterjen & Parfum',
        categoryTabLabel: 'Kategori Laundry',
      };
    case 'CUCI_KENDARAAN':
      return {
        vertical,
        catalogNavLabel: 'Paket Cuci & Produk',
        catalogTitle: 'Daftar Paket Cuci Motor & Mobil',
        catalogSubtitle: 'Atur tarif cuci, poles, serta stok sampo salju, semir ban, dan minuman.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE', 'RETAIL_GOODS'],
        sellableTabLabel: 'Paket Cuci & Produk',
        stockTabLabel: 'Stok Sampo & Semir',
        categoryTabLabel: 'Kategori Cuci',
      };
    case 'PET_SHOP':
      return {
        vertical,
        catalogNavLabel: 'Pakan, Grooming & Penitipan',
        catalogTitle: 'Katalog Pet Shop & Grooming',
        catalogSubtitle: 'Atur pakan hewan, pasir, vitamin, layanan grooming, dan tarif penitipan.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS', 'SERVICE_FREELANCE'],
        sellableTabLabel: 'Produk & Layanan Hewan',
        stockTabLabel: 'Stok Pakan & Perlengkapan',
        categoryTabLabel: 'Kategori Pet Shop',
      };
    case 'SEWA_LAPANGAN':
      return {
        vertical,
        catalogNavLabel: 'Kantin & Sewa Alat',
        catalogTitle: 'Katalog Kantin & Sewa Alat',
        catalogSubtitle: 'Atur stok minuman dingin, shuttlecock, bola, dan tarif sewa raket.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'RETAIL_GOODS',
        allowedSellableItemTypes: ['RETAIL_GOODS', 'SERVICE_FREELANCE'],
        sellableTabLabel: 'Minuman & Sewa Alat',
        stockTabLabel: 'Stok Kantin & Alat',
        categoryTabLabel: 'Kategori Kantin',
      };
    case 'BIMBEL_KURSUS_GYM':
      return {
        vertical,
        catalogNavLabel: 'Program Kelas & Member',
        catalogTitle: 'Daftar Program Kelas & Member',
        catalogSubtitle: 'Atur biaya iuran bulanan, paket gym, pendaftaran, dan modul belajar.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: false,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE', 'RETAIL_GOODS'],
        sellableTabLabel: 'Program & Paket Member',
        stockTabLabel: 'Modul & Perlengkapan',
        categoryTabLabel: 'Kategori Program',
      };
    case 'RENTAL_KENDARAAN':
    case 'HOMESTAY_VILLA':
    case 'SEWA_GARASI':
      return {
        vertical,
        catalogNavLabel: 'Layanan Tambahan',
        catalogTitle: 'Daftar Layanan Tambahan',
        catalogSubtitle: 'Atur biaya layanan tambahan opsional untuk pelanggan sewa Anda.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: false,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE'],
        sellableTabLabel: 'Layanan Tambahan',
        stockTabLabel: 'Perlengkapan',
        categoryTabLabel: 'Kategori Layanan',
      };
    case 'BARBERSHOP_SALON':
      return {
        vertical,
        catalogNavLabel: 'Layanan & Produk Haircare',
        catalogTitle: 'Daftar Layanan Potong & Produk',
        catalogSubtitle: 'Atur tarif potong rambut, perawatan, serta stok pomade dan serum.',
        supportsRawMaterialsAndBom: false,
        supportsQrTablesAndKitchen: false,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'SERVICE_FREELANCE',
        allowedSellableItemTypes: ['SERVICE_FREELANCE', 'RETAIL_GOODS'],
        sellableTabLabel: 'Layanan & Produk',
        stockTabLabel: 'Stok Pomade & Bahan',
        categoryTabLabel: 'Kategori Layanan',
      };
    case 'KEDAI_MAKAN':
    case 'RESTORAN':
    default:
      return {
        vertical,
        catalogNavLabel: 'Menu, Bahan & Resep',
        catalogTitle: 'Daftar Menu, Bahan & Resep',
        catalogSubtitle: 'Atur menu jual, stok bahan dapur, dan takaran resep agar modal per porsi selalu akurat.',
        supportsRawMaterialsAndBom: true,
        supportsQrTablesAndKitchen: true,
        supportsStockProcurement: true,
        supportsKostManagement: false,
        supportsAgroManagement: false,
        defaultSellableItemType: 'MENU_ITEM',
        allowedSellableItemTypes: ['MENU_ITEM', 'RETAIL_GOODS'],
        sellableTabLabel: 'Menu & Produk Jual',
        stockTabLabel: 'Bahan Dapur & Belanja',
        categoryTabLabel: 'Kategori Menu',
      };
  }
}

export interface RecipeFormulationMetrics {
  unitCost: string; // NUMERIC(19,4)
  maxCraftablePortions: number | null;
  limitingIngredientName: string | null;
  breakdown: Array<{
    ingredientProductId: string;
    ingredientName: string;
    unit: string;
    quantityRequired: string;
    availableStock: string;
    unitCostAvg: string;
    lineCost: string;
    portionsPossible: number;
  }>;
}

/**
 * Pure Decimal.js calculator for any BOM ingredient list (either a named RecipeTemplate
 * or an active MENU_ITEM's ProductRecipe lines). Aggregates duplicate ingredient IDs
 * so remaining raw material stock & max craftable portions are 100% accurate.
 */
export function calculateRecipeFormulationMetrics(
  ingredients: RecipeTemplateIngredient[],
  products: Product[],
  yieldPortions = 1
): RecipeFormulationMetrics {
  const safeYield = Math.max(1, yieldPortions);
  const aggregatedQty = new Map<string, Decimal>();

  for (const row of ingredients) {
    const qty = new Decimal(row.quantityRequired || '0');
    if (qty.lte(0)) continue;
    const prev = aggregatedQty.get(row.ingredientProductId) ?? new Decimal(0);
    aggregatedQty.set(row.ingredientProductId, prev.plus(qty));
  }

  let totalCost = new Decimal(0);
  let maxPortions: number | null = null;
  let limitingIngredientName: string | null = null;
  const breakdown: RecipeFormulationMetrics['breakdown'] = [];

  for (const [ingredientId, qty] of aggregatedQty.entries()) {
    const ing = products.find((p) => p.id === ingredientId);
    if (!ing) continue;
    const unitCost = new Decimal(ing.costPriceAvg || '0');
    const lineCost = qty.times(unitCost);
    totalCost = totalCost.plus(lineCost);

    const stock = Decimal.max(new Decimal(0), new Decimal(ing.stockQty || '0'));
    const perPortionQty = qty.div(safeYield);
    const possible = perPortionQty.gt(0) ? stock.div(perPortionQty).floor().toNumber() : 0;

    if (maxPortions === null || possible < maxPortions) {
      maxPortions = possible;
      limitingIngredientName = ing.name;
    }

    breakdown.push({
      ingredientProductId: ing.id,
      ingredientName: ing.name,
      unit: ing.unit,
      quantityRequired: qty.toFixed(4),
      availableStock: stock.toFixed(4),
      unitCostAvg: unitCost.toFixed(4),
      lineCost: lineCost.toFixed(4),
      portionsPossible: possible,
    });
  }

  return {
    unitCost: totalCost.div(safeYield).toFixed(4),
    maxCraftablePortions: breakdown.length > 0 ? maxPortions : null,
    limitingIngredientName,
    breakdown,
  };
}

/**
 * Derive initial RecipeTemplates from existing ProductRecipe links if a workspace
 * doesn't yet have explicit recipeTemplates populated (backward-compatible migration).
 */
export function deriveRecipeTemplatesFromWorkspace(
  ws: Pick<TenantWorkspaceData, 'tenant' | 'products' | 'recipes' | 'recipeTemplates'>
): RecipeTemplate[] {
  if (ws.recipeTemplates && ws.recipeTemplates.length > 0) {
    return ws.recipeTemplates;
  }
  const byMenu = new Map<string, ProductRecipe[]>();
  for (const r of ws.recipes) {
    const list = byMenu.get(r.menuProductId) ?? [];
    list.push(r);
    byMenu.set(r.menuProductId, list);
  }
  const templates: RecipeTemplate[] = [];
  for (const [menuId, lines] of byMenu.entries()) {
    const menu = ws.products.find((p) => p.id === menuId);
    if (!menu) continue;
    templates.push({
      id: `tpl-${menu.id}`,
      tenantId: ws.tenant.id,
      name: `Resep ${menu.name}`,
      description: `Formulasi BOM otomatis untuk ${menu.name}`,
      yieldPortions: 1,
      ingredients: lines.map((l) => ({
        ingredientProductId: l.ingredientProductId,
        quantityRequired: l.quantityRequired,
      })),
      createdAt: menu.createdAt,
    });
  }
  return templates;
}

/**
 * Strict multi-tenant privacy isolation:
 * - GUEST: sees 0 workspaces (must log in first).
 * - CUSTOMER (demo or real): sees ONLY tenants listed in activeCustomer.tenantIds.
 * - MASTER_ADMIN: sees all workspaces, or the inspected customer's tenants when impersonating.
 */
export function getVisibleWorkspacesForSession(params: {
  session: AppSession;
  workspaces: TenantWorkspaceData[];
  customers: ManagedCustomerAccount[];
}): TenantWorkspaceData[] {
  const { session, workspaces, customers } = params;
  if (session.role === 'GUEST') {
    return [];
  }
  if (session.role === 'STAFF') {
    if (!session.staffTenantId) return [];
    return workspaces.filter((ws) => ws.tenant.id === session.staffTenantId);
  }
  if (session.role === 'CUSTOMER') {
    const customer = customers.find((c) => c.id === session.customerId);
    if (!customer) return [];
    const allowed = new Set(customer.tenantIds);
    return workspaces.filter((ws) => allowed.has(ws.tenant.id));
  }
  if (session.role === 'MASTER_ADMIN') {
    if (session.impersonatingCustomerId) {
      const target = customers.find((c) => c.id === session.impersonatingCustomerId);
      if (target) {
        const allowed = new Set(target.tenantIds);
        const scoped = workspaces.filter((ws) => allowed.has(ws.tenant.id));
        if (scoped.length > 0) return scoped;
      }
    }
    return workspaces;
  }
  return [];
}

/**
 * Validate product image URL or uploaded compressed data URI.
 */
export function isValidProductImageSource(src: string | undefined): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  );
}
