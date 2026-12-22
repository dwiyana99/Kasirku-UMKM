/**
 * Pure domain logic for Lifetime-Exclusive Maintenance Packages & Per-Account Unique Custom Menus.
 *
 * Rules:
 * - Public users CANNOT self-select or purchase Lifetime plans. Only Master Admin can grant `LIFETIME`.
 * - Once an account has `billingCycle === 'LIFETIME'`, it unlocks the exclusive "Layanan Maintenance" menu.
 * - Maintenance pricing (exact):
 *     - MONTHLY    : Rp 20.000 / bulan (30 hari)
 *     - SEMIANNUAL : Rp 100.000 / semester (180 hari · Hemat Rp 20.000)
 *     - ANNUAL     : Rp 175.000 / tahun (365 hari · Hemat Rp 65.000)
 * - Each Lifetime account can request & receive unique per-account custom menus/updates managed
 *   by Master Admin without affecting any other tenant.
 */

export type MaintenancePlanCode = 'MONTHLY' | 'SEMIANNUAL' | 'ANNUAL';

export interface MaintenancePlanOption {
  code: MaintenancePlanCode;
  name: string;
  shortLabel: string;
  periodLabel: string;
  description: string;
  badge?: string;
  price: number;
  priceDecimal: string;
  durationDays: number;
  savingsNote: string | null;
  recommended?: boolean;
}

export const LIFETIME_MAINTENANCE_PLANS: readonly MaintenancePlanOption[] = [
  {
    code: 'MONTHLY',
    name: 'Maintenance Bulanan',
    shortLabel: 'Per Bulan',
    periodLabel: 'bulan',
    description:
      'Fleksibel bayar per bulan untuk konsultasi WA, backup bulanan, update keamanan, dan dukungan menu kustom.',
    price: 20_000,
    priceDecimal: '20000.0000',
    durationDays: 30,
    savingsNote: null,
  },
  {
    code: 'SEMIANNUAL',
    name: 'Maintenance Per Semester',
    shortLabel: '6 Bulan (Semester)',
    periodLabel: '6 bulan',
    description:
      'Perlindungan perawatan 6 bulan penuh beserta backup rutin, konsultasi prioritas, dan permintaan menu kustom unik.',
    badge: 'Populer',
    price: 100_000,
    priceDecimal: '100000.0000',
    durationDays: 180,
    savingsNote: 'Hemat Rp 20.000 dibanding bayar bulanan',
    recommended: true,
  },
  {
    code: 'ANNUAL',
    name: 'Maintenance Per Tahun',
    shortLabel: '12 Bulan (Tahunan)',
    periodLabel: 'tahun',
    description:
      'Paling hemat untuk 12 bulan penuh: konsultasi tanpa batas, 12x backup bulanan, pembaruan fitur, dan prioritas menu kustom.',
    badge: 'Paling Hemat',
    price: 175_000,
    priceDecimal: '175000.0000',
    durationDays: 365,
    savingsNote: 'Hemat Rp 65.000 dibanding bayar bulanan',
  },
] as const;

export interface MaintenanceBenefitItem {
  id: string;
  title: string;
  description: string;
}

export const LIFETIME_MAINTENANCE_BENEFITS: readonly MaintenanceBenefitItem[] = [
  {
    id: 'consult',
    title: 'Konsultasi & Pendampingan Langsung',
    description:
      'Bantuan prioritas via WhatsApp bersama tim pengelola untuk pengaturan kasir, laporan keuangan, pajak UMKM, hingga kendala operasional harian.',
  },
  {
    id: 'monthly_backup',
    title: 'Backup Bulanan & Bantuan Pemulihan Data',
    description:
      'Pencadangan rutin data transaksi, katalog, dan arsip laporan bulanan ke penyimpanan cloud serta bantuan pemulihan jika perangkat rusak atau ganti.',
  },
  {
    id: 'custom_menu',
    title: 'Permintaan Menu & Fitur Kustom Unik per Akun',
    description:
      'Setiap akun Lifetime dapat meminta penambahan menu khusus, formulir catatan unik, atau penyesuaian alur kerja yang aktif hanya di akun usaha Anda (sesuai kapasitas sistem).',
  },
  {
    id: 'core_updates',
    title: 'Pembaruan Sistem & Keamanan Berkala',
    description:
      'Tetap mendapatkan pembaruan perbaikan bug, peningkatan kecepatan aplikasi, dan perlindungan keamanan terbaru.',
  },
  {
    id: 'health_audit',
    title: 'Pengecekan Kesehatan Data & Sinkronisasi',
    description:
      'Pemeriksaan berkala kesesuaian stok, jurnal akuntansi, serta kelancaran koneksi antar-perangkat kasir, dapur, dan layar pelanggan.',
  },
] as const;

export type LifetimeMaintenanceStatus =
  | 'NONE'
  | 'PENDING_CONFIRMATION'
  | 'ACTIVE'
  | 'EXPIRED';

export interface LifetimeMaintenanceSubscription {
  customerId: string;
  tenantId: string;
  planCode: MaintenancePlanCode | null;
  status: LifetimeMaintenanceStatus;
  startedAt: string | null;
  expiresAt: string | null;
  lastPaidAmount: number;
  pendingPlanCode?: MaintenancePlanCode | null;
  pendingRequestedAt?: string | null;
  pendingNote?: string | null;
  lastBackupCompletedAt?: string | null;
  updatedBy: string;
  updatedAt: string;
}

export type CustomMenuFieldType = 'TEXT' | 'NUMBER' | 'DATE' | 'SELECT' | 'CHECKBOX';

export interface LifetimeCustomMenuField {
  key: string;
  label: string;
  type: CustomMenuFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface LifetimeCustomMenuRecord {
  id: string;
  values: Record<string, string | number | boolean>;
  createdBy: string;
  createdAt: string;
}

export interface LifetimeCustomMenuItem {
  id: string;
  customerId: string;
  tenantId: string;
  title: string;
  slug: string;
  description: string;
  category: 'OPERASIONAL' | 'LAPORAN' | 'KATALOG' | 'LAINNYA';
  versionTag: string;
  enabled: boolean;
  fields: LifetimeCustomMenuField[];
  records: LifetimeCustomMenuRecord[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type CustomRequestStatus =
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'IN_PROGRESS'
  | 'ACTIVATED'
  | 'DECLINED';

export interface LifetimeCustomRequest {
  id: string;
  customerId: string;
  tenantId: string;
  tenantName: string;
  ownerEmail: string;
  title: string;
  description: string;
  urgency: 'NORMAL' | 'PRIORITAS';
  status: CustomRequestStatus;
  adminResponse: string;
  createdAt: string;
  updatedAt: string;
}

export function getMaintenancePlanOption(code: MaintenancePlanCode): MaintenancePlanOption {
  const found = LIFETIME_MAINTENANCE_PLANS.find((p) => p.code === code);
  if (!found) {
    throw new Error(`Paket maintenance tidak dikenal: ${code}`);
  }
  return found;
}

export function computeMaintenanceExpiryIso(
  planCode: MaintenancePlanCode,
  currentExpiresAtIso?: string | null,
  nowMs: number = Date.now(),
): { startedAt: string; expiresAt: string; durationDays: number; amount: number } {
  const plan = getMaintenancePlanOption(planCode);
  const currentExpMs = currentExpiresAtIso ? Date.parse(currentExpiresAtIso) : NaN;
  const baseMs = Number.isFinite(currentExpMs) && currentExpMs > nowMs ? currentExpMs : nowMs;
  const nextExpMs = baseMs + plan.durationDays * 24 * 60 * 60 * 1000;
  return {
    startedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nextExpMs).toISOString(),
    durationDays: plan.durationDays,
    amount: plan.price,
  };
}

export function evaluateMaintenanceStatus(
  sub: LifetimeMaintenanceSubscription | null | undefined,
  nowMs: number = Date.now(),
): {
  effectiveStatus: LifetimeMaintenanceStatus;
  isActive: boolean;
  daysRemaining: number;
  planName: string;
} {
  if (!sub || !sub.planCode) {
    return {
      effectiveStatus: sub?.status === 'PENDING_CONFIRMATION' ? 'PENDING_CONFIRMATION' : 'NONE',
      isActive: false,
      daysRemaining: 0,
      planName: 'Belum Aktif',
    };
  }
  const plan = getMaintenancePlanOption(sub.planCode);
  if (sub.status === 'PENDING_CONFIRMATION' && !sub.expiresAt) {
    return {
      effectiveStatus: 'PENDING_CONFIRMATION',
      isActive: false,
      daysRemaining: 0,
      planName: plan.name,
    };
  }
  const expMs = sub.expiresAt ? Date.parse(sub.expiresAt) : NaN;
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return {
      effectiveStatus: sub.status === 'PENDING_CONFIRMATION' ? 'PENDING_CONFIRMATION' : 'EXPIRED',
      isActive: false,
      daysRemaining: 0,
      planName: plan.name,
    };
  }
  const daysRemaining = Math.max(1, Math.ceil((expMs - nowMs) / (24 * 60 * 60 * 1000)));
  return {
    effectiveStatus: 'ACTIVE',
    isActive: true,
    daysRemaining,
    planName: plan.name,
  };
}

export function sanitizeCustomMenuSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || `menu-${Date.now().toString(36)}`;
}

/**
 * Validates that public self-service checkout cannot select LIFETIME.
 */
export function isPubliclyPurchasableBillingCycle(cycle: string): cycle is 'MONTHLY' | 'ANNUAL' {
  return cycle === 'MONTHLY' || cycle === 'ANNUAL';
}
