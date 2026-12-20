/**
 * Pure domain rules for Master Admin Global Module Visibility (Aktif / Dibekukan).
 *
 * When Master Admin freezes a module (default: ADDON_WA_FONNTE & ADDON_NON_CASH_PAYMENT),
 * that module is automatically hidden from:
 * - Landing Page (pricing, comparison matrix, add-on catalog, copy)
 * - Demo Hub (Web & Mobile APK/AAB)
 * - Subscription / Onboarding checkout
 * - Tenant Settings & Navigation menus
 * - POS & QR Meja payment methods (falls back cleanly to Tunai only when QRIS/DOKU is frozen)
 */

import type { AddOnModuleCode, SubscriptionPlanCode } from '../../types/domain.ts';
import {
  ADDON_DEFINITIONS,
  HYBRID_PLANS,
  type AddOnDefinition,
  type HybridPlanDefinition,
} from './hybrid-pricing.ts';
import { PLAN_COMPARISON_ROWS, type PlanComparisonRow } from './plan-comparison.ts';

export const DEFAULT_FROZEN_ADDON_CODES: AddOnModuleCode[] = [
  'ADDON_WA_FONNTE',
  'ADDON_NON_CASH_PAYMENT',
];

export const ALL_ADDON_MODULE_CODES: AddOnModuleCode[] = ADDON_DEFINITIONS.map((a) => a.code);

export interface PlatformModuleConfig {
  frozenAddOnCodes: AddOnModuleCode[];
  updatedAt: string;
  updatedBy?: string;
  note?: string;
}

export function createDefaultPlatformModuleConfig(): PlatformModuleConfig {
  return {
    frozenAddOnCodes: [...DEFAULT_FROZEN_ADDON_CODES],
    updatedAt: new Date().toISOString(),
    updatedBy: 'Sistem',
    note: 'WhatsApp Otomatis & QRIS Dinamis (DOKU) dibekukan sementara secara default.',
  };
}

export function normalizeFrozenAddOnCodes(
  input: unknown,
  fallbackToDefault = true
): AddOnModuleCode[] {
  if (!Array.isArray(input)) {
    return fallbackToDefault ? [...DEFAULT_FROZEN_ADDON_CODES] : [];
  }
  const validSet = new Set<string>(ALL_ADDON_MODULE_CODES);
  const deduped: AddOnModuleCode[] = [];
  for (const item of input) {
    if (typeof item === 'string' && validSet.has(item)) {
      const code = item as AddOnModuleCode;
      if (!deduped.includes(code)) {
        deduped.push(code);
      }
    }
  }
  return deduped;
}

export function isAddOnFrozen(
  code: AddOnModuleCode,
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): boolean {
  return frozenCodes.includes(code);
}

export function isQrisDokuFrozen(
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): boolean {
  return frozenCodes.includes('ADDON_NON_CASH_PAYMENT');
}

export function isWhatsAppAutoFrozen(
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): boolean {
  return frozenCodes.includes('ADDON_WA_FONNTE');
}

export function getVisibleAddOnDefinitions(
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): AddOnDefinition[] {
  const frozen = new Set<AddOnModuleCode>(frozenCodes);
  return ADDON_DEFINITIONS.filter((def) => !frozen.has(def.code));
}

export function sanitizeSelectedAddOns(
  selectedCodes: readonly AddOnModuleCode[],
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): AddOnModuleCode[] {
  const frozen = new Set<AddOnModuleCode>(frozenCodes);
  const out: AddOnModuleCode[] = [];
  for (const code of selectedCodes) {
    if (!frozen.has(code) && !out.includes(code)) {
      out.push(code);
    }
  }
  return out;
}

/**
 * Maps each comparison table row to its backing add-on code (if optional/freezable).
 */
export function inferComparisonRowAddOnCode(row: PlanComparisonRow): AddOnModuleCode | null {
  const label = row.label.toLowerCase();
  if (label.includes('qris') || label.includes('doku') || label.includes('non-tunai')) {
    return 'ADDON_NON_CASH_PAYMENT';
  }
  if (label.includes('fonnte') || label.includes('whatsapp otomatis')) {
    return 'ADDON_WA_FONNTE';
  }
  if (label.includes('struk thermal') || label.includes('cetak struk')) {
    return 'ADDON_THERMAL_RECEIPT';
  }
  if (label.includes('simulasi harga')) {
    return 'ADDON_PRICING_SIMULATOR';
  }
  if (label.includes('purchase order') || label.includes('po supplier') || label.includes('pesanan supplier')) {
    return 'ADDON_PURCHASE_ORDER';
  }
  if (label.includes('inventori') || label.includes('resep bahan') || label.includes('stok lengkap')) {
    return 'ADDON_INVENTORY_PRO';
  }
  if (label.includes('promo') || label.includes('harga grosir')) {
    return 'ADDON_PROMO_CRM';
  }
  if (label.includes('qr meja') || label.includes('layar dapur')) {
    return 'ADDON_RESTO_QR_KDS';
  }
  if (label.includes('profil usaha') || label.includes('katalog online') || label.includes('landing page')) {
    return 'ADDON_LANDING_PAGE';
  }
  if (label.includes('akuntansi lengkap') || label.includes('pembukuan lengkap') || label.includes('neraca')) {
    return 'ADDON_ACCOUNTING_PRO';
  }
  if (label.includes('pajak djp') || label.includes('coretax') || label.includes('laporan pajak')) {
    return 'ADDON_TAX_CORETAX';
  }
  return null;
}

export function getVisiblePlanComparisonRows(
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES,
  rows: readonly PlanComparisonRow[] = PLAN_COMPARISON_ROWS
): PlanComparisonRow[] {
  const frozen = new Set<AddOnModuleCode>(frozenCodes);
  return rows.filter((row) => {
    const code = inferComparisonRowAddOnCode(row);
    return !code || !frozen.has(code);
  });
}

function lineMentionsFrozenModule(text: string, frozen: Set<AddOnModuleCode>): boolean {
  const lower = text.toLowerCase();
  if (
    frozen.has('ADDON_NON_CASH_PAYMENT') &&
    (lower.includes('qris') || lower.includes('doku') || lower.includes('non-tunai'))
  ) {
    return true;
  }
  if (
    frozen.has('ADDON_WA_FONNTE') &&
    (lower.includes('fonnte') || lower.includes('whatsapp otomatis'))
  ) {
    return true;
  }
  if (frozen.has('ADDON_THERMAL_RECEIPT') && (lower.includes('struk thermal') || lower.includes('cetak struk'))) {
    return true;
  }
  if (frozen.has('ADDON_RESTO_QR_KDS') && (lower.includes('qr meja') || lower.includes('layar dapur'))) {
    return true;
  }
  if (
    frozen.has('ADDON_PURCHASE_ORDER') &&
    (lower.includes('purchase order') || lower.includes('po supplier') || lower.includes('pesanan supplier') || lower.includes('pesanan ke supplier'))
  ) {
    return true;
  }
  if (frozen.has('ADDON_INVENTORY_PRO') && (lower.includes('inventori') || lower.includes('resep bahan') || lower.includes('stok lengkap'))) {
    return true;
  }
  if (frozen.has('ADDON_ACCOUNTING_PRO') && (lower.includes('akuntansi') || lower.includes('pembukuan lengkap') || lower.includes('neraca'))) {
    return true;
  }
  if (frozen.has('ADDON_TAX_CORETAX') && (lower.includes('coretax') || lower.includes('laporan pajak') || lower.includes('batas bebas pajak'))) {
    return true;
  }
  return false;
}

/**
 * Returns a display-safe HybridPlanDefinition with frozen modules removed from
 * includedAddOns, tagline, and highlights so users never see disabled modules advertised.
 */
export function getVisibleHybridPlan(
  plan: HybridPlanDefinition,
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): HybridPlanDefinition {
  const frozen = new Set<AddOnModuleCode>(frozenCodes);
  const includedAddOns = plan.includedAddOns.filter((c) => !frozen.has(c));

  let tagline = plan.tagline;
  let zeroAiTokenNote = plan.zeroAiTokenNote;

  if (frozen.has('ADDON_NON_CASH_PAYMENT')) {
    if (plan.code === 'BASIC') {
      tagline =
        'Hemat untuk usaha harian dengan tim kecil: cetak struk, hitung harga jual ideal, dan hingga 3 akun staf.';
      zeroAiTokenNote =
        'Cocok untuk warung, toko, jasa, dan kedai berkembang dengan catatan shift kasir.';
    }
    if (plan.code === 'LITE') {
      tagline =
        'Cocok untuk usaha perorangan: kasir tunai cepat, catat biaya harian, dan lihat untung-rugi usaha.';
    }
  }

  const cleanedHighlights = plan.highlights
    .map((line) => {
      if (frozen.has('ADDON_NON_CASH_PAYMENT') && plan.code === 'LITE' && line.toLowerCase().includes('qris')) {
        return 'Bisa tambah fitur Cetak Struk, Pesanan Supplier, atau fitur lainnya kapan saja sesuai kebutuhan';
      }
      if (frozen.has('ADDON_NON_CASH_PAYMENT') && plan.code === 'BASIC' && line.toLowerCase().includes('qris')) {
        return 'Bagikan bukti transaksi (struk) dalam bentuk file PDF langsung ke WhatsApp pelanggan';
      }
      if (frozen.has('ADDON_NON_CASH_PAYMENT') && line.toLowerCase().includes('mdr')) {
        return line.replace(/,\s*MDR QRIS/gi, '').replace(/MDR,?\s*/gi, '');
      }
      return line;
    })
    .filter((line) => !lineMentionsFrozenModule(line, frozen));

  if (frozen.has('ADDON_RESTO_QR_KDS') && zeroAiTokenNote.toLowerCase().includes('qr meja')) {
    zeroAiTokenNote = 'Semua fitur stok, promo, dan pengawasan kasir siap langsung digunakan.';
  }

  return {
    ...plan,
    tagline,
    zeroAiTokenNote,
    includedAddOns,
    highlights: cleanedHighlights,
  };
}

export function getVisibleHybridPlans(
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): HybridPlanDefinition[] {
  return HYBRID_PLANS.map((plan) => getVisibleHybridPlan(plan, frozenCodes));
}

export function getVisibleFeaturedModules(
  planCode: SubscriptionPlanCode,
  featuredModules: readonly string[],
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): string[] {
  const frozen = new Set<AddOnModuleCode>(frozenCodes);
  return featuredModules
    .map((line) => {
      if (frozen.has('ADDON_NON_CASH_PAYMENT') && planCode === 'BASIC' && line.toLowerCase().includes('qris')) {
        return 'Unduh dan bagikan bukti transaksi (struk PDF) ke WhatsApp pelanggan';
      }
      if (frozen.has('ADDON_NON_CASH_PAYMENT') && line.toLowerCase().includes('mdr')) {
        return line.replace(/,\s*MDR/gi, '');
      }
      return line;
    })
    .filter((line) => !lineMentionsFrozenModule(line, frozen));
}
