/**
 * Reusable builders for PublicShareDocumentPayload (/dokumen/:token).
 * Produces clean, human-readable Indonesian snapshots for PDF & Excel downloads
 * shared via zero-API wa.me WhatsApp links.
 */
import Decimal from 'decimal.js';
import { formatRupiah } from '../pos/checkout-service.ts';
import type {
  Order,
  PurchaseOrder,
  SalesReturnRecord,
  Tenant,
} from '../../types/domain.ts';
import type {
  PublicShareDocumentPayload,
  PublicShareKpi,
  PublicShareSection,
} from './shareable-wa-doc.ts';

function getTenantPhone(tenant: Tenant): string | undefined {
  return tenant.settings?.businessWhatsappNumber || undefined;
}

export function buildPoPublicDocPayload(params: {
  po: PurchaseOrder;
  tenant: Tenant;
  branchName?: string;
  supplierPhoneWa?: string;
}): PublicShareDocumentPayload {
  const { po, tenant, branchName, supplierPhoneWa } = params;
  const subtotal = new Decimal(po.totalEstimatedCost || '0');
  const shipping = new Decimal(po.landedCostShipping || '0');
  const grandTotal = subtotal.plus(shipping);
  const statusMap: Record<string, string> = {
    DRAFT: 'Draft',
    ORDERED: 'Menunggu Pengiriman',
    PARTIAL: 'Sebagian Diterima',
    RECEIVED: 'Selesai Diterima',
    CANCELLED: 'Dibatalkan',
  };

  return {
    docType: 'PURCHASE_ORDER',
    documentNumber: po.poNumber,
    title: `Purchase Order (PO) ${po.poNumber}`,
    subtitle: branchName ? `Tujuan Pengiriman: ${branchName}` : 'Pesanan Pembelian Barang',
    statusLabel: statusMap[po.status] || po.status,
    issuedAt: po.createdAt,
    tenantName: tenant.name,
    tenantAddress: tenant.address,
    tenantPhoneWa: getTenantPhone(tenant),
    recipientName: po.supplierName || 'Supplier Umum',
    recipientPhoneWa: supplierPhoneWa,
    summaryNote: po.notes || 'Mohon konfirmasi ketersediaan stok & jadwal pengiriman melalui WhatsApp.',
    kpis: [
      { label: 'Jumlah Jenis Barang', value: `${po.items.length} item` },
      {
        label: 'Pembayaran',
        value: po.paymentType === 'TEMPO_HUTANG' ? 'Tempo / Hutang' : 'Tunai / Transfer',
      },
      { label: 'Ongkos Kirim', value: formatRupiah(shipping.toFixed(4)) },
      {
        label: 'Total Estimasi PO',
        value: formatRupiah(grandTotal.toFixed(4)),
        tone: 'positive',
      },
    ],
    sections: [
      {
        title: 'Daftar Barang yang Dipesan',
        headers: ['Nama Barang', 'Satuan', 'Qty Pesan', 'Sudah Diterima', 'Harga Satuan', 'Subtotal'],
        rows: [
          ...po.items.map((it) => {
            const ordQty = new Decimal(it.orderedQty || '0');
            const recQty = new Decimal(it.receivedQty || '0');
            const unitCost = new Decimal(it.unitCostEstimate ?? it.unitCost ?? '0');
            const lineTotal = ordQty.times(unitCost);
            return {
              cols: [
                it.productNameSnapshot ?? it.productName ?? it.productId,
                it.unitSnapshot ?? it.unit ?? 'pcs',
                ordQty.toDecimalPlaces(2).toString(),
                recQty.toDecimalPlaces(2).toString(),
                formatRupiah(unitCost.toFixed(4)),
                formatRupiah(lineTotal.toFixed(4)),
              ],
            };
          }),
          {
            cols: [
              'TOTAL ESTIMASI PO (+ ONGKIR)',
              '',
              '',
              '',
              '',
              formatRupiah(grandTotal.toFixed(4)),
            ],
            bold: true,
          },
        ],
      },
    ],
    footerNote: `Dokumen PO resmi diterbitkan oleh ${tenant.name}.`,
  };
}

export function buildKasbonReceiptPublicDocPayload(params: {
  tenant: Tenant;
  customerName: string;
  customerPhoneWa?: string;
  receiptNumber: string;
  paidAmount: string;
  previousBalance: string;
  remainingBalance: string;
  paymentLabel: string;
  notes?: string;
  paidAt: string;
  recentHistory?: Array<{
    receiptNumber: string;
    paidAt: string;
    amount: string;
    paymentLabel: string;
    remainingAfter: string;
  }>;
}): PublicShareDocumentPayload {
  const remDec = new Decimal(params.remainingBalance || '0');
  const sections: PublicShareSection[] = [
    {
      title: 'Rincian Pembayaran Cicilan / Kasbon',
      headers: ['Keterangan', 'Nilai'],
      rows: [
        { cols: ['Nama Pelanggan', params.customerName] },
        { cols: ['No. Kuitansi', params.receiptNumber] },
        { cols: ['Saldo Kasbon Sebelumnya', formatRupiah(params.previousBalance)] },
        { cols: ['Dibayar Hari Ini', formatRupiah(params.paidAmount)], bold: true },
        { cols: ['Metode Pembayaran', params.paymentLabel] },
        {
          cols: ['Sisa Tagihan Setelah Bayar', formatRupiah(remDec.toFixed(4))],
          bold: true,
        },
      ],
    },
  ];

  if (params.recentHistory && params.recentHistory.length > 0) {
    sections.push({
      title: 'Riwayat Pembayaran Terbaru',
      headers: ['No. Kuitansi', 'Tanggal', 'Metode', 'Nominal Bayar', 'Sisa Saldo'],
      rows: params.recentHistory.slice(0, 8).map((h) => ({
        cols: [
          h.receiptNumber,
          h.paidAt.slice(0, 10),
          h.paymentLabel,
          formatRupiah(h.amount),
          formatRupiah(h.remainingAfter),
        ],
      })),
    });
  }

  return {
    docType: 'KASBON_RECEIPT',
    documentNumber: params.receiptNumber,
    title: `Kuitansi Pembayaran Kasbon ${params.receiptNumber}`,
    subtitle: `Bukti penerimaan pembayaran dari ${params.customerName}`,
    statusLabel: remDec.lte(0) ? 'LUNAS' : 'CICILAN DITERIMA',
    issuedAt: params.paidAt,
    tenantName: params.tenant.name,
    tenantAddress: params.tenant.address,
    tenantPhoneWa: getTenantPhone(params.tenant),
    recipientName: params.customerName,
    recipientPhoneWa: params.customerPhoneWa,
    summaryNote: params.notes,
    kpis: [
      { label: 'Dibayar Hari Ini', value: formatRupiah(params.paidAmount), tone: 'positive' },
      { label: 'Metode', value: params.paymentLabel },
      {
        label: 'Sisa Tagihan',
        value: formatRupiah(remDec.toFixed(4)),
        tone: remDec.lte(0) ? 'positive' : 'warning',
      },
      { label: 'Status', value: remDec.lte(0) ? 'LUNAS' : 'AKTIF' },
    ],
    sections,
    footerNote: `Simpan tautan atau unduh PDF kuitansi ini sebagai bukti sah pembayaran di ${params.tenant.name}.`,
  };
}

export function buildOrderReceiptPublicDocPayload(params: {
  order: Order;
  tenant: Tenant;
  customerPhoneWa?: string;
  loyaltyPoints?: number;
}): PublicShareDocumentPayload {
  const { order, tenant, customerPhoneWa, loyaltyPoints } = params;
  const kpis: PublicShareKpi[] = [
    { label: 'Total Belanja', value: formatRupiah(order.grandTotal), tone: 'positive' },
    { label: 'Metode Bayar', value: order.payment?.paymentMethod || 'CASH' },
    { label: 'Jumlah Item', value: `${order.items.length} item` },
  ];
  if (typeof loyaltyPoints === 'number' && loyaltyPoints > 0) {
    kpis.push({ label: 'Poin Member', value: `${loyaltyPoints} poin`, tone: 'positive' });
  } else {
    kpis.push({
      label: 'Diskon',
      value: formatRupiah(order.discountAmount || '0'),
    });
  }

  const summaryRows: Array<{ cols: Array<string | number>; bold?: boolean }> = [
    { cols: ['Subtotal', formatRupiah(order.subtotal)] },
  ];
  if (new Decimal(order.discountAmount || '0').gt(0)) {
    summaryRows.push({ cols: ['Diskon', `-${formatRupiah(order.discountAmount)}`] });
  }
  if (new Decimal(order.taxAmount || '0').gt(0)) {
    summaryRows.push({ cols: ['Pajak', formatRupiah(order.taxAmount)] });
  }
  if (new Decimal(order.serviceCharge || '0').gt(0)) {
    summaryRows.push({ cols: ['Biaya Layanan', formatRupiah(order.serviceCharge)] });
  }
  summaryRows.push({ cols: ['TOTAL BAYAR', formatRupiah(order.grandTotal)], bold: true });

  return {
    docType: 'SALES_RECEIPT',
    documentNumber: order.orderNumber,
    title: `Nota Transaksi ${order.orderNumber}`,
    subtitle: `Pelanggan: ${order.customerName || 'Pelanggan Umum'}`,
    statusLabel: order.paymentStatus === 'PAID' ? 'LUNAS' : order.paymentStatus,
    issuedAt: order.createdAt,
    tenantName: tenant.name,
    tenantAddress: tenant.address,
    tenantPhoneWa: getTenantPhone(tenant),
    recipientName: order.customerName || 'Pelanggan Umum',
    recipientPhoneWa: customerPhoneWa,
    kpis,
    sections: [
      {
        title: 'Daftar Belanja',
        headers: ['Item', 'Qty', 'Harga Satuan', 'Subtotal'],
        rows: order.items.map((it) => {
          const lineSub = new Decimal(it.qty || '0').times(new Decimal(it.unitPrice || '0'));
          return {
            cols: [
              it.itemNameSnapshot,
              new Decimal(it.qty || '0').toDecimalPlaces(2).toString(),
              formatRupiah(it.unitPrice),
              formatRupiah(lineSub.toFixed(4)),
            ],
          };
        }),
      },
      {
        title: 'Ringkasan Pembayaran',
        headers: ['Komponen', 'Nominal'],
        rows: summaryRows,
      },
    ],
    footerNote: `Terima kasih telah berbelanja di ${tenant.name}.`,
  };
}

export function buildSalesReturnPublicDocPayload(params: {
  ret: SalesReturnRecord;
  tenant: Tenant;
  customerPhoneWa?: string;
}): PublicShareDocumentPayload {
  const { ret, tenant, customerPhoneWa } = params;
  return {
    docType: 'SALES_RETURN',
    documentNumber: ret.returnNumber,
    title: `Bukti Retur Barang ${ret.returnNumber}`,
    subtitle: `Referensi Nota: ${ret.orderNumber}`,
    statusLabel: 'RETUR DIPROSES',
    issuedAt: ret.createdAt,
    tenantName: tenant.name,
    tenantAddress: tenant.address,
    tenantPhoneWa: getTenantPhone(tenant),
    recipientName: ret.customerName || 'Pelanggan Umum',
    recipientPhoneWa: customerPhoneWa,
    summaryNote: ret.notes || `Alasan retur: ${ret.reason}`,
    kpis: [
      { label: 'Total Pengembalian', value: formatRupiah(ret.totalRefundAmount), tone: 'warning' },
      {
        label: 'Metode Refund',
        value: ret.refundAccountCode === '1101' ? 'Kas Tunai (1101)' : 'Transfer Bank (1102)',
      },
      { label: 'Ref. Nota', value: ret.orderNumber },
      { label: 'Jumlah Item Retur', value: `${ret.items.length} item` },
    ],
    sections: [
      {
        title: 'Rincian Barang Retur',
        headers: ['Produk', 'Qty Retur', 'Harga Satuan', 'Kondisi', 'Subtotal Refund'],
        rows: [
          ...ret.items.map((it) => ({
            cols: [
              it.itemNameSnapshot,
              new Decimal(it.qtyReturned || '0').toDecimalPlaces(2).toString(),
              formatRupiah(it.unitPrice),
              it.restockToWarehouse ? 'Masuk Stok Gudang' : 'Rusak / Non-Stok',
              formatRupiah(it.lineRefundSubtotal),
            ],
          })),
          {
            cols: ['TOTAL REFUND', '', '', '', formatRupiah(ret.totalRefundAmount)],
            bold: true,
          },
        ],
      },
    ],
    footerNote: `Bukti retur resmi diterbitkan oleh ${tenant.name}.`,
  };
}

export function buildFinancialReportPublicDocPayload(params: {
  tenant: Tenant;
  documentNumber: string;
  title: string;
  subtitle: string;
  statusLabel?: string;
  recipientName?: string;
  recipientPhoneWa?: string;
  summaryNote?: string;
  kpis: PublicShareKpi[];
  sections: PublicShareSection[];
}): PublicShareDocumentPayload {
  return {
    docType: 'FINANCIAL_REPORT',
    documentNumber: params.documentNumber,
    title: params.title,
    subtitle: params.subtitle,
    statusLabel: params.statusLabel || 'LAPORAN RESMI',
    issuedAt: new Date().toISOString(),
    tenantName: params.tenant.name,
    tenantAddress: params.tenant.address,
    tenantPhoneWa: getTenantPhone(params.tenant),
    recipientName: params.recipientName || `Pemilik / Admin ${params.tenant.name}`,
    recipientPhoneWa: params.recipientPhoneWa || getTenantPhone(params.tenant),
    summaryNote: params.summaryNote,
    kpis: params.kpis,
    sections: params.sections,
    footerNote: `Disusun otomatis dari pembukuan ${params.tenant.name}. Unduh PDF atau Excel untuk arsip bulanan.`,
  };
}
