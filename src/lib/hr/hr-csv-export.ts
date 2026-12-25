/**
 * Safe CSV Export & Numeric Input Sanitization Helpers for HR Attendance & Payroll.
 * Mitigates CSV formula injection (=, +, -, @) and prefixes UTF-8 BOM for Indonesian Excel.
 */
import Decimal from 'decimal.js';
import type { PayrollSlip, StaffAttendanceRecord } from '../../types/domain.ts';

/**
 * Safely parses user-typed currency/numeric text into a non-negative Decimal string.
 * Prevents unhandled DecimalError on empty strings, stray minus signs, or pasted text.
 */
export function safeDecimalInput(raw: string | number | undefined | null, fallback = '0'): string {
  let cleaned = String(raw ?? '')
    .trim()
    .replace(/Rp\.?/gi, '')
    .replace(/\s+/g, '');
  if (!cleaned) return fallback;
  // Detect Indonesian thousands format e.g. "2.500.000" or "2.500.000,50"
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '.');
  }
  cleaned = cleaned.replace(/[^0-9.]/g, '');
  if (!cleaned || cleaned === '.') return fallback;
  const parts = cleaned.split('.');
  const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
  try {
    const d = new Decimal(normalized);
    if (!d.isFinite() || d.isNegative()) return fallback;
    return d.toString();
  } catch {
    return fallback;
  }
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  // Neutralize spreadsheet formula injection when opened in Excel / Google Sheets
  const safeStr = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

function toFixedMoneyInt(val: string | undefined): string {
  try {
    return new Decimal(val || '0').toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
  } catch {
    return '0';
  }
}

export function buildAttendanceCsv(
  records: StaffAttendanceRecord[],
  periodMonth: string
): string {
  const header = [
    'Periode',
    'Tanggal',
    'Nama Pegawai',
    'Status',
    'Jam Masuk',
    'Jam Pulang',
    'Metode Check-In',
    'Terlambat (Menit)',
    'Durasi Kerja (Menit)',
    'Lembur (Menit)',
    'Status Lembur',
    'Catatan',
  ];

  const rows = records.map((r) => [
    periodMonth,
    r.workDate,
    r.staffName,
    r.status,
    r.checkInAt ? r.checkInAt.slice(11, 16) : '-',
    r.checkOutAt ? r.checkOutAt.slice(11, 16) : '-',
    r.checkInMethod ?? '-',
    r.lateMinutes ?? 0,
    r.workMinutes ?? 0,
    r.overtimeMinutes ?? 0,
    (r.overtimeMinutes ?? 0) > 0
      ? r.overtimeApproved
        ? 'Disetujui'
        : 'Menunggu'
      : '-',
    r.notes ?? '',
  ]);

  const lines = [header, ...rows].map((cols) => cols.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildPayrollCsv(slips: PayrollSlip[], periodMonth: string): string {
  const header = [
    'No. Kitir',
    'Periode',
    'Nama Pegawai',
    'Jabatan',
    'Hari Hadir',
    'Lembur Disetujui (Jam)',
    'Gaji Pokok (Rp)',
    'Total Tunjangan (Rp)',
    'Uang Lembur (Rp)',
    'Bonus (Rp)',
    'Total Bruto (Rp)',
    'Status BPJS Kesehatan',
    'Potongan BPJS Kesehatan (Rp)',
    'Status BPJS Ketenagakerjaan',
    'Potongan BPJS TK JHT (Rp)',
    'Potongan BPJS TK JP (Rp)',
    'Potongan Telat & Alpa (Rp)',
    'Kasbon & Potongan Lain (Rp)',
    'PPh 21 (Rp)',
    'Total Potongan Sah (Rp)',
    'Gaji Bersih Diterima (Rp)',
    'Tanggungan BPJS Usaha (Rp)',
    'Status Bayar',
  ];

  const rows = slips.map((s) => {
    const allowances = new Decimal(s.mealAllowance || '0')
      .plus(new Decimal(s.transportAllowance || '0'))
      .plus(new Decimal(s.positionAllowance || '0'));
    const lateAbsent = new Decimal(s.lateDeduction || '0').plus(new Decimal(s.absentDeduction || '0'));
    const cashOther = new Decimal(s.cashAdvanceDeduction || '0').plus(
      new Decimal(s.otherDeduction || '0')
    );
    const overtimeHours = new Decimal(s.totalOvertimeHours || '0').toFixed(2);

    return [
      s.slipNumber,
      s.periodMonth || periodMonth,
      s.staffName,
      s.roleTitle,
      s.daysPresent,
      overtimeHours,
      toFixedMoneyInt(s.baseSalary),
      toFixedMoneyInt(allowances.toFixed(4)),
      toFixedMoneyInt(s.overtimePay),
      toFixedMoneyInt(s.bonusAmount),
      toFixedMoneyInt(s.grossEarnings),
      s.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF' ? 'Terdaftar Aktif' : 'Belum Terdaftar',
      toFixedMoneyInt(s.bpjsKesehatanEmployee),
      s.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF' ? 'Terdaftar Aktif' : 'Belum Terdaftar',
      toFixedMoneyInt(s.bpjsJhtEmployee),
      toFixedMoneyInt(s.bpjsJpEmployee),
      toFixedMoneyInt(lateAbsent.toFixed(4)),
      toFixedMoneyInt(cashOther.toFixed(4)),
      toFixedMoneyInt(s.pph21Deduction),
      toFixedMoneyInt(s.totalDeductions),
      toFixedMoneyInt(s.netTakeHomePay),
      toFixedMoneyInt(s.totalEmployerObligations),
      s.status === 'PAID' ? 'Dibayar' : 'Draft',
    ];
  });

  const lines = [header, ...rows].map((cols) => cols.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
