/**
 * KasirAkun UMKM — Hybrid Subscription Bundling (LITE Rp39rb, BASIC Rp79rb, PRO Rp149rb, EXPERT Rp229rb + Lifetime 1x Bayar)
 * + Modular Add-Ons terkalibrasi standar pasar UMKM Indonesia (setiap paket selalu lebih hemat dari beli eceran).
 * Strictly Decimal.js — 100% Zero AI Token cost on all core plans.
 */

import Decimal from 'decimal.js';
import type {
  AddOnModuleCode,
  BillingCycle,
  FeatureModule,
  SubscriptionPlanCode,
  Tenant,
  TenantWorkspaceData,
  WaFonnteQuotaTier,
} from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface HybridPlanDefinition {
  code: SubscriptionPlanCode;
  name: string;
  tagline: string;
  badge?: string;
  recommendedLifetime?: boolean;
  monthlyPrice: string; // NUMERIC(19,4)
  annualPrice: string; // NUMERIC(19,4) - 10x monthly (gratis 2 bulan)
  annualMonthlyEquivalent: string; // annualPrice / 12
  lifetimePrice: string; // NUMERIC(19,4) - 1x bayar selamanya
  maxBranches: number;
  maxStaff: number;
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
  includedInPlans: SubscriptionPlanCode[];
}

export const HYBRID_PLANS: HybridPlanDefinition[] = [
  {
    code: 'LITE',
    name: 'Paket LITE',
    tagline:
      'Usaha perorangan dengan kasir tunai cepat, catat biaya operasional harian, dan laporan untung-rugi sederhana.',
    badge: 'Mulai Hemat',
    monthlyPrice: '39000.0000',
    annualPrice: '390000.0000',
    annualMonthlyEquivalent: '32500.0000',
    lifetimePrice: '790000.0000',
    maxBranches: 1,
    maxStaff: 1,
    includedAddOns: [],
    includedLegacyModules: ['POS_BASIC'],
    highlights: [
      '1 Lokasi Usaha & 1 Akun Pemilik dengan tampilan ringkas siap pakai',
      'Kasir tunai cepat, tetap bisa dipakai saat internet putus, dan bisa tanpa printer struk',
      'Unduh bukti transaksi PDF dan bagikan langsung ke WhatsApp pelanggan',
      'Catatan biaya operasional harian & laporan untung-rugi sederhana (harian sampai tahunan)',
      'Bebas tambah fitur tambahan seperti Cetak Struk (+12rb) atau Pesanan Supplier (+19rb) kapan saja',
    ],
    zeroAiTokenNote: 'Solusi paling hemat untuk mulai merapikan catatan jualan dan keuntungan harian.',
  },
  {
    code: 'BASIC',
    name: 'Paket BASIC',
    tagline:
      'Hemat dari beli terpisah & Rekomendasi Bayar Sekali: sudah termasuk cetak struk, simulasi harga jual, dan 3 akun staf.',
    badge: 'Rekomendasi Hemat',
    recommendedLifetime: true,
    monthlyPrice: '79000.0000',
    annualPrice: '790000.0000',
    annualMonthlyEquivalent: '65833.0000',
    lifetimePrice: '1490000.0000',
    maxBranches: 1,
    maxStaff: 3,
    includedAddOns: ['ADDON_NON_CASH_PAYMENT', 'ADDON_THERMAL_RECEIPT', 'ADDON_PRICING_SIMULATOR'],
    includedLegacyModules: ['POS_BASIC'],
    highlights: [
      '1 Lokasi Usaha & hingga 3 Akun Staf/Kasir dengan catatan pergantian shift',
      'Sudah termasuk Pembayaran Non-Tunai QRIS Dinamis & Layar Pelanggan kasir',
      'Sudah termasuk Cetak Struk 58mm/80mm + Simulasi Harga Jual & Ubah Harga Massal',
      'Kulakan cepat, kontrol buka/tutup laci kasir otomatis, serta buku piutang pelanggan',
      'Pilihan paling pas untuk warung, toko, jasa, dan kedai berkembang dengan hemat paket Tahunan gratis 2 bulan',
    ],
    zeroAiTokenNote: 'Lebih hemat dibanding Paket LITE ditambah fitur Cetak Struk & Simulasi Harga secara terpisah.',
  },
  {
    code: 'PRO',
    name: 'Paket PRO',
    tagline:
      'Hemat dari beli terpisah: pesanan supplier, stok & resep lengkap, harga grosir, promo pelanggan, dan 10 akun staf.',
    badge: 'Paling Populer',
    monthlyPrice: '149000.0000',
    annualPrice: '1490000.0000',
    annualMonthlyEquivalent: '124167.0000',
    lifetimePrice: '2790000.0000',
    maxBranches: 1,
    maxStaff: 10,
    includedAddOns: [
      'ADDON_NON_CASH_PAYMENT',
      'ADDON_THERMAL_RECEIPT',
      'ADDON_PRICING_SIMULATOR',
      'ADDON_PURCHASE_ORDER',
      'ADDON_INVENTORY_PRO',
      'ADDON_PROMO_CRM',
    ],
    includedLegacyModules: ['POS_BASIC'],
    highlights: [
      'Semua fitur BASIC + hingga 10 Akun Staf dengan pengaturan izin akses',
      'Sudah termasuk Pesanan Supplier, cetak PDF pesanan, hitung ongkir masuk modal & hutang tempo',
      'Stok Lengkap: resep bahan baku otomatis, satuan dus/pcs, cek fisik stok & pengingat belanja',
      'Harga grosir bertingkat, promo diskon, catatan pelanggan setia & hitung komisi tim',
      'Pantauan selisih laci kasir harian, retur barang & laporan keuangan harian terpadu',
    ],
    zeroAiTokenNote: 'Khusus Restoran/Kedai cukup tambah fitur QR Meja & Layar Dapur (+Rp39rb/bln).',
  },
  {
    code: 'EXPERT',
    name: 'Paket EXPERT',
    tagline:
      'Hemat dari beli terpisah: Pembukuan Lengkap SAK EMKM, Laporan Pajak UMKM 2026, plus hingga 20 akun staf.',
    monthlyPrice: '229000.0000',
    annualPrice: '2290000.0000',
    annualMonthlyEquivalent: '190833.0000',
    lifetimePrice: '4290000.0000',
    maxBranches: 1,
    maxStaff: 20,
    includedAddOns: [
      'ADDON_NON_CASH_PAYMENT',
      'ADDON_THERMAL_RECEIPT',
      'ADDON_PRICING_SIMULATOR',
      'ADDON_PURCHASE_ORDER',
      'ADDON_INVENTORY_PRO',
      'ADDON_PROMO_CRM',
      'ADDON_ACCOUNTING_PRO',
      'ADDON_TAX_CORETAX',
    ],
    includedLegacyModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
    highlights: [
      'Semua fitur PRO + hingga 20 Akun Staf dengan pengaturan hak akses tiap pegawai',
      'Pembukuan Lengkap: Neraca Usaha, Arus Kas, Perubahan Modal & Buku Besar otomatis',
      'Penyusutan aset peralatan otomatis & perhitungan potongan pajak PPh pada biaya usaha',
      'Kepatuhan Pajak UMKM 2026: pantau batas bebas pajak Rp500 Juta & rekap siap lapor pajak',
      'Hitung PPN 11%, Pajak Daerah restoran/kos & kolom pencatatan tambahan sesuai usaha',
    ],
    zeroAiTokenNote: 'Fitur QR Meja/Dapur & Cabang Tambahan tetap opsional agar biaya tetap ringan.',
  },
];

export const ADDON_DEFINITIONS: AddOnDefinition[] = [
  {
    code: 'ADDON_NON_CASH_PAYMENT',
    name: 'Pembayaran Non-Tunai (QRIS Dinamis DOKU & Layar Pelanggan)',
    shortLabel: 'QRIS Dinamis',
    description:
      'Terima pembayaran non-tunai cepat dengan QRIS Dinamis tervalidasi otomatis via DOKU (mendukung semua e-wallet & m-banking) beserta Layar Pelanggan kasir.',
    monthlyPrice: '19000.0000',
    annualPrice: '190000.0000',
    lifetimePrice: '350000.0000',
    supportsLifetime: true,
    includedInPlans: ['BASIC', 'PRO', 'EXPERT'],
  },
  {
    code: 'ADDON_THERMAL_RECEIPT',
    name: 'Cetak Struk Thermal (58mm / 80mm)',
    shortLabel: 'Cetak Struk',
    description:
      'Aktifkan pencetakan struk belanja ke printer thermal Bluetooth/USB 58mm & 80mm dengan logo usaha dan catatan kaki khusus.',
    monthlyPrice: '12000.0000',
    annualPrice: '120000.0000',
    lifetimePrice: '190000.0000',
    supportsLifetime: true,
    includedInPlans: ['BASIC', 'PRO', 'EXPERT'],
  },
  {
    code: 'ADDON_PRICING_SIMULATOR',
    name: 'Simulasi Harga Jual & Ubah Harga Massal',
    shortLabel: 'Simulasi Harga',
    description:
      'Hitung harga jual aman dari modal barang, biaya usaha, dan pajak agar jualan selalu untung, plus ubah harga banyak barang sekaligus.',
    monthlyPrice: '12000.0000',
    annualPrice: '120000.0000',
    lifetimePrice: '190000.0000',
    supportsLifetime: true,
    includedInPlans: ['BASIC', 'PRO', 'EXPERT'],
  },
  {
    code: 'ADDON_PURCHASE_ORDER',
    name: 'Pesanan Supplier & Catatan Hutang Tempo',
    shortLabel: 'Pesanan Supplier',
    description:
      'Buat surat pesanan belanja ke supplier, cetak PDF pesanan, masukkan ongkos kirim ke modal barang, dan pantau jatuh tempo hutang.',
    monthlyPrice: '19000.0000',
    annualPrice: '190000.0000',
    lifetimePrice: '350000.0000',
    supportsLifetime: true,
    includedInPlans: ['PRO', 'EXPERT'],
  },
  {
    code: 'ADDON_INVENTORY_PRO',
    name: 'Stok Lengkap (Resep Bahan, Dus/Pcs & Cek Fisik)',
    shortLabel: 'Stok Lengkap',
    description:
      'Potong stok bahan baku otomatis dari resep menu, atur satuan dus/pcs, lakukan cek fisik stok gudang, dan lihat perkiraan belanja ulang.',
    monthlyPrice: '29000.0000',
    annualPrice: '290000.0000',
    lifetimePrice: '550000.0000',
    supportsLifetime: true,
    includedInPlans: ['PRO', 'EXPERT'],
  },
  {
    code: 'ADDON_PROMO_CRM',
    name: 'Promo Diskon, Harga Grosir & Pelanggan Setia',
    shortLabel: 'Promo & Pelanggan',
    description:
      'Atur diskon %/Rp, promo beli bonus, paket hemat, harga grosir otomatis sesuai jumlah beli, buku kasbon & data pelanggan setia.',
    monthlyPrice: '25000.0000',
    annualPrice: '250000.0000',
    lifetimePrice: '450000.0000',
    supportsLifetime: true,
    includedInPlans: ['PRO', 'EXPERT'],
  },
  {
    code: 'ADDON_RESTO_QR_KDS',
    name: 'Khusus Kuliner: QR Meja Pesan Mandiri, Layar Dapur & Pisah Tagihan',
    shortLabel: 'QR Meja & Dapur',
    description:
      'Modul khusus Restoran & Kedai: pelanggan pesan langsung lewat QR Meja, tampilan pesanan di Layar Dapur, pisah tagihan, dan pindah/gabung meja.',
    monthlyPrice: '39000.0000',
    annualPrice: '390000.0000',
    lifetimePrice: '750000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'QR_TABLE_KITCHEN',
    includedInPlans: [],
  },
  {
    code: 'ADDON_WA_FONNTE',
    name: 'WhatsApp Otomatis (Kirim Pesan Massal & Nota Otomatis)',
    shortLabel: 'WA Otomatis',
    description:
      'Kirim struk belanja, status pesanan, dan pengingat tagihan ke WhatsApp pelanggan secara otomatis. Mulai Rp35rb/bln (1.000 pesan) atau Rp70rb/bln (10.000 pesan).',
    monthlyPrice: '35000.0000',
    annualPrice: '350000.0000',
    lifetimePrice: null,
    supportsLifetime: false,
    lifetimeNote: 'Hanya tersedia langganan bulanan atau tahunan karena memakai kuota kirim pesan otomatis.',
    quotaLabel: '1.000 pesan/bln (Rp35rb) · 10.000 pesan/bln (Rp70rb)',
    badgeLabel: 'Hanya Bulanan / Tahunan',
    includedInPlans: [],
  },
  {
    code: 'ADDON_ACCOUNTING_PRO',
    name: 'Pembukuan Lengkap & Penyusutan Aset',
    shortLabel: 'Pembukuan Pro',
    description:
      'Laporan Neraca, Arus Kas, Perubahan Modal, kesehatan keuangan usaha, Buku Besar & perhitungan penyusutan peralatan otomatis.',
    monthlyPrice: '59000.0000',
    annualPrice: '590000.0000',
    lifetimePrice: '1050000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'ACCOUNTING_FULL',
    includedInPlans: ['EXPERT'],
  },
  {
    code: 'ADDON_TAX_CORETAX',
    name: 'Laporan Pajak UMKM 2026 & Pajak Daerah',
    shortLabel: 'Pajak UMKM',
    description:
      'Pantau batas bebas pajak Rp500 Juta, hitung PPN 11%, Pajak Daerah restoran/kos, potongan PPh & rekap pajak siap lapor.',
    monthlyPrice: '35000.0000',
    annualPrice: '350000.0000',
    lifetimePrice: '650000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'TAX_CORETAX',
    includedInPlans: ['EXPERT'],
  },
  {
    code: 'ADDON_EXTRA_BRANCH',
    name: 'Tambah +1 Cabang / Gudang & Pindah Stok',
    shortLabel: 'Ekstra Cabang',
    description:
      'Tambah 1 lokasi cabang atau gudang baru, pantau stok semua cabang, kirim stok antar cabang & lihat laporan gabungan.',
    monthlyPrice: '49000.0000',
    annualPrice: '490000.0000',
    lifetimePrice: '890000.0000',
    supportsLifetime: true,
    unlocksLegacyModule: 'MULTI_BRANCH',
    includedInPlans: [],
  },
  {
    code: 'ADDON_EXTRA_STAFF',
    name: 'Tambah +1 Akun Pegawai',
    shortLabel: '+1 Pegawai',
    description:
      'Tambah akun kasir, petugas gudang, atau staf keuangan dengan pembatasan menu sesuai tugasnya.',
    monthlyPrice: '9000.0000',
    annualPrice: '90000.0000',
    lifetimePrice: '150000.0000',
    supportsLifetime: true,
    includedInPlans: [],
  },
  {
    code: 'ADDON_LANDING_PAGE',
    name: 'Halaman Profil Usaha & Katalog Online',
    shortLabel: 'Profil Usaha',
    description:
      'Halaman profil usaha & katalog produk online (/toko/nama-usaha) yang otomatis sesuai jenis UMKM Anda, dibantu penyiapan awal oleh tim kami.',
    monthlyPrice: '19000.0000',
    annualPrice: '190000.0000',
    lifetimePrice: '350000.0000',
    supportsLifetime: true,
    badgeLabel: 'Gratis Bantuan Penyiapan Awal',
    includedInPlans: [],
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

export const BASIC_UPSELL_THRESHOLD = new Decimal('78000');
export const PRO_UPSELL_THRESHOLD = new Decimal('148000');
export const EXPERT_UPSELL_THRESHOLD = new Decimal('228000');

export interface HybridPricingCalculation {
  planCode: SubscriptionPlanCode;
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

export function getHybridPlan(planCode: SubscriptionPlanCode): HybridPlanDefinition {
  return HYBRID_PLANS.find((p) => p.code === planCode) ?? HYBRID_PLANS[1];
}

export function getAddOnDefinition(code: AddOnModuleCode): AddOnDefinition {
  return ADDON_DEFINITIONS.find((a) => a.code === code) ?? ADDON_DEFINITIONS[0];
}

/**
 * Calculates exact Hybrid Subscription Pricing (Plan + Non-overlapping Add-Ons + Quantities)
 * across MONTHLY, ANNUAL (pay 10 months / free 2 months), and LIFETIME (1x one-time + recurring-only server add-ons)
 * with PMK 131/2024 PPN (12% x 11/12) and Smart Upsell Recommendations.
 */
export function calculateHybridPricing(params: {
  planCode: SubscriptionPlanCode;
  selectedAddOns: AddOnModuleCode[];
  billingCycle: BillingCycle;
  extraBranchQty?: number;
  extraStaffQty?: number;
  waFonnteQuotaTier?: WaFonnteQuotaTier;
}): HybridPricingCalculation {
  const plan = getHybridPlan(params.planCode);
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
    if (code === 'ADDON_EXTRA_BRANCH') {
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
    // Today's invoice = one-time Lifetime + 1st month of any server-based recurring add-on (WA Fonnte)
    billingSubtotal = lifetimeBaseSubtotal.plus(recurringAddOnsMonthly);
    effectiveMonthlySubtotal = recurringAddOnsMonthly;
  }

  // PMK 131/2024 PPN = 12% x (11/12 x Subtotal)
  const dppNilaiLain = billingSubtotal.times(11).div(12).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const ppnAmount = dppNilaiLain.times('0.12').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const grandTotal = billingSubtotal.plus(ppnAmount);

  let smartUpsellRecommendation: string | null = null;
  if (params.planCode === 'LITE' && rawMonthlyTotal.gt(BASIC_UPSELL_THRESHOLD)) {
    smartUpsellRecommendation =
      'Lebih hemat pilih Paket BASIC Rp79.000/bln (atau Bayar Sekali Rp1.490.000)! Sudah langsung termasuk Cetak Struk, Simulasi Harga & 3 Akun Staf.';
  } else if (params.planCode === 'BASIC' && rawMonthlyTotal.gt(PRO_UPSELL_THRESHOLD)) {
    smartUpsellRecommendation =
      'Lebih hemat pilih Paket PRO Rp149.000/bln (atau Bayar Sekali Rp2.790.000)! Sudah mencakup Pesanan Supplier, Stok Lengkap, Promo/Harga Grosir, Pantauan Shift Kasir & 10 Staf.';
  } else if (params.planCode === 'PRO' && rawMonthlyTotal.gt(EXPERT_UPSELL_THRESHOLD)) {
    smartUpsellRecommendation =
      'Lebih hemat pilih Paket EXPERT Rp229.000/bln (atau Bayar Sekali Rp4.290.000)! Sudah langsung mencakup Pembukuan Lengkap, Laporan Pajak UMKM 2026, serta 20 Staf.';
  }

  return {
    planCode: params.planCode,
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
 * Resolves effective active Add-Ons for a tenant based on its SubscriptionPlanCode + activeAddOns
 * (plus backward-compatible inference from legacy activeModules).
 */
export function resolveTenantEffectiveAddOns(
  tenant: Partial<Pick<Tenant, 'subscriptionPlan' | 'activeAddOns' | 'activeModules'>>
): Set<AddOnModuleCode> {
  const legacy = tenant.activeModules ?? [];
  const effective = new Set<AddOnModuleCode>(tenant.activeAddOns ?? []);
  const planCode: SubscriptionPlanCode =
    tenant.subscriptionPlan ??
    (legacy.includes('ACCOUNTING_FULL') && legacy.includes('TAX_CORETAX')
      ? 'EXPERT'
      : legacy.includes('QR_TABLE_KITCHEN')
      ? 'PRO'
      : 'BASIC');

  const plan = getHybridPlan(planCode);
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
 * Specifically: if a tenant does NOT have ADDON_EXTRA_BRANCH (or legacy MULTI_BRANCH),
 * the workspace is strictly single-location (1 primary outlet, no multi-branch switcher,
 * and no inter-branch stock transfers).
 */
export function enforceWorkspacePlanEntitlements(
  workspace: TenantWorkspaceData
): TenantWorkspaceData {
  const allowMultiBranch = tenantHasAddOn(workspace.tenant, 'ADDON_EXTRA_BRANCH');
  if (allowMultiBranch) {
    return workspace;
  }

  const allBranches = workspace.branches ?? [];
  if (allBranches.length <= 1) {
    return {
      ...workspace,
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
        ? workspace.tenant.name
        : primaryBranch.name,
  };

  const primaryBranchStocks = (workspace.branchStocks ?? []).filter(
    (bs) => bs.branchId === singleBranch.id
  );

  return {
    ...workspace,
    branches: [singleBranch],
    branchStocks: primaryBranchStocks,
    stockTransfers: [],
  };
}
