/**
 * Pure Stock Card (Kartu Stok / Riwayat Pergerakan Stok) Engine.
 * Builds chronological IN/OUT movement ledger per product with exact Decimal.js running balances.
 */
import Decimal from 'decimal.js';
import { downloadExcelWorkbook } from '../export/excel-spreadsheet.ts';
import type {
  InventoryMovement,
  Order,
  Product,
  PurchaseOrder,
  SalesReturnRecord,
} from '../../types/domain.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface StockCardRow {
  id: string;
  createdAt: string;
  movementType: InventoryMovement['movementType'];
  sourceLabel: string;
  referenceLabel: string;
  variantName?: string;
  qtyIn: string;
  qtyOut: string;
  runningBalance: string;
  unitCost: string;
  actorName: string;
  notes: string;
}

export interface ProductStockCardReport {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  openingBalance: string;
  totalIn: string;
  totalOut: string;
  closingBalance: string;
  currentSystemStock: string;
  rows: StockCardRow[];
}

const MOVEMENT_LABELS: Record<InventoryMovement['movementType'], string> = {
  IN_PURCHASE: 'Masuk Pembelian / Kulakan',
  OUT_SALE: 'Keluar Penjualan',
  OUT_RECIPE: 'Terpakai Resep / Produksi',
  OPNAME_ADJ: 'Penyesuaian / Stok Opname',
  TRANSFER_OUT: 'Transfer Keluar Cabang',
  TRANSFER_IN: 'Transfer Masuk Cabang',
  AGRO_USAGE: 'Pemakaian Operasional',
  AGRO_HARVEST: 'Hasil Panen / Produksi',
  RETURN_IN: 'Retur Pelanggan Masuk',
};

export function formatMovementTypeIndonesian(type: InventoryMovement['movementType']): string {
  return MOVEMENT_LABELS[type] ?? 'Pergerakan Stok';
}

export function buildProductStockCard(params: {
  product: Product;
  inventoryMovements: InventoryMovement[];
  orders?: Order[];
  purchaseOrders?: PurchaseOrder[];
  salesReturns?: SalesReturnRecord[];
  startDate?: string; // YYYY-MM-DD optional
  endDate?: string; // YYYY-MM-DD optional
}): ProductStockCardReport {
  const {
    product,
    inventoryMovements,
    orders = [],
    purchaseOrders = [],
    salesReturns = [],
    startDate,
    endDate,
  } = params;

  const orderMap = new Map(orders.map((o) => [o.id, o.orderNumber]));
  const poMap = new Map(purchaseOrders.map((po) => [po.id, po.poNumber]));
  const returnMap = new Map(salesReturns.map((r) => [r.id, r.returnNumber]));

  // Sort chronologically ascending
  const productMovements = inventoryMovements
    .filter((m) => m.productId === product.id)
    .slice()
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  // Calculate opening balance by anchoring from current product stock backward over ALL movements
  const currentStockDec = new Decimal(product.stockQty || '0');
  let totalNetAll = new Decimal(0);
  for (const m of productMovements) {
    totalNetAll = totalNetAll.plus(new Decimal(m.qtyChange || '0'));
  }
  const initialBaseBalance = currentStockDec.minus(totalNetAll);

  let running = initialBaseBalance;
  let openingBalance = initialBaseBalance;
  let totalIn = new Decimal(0);
  let totalOut = new Decimal(0);
  const rows: StockCardRow[] = [];

  for (const m of productMovements) {
    const dateKey = m.createdAt.slice(0, 10);
    const delta = new Decimal(m.qtyChange || '0');

    if (startDate && dateKey < startDate) {
      running = running.plus(delta);
      openingBalance = running;
      continue;
    }

    if (endDate && dateKey > endDate) {
      continue;
    }

    running = running.plus(delta);
    const qtyIn = delta.gt(0) ? delta : new Decimal(0);
    const qtyOut = delta.lt(0) ? delta.abs() : new Decimal(0);
    totalIn = totalIn.plus(qtyIn);
    totalOut = totalOut.plus(qtyOut);

    const refId = m.referenceId || '';
    const refLabel =
      (refId && orderMap.get(refId)) ||
      (refId && poMap.get(refId)) ||
      (refId && returnMap.get(refId)) ||
      m.receiptNumber ||
      (refId ? refId.slice(0, 14) : '-');

    rows.push({
      id: m.id,
      createdAt: m.createdAt,
      movementType: m.movementType,
      sourceLabel: formatMovementTypeIndonesian(m.movementType),
      referenceLabel: refLabel,
      variantName: (m as InventoryMovement & { variantName?: string }).variantName,
      qtyIn: qtyIn.toFixed(4),
      qtyOut: qtyOut.toFixed(4),
      runningBalance: running.toFixed(4),
      unitCost: new Decimal(m.unitCost || product.costPriceAvg || '0').toFixed(4),
      actorName: m.actorName || 'Sistem',
      notes: m.notes || '-',
    });
  }

  return {
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    unit: product.unit,
    openingBalance: openingBalance.toFixed(4),
    totalIn: totalIn.toFixed(4),
    totalOut: totalOut.toFixed(4),
    closingBalance: running.toFixed(4),
    currentSystemStock: currentStockDec.toFixed(4),
    // Display newest first in UI tables while runningBalance stays chronologically exact
    rows: rows.slice().reverse(),
  };
}

export function exportStockCardToExcel(report: ProductStockCardReport, tenantSlug: string): string {
  return downloadExcelWorkbook(`kartu-stok-${report.sku}-${tenantSlug}`, [
    {
      name: 'Kartu Stok',
      headers: [
        'Tanggal & Waktu',
        'Aktivitas',
        'Referensi',
        'Varian',
        `Masuk (${report.unit})`,
        `Keluar (${report.unit})`,
        `Saldo (${report.unit})`,
        'Harga Modal (Rp)',
        'Petugas',
        'Catatan',
      ],
      rows: [
        ...report.rows.map((r) => [
          r.createdAt.replace('T', ' ').slice(0, 16),
          r.sourceLabel,
          r.referenceLabel,
          r.variantName || '-',
          Number(new Decimal(r.qtyIn).toFixed(2)),
          Number(new Decimal(r.qtyOut).toFixed(2)),
          Number(new Decimal(r.runningBalance).toFixed(2)),
          Number(new Decimal(r.unitCost).toFixed(0)),
          r.actorName,
          r.notes,
        ]),
        [
          'RINGKASAN',
          `Saldo Awal: ${new Decimal(report.openingBalance).toFixed(2)} ${report.unit}`,
          '',
          '',
          { value: Number(new Decimal(report.totalIn).toFixed(2)), type: 'Number', bold: true },
          { value: Number(new Decimal(report.totalOut).toFixed(2)), type: 'Number', bold: true },
          { value: Number(new Decimal(report.closingBalance).toFixed(2)), type: 'Number', bold: true },
          '',
          '',
          report.productName,
        ],
      ],
    },
  ]);
}
