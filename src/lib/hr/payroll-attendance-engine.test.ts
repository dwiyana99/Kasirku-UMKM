import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import type { StaffAccount, StaffAttendanceRecord } from '../../types/domain.ts';
import {
  averageFaceDescriptors,
  buildPayrollJournalEntry,
  calculateMonthlyPayrollSlip,
  computeCheckInMetrics,
  computeCheckOutMetrics,
  computeFaceDescriptorSimilarityPct,
  computeLegalBpjsContributions,
  createDefaultStaffCompensation,
} from './payroll-attendance-engine.ts';

function makeStaff(id = 'stf-1', name = 'Rina Kasir'): StaffAccount {
  return {
    id,
    tenantId: 't-1',
    fullName: name,
    email: 'rina@warung.id',
    password: '••••••••',
    roleTitle: 'Kasir',
    permissions: ['POS_CASHIER'],
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeAttendance(
  overrides: Partial<StaffAttendanceRecord> & { workDate: string }
): StaffAttendanceRecord {
  return {
    id: `att-${overrides.workDate}`,
    tenantId: 't-1',
    staffId: 'stf-1',
    staffName: 'Rina Kasir',
    roleTitle: 'Kasir',
    workDate: overrides.workDate,
    status: overrides.status ?? 'HADIR',
    lateMinutes: overrides.lateMinutes ?? 0,
    workMinutes: overrides.workMinutes ?? 540,
    overtimeMinutes: overrides.overtimeMinutes ?? 0,
    overtimeApproved: overrides.overtimeApproved ?? true,
    createdAt: `${overrides.workDate}T08:00:00`,
    updatedAt: `${overrides.workDate}T17:00:00`,
  };
}

describe('HR Attendance, Legal BPJS, Payroll & Face Recognition Engine', () => {
  it('computes on-time vs late check-in metrics respecting tolerance', () => {
    const onTime = computeCheckInMetrics({
      checkInIso: '2026-12-23T08:12:00',
      settings: { workStartTime: '08:00', lateToleranceMinutes: 15 },
    });
    assert.equal(onTime.status, 'HADIR');
    assert.equal(onTime.lateMinutes, 0);

    const late = computeCheckInMetrics({
      checkInIso: '2026-12-23T08:25:00',
      settings: { workStartTime: '08:00', lateToleranceMinutes: 15 },
    });
    assert.equal(late.status, 'TERLAMBAT');
    assert.equal(late.lateMinutes, 25);
  });

  it('computes work duration and automatic overtime on check-out', () => {
    const overtimeOut = computeCheckOutMetrics({
      checkInIso: '2026-12-23T08:00:00',
      checkOutIso: '2026-12-23T19:00:00',
      existingStatus: 'HADIR',
      settings: { workEndTime: '17:00' },
    });
    assert.equal(overtimeOut.workMinutes, 660);
    assert.equal(overtimeOut.overtimeMinutes, 120);
    assert.equal(overtimeOut.status, 'LEMBUR');
  });

  it('BLOCKS BPJS Kesehatan & BPJS Ketenagakerjaan deductions when status is BELUM_TERDAFTAR', () => {
    const profile = createDefaultStaffCompensation('t-1', 'stf-1');
    profile.baseSalary = '4000000.0000';
    profile.bpjsKesehatanStatus = 'BELUM_TERDAFTAR';
    profile.bpjsKetenagakerjaanStatus = 'BELUM_TERDAFTAR';
    profile.bpjsJpEnrolled = true;

    const bpjs = computeLegalBpjsContributions({
      fixedWageBase: '4000000.0000',
      profile,
    });

    assert.equal(bpjs.bpjsKesehatanLegal, false);
    assert.equal(bpjs.bpjsKetenagakerjaanLegal, false);
    assert.equal(bpjs.bpjsKesehatanEmployee, '0.0000');
    assert.equal(bpjs.bpjsKesehatanEmployer, '0.0000');
    assert.equal(bpjs.bpjsJhtEmployee, '0.0000');
    assert.equal(bpjs.bpjsJpEmployee, '0.0000');
    assert.equal(bpjs.bpjsKetenagakerjaanEmployer, '0.0000');
    assert.equal(bpjs.totalEmployeeBpjs, '0.0000');
  });

  it('calculates legal BPJS Kesehatan (1%/4% capped Rp12jt) and BPJS TK (JHT/JP/JKK/JKM) when TERDAFTAR_AKTIF', () => {
    const profile = createDefaultStaffCompensation('t-1', 'stf-1');
    profile.bpjsKesehatanStatus = 'TERDAFTAR_AKTIF';
    profile.bpjsKetenagakerjaanStatus = 'TERDAFTAR_AKTIF';
    profile.bpjsJpEnrolled = true;

    // Wage above both caps (Rp15.000.000) to verify statutory caps
    const bpjs = computeLegalBpjsContributions({
      fixedWageBase: '15000000.0000',
      profile,
    });

    assert.equal(bpjs.bpjsKesehatanLegal, true);
    assert.equal(bpjs.bpjsKesehatanEmployee, '120000.0000'); // 1% of 12,000,000 cap
    assert.equal(bpjs.bpjsKesehatanEmployer, '480000.0000'); // 4% of 12,000,000 cap

    assert.equal(bpjs.bpjsKetenagakerjaanLegal, true);
    assert.equal(bpjs.bpjsJhtEmployee, '300000.0000'); // 2% of 15,000,000
    assert.equal(bpjs.bpjsJpEmployee, '105474.0000'); // 1% of 10,547,400 cap
    // Employer TK = 3.7% JHT (555,000) + 0.24% JKK (36,000) + 0.30% JKM (45,000) + 2% JP cap (210,948) = 846,948
    assert.equal(bpjs.bpjsKetenagakerjaanEmployer, '846948.0000');
  });

  it('computes monthly payroll slip with overtime, penalties, legal BPJS, and balanced double-entry journal', () => {
    const staff = makeStaff();
    const profile = createDefaultStaffCompensation('t-1', 'stf-1');
    profile.baseSalary = '3000000.0000';
    profile.mealAllowance = '300000.0000';
    profile.transportAllowance = '200000.0000';
    profile.overtimeHourlyRate = '25000.0000';
    profile.latePenaltyPerIncident = '15000.0000';
    profile.bpjsKesehatanStatus = 'TERDAFTAR_AKTIF';
    profile.bpjsKetenagakerjaanStatus = 'TERDAFTAR_AKTIF';
    profile.bpjsJpEnrolled = false;

    const attendances: StaffAttendanceRecord[] = [
      makeAttendance({ workDate: '2026-12-01', status: 'HADIR' }),
      makeAttendance({ workDate: '2026-12-02', status: 'TERLAMBAT', lateMinutes: 20 }),
      makeAttendance({ workDate: '2026-12-03', status: 'LEMBUR', overtimeMinutes: 120, overtimeApproved: true }),
      makeAttendance({ workDate: '2026-12-04', status: 'LEMBUR', overtimeMinutes: 60, overtimeApproved: false }), // unapproved should NOT be paid
    ];

    const slip = calculateMonthlyPayrollSlip({
      tenantId: 't-1',
      periodMonth: '2026-12',
      staff,
      profile,
      attendances,
      bonusAmount: '100000.0000',
      cashAdvanceDeduction: '150000.0000',
    });

    assert.equal(slip.daysPresent, 4);
    assert.equal(slip.daysLate, 1);
    assert.equal(slip.totalOvertimeHours, '2.00'); // Only 120 approved mins = 2.00 hrs
    assert.equal(slip.overtimePay, '50000.0000');
    // Gross = 3,000,000 + 300,000 + 200,000 + 50,000 + 100,000 = 3,650,000
    assert.equal(slip.grossEarnings, '3650000.0000');
    // BPJS Kes Emp = 1% of 3,000,000 = 30,000; BPJS JHT Emp = 2% of 3,000,000 = 60,000
    assert.equal(slip.bpjsKesehatanEmployee, '30000.0000');
    assert.equal(slip.bpjsJhtEmployee, '60000.0000');
    assert.equal(slip.lateDeduction, '15000.0000');
    // Total Deductions = 30,000 + 60,000 + 15,000 + 150,000 = 255,000
    assert.equal(slip.totalDeductions, '255000.0000');
    assert.equal(slip.netTakeHomePay, '3395000.0000');

    // Verify strictly balanced double-entry accounting journal
    const je = buildPayrollJournalEntry({ slip, paymentMethod: 'BANK_TRANSFER' });
    const sumDebit = je.lines.reduce((acc, l) => acc.plus(new Decimal(l.debit)), new Decimal(0));
    const sumCredit = je.lines.reduce((acc, l) => acc.plus(new Decimal(l.credit)), new Decimal(0));
    assert.equal(sumDebit.toFixed(4), sumCredit.toFixed(4));
    assert.ok(sumDebit.gt(0));
  });

  it('computes accurate face descriptor cosine similarity for matching vs different faces', () => {
    const faceA1 = [10, 20, 40, 80, 120, 90, 50, 20];
    const faceA2 = [11, 21, 39, 82, 118, 88, 52, 21];
    const faceB = [120, 95, 20, 15, 10, 18, 110, 130];

    const enrolled = averageFaceDescriptors([faceA1, faceA2]);
    const sameScore = computeFaceDescriptorSimilarityPct(enrolled, faceA2);
    const diffScore = computeFaceDescriptorSimilarityPct(enrolled, faceB);

    assert.ok(sameScore >= 95, `Expected same face >= 95%, got ${sameScore}%`);
    assert.ok(diffScore < 65, `Expected different face < 65%, got ${diffScore}%`);
  });
});
