/**
 * KasirAkun UMKM — Blank Real Workspace Builder
 *
 * Generates a clean, zero-dummy TenantWorkspaceData structure tailored to any of the 22 UMKM verticals
 * for:
 *  1) 7-Day Real Empty Trial accounts (user enters their own real products/transactions + Tutorial)
 *  2) Adding a 2nd/additional separate business (e.g., 2nd Warung Sembako or another UMKM vertical)
 */

import Decimal from 'decimal.js';
import { DEFAULT_CHART_OF_ACCOUNTS } from '../../../prisma/seed.ts';
import { buildJournalEntry } from '../accounting/journal-engine.ts';
import {
  buildHierarchicalTaxonomyFromPresets,
  RETAIL_PRESET_AUTO_HYDRATE_VERTICALS,
  VERTICAL_TAXONOMY_PRESETS,
} from '../catalog/taxonomy-presets.ts';
import {
  getSmartDefaultSyncPolicy,
  type AppRuntimeKind,
} from '../offline/daily-backup-scheduler.ts';
import { deriveLegacyModulesFromHybrid, getHybridPlan } from '../saas/hybrid-pricing.ts';
import { slugifyBusinessName } from '../saas/onboarding-service.ts';
import { getVerticalMeta } from '../verticals/vertical-registry.ts';
import type {
  Account,
  AccountScope,
  AddOnModuleCode,
  BillingCycle,
  BusinessVertical,
  Category,
  RestaurantTable,
  SubscriptionPlanCode,
  TaxEntityType,
  Tenant,
  TenantWorkspaceData,
} from '../../types/domain.ts';

export interface BuildBlankWorkspaceInput {
  tenantId: string;
  ownerAccountId: string;
  businessName: string;
  vertical: BusinessVertical;
  accountScope: AccountScope;
  subscriptionPlan?: SubscriptionPlanCode;
  activeAddOns?: AddOnModuleCode[];
  billingCycle?: BillingCycle;
  phone?: string;
  address?: string;
  taxEntity?: TaxEntityType;
  isPkp?: boolean;
  runtime?: AppRuntimeKind;
  initialCapital?: string;
}

export function buildBlankRealWorkspace(input: BuildBlankWorkspaceInput): TenantWorkspaceData {
  const now = new Date().toISOString();
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const planCode: SubscriptionPlanCode = input.subscriptionPlan ?? 'PRO';
  const planDef = getHybridPlan(planCode);
  const effectiveAddOns: AddOnModuleCode[] = Array.from(
    new Set([...(planDef.includedAddOns ?? []), ...(input.activeAddOns ?? [])])
  );
  const activeModules = deriveLegacyModulesFromHybrid(planCode, effectiveAddOns);
  const verticalMeta = getVerticalMeta(input.vertical);
  const cleanName = input.businessName.trim() || `${verticalMeta.shortLabel} Baru`;
  const slug = `${slugifyBusinessName(cleanName)}-${suffix.slice(-4)}`;

  const accounts: Account[] = DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({
    id: `${input.tenantId}-acc-${a.code}`,
    tenantId: input.tenantId,
    code: a.code,
    name: a.name,
    category: a.category,
    normalBalance: a.normalBalance,
    isSystemLocked: a.isSystemLocked,
  }));

  const categoryNames: string[] = [];
  if (RETAIL_PRESET_AUTO_HYDRATE_VERTICALS.has(input.vertical)) {
    const presetCats = VERTICAL_TAXONOMY_PRESETS[input.vertical]?.commonCategories ?? [];
    for (const cName of presetCats) {
      if (!categoryNames.some((x) => x.toLowerCase() === cName.toLowerCase())) {
        categoryNames.push(cName);
      }
    }
  }
  if (categoryNames.length === 0) {
    categoryNames.push(verticalMeta.defaultCategoryName);
  }

  const categories: Category[] = categoryNames.map((name, idx) => ({
    id: `cat-${suffix}-${idx + 1}`,
    tenantId: input.tenantId,
    name,
    sortOrder: idx + 1,
  }));

  const isFnb = input.vertical === 'RESTORAN' || input.vertical === 'KEDAI_MAKAN';
  const tables: RestaurantTable[] = isFnb
    ? Array.from({ length: 4 }, (_, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        return {
          id: `tbl-${suffix}-${num}`,
          tenantId: input.tenantId,
          tableNumber: num,
          qrToken: `qr-${slug.slice(0, 14)}-meja-${num}`,
          isActive: true,
        };
      })
    : [];

  let initialJournalEntries = [];
  const capStr = String(input.initialCapital ?? '').trim();
  if (capStr) {
    try {
      const capDec = new Decimal(capStr);
      if (capDec.gt(0)) {
        const cashPortion = capDec.times('0.30').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        const bankPortion = capDec.minus(cashPortion);
        initialJournalEntries.push(
          buildJournalEntry({
            id: `je-open-${input.tenantId}`,
            tenantId: input.tenantId,
            entryNumber: `OPN-${now.slice(0, 10).replace(/-/g, '')}-0001`,
            entryDate: now.slice(0, 10),
            sourceModule: 'OPENING',
            sourceId: null,
            description: `Saldo Awal Modal Usaha — ${cleanName}`,
            accounts,
            draftLines: [
              { accountCode: '1101', debit: cashPortion.toFixed(4), credit: '0', memo: 'Kas tunai awal' },
              { accountCode: '1102', debit: bankPortion.toFixed(4), credit: '0', memo: 'Bank awal' },
              { accountCode: '3101', debit: '0', credit: capDec.toFixed(4), memo: 'Modal disetor' },
            ],
          })
        );
      }
    } catch {
      initialJournalEntries = [];
    }
  }

  const syncPolicy = getSmartDefaultSyncPolicy({
    vertical: input.vertical,
    runtime: input.runtime,
    activeAddOns: effectiveAddOns,
  });

  const tenant: Tenant = {
    id: input.tenantId,
    name: cleanName,
    slug,
    vertical: input.vertical,
    taxEntity: input.taxEntity ?? 'WP_OP',
    isPkp: Boolean(input.isPkp),
    npwp16: '3174010000000001',
    nitku22: '3174010000000001000001',
    address: input.address?.trim() || 'Indonesia',
    receiptFooter: `Terima kasih telah berkunjung ke ${cleanName}!`,
    cumulativeTurnoverPriorMonths: '0.0000',
    serviceChargeRate: input.vertical === 'RESTORAN' ? '0.05' : '0',
    activeModules,
    billingCycle: input.billingCycle ?? 'MONTHLY',
    subscriptionPlan: planCode,
    activeAddOns: effectiveAddOns,
    accountScope: input.accountScope,
    ownerAccountId: input.ownerAccountId,
    workspaceVersion: 1,
    settings: {
      autoPrintQrOrders: false,
      thermalPaperWidth: '80mm',
      qrisMdrRate: '0.007',
      businessWhatsappNumber: (input.phone ?? '').trim(),
      waFonnteQuotaTier: '1000',
      waFonnteMonthlyLimit: 1000,
      enableCashierShiftMode: true,
      syncPolicy,
    },
    createdAt: now,
  };

  const defaultBranch = {
    id: `br-${suffix}-hq`,
    tenantId: input.tenantId,
    code: 'CAB-01',
    name: `${cleanName} — Utama`,
    branchType: 'OUTLET' as const,
    address: tenant.address,
    phone: (input.phone ?? '').trim() || '081200000000',
    nitku22: tenant.nitku22,
    isDefault: true,
    isActive: true,
    createdAt: now,
  };

  return {
    tenant,
    accounts,
    categories,
    taxonomy: buildHierarchicalTaxonomyFromPresets(input.vertical, categories),
    products: [],
    recipes: [],
    recipeTemplates: [],
    inventoryMovements: [],
    purchaseOrders: [],
    tables,
    orders: [],
    expenses: [],
    fixedAssets: [],
    customFields: [],
    journalEntries: initialJournalEntries,
    staffAccounts: [],
    activityLogs: [],
    branches: [defaultBranch],
    branchStocks: [],
    stockTransfers: [],
    suppliers: [],
    opnameSessions: [],
    stockOpnameSessions: [],
    boardingRooms: [],
    boardingTenants: [],
    boardingInvoices: [],
    agroBatches: [],
    agroUsages: [],
    agroHarvests: [],
    cashierShifts: [],
    auditLogs: [],
    promotions: [],
    priceTiers: [],
    crmCustomers: [],
    salesReturns: [],
    contractTemplates: [],
    digitalContracts: [],
  };
}
