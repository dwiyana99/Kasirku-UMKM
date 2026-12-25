import Decimal from 'decimal.js';
import { jsPDF } from 'jspdf';
import type { PayrollSlip, Tenant } from '../../types/domain.ts';
import { formatRupiah } from '../pos/checkout-service.ts';

const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatPeriodMonthId(periodMonth: string): string {
  const [y, m] = (periodMonth || '').split('-');
  const idx = Number(m) - 1;
  if (!y || idx < 0 || idx > 11) return periodMonth;
  return `${BULAN_ID[idx]} ${y}`;
}

/**
 * Generates and downloads a clean professional Kitir Gaji (Slip Gaji) PDF in A4 or Thermal 80mm layout.
 */
export function downloadPayrollSlipPdf(params: {
  slip: PayrollSlip;
  tenant: Tenant;
  paperSize?: 'A4' | 'THERMAL_80MM';
}): void {
  const { slip, tenant, paperSize = 'A4' } = params;
  const periodLabel = formatPeriodMonthId(slip.periodMonth);

  if (paperSize === 'THERMAL_80MM') {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 195] });
    let y = 8;
    const left = 5;
    const right = 75;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(tenant.name.slice(0, 34), 40, y, { align: 'center' });
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text('KITIR / SLIP GAJI PEGAWAI', 40, y, { align: 'center' });
    y += 4;
    doc.text(`Periode: ${periodLabel}`, 40, y, { align: 'center' });
    y += 3;
    doc.line(left, y, right, y);
    y += 4.5;

    const row = (label: string, val: string, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(7.5);
      doc.text(label, left, y);
      doc.text(val, right, y, { align: 'right' });
      y += 4.2;
    };

    row('No. Kitir', slip.slipNumber);
    row('Pegawai', `${slip.staffName.slice(0, 22)}`);
    row('Jabatan', slip.roleTitle.slice(0, 22));
    row('Kehadiran', `${slip.daysPresent}h Hadir · ${slip.totalOvertimeHours}j Lembur`);
    y += 1;
    doc.line(left, y, right, y);
    y += 4.5;

    doc.setFont('helvetica', 'bold');
    doc.text('PENERIMAAN', left, y);
    y += 4;
    row('Gaji Pokok', formatRupiah(slip.baseSalary));
    if (new Decimal(slip.mealAllowance).gt(0)) row('Uang Makan', formatRupiah(slip.mealAllowance));
    if (new Decimal(slip.transportAllowance).gt(0))
      row('Uang Transport', formatRupiah(slip.transportAllowance));
    if (new Decimal(slip.positionAllowance).gt(0))
      row('Tunj. Jabatan', formatRupiah(slip.positionAllowance));
    if (new Decimal(slip.overtimePay).gt(0))
      row(`Uang Lembur (${slip.totalOvertimeHours}j)`, formatRupiah(slip.overtimePay));
    if (new Decimal(slip.bonusAmount).gt(0)) row('Bonus / Insentif', formatRupiah(slip.bonusAmount));
    row('Total Bruto', formatRupiah(slip.grossEarnings), true);

    y += 1;
    doc.line(left, y, right, y);
    y += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.text('POTONGAN SAH', left, y);
    y += 4;
    row(
      slip.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF'
        ? 'BPJS Kesehatan (1%)'
        : 'BPJS Kes (Belum Daftar)',
      formatRupiah(slip.bpjsKesehatanEmployee)
    );
    const totalBpjsTkEmp = new Decimal(slip.bpjsJhtEmployee).plus(new Decimal(slip.bpjsJpEmployee));
    row(
      slip.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF'
        ? 'BPJS TK (JHT/JP)'
        : 'BPJS TK (Belum Daftar)',
      formatRupiah(totalBpjsTkEmp.toFixed(4))
    );
    if (new Decimal(slip.lateDeduction).gt(0))
      row('Pot. Terlambat', formatRupiah(slip.lateDeduction));
    if (new Decimal(slip.absentDeduction).gt(0))
      row('Pot. Alpa', formatRupiah(slip.absentDeduction));
    if (new Decimal(slip.cashAdvanceDeduction).gt(0))
      row('Pot. Kasbon', formatRupiah(slip.cashAdvanceDeduction));
    if (new Decimal(slip.otherDeduction).gt(0))
      row(slip.otherDeductionLabel || 'Potongan Lain', formatRupiah(slip.otherDeduction));
    if (new Decimal(slip.pph21Deduction).gt(0)) row('PPh 21', formatRupiah(slip.pph21Deduction));
    row('Total Potongan', formatRupiah(slip.totalDeductions), true);

    y += 1.5;
    doc.line(left, y, right, y);
    y += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('GAJI BERSIH', left, y);
    doc.text(formatRupiah(slip.netTakeHomePay), right, y, { align: 'right' });
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(`Tanggungan BPJS Usaha: ${formatRupiah(slip.totalEmployerObligations)}`, left, y);
    y += 8;
    doc.text('Penerima,', left, y);
    doc.text('Pemilik Usaha,', right, y, { align: 'right' });
    y += 12;
    doc.text(`(${slip.staffName.slice(0, 16)})`, left, y);
    doc.text('(____________)', right, y, { align: 'right' });

    doc.save(`Kitir-Gaji-${slip.periodMonth}-${slip.staffName.replace(/\s+/g, '-')}-80mm.pdf`);
    return;
  }

  // Standard Professional A4 Kitir Gaji
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const left = 18;
  const right = 192;
  let y = 20;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(28, 25, 23);
  doc.text(tenant.name, left, y);
  doc.setFontSize(11);
  doc.setTextColor(5, 150, 105);
  doc.text('KITIR / SLIP GAJI PEGAWAI', right, y, { align: 'right' });

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(87, 83, 78);
  doc.text(tenant.address || 'Indonesia', left, y);
  doc.text(`No: ${slip.slipNumber} · Periode: ${periodLabel}`, right, y, { align: 'right' });

  y += 5;
  doc.setDrawColor(231, 229, 228);
  doc.setLineWidth(0.5);
  doc.line(left, y, right, y);

  // Employee Identity & Attendance Grid
  y += 8;
  doc.setTextColor(28, 25, 23);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Data Pegawai', left, y);
  doc.text('Rekap Kehadiran & BPJS', 110, y);

  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Nama Lengkap : ${slip.staffName}`, left, y);
  doc.text(
    `Hadir: ${slip.daysPresent} hr · Terlambat: ${slip.daysLate}x · Alpa: ${slip.daysAbsent} hr`,
    110,
    y
  );
  y += 5;
  doc.text(`Jabatan      : ${slip.roleTitle}`, left, y);
  doc.text(
    `Izin/Sakit: ${slip.daysLeaveOrSick} hr · Lembur Disetujui: ${slip.totalOvertimeHours} jam`,
    110,
    y
  );
  y += 5;
  doc.text(
    `BPJS Kesehatan : ${
      slip.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF'
        ? `Terdaftar Aktif${slip.bpjsKesehatanNumber ? ` (${slip.bpjsKesehatanNumber})` : ''}`
        : 'Belum Terdaftar (Tidak Dipotong)'
    }`,
    left,
    y
  );
  y += 5;
  doc.text(
    `BPJS Ketenagakerjaan : ${
      slip.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF'
        ? `Terdaftar Aktif${slip.bpjsKetenagakerjaanNumber ? ` (${slip.bpjsKetenagakerjaanNumber})` : ''}`
        : 'Belum Terdaftar (Tidak Dipotong)'
    }`,
    left,
    y
  );

  y += 7;
  doc.line(left, y, right, y);

  // Two-column Earnings vs Deductions
  y += 8;
  const colMid = 105;
  let yLeft = y;
  let yRight = y;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(5, 150, 105);
  doc.text('A. RINCIAN PENERIMAAN', left, yLeft);
  doc.setTextColor(180, 83, 9);
  doc.text('B. RINCIAN POTONGAN SAH', colMid + 5, yRight);

  yLeft += 6;
  yRight += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(28, 25, 23);

  const leftRow = (label: string, amount: string) => {
    doc.text(label, left, yLeft);
    doc.text(formatRupiah(amount), colMid - 4, yLeft, { align: 'right' });
    yLeft += 5.5;
  };
  const rightRow = (label: string, amount: string) => {
    doc.text(label, colMid + 5, yRight);
    doc.text(formatRupiah(amount), right, yRight, { align: 'right' });
    yRight += 5.5;
  };

  leftRow('Gaji Pokok', slip.baseSalary);
  leftRow('Tunjangan Makan', slip.mealAllowance);
  leftRow('Tunjangan Transport', slip.transportAllowance);
  if (new Decimal(slip.positionAllowance).gt(0))
    leftRow('Tunjangan Jabatan', slip.positionAllowance);
  leftRow(`Uang Lembur (${slip.totalOvertimeHours} jam)`, slip.overtimePay);
  if (new Decimal(slip.bonusAmount).gt(0)) leftRow('Bonus / Insentif', slip.bonusAmount);

  rightRow(
    slip.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF'
      ? 'BPJS Kesehatan Pegawai'
      : 'BPJS Kes. (Belum Terdaftar)',
    slip.bpjsKesehatanEmployee
  );
  rightRow(
    slip.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF'
      ? 'BPJS TK - JHT Pegawai'
      : 'BPJS TK (Belum Terdaftar)',
    slip.bpjsJhtEmployee
  );
  if (new Decimal(slip.bpjsJpEmployee).gt(0)) {
    rightRow('BPJS TK - JP Pegawai', slip.bpjsJpEmployee);
  }
  if (new Decimal(slip.lateDeduction).gt(0)) rightRow('Potongan Keterlambatan', slip.lateDeduction);
  if (new Decimal(slip.absentDeduction).gt(0)) rightRow('Potongan Alpa', slip.absentDeduction);
  if (new Decimal(slip.cashAdvanceDeduction).gt(0))
    rightRow('Potongan Kasbon', slip.cashAdvanceDeduction);
  if (new Decimal(slip.otherDeduction).gt(0))
    rightRow(slip.otherDeductionLabel || 'Potongan Lainnya', slip.otherDeduction);
  if (new Decimal(slip.pph21Deduction).gt(0)) rightRow('PPh 21', slip.pph21Deduction);

  const subY = Math.max(yLeft, yRight) + 3;
  doc.line(left, subY, right, subY);

  doc.setFont('helvetica', 'bold');
  doc.text('Total Penerimaan Bruto', left, subY + 6);
  doc.text(formatRupiah(slip.grossEarnings), colMid - 4, subY + 6, { align: 'right' });
  doc.text('Total Potongan', colMid + 5, subY + 6);
  doc.text(formatRupiah(slip.totalDeductions), right, subY + 6, { align: 'right' });

  // Net Take-Home Pay Banner
  const boxY = subY + 13;
  doc.setFillColor(245, 245, 244);
  doc.setDrawColor(231, 229, 228);
  doc.roundedRect(left, boxY, right - left, 18, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(28, 25, 23);
  doc.text('GAJI BERSIH DITERIMA (TAKE-HOME PAY)', left + 5, boxY + 11.5);
  doc.setFontSize(14);
  doc.setTextColor(5, 150, 105);
  doc.text(formatRupiah(slip.netTakeHomePay), right - 5, boxY + 11.5, { align: 'right' });

  // Employer BPJS Transparency Note
  const noteY = boxY + 25;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(87, 83, 78);
  doc.text(
    `Catatan Transparansi: Iuran BPJS tanggungan perusahaan bulan ini sebesar ${formatRupiah(
      slip.totalEmployerObligations
    )} (BPJS Kesehatan ${formatRupiah(slip.bpjsKesehatanEmployer)} + BPJS Ketenagakerjaan ${formatRupiah(
      slip.bpjsKetenagakerjaanEmployer
    )}) dibayarkan penuh oleh usaha dan tidak memotong gaji bersih pegawai.`,
    left,
    noteY,
    { maxWidth: right - left }
  );

  // Signatures
  const sigY = noteY + 20;
  doc.setFontSize(9);
  doc.setTextColor(28, 25, 23);
  doc.text('Diterima Oleh,', left + 10, sigY);
  doc.text(`Disetujui Oleh (${tenant.name}),`, right - 10, sigY, { align: 'right' });
  doc.text(`( ${slip.staffName} )`, left + 10, sigY + 22);
  doc.text('( Pemilik / Pimpinan Usaha )', right - 10, sigY + 22, { align: 'right' });

  doc.save(`Kitir-Gaji-${slip.periodMonth}-${slip.staffName.replace(/\s+/g, '-')}-A4.pdf`);
}

export function buildPayrollSlipWhatsappText(slip: PayrollSlip, tenantName: string): string {
  const periodLabel = formatPeriodMonthId(slip.periodMonth);
  const bpjsTkEmp = new Decimal(slip.bpjsJhtEmployee)
    .plus(new Decimal(slip.bpjsJpEmployee))
    .toFixed(4);
  return [
    `*KITIR GAJI PEGAWAI — ${tenantName}*`,
    `Periode: ${periodLabel} (${slip.slipNumber})`,
    `Pegawai: ${slip.staffName} (${slip.roleTitle})`,
    `Kehadiran: ${slip.daysPresent} hari hadir, ${slip.totalOvertimeHours} jam lembur`,
    ``,
    `*Penerimaan:*`,
    `- Gaji Pokok: ${formatRupiah(slip.baseSalary)}`,
    `- Tunjangan: ${formatRupiah(
      new Decimal(slip.mealAllowance)
        .plus(new Decimal(slip.transportAllowance))
        .plus(new Decimal(slip.positionAllowance))
        .toFixed(4)
    )}`,
    `- Uang Lembur: ${formatRupiah(slip.overtimePay)}`,
    `- Total Bruto: ${formatRupiah(slip.grossEarnings)}`,
    ``,
    `*Potongan Sah:*`,
    `- BPJS Kesehatan (${slip.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF' ? 'Terdaftar' : 'Belum Terdaftar'}): ${formatRupiah(slip.bpjsKesehatanEmployee)}`,
    `- BPJS Ketenagakerjaan (${slip.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF' ? 'Terdaftar' : 'Belum Terdaftar'}): ${formatRupiah(bpjsTkEmp)}`,
    `- Potongan Lain/Kasbon/Absensi: ${formatRupiah(
      new Decimal(slip.lateDeduction)
        .plus(new Decimal(slip.absentDeduction))
        .plus(new Decimal(slip.cashAdvanceDeduction))
        .plus(new Decimal(slip.otherDeduction))
        .plus(new Decimal(slip.pph21Deduction))
        .toFixed(4)
    )}`,
    `- Total Potongan: ${formatRupiah(slip.totalDeductions)}`,
    ``,
    `*Gaji Bersih Diterima: ${formatRupiah(slip.netTakeHomePay)}*`,
  ].join('\n');
}
