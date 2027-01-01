import Decimal from 'decimal.js';
import { buildWhatsappDirectUrl } from '../landing/url-helper.ts';
import type { CrmCustomer, Order, Promotion } from '../../types/domain.ts';

export type CustomerRetentionSegment = 'DORMANT' | 'VIP' | 'ACTIVE' | 'NEW_CONTACT';

export interface RetentionCandidate {
  customerId: string;
  customerName: string;
  phoneWa: string;
  segment: CustomerRetentionSegment;
  orderCount: number;
  lifetimeSpend: string; // NUMERIC(19,4)
  lastOrderAt: string | null;
  daysSinceLastOrder: number | null;
  suggestedMessage: string;
  waFollowUpUrl: string | null;
}

export interface CrmRetentionSummary {
  dormantDaysThreshold: number;
  totalCustomers: number;
  dormantCount: number;
  vipCount: number;
  reachableFollowUpCount: number;
  candidates: RetentionCandidate[];
}

export interface ComputeCrmRetentionParams {
  customers: CrmCustomer[];
  orders: Order[];
  businessName: string;
  promoOfferLabel?: string | null;
  dormantDaysThreshold?: number;
  vipMinSpend?: number;
  vipMinOrders?: number;
  referenceDate?: Date;
}

function normalizePhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/\D/g, '');
}

function safeDecimal(val?: string | number | null): Decimal {
  if (val === undefined || val === null || val === '') return new Decimal(0);
  try {
    return new Decimal(val);
  } catch {
    return new Decimal(0);
  }
}

export function buildCustomerFollowUpMessage(params: {
  customerName: string;
  businessName: string;
  segment: CustomerRetentionSegment;
  daysSinceLastOrder: number | null;
  promoOfferLabel?: string | null;
}): string {
  const { customerName, businessName, segment, daysSinceLastOrder, promoOfferLabel } = params;
  const cleanName = customerName.trim() || 'Kak';
  const promoSentence = promoOfferLabel?.trim()
    ? ` Saat ini kami sedang ada penawaran spesial: ${promoOfferLabel.trim()}.`
    : '';

  if (segment === 'DORMANT') {
    const gapText =
      daysSinceLastOrder && daysSinceLastOrder > 0
        ? `sudah ${daysSinceLastOrder} hari`
        : 'sudah cukup lama';
    return `Halo ${cleanName}, apa kabar? Rasanya ${gapText} belum mampir ke ${businessName}.${promoSentence} Kalau sedang butuh produk atau layanan kami, balas pesan ini ya, siap kami bantu.`;
  }

  if (segment === 'VIP') {
    return `Halo ${cleanName}, terima kasih banyak sudah menjadi pelanggan setia ${businessName}.${promoSentence} Kabari kami kapan pun butuh pesanan atau layanan lagi ya.`;
  }

  return `Halo ${cleanName}, salam hangat dari ${businessName}.${promoSentence} Jika ada yang ingin ditanyakan atau dipesan, silakan balas pesan ini kapan saja.`;
}

export function pickDefaultPromoOfferLabel(promotions: readonly Promotion[] = []): string | null {
  const active = promotions.find((p) => p.isActive);
  if (!active) return null;
  return active.code ? `${active.name} (Kode: ${active.code})` : active.name;
}

export function computeCrmRetention(params: ComputeCrmRetentionParams): CrmRetentionSummary {
  const {
    customers,
    orders,
    businessName,
    promoOfferLabel = null,
    dormantDaysThreshold = 30,
    vipMinSpend = 500000,
    vipMinOrders = 3,
    referenceDate = new Date(),
  } = params;

  const paidOrders = orders.filter((o) => o.paymentStatus === 'PAID');
  const nowMs = referenceDate.getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  const candidates: RetentionCandidate[] = customers.map((customer) => {
    const custPhoneNorm = normalizePhoneDigits(customer.phoneWa);
    const custNameNorm = customer.name.trim().toLowerCase();

    const matchedOrders = paidOrders.filter((o) => {
      if (o.customerId && o.customerId === customer.id) return true;
      const orderPhoneNorm = normalizePhoneDigits(o.customerPhoneWa);
      if (custPhoneNorm && orderPhoneNorm && custPhoneNorm === orderPhoneNorm) return true;
      if (
        custNameNorm &&
        o.customerName &&
        o.customerName.trim().toLowerCase() === custNameNorm
      ) {
        return true;
      }
      return false;
    });

    let computedSpend = new Decimal(0);
    let lastOrderMs: number | null = null;
    let lastOrderAt: string | null = null;

    for (const order of matchedOrders) {
      computedSpend = computedSpend.plus(safeDecimal(order.grandTotal));
      const ms = new Date(order.createdAt).getTime();
      if (Number.isFinite(ms) && (lastOrderMs === null || ms > lastOrderMs)) {
        lastOrderMs = ms;
        lastOrderAt = order.createdAt;
      }
    }

    const storedSpend = Decimal.max(
      safeDecimal(customer.totalSpend),
      safeDecimal(customer.totalSpent)
    );
    const lifetimeSpend = Decimal.max(computedSpend, storedSpend);

    const daysSinceLastOrder =
      lastOrderMs !== null ? Math.max(0, Math.floor((nowMs - lastOrderMs) / dayMs)) : null;

    let segment: CustomerRetentionSegment = 'NEW_CONTACT';
    if (daysSinceLastOrder !== null && daysSinceLastOrder >= dormantDaysThreshold) {
      segment = 'DORMANT';
    } else if (
      matchedOrders.length >= vipMinOrders ||
      lifetimeSpend.greaterThanOrEqualTo(vipMinSpend)
    ) {
      segment = 'VIP';
    } else if (daysSinceLastOrder !== null) {
      segment = 'ACTIVE';
    }

    const suggestedMessage = buildCustomerFollowUpMessage({
      customerName: customer.name,
      businessName,
      segment,
      daysSinceLastOrder,
      promoOfferLabel,
    });

    const waFollowUpUrl = buildWhatsappDirectUrl(customer.phoneWa, suggestedMessage);

    return {
      customerId: customer.id,
      customerName: customer.name,
      phoneWa: customer.phoneWa || '',
      segment,
      orderCount: matchedOrders.length,
      lifetimeSpend: lifetimeSpend.toFixed(4),
      lastOrderAt,
      daysSinceLastOrder,
      suggestedMessage,
      waFollowUpUrl,
    };
  });

  const segmentRank: Record<CustomerRetentionSegment, number> = {
    DORMANT: 0,
    VIP: 1,
    NEW_CONTACT: 2,
    ACTIVE: 3,
  };

  candidates.sort((a, b) => {
    const rankDiff = segmentRank[a.segment] - segmentRank[b.segment];
    if (rankDiff !== 0) return rankDiff;
    if (a.segment === 'DORMANT' && b.segment === 'DORMANT') {
      return (b.daysSinceLastOrder ?? 0) - (a.daysSinceLastOrder ?? 0);
    }
    const spendDiff = new Decimal(b.lifetimeSpend).minus(a.lifetimeSpend);
    if (!spendDiff.isZero()) return spendDiff.isPositive() ? 1 : -1;
    return a.customerName.localeCompare(b.customerName, 'id');
  });

  const dormantCount = candidates.filter((c) => c.segment === 'DORMANT').length;
  const vipCount = candidates.filter((c) => c.segment === 'VIP').length;
  const reachableFollowUpCount = candidates.filter(
    (c) => Boolean(c.waFollowUpUrl) && (c.segment === 'DORMANT' || c.segment === 'VIP')
  ).length;

  return {
    dormantDaysThreshold,
    totalCustomers: customers.length,
    dormantCount,
    vipCount,
    reachableFollowUpCount,
    candidates,
  };
}
