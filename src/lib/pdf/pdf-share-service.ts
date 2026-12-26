/**
 * Universal PDF Builder & WhatsApp PDF Share Service for KasirAkun UMKM.
 *
 * Supports:
 * 1. Transaction Receipt / Bukti Transaksi PDF (buildTransactionReceiptPdfDoc)
 * 2. Tabular Business / Financial / Transaction Report PDF (buildStructuredReportPdfDoc)
 * 3. Direct PDF download AND PDF sharing to Customer WhatsApp across:
 *    - Android APK/AAB (Capacitor Filesystem + Share)
 *    - Mobile Browsers (Web Share API with PDF file attachment)
 *    - Desktop Browsers (Downloads PDF + opens wa.me with ready message so user attaches PDF cleanly)
 */

import Decimal from 'decimal.js';
import { jsPDF } from 'jspdf';
import type { Order, Tenant } from '../../types/domain.ts';
import { formatModifierSummary } from '../pos/modifier-engine.ts';

function formatRupiah(val: string | number | undefined): string {
  const num = new Decimal(val || '0').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const absStr = num.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return num.isNeg() ? `-Rp${absStr}` : `Rp${absStr}`;
}

export function slugifyPdfFilenamePart(str: string): string {
  return (
    String(str || 'dokumen')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'dokumen'
  );
}

export function sanitizeWhatsAppPhone(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function formatPaymentMethodLabelSimple(method?: string): string {
  const upper = String(method || 'CASH').toUpperCase();
  if (upper === 'CASH') return 'Tunai';
  if (upper === 'QRIS_STATIC') return 'QRIS Instan';
  if (upper === 'SPLIT_CASH_QRIS') return 'Campur (Tunai + QRIS Instan)';
  if (upper === 'QRIS_DYNAMIC' || upper === 'QRIS') return 'QRIS';
  if (upper === 'BANK_TRANSFER' || upper === 'TRANSFER') return 'Transfer Bank';
  if (upper === 'PAY_LATER' || upper === 'TEMPO') return 'Kasbon / Tempo';
  if (upper === 'DEBIT_CARD' || upper === 'EDC') return 'Kartu Debit/Kredit';
  return 'Tunai';
}

export interface ReceiptPdfParams {
  tenant: Pick<Tenant, 'name' | 'address'> & {
    phone?: string | null;
    settings?: { businessWhatsappNumber?: string };
  };
  order: Order;
  cashierName?: string;
  footerNote?: string;
}

/**
 * Generates a crisp, scannable A5 receipt PDF for any transaction.
 */
export function buildTransactionReceiptPdfDoc(params: ReceiptPdfParams): jsPDF {
  const { tenant, order, cashierName, footerNote } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;
  let y = 14;

  // Store Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(28, 25, 23);
  doc.text(tenant.name || 'KasirAkun UMKM', pageWidth / 2, y, { align: 'center' });
  y += 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(87, 83, 78);
  if (tenant.address) {
    const addrLines = doc.splitTextToSize(tenant.address, pageWidth - margin * 2);
    doc.text(addrLines, pageWidth / 2, y, { align: 'center' });
    y += addrLines.length * 4;
  }
  const contactPhone = tenant.phone || tenant.settings?.businessWhatsappNumber;
  if (contactPhone) {
    doc.text(`WA / Telp: ${contactPhone}`, pageWidth / 2, y, { align: 'center' });
    y += 4.5;
  }

  // Divider
  y += 1.5;
  doc.setDrawColor(231, 229, 228);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Title & Order Metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(5, 150, 105);
  doc.text('BUKTI TRANSAKSI', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(87, 83, 78);
  doc.text(order.orderNumber || order.id, pageWidth - margin, y, { align: 'right' });
  y += 5.5;

  const createdDate = new Date(order.createdAt || Date.now()).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  doc.text(`Tanggal: ${createdDate}`, margin, y);
  y += 4.5;
  if (order.customerName) {
    doc.text(`Pelanggan: ${order.customerName}`, margin, y);
    y += 4.5;
  }
  if (cashierName) {
    doc.text(`Kasir: ${cashierName}`, margin, y);
    y += 4.5;
  }
  if (order.tableNumber) {
    doc.text(`Meja: ${order.tableNumber}`, margin, y);
    y += 4.5;
  }

  y += 1.5;
  doc.setDrawColor(231, 229, 228);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5.5;

  // Table Headers
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(87, 83, 78);
  doc.text('Item', margin, y);
  doc.text('Qty', pageWidth - margin - 34, y, { align: 'right' });
  doc.text('Jumlah', pageWidth - margin, y, { align: 'right' });
  y += 4.5;
  doc.line(margin, y - 1.5, pageWidth - margin, y - 1.5);

  // Items
  const items = order.items ?? [];
  for (const item of items) {
    if (y > 180) {
      doc.addPage();
      y = 14;
    }
    const itemQty = new Decimal(item.qty || '0');
    const lineTotal = itemQty.times(new Decimal(item.unitPrice || '0')).toFixed(4);
    const modSummary =
      item.selectedModifiers && item.selectedModifiers.length > 0
        ? formatModifierSummary(item.selectedModifiers)
        : '';
    const itemDisplayText = [
      item.itemNameSnapshot || 'Produk',
      modSummary ? `Opsi: ${modSummary}` : '',
      item.notes ? `Catatan: ${item.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const nameLines = doc.splitTextToSize(
      itemDisplayText,
      pageWidth - margin * 2 - 44
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(28, 25, 23);
    doc.text(nameLines, margin, y);
    doc.text(`${Number(item.qty || 0)}`, pageWidth - margin - 34, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatRupiah(lineTotal), pageWidth - margin, y, { align: 'right' });
    y += Math.max(5.2, nameLines.length * 4.2 + 1.2);
  }

  y += 1.5;
  doc.setDrawColor(231, 229, 228);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5.5;

  // Totals
  const summaryRows: Array<{ label: string; value: string; bold?: boolean; accent?: boolean }> = [
    { label: 'Subtotal', value: formatRupiah(order.subtotal) },
  ];
  if (new Decimal(order.discountAmount || '0').gt(0)) {
    summaryRows.push({ label: 'Diskon', value: `-${formatRupiah(order.discountAmount)}` });
  }
  if (new Decimal(order.taxAmount || '0').gt(0)) {
    summaryRows.push({ label: 'Pajak', value: formatRupiah(order.taxAmount) });
  }
  if (new Decimal(order.serviceCharge || '0').gt(0)) {
    summaryRows.push({ label: 'Biaya Layanan', value: formatRupiah(order.serviceCharge) });
  }
  summaryRows.push({
    label: 'Total Bayar',
    value: formatRupiah(order.grandTotal),
    bold: true,
    accent: true,
  });

  const paymentMethodLabel = formatPaymentMethodLabelSimple(order.payment?.paymentMethod);
  summaryRows.push({ label: 'Metode Pembayaran', value: paymentMethodLabel });

  if (
    order.payment?.paymentMethod === 'SPLIT_CASH_QRIS' &&
    order.payment.cashPortion &&
    order.payment.nonCashPortion
  ) {
    summaryRows.push({ label: '  Bagian Tunai', value: formatRupiah(order.payment.cashPortion) });
    summaryRows.push({
      label: '  Bagian QRIS Instan',
      value: formatRupiah(order.payment.nonCashPortion),
    });
  }

  if (order.payment?.amountPaid && new Decimal(order.payment.amountPaid).gt(0)) {
    summaryRows.push({ label: 'Dibayar', value: formatRupiah(order.payment.amountPaid) });
    const changeDec = new Decimal(order.payment.amountPaid).minus(new Decimal(order.grandTotal || '0'));
    if (changeDec.gt(0)) {
      summaryRows.push({ label: 'Kembalian', value: formatRupiah(changeDec.toFixed(4)) });
    }
  }

  for (const row of summaryRows) {
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(row.bold ? 10 : 8.8);
    if (row.accent) {
      doc.setTextColor(5, 150, 105);
    } else {
      doc.setTextColor(28, 25, 23);
    }
    doc.text(row.label, margin, y);
    doc.text(row.value, pageWidth - margin, y, { align: 'right' });
    y += row.bold ? 6 : 4.8;
  }

  // Status badge text
  y += 3;
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 9, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(5, 150, 105);
  const statusLabel =
    order.paymentStatus === 'PAID'
      ? 'STATUS: LUNAS'
      : order.paymentStatus === 'VOID'
      ? 'STATUS: DIBATALKAN'
      : 'STATUS: MENUNGGU BAYAR';
  doc.text(statusLabel, pageWidth / 2, y + 5.8, { align: 'center' });
  y += 14;

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(120, 113, 108);
  const footerLines = doc.splitTextToSize(
    footerNote || 'Terima kasih telah berbelanja. Simpan bukti transaksi ini sebagai arsip Anda.',
    pageWidth - margin * 2
  );
  doc.text(footerLines, pageWidth / 2, y, { align: 'center' });

  return doc;
}

export interface StructuredReportSection {
  title: string;
  rows: Array<{ label: string; value: string; bold?: boolean; tone?: 'neutral' | 'positive' | 'negative' }>;
}

export interface StructuredReportPdfParams {
  tenantName: string;
  reportTitle: string;
  periodLabel: string;
  kpis?: Array<{ label: string; value: string; sub?: string }>;
  sections: StructuredReportSection[];
  footerNote?: string;
}

/**
 * Generates a clean A4 PDF report for Accounting statements, Transaction recaps, or custom summaries.
 */
export function buildStructuredReportPdfDoc(params: StructuredReportPdfParams): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(28, 25, 23);
  doc.text(params.tenantName || 'KasirAkun UMKM', margin, y);
  y += 6.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(5, 150, 105);
  doc.text(params.reportTitle, margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(87, 83, 78);
  const printedAt = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  doc.text(`Periode: ${params.periodLabel}  |  Dicetak: ${printedAt}`, margin, y);
  y += 4;
  doc.setDrawColor(231, 229, 228);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  if (params.kpis && params.kpis.length > 0) {
    const count = Math.min(4, params.kpis.length);
    const boxW = (contentWidth - (count - 1) * 3) / count;
    const boxH = 21;
    params.kpis.slice(0, 4).forEach((kpi, idx) => {
      const x = margin + idx * (boxW + 3);
      doc.setFillColor(250, 250, 249);
      doc.setDrawColor(231, 229, 228);
      doc.roundedRect(x, y, boxW, boxH, 2, 2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(120, 113, 108);
      doc.text(kpi.label, x + 3, y + 6);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(28, 25, 23);
      doc.text(kpi.value, x + 3, y + 13);
      if (kpi.sub) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(120, 113, 108);
        doc.text(kpi.sub, x + 3, y + 18);
      }
    });
    y += boxH + 10;
  }

  for (const section of params.sections) {
    if (y > 265) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(28, 25, 23);
    doc.text(section.title, margin, y);
    y += 6;

    for (const row of section.rows) {
      if (y > 274) {
        doc.addPage();
        y = 18;
      }
      doc.setDrawColor(245, 245, 244);
      doc.line(margin, y + 1.6, pageWidth - margin, y + 1.6);
      doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
      doc.setFontSize(row.bold ? 9.8 : 9);
      doc.setTextColor(28, 25, 23);
      doc.text(row.label, margin, y);

      if (row.tone === 'positive') {
        doc.setTextColor(5, 150, 105);
      } else if (row.tone === 'negative') {
        doc.setTextColor(190, 18, 60);
      } else {
        doc.setTextColor(28, 25, 23);
      }
      doc.text(row.value, pageWidth - margin, y, { align: 'right' });
      y += 7;
    }
    y += 5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(168, 162, 158);
  doc.text(
    params.footerNote || 'Laporan ini dibuat otomatis oleh KasirAkun UMKM.',
    margin,
    286
  );

  return doc;
}

export interface DeliverPdfResult {
  ok: boolean;
  fileName: string;
  method: 'capacitor_share' | 'web_share_file' | 'download_and_wa' | 'download';
  message: string;
}

/**
 * Downloads a jsPDF document or shares the PDF file to WhatsApp (Android APK / Mobile Web / Desktop Web).
 */
export async function deliverPdfDocument(params: {
  doc: jsPDF;
  fileName: string;
  title: string;
  shareText: string;
  customerWhatsapp?: string | null;
  mode: 'download' | 'share_wa';
}): Promise<DeliverPdfResult> {
  const { doc, fileName, title, shareText, customerWhatsapp, mode } = params;
  const safeName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  const pdfBlob = doc.output('blob');

  if (mode === 'download') {
    doc.save(safeName);
    return {
      ok: true,
      fileName: safeName,
      method: 'download',
      message: `File PDF "${safeName}" berhasil diunduh.`,
    };
  }

  // 1. Native Android APK/AAB via Capacitor Filesystem + Share (attaches actual PDF to WhatsApp)
  try {
    const cap = (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            Filesystem?: {
              writeFile?: (opts: { path: string; data: string; directory: string }) => Promise<{ uri?: string }>;
            };
            Share?: {
              share?: (opts: { title?: string; text?: string; url?: string; files?: string[] }) => Promise<void>;
            };
          };
        };
      }
    ).Capacitor;

    if (cap?.isNativePlatform?.() && cap.Plugins?.Filesystem?.writeFile && cap.Plugins?.Share?.share) {
      const dataUri = doc.output('datauristring');
      const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;
      const writeRes = await cap.Plugins.Filesystem.writeFile({
        path: safeName,
        data: base64,
        directory: 'CACHE',
      });
      if (writeRes?.uri) {
        await cap.Plugins.Share.share({
          title,
          text: shareText,
          files: [writeRes.uri],
          url: writeRes.uri,
        });
        return {
          ok: true,
          fileName: safeName,
          method: 'capacitor_share',
          message: 'PDF siap dibagikan ke WhatsApp.',
        };
      }
    }
  } catch {
    // Fall through cleanly to Web Share / Desktop download + wa.me
  }

  // 2. Mobile Browser Web Share API with real PDF file attachment
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const pdfFile = new File([pdfBlob], safeName, { type: 'application/pdf' });
      const canAttach =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [pdfFile] }) : false;
      if (canAttach) {
        await navigator.share({
          title,
          text: shareText,
          files: [pdfFile],
        });
        return {
          ok: true,
          fileName: safeName,
          method: 'web_share_file',
          message: 'PDF berhasil dibagikan.',
        };
      }
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: true,
        fileName: safeName,
        method: 'web_share_file',
        message: 'Berbagi PDF dibatalkan.',
      };
    }
  }

  // 3. Desktop Browser Fallback: Download PDF immediately + open WhatsApp chat ready to attach file
  doc.save(safeName);
  const waDigits = sanitizeWhatsAppPhone(customerWhatsapp);
  const waUrl = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(shareText)}`
    : `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  try {
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch {
    // Ignore popup block; PDF is already downloaded
  }

  return {
    ok: true,
    fileName: safeName,
    method: 'download_and_wa',
    message: `PDF "${safeName}" sudah diunduh & WhatsApp dibuka. Tinggal lampirkan file PDF tersebut ke chat pelanggan.`,
  };
}
