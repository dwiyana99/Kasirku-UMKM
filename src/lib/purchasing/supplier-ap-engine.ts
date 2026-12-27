/**
 * Pure Supplier Accounts Payable (Hutang Supplier Tempo) aging & summary engine.
 * All money calculations strictly use Decimal.js (NUMERIC(19, 4)).
 */

import Decimal from 'decimal.js';
import type { PurchaseOrder } from '../../types/domain.ts';

export type SupplierApAgingStatus =
  | 'TUNAI'
  | 'LUNAS'
  | 'TERLAMBAT'
  | 'JATUH_TEMPO_SEGERA'
  | 'BELUM_JATUH_TEMPO';

export interface PurchaseOrderApSnapshot {
  poId: string;
  totalWithShipping: string; // NUMERIC(19,4)
  paidAmount: string; // NUMERIC(19,4)
  remainingAmount: string; // NUMERIC(19,4)
  agingStatus: SupplierApAgingStatus;
  daysUntilDue: number | null;
  statusLabel: string;
}

export interface SupplierApPortfolioSummary {
  totalOutstandingDebt: string; // NUMERIC(19,4)
  overdueDebt: string; // NUMERIC(19,4)
  dueSoonDebt: string; // NUMERIC(19,4)
  unpaidPoCount: number;
  overduePoCount: number;
  dueSoonPoCount: number;
  settledTempoPoCount: number;
}

const MS_PER_DAY = 86_400_000;

function parseIsoDayUtc(dateStr?: string): number | null {
  if (!dateStr) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function evaluatePurchaseOrderAp(
  po: PurchaseOrder,
  referenceDateIso: string = new Date().toISOString().slice(0, 10)
): PurchaseOrderApSnapshot {
  const total = new Decimal(po.totalEstimatedCost || '0').plus(
    new Decimal(po.landedCostShipping || '0')
  );
  const paid = new Decimal(po.paidAmount || po.amountPaid || '0');
  const remaining = Decimal.max(new Decimal(0), total.minus(paid));

  if (po.paymentType !== 'TEMPO_HUTANG') {
    return {
      poId: po.id,
      totalWithShipping: total.toFixed(4),
      paidAmount: total.toFixed(4),
      remainingAmount: '0.0000',
      agingStatus: 'TUNAI',
      daysUntilDue: null,
      statusLabel: 'Pembayaran Tunai',
    };
  }

  if (remaining.lte(0)) {
    return {
      poId: po.id,
      totalWithShipping: total.toFixed(4),
      paidAmount: paid.toFixed(4),
      remainingAmount: '0.0000',
      agingStatus: 'LUNAS',
      daysUntilDue: null,
      statusLabel: 'Lunas Tempo',
    };
  }

  const refDay = parseIsoDayUtc(referenceDateIso);
  const dueDay = parseIsoDayUtc(po.dueDate);
  const daysUntilDue =
    refDay !== null && dueDay !== null ? Math.round((dueDay - refDay) / MS_PER_DAY) : null;

  if (daysUntilDue !== null && daysUntilDue < 0) {
    return {
      poId: po.id,
      totalWithShipping: total.toFixed(4),
      paidAmount: paid.toFixed(4),
      remainingAmount: remaining.toFixed(4),
      agingStatus: 'TERLAMBAT',
      daysUntilDue,
      statusLabel: `Lewat ${Math.abs(daysUntilDue)} hari`,
    };
  }

  if (daysUntilDue !== null && daysUntilDue <= 7) {
    return {
      poId: po.id,
      totalWithShipping: total.toFixed(4),
      paidAmount: paid.toFixed(4),
      remainingAmount: remaining.toFixed(4),
      agingStatus: 'JATUH_TEMPO_SEGERA',
      daysUntilDue,
      statusLabel: daysUntilDue === 0 ? 'Jatuh tempo hari ini' : `Jatuh tempo H-${daysUntilDue}`,
    };
  }

  return {
    poId: po.id,
    totalWithShipping: total.toFixed(4),
    paidAmount: paid.toFixed(4),
    remainingAmount: remaining.toFixed(4),
    agingStatus: 'BELUM_JATUH_TEMPO',
    daysUntilDue,
    statusLabel: daysUntilDue !== null ? `Sisa ${daysUntilDue} hari` : 'Tempo Aktif',
  };
}

export function summarizeSupplierApPortfolio(
  purchaseOrders: readonly PurchaseOrder[],
  referenceDateIso: string = new Date().toISOString().slice(0, 10)
): SupplierApPortfolioSummary {
  let totalOutstanding = new Decimal(0);
  let overdueDebt = new Decimal(0);
  let dueSoonDebt = new Decimal(0);
  let unpaidPoCount = 0;
  let overduePoCount = 0;
  let dueSoonPoCount = 0;
  let settledTempoPoCount = 0;

  for (const po of purchaseOrders) {
    if (po.status === 'CANCELLED') continue;
    if (po.paymentType !== 'TEMPO_HUTANG') continue;
    // Only count received or partially received POs as active supplier debt
    if (po.status !== 'RECEIVED' && po.status !== 'PARTIAL') continue;

    const snap = evaluatePurchaseOrderAp(po, referenceDateIso);
    const rem = new Decimal(snap.remainingAmount);

    if (snap.agingStatus === 'LUNAS') {
      settledTempoPoCount += 1;
      continue;
    }

    unpaidPoCount += 1;
    totalOutstanding = totalOutstanding.plus(rem);

    if (snap.agingStatus === 'TERLAMBAT') {
      overduePoCount += 1;
      overdueDebt = overdueDebt.plus(rem);
    } else if (snap.agingStatus === 'JATUH_TEMPO_SEGERA') {
      dueSoonPoCount += 1;
      dueSoonDebt = dueSoonDebt.plus(rem);
    }
  }

  return {
    totalOutstandingDebt: totalOutstanding.toFixed(4),
    overdueDebt: overdueDebt.toFixed(4),
    dueSoonDebt: dueSoonDebt.toFixed(4),
    unpaidPoCount,
    overduePoCount,
    dueSoonPoCount,
    settledTempoPoCount,
  };
}
