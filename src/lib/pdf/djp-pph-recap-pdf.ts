/**
 * Pure jsPDF Generator for Laporan Rekapitulasi Pajak Bulanan PPh Final 0,5% Siap Kirim DJP.
 * Works reliably on desktop, mobile, and iframes without relying on window.print().
 * 100% Zero AI Token, Decimal.js exact arithmetic, formatted per DJP PP 20/2026 standards.
 */

import Decimal from 'decimal.js';
import { jsPDF } from 'jspdf';
import type {
  AnnualPphFinalRecap,
  DailyTurnoverRow,
  MonthlyPphFinalRow,
} from '../tax/pph-final-compliance.ts';

function formatRp(val: string | number): string {
  const num = new Decimal(val || '0').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const absStr = num.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return num.isNeg() ? `-Rp${absStr}` : `Rp${absStr}`;
}

function slugifyPart(str: string): string {
  return (
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'umkm'
  );
}

export function buildDjpPphFinalRecapPdfDoc(params: {
  tenantName: string;
  npwp16: string;
  nitku22: string;
  address: string;
  recap: AnnualPphFinalRecap;
  selectedMonth: MonthlyPphFinalRow;
  dailyRows: DailyTurnoverRow[];
  generatedAt?: Date;
}): jsPDF {
  const {
    tenantName,
    npwp16,
    nitku22,
    address,
    recap,
    selectedMonth,
    dailyRows,
    generatedAt = new Date(),
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Title Banner
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(28, 25, 23);
  doc.text('LAPORAN REKAPITULASI PEREDARAN BRUTO & PPh FINAL 0,5%', margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(5, 150, 105);
  doc.text(
    `Siap Lapor DJP / Coretax (PP No. 20 Tahun 2026) · Masa Pajak ${selectedMonth.monthLabel}`,
    margin,
    y
  );
  y += 5;

  doc.setDrawColor(231, 229, 228);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5.5;

  // Taxpayer Identity Box
  doc.setFillColor(250, 250, 249);
  doc.setDrawColor(231, 229, 228);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(87, 83, 78);

  const leftColX = margin + 4;
  const rightColX = margin + contentWidth * 0.52;
  doc.text(`Nama Wajib Pajak / Usaha :`, leftColX, y + 6);
  doc.text(`NPWP 16-Digit / NIK      :`, leftColX, y + 11.5);
  doc.text(`NITKU 22-Digit           :`, leftColX, y + 17);
  doc.text(`Alamat                   :`, leftColX, y + 21.8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(28, 25, 23);
  doc.text(tenantName.slice(0, 36), leftColX + 38, y + 6);
  doc.text(npwp16 || '-', leftColX + 38, y + 11.5);
  doc.text(nitku22 || '-', leftColX + 38, y + 17);
  doc.setFont('helvetica', 'normal');
  doc.text((address || '-').slice(0, 48), leftColX + 38, y + 21.8);

  doc.setTextColor(87, 83, 78);
  doc.text(`Entitas Pajak  :`, rightColX, y + 6);
  doc.text(`Kode Akun/Setor:`, rightColX, y + 11.5);
  doc.text(`Jatuh Tempo    :`, rightColX, y + 17);
  doc.text(`Dicetak Pada   :`, rightColX, y + 21.8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(28, 25, 23);
  doc.text(recap.taxEntity, rightColX + 25, y + 6);
  doc.text(`${selectedMonth.kap} / ${selectedMonth.kjs}`, rightColX + 25, y + 11.5);
  doc.text(selectedMonth.dueDateLabel, rightColX + 25, y + 17);
  doc.setFont('helvetica', 'normal');
  doc.text(
    generatedAt.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    rightColX + 25,
    y + 21.8
  );
  y += 29;

  // 4-Box Selected Month Summary KPI Strip
  const boxW = (contentWidth - 9) / 4;
  const boxH = 19;
  const kpis = [
    {
      label: `Omzet ${selectedMonth.monthShortName} ${recap.year}`,
      value: formatRp(selectedMonth.grossTurnover),
      sub: `${selectedMonth.orderCount} transaksi lunas`,
      color: [28, 25, 23] as const,
    },
    {
      label: 'Akumulasi Omzet YTD',
      value: formatRp(selectedMonth.cumulativeAfter),
      sub: recap.hasWpOpExemption500M
        ? `Batas bebas Rp500jt (${recap.exemptionUsedPct}%)`
        : 'Tarif 0,5% dari Rp1',
      color: [28, 25, 23] as const,
    },
    {
      label: 'DPP Kena Pajak Bulan Ini',
      value: formatRp(selectedMonth.taxableTurnover),
      sub: `Bebas 500jt: ${formatRp(selectedMonth.exemptPortion)}`,
      color: [68, 64, 60] as const,
    },
    {
      label: 'PPh Final 0,5% Terutang',
      value: formatRp(selectedMonth.pphFinalPayable),
      sub: selectedMonth.statusLabel,
      color: [5, 150, 105] as const,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (boxW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(214, 211, 209);
    doc.roundedRect(x, y, boxW, boxH, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(120, 113, 108);
    doc.text(kpi.label, x + 2.8, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    doc.text(kpi.value, x + 2.8, y + 11.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(87, 83, 78);
    doc.text(kpi.sub.slice(0, 26), x + 2.8, y + 16.5);
  });
  y += boxH + 7;

  // Section 1: 12-Month Annual Recapitulation Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(28, 25, 23);
  doc.text(`1. Rekapitulasi Peredaran Bruto & PPh Final 0,5% Tahun Pajak ${recap.year}`, margin, y);
  y += 4.5;

  // Table header
  const cols = [
    { label: 'Masa Pajak', x: margin + 2, align: 'left' as const },
    { label: 'Trx', x: margin + 35, align: 'right' as const },
    { label: 'Omzet Bruto', x: margin + 65, align: 'right' as const },
    { label: 'Akumulasi YTD', x: margin + 96, align: 'right' as const },
    { label: 'Bebas 500jt', x: margin + 123, align: 'right' as const },
    { label: 'DPP Kena Pajak', x: margin + 150, align: 'right' as const },
    { label: 'PPh 0,5%', x: margin + contentWidth - 2, align: 'right' as const },
  ];

  doc.setFillColor(245, 245, 244);
  doc.setDrawColor(231, 229, 228);
  doc.rect(margin, y, contentWidth, 6.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(68, 64, 60);
  cols.forEach((c) => {
    doc.text(c.label, c.x, y + 4.5, { align: c.align });
  });
  y += 6.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);

  recap.months.forEach((row) => {
    const isSelected = row.monthIndex === selectedMonth.monthIndex;
    if (isSelected) {
      doc.setFillColor(236, 253, 245);
      doc.rect(margin, y, contentWidth, 6.2, 'F');
    }
    doc.setDrawColor(245, 245, 244);
    doc.line(margin, y + 6.2, pageWidth - margin, y + 6.2);

    doc.setFont('helvetica', isSelected ? 'bold' : 'normal');
    doc.setTextColor(28, 25, 23);
    doc.text(`${row.monthShortName} ${recap.year}`, cols[0].x, y + 4.3);
    doc.text(String(row.orderCount), cols[1].x, y + 4.3, { align: 'right' });
    doc.text(formatRp(row.grossTurnover), cols[2].x, y + 4.3, { align: 'right' });
    doc.text(formatRp(row.cumulativeAfter), cols[3].x, y + 4.3, { align: 'right' });
    doc.text(formatRp(row.exemptPortion), cols[4].x, y + 4.3, { align: 'right' });
    doc.text(formatRp(row.taxableTurnover), cols[5].x, y + 4.3, { align: 'right' });
    doc.setTextColor(
      new Decimal(row.pphFinalPayable).gt(0) ? 5 : 87,
      new Decimal(row.pphFinalPayable).gt(0) ? 150 : 83,
      new Decimal(row.pphFinalPayable).gt(0) ? 105 : 78
    );
    doc.text(formatRp(row.pphFinalPayable), cols[6].x, y + 4.3, { align: 'right' });
    y += 6.2;
  });

  // Total Row
  doc.setFillColor(28, 25, 23);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('TOTAL TAHUNAN', cols[0].x, y + 4.7);
  doc.text(String(recap.totalOrders), cols[1].x, y + 4.7, { align: 'right' });
  doc.text(formatRp(recap.totalAnnualGrossTurnover), cols[2].x, y + 4.7, { align: 'right' });
  doc.text(formatRp(recap.totalAnnualGrossTurnover), cols[3].x, y + 4.7, { align: 'right' });
  doc.text(formatRp(recap.totalExemptPortion), cols[4].x, y + 4.7, { align: 'right' });
  doc.text(formatRp(recap.totalTaxableTurnover), cols[5].x, y + 4.7, { align: 'right' });
  doc.text(formatRp(recap.totalAnnualPphPayable), cols[6].x, y + 4.7, { align: 'right' });
  y += 12;

  // Section 2: Daily Breakdown for Selected Month (up to space remaining)
  if (dailyRows.length > 0 && y < pageHeight - 55) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(28, 25, 23);
    doc.text(
      `2. Rincian Omzet Harian Masa Pajak ${selectedMonth.monthLabel} (Lampiran Pencatatan)`,
      margin,
      y
    );
    y += 4.5;

    doc.setFillColor(245, 245, 244);
    doc.rect(margin, y, contentWidth, 6, 'F');
    doc.setFontSize(7.2);
    doc.setTextColor(68, 64, 60);
    doc.text('Tanggal', margin + 2, y + 4.1);
    doc.text('Jumlah Transaksi', margin + 62, y + 4.1, { align: 'right' });
    doc.text('Omzet Bruto (Non-Pajak)', margin + 122, y + 4.1, { align: 'right' });
    doc.text('Pajak Dipungut (PB1/PPN)', margin + contentWidth - 2, y + 4.1, { align: 'right' });
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(28, 25, 23);
    const maxDailyRows = Math.min(dailyRows.length, Math.floor((pageHeight - y - 34) / 5.5));
    for (let i = 0; i < maxDailyRows; i += 1) {
      const d = dailyRows[i];
      doc.text(d.dateLabel, margin + 2, y + 3.9);
      doc.text(String(d.orderCount), margin + 62, y + 3.9, { align: 'right' });
      doc.text(formatRp(d.grossTurnover), margin + 122, y + 3.9, { align: 'right' });
      doc.text(formatRp(d.taxExcluded), margin + contentWidth - 2, y + 3.9, { align: 'right' });
      doc.setDrawColor(245, 245, 244);
      doc.line(margin, y + 5.4, pageWidth - margin, y + 5.4);
      y += 5.4;
    }
    if (dailyRows.length > maxDailyRows) {
      doc.setFontSize(7);
      doc.setTextColor(120, 113, 108);
      doc.text(
        `... dan ${dailyRows.length - maxDailyRows} hari transaksi lainnya (ekspor CSV untuk rincian penuh).`,
        margin + 2,
        y + 3.5
      );
      y += 6;
    }
  }

  // Footer & Declaration Block
  const footerY = Math.max(y + 6, pageHeight - 28);
  doc.setDrawColor(231, 229, 228);
  doc.line(margin, footerY, pageWidth - margin, footerY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(87, 83, 78);
  doc.text(
    'Catatan Kepatuhan: Penyetoran PPh Final UMKM 0,5% menggunakan Kode Akun Pajak (KAP) 411128 & Kode Jenis Setoran (KJS) 420',
    margin,
    footerY + 4.5
  );
  doc.text(
    `melalui Portal Coretax DJP paling lambat tanggal ${selectedMonth.dueDateLabel}. Pajak PB1/PPN yang dipungut telah dikeluarkan dari omzet.`,
    margin,
    footerY + 8.5
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(28, 25, 23);
  doc.text(
    `Disiapkan oleh KasirAkun UMKM · Dokumen Arsip Wajib Pajak ${tenantName}`,
    margin,
    footerY + 14.5
  );

  return doc;
}

export function downloadDjpPphFinalRecapPdf(
  params: Parameters<typeof buildDjpPphFinalRecapPdfDoc>[0]
): string {
  const doc = buildDjpPphFinalRecapPdfDoc(params);
  const fileName = `rekap-pph-final-djp-${slugifyPart(params.tenantName)}-${params.selectedMonth.monthKey}.pdf`;
  doc.save(fileName);
  return fileName;
}
