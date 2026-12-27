/**
 * KasirAkun UMKM — Simplified 2-Tier Subscription Model (BASIC Rp49rb & PRO Rp99rb)
 * + Modular Add-Ons (Tambah Gudang, Tambah Cabang, Tambah Landing Page, Tambah Pegawai, QR Meja & Dapur, dll.)
 * Strictly Decimal.js — 100% Zero AI Token cost on all core plans.
 * Backward compatible: legacy 'LITE' normalizes to 'BASIC', legacy 'EXPERT' normalizes to 'PRO'.
 */

import Decimal from 'decimal.js';
import type {
  ActiveSubscriptionPlanCode,
  AddOnModuleCode,
  BillingCycle,
  BusinessVertical,
  FeatureModule,
  SubscriptionPlanCode,
  Tenant,
  TenantWorkspaceData,
  WaFonnteQuotaTier,
} from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export const ACTIVE_PLAN_CODES: ActiveSubscriptionPlanCode[] = ['BASIC', 'PRO'];

/**
 * Normalizes any legacy or active plan code strictly to BASIC or PRO.
 * - LITE / BASIC -> BASIC
 * - PRO / EXPERT -> PRO
 */
export function normalizeSubscriptionPlanCode(
  code?: string | null
): ActiveSubscriptionPlanCode {
  const upper = String(code ?? '').trim().toUpperCase();
  if (upper === 'PRO' || upper === 'EXPERT') return 'PRO';
  return 'BASIC';
}

export interface HybridPlanDefinition {
  code: ActiveSubscriptionPlanCode;
  name: string;
  tagline: string;
  badge?: string;
  recommendedLifetime?: boolean;
  monthlyPrice: string; // NUMERIC(19,4)
  annualPrice: string; // NUMERIC(19,4) - bayar 10 bulan untuk 12 bulan (gratis 2 bulan)
  annualMonthlyEquivalent: string; // annualPrice / 12
  lifetimePrice: string; // NUMERIC(19,4) - 1x bayar selamanya
  maxBranches: number;
  maxStaff: number; // Total akun termasuk owner
  includedAddOns: AddOnModuleCode[];
  includedLegacyModules: FeatureModule['code'][];
  highlights: string[];
  zeroAiTokenNote: string;
}

export interface AddOnDefinition {
  code: AddOnModuleCode;
  name: string;
  shortLabel: string;
  description: string;
  monthlyPrice: string; // NUMERIC(19,4)
  annualPrice: string; // NUMERIC(19,4) - 10x monthly
  lifetimePrice: string | null; // null when recurring subscription is mandatory
  supportsLifetime: boolean;
  lifetimeNote?: string;
  quotaLabel?: string;
  badgeLabel?: string;
  unlocksLegacyModule?: FeatureModule['code'];
  includedInPlans: ActiveSubscriptionPlanCode[];
  /** True for modules bundled in ALL plans (hidden from paid Add-On catalog) */
  includedInAllPlans?: boolean;
  /** Group label for clean Add-On catalog display */
  catalogGroup?: 'PRO_UPGRADE' | 'EXPANSION' | 'OPERATIONAL';
}

export const HYBRID_PLANS: HybridPlanDefinition[] = [
  {
    code: 'BASIC',
    name: 'Paket Basic',
    tagline:
      'Lengkap untuk operasional harian UMKM: kasir cepat Tunai & QRIS Instan, cetak struk, simulasi harga, promo & pelanggan, pajak UMKM sederhana, untuk 2 orang (termasuk pemilik).',
    badge: 'Hemat Harian',
    recommendedLifetime: true,
    monthlyPrice: '49000.0000',
    annualPrice: '490000.0000',
    annualMonthlyEquivalent: '40833.0000',
    lifetimePrice: '990000.0000',
    maxBranches: 1,
    maxStaff: 2,
    includedAddOns: [
      'ADDON_THERMAL_RECEIPT',
      'ADDON_PRICING_SIMULATOR',
      'ADDON_PROMO_CRM',
    ],
    includedLegacyModules: ['POS_BASIC'],
    highlights: [
      '1 Lokasi Usaha & hingga 2 Akun (Pemilik + 1 Pegawai) dengan pengaturan hak akses',
      'Kasir cepat 25 jenis UMKM (barcode, timbangan & tanpa barcode), Bayar Tunai & QRIS Instan Statis',
      'Sudah termasuk Cetak Struk 58mm/80mm, Unduh PDF & Bagikan Bukti ke WhatsApp',
      'Sudah termasuk Simulasi Harga Jual, Promo & Diskon Berbatas Waktu, Harga Grosir & Data Pelanggan',
      'Sudah termasuk Pajak UMKM Sederhana (pantau omzet bebas pajak Rp500 Juta & PPh Final 0,5%) dan Laporan Laba & Kas',
    ],
    zeroAiTokenNote:
      'Semua kebutuhan harian sudah masuk tanpa biaya tambahan. Fitur Pro atau ekspansi bisa ditambah sebagai add-on kapan saja.',
  },
  {
    code: 'PRO',
    name: 'Paket Pro',
    tagline:
      'Kontrol penuh stok gudang vs rak, stok opname, analisis barang laris/lambat (FMI, SMI, DMI), pembukuan lengkap & pajak Pro untuk 4 orang (termasuk pemilik).',
    badge: 'Paling Lengkap',
    monthlyPrice: '99000.0000',
    annualPrice: '990000.0000',
    annualMonthlyEquivalent: '82500.0000',
    lifetimePrice: '1990000.0000',
    maxBranches: 1,
    maxStaff: 4,
    includedAddOns: [
      'ADDON_THERMAL_RECEIPT',
      'ADDON_PRICING_SIMULATOR',
      'ADDON_PROMO_CRM',
      'ADDON_PURCHASE_ORDER',
      'ADDON_INVENTORY_PRO',
      'ADDON_ACCOUNTING_PRO',
      'ADDON_TAX_CORETAX',
    ],
    includedLegacyModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
    highlights: [
      'Semua fitur Paket Basic + hingga 4 Akun (Pemilik + 3 Pegawai) dengan catatan shift kasir',
      'Pergudangan Pro: pisahkan Sisa Stok Gudang & Stok di Rak, pindah stok rak, Stok Opname & Pesanan Supplier',
      'Perhitungan Barang FMI (Laris), SMI (Sedang) & DMI (Kurang Laku) otomatis untuk cegah stok mati',
      'Pembukuan Pro Lengkap: Neraca Usaha, Arus Kas, Buku Besar, Jurnal Umum & Penyusutan Aset otomatis',
      'Perhitungan Pajak Pro: PPN 11%, Pajak Daerah (PB1/PBJT), PPh Jasa/Sewa & Rekap Coretax siap lapor',
    ],
    zeroAiTokenNote:
      'Hemat besar dibanding beli fitur Pro secara terpisah. Modul tambahan seperti Gudang/Cabang ekstra, Web Profil, Pegawai, dan QR Meja/Dapur bisa ditambah sesuai kebutuhan.',
  },
];

export const ADDON_DEFINITIONS: AddOnDefinition[] = [
  // ---- INCLUDED IN ALL PLANS (Kept for entitlement backward-compatibility; hidden from paid add-on store) ----
  {
    code: 'ADDON_THERMAL_RECEIPT',
    name: 'Cetak Struk Thermal (58mm / 80mm)',
    shortLabel: 'Cetak Struk',
    description:
      'Pencetakan struk belanja ke printer thermal Bluetooth/USB 58mm & 80mm dengan logo usaha dan catatan toko. Sudah termasuk di semua paket.',
    monthlyPrice: '0.0000',
    annualPrice: '0.0000',
    lifetimePrice: '0.0000',
    supportsLifetime: true,
    includedInPlans: ['BASIC', 'PRO'],
    includedInAllPlans: true,
  },
  {
    code: 'ADDON_PRICING_SIMULATOR',
    name: 'Simulasi Harga Jual & Ubah Harga Massal',
    shortLabel: 'Simulasi Harga',
    description:
      'Hitung harga jual aman dari modal barang, biaya usaha, dan target margin keuntungan. Sudah termasuk di semua paket.',
    monthlyPrice: '0.0000',
    annualPrice: '0.0000',
    lifetimePrice: '0.0000',
    supportsLifetime: true,
    includedInPlans: ['BASIC', 'PRO'],
    includedInAllPlans: true,
  },
  {
    code: 'ADDON_PROMO_CRM',
    name: 'Promo Diskon, Harga Grosir & Pelanggan',
    shortLabel: 'Promo & Pelanggan',
    description:
      'Atur promo diskon berbatas waktu, harga grosir bertingkat, buku kasbon, dan riwayat belanja pelanggan. Sudah termasuk di semua paket.',
    monthlyPrice: '0.0000',
    annualPrice: '0.0000',
    lifetimePrice: '0.0000',
    supportsLifetime: true,
    includedInPlans: ['BASIC', 'PRO'],
    includedInAllPlans: true,
  },

  // ---- PRO FEATURES (Included in PRO; Optional Add-On for BASIC users) ----
  {
    code: 'ADDON_INVENTORY_PRO',
    name: 'Pergudangan Pro (Gudang & Rak, Stok Opname, FMI/SMI/DMI)',
    shortLabel: 'Gudang Pro & Opname',
    description:
      'Pisahkan sisa stok gudang dan stok di rak pajangan, jalankan perhitungan Stok Opname, analisis barang laris/lambat (FMI, SMI, DMI), serta resep bahan baku.',
    monthlyPrice: '29000.0000',
    annualPrice: '290000.0000',
    lifetimePrice: '550000.0000',
    supportsLifetime: true,
    includedInPlans: ['PRO'],
    catalogGroup: 'PRO_UPGRADE',
    badgeLabel: 'Termasuk di Pro',
  },
  {
    code: 'ADDON_PURCHASE_ORDER',
    name: 'Pesanan Supplier (PO) & Hutang Tempo',
    shortLabel: 'Pesanan Supplier',
    description:
      'Buat surat pesanan belanja ke supplier, cetak PDF pesanan, masukkan ongkir ke modal barang, dan pantau jatuh tempo hutang.',
    monthlyPrice: '19000.0000',
    annualPrice: '190000.0000',
    lifetimePrice: '350000.0000',
    supportsLifetime: true,
    includedInPlans: ['PRO'],
    catalogGroup: 'PRO_UPGRADE',
    badgeLabel: 'Termasuk di Pro',
  },
  {
    code: 'ADDON_ACCOUNTING_PRO',
    name: 'Pembukuan Pro Lengkap & Penyusutan Aset',
    shortLabel: 'Pembukuan Pro',
    description:
      'Laporan Neraca Usaha, Arus Kas, Perubahan Modal, Buku Besar, Jurnal Umum & penyusutan aset peralatan otomatis.',
    monthlyPrice: '29000.0000',
    annualPrice: '290000.0000',
    lifetimePrice: '550000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'ACCOUNTING_FULL',
    includedInPlans: ['PRO'],
    catalogGroup: 'PRO_UPGRADE',
    badgeLabel: 'Termasuk di Pro',
  },
  {
    code: 'ADDON_TAX_CORETAX',
    name: 'Perhitungan Pajak Pro (PPN 11%, Pajak Daerah & Coretax)',
    shortLabel: 'Pajak Pro',
    description:
      'Hitung PPN 11% DPP Nilai Lain, Pajak Daerah (PB1 Restoran/PBJT), potongan PPh Jasa/Sewa, dan ekspor rekap Coretax.',
    monthlyPrice: '25000.0000',
    annualPrice: '250000.0000',
    lifetimePrice: '450000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'TAX_CORETAX',
    includedInPlans: ['PRO'],
    catalogGroup: 'PRO_UPGRADE',
    badgeLabel: 'Termasuk di Pro',
  },

  // ---- MODULAR EXPANSION ADD-ONS (Optional for both BASIC & PRO) ----
  {
    code: 'ADDON_EXTRA_WAREHOUSE',
    name: 'Tambah +1 Gudang Penyimpanan',
    shortLabel: 'Tambah Gudang',
    description:
      'Tambah 1 lokasi gudang penyimpanan terpisah untuk memantau stok induk dan kirim barang ke rak atau toko.',
    monthlyPrice: '29000.0000',
    annualPrice: '290000.0000',
    lifetimePrice: '550000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'MULTI_BRANCH',
    includedInPlans: [],
    catalogGroup: 'EXPANSION',
  },
  {
    code: 'ADDON_EXTRA_BRANCH',
    name: 'Tambah +1 Cabang Usaha & Pindah Stok',
    shortLabel: 'Tambah Cabang',
    description:
      'Tambah 1 lokasi cabang baru, pantau stok lintas cabang, kirim stok antar cabang & lihat laporan gabungan.',
    monthlyPrice: '49000.0000',
    annualPrice: '490000.0000',
    lifetimePrice: '890000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'MULTI_BRANCH',
    includedInPlans: [],
    catalogGroup: 'EXPANSION',
  },
  {
    code: 'ADDON_LANDING_PAGE',
    name: 'Tambah Halaman Web Profil / Landing Page Usaha',
    shortLabel: 'Tambah Landing Page',
    description:
      'Halaman web profil usaha & katalog produk online (/toko/nama-usaha) yang langsung menyesuaikan jenis UMKM Anda.',
    monthlyPrice: '19000.0000',
    annualPrice: '190000.0000',
    lifetimePrice: '350000.0000',
    supportsLifetime: true,
    badgeLabel: 'Gratis Penyiapan Awal',
    includedInPlans: [],
    catalogGroup: 'EXPANSION',
  },
  {
    code: 'ADDON_EXTRA_STAFF',
    name: 'Tambah +1 Akun Pegawai',
    shortLabel: 'Tambah Pegawai',
    description:
      'Tambah kursi akun kasir, petugas gudang, atau staf pembukuan di luar kuota bawaan paket.',
    monthlyPrice: '9000.0000',
    annualPrice: '90000.0000',
    lifetimePrice: '150000.0000',
    supportsLifetime: true,
    includedInPlans: [],
    catalogGroup: 'EXPANSION',
  },
  {
    code: 'ADDON_RESTO_QR_KDS',
    name: 'Tambah QR Meja & Layar Dapur (KDS)',
    shortLabel: 'QR Meja & Dapur',
    description:
      'Khusus Restoran & Kedai: pelanggan pesan langsung dari QR Meja, pesanan tampil di Layar Dapur (KDS), pisah tagihan & pindah meja.',
    monthlyPrice: '39000.0000',
    annualPrice: '390000.0000',
    lifetimePrice: '750000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'QR_TABLE_KITCHEN',
    includedInPlans: [],
    catalogGroup: 'OPERATIONAL',
  },
  {
    code: 'ADDON_NON_CASH_PAYMENT',
    name: 'QRIS Dinamis Otomatis (DOKU) & Layar Pelanggan',
    shortLabel: 'QRIS Dinamis',
    description:
      'Terima QRIS Dinamis yang langsung terverifikasi otomatis oleh sistem via DOKU beserta Layar Pelanggan kasir. (Tanpa modul ini, kasir tetap bisa pakai Tunai & QRIS Instan Statis).',
    monthlyPrice: '19000.0000',
    annualPrice: '190000.0000',
    lifetimePrice: '350000.0000',
    supportsLifetime: true,
    includedInPlans: [],
    catalogGroup: 'OPERATIONAL',
  },
  {
    code: 'ADDON_WA_FONNTE',
    name: 'WhatsApp Otomatis (Kirim Nota & Pengingat Massal)',
    shortLabel: 'WA Otomatis',
    description:
      'Kirim struk belanja, status pesanan, dan pengingat tagihan ke WhatsApp pelanggan secara otomatis. Mulai Rp35rb/bln (1.000 pesan) atau Rp70rb/bln (10.000 pesan).',
    monthlyPrice: '35000.0000',
    annualPrice: '350000.0000',
    lifetimePrice: null,
    supportsLifetime: false,
    lifetimeNote: 'Hanya tersedia langganan bulanan atau tahunan karena memakai kuota kirim pesan otomatis.',
    quotaLabel: '1.000 pesan/bln (Rp35rb) · 10.000 pesan/bln (Rp70rb)',
    badgeLabel: 'Bulanan / Tahunan',
    includedInPlans: [],
    catalogGroup: 'OPERATIONAL',
  },
];

export const WA_FONNTE_QUOTA_TIERS: Record<
  WaFonnteQuotaTier,
  { tier: WaFonnteQuotaTier; monthlyLimit: number; monthlyPrice: string; label: string; shortPrice: string }
> = {
  '1000': {
    tier: '1000',
    monthlyLimit: 1000,
    monthlyPrice: '35000.0000',
    label: '1.000 pesan/bulan',
    shortPrice: 'Rp35rb/bln',
  },
  '10000': {
    tier: '10000',
    monthlyLimit: 10000,
    monthlyPrice: '70000.0000',
    label: '10.000 pesan/bulan',
    shortPrice: 'Rp70rb/bln',
  },
};

export function resolveWaFonnteMonthlyPrice(tier?: WaFonnteQuotaTier): string {
  return tier === '10000'
    ? WA_FONNTE_QUOTA_TIERS['10000'].monthlyPrice
    : WA_FONNTE_QUOTA_TIERS['1000'].monthlyPrice;
}

export function resolveWaFonnteMonthlyLimit(tier?: WaFonnteQuotaTier): number {
  return tier === '10000' ? 10000 : 1000;
}

export const BASIC_UPSELL_THRESHOLD = new Decimal('98000');
export const PRO_UPSELL_THRESHOLD = new Decimal('98000');
export const EXPERT_UPSELL_THRESHOLD = new Decimal('9999999');

export interface HybridPricingCalculation {
  planCode: ActiveSubscriptionPlanCode;
  billingCycle: BillingCycle;
  basePlanMonthly: string;
  paidAddOnsMonthly: string;
  effectiveMonthlySubtotal: string;
  billingSubtotal: string;
  lifetimeBaseSubtotal: string;
  recurringAddOnsMonthly: string;
  recurringOnlyAddOns: AddOnModuleCode[];
  annualDiscountAmount: string;
  dppNilaiLain: string; // PMK 131/2024: 11/12
  ppnAmount: string; // 12% x DPP = 11% effective
  grandTotal: string;
  smartUpsellRecommendation: string | null;
  billableAddOns: AddOnModuleCode[];
  includedAddOns: AddOnModuleCode[];
}

export function getHybridPlan(planCode?: SubscriptionPlanCode | string | null): HybridPlanDefinition {
  const normalized = normalizeSubscriptionPlanCode(planCode);
  return HYBRID_PLANS.find((p) => p.code === normalized) ?? HYBRID_PLANS[0];
}

export function getAddOnDefinition(code: AddOnModuleCode): AddOnDefinition {
  return ADDON_DEFINITIONS.find((a) => a.code === code) ?? ADDON_DEFINITIONS[0];
}

/**
 * Calculates exact Hybrid Subscription Pricing (Basic/Pro + Non-overlapping Add-Ons + Quantities)
 * across MONTHLY, ANNUAL (pay 10 months / free 2 months), and LIFETIME (1x one-time + recurring-only server add-ons)
 * with PMK 131/2024 PPN (12% x 11/12) and Smart Upsell Recommendations.
 */
export function calculateHybridPricing(params: {
  planCode: SubscriptionPlanCode;
  selectedAddOns: AddOnModuleCode[];
  billingCycle: BillingCycle;
  extraWarehouseQty?: number;
  extraBranchQty?: number;
  extraStaffQty?: number;
  waFonnteQuotaTier?: WaFonnteQuotaTier;
}): HybridPricingCalculation {
  const normalizedPlanCode = normalizeSubscriptionPlanCode(params.planCode);
  const plan = getHybridPlan(normalizedPlanCode);
  const basePlanMonthly = new Decimal(plan.monthlyPrice);
  const includedSet = new Set<AddOnModuleCode>(plan.includedAddOns);

  const uniqueAddOns = Array.from(new Set(params.selectedAddOns));
  const billableAddOns = uniqueAddOns.filter((code) => !includedSet.has(code));

  let paidAddOnsMonthly = new Decimal(0);
  let lifetimeAddOnsTotal = new Decimal(0);
  let recurringAddOnsMonthly = new Decimal(0);
  const recurringOnlyAddOns: AddOnModuleCode[] = [];

  for (const code of billableAddOns) {
    const def = getAddOnDefinition(code);
    let qty = 1;
    let unitMonthlyPrice = def.monthlyPrice;
    if (code === 'ADDON_EXTRA_WAREHOUSE') {
      qty = Math.max(1, params.extraWarehouseQty ?? 1);
    } else if (code === 'ADDON_EXTRA_BRANCH') {
      qty = Math.max(1, params.extraBranchQty ?? 1);
    } else if (code === 'ADDON_EXTRA_STAFF') {
      qty = Math.max(1, params.extraStaffQty ?? 1);
    } else if (code === 'ADDON_WA_FONNTE') {
      unitMonthlyPrice = resolveWaFonnteMonthlyPrice(params.waFonnteQuotaTier);
    }
    const lineCost = new Decimal(unitMonthlyPrice).times(qty);
    paidAddOnsMonthly = paidAddOnsMonthly.plus(lineCost);

    if (def.supportsLifetime && def.lifetimePrice) {
      lifetimeAddOnsTotal = lifetimeAddOnsTotal.plus(new Decimal(def.lifetimePrice).times(qty));
    } else {
      recurringOnlyAddOns.push(code);
      recurringAddOnsMonthly = recurringAddOnsMonthly.plus(lineCost);
    }
  }

  const rawMonthlyTotal = basePlanMonthly.plus(paidAddOnsMonthly);

  let billingSubtotal = rawMonthlyTotal;
  let annualDiscountAmount = new Decimal(0);
  let effectiveMonthlySubtotal = rawMonthlyTotal;
  let lifetimeBaseSubtotal = new Decimal(0);

  if (params.billingCycle === 'ANNUAL') {
    const grossForYear = rawMonthlyTotal.times(12);
    // Gratis 2 bulan (bayar 10 bulan untuk 12 bulan = hemat ~16.7%)
    annualDiscountAmount = rawMonthlyTotal.times(2).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    billingSubtotal = grossForYear.minus(annualDiscountAmount);
    effectiveMonthlySubtotal = billingSubtotal.div(12).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  } else if (params.billingCycle === 'LIFETIME') {
    lifetimeBaseSubtotal = new Decimal(plan.lifetimePrice).plus(lifetimeAddOnsTotal);
    billingSubtotal = lifetimeBaseSubtotal.plus(recurringAddOnsMonthly);
    effectiveMonthlySubtotal = recurringAddOnsMonthly;
  }

  // PMK 131/2024 PPN = 12% x (11/12 x Subtotal)
  const dppNilaiLain = billingSubtotal.times(11).div(12).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const ppnAmount = dppNilaiLain.times('0.12').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const grandTotal = billingSubtotal.plus(ppnAmount);

  let smartUpsellRecommendation: string | null = null;
  if (normalizedPlanCode === 'BASIC' && rawMonthlyTotal.gt(BASIC_UPSELL_THRESHOLD)) {
    smartUpsellRecommendation =
      'Lebih hemat langsung pilih Paket Pro Rp99.000/bln (Rp990.000/tahun)! Sudah termasuk Pergudangan Pro (Gudang/Rak, Opname, FMI/SMI/DMI), Pembukuan Pro, Pajak Pro & 4 akun pegawai.';
  }

  return {
    planCode: normalizedPlanCode,
    billingCycle: params.billingCycle,
    basePlanMonthly: basePlanMonthly.toFixed(4),
    paidAddOnsMonthly: paidAddOnsMonthly.toFixed(4),
    effectiveMonthlySubtotal: effectiveMonthlySubtotal.toFixed(4),
    billingSubtotal: billingSubtotal.toFixed(4),
    lifetimeBaseSubtotal: lifetimeBaseSubtotal.toFixed(4),
    recurringAddOnsMonthly: recurringAddOnsMonthly.toFixed(4),
    recurringOnlyAddOns,
    annualDiscountAmount: annualDiscountAmount.toFixed(4),
    dppNilaiLain: dppNilaiLain.toFixed(4),
    ppnAmount: ppnAmount.toFixed(4),
    grandTotal: grandTotal.toFixed(4),
    smartUpsellRecommendation,
    billableAddOns,
    includedAddOns: plan.includedAddOns,
  };
}

/**
 * Resolves effective active Add-Ons for a tenant based on its normalized SubscriptionPlanCode (BASIC/PRO)
 * + activeAddOns (plus backward-compatible inference from legacy activeModules).
 */
export function resolveTenantEffectiveAddOns(
  tenant: Partial<Pick<Tenant, 'subscriptionPlan' | 'activeAddOns' | 'activeModules'>>
): Set<AddOnModuleCode> {
  const legacy = tenant.activeModules ?? [];
  const effective = new Set<AddOnModuleCode>(tenant.activeAddOns ?? []);
  const inferredPlan: ActiveSubscriptionPlanCode = tenant.subscriptionPlan
    ? normalizeSubscriptionPlanCode(tenant.subscriptionPlan)
    : legacy.includes('ACCOUNTING_FULL') || legacy.includes('TAX_CORETAX')
    ? 'PRO'
    : 'BASIC';

  const plan = getHybridPlan(inferredPlan);
  for (const mod of plan.includedAddOns) {
    effective.add(mod);
  }

  // Backward-compatible legacy module mapping
  if (legacy.includes('QR_TABLE_KITCHEN')) effective.add('ADDON_RESTO_QR_KDS');
  if (legacy.includes('ACCOUNTING_FULL')) effective.add('ADDON_ACCOUNTING_PRO');
  if (legacy.includes('TAX_CORETAX')) effective.add('ADDON_TAX_CORETAX');
  if (legacy.includes('MULTI_BRANCH')) effective.add('ADDON_EXTRA_BRANCH');

  return effective;
}

export function tenantHasAddOn(
  tenant: Partial<Pick<Tenant, 'subscriptionPlan' | 'activeAddOns' | 'activeModules'>>,
  code: AddOnModuleCode
): boolean {
  return resolveTenantEffectiveAddOns(tenant).has(code);
}

/**
 * Maps a Hybrid Plan + Add-Ons back to legacy FeatureModule['code'][] for backward compatibility.
 */
export function deriveLegacyModulesFromHybrid(
  planCode: SubscriptionPlanCode,
  addOns: AddOnModuleCode[]
): FeatureModule['code'][] {
  const plan = getHybridPlan(planCode);
  const set = new Set<FeatureModule['code']>(plan.includedLegacyModules);
  set.add('POS_BASIC');
  for (const code of addOns) {
    const def = getAddOnDefinition(code);
    if (def.unlocksLegacyModule) {
      set.add(def.unlocksLegacyModule);
    }
  }
  return Array.from(set);
}

/**
 * Enforces commercial plan entitlements strictly on both DEMO and REAL workspaces.
 * Specifically: if a tenant does NOT have ADDON_EXTRA_BRANCH or ADDON_EXTRA_WAREHOUSE (or legacy MULTI_BRANCH),
 * the workspace is strictly single-location (1 primary outlet, no multi-branch switcher,
 * and no inter-branch stock transfers).
 */
export function enforceWorkspacePlanEntitlements(
  workspace: TenantWorkspaceData
): TenantWorkspaceData {
  const normalizedPlan = normalizeSubscriptionPlanCode(workspace.tenant.subscriptionPlan);
  const normalizedWorkspace: TenantWorkspaceData =
    workspace.tenant.subscriptionPlan === normalizedPlan
      ? workspace
      : {
          ...workspace,
          tenant: {
            ...workspace.tenant,
            subscriptionPlan: normalizedPlan,
          },
        };

  const allowMultiLocation =
    tenantHasAddOn(normalizedWorkspace.tenant, 'ADDON_EXTRA_BRANCH') ||
    tenantHasAddOn(normalizedWorkspace.tenant, 'ADDON_EXTRA_WAREHOUSE');
  if (allowMultiLocation) {
    return normalizedWorkspace;
  }

  const allBranches = normalizedWorkspace.branches ?? [];
  if (allBranches.length <= 1) {
    return {
      ...normalizedWorkspace,
      stockTransfers: [],
    };
  }

  const primaryBranch =
    allBranches.find((b) => b.isDefault) ??
    allBranches.find((b) => b.branchType === 'OUTLET') ??
    allBranches[0];

  const singleBranch = {
    ...primaryBranch,
    isDefault: true,
    name:
      primaryBranch.branchType === 'CENTRAL_WAREHOUSE'
        ? normalizedWorkspace.tenant.name
        : primaryBranch.name,
  };

  const primaryBranchStocks = (normalizedWorkspace.branchStocks ?? []).filter(
    (bs) => bs.branchId === singleBranch.id
  );

  return {
    ...normalizedWorkspace,
    branches: [singleBranch],
    branchStocks: primaryBranchStocks,
    stockTransfers: [],
  };
}

const PROPERTY_RENTAL_VERTICALS: BusinessVertical[] = [
  'KOST_KONTRAKAN',
  'HOMESTAY_VILLA',
  'RENTAL_KENDARAAN',
  'SEWA_GARASI',
  'SEWA_LAPANGAN',
];

const SERVICE_SKILL_VERTICALS: BusinessVertical[] = [
  'FREELANCE',
  'BIMBEL_KURSUS_GYM',
  'BARBERSHOP',
  'SALON_KECANTIKAN',
  'SPA_WELLNESS',
  'BARBERSHOP_SALON',
  'LAUNDRY',
  'CUCI_KENDARAAN',
];

const FNB_VERTICALS: BusinessVertical[] = [
  'RESTORAN',
  'KEDAI_MAKAN',
  'BAKERY_CATERING',
];

/**
 * Tailors Paket Basic and Paket Pro taglines & feature highlights so UMKM owners
 * only see capabilities genuinely relevant to their active business vertical
 * (e.g., Kost/Rental owners see Kamar/Unit & Tagihan Sewa instead of Gudang/Rak/Opname).
 */
export function getVerticalAwarePlanCopy(
  plan: HybridPlanDefinition,
  vertical?: BusinessVertical
): { tagline: string; highlights: string[] } {
  if (!vertical) {
    return { tagline: plan.tagline, highlights: plan.highlights };
  }

  if (PROPERTY_RENTAL_VERTICALS.includes(vertical)) {
    if (plan.code === 'BASIC') {
      return {
        tagline:
          'Lengkap untuk operasional sewa & properti: catat kamar/unit/armada, tagihan sewa, uang muka (DP), kuitansi WA & pajak UMKM untuk 2 akun.',
        highlights: [
          '1 Lokasi Usaha & hingga 2 Akun (Pemilik + 1 Penjaga/Admin) dengan pengaturan hak akses',
          'Kelola status kamar/unit/armada, jadwal check-in/out, uang muka (DP), dan pembayaran Tunai atau QRIS',
          'Kirim kuitansi sewa, tagihan jatuh tempo, dan bukti bayar langsung ke WhatsApp atau PDF',
          'Data lengkap penyewa/tamu, catatan deposit, dan promo tarif sewa jangka panjang',
          'Pantau omzet bebas pajak UMKM Rp500 Juta, PPh Final 0,5%, dan laporan kas bulanan',
        ],
      };
    }
    return {
      tagline:
        'Kontrol penuh usaha sewa & properti: pembukuan lengkap (Neraca & Arus Kas), penyusutan aset bangunan/armada, dan pajak sewa/daerah untuk 4 akun.',
      highlights: [
        'Semua fitur Paket Basic + hingga 4 Akun (Pemilik + 3 Staf) dengan log aktivitas keamanan',
        'Pantau seluruh tagihan sewa, piutang tertunggak, dan biaya perawatan unit/armada terukur',
        'Pembukuan Pro Lengkap: Neraca Usaha, Arus Kas, Buku Besar, Jurnal Umum & Penyusutan Aset otomatis',
        'Perhitungan Pajak Pro: PPh Final Sewa (Pasal 4 ayat 2), PBJT Hotel/Parkir, PPN 11% & Rekap Coretax',
        'Siap ekspansi ke multi-lokasi properti/cabang dan pengingat tagihan WA otomatis kapan saja',
      ],
    };
  }

  if (SERVICE_SKILL_VERTICALS.includes(vertical)) {
    if (plan.code === 'BASIC') {
      return {
        tagline:
          'Lengkap untuk usaha jasa & keahlian: kasir layanan/antrean, invoice klien, cetak nota & WA, data pelanggan & pajak UMKM untuk 2 akun.',
        highlights: [
          '1 Lokasi Usaha & hingga 2 Akun (Pemilik + 1 Staf) dengan kontrol hak akses',
          'Kasir cepat layanan & paket jasa, antrean/jadwal pelanggan, bayar Tunai, Transfer & QRIS Instan',
          'Cetak nota 58mm/80mm, unduh invoice PDF resmi & bagikan bukti bayar langsung ke WhatsApp',
          'Atur promo paket hemat, poin member, riwayat kunjungan pelanggan & catatan kasbon',
          'Pantau omzet bebas pajak Rp500 Juta, PPh Final 0,5%, dan laporan laba usaha bulanan',
        ],
      };
    }
    return {
      tagline:
        'Kontrol penuh bisnis jasa berkembang: pembukuan lengkap, kontrol bahan habis pakai, penyusutan alat kerja & pajak jasa untuk 4 akun.',
      highlights: [
        'Semua fitur Paket Basic + hingga 4 Akun (Pemilik + 3 Staf) dengan catatan shift & komisi',
        'Pantau bahan habis pakai (stok operasional), pembelian supplier & cek barang laris/mengendap',
        'Pembukuan Pro Lengkap: Neraca Usaha, Arus Kas, Buku Besar, Jurnal Umum & Penyusutan Peralatan',
        'Perhitungan Pajak Pro: PPh Jasa (Pasal 21/23), PBJT Hiburan/Spa, PPN 11% & Rekap Coretax',
        'Siap tambah cabang, halaman profil & booking online, serta notifikasi WA otomatis',
      ],
    };
  }

  if (FNB_VERTICALS.includes(vertical)) {
    if (plan.code === 'BASIC') {
      return {
        tagline:
          'Lengkap untuk restoran, kedai & kafe: kasir menu cepat dengan pilihan gula/es/pedas, cetak struk dapur & pelanggan, promo & pajak UMKM untuk 2 akun.',
        highlights: [
          '1 Outlet Usaha & hingga 2 Akun (Pemilik + 1 Kasir) dengan pengaturan hak akses',
          'Kasir menu cepat dengan opsi ukuran, level pedas, gula/es & catatan dapur, bayar Tunai atau QRIS',
          'Cetak struk 58mm/80mm, nota PDF & kirim struk pelanggan langsung ke WhatsApp',
          'Atur promo menu paket bundling, Beli 2 Gratis 1, poin member & hitung modal resep (HPP)',
          'Pantau omzet bebas pajak Rp500 Juta, PPh Final 0,5%, dan ringkasan kas & laba harian',
        ],
      };
    }
    return {
      tagline:
        'Kontrol penuh dapur & outlet F&B: potong stok bahan baku otomatis per porsi, stok opname dapur, pembukuan lengkap & PB1 10% untuk 4 akun.',
      highlights: [
        'Semua fitur Paket Basic + hingga 4 Akun (Pemilik + 3 Staf Kasir/Dapur) dengan tutup shift',
        'Kontrol Bahan Baku & Resep (BOM): potong stok otomatis tiap porsi terjual, Stok Opname & Pesanan Supplier',
        'Analisis Menu Laris & Kurang Laku otomatis untuk cegah bahan baku terbuang',
        'Pembukuan Pro Lengkap: Neraca Usaha, Arus Kas, Buku Besar, Jurnal Umum & Penyusutan Aset Dapur',
        'Perhitungan Pajak Pro: Pajak Restoran (PB1 10%), Service Charge, PPN 11% & Rekap Coretax siap lapor',
      ],
    };
  }

  return { tagline: plan.tagline, highlights: plan.highlights };
}

