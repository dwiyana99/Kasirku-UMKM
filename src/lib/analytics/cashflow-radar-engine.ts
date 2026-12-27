/**
 * KasirAkun UMKM — Owner Cashflow, Receivables/Payables & Multi-Branch Radar Engine
 *
 * Pure, deterministic Decimal.js calculations usable across ALL 25 UMKM verticals:
 * - Current liquid cash & bank balance
 * - Outstanding receivables (Customer Kasbon + unpaid Kost & Academy/SPP invoices)
 * - Outstanding supplier payables (Tempo Purchase Orders via supplier-ap-engine)
 * - Projected Net Cash & actionable upcoming/overdue due-date items
 * - Multi-branch omzet & gross-profit comparison (rendered only when branches > 1)
 */

import Decimal from 'decimal.js';
import type { TenantWorkspaceData } from '../../types/domain.ts';
import { evaluatePurchaseOrderAp } from '../purchasing/supplier-ap-engine.ts';

export type CashflowHealthStatus = 'SEHAT' | 'PANTAU' | 'WASPADA';
export type CashflowAlertUrgency = 'OVERDUE' | 'DUE_SOON' | 'OPEN';
export type CashflowAlertDirection = 'INFLOW' | 'OUTFLOW';

export interface CashflowRadarItem {
  id: string;
  direction: CashflowAlertDirection;
  urgency: CashflowAlertUrgency;
  title: string;
  subtitle: string;
  amount: string; // NUMERIC(19,4)
  targetPath: string;
  daysDelta: number | null; // negative = overdue days
}

export interface CashflowRadarSummary {
  currentCashAndBank: string; // NUMERIC(19,4)
  totalReceivables: string; // NUMERIC(19,4)
  receivablesCount: number;
  totalSupplierPayables: string; // NUMERIC(19,4)
  payablesCount: number;
  overduePayablesCount: number;
  projectedNetCash: string; // NUMERIC(19,4)
  healthStatus: CashflowHealthStatus;
  urgentItems: CashflowRadarItem[];
}

export interface BranchPerformanceRow {
  branchId: string;
  branchName: string;
  branchCode: string;
  paidOrderCount: number;
  grossRevenue: string; // NUMERIC(19,4)
  grossProfit: string; // NUMERIC(19,4)
  revenueSharePct: number;
}

function daysUntilIso(dateIso: string | undefined, nowMs: number): number | null {
  if (!dateIso) return null;
  const parsed = Date.parse(dateIso);
  if (Number.isNaN(parsed)) return null;
  return Math.ceil((parsed - nowMs) / 86_400_000);
}

export function computeCashflowRadar(
  workspace: Partial<
    Pick<
      TenantWorkspaceData,
      'tenant' | 'crmCustomers' | 'purchaseOrders' | 'boardingInvoices' | 'verticalOps'
    >
  > & { customers?: TenantWorkspaceData['crmCustomers'] },
  currentCashAndBank: string,
  nowMs: number = Date.now()
): CashflowRadarSummary {
  const cashDec = new Decimal(currentCashAndBank || '0');
  const referenceDateIso = new Date(nowMs).toISOString().slice(0, 10);
  let receivablesDec = new Decimal(0);
  let receivablesCount = 0;
  let payablesDec = new Decimal(0);
  let payablesCount = 0;
  let overduePayablesCount = 0;

  const items: CashflowRadarItem[] = [];

  // 1. Supplier Tempo Payables (AP)
  for (const po of workspace.purchaseOrders ?? []) {
    if (po.status === 'DRAFT' || po.status === 'CANCELLED') continue;
    const ap = evaluatePurchaseOrderAp(po, referenceDateIso);
    const rem = new Decimal(ap.remainingAmount || '0');
    if (po.paymentType !== 'TEMPO_HUTANG' || rem.lte(0)) continue;
    payablesDec = payablesDec.plus(rem);
    payablesCount += 1;
    if (ap.agingStatus === 'TERLAMBAT') overduePayablesCount += 1;

    items.push({
      id: `ap-${po.id}`,
      direction: 'OUTFLOW',
      urgency:
        ap.agingStatus === 'TERLAMBAT'
          ? 'OVERDUE'
          : ap.agingStatus === 'JATUH_TEMPO_SEGERA'
          ? 'DUE_SOON'
          : 'OPEN',
      title: `Hutang PO ${po.poNumber}`,
      subtitle: `${po.supplierName} · ${ap.statusLabel}`,
      amount: rem.toFixed(4),
      targetPath: '/purchasing/po',
      daysDelta: ap.daysUntilDue,
    });
  }

  // 2. Customer Kasbon / Piutang Pelanggan (support both crmCustomers and legacy customers alias)
  const seenCustIds = new Set<string>();
  const allCustomers = [...(workspace.crmCustomers ?? []), ...(workspace.customers ?? [])];
  for (const cust of allCustomers) {
    if (seenCustIds.has(cust.id)) continue;
    seenCustIds.add(cust.id);
    const bal = new Decimal(cust.receivableBalance || '0');
    if (bal.lte(0)) continue;
    receivablesDec = receivablesDec.plus(bal);
    receivablesCount += 1;
    items.push({
      id: `ar-cust-${cust.id}`,
      direction: 'INFLOW',
      urgency: 'OPEN',
      title: `Kasbon ${cust.name}`,
      subtitle: cust.phoneWa ? `WA ${cust.phoneWa} · Belum lunas` : 'Piutang pelanggan belum lunas',
      amount: bal.toFixed(4),
      targetPath: '/promo-crm?tab=CRM',
      daysDelta: null,
    });
  }

  // 3. Unpaid Boarding/Kost Invoices
  for (const inv of workspace.boardingInvoices ?? []) {
    if (inv.paymentStatus === 'PAID') continue;
    const rem = new Decimal(inv.totalAmount || '0');
    if (rem.lte(0)) continue;
    receivablesDec = receivablesDec.plus(rem);
    receivablesCount += 1;
    const delta = daysUntilIso(inv.dueDate, nowMs);
    const urgency: CashflowAlertUrgency =
      inv.paymentStatus === 'OVERDUE' || (delta !== null && delta < 0)
        ? 'OVERDUE'
        : delta !== null && delta <= 7
        ? 'DUE_SOON'
        : 'OPEN';
    items.push({
      id: `ar-kost-${inv.id}`,
      direction: 'INFLOW',
      urgency,
      title: `Tagihan Kost ${inv.periodMonth}`,
      subtitle:
        urgency === 'OVERDUE'
          ? 'Lewat jatuh tempo sewa kamar'
          : inv.dueDate
          ? `Jatuh tempo ${inv.dueDate.slice(0, 10)}`
          : 'Tagihan sewa kamar belum lunas',
      amount: rem.toFixed(4),
      targetPath: '/kost',
      daysDelta: delta,
    });
  }

  // 4. Unpaid Academy / Bimbel / Gym SPP Invoices
  for (const spp of workspace.verticalOps?.academyInvoices ?? []) {
    if (spp.status === 'PAID') continue;
    const amt = new Decimal(spp.amount || '0');
    if (amt.lte(0)) continue;
    receivablesDec = receivablesDec.plus(amt);
    receivablesCount += 1;
    const delta = daysUntilIso(spp.dueDate, nowMs);
    const urgency: CashflowAlertUrgency =
      spp.status === 'OVERDUE' || (delta !== null && delta < 0)
        ? 'OVERDUE'
        : delta !== null && delta <= 7
        ? 'DUE_SOON'
        : 'OPEN';
    items.push({
      id: `ar-spp-${spp.id}`,
      direction: 'INFLOW',
      urgency,
      title: `Tagihan SPP ${spp.memberName}`,
      subtitle: `${spp.programName} · ${spp.periodLabel}`,
      amount: amt.toFixed(4),
      targetPath: '/operations',
      daysDelta: delta,
    });
  }

  // Sort by urgency: OVERDUE -> DUE_SOON -> OPEN, then largest amount first
  const urgencyRank: Record<CashflowAlertUrgency, number> = {
    OVERDUE: 0,
    DUE_SOON: 1,
    OPEN: 2,
  };
  items.sort((a, b) => {
    const rankDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
    if (rankDiff !== 0) return rankDiff;
    return new Decimal(b.amount).comparedTo(new Decimal(a.amount));
  });

  const projectedNetDec = cashDec.plus(receivablesDec).minus(payablesDec);

  let healthStatus: CashflowHealthStatus = 'SEHAT';
  if (projectedNetDec.lt(0) || (overduePayablesCount > 0 && cashDec.lt(payablesDec))) {
    healthStatus = 'WASPADA';
  } else if (overduePayablesCount > 0 || payablesDec.gt(cashDec.times('0.7'))) {
    healthStatus = 'PANTAU';
  }

  return {
    currentCashAndBank: cashDec.toFixed(4),
    totalReceivables: receivablesDec.toFixed(4),
    receivablesCount,
    totalSupplierPayables: payablesDec.toFixed(4),
    payablesCount,
    overduePayablesCount,
    projectedNetCash: projectedNetDec.toFixed(4),
    healthStatus,
    urgentItems: items.slice(0, 5),
  };
}

export function computeMultiBranchComparison(
  workspace: Pick<TenantWorkspaceData, 'branches' | 'orders'>
): BranchPerformanceRow[] {
  const branches = workspace.branches ?? [];
  if (branches.length <= 1) return [];

  const paidOrders = (workspace.orders ?? []).filter((o) => o.paymentStatus === 'PAID');
  const map = new Map<
    string,
    { count: number; rev: Decimal; cogs: Decimal }
  >();
  for (const br of branches) {
    map.set(br.id, { count: 0, rev: new Decimal(0), cogs: new Decimal(0) });
  }

  const defaultBranchId = branches[0]?.id;
  let totalRevAll = new Decimal(0);

  for (const order of paidOrders) {
    const targetId = order.branchId && map.has(order.branchId) ? order.branchId : defaultBranchId;
    if (!targetId) continue;
    const entry = map.get(targetId)!;
    const grand = new Decimal(order.grandTotal || '0');
    const cogs = new Decimal(order.totalCogs || '0');
    entry.count += 1;
    entry.rev = entry.rev.plus(grand);
    entry.cogs = entry.cogs.plus(cogs);
    totalRevAll = totalRevAll.plus(grand);
  }

  const rows: BranchPerformanceRow[] = branches.map((br) => {
    const entry = map.get(br.id)!;
    const sharePct = totalRevAll.gt(0)
      ? entry.rev.div(totalRevAll).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
      : 0;
    return {
      branchId: br.id,
      branchName: br.name,
      branchCode: br.code,
      paidOrderCount: entry.count,
      grossRevenue: entry.rev.toFixed(4),
      grossProfit: entry.rev.minus(entry.cogs).toFixed(4),
      revenueSharePct: sharePct,
    };
  });

  rows.sort((a, b) => new Decimal(b.grossRevenue).comparedTo(new Decimal(a.grossRevenue)));
  return rows;
}
