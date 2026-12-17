/**
 * KasirAkun UMKM — Deterministic Demo Realism & Double-Entry Reconciliation Builder
 *
 * Ensures EVERY demo workspace (across all 22+ UMKM verticals) has:
 * 1. Opening inventory (1105) reconciled 1:1 with pre-sale catalog stock valuation
 * 2. Fixed assets (1201/1202) reconciled 1:1 with `fixedAssets` + current-month depreciation (6106)
 * 3. Multi-day itemized paid `orders` generated via `processOrderCheckout` with chained stock deductions
 * 4. Realistic operational `expenses` via `createExpenseJournalEntry`
 * 5. Exact `Opening + CashIn - CashOut === EndingCash` traceability
 */

import Decimal from 'decimal.js';
import {
  buildJournalEntry,
  createExpenseJournalEntry,
  createMonthlyDepreciationBatch,
} from '../lib/accounting/journal-engine.ts';
import { processOrderCheckout, type CartLineInput } from '../lib/pos/checkout-service.ts';
import type {
  Account,
  CrmCustomer,
  FixedAsset,
  InventoryMovement,
  JournalEntry,
  OperationalExpense,
  Order,
  OrderSource,
  PaymentMethod,
  Product,
  ProductRecipe,
  Tenant,
} from '../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface DemoDateContext {
  year: number;
  month: number; // 1..12
  todayDay: number;
  monthPrefix: string; // YYYY-MM
  openingDate: string; // YYYY-MM-01
  todayDate: string; // YYYY-MM-DD
  /** Returns YYYY-MM-DD clamped cleanly inside the active calendar month [01 .. todayDay] */
  dateDaysAgo: (daysAgo: number) => string;
  /** Returns ISO UTC timestamp anchored inside the active calendar month */
  timestampDaysAgo: (daysAgo: number, hour?: number, minute?: number) => string;
}

export function getDemoDateContext(referenceDate?: Date): DemoDateContext {
  const now = referenceDate ? new Date(referenceDate.getTime()) : new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const todayDay = now.getDate();
  const mm = String(month).padStart(2, '0');
  const monthPrefix = `${year}-${mm}`;
  const openingDate = `${monthPrefix}-01`;
  const todayDate = `${monthPrefix}-${String(todayDay).padStart(2, '0')}`;

  const clampDay = (daysAgo: number) => Math.max(1, Math.min(todayDay, todayDay - daysAgo));

  const dateDaysAgo = (daysAgo: number) =>
    `${monthPrefix}-${String(clampDay(daysAgo)).padStart(2, '0')}`;

  const timestampDaysAgo = (daysAgo: number, hour = 10, minute = 15) => {
    const day = clampDay(daysAgo);
    const hh = String(Math.max(0, Math.min(23, hour))).padStart(2, '0');
    const min = String(Math.max(0, Math.min(59, minute))).padStart(2, '0');
    return `${monthPrefix}-${String(day).padStart(2, '0')}T${hh}:${min}:00.000Z`;
  };

  return {
    year,
    month,
    todayDay,
    monthPrefix,
    openingDate,
    todayDate,
    dateDaysAgo,
    timestampDaysAgo,
  };
}

/**
 * Computes physical warehouse inventory value from `RETAIL_GOODS` + `RAW_MATERIAL` stock.
 */
export function computePhysicalInventoryValuation(products: Product[]): string {
  let total = new Decimal(0);
  for (const p of products) {
    if (p.itemType === 'SERVICE_FREELANCE' || p.itemType === 'MENU_ITEM') continue;
    const qty = new Decimal(p.stockQty || '0');
    const cost = new Decimal(p.costPriceAvg || '0');
    if (qty.gt(0) && cost.gt(0)) {
      total = total.plus(qty.times(cost));
    }
  }
  return total.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
}

export function buildReconciledOpeningJournal(params: {
  id: string;
  tenantId: string;
  accounts: Account[];
  entryDate: string;
  description: string;
  openingKas: string;
  openingBank: string;
  openingInventory1105: string;
  openingReceivable1104?: string;
  openingAgroWip1109?: string;
  openingAgroHarvest1110?: string;
  fixedAssets: FixedAsset[];
  openingPayable2101?: string;
  openingDeposit2106?: string;
}): JournalEntry {
  const kas = new Decimal(params.openingKas || '0');
  const bank = new Decimal(params.openingBank || '0');
  const ar = new Decimal(params.openingReceivable1104 || '0');
  const inv = new Decimal(params.openingInventory1105 || '0');
  const wip = new Decimal(params.openingAgroWip1109 || '0');
  const harvest = new Decimal(params.openingAgroHarvest1110 || '0');
  const payable = new Decimal(params.openingPayable2101 || '0');
  const deposit = new Decimal(params.openingDeposit2106 || '0');

  let assetCost = new Decimal(0);
  let assetAccumDepr = new Decimal(0);
  for (const fa of params.fixedAssets) {
    assetCost = assetCost.plus(new Decimal(fa.acquisitionCost || '0'));
    assetAccumDepr = assetAccumDepr.plus(new Decimal(fa.accumulatedDepreciation || '0'));
  }

  const totalNetAssets = kas
    .plus(bank)
    .plus(ar)
    .plus(inv)
    .plus(wip)
    .plus(harvest)
    .plus(assetCost)
    .minus(assetAccumDepr);
  const totalLiabilities = payable.plus(deposit);
  const openingEquity3101 = totalNetAssets.minus(totalLiabilities);

  if (openingEquity3101.lte(0)) {
    throw new Error(
      `Opening modal 3101 untuk ${params.tenantId} harus positif (got ${openingEquity3101.toFixed(2)})`
    );
  }

  const draftLines: Array<{ accountCode: string; debit: string; credit: string; memo?: string }> =
    [];

  if (kas.gt(0)) draftLines.push({ accountCode: '1101', debit: kas.toFixed(4), credit: '0.0000', memo: 'Saldo kas tunai awal periode' });
  if (bank.gt(0)) draftLines.push({ accountCode: '1102', debit: bank.toFixed(4), credit: '0.0000', memo: 'Saldo rekening bank usaha awal periode' });
  if (ar.gt(0)) draftLines.push({ accountCode: '1104', debit: ar.toFixed(4), credit: '0.0000', memo: 'Saldo awal piutang pelanggan' });
  if (inv.gt(0)) draftLines.push({ accountCode: '1105', debit: inv.toFixed(4), credit: '0.0000', memo: 'Nilai persediaan awal sesuai stok fisik katalog' });
  if (wip.gt(0)) draftLines.push({ accountCode: '1109', debit: wip.toFixed(4), credit: '0.0000', memo: 'Modal siklus agro berjalan awal periode' });
  if (harvest.gt(0)) draftLines.push({ accountCode: '1110', debit: harvest.toFixed(4), credit: '0.0000', memo: 'Stok hasil panen siap jual awal periode' });
  if (assetCost.gt(0)) draftLines.push({ accountCode: '1201', debit: assetCost.toFixed(4), credit: '0.0000', memo: 'Nilai perolehan aset tetap usaha' });
  if (assetAccumDepr.gt(0)) draftLines.push({ accountCode: '1202', debit: '0.0000', credit: assetAccumDepr.toFixed(4), memo: 'Akumulasi penyusutan aset s/d awal periode' });
  if (payable.gt(0)) draftLines.push({ accountCode: '2101', debit: '0.0000', credit: payable.toFixed(4), memo: 'Utang usaha supplier awal periode' });
  if (deposit.gt(0)) draftLines.push({ accountCode: '2106', debit: '0.0000', credit: deposit.toFixed(4), memo: 'Kewajiban uang jaminan/deposit pelanggan' });

  draftLines.push({
    accountCode: '3101',
    debit: '0.0000',
    credit: openingEquity3101.toFixed(4),
    memo: 'Modal pemilik disetor / ekuitas awal periode',
  });

  return buildJournalEntry({
    id: params.id,
    tenantId: params.tenantId,
    entryNumber: `OPN-${params.entryDate.replace(/-/g, '')}-0001`,
    entryDate: params.entryDate,
    sourceModule: 'OPENING',
    sourceId: null,
    description: params.description,
    accounts: params.accounts,
    draftLines,
  });
}

export interface DemoOrderSpec {
  daysAgo: number;
  hour?: number;
  minute?: number;
  cart: CartLineInput[];
  orderSource?: OrderSource;
  paymentMethod: PaymentMethod;
  customerName: string;
  discountAmount?: string;
  tableId?: string | null;
  tableNumber?: string;
  stylistName?: string;
  stylistCommissionRate?: string;
  customAttributes?: Record<string, string | number | boolean>;
  cashierEmail?: string;
}

export function runTimestampedCheckoutChain(params: {
  tenant: Tenant;
  initialProducts: Product[];
  recipes: ProductRecipe[];
  accounts: Account[];
  specs: DemoOrderSpec[];
  journalSeqStart: number;
  dateCtx?: DemoDateContext;
  orderNumberPrefix?: string;
  cogsInventoryAccountCode?: '1105' | '1110';
}): {
  orders: Order[];
  updatedProducts: Product[];
  inventoryMovements: InventoryMovement[];
  journalEntries: JournalEntry[];
  nextJournalSeq: number;
} {
  const dateCtx = params.dateCtx ?? getDemoDateContext();
  // Execute chronologically from oldest (largest daysAgo) to newest so stock & order numbers increase cleanly
  const chronologicalSpecs = [...params.specs].sort((a, b) => {
    if (b.daysAgo !== a.daysAgo) return b.daysAgo - a.daysAgo;
    return (a.hour ?? 10) * 60 + (a.minute ?? 0) - ((b.hour ?? 10) * 60 + (b.minute ?? 0));
  });

  let currentProducts = params.initialProducts.map((p) => ({ ...p }));
  let seq = params.journalSeqStart;
  const ordersChronological: Order[] = [];
  const inventoryMovements: InventoryMovement[] = [];
  const journalEntries: JournalEntry[] = [];

  chronologicalSpecs.forEach((spec, idx) => {
    const createdAtIso = dateCtx.timestampDaysAgo(
      spec.daysAgo,
      spec.hour ?? 10 + (idx % 9),
      spec.minute ?? 10 + ((idx * 13) % 45)
    );
    const dateStamp = createdAtIso.slice(0, 10).replace(/-/g, '');
    const prefix = params.orderNumberPrefix ?? 'INV';
    const orderNumberOverride = `${prefix}-${dateStamp}-${String(idx + 1).padStart(4, '0')}`;

    const res = processOrderCheckout({
      tenant: params.tenant,
      products: currentProducts,
      recipes: params.recipes,
      accounts: params.accounts,
      cart: spec.cart,
      orderSource: spec.orderSource ?? 'POS_CASHIER',
      paymentMethod: spec.paymentMethod,
      customerName: spec.customerName,
      discountAmount: spec.discountAmount,
      tableId: spec.tableId,
      tableNumber: spec.tableNumber,
      stylistName: spec.stylistName,
      stylistCommissionRate: spec.stylistCommissionRate,
      customAttributes: spec.customAttributes,
      markPaidImmediately: true,
      journalSeqStart: seq,
      createdAtIso,
      orderNumberOverride,
      cashierEmail: spec.cashierEmail,
      cogsInventoryAccountCode: params.cogsInventoryAccountCode,
    });

    currentProducts = res.updatedProducts;
    ordersChronological.push(res.order);
    inventoryMovements.push(...res.newInventoryMovements);
    journalEntries.push(...res.newJournalEntries);
    seq += Math.max(2, res.newJournalEntries.length);
  });

  return {
    orders: [...ordersChronological].reverse(),
    updatedProducts: currentProducts,
    inventoryMovements,
    journalEntries,
    nextJournalSeq: seq,
  };
}

export interface DemoExpenseSpec {
  id: string;
  daysAgo: number;
  expenseAccountCode: string; // e.g. '6101', '6102', '6103', '6107'
  paymentAccountCode: '1101' | '1102';
  description: string;
  amount: string;
  withholdingTaxType?: OperationalExpense['withholdingTaxType'];
  withholdingTaxAmount?: string;
}

export function buildDemoExpensesBatch(params: {
  tenantId: string;
  accounts: Account[];
  specs: DemoExpenseSpec[];
  journalSeqStart: number;
  dateCtx?: DemoDateContext;
}): {
  expenses: OperationalExpense[];
  journalEntries: JournalEntry[];
  nextJournalSeq: number;
} {
  const dateCtx = params.dateCtx ?? getDemoDateContext();
  let seq = params.journalSeqStart;
  const expenses: OperationalExpense[] = [];
  const journalEntries: JournalEntry[] = [];

  for (const spec of params.specs) {
    const expAcc = params.accounts.find((a) => a.code === spec.expenseAccountCode);
    const payAcc = params.accounts.find((a) => a.code === spec.paymentAccountCode);
    if (!expAcc || !payAcc) {
      throw new Error(
        `Missing account ${spec.expenseAccountCode}/${spec.paymentAccountCode} for ${params.tenantId}`
      );
    }

    const expDate = dateCtx.dateDaysAgo(spec.daysAgo);
    const expense: OperationalExpense = {
      id: spec.id,
      tenantId: params.tenantId,
      expenseDate: expDate,
      expenseAccountId: expAcc.id,
      expenseAccountCode: expAcc.code,
      paymentAccountId: payAcc.id,
      description: spec.description,
      amount: new Decimal(spec.amount).toFixed(4),
      withholdingTaxType: spec.withholdingTaxType ?? 'NONE',
      withholdingTaxAmount: new Decimal(spec.withholdingTaxAmount || '0').toFixed(4),
      customAttributes: {},
      createdAt: `${expDate}T12:00:00.000Z`,
    };

    const je = createExpenseJournalEntry({
      tenantId: params.tenantId,
      expense,
      accounts: params.accounts,
      entrySeq: seq,
    });
    seq += 1;

    expenses.push(expense);
    journalEntries.push(je);
  }

  return { expenses, journalEntries, nextJournalSeq: seq };
}

export function applyDemoDepreciation(params: {
  tenantId: string;
  assets: FixedAsset[];
  accounts: Account[];
  entryDate: string;
  journalSeqStart: number;
}): {
  updatedAssets: FixedAsset[];
  journalEntry: JournalEntry | null;
  nextJournalSeq: number;
} {
  if (!params.assets.length) {
    return {
      updatedAssets: params.assets,
      journalEntry: null,
      nextJournalSeq: params.journalSeqStart,
    };
  }
  const res = createMonthlyDepreciationBatch({
    tenantId: params.tenantId,
    assets: params.assets,
    accounts: params.accounts,
    entryDate: params.entryDate,
    entrySeq: params.journalSeqStart,
  });
  return {
    updatedAssets: res.updatedAssets,
    journalEntry: res.journalEntry,
    nextJournalSeq: res.journalEntry ? params.journalSeqStart + 1 : params.journalSeqStart,
  };
}

/**
 * Synchronizes CRM customer `totalSpend` & `loyaltyPoints` from actual PAID orders.
 */
export function syncCrmCustomersWithOrders(
  customers: CrmCustomer[],
  orders: Order[]
): CrmCustomer[] {
  const byName = new Map<string, { total: Decimal; count: number }>();
  for (const o of orders) {
    if (o.paymentStatus !== 'PAID') continue;
    const key = o.customerName.trim().toLowerCase();
    const prev = byName.get(key) ?? { total: new Decimal(0), count: 0 };
    prev.total = prev.total.plus(new Decimal(o.grandTotal || '0'));
    prev.count += 1;
    byName.set(key, prev);
  }

  return customers.map((c) => {
    const cleanName = c.name.replace(/\s*\([^)]*\)\s*/g, '').trim().toLowerCase();
    const match = byName.get(c.name.trim().toLowerCase()) ?? byName.get(cleanName);
    if (!match) return c;
    const points = Math.max(c.loyaltyPoints ?? 0, Math.round(match.total.div(10000).toNumber()));
    return {
      ...c,
      totalSpend: match.total.toFixed(4),
      totalSpent: match.total.toFixed(4),
      loyaltyPoints: points,
    };
  });
}
