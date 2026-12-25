/**
 * Pure Sales Intelligence Engine (Peak Hours, Top Products, Slow Movers,
 * Days-of-Cover Stock Forecasting, and Sales Channel Breakdown).
 * Strictly Decimal.js for all financial and inventory metrics.
 */
import Decimal from 'decimal.js';
import type { Order, Product } from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type SalesChannelKey =
  | 'POS_STORE'
  | 'QR_SELF_ORDER'
  | 'SHOPEE'
  | 'TOKOPEDIA'
  | 'TIKTOK_SHOP'
  | 'GOFOOD_GRABFOOD'
  | 'WHATSAPP_ORDER';

export const SALES_CHANNEL_LABELS: Record<SalesChannelKey, string> = {
  POS_STORE: 'Kasir Toko Fisik',
  QR_SELF_ORDER: 'Pesan Meja QR',
  SHOPEE: 'Shopee',
  TOKOPEDIA: 'Tokopedia',
  TIKTOK_SHOP: 'TikTok Shop',
  GOFOOD_GRABFOOD: 'GoFood / GrabFood',
  WHATSAPP_ORDER: 'Pesanan WhatsApp',
};

export interface HourlyTrafficPoint {
  hour: number; // 6..23
  label: string; // "08:00"
  orderCount: number;
  revenue: string;
  revenueNumber: number;
}

export interface ProductPerformanceItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  qtySold: number;
  revenue: string;
  grossProfit: string;
  marginPct: number;
}

export interface SlowMoverItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  stockQty: number;
  qtySold30d: number;
  tiedCapital: string;
}

export interface StockForecastItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  stockQty: number;
  avgDailySold: number;
  daysOfCover: number;
  recommendedReorderQty: number;
  severity: 'CRITICAL' | 'WARNING';
}

export interface ChannelBreakdownItem {
  channel: SalesChannelKey;
  label: string;
  orderCount: number;
  grossSales: string;
  commissionFee: string;
  netSales: string;
  sharePct: number;
}

export interface SalesIntelligenceReport {
  lookbackDays: number;
  paidOrderCount: number;
  hourlyTraffic: HourlyTrafficPoint[];
  peakHour: HourlyTrafficPoint | null;
  topProducts: ProductPerformanceItem[];
  slowMovers: SlowMoverItem[];
  stockForecasts: StockForecastItem[];
  channelBreakdown: ChannelBreakdownItem[];
}

export function resolveOrderSalesChannel(order: Order): SalesChannelKey {
  const explicit = (order as Order & { salesChannel?: SalesChannelKey }).salesChannel;
  if (explicit && explicit in SALES_CHANNEL_LABELS) return explicit;
  if (order.orderSource === 'QR_SELF_ORDER') return 'QR_SELF_ORDER';
  return 'POS_STORE';
}

export function computeSalesIntelligence(params: {
  orders: Order[];
  products: Product[];
  nowIso?: string;
  lookbackDays?: number;
}): SalesIntelligenceReport {
  const { orders, products, lookbackDays = 30 } = params;
  const nowMs = params.nowIso ? new Date(params.nowIso).getTime() : Date.now();
  const cutoffMs = nowMs - lookbackDays * 86_400_000;
  const forecastCutoffMs = nowMs - 14 * 86_400_000;

  const paidOrders = orders.filter((o) => {
    if (o.paymentStatus !== 'PAID') return false;
    const ts = new Date(o.createdAt).getTime();
    return Number.isFinite(ts) && ts >= cutoffMs && ts <= nowMs + 86_400_000;
  });

  // 1. Hourly traffic (06:00 - 23:00)
  const hourBuckets = new Map<number, { count: number; rev: Decimal }>();
  for (let h = 6; h <= 23; h++) {
    hourBuckets.set(h, { count: 0, rev: new Decimal(0) });
  }

  // 2. Product sales accumulator
  const prodPerf = new Map<
    string,
    { name: string; sku: string; unit: string; qty30: Decimal; qty14: Decimal; rev: Decimal; cogs: Decimal }
  >();
  const prodLookup = new Map(products.map((p) => [p.id, p]));

  // 3. Channel accumulator
  const channelAcc = new Map<
    SalesChannelKey,
    { count: number; gross: Decimal; commission: Decimal }
  >();

  let totalRevenueAllChannels = new Decimal(0);

  for (const order of paidOrders) {
    const orderDate = new Date(order.createdAt);
    const hour = Math.min(23, Math.max(6, orderDate.getHours()));
    const grand = new Decimal(order.grandTotal || '0');
    const hb = hourBuckets.get(hour)!;
    hb.count += 1;
    hb.rev = hb.rev.plus(grand);

    const ch = resolveOrderSalesChannel(order);
    const commission = new Decimal(
      (order as Order & { channelCommissionFee?: string }).channelCommissionFee || '0'
    );
    const chBucket = channelAcc.get(ch) ?? {
      count: 0,
      gross: new Decimal(0),
      commission: new Decimal(0),
    };
    chBucket.count += 1;
    chBucket.gross = chBucket.gross.plus(grand);
    chBucket.commission = chBucket.commission.plus(commission);
    channelAcc.set(ch, chBucket);
    totalRevenueAllChannels = totalRevenueAllChannels.plus(grand);

    const isWithin14d = orderDate.getTime() >= forecastCutoffMs;
    for (const item of order.items) {
      const prod = prodLookup.get(item.productId);
      const qty = new Decimal(item.qty || '0');
      const rev = qty.mul(new Decimal(item.unitPrice || '0'));
      const cogs = qty.mul(new Decimal(item.unitCogs || prod?.costPriceAvg || '0'));
      const entry = prodPerf.get(item.productId) ?? {
        name: prod?.name || item.itemNameSnapshot,
        sku: prod?.sku || '-',
        unit: prod?.unit || 'pcs',
        qty30: new Decimal(0),
        qty14: new Decimal(0),
        rev: new Decimal(0),
        cogs: new Decimal(0),
      };
      entry.qty30 = entry.qty30.plus(qty);
      if (isWithin14d) entry.qty14 = entry.qty14.plus(qty);
      entry.rev = entry.rev.plus(rev);
      entry.cogs = entry.cogs.plus(cogs);
      prodPerf.set(item.productId, entry);
    }
  }

  const hourlyTraffic: HourlyTrafficPoint[] = Array.from(hourBuckets.entries()).map(
    ([hour, data]) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      orderCount: data.count,
      revenue: data.rev.toFixed(4),
      revenueNumber: data.rev.toDecimalPlaces(0).toNumber(),
    })
  );

  const peakHour =
    hourlyTraffic
      .filter((h) => h.orderCount > 0)
      .sort((a, b) => b.revenueNumber - a.revenueNumber || b.orderCount - a.orderCount)[0] ?? null;

  const topProducts: ProductPerformanceItem[] = Array.from(prodPerf.entries())
    .map(([productId, e]) => {
      const profit = e.rev.minus(e.cogs);
      const marginPct = e.rev.gt(0)
        ? profit.div(e.rev).mul(100).toDecimalPlaces(1).toNumber()
        : 0;
      return {
        productId,
        name: e.name,
        sku: e.sku,
        unit: e.unit,
        qtySold: e.qty30.toDecimalPlaces(2).toNumber(),
        revenue: e.rev.toFixed(4),
        grossProfit: profit.toFixed(4),
        marginPct,
      };
    })
    .sort((a, b) => new Decimal(b.grossProfit).comparedTo(new Decimal(a.grossProfit)))
    .slice(0, 10);

  // Slow movers: active retail goods with stock > 0 and sold <= 1 in 30 days
  const slowMovers: SlowMoverItem[] = products
    .filter((p) => p.isAvailable && p.itemType === 'RETAIL_GOODS' && new Decimal(p.stockQty || '0').gt(0))
    .map((p) => {
      const perf = prodPerf.get(p.id);
      const qtySold30d = perf ? perf.qty30.toDecimalPlaces(2).toNumber() : 0;
      const stockDec = new Decimal(p.stockQty || '0');
      const tiedCapital = stockDec.mul(new Decimal(p.costPriceAvg || '0'));
      return {
        productId: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        stockQty: stockDec.toDecimalPlaces(2).toNumber(),
        qtySold30d,
        tiedCapital: tiedCapital.toFixed(4),
      };
    })
    .filter((item) => item.qtySold30d <= 1)
    .sort((a, b) => new Decimal(b.tiedCapital).comparedTo(new Decimal(a.tiedCapital)))
    .slice(0, 8);

  // Days of cover forecast (14-day run rate)
  const stockForecasts: StockForecastItem[] = products
    .filter((p) => p.isAvailable && p.itemType === 'RETAIL_GOODS')
    .map((p) => {
      const perf = prodPerf.get(p.id);
      if (!perf || perf.qty14.lte(0)) return null;
      const avgDaily = perf.qty14.div(14);
      const stockDec = new Decimal(p.stockQty || '0');
      const daysOfCover = stockDec.lte(0)
        ? 0
        : stockDec.div(avgDaily).toDecimalPlaces(1).toNumber();
      if (daysOfCover > 14) return null;
      // Target 14 days stock coverage
      const recommended = Decimal.max(
        new Decimal(1),
        avgDaily.mul(14).minus(stockDec).ceil()
      ).toNumber();
      return {
        productId: p.id,
        name: p.name,
        sku: p.sku,
        unit: p.unit,
        stockQty: stockDec.toDecimalPlaces(2).toNumber(),
        avgDailySold: avgDaily.toDecimalPlaces(2).toNumber(),
        daysOfCover,
        recommendedReorderQty: recommended,
        severity: daysOfCover <= 3 ? ('CRITICAL' as const) : ('WARNING' as const),
      };
    })
    .filter((x): x is StockForecastItem => x !== null)
    .sort((a, b) => a.daysOfCover - b.daysOfCover)
    .slice(0, 8);

  const channelBreakdown: ChannelBreakdownItem[] = Array.from(channelAcc.entries())
    .map(([channel, d]) => {
      const net = Decimal.max(new Decimal(0), d.gross.minus(d.commission));
      const sharePct = totalRevenueAllChannels.gt(0)
        ? d.gross.div(totalRevenueAllChannels).mul(100).toDecimalPlaces(1).toNumber()
        : 0;
      return {
        channel,
        label: SALES_CHANNEL_LABELS[channel],
        orderCount: d.count,
        grossSales: d.gross.toFixed(4),
        commissionFee: d.commission.toFixed(4),
        netSales: net.toFixed(4),
        sharePct,
      };
    })
    .sort((a, b) => new Decimal(b.grossSales).comparedTo(new Decimal(a.grossSales)));

  return {
    lookbackDays,
    paidOrderCount: paidOrders.length,
    hourlyTraffic,
    peakHour,
    topProducts,
    slowMovers,
    stockForecasts,
    channelBreakdown,
  };
}
