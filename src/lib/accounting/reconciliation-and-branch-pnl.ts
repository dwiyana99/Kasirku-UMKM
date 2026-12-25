/**
 * Pure Decimal.js engines for:
 * 1. Partial Purchase Order (PO) Receiving & Remaining Quantity Tracking
 * 2. Bank Mutation & QRIS Settlement Reconciliation
 * 3. Monthly Multi-Branch Profit & Loss (P&L) Comparison
 */
import Decimal from 'decimal.js';
import type {
  Branch,
  OperationalExpense,
  Order,
  PurchaseOrder,
  PurchaseOrderItem,
} from '../../types/domain.ts';

// ============================================================================
// 1. PARTIAL PO RECEIVING ENGINE
// ============================================================================

export interface PartialPoItemInput {
  productId: string;
  receiveNowQty: string;
  unitCostOverride?: string;
}

export interface PartialPoItemResult {
  productId: string;
  productName: string;
  orderedQty: string;
  previouslyReceivedQty: string;
  receivedNowQty: string;
  newTotalReceivedQty: string;
  remainingQty: string;
  unitCost: string;
  batchLineTotal: string;
}

export interface PartialPoReceivePlan {
  items: PartialPoItemResult[];
  batchSubtotal: string;
  totalReceivedNowQty: string;
  totalRemainingQty: string;
  nextStatus: 'ORDERED' | 'PARTIAL' | 'RECEIVED';
  hasAnyReceivedNow: boolean;
}

export function computePartialPoReceivePlan(
  po: PurchaseOrder,
  inputs: PartialPoItemInput[]
): PartialPoReceivePlan {
  const inputMap = new Map<string, PartialPoItemInput>();
  for (const inp of inputs) {
    inputMap.set(inp.productId, inp);
  }

  let batchSubtotal = new Decimal(0);
  let totalReceivedNow = new Decimal(0);
  let totalRemaining = new Decimal(0);
  let totalAlreadyReceived = new Decimal(0);

  const items: PartialPoItemResult[] = po.items.map((it: PurchaseOrderItem) => {
    const ordered = new Decimal(it.orderedQty || '0');
    const prevRec = new Decimal(it.receivedQty || '0');
    const maxReceivable = Decimal.max(new Decimal(0), ordered.minus(prevRec));

    const inp = inputMap.get(it.productId);
    let reqNow = new Decimal(0);
    if (inp && inp.receiveNowQty !== '') {
      try {
        const parsed = new Decimal(inp.receiveNowQty);
        if (parsed.isFinite() && parsed.gt(0)) {
          reqNow = Decimal.min(maxReceivable, parsed);
        }
      } catch {
        reqNow = new Decimal(0);
      }
    }

    const baseUnitCost = it.unitCostEstimate ?? it.unitCost ?? '0';
    let effectiveUnitCost = new Decimal(baseUnitCost || '0');
    if (inp?.unitCostOverride !== undefined && inp.unitCostOverride.trim() !== '') {
      try {
        const parsedCost = new Decimal(inp.unitCostOverride);
        if (parsedCost.isFinite() && parsedCost.gte(0)) {
          effectiveUnitCost = parsedCost;
        }
      } catch {
        // keep default unit cost
      }
    }

    const newTotalRec = prevRec.plus(reqNow);
    const remaining = Decimal.max(new Decimal(0), ordered.minus(newTotalRec));
    const lineVal = reqNow.times(effectiveUnitCost);

    batchSubtotal = batchSubtotal.plus(lineVal);
    totalReceivedNow = totalReceivedNow.plus(reqNow);
    totalRemaining = totalRemaining.plus(remaining);
    totalAlreadyReceived = totalAlreadyReceived.plus(newTotalRec);

    return {
      productId: it.productId,
      productName: it.productNameSnapshot ?? it.productName ?? it.productId,
      orderedQty: ordered.toFixed(4),
      previouslyReceivedQty: prevRec.toFixed(4),
      receivedNowQty: reqNow.toFixed(4),
      newTotalReceivedQty: newTotalRec.toFixed(4),
      remainingQty: remaining.toFixed(4),
      unitCost: effectiveUnitCost.toFixed(4),
      batchLineTotal: lineVal.toFixed(4),
    };
  });

  const nextStatus: 'ORDERED' | 'PARTIAL' | 'RECEIVED' = totalRemaining.eq(0)
    ? 'RECEIVED'
    : totalAlreadyReceived.gt(0)
    ? 'PARTIAL'
    : 'ORDERED';

  return {
    items,
    batchSubtotal: batchSubtotal.toFixed(4),
    totalReceivedNowQty: totalReceivedNow.toFixed(4),
    totalRemainingQty: totalRemaining.toFixed(4),
    nextStatus,
    hasAnyReceivedNow: totalReceivedNow.gt(0),
  };
}

// ============================================================================
// 2. BANK MUTATION & QRIS SETTLEMENT RECONCILIATION ENGINE
// ============================================================================

export interface QrisBankReconciliationSummary {
  periodLabel: string;
  qrisGrossTotal: string;
  qrisOrderCount: number;
  qrisMdrRate: string;
  estimatedMdrFee: string;
  expectedQrisNetSettlement: string;
  bankTransferTotal: string;
  bankTransferOrderCount: number;
  totalExpectedBankInflow: string;
  actualBankMutationAmount: string | null;
  varianceAmount: string;
  status: 'PENDING' | 'MATCH' | 'SURPLUS' | 'SHORTAGE';
  matchedOrders: Array<{
    orderId: string;
    orderNumber: string;
    createdAt: string;
    customerName: string;
    method: string;
    amount: string;
    gatewayRefId?: string;
  }>;
}

export function computeQrisBankReconciliation(params: {
  orders: Order[];
  dateFromYmd: string;
  dateToYmd: string;
  qrisMdrRate?: string;
  actualBankMutationInput?: string | null;
}): QrisBankReconciliationSummary {
  const mdrRate = new Decimal(params.qrisMdrRate || '0.007');
  let qrisGross = new Decimal(0);
  let qrisCount = 0;
  let bankGross = new Decimal(0);
  let bankCount = 0;

  const matchedOrders: QrisBankReconciliationSummary['matchedOrders'] = [];

  for (const ord of params.orders) {
    if (ord.paymentStatus !== 'PAID') continue;
    const ymd = (ord.createdAt || '').slice(0, 10);
    if (params.dateFromYmd && ymd < params.dateFromYmd) continue;
    if (params.dateToYmd && ymd > params.dateToYmd) continue;

    const method = ord.payment?.paymentMethod || 'CASH';
    const isQris = method === 'QRIS_DYNAMIC' || method === 'QRIS_STATIC';
    const isBank =
      method === 'BANK_TRANSFER' ||
      method === 'VIRTUAL_ACCOUNT' ||
      method === 'EWALLET_GOPAY' ||
      method === 'EWALLET_DANA' ||
      method === 'EWALLET_OVO' ||
      method === 'EWALLET_SHOPEEPAY';

    if (!isQris && !isBank) continue;

    const amt = new Decimal(ord.grandTotal || '0');
    if (isQris) {
      qrisGross = qrisGross.plus(amt);
      qrisCount += 1;
    } else {
      bankGross = bankGross.plus(amt);
      bankCount += 1;
    }

    matchedOrders.push({
      orderId: ord.id,
      orderNumber: ord.orderNumber,
      createdAt: ord.createdAt,
      customerName: ord.customerName || 'Umum',
      method,
      amount: amt.toFixed(4),
      gatewayRefId: ord.payment?.gatewayRefId ?? undefined,
    });
  }

  const estimatedMdrFee = qrisGross.times(mdrRate).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const expectedQrisNetSettlement = qrisGross.minus(estimatedMdrFee);
  const totalExpectedBankInflow = expectedQrisNetSettlement.plus(bankGross);

  let actualDec: Decimal | null = null;
  if (params.actualBankMutationInput !== undefined && params.actualBankMutationInput !== null && params.actualBankMutationInput.trim() !== '') {
    try {
      const parsed = new Decimal(params.actualBankMutationInput.replace(/[^0-9.-]/g, '') || '0');
      if (parsed.isFinite() && parsed.gte(0)) {
        actualDec = parsed;
      }
    } catch {
      actualDec = null;
    }
  }

  let variance = new Decimal(0);
  let status: QrisBankReconciliationSummary['status'] = 'PENDING';
  if (actualDec !== null) {
    variance = actualDec.minus(totalExpectedBankInflow);
    // Allow Rp10 rounding tolerance on MDR settlement
    if (variance.abs().lte(10)) {
      status = 'MATCH';
    } else if (variance.gt(0)) {
      status = 'SURPLUS';
    } else {
      status = 'SHORTAGE';
    }
  }

  return {
    periodLabel: `${params.dateFromYmd} s.d. ${params.dateToYmd}`,
    qrisGrossTotal: qrisGross.toFixed(4),
    qrisOrderCount: qrisCount,
    qrisMdrRate: mdrRate.toFixed(4),
    estimatedMdrFee: estimatedMdrFee.toFixed(4),
    expectedQrisNetSettlement: expectedQrisNetSettlement.toFixed(4),
    bankTransferTotal: bankGross.toFixed(4),
    bankTransferOrderCount: bankCount,
    totalExpectedBankInflow: totalExpectedBankInflow.toFixed(4),
    actualBankMutationAmount: actualDec ? actualDec.toFixed(4) : null,
    varianceAmount: variance.toFixed(4),
    status,
    matchedOrders,
  };
}

// ============================================================================
// 3. MONTHLY MULTI-BRANCH P&L COMPARISON ENGINE
// ============================================================================

export interface BranchPnlRow {
  branchId: string;
  branchName: string;
  branchCode: string;
  orderCount: number;
  grossSales: string;
  totalCogs: string;
  grossProfit: string;
  operationalExpenses: string;
  netProfit: string;
  grossMarginPct: string;
  netMarginPct: string;
}

export interface MonthlyBranchPnlReport {
  periodMonth: string; // YYYY-MM
  rows: BranchPnlRow[];
  totals: {
    orderCount: number;
    grossSales: string;
    totalCogs: string;
    grossProfit: string;
    operationalExpenses: string;
    netProfit: string;
    netMarginPct: string;
  };
}

export function computeMonthlyBranchPnlComparison(params: {
  branches: Branch[];
  orders: Order[];
  expenses: OperationalExpense[];
  periodMonth: string; // YYYY-MM
  fallbackBranchName?: string;
}): MonthlyBranchPnlReport {
  const effectiveBranches: Array<{ id: string; name: string; code: string }> =
    params.branches.length > 0
      ? params.branches.map((b) => ({ id: b.id, name: b.name, code: b.code }))
      : [{ id: 'HQ', name: params.fallbackBranchName || 'Cabang Utama', code: 'HQ' }];

  const defaultBranchId = effectiveBranches[0].id;
  const bucketMap = new Map<
    string,
    {
      branchId: string;
      branchName: string;
      branchCode: string;
      orderCount: number;
      sales: Decimal;
      cogs: Decimal;
      expenses: Decimal;
    }
  >();

  for (const b of effectiveBranches) {
    bucketMap.set(b.id, {
      branchId: b.id,
      branchName: b.name,
      branchCode: b.code,
      orderCount: 0,
      sales: new Decimal(0),
      cogs: new Decimal(0),
      expenses: new Decimal(0),
    });
  }

  for (const ord of params.orders) {
    if (ord.paymentStatus !== 'PAID') continue;
    const monthStr = (ord.createdAt || '').slice(0, 7);
    if (params.periodMonth && monthStr !== params.periodMonth) continue;
    const targetId = ord.branchId && bucketMap.has(ord.branchId) ? ord.branchId : defaultBranchId;
    const b = bucketMap.get(targetId)!;
    b.orderCount += 1;
    b.sales = b.sales.plus(new Decimal(ord.grandTotal || '0'));
    b.cogs = b.cogs.plus(new Decimal(ord.totalCogs || '0'));
  }

  for (const exp of params.expenses) {
    const monthStr = (exp.expenseDate || exp.createdAt || '').slice(0, 7);
    if (params.periodMonth && monthStr !== params.periodMonth) continue;
    const targetId = exp.branchId && bucketMap.has(exp.branchId) ? exp.branchId : defaultBranchId;
    const b = bucketMap.get(targetId)!;
    b.expenses = b.expenses.plus(new Decimal(exp.amount || '0'));
  }

  let totOrders = 0;
  let totSales = new Decimal(0);
  let totCogs = new Decimal(0);
  let totExp = new Decimal(0);

  const rows: BranchPnlRow[] = Array.from(bucketMap.values())
    .map((b) => {
      const grossProfit = b.sales.minus(b.cogs);
      const netProfit = grossProfit.minus(b.expenses);
      const grossMarginPct = b.sales.gt(0)
        ? grossProfit.div(b.sales).times(100).toFixed(1)
        : '0.0';
      const netMarginPct = b.sales.gt(0)
        ? netProfit.div(b.sales).times(100).toFixed(1)
        : '0.0';

      totOrders += b.orderCount;
      totSales = totSales.plus(b.sales);
      totCogs = totCogs.plus(b.cogs);
      totExp = totExp.plus(b.expenses);

      return {
        branchId: b.branchId,
        branchName: b.branchName,
        branchCode: b.branchCode,
        orderCount: b.orderCount,
        grossSales: b.sales.toFixed(4),
        totalCogs: b.cogs.toFixed(4),
        grossProfit: grossProfit.toFixed(4),
        operationalExpenses: b.expenses.toFixed(4),
        netProfit: netProfit.toFixed(4),
        grossMarginPct,
        netMarginPct,
      };
    })
    .sort((a, b) => new Decimal(b.netProfit).comparedTo(new Decimal(a.netProfit)));

  const totGross = totSales.minus(totCogs);
  const totNet = totGross.minus(totExp);
  const totNetMargin = totSales.gt(0) ? totNet.div(totSales).times(100).toFixed(1) : '0.0';

  return {
    periodMonth: params.periodMonth,
    rows,
    totals: {
      orderCount: totOrders,
      grossSales: totSales.toFixed(4),
      totalCogs: totCogs.toFixed(4),
      grossProfit: totGross.toFixed(4),
      operationalExpenses: totExp.toFixed(4),
      netProfit: totNet.toFixed(4),
      netMarginPct: totNetMargin,
    },
  };
}
