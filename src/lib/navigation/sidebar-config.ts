/**
 * Pure, Vertical-Adaptive & Plan-Aware Sidebar Navigation Builder for KasirAkun UMKM (25 Active Verticals).
 *
 * Design principles:
 * 1. Show ONLY menus relevant to the active UMKM vertical & active subscription/add-ons
 *    (zero irrelevant or locked add-on clutter for everyday laypersons).
 * 2. Group complex warehouse/purchasing workflows (Kulakan Cepat, Purchase Order,
 *    Gudang/Rak + FMI/SMI/DMI + Stock Opname, Multi-Branch Matrix & Transfers) cleanly inside 'Gudang & Pembelian'.
 * 3. Place high-clarity situational items (Ringkasan, Notifikasi) in 'Utama',
 *    and daily customer/sales/specialized vertical operations in 'Transaksi & Pelanggan'
 *    so every business type sees an intuitive, clean sidebar.
 */

import type {
  AddOnModuleCode,
  AppSession,
  BillingCycle,
  BusinessVertical,
  SubscriptionPlanCode,
} from '../../types/domain.ts';
import { getVerticalCapabilities } from '../catalog/recipe-bom-utils.ts';
import { getCrmVerticalCopy } from '../crm/customer-history-engine.ts';
import { canAccessRouteWithStaffPermissions } from '../rbac/staff-rbac.ts';
import { getVerticalMeta } from '../verticals/vertical-registry.ts';
import { verticalSupportsSalesReturns } from '../pos/sales-return-engine.ts';
import { verticalSupportsDigitalContracts } from '../contracts/digital-contract-engine.ts';
import { normalizeSubscriptionPlanCode } from '../saas/hybrid-pricing.ts';

export type SidebarIconKey =
  | 'dashboard'
  | 'bell'
  | 'pos'
  | 'history'
  | 'users'
  | 'kost'
  | 'agro'
  | 'qr'
  | 'kitchen'
  | 'catalog'
  | 'warehouse'
  | 'expenses'
  | 'accounting'
  | 'tax'
  | 'payment'
  | 'billing'
  | 'staff'
  | 'activity'
  | 'settings'
  | 'master'
  | 'operations'
  | 'returns'
  | 'contracts'
  | 'globe'
  | 'wrench'
  | 'tag'
  | 'attendance'
  | 'payroll'
  | 'reports';

export interface SidebarSubItem {
  path: string;
  label: string;
}

export interface SidebarNavItem {
  path: string;
  label: string;
  iconKey: SidebarIconKey;
  badgeCount?: number;
  children?: SidebarSubItem[];
}

export interface SidebarNavGroup {
  id: 'UTAMA' | 'TRANSAKSI' | 'STOK_GUDANG' | 'LAPORAN' | 'KEUANGAN' | 'PEGAWAI' | 'PENGATURAN';
  title: string;
  items: SidebarNavItem[];
}

export interface BuildSidebarInput {
  vertical: BusinessVertical;
  plan: SubscriptionPlanCode;
  billingCycle?: BillingCycle;
  hasAddOn: (code: AddOnModuleCode) => boolean;
  session: Pick<AppSession, 'role' | 'staffPermissions'>;
  notifBadgeCount: number;
  /** Number of staff accounts added by owner; HR Attendance & Payroll menu appears ONLY when > 0 (or STAFF session) */
  staffCount?: number;
  /** Number of active branches; multi-branch stock transfer items appear only when > 1 */
  branchCount?: number;
}

export function getVerticalOperationsSubMenus(vertical: BusinessVertical): {
  parentLabel: string;
  iconKey: SidebarIconKey;
  children: SidebarSubItem[];
} | null {
  switch (vertical) {
    case 'KOST_KONTRAKAN':
      return {
        parentLabel: 'Kelola Kost',
        iconKey: 'kost',
        children: [
          { path: '/kost/rooms', label: 'Daftar Kamar' },
          { path: '/kost/tenants', label: 'Penghuni Aktif' },
          { path: '/kost/billing', label: 'Tagihan & Bayar' },
          { path: '/kost/reminders', label: 'Pengingat Tempo' },
        ],
      };
    case 'RENTAL_KENDARAAN':
      return {
        parentLabel: 'Kelola Rental',
        iconKey: 'operations',
        children: [
          { path: '/operations/fleet', label: 'Daftar Armada' },
          { path: '/operations/active', label: 'Sewa Aktif' },
          { path: '/operations/returns', label: 'Pengembalian & Denda' },
          { path: '/operations/history', label: 'Arsip Sewa Selesai' },
        ],
      };
    case 'HOMESTAY_VILLA':
      return {
        parentLabel: 'Kelola Penginapan',
        iconKey: 'kost',
        children: [
          { path: '/operations/units', label: 'Daftar Unit & Villa' },
          { path: '/operations/bookings', label: 'Jadwal & Reservasi' },
          { path: '/operations/billing', label: 'Tagihan & Pelunasan' },
        ],
      };
    case 'SEWA_LAPANGAN':
      return {
        parentLabel: 'Kelola Lapangan',
        iconKey: 'operations',
        children: [
          { path: '/operations/courts', label: 'Daftar Lapangan' },
          { path: '/operations/bookings', label: 'Jadwal Main' },
          { path: '/operations/billing', label: 'Pelunasan & DP' },
        ],
      };
    case 'SEWA_GARASI':
      return {
        parentLabel: 'Kelola Garasi',
        iconKey: 'operations',
        children: [
          { path: '/operations/slots', label: 'Petak Garasi' },
          { path: '/operations/tenants', label: 'Penyewa & Mobil' },
          { path: '/operations/billing', label: 'Tagihan Bulanan' },
        ],
      };
    case 'BIMBEL_KURSUS_GYM':
      return {
        parentLabel: 'Kelas & Keanggotaan',
        iconKey: 'operations',
        children: [
          { path: '/operations/billing', label: 'Tagihan SPP & Iuran' },
          { path: '/operations/attendance', label: 'Absensi Kehadiran' },
          { path: '/operations/honor', label: 'Honor Pengajar' },
        ],
      };
    case 'LAUNDRY':
      return {
        parentLabel: 'Operasional Laundry',
        iconKey: 'operations',
        children: [
          { path: '/operations/active', label: 'Cucian Diproses' },
          { path: '/operations/ready', label: 'Siap Diambil' },
          { path: '/operations/history', label: 'Arsip Cucian Selesai' },
        ],
      };
    case 'CUCI_KENDARAAN':
      return {
        parentLabel: 'Operasional Cuci',
        iconKey: 'operations',
        children: [
          { path: '/operations/queue', label: 'Antrean Kendaraan' },
          { path: '/operations/commission', label: 'Komisi Petugas' },
          { path: '/operations/history', label: 'Arsip Antrean Cuci' },
        ],
      };
    case 'BARBERSHOP':
    case 'BARBERSHOP_SALON':
      return {
        parentLabel: 'Layanan Barbershop',
        iconKey: 'operations',
        children: [
          { path: '/operations/queue', label: 'Antrean Kursi' },
          { path: '/operations/commission', label: 'Komisi Kapster' },
          { path: '/operations/history', label: 'Arsip Layanan Selesai' },
        ],
      };
    case 'SALON_KECANTIKAN':
      return {
        parentLabel: 'Layanan Salon',
        iconKey: 'operations',
        children: [
          { path: '/operations/queue', label: 'Jadwal Perawatan' },
          { path: '/operations/commission', label: 'Komisi Penata' },
          { path: '/operations/history', label: 'Arsip Perawatan Selesai' },
        ],
      };
    case 'SPA_WELLNESS':
      return {
        parentLabel: 'Ruang & Terapis SPA',
        iconKey: 'operations',
        children: [
          { path: '/operations/queue', label: 'Jadwal Sesi SPA' },
          { path: '/operations/commission', label: 'Komisi Terapis' },
          { path: '/operations/history', label: 'Arsip Sesi SPA' },
        ],
      };
    case 'BAKERY_CATERING':
      return {
        parentLabel: 'Pesanan Pre-Order',
        iconKey: 'operations',
        children: [
          { path: '/operations/orders', label: 'Jadwal Pesanan' },
          { path: '/operations/production', label: 'Proses Dapur' },
          { path: '/operations/history', label: 'Arsip Pre-Order' },
        ],
      };
    case 'PET_SHOP':
      return {
        parentLabel: 'Grooming, Treatment & Hotel',
        iconKey: 'operations',
        children: [
          { path: '/operations/grooming', label: 'Antrean Grooming' },
          { path: '/operations/treatment', label: 'Treatment & Terapi' },
          { path: '/operations/boarding', label: 'Penitipan Hewan' },
          { path: '/operations/schedule', label: 'Jadwal Booking' },
          { path: '/operations/history', label: 'Arsip Layanan Hewan' },
        ],
      };
    case 'TOKO_BANGUNAN':
      return {
        parentLabel: 'Pengiriman Proyek',
        iconKey: 'operations',
        children: [
          { path: '/operations/deliveries', label: 'Surat Jalan Aktif' },
          { path: '/operations/history', label: 'Arsip Surat Jalan' },
        ],
      };
    case 'MANUFAKTUR_KECIL':
      return {
        parentLabel: 'Produksi Barang',
        iconKey: 'operations',
        children: [
          { path: '/operations/work-orders', label: 'Perintah Kerja Aktif' },
          { path: '/operations/history', label: 'Arsip Produksi' },
        ],
      };
    case 'PETERNAKAN_PERTANIAN':
      return {
        parentLabel: 'Ternak & Panen',
        iconKey: 'agro',
        children: [
          { path: '/agro/batches', label: 'Siklus Aktif' },
          { path: '/agro/usage', label: 'Catat Pakan & Biaya' },
          { path: '/agro/harvest', label: 'Hasil Panen' },
        ],
      };
    default:
      return null;
  }
}

export function buildSidebarNavGroups(input: BuildSidebarInput): SidebarNavGroup[] {
  const { vertical, plan: rawPlan, billingCycle, hasAddOn, session, notifBadgeCount } = input;
  const plan = normalizeSubscriptionPlanCode(rawPlan);
  const verticalCaps = getVerticalCapabilities(vertical);
  const verticalMeta = getVerticalMeta(vertical);
  const crmCopy = getCrmVerticalCopy(vertical);
  const isMaster = session.role === 'MASTER_ADMIN';

  const hasPromoCrm = hasAddOn('ADDON_PROMO_CRM');
  const hasRestoQrKds = hasAddOn('ADDON_RESTO_QR_KDS');
  const hasPurchaseOrder = hasAddOn('ADDON_PURCHASE_ORDER');
  const hasInventoryPro = hasAddOn('ADDON_INVENTORY_PRO');
  const hasExtraBranch = hasAddOn('ADDON_EXTRA_BRANCH');
  const hasAccountingPro = hasAddOn('ADDON_ACCOUNTING_PRO');
  const hasTaxCoretax = hasAddOn('ADDON_TAX_CORETAX');
  const hasNonCash = hasAddOn('ADDON_NON_CASH_PAYMENT');

  // 1. UTAMA — Situational overview & alerts
  const utamaItems: SidebarNavItem[] = [
    { path: '/dashboard', label: 'Ringkasan', iconKey: 'dashboard' },
    {
      path: '/notifications',
      label: 'Notifikasi',
      iconKey: 'bell',
      badgeCount: notifBadgeCount,
    },
  ];

  // 2. TRANSAKSI & PELANGGAN — Daily selling, separated specialized vertical sub-menus, standalone Promo & Diskon (available on Lite/Basic/Pro/Expert), history & customer relationships
  const supportsPromoMenu = verticalMeta.supportsPromoMenu;

  const promoLabel =
    hasPromoCrm &&
    (vertical === 'WARUNG_SEMBAKO' ||
      vertical === 'TOKO_RETAIL' ||
      vertical === 'TOKO_BANGUNAN')
      ? 'Promo & Harga Grosir'
      : vertical === 'BARBERSHOP' ||
        vertical === 'SALON_KECANTIKAN' ||
        vertical === 'SPA_WELLNESS' ||
        vertical === 'BARBERSHOP_SALON'
      ? 'Promo & Diskon Layanan'
      : 'Promo & Diskon';

  const promoNavItem: SidebarNavItem | null = supportsPromoMenu
    ? {
        path: '/promo-crm',
        label: promoLabel,
        iconKey: 'tag',
      }
    : null;

  const customerItem: SidebarNavItem = {
    path: '/crm',
    label: hasPromoCrm ? crmCopy.sidebarLabelPro : crmCopy.sidebarLabelLite,
    iconKey: 'users',
  };

  const transaksiItems: SidebarNavItem[] = [];
  const opsSubMenu = getVerticalOperationsSubMenus(vertical);

  if (vertical === 'WARUNG_SEMBAKO' || vertical === 'TOKO_RETAIL') {
    // Keep Warung Sembako and Toko Retail navigation clean and intact, with standalone Promo & Diskon
    transaksiItems.push(
      {
        path: '/pos',
        label: verticalMeta.primarySalesLabel ?? 'Kasir POS',
        iconKey: 'pos',
      },
      { path: '/transactions', label: 'Riwayat Transaksi', iconKey: 'history' },
      ...(promoNavItem ? [promoNavItem] : []),
      customerItem
    );
  } else if (
    vertical === 'TOKO_BUAH_SAYUR' ||
    vertical === 'TOKO_DUPA_SEMBAHYANG' ||
    vertical === 'TOKO_FROZEN_FOOD'
  ) {
    // Retail with weighing/mixed barcode & standalone time-limited Promo & Diskon
    transaksiItems.push(
      {
        path: '/pos',
        label: verticalMeta.primarySalesLabel ?? 'Kasir Cepat',
        iconKey: 'pos',
      },
      { path: '/transactions', label: 'Riwayat Transaksi', iconKey: 'history' },
      ...(promoNavItem ? [promoNavItem] : []),
      customerItem
    );
  } else if (vertical === 'KOST_KONTRAKAN') {
    // Kost already has Penghuni Aktif (/kost/tenants) inside Kelola Kost; never show Warung Kasbon /crm here
    transaksiItems.push(
      {
        path: 'dd-kost',
        label: opsSubMenu!.parentLabel,
        iconKey: 'kost',
        children: opsSubMenu!.children,
      },
      { path: '/transactions', label: 'Riwayat Pembayaran', iconKey: 'history' }
    );
  } else if (vertical === 'PETERNAKAN_PERTANIAN') {
    transaksiItems.push(
      {
        path: 'dd-agro',
        label: opsSubMenu!.parentLabel,
        iconKey: 'agro',
        children: opsSubMenu!.children,
      },
      {
        path: 'dd-agro-sales',
        label: 'Penjualan Panen',
        iconKey: 'pos',
        children: [
          { path: '/pos', label: 'Kasir Jual Panen' },
          { path: '/transactions', label: 'Riwayat Penjualan' },
        ],
      },
      customerItem
    );
  } else if (
    vertical === 'RENTAL_KENDARAAN' ||
    vertical === 'HOMESTAY_VILLA' ||
    vertical === 'SEWA_GARASI' ||
    vertical === 'BIMBEL_KURSUS_GYM'
  ) {
    // Pure specialized operational module with clearly separated sub-menus (no retail POS clutter)
    transaksiItems.push(
      {
        path: 'dd-operations',
        label: opsSubMenu!.parentLabel,
        iconKey: opsSubMenu!.iconKey,
        children: opsSubMenu!.children,
      },
      { path: '/transactions', label: 'Riwayat Pembayaran', iconKey: 'history' },
      customerItem
    );
  } else if (vertical === 'KEDAI_MAKAN' || vertical === 'RESTORAN') {
    transaksiItems.push({
      path: 'dd-fnb-kasir',
      label: 'Kasir & Pesanan',
      iconKey: 'pos',
      children: [
        { path: '/pos', label: 'Kasir Pembayaran' },
        { path: '/transactions', label: 'Riwayat Transaksi' },
      ],
    });
    if (hasRestoQrKds) {
      transaksiItems.push({
        path: 'dd-meja-dapur',
        label: 'Meja QR & Dapur',
        iconKey: 'qr',
        children: [
          { path: '/tables', label: 'Denah Meja & QR' },
          { path: '/kitchen', label: 'Layar Dapur' },
        ],
      });
    }
    if (promoNavItem) transaksiItems.push(promoNavItem);
    transaksiItems.push(customerItem);
  } else if (vertical === 'TOKO_FASHION') {
    transaksiItems.push(
      {
        path: 'dd-fashion-sales',
        label: 'Penjualan & Tukar',
        iconKey: 'pos',
        children: [
          { path: '/pos', label: 'Kasir Fashion & Ukuran' },
          { path: '/transactions', label: 'Riwayat Penjualan' },
          ...(verticalSupportsSalesReturns(vertical)
            ? [{ path: '/returns', label: 'Tukar Ukuran / Retur' }]
            : []),
        ],
      },
      ...(promoNavItem ? [promoNavItem] : []),
      customerItem
    );
  } else if (vertical === 'FREELANCE') {
    transaksiItems.push({
      path: 'dd-freelance',
      label: 'Proyek & Tagihan',
      iconKey: 'pos',
      children: [
        { path: '/pos', label: 'Buat Tagihan Proyek' },
        { path: '/transactions', label: 'Riwayat Tagihan' },
        ...(verticalSupportsDigitalContracts(vertical, plan)
          ? [{ path: '/contracts', label: 'Kontrak Kerja' }]
          : []),
        { path: '/crm', label: hasPromoCrm ? crmCopy.sidebarLabelPro : crmCopy.sidebarLabelLite },
      ],
    });
  } else {
    // Specialized operational verticals that ALSO have a POS/Cashier (Laundry, Cuci, Barbershop, Salon, SPA, Bakery, Pet Shop, Bangunan, Manufaktur, Sewa Lapangan)
    if (opsSubMenu) {
      transaksiItems.push({
        path: 'dd-operations',
        label: opsSubMenu.parentLabel,
        iconKey: opsSubMenu.iconKey,
        children: opsSubMenu.children,
      });
    }
    if (verticalMeta.supportsPos) {
      transaksiItems.push({
        path: 'dd-kasir-riwayat',
        label: 'Kasir & Nota',
        iconKey: 'pos',
        children: [
          { path: '/pos', label: verticalMeta.primarySalesLabel ?? 'Kasir Utama' },
          { path: '/transactions', label: 'Riwayat Nota & Bayar' },
        ],
      });
    } else {
      transaksiItems.push({ path: '/transactions', label: 'Riwayat Pembayaran', iconKey: 'history' });
    }
    if (promoNavItem) transaksiItems.push(promoNavItem);
    transaksiItems.push(customerItem);
  }

  // Vertical-gated Transaksi additions: Retur Penjualan (goods verticals) & Kontrak Digital (rental/service/property verticals)
  if (verticalSupportsSalesReturns(vertical) && vertical !== 'TOKO_FASHION') {
    const isFnbRefund = vertical === 'RESTORAN' || vertical === 'KEDAI_MAKAN';
    transaksiItems.push({
      path: '/returns',
      label: isFnbRefund ? 'Batal / Refund Nota' : 'Retur Penjualan',
      iconKey: 'returns',
    });
  }
  if (verticalSupportsDigitalContracts(vertical, plan) && vertical !== 'FREELANCE') {
    transaksiItems.push({
      path: '/contracts',
      label: 'Kontrak Digital',
      iconKey: 'contracts',
    });
  }

  // 3. PRODUK & GUDANG — Strictly vertical-adaptive; PO, Opname & Branch Transfers neatly inside 'Gudang & Pembelian'
  let stokGudangTitle = 'Produk & Gudang';
  const stokGudangItems: SidebarNavItem[] = [];

  if (
    vertical === 'KOST_KONTRAKAN' ||
    vertical === 'RENTAL_KENDARAAN' ||
    vertical === 'HOMESTAY_VILLA' ||
    vertical === 'SEWA_GARASI'
  ) {
    // These asset/property rental verticals have no retail product warehouse or purchasing module
  } else if (vertical === 'FREELANCE' || vertical === 'BIMBEL_KURSUS_GYM') {
    stokGudangTitle = vertical === 'BIMBEL_KURSUS_GYM' ? 'Program & Kelas' : 'Katalog Jasa';
    stokGudangItems.push({
      path: 'dd-katalog',
      label: vertical === 'BIMBEL_KURSUS_GYM' ? 'Program & Keanggotaan' : 'Paket & Layanan Jasa',
      iconKey: 'catalog',
      children: [
        {
          path: '/catalog/products',
          label: vertical === 'BIMBEL_KURSUS_GYM' ? 'Daftar Program & Tarif' : 'Daftar Paket & Jasa',
        },
        {
          path: '/catalog/taxonomy',
          label: vertical === 'BIMBEL_KURSUS_GYM' ? 'Kategori Program' : 'Kategori Jasa',
        },
      ],
    });
  } else {
    // Stock-bearing verticals: Warung, Retail, Fashion, Bangunan, Manufaktur, Kedai, Restoran, Bakery,
    // Laundry, Cuci Kendaraan, Barbershop, Salon, SPA, Pet Shop, Sewa Lapangan (Kantin), Peternakan
    const isManufaktur = vertical === 'MANUFAKTUR_KECIL';
    const isBakery = vertical === 'BAKERY_CATERING';

    const katalogSubItems: SidebarSubItem[] = verticalCaps.supportsRawMaterialsAndBom
      ? [
          {
            path: '/catalog/products',
            label: isManufaktur
              ? 'Produk Jadi Siap Jual'
              : isBakery
              ? 'Kue, Box & Hampers'
              : 'Menu & Produk Jual',
          },
          ...(hasInventoryPro || isManufaktur
            ? [
                {
                  path: '/catalog/raw-materials',
                  label: isManufaktur ? 'Bahan Baku (Kain/Kayu)' : 'Bahan Mentah Dapur',
                },
                {
                  path: '/catalog/recipes',
                  label: isManufaktur ? 'Formula Bahan & Modal' : 'Resep & Modal Menu',
                },
              ]
            : []),
          { path: '/catalog/taxonomy', label: 'Kategori & Satuan' },
        ]
      : [
          {
            path: '/catalog/products',
            label:
              vertical === 'BARBERSHOP'
                ? 'Jasa Cukur & Pomade'
                : vertical === 'SALON_KECANTIKAN'
                ? 'Layanan & Produk Salon'
                : vertical === 'SPA_WELLNESS'
                ? 'Paket SPA & Aromaterapi'
                : vertical === 'LAUNDRY'
                ? 'Daftar Tarif Laundry'
                : vertical === 'CUCI_KENDARAAN'
                ? 'Paket Cuci & Produk'
                : vertical === 'TOKO_FASHION'
                ? 'Produk Fashion & Ukuran'
                : vertical === 'TOKO_BANGUNAN'
                ? 'Material & Harga Grosir'
                : vertical === 'TOKO_BUAH_SAYUR'
                ? 'Daftar Buah & Sayur'
                : vertical === 'TOKO_DUPA_SEMBAHYANG'
                ? 'Daftar Dupa & Alat Altar'
                : vertical === 'TOKO_FROZEN_FOOD'
                ? 'Daftar Produk Beku & Saos'
                : vertical === 'PET_SHOP'
                ? 'Pakan, Aksesoris & Grooming'
                : vertical === 'SEWA_LAPANGAN'
                ? 'Kantin & Sewa Alat'
                : vertical === 'PETERNAKAN_PERTANIAN'
                ? 'Hasil Panen & Pakan'
                : vertical === 'BARBERSHOP_SALON'
                ? 'Daftar Layanan & Produk'
                : 'Daftar Barang & Harga',
          },
          {
            path: '/catalog/taxonomy',
            label:
              vertical === 'TOKO_BUAH_SAYUR'
                ? 'Kategori & Satuan Timbang'
                : vertical === 'TOKO_DUPA_SEMBAHYANG'
                ? 'Kategori & Satuan'
                : vertical === 'TOKO_FROZEN_FOOD'
                ? 'Kategori, Merek & Satuan'
                : 'Kategori, Merek & Satuan',
          },
        ];

    const katalogLabel = isManufaktur
      ? 'Produk & Bahan Baku'
      : verticalCaps.supportsRawMaterialsAndBom
      ? 'Menu & Resep'
      : vertical === 'BARBERSHOP'
      ? 'Jasa & Pomade'
      : vertical === 'SALON_KECANTIKAN'
      ? 'Layanan & Produk'
      : vertical === 'SPA_WELLNESS'
      ? 'Paket SPA & Produk'
      : vertical === 'LAUNDRY'
      ? 'Tarif & Deterjen'
      : vertical === 'CUCI_KENDARAAN'
      ? 'Paket Cuci'
      : vertical === 'TOKO_FASHION'
      ? 'Katalog Fashion'
      : vertical === 'TOKO_BANGUNAN'
      ? 'Katalog Material'
      : vertical === 'TOKO_BUAH_SAYUR'
      ? 'Katalog Buah & Sayur'
      : vertical === 'TOKO_DUPA_SEMBAHYANG'
      ? 'Katalog Dupa & Altar'
      : vertical === 'TOKO_FROZEN_FOOD'
      ? 'Katalog Frozen Food'
      : vertical === 'PET_SHOP'
      ? 'Katalog Pet Shop'
      : vertical === 'SEWA_LAPANGAN'
      ? 'Kantin & Alat'
      : vertical === 'PETERNAKAN_PERTANIAN'
      ? 'Katalog Panen & Pakan'
      : 'Katalog Barang';

    const restockLabel = isManufaktur
      ? 'Belanja Bahan & Catatan'
      : verticalCaps.supportsRawMaterialsAndBom
      ? 'Belanja Bahan & Catatan'
      : vertical === 'BARBERSHOP' ||
        vertical === 'SALON_KECANTIKAN' ||
        vertical === 'SPA_WELLNESS' ||
        vertical === 'BARBERSHOP_SALON'
      ? 'Belanja Produk & Catatan'
      : vertical === 'LAUNDRY'
      ? 'Belanja Deterjen & Catatan'
      : vertical === 'CUCI_KENDARAAN'
      ? 'Belanja Sampo & Catatan'
      : vertical === 'TOKO_BANGUNAN'
      ? 'Belanja Material & Catatan'
      : vertical === 'TOKO_BUAH_SAYUR'
      ? 'Belanja Pasar & Supplier'
      : vertical === 'TOKO_DUPA_SEMBAHYANG'
      ? 'Belanja Pengrajin & Supplier'
      : vertical === 'TOKO_FROZEN_FOOD'
      ? 'Belanja Freezer & Agen'
      : vertical === 'PETERNAKAN_PERTANIAN'
      ? 'Belanja Pakan & Catatan'
      : 'Kulakan & Catatan Belanja';

    const isPureServiceWithConsumables =
      vertical === 'BARBERSHOP' ||
      vertical === 'SALON_KECANTIKAN' ||
      vertical === 'SPA_WELLNESS' ||
      vertical === 'BARBERSHOP_SALON' ||
      vertical === 'LAUNDRY' ||
      vertical === 'CUCI_KENDARAAN' ||
      vertical === 'SEWA_LAPANGAN';

    // Always place Monitor Stok, Kulakan, Stok Opname (dedicated), PO, Gudang & Rak, and Multi-Branch inside 'Gudang & Pembelian' (or 'Stok & Belanja' for services)
    const gudangPembelianSubItems: SidebarSubItem[] = [
      { path: '/inventory/restock-monitor', label: 'Monitor Stok & Restok' },
      { path: '/purchasing/restock', label: restockLabel },
      { path: '/stock-opname', label: 'Stok Opname' },
      ...(hasPurchaseOrder && vertical !== 'SEWA_LAPANGAN'
        ? [{ path: '/purchasing/po', label: 'Pesanan Supplier (PO)' }]
        : []),
      ...(hasInventoryPro && !isPureServiceWithConsumables
        ? [{ path: '/opname', label: 'Gudang & Rak' }]
        : []),
      ...(hasExtraBranch && (input.branchCount === undefined || input.branchCount > 1)
        ? [
            { path: '/branches/matrix', label: 'Stok per Cabang' },
            { path: '/branches/transfers', label: 'Transfer Antar Cabang' },
          ]
        : []),
    ];

    stokGudangItems.push(
      {
        path: 'dd-katalog',
        label: katalogLabel,
        iconKey: 'catalog',
        children: katalogSubItems,
      },
      {
        path: 'dd-gudang-pembelian',
        label: isPureServiceWithConsumables ? 'Stok & Belanja' : 'Gudang & Pembelian',
        iconKey: 'warehouse',
        children: gudangPembelianSubItems,
      }
    );
  }

  // 4b. LAPORAN — Comprehensive owner reports placed AFTER Keuangan & Biaya
  const isNonStockVertical =
    vertical === 'KOST_KONTRAKAN' ||
    vertical === 'RENTAL_KENDARAAN' ||
    vertical === 'HOMESTAY_VILLA' ||
    vertical === 'SEWA_GARASI' ||
    vertical === 'FREELANCE' ||
    vertical === 'BIMBEL_KURSUS_GYM';

  const laporanItems: SidebarNavItem[] = [
    {
      path: 'dd-laporan-bisnis',
      label: 'Pusat Laporan',
      iconKey: 'reports',
      children: [
        {
          path: '/reports/sales',
          label: isNonStockVertical ? 'Ringkasan & Pendapatan' : 'Ringkasan & Penjualan',
        },
        ...(!isNonStockVertical
          ? [
              { path: '/reports/stock-summary', label: 'Sisa Stok Hari Ini' },
              { path: '/reports/stock-movement', label: 'Pergerakan Barang' },
              { path: '/reports/fmi-smi-dmi', label: 'Barang Laris & Mengendap' },
              { path: '/reports/stock-opname', label: 'Laporan Stok Opname' },
            ]
          : []),
        { path: '/reports/finance', label: 'Keuangan Ringkas' },
        { path: '/reports/pnl', label: 'Laporan Laba Rugi' },
        { path: '/reports/cashflow', label: 'Laporan Arus Kas' },
        { path: '/reports/balance-sheet', label: 'Laporan Neraca' },
        { path: '/reports/journal', label: 'Buku Besar & Jurnal' },
      ],
    },
  ];

  // 4. KEUANGAN — Active financial & tax tools only (clearly separated from Laporan)
  const taxProLabel =
    vertical === 'RESTORAN' ||
    vertical === 'KEDAI_MAKAN' ||
    vertical === 'HOMESTAY_VILLA' ||
    vertical === 'SEWA_LAPANGAN' ||
    vertical === 'SEWA_GARASI'
      ? 'Pajak Pro (PPN, PB1 & Coretax)'
      : vertical === 'FREELANCE'
      ? 'Pajak Pro (PPh & Coretax)'
      : vertical === 'KOST_KONTRAKAN'
      ? 'Pajak Pro (PPh Final & Coretax)'
      : 'Pajak Pro (PPN & Coretax)';

  const taxNavItem: SidebarNavItem = hasTaxCoretax
    ? {
        path: 'dd-pajak',
        label: 'Pajak & Kepatuhan',
        iconKey: 'tax',
        children: [
          { path: '/kepatuhan-pajak', label: 'Pajak UMKM (PPh 0,5%)' },
          { path: '/tax', label: taxProLabel },
        ],
      }
    : { path: '/kepatuhan-pajak', label: 'Pajak UMKM (PPh 0,5%)', iconKey: 'tax' };

  const keuanganItems: SidebarNavItem[] = [
    { path: '/expenses', label: 'Biaya Operasional', iconKey: 'expenses' },
    {
      path: '/accounting',
      label: hasAccountingPro ? 'Pembukuan & Jurnal' : 'Buku Kas & Pembukuan',
      iconKey: 'accounting',
    },
    taxNavItem,
  ];

  // 4b. KELOLA PEGAWAI — Dedicated HR Attendance, Overtime, BPJS & Payroll module.
  // Appears ONLY when the owner has added at least 1 employee (staffCount > 0) or when logged in as STAFF.
  const hasEmployees = (input.staffCount ?? 0) > 0 || session.role === 'STAFF';
  const pegawaiItems: SidebarNavItem[] = hasEmployees
    ? [
        {
          path: '/hr/attendance',
          label: session.role === 'STAFF' ? 'Absensi & Lembur Saya' : 'Absensi & Lembur',
          iconKey: 'attendance',
        },
        {
          path: '/hr/payroll',
          label: session.role === 'STAFF' ? 'Kitir Gaji Saya' : 'Gaji, BPJS & Kitir Gaji',
          iconKey: 'payroll',
        },
      ]
    : [];

  // 5. PENGATURAN — Account, payments, team & plan management (Pengaturan Usaha always first for fast access)
  const pengaturanItems: SidebarNavItem[] = [
    { path: '/settings/custom-fields', label: 'Pengaturan Usaha', iconKey: 'settings' },
    ...(hasNonCash
      ? [{ path: '/settings/payments', label: 'Pembayaran & QRIS', iconKey: 'payment' as const }]
      : []),
    { path: '/staff', label: 'Pegawai & Hak Akses', iconKey: 'staff' as const },
    { path: '/settings/landing-page', label: 'Halaman Profil Usaha', iconKey: 'globe' },
    { path: '/billing', label: 'Paket & Fitur', iconKey: 'billing' },
    ...(billingCycle === 'LIFETIME'
      ? [{ path: '/lifetime-maintenance', label: 'Layanan Maintenance', iconKey: 'wrench' as const }]
      : []),
    { path: '/activity-log', label: 'Log Audit Usaha', iconKey: 'activity' as const },
  ];

  const filterAllowed = (items: SidebarNavItem[]): SidebarNavItem[] =>
    items
      .map((item) => {
        if (item.children) {
          const allowedChildren = item.children.filter((sub) =>
            canAccessRouteWithStaffPermissions(sub.path, session)
          );
          return allowedChildren.length > 0 ? { ...item, children: allowedChildren } : null;
        }
        return canAccessRouteWithStaffPermissions(item.path, session) ? item : null;
      })
      .filter((x): x is SidebarNavItem => x !== null);

  const transaksiGroupTitle =
    vertical === 'KOST_KONTRAKAN'
      ? 'Operasional & Penghuni'
      : vertical === 'HOMESTAY_VILLA'
      ? 'Reservasi & Tamu'
      : vertical === 'RENTAL_KENDARAAN' || vertical === 'SEWA_GARASI' || vertical === 'SEWA_LAPANGAN'
      ? 'Operasional & Sewa'
      : vertical === 'BIMBEL_KURSUS_GYM'
      ? 'Kelas & Peserta'
      : vertical === 'FREELANCE'
      ? 'Proyek & Klien'
      : 'Transaksi & Pelanggan';

  const groups: SidebarNavGroup[] = [
    { id: 'UTAMA', title: 'Utama', items: filterAllowed(utamaItems) },
    { id: 'TRANSAKSI', title: transaksiGroupTitle, items: filterAllowed(transaksiItems) },
    { id: 'STOK_GUDANG', title: stokGudangTitle, items: filterAllowed(stokGudangItems) },
    { id: 'KEUANGAN', title: 'Keuangan & Biaya', items: filterAllowed(keuanganItems) },
    { id: 'LAPORAN', title: 'Laporan', items: filterAllowed(laporanItems) },
    { id: 'PEGAWAI', title: 'Kelola Pegawai', items: filterAllowed(pegawaiItems) },
    { id: 'PENGATURAN', title: 'Pengaturan', items: filterAllowed(pengaturanItems) },
  ];

  return groups.filter((g) => g.items.length > 0);
}
