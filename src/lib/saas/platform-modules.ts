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

import type {
  AddOnModuleCode,
  BusinessVertical,
  SubscriptionPlanCode,
} from '../../types/domain.ts';
import {
  ADDON_DEFINITIONS,
  HYBRID_PLANS,
  type AddOnDefinition,
  type HybridPlanDefinition,
} from './hybrid-pricing.ts';
import { PLAN_COMPARISON_ROWS, type PlanComparisonRow } from './plan-comparison.ts';
import { getVerticalMeta } from '../verticals/vertical-registry.ts';

export const DEFAULT_FROZEN_ADDON_CODES: AddOnModuleCode[] = [
  'ADDON_WA_FONNTE',
  'ADDON_NON_CASH_PAYMENT',
];

export const ALL_ADDON_MODULE_CODES: AddOnModuleCode[] = ADDON_DEFINITIONS.map((a) => a.code);

const NO_EXTRA_WAREHOUSE_VERTICALS = new Set<BusinessVertical>([
  'BARBERSHOP',
  'SALON_KECANTIKAN',
  'SPA_WELLNESS',
  'BARBERSHOP_SALON',
  'LAUNDRY',
  'CUCI_KENDARAAN',
  'SEWA_LAPANGAN',
]);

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

/**
 * Determines whether a modular Add-On is relevant for a given UMKM business vertical.
 * When `vertical` is omitted (e.g. generic public landing page), all non-frozen add-ons remain visible.
 */
export function isAddOnRelevantForVertical(
  code: AddOnModuleCode,
  vertical?: BusinessVertical
): boolean {
  if (!vertical) return true;
  const meta = getVerticalMeta(vertical);

  switch (code) {
    case 'ADDON_RESTO_QR_KDS':
      return meta.supportsQrTablesAndKitchen || vertical === 'BAKERY_CATERING';
    case 'ADDON_INVENTORY_PRO':
    case 'ADDON_PURCHASE_ORDER':
      return meta.supportsStockProcurement && vertical !== 'SEWA_LAPANGAN';
    case 'ADDON_EXTRA_WAREHOUSE':
      return meta.supportsStockProcurement && !NO_EXTRA_WAREHOUSE_VERTICALS.has(vertical);
    default:
      return true;
  }
}

export function getVisibleAddOnDefinitions(
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES,
  vertical?: BusinessVertical
): AddOnDefinition[] {
  const frozen = new Set<AddOnModuleCode>(frozenCodes);
  return ADDON_DEFINITIONS.filter(
    (def) =>
      !def.includedInAllPlans &&
      !frozen.has(def.code) &&
      isAddOnRelevantForVertical(def.code, vertical)
  );
}

export function sanitizeSelectedAddOns(
  selectedCodes: readonly AddOnModuleCode[],
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES,
  vertical?: BusinessVertical
): AddOnModuleCode[] {
  const frozen = new Set<AddOnModuleCode>(frozenCodes);
  const out: AddOnModuleCode[] = [];
  for (const code of selectedCodes) {
    if (!frozen.has(code) && isAddOnRelevantForVertical(code, vertical) && !out.includes(code)) {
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
  if (label.includes('qris dinamis') || label.includes('doku')) {
    return 'ADDON_NON_CASH_PAYMENT';
  }
  if (label.includes('fonnte') || label.includes('whatsapp otomatis')) {
    return 'ADDON_WA_FONNTE';
  }
  if (label.includes('purchase order') || label.includes('po supplier') || label.includes('pesanan supplier')) {
    return 'ADDON_PURCHASE_ORDER';
  }
  if (label.includes('pergudangan pro') || label.includes('fmi') || label.includes('stok opname')) {
    return 'ADDON_INVENTORY_PRO';
  }
  if (label.includes('qr meja') || label.includes('layar dapur')) {
    return 'ADDON_RESTO_QR_KDS';
  }
  if (label.includes('pembukuan pro') || label.includes('pembukuan lengkap')) {
    return 'ADDON_ACCOUNTING_PRO';
  }
  if (label.includes('pajak pro') || label.includes('coretax')) {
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
    (lower.includes('qris dinamis') || lower.includes('doku'))
  ) {
    return true;
  }
  if (
    frozen.has('ADDON_WA_FONNTE') &&
    (lower.includes('fonnte') || lower.includes('whatsapp otomatis'))
  ) {
    return true;
  }
  if (frozen.has('ADDON_RESTO_QR_KDS') && (lower.includes('qr meja') || lower.includes('layar dapur'))) {
    return true;
  }
  if (
    frozen.has('ADDON_PURCHASE_ORDER') &&
    (lower.includes('purchase order') || lower.includes('po supplier') || lower.includes('pesanan supplier'))
  ) {
    return true;
  }
  if (frozen.has('ADDON_INVENTORY_PRO') && (lower.includes('pergudangan pro') || lower.includes('stok opname'))) {
    return true;
  }
  if (frozen.has('ADDON_ACCOUNTING_PRO') && (lower.includes('pembukuan pro') || lower.includes('neraca'))) {
    return true;
  }
  if (frozen.has('ADDON_TAX_CORETAX') && (lower.includes('pajak pro') || lower.includes('coretax'))) {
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

  const cleanedHighlights = plan.highlights.filter((line) => !lineMentionsFrozenModule(line, frozen));

  return {
    ...plan,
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
  _planCode: SubscriptionPlanCode,
  featuredModules: readonly string[],
  frozenCodes: readonly AddOnModuleCode[] = DEFAULT_FROZEN_ADDON_CODES
): string[] {
  const frozen = new Set<AddOnModuleCode>(frozenCodes);
  return featuredModules.filter((line) => !lineMentionsFrozenModule(line, frozen));
}
