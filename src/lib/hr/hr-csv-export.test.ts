import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttendanceCsv,
  buildPayrollCsv,
  escapeCsvCell,
  safeDecimalInput,
} from './hr-csv-export.ts';
import type { PayrollSlip, StaffAttendanceRecord } from '../../types/domain.ts';

test('safeDecimalInput sanitizes empty, negative, and malformed strings without throwing', () => {
  assert.equal(safeDecimalInput(''), '0');
  assert.equal(safeDecimalInput('---'), '0');
  assert.equal(safeDecimalInput('Rp 2.500.000'), '2500000');
  assert.equal(safeDecimalInput('2500000'), '2500000');
  assert.equal(safeDecimalInput('15000,5'), '15000.5');
});

test('escapeCsvCell neutralizes spreadsheet formula injection and escapes commas/quotes', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(escapeCsvCell('+cmd'), "'+cmd");
  assert.equal(escapeCsvCell('Budi, "Kasir"'), '"Budi, ""Kasir"""');
});

test('buildAttendanceCsv outputs UTF-8 BOM and structured columns', () => {
  const recs: StaffAttendanceRecord[] = [
    {
      id: 'att-1',
      tenantId: 't1',
      staffId: 's1',
      staffName: 'Rina Lestari',
      roleTitle: 'Kasir',
      workDate: '2026-12-23',
      checkInAt: '2026-12-23T08:05:00.000Z',
      checkOutAt: '2026-12-23T18:05:00.000Z',
      checkInMethod: 'FACE_RECOGNITION',
      status: 'HADIR',
      lateMinutes: 0,
      workMinutes: 600,
      overtimeMinutes: 60,
      overtimeApproved: true,
      notes: 'Shift normal, lembur stok',
      createdAt: '2026-12-23T08:05:00.000Z',
      updatedAt: '2026-12-23T18:05:00.000Z',
    },
  ];
  const csv = buildAttendanceCsv(recs, '2026-12');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Periode,Tanggal,Nama Pegawai'));
  assert.ok(csv.includes('Rina Lestari,HADIR,08:05,18:05,FACE_RECOGNITION,0,600,60,Disetujui,"Shift normal, lembur stok"'));
});

test('buildPayrollCsv outputs exact BPJS status and rounded integer Rupiah columns', () => {
  const slips: PayrollSlip[] = [
    {
      id: 'slip-1',
      tenantId: 't1',
      staffId: 's1',
      staffName: 'Rina Lestari',
      roleTitle: 'Kasir',
      periodMonth: '2026-12',
      slipNumber: 'SLIP-202612-001',
      daysPresent: 22,
      daysLate: 0,
      daysAbsent: 0,
      daysLeaveOrSick: 0,
      totalOvertimeHours: '2.00',
      baseSalary: '2500000.0000',
      mealAllowance: '300000.0000',
      transportAllowance: '200000.0000',
      positionAllowance: '0.0000',
      overtimePay: '40000.0000',
      bonusAmount: '0.0000',
      grossEarnings: '3040000.0000',
      bpjsKesehatanStatus: 'TERDAFTAR_AKTIF',
      bpjsKetenagakerjaanStatus: 'TERDAFTAR_AKTIF',
      bpjsKesehatanEmployee: '25000.0000',
      bpjsKesehatanEmployer: '100000.0000',
      bpjsJhtEmployee: '50000.0000',
      bpjsJpEmployee: '0.0000',
      bpjsKetenagakerjaanEmployer: '106000.0000',
      lateDeduction: '0.0000',
      absentDeduction: '0.0000',
      cashAdvanceDeduction: '0.0000',
      otherDeduction: '0.0000',
      pph21Deduction: '0.0000',
      totalDeductions: '75000.0000',
      netTakeHomePay: '2965000.0000',
      totalEmployerObligations: '206000.0000',
      status: 'PAID',
      createdAt: '2026-12-23T00:00:00.000Z',
    },
  ];
  const csv = buildPayrollCsv(slips, '2026-12');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('SLIP-202612-001,2026-12,Rina Lestari,Kasir,22,2.00,2500000,500000,40000,0,3040000,Terdaftar Aktif,25000,Terdaftar Aktif,50000,0,0,0,0,75000,2965000,206000,Dibayar'));
});
