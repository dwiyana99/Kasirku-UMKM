import Decimal from 'decimal.js';
import type { ActivityLogEntry, Order, StaffAccount } from '../../types/domain.ts';

export interface StaffPerformanceRow {
  actorKey: string;
  actorName: string;
  actorEmail: string;
  roleLabel: string;
  isOwner: boolean;
  isActive: boolean;
  paidOrderCount: number;
  voidCount: number;
  grossSales: string; // NUMERIC(19,4)
  avgBasket: string; // NUMERIC(19,4)
  discountGiven: string; // NUMERIC(19,4)
  estimatedCommission: string; // NUMERIC(19,4)
  usesExplicitCommission: boolean;
  salesSharePct: number;
}

export interface StaffPerformanceSummary {
  commissionRatePct: number;
  dateRangeDays: number | 'ALL';
  totalPaidOrders: number;
  totalVoidCount: number;
  totalGrossSales: string;
  totalEstimatedCommission: string;
  topPerformerName: string | null;
  rows: StaffPerformanceRow[];
}

export interface ComputeStaffPerformanceParams {
  orders: Order[];
  staffAccounts: StaffAccount[];
  activityLogs?: ActivityLogEntry[];
  ownerEmail?: string;
  ownerName?: string;
  commissionRatePct?: number;
  dateRangeDays?: number | 'ALL';
  referenceDate?: Date;
}

function toSafeDecimal(value: string | number | undefined | null): Decimal {
  if (value === undefined || value === null || value === '') return new Decimal(0);
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
}

export function computeStaffPerformance(
  params: ComputeStaffPerformanceParams
): StaffPerformanceSummary {
  const {
    orders,
    staffAccounts,
    activityLogs = [],
    ownerEmail = '',
    ownerName = 'Pemilik / Kasir Utama',
    dateRangeDays = 30,
    referenceDate = new Date(),
  } = params;

  const safeRatePct = Number.isFinite(params.commissionRatePct)
    ? Math.max(0, Math.min(50, Number(params.commissionRatePct)))
    : 2;

  const cutoffMs =
    dateRangeDays === 'ALL'
      ? null
      : referenceDate.getTime() - dateRangeDays * 24 * 60 * 60 * 1000;

  const staffByEmail = new Map<string, StaffAccount>();
  const staffByName = new Map<string, StaffAccount>();
  for (const staff of staffAccounts) {
    if (staff.email) {
      staffByEmail.set(staff.email.trim().toLowerCase(), staff);
    }
    if (staff.fullName) {
      staffByName.set(staff.fullName.trim().toLowerCase(), staff);
    }
  }

  const normalizedOwnerEmail = ownerEmail.trim().toLowerCase();

  interface Accumulator {
    actorKey: string;
    actorName: string;
    actorEmail: string;
    roleLabel: string;
    isOwner: boolean;
    isActive: boolean;
    paidOrderCount: number;
    voidCount: number;
    grossSales: Decimal;
    discountGiven: Decimal;
    explicitCommission: Decimal;
  }

  const buckets = new Map<string, Accumulator>();

  const ensureBucket = (
    actorKey: string,
    actorName: string,
    actorEmail: string,
    roleLabel: string,
    isOwner: boolean,
    isActive: boolean
  ): Accumulator => {
    const existing = buckets.get(actorKey);
    if (existing) return existing;
    const created: Accumulator = {
      actorKey,
      actorName,
      actorEmail,
      roleLabel,
      isOwner,
      isActive,
      paidOrderCount: 0,
      voidCount: 0,
      grossSales: new Decimal(0),
      discountGiven: new Decimal(0),
      explicitCommission: new Decimal(0),
    };
    buckets.set(actorKey, created);
    return created;
  };

  // Seed all registered staff accounts so every team member is visible even at 0 sales
  for (const staff of staffAccounts) {
    const key = staff.email ? `staff:${staff.email.trim().toLowerCase()}` : `staff:${staff.id}`;
    ensureBucket(
      key,
      staff.fullName,
      staff.email,
      staff.roleTitle || 'Pegawai',
      false,
      staff.isActive
    );
  }

  const resolveOrderActor = (order: Order): Accumulator => {
    const emailKey = order.cashierEmail?.trim().toLowerCase() ?? '';
    if (emailKey && staffByEmail.has(emailKey)) {
      const s = staffByEmail.get(emailKey)!;
      return ensureBucket(
        `staff:${emailKey}`,
        s.fullName,
        s.email,
        s.roleTitle || 'Pegawai',
        false,
        s.isActive
      );
    }

    const stylistName = order.stylistName?.trim();
    if (stylistName) {
      const matched = staffByName.get(stylistName.toLowerCase());
      if (matched) {
        const key = matched.email
          ? `staff:${matched.email.trim().toLowerCase()}`
          : `staff:${matched.id}`;
        return ensureBucket(
          key,
          matched.fullName,
          matched.email,
          matched.roleTitle || 'Terapis / Kapster',
          false,
          matched.isActive
        );
      }
      return ensureBucket(
        `stylist:${stylistName.toLowerCase()}`,
        stylistName,
        '',
        'Kapster / Terapis',
        false,
        true
      );
    }

    if (emailKey && emailKey !== normalizedOwnerEmail) {
      return ensureBucket(
        `cashier:${emailKey}`,
        order.cashierEmail || 'Kasir',
        order.cashierEmail || '',
        'Kasir',
        false,
        true
      );
    }

    return ensureBucket(
      'owner:primary',
      ownerName || 'Pemilik / Kasir Utama',
      ownerEmail,
      'Pemilik Usaha',
      true,
      true
    );
  };

  for (const order of orders) {
    if (cutoffMs !== null) {
      const createdMs = new Date(order.createdAt).getTime();
      if (Number.isFinite(createdMs) && createdMs < cutoffMs) {
        continue;
      }
    }

    const bucket = resolveOrderActor(order);

    if (order.paymentStatus === 'VOID') {
      bucket.voidCount += 1;
      continue;
    }

    if (order.paymentStatus === 'PAID') {
      bucket.paidOrderCount += 1;
      bucket.grossSales = bucket.grossSales.plus(toSafeDecimal(order.grandTotal));
      bucket.discountGiven = bucket.discountGiven.plus(toSafeDecimal(order.discountAmount));
      if (order.stylistCommissionAmount) {
        bucket.explicitCommission = bucket.explicitCommission.plus(
          toSafeDecimal(order.stylistCommissionAmount)
        );
      }
    }
  }

  // Attribute VOID_ORDER logs if order-level void wasn't linked to that actor
  const voidLogsByEmail = new Map<string, number>();
  for (const log of activityLogs) {
    if (log.actionType !== 'VOID_ORDER') continue;
    if (cutoffMs !== null) {
      const logMs = new Date(log.createdAt).getTime();
      if (Number.isFinite(logMs) && logMs < cutoffMs) continue;
    }
    const email = log.actorEmail?.trim().toLowerCase() || 'owner:primary';
    voidLogsByEmail.set(email, (voidLogsByEmail.get(email) ?? 0) + 1);
  }

  for (const bucket of buckets.values()) {
    const emailLookup = bucket.isOwner
      ? normalizedOwnerEmail || 'owner:primary'
      : bucket.actorEmail.trim().toLowerCase();
    const loggedVoids = voidLogsByEmail.get(emailLookup) ?? 0;
    if (loggedVoids > bucket.voidCount) {
      bucket.voidCount = loggedVoids;
    }
  }

  let totalPaidOrders = 0;
  let totalVoidCount = 0;
  let totalGrossSales = new Decimal(0);
  let totalEstimatedCommission = new Decimal(0);

  for (const bucket of buckets.values()) {
    totalPaidOrders += bucket.paidOrderCount;
    totalVoidCount += bucket.voidCount;
    totalGrossSales = totalGrossSales.plus(bucket.grossSales);
  }

  const rateFactor = new Decimal(safeRatePct).div(100);

  const rows: StaffPerformanceRow[] = Array.from(buckets.values()).map((bucket) => {
    const avgBasket =
      bucket.paidOrderCount > 0
        ? bucket.grossSales.div(bucket.paidOrderCount)
        : new Decimal(0);

    const usesExplicitCommission = bucket.explicitCommission.greaterThan(0);
    const commission = usesExplicitCommission
      ? bucket.explicitCommission
      : bucket.grossSales.times(rateFactor);

    totalEstimatedCommission = totalEstimatedCommission.plus(commission);

    const salesSharePct = totalGrossSales.greaterThan(0)
      ? Number(bucket.grossSales.div(totalGrossSales).times(100).toFixed(1))
      : 0;

    return {
      actorKey: bucket.actorKey,
      actorName: bucket.actorName,
      actorEmail: bucket.actorEmail,
      roleLabel: bucket.roleLabel,
      isOwner: bucket.isOwner,
      isActive: bucket.isActive,
      paidOrderCount: bucket.paidOrderCount,
      voidCount: bucket.voidCount,
      grossSales: bucket.grossSales.toFixed(4),
      avgBasket: avgBasket.toFixed(4),
      discountGiven: bucket.discountGiven.toFixed(4),
      estimatedCommission: commission.toFixed(4),
      usesExplicitCommission,
      salesSharePct,
    };
  });

  rows.sort((a, b) => {
    const diff = new Decimal(b.grossSales).minus(a.grossSales);
    if (!diff.isZero()) return diff.isPositive() ? 1 : -1;
    if (b.paidOrderCount !== a.paidOrderCount) return b.paidOrderCount - a.paidOrderCount;
    return a.actorName.localeCompare(b.actorName, 'id');
  });

  const topRow = rows.find((r) => new Decimal(r.grossSales).greaterThan(0));

  return {
    commissionRatePct: safeRatePct,
    dateRangeDays,
    totalPaidOrders,
    totalVoidCount,
    totalGrossSales: totalGrossSales.toFixed(4),
    totalEstimatedCommission: totalEstimatedCommission.toFixed(4),
    topPerformerName: topRow ? topRow.actorName : null,
    rows,
  };
}
