/**
 * Zero-API WhatsApp Shareable Document Link Client & Formatters.
 * Mints a secure public read-only document snapshot at /dokumen/:token so
 * suppliers, customers, and owners can open details and download PDF or Excel
 * directly from a free wa.me (WhatsApp / WhatsApp Business) message — Rp0 API fee.
 */
import Decimal from 'decimal.js';
import { formatRupiah } from '../pos/checkout-service.ts';
import { normalizeIndonesianWaDigits } from '../analytics/owner-insights-engine.ts';

export type PublicShareDocType =
  | 'PURCHASE_ORDER'
  | 'SALES_RECEIPT'
  | 'KASBON_RECEIPT'
  | 'SALES_RETURN'
  | 'FINANCIAL_REPORT';

export interface PublicShareKpi {
  label: string;
  value: string;
  tone?: 'default' | 'positive' | 'warning' | 'danger';
}

export interface PublicShareTableRow {
  cols: Array<string | number>;
  bold?: boolean;
}

export interface PublicShareSection {
  title: string;
  headers: string[];
  rows: PublicShareTableRow[];
}

export interface PublicShareDocumentPayload {
  docType: PublicShareDocType;
  documentNumber: string;
  title: string;
  subtitle?: string;
  statusLabel?: string;
  issuedAt: string;
  tenantName: string;
  tenantAddress?: string;
  tenantPhoneWa?: string;
  recipientName?: string;
  recipientPhoneWa?: string;
  summaryNote?: string;
  kpis: PublicShareKpi[];
  sections: PublicShareSection[];
  footerNote?: string;
}

export interface StoredPublicShareDocument extends PublicShareDocumentPayload {
  token: string;
  createdAt: string;
  expiresAt: string;
}

export function buildWaMeDirectUrl(params: {
  phoneWa?: string | null;
  message: string;
}): string {
  const digits = normalizeIndonesianWaDigits(params.phoneWa || '');
  const encoded = encodeURIComponent(params.message);
  if (digits) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  // Allows user to pick any contact/group inside WhatsApp or WA Business if phone is blank
  return `https://wa.me/?text=${encoded}`;
}

export async function createShareablePublicDoc(
  payload: PublicShareDocumentPayload,
  authToken?: string | null
): Promise<{
  ok: boolean;
  token?: string;
  shareUrl?: string;
  expiresAt?: string;
  error?: string;
}> {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3000';

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch('/api/public-docs/create', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      sharePath?: string;
      expiresAt?: string;
      error?: string;
    };
    if (!res.ok || !data.token) {
      return {
        ok: false,
        error: data.error || 'Gagal membuat tautan dokumen online.',
      };
    }
    const sharePath = data.sharePath || `/dokumen/${data.token}`;
    return {
      ok: true,
      token: data.token,
      shareUrl: `${origin}${sharePath}`,
      expiresAt: data.expiresAt,
    };
  } catch {
    return {
      ok: false,
      error: 'Koneksi ke server sedang tidak tersedia untuk membuat tautan dokumen.',
    };
  }
}

export function formatPoSupplierWaMessage(params: {
  tenantName: string;
  poNumber: string;
  supplierName: string;
  itemCount: number;
  totalAmount: string;
  paymentTypeLabel: string;
  shareUrl?: string;
  notes?: string;
}): string {
  const lines = [
    `*PURCHASE ORDER (PO) - ${params.tenantName}*`,
    `Kepada Yth. ${params.supplierName}`,
    '',
    `No. PO: ${params.poNumber}`,
    `Jumlah Item: ${params.itemCount} jenis barang`,
    `Estimasi Total: ${formatRupiah(params.totalAmount)}`,
    `Pembayaran: ${params.paymentTypeLabel}`,
  ];
  if (params.notes?.trim()) {
    lines.push(`Catatan: ${params.notes.trim()}`);
  }
  if (params.shareUrl) {
    lines.push(
      '',
      'Lihat rincian barang & unduh dokumen PO (PDF / Excel):',
      params.shareUrl
    );
  }
  lines.push('', 'Mohon konfirmasi ketersediaan & jadwal pengiriman. Terima kasih.');
  return lines.join('\n');
}

export function formatKasbonReceiptWaMessage(params: {
  tenantName: string;
  customerName: string;
  receiptNumber: string;
  paidNow: string;
  remainingBalance: string;
  paymentMethodLabel: string;
  shareUrl?: string;
}): string {
  const remDec = new Decimal(params.remainingBalance || '0');
  const statusText = remDec.lte(0)
    ? 'LUNAS (Sisa Rp0)'
    : `Sisa Tagihan: ${formatRupiah(remDec.toFixed(4))}`;
  const lines = [
    `*KUITANSI PEMBAYARAN KASBON - ${params.tenantName}*`,
    `Halo ${params.customerName}, terima kasih atas pembayarannya.`,
    '',
    `No. Kuitansi: ${params.receiptNumber}`,
    `Dibayar Hari Ini: ${formatRupiah(params.paidNow)} (${params.paymentMethodLabel})`,
    `Status: ${statusText}`,
  ];
  if (params.shareUrl) {
    lines.push('', 'Lihat rincian & unduh kuitansi PDF / Excel:', params.shareUrl);
  }
  lines.push('', 'Terima kasih sudah berbelanja di usaha kami.');
  return lines.join('\n');
}

export function formatMemberReceiptWaMessage(params: {
  tenantName: string;
  customerName: string;
  orderNumber: string;
  grandTotal: string;
  loyaltyPoints?: number;
  shareUrl?: string;
}): string {
  const lines = [
    `*NOTA TRANSAKSI - ${params.tenantName}*`,
    `Halo ${params.customerName}, terima kasih sudah berbelanja!`,
    '',
    `No. Nota: ${params.orderNumber}`,
    `Total Belanja: ${formatRupiah(params.grandTotal)}`,
  ];
  if (typeof params.loyaltyPoints === 'number' && params.loyaltyPoints > 0) {
    lines.push(`Total Poin Loyalitas Anda: ${params.loyaltyPoints} poin`);
  }
  if (params.shareUrl) {
    lines.push('', 'Lihat rincian belanja & unduh nota PDF / Excel:', params.shareUrl);
  }
  return lines.join('\n');
}

export function formatSalesReturnWaMessage(params: {
  tenantName: string;
  customerName: string;
  returnNumber: string;
  orderNumber: string;
  refundAmount: string;
  reason: string;
  shareUrl?: string;
}): string {
  const lines = [
    `*BUKTI RETUR BARANG - ${params.tenantName}*`,
    `Halo ${params.customerName},`,
    '',
    `No. Retur: ${params.returnNumber}`,
    `Ref. Transaksi: ${params.orderNumber}`,
    `Total Pengembalian: ${formatRupiah(params.refundAmount)}`,
    `Alasan: ${params.reason}`,
  ];
  if (params.shareUrl) {
    lines.push('', 'Lihat rincian barang retur & unduh PDF / Excel:', params.shareUrl);
  }
  return lines.join('\n');
}

export function formatFinancialReportWaMessage(params: {
  tenantName: string;
  reportTitle: string;
  periodLabel: string;
  highlights: string[];
  shareUrl?: string;
}): string {
  const lines = [
    `*${params.reportTitle.toUpperCase()} - ${params.tenantName}*`,
    `Periode: ${params.periodLabel}`,
    '',
    ...params.highlights,
  ];
  if (params.shareUrl) {
    lines.push('', 'Buka rincian lengkap & unduh file PDF / Excel:', params.shareUrl);
  }
  return lines.join('\n');
}
