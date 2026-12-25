import Decimal from 'decimal.js';
import type {
  Account,
  AttendanceStatus,
  HrWorkspaceSettings,
  JournalEntry,
  JournalLine,
  PayrollSlip,
  StaffAccount,
  StaffAttendanceRecord,
  StaffCompensationProfile,
} from '../../types/domain.ts';

// Indonesian Regulatory Salary Caps (Perpres 64/2020 & BPJS Ketenagakerjaan 2025/2026)
export const BPJS_KESEHATAN_SALARY_CAP = new Decimal('12000000.0000');
export const BPJS_JP_SALARY_CAP = new Decimal('10547400.0000');

export const DEFAULT_HR_SETTINGS: HrWorkspaceSettings = {
  workStartTime: '08:00',
  workEndTime: '17:00',
  lateToleranceMinutes: 15,
  preferredAttendanceMethod: 'AUTO',
  allowAppFallbackWhenNoHardware: true,
  autoCheckInOnFingerprintLogin: true,
  faceMatchThresholdPct: 78,
};

export function createDefaultStaffCompensation(
  tenantId: string,
  staffId: string,
  nowIso: string = new Date().toISOString()
): StaffCompensationProfile {
  return {
    id: `comp-${staffId}`,
    tenantId,
    staffId,
    salaryBasis: 'MONTHLY',
    baseSalary: '2500000.0000',
    mealAllowance: '300000.0000',
    transportAllowance: '200000.0000',
    positionAllowance: '0.0000',
    overtimeHourlyRate: '20000.0000',
    latePenaltyPerIncident: '0.0000',
    absentPenaltyPerDay: '100000.0000',
    otherDeductionLabel: '',
    otherDeductionDefault: '0.0000',
    bpjsKesehatanStatus: 'BELUM_TERDAFTAR',
    bpjsKesehatanNumber: '',
    bpjsKesehatanEmployeePct: '1.0000',
    bpjsKesehatanEmployerPct: '4.0000',
    bpjsKetenagakerjaanStatus: 'BELUM_TERDAFTAR',
    bpjsKetenagakerjaanNumber: '',
    bpjsJhtEmployeePct: '2.0000',
    bpjsJhtEmployerPct: '3.7000',
    bpjsJpEnrolled: false,
    bpjsJpEmployeePct: '1.0000',
    bpjsJpEmployerPct: '2.0000',
    bpjsJkkEmployerPct: '0.2400',
    bpjsJkmEmployerPct: '0.3000',
    pph21MonthlyAmount: '0.0000',
    bankAccountName: '',
    bankAccountNumber: '',
    updatedAt: nowIso,
  };
}

function parseTimeToMinutes(hhmm: string, fallbackMinutes: number): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!match) return fallbackMinutes;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

function getMinutesOfDayFromIso(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 8 * 60;
  return d.getHours() * 60 + d.getMinutes();
}

export function formatLocalDateYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatCurrentPeriodYm(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function computeCheckInMetrics(params: {
  checkInIso: string;
  settings?: Partial<HrWorkspaceSettings>;
}): { status: AttendanceStatus; lateMinutes: number } {
  const cfg = { ...DEFAULT_HR_SETTINGS, ...params.settings };
  const startMin = parseTimeToMinutes(cfg.workStartTime, 8 * 60);
  const actualMin = getMinutesOfDayFromIso(params.checkInIso);
  const diff = actualMin - startMin;

  if (diff > Math.max(0, cfg.lateToleranceMinutes)) {
    return { status: 'TERLAMBAT', lateMinutes: diff };
  }
  return { status: 'HADIR', lateMinutes: 0 };
}

export function computeCheckOutMetrics(params: {
  checkInIso: string;
  checkOutIso: string;
  existingStatus?: AttendanceStatus;
  settings?: Partial<HrWorkspaceSettings>;
}): { workMinutes: number; overtimeMinutes: number; status: AttendanceStatus } {
  const cfg = { ...DEFAULT_HR_SETTINGS, ...params.settings };
  const inMs = Date.parse(params.checkInIso);
  const outMs = Date.parse(params.checkOutIso);
  const workMinutes =
    Number.isFinite(inMs) && Number.isFinite(outMs) && outMs > inMs
      ? Math.round((outMs - inMs) / 60000)
      : 0;

  const endMin = parseTimeToMinutes(cfg.workEndTime, 17 * 60);
  const actualOutMin = getMinutesOfDayFromIso(params.checkOutIso);
  const rawOvertime = Math.max(0, actualOutMin - endMin);
  // Minimum 30 minutes past shift end to count as billable overtime
  const overtimeMinutes = rawOvertime >= 30 ? rawOvertime : 0;

  const status: AttendanceStatus =
    overtimeMinutes > 0
      ? 'LEMBUR'
      : params.existingStatus === 'TERLAMBAT'
        ? 'TERLAMBAT'
        : 'HADIR';

  return { workMinutes, overtimeMinutes, status };
}

export interface BpjsComputationResult {
  bpjsKesehatanLegal: boolean;
  bpjsKesehatanEmployee: string;
  bpjsKesehatanEmployer: string;
  bpjsKetenagakerjaanLegal: boolean;
  bpjsJhtEmployee: string;
  bpjsJpEmployee: string;
  bpjsKetenagakerjaanEmployer: string;
  totalEmployeeBpjs: string;
  totalEmployerBpjs: string;
}

/**
 * Computes Indonesian BPJS Kesehatan & BPJS Ketenagakerjaan contributions using Decimal.js.
 * STRICT LEGAL RULE:
 * - Employee deductions for BPJS Kesehatan are ONLY permitted when bpjsKesehatanStatus === 'TERDAFTAR_AKTIF'.
 * - Employee deductions for BPJS Ketenagakerjaan (JHT/JP) are ONLY permitted when bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF'.
 */
export function computeLegalBpjsContributions(params: {
  fixedWageBase: string; // Base Salary + Fixed Allowances (NUMERIC 19,4)
  profile: StaffCompensationProfile;
}): BpjsComputationResult {
  const wageBase = Decimal.max(new Decimal(0), new Decimal(params.fixedWageBase || '0'));

  let kesEmp = new Decimal(0);
  let kesEr = new Decimal(0);
  const bpjsKesehatanLegal = params.profile.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF';
  if (bpjsKesehatanLegal && wageBase.gt(0)) {
    const cappedKesBase = Decimal.min(wageBase, BPJS_KESEHATAN_SALARY_CAP);
    kesEmp = cappedKesBase
      .times(new Decimal(params.profile.bpjsKesehatanEmployeePct || '1'))
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    kesEr = cappedKesBase
      .times(new Decimal(params.profile.bpjsKesehatanEmployerPct || '4'))
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  }

  let jhtEmp = new Decimal(0);
  let jpEmp = new Decimal(0);
  let tkEr = new Decimal(0);
  const bpjsKetenagakerjaanLegal = params.profile.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF';
  if (bpjsKetenagakerjaanLegal && wageBase.gt(0)) {
    jhtEmp = wageBase
      .times(new Decimal(params.profile.bpjsJhtEmployeePct || '2'))
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const jhtEr = wageBase
      .times(new Decimal(params.profile.bpjsJhtEmployerPct || '3.7'))
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const jkkEr = wageBase
      .times(new Decimal(params.profile.bpjsJkkEmployerPct || '0.24'))
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const jkmEr = wageBase
      .times(new Decimal(params.profile.bpjsJkmEmployerPct || '0.30'))
      .div(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

    let jpEr = new Decimal(0);
    if (params.profile.bpjsJpEnrolled) {
      const cappedJpBase = Decimal.min(wageBase, BPJS_JP_SALARY_CAP);
      jpEmp = cappedJpBase
        .times(new Decimal(params.profile.bpjsJpEmployeePct || '1'))
        .div(100)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
      jpEr = cappedJpBase
        .times(new Decimal(params.profile.bpjsJpEmployerPct || '2'))
        .div(100)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    }

    tkEr = jhtEr.plus(jkkEr).plus(jkmEr).plus(jpEr);
  }

  return {
    bpjsKesehatanLegal,
    bpjsKesehatanEmployee: kesEmp.toFixed(4),
    bpjsKesehatanEmployer: kesEr.toFixed(4),
    bpjsKetenagakerjaanLegal,
    bpjsJhtEmployee: jhtEmp.toFixed(4),
    bpjsJpEmployee: jpEmp.toFixed(4),
    bpjsKetenagakerjaanEmployer: tkEr.toFixed(4),
    totalEmployeeBpjs: kesEmp.plus(jhtEmp).plus(jpEmp).toFixed(4),
    totalEmployerBpjs: kesEr.plus(tkEr).toFixed(4),
  };
}

export function calculateMonthlyPayrollSlip(params: {
  tenantId: string;
  periodMonth: string; // YYYY-MM
  staff: StaffAccount;
  profile: StaffCompensationProfile;
  attendances: StaffAttendanceRecord[];
  bonusAmount?: string;
  cashAdvanceDeduction?: string;
  extraOtherDeduction?: string;
  extraOtherDeductionLabel?: string;
  notes?: string;
  existingSlipId?: string;
  existingSlipNumber?: string;
  nowIso?: string;
}): PayrollSlip {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const periodAttendances = params.attendances.filter(
    (a) => a.staffId === params.staff.id && a.workDate.startsWith(params.periodMonth)
  );

  let daysPresent = 0;
  let daysLate = 0;
  let daysAbsent = 0;
  let daysLeaveOrSick = 0;
  let totalApprovedOvertimeMinutes = 0;

  for (const rec of periodAttendances) {
    if (rec.status === 'HADIR' || rec.status === 'LEMBUR') {
      daysPresent += 1;
    } else if (rec.status === 'TERLAMBAT') {
      daysPresent += 1;
      daysLate += 1;
    } else if (rec.status === 'ALPA') {
      daysAbsent += 1;
    } else if (rec.status === 'IZIN' || rec.status === 'SAKIT') {
      daysLeaveOrSick += 1;
    }

    if (rec.overtimeMinutes > 0 && rec.overtimeApproved) {
      totalApprovedOvertimeMinutes += rec.overtimeMinutes;
    }
  }

  const overtimeHoursDec = new Decimal(totalApprovedOvertimeMinutes).div(60).toDecimalPlaces(2);

  // Earnings
  const baseUnit = new Decimal(params.profile.baseSalary || '0');
  const effectiveDaysForDaily = daysPresent > 0 ? daysPresent : 0;
  const computedBaseSalary =
    params.profile.salaryBasis === 'DAILY'
      ? baseUnit.times(effectiveDaysForDaily)
      : baseUnit;

  const mealAllowance = new Decimal(params.profile.mealAllowance || '0');
  const transportAllowance = new Decimal(params.profile.transportAllowance || '0');
  const positionAllowance = new Decimal(params.profile.positionAllowance || '0');
  const overtimePay = overtimeHoursDec
    .times(new Decimal(params.profile.overtimeHourlyRate || '0'))
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const bonusAmount = Decimal.max(new Decimal(0), new Decimal(params.bonusAmount || '0'));

  const grossEarnings = computedBaseSalary
    .plus(mealAllowance)
    .plus(transportAllowance)
    .plus(positionAllowance)
    .plus(overtimePay)
    .plus(bonusAmount);

  // Fixed wage base for BPJS = Base Salary + Fixed Allowances (Position Allowance)
  const bpjsWageBase = computedBaseSalary.plus(positionAllowance);
  const bpjs = computeLegalBpjsContributions({
    fixedWageBase: bpjsWageBase.toFixed(4),
    profile: params.profile,
  });

  // Attendance & other deductions
  const lateDeduction = new Decimal(daysLate)
    .times(new Decimal(params.profile.latePenaltyPerIncident || '0'))
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const absentDeduction =
    params.profile.salaryBasis === 'MONTHLY'
      ? new Decimal(daysAbsent)
          .times(new Decimal(params.profile.absentPenaltyPerDay || '0'))
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      : new Decimal(0);
  const cashAdvanceDeduction = Decimal.max(
    new Decimal(0),
    new Decimal(params.cashAdvanceDeduction || '0')
  );
  const otherDeduction = Decimal.max(
    new Decimal(0),
    new Decimal(
      params.extraOtherDeduction !== undefined
        ? params.extraOtherDeduction
        : params.profile.otherDeductionDefault || '0'
    )
  );
  const pph21Deduction = Decimal.max(
    new Decimal(0),
    new Decimal(params.profile.pph21MonthlyAmount || '0')
  );

  const totalDeductions = new Decimal(bpjs.bpjsKesehatanEmployee)
    .plus(new Decimal(bpjs.bpjsJhtEmployee))
    .plus(new Decimal(bpjs.bpjsJpEmployee))
    .plus(lateDeduction)
    .plus(absentDeduction)
    .plus(cashAdvanceDeduction)
    .plus(otherDeduction)
    .plus(pph21Deduction);

  const netTakeHomePay = Decimal.max(new Decimal(0), grossEarnings.minus(totalDeductions));

  const ymCompact = params.periodMonth.replace('-', '');
  const staffCode = params.staff.id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || 'STAF';
  const slipNumber = params.existingSlipNumber ?? `SLIP-${ymCompact}-${staffCode}`;

  return {
    id: params.existingSlipId ?? `slip-${params.periodMonth}-${params.staff.id}`,
    tenantId: params.tenantId,
    slipNumber,
    periodMonth: params.periodMonth,
    staffId: params.staff.id,
    staffName: params.staff.fullName,
    roleTitle: params.staff.roleTitle,
    daysPresent,
    daysLate,
    daysAbsent,
    daysLeaveOrSick,
    totalOvertimeHours: overtimeHoursDec.toFixed(2),
    baseSalary: computedBaseSalary.toFixed(4),
    mealAllowance: mealAllowance.toFixed(4),
    transportAllowance: transportAllowance.toFixed(4),
    positionAllowance: positionAllowance.toFixed(4),
    overtimePay: overtimePay.toFixed(4),
    bonusAmount: bonusAmount.toFixed(4),
    grossEarnings: grossEarnings.toFixed(4),
    bpjsKesehatanStatus: params.profile.bpjsKesehatanStatus,
    bpjsKesehatanNumber: params.profile.bpjsKesehatanNumber || undefined,
    bpjsKesehatanEmployee: bpjs.bpjsKesehatanEmployee,
    bpjsKesehatanEmployer: bpjs.bpjsKesehatanEmployer,
    bpjsKetenagakerjaanStatus: params.profile.bpjsKetenagakerjaanStatus,
    bpjsKetenagakerjaanNumber: params.profile.bpjsKetenagakerjaanNumber || undefined,
    bpjsJhtEmployee: bpjs.bpjsJhtEmployee,
    bpjsJpEmployee: bpjs.bpjsJpEmployee,
    bpjsKetenagakerjaanEmployer: bpjs.bpjsKetenagakerjaanEmployer,
    lateDeduction: lateDeduction.toFixed(4),
    absentDeduction: absentDeduction.toFixed(4),
    cashAdvanceDeduction: cashAdvanceDeduction.toFixed(4),
    otherDeductionLabel:
      params.extraOtherDeductionLabel ?? params.profile.otherDeductionLabel ?? undefined,
    otherDeduction: otherDeduction.toFixed(4),
    pph21Deduction: pph21Deduction.toFixed(4),
    totalDeductions: totalDeductions.toFixed(4),
    netTakeHomePay: netTakeHomePay.toFixed(4),
    totalEmployerObligations: bpjs.totalEmployerBpjs,
    status: 'DRAFT',
    notes: params.notes,
    createdAt: nowIso,
  };
}

/**
 * Builds a strictly balanced double-entry accounting journal when a PayrollSlip is marked PAID.
 * Invariant: SUM(debit) === SUM(credit) using Decimal.js.
 */
export function buildPayrollJournalEntry(params: {
  slip: PayrollSlip;
  paymentMethod: 'CASH' | 'BANK_TRANSFER';
  accounts?: Account[];
  nowIso?: string;
}): JournalEntry {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const entryId = `je-pay-${params.slip.id}-${Date.now().toString(36)}`;
  const entryNumber = `PAY-${params.slip.periodMonth.replace('-', '')}-${params.slip.slipNumber.slice(-4)}`;

  const resolveAcc = (preferredCodes: string[], fallbackCode: string, fallbackName: string) => {
    const list = params.accounts ?? [];
    for (const code of preferredCodes) {
      const hit = list.find((a) => a.code === code);
      if (hit) return { id: hit.id, code: hit.code, name: hit.name };
    }
    return {
      id: `acc-${params.slip.tenantId}-${fallbackCode}`,
      code: fallbackCode,
      name: fallbackName,
    };
  };

  const gross = new Decimal(params.slip.grossEarnings || '0');
  const attendancePenalty = new Decimal(params.slip.lateDeduction || '0').plus(
    new Decimal(params.slip.absentDeduction || '0')
  );
  // Net salary expense (gross minus attendance penalty, floored at 0)
  const salaryExpense = Decimal.max(new Decimal(0), gross.minus(attendancePenalty));
  const employerBpjs = new Decimal(params.slip.totalEmployerObligations || '0');
  const netCashOut = new Decimal(params.slip.netTakeHomePay || '0');

  // Liabilities withheld (BPJS employee + BPJS employer + PPh 21 + cash advance / other)
  const totalDebits = salaryExpense.plus(employerBpjs);
  const withheldAndPayable = Decimal.max(new Decimal(0), totalDebits.minus(netCashOut));

  const salaryAcc = resolveAcc(['6101', '5201'], '6101', 'Beban Gaji, Tunjangan & Lembur Pegawai');
  const bpjsExpAcc = resolveAcc(['6108', '6101'], '6101', 'Beban Iuran BPJS Tanggungan Perusahaan');
  const cashAcc =
    params.paymentMethod === 'CASH'
      ? resolveAcc(['1101'], '1101', 'Kas Laci / Tunai')
      : resolveAcc(['1102', '1101'], '1102', 'Bank / Rekening Usaha');
  const payableAcc = resolveAcc(
    ['2104', '2103', '2101'],
    '2103',
    'Utang BPJS, PPh 21 & Potongan Pegawai'
  );

  const lines: JournalLine[] = [];
  if (salaryExpense.gt(0)) {
    lines.push({
      id: `${entryId}-d1`,
      journalEntryId: entryId,
      accountId: salaryAcc.id,
      accountCodeSnapshot: salaryAcc.code,
      accountNameSnapshot: salaryAcc.name,
      debit: salaryExpense.toFixed(4),
      credit: '0.0000',
      memo: `Gaji, tunjangan & lembur ${params.slip.staffName} (${params.slip.periodMonth})`,
    });
  }
  if (employerBpjs.gt(0)) {
    lines.push({
      id: `${entryId}-d2`,
      journalEntryId: entryId,
      accountId: bpjsExpAcc.id,
      accountCodeSnapshot: bpjsExpAcc.code,
      accountNameSnapshot: `${bpjsExpAcc.name} (BPJS Perusahaan)`,
      debit: employerBpjs.toFixed(4),
      credit: '0.0000',
      memo: `Iuran BPJS tanggungan perusahaan ${params.slip.staffName}`,
    });
  }
  if (netCashOut.gt(0)) {
    lines.push({
      id: `${entryId}-c1`,
      journalEntryId: entryId,
      accountId: cashAcc.id,
      accountCodeSnapshot: cashAcc.code,
      accountNameSnapshot: cashAcc.name,
      debit: '0.0000',
      credit: netCashOut.toFixed(4),
      memo: `Pembayaran gaji bersih (${params.slip.slipNumber})`,
    });
  }
  if (withheldAndPayable.gt(0)) {
    lines.push({
      id: `${entryId}-c2`,
      journalEntryId: entryId,
      accountId: payableAcc.id,
      accountCodeSnapshot: payableAcc.code,
      accountNameSnapshot: payableAcc.name,
      debit: '0.0000',
      credit: withheldAndPayable.toFixed(4),
      memo: `Titipan iuran BPJS, PPh 21 & potongan ${params.slip.staffName}`,
    });
  }

  // Final balance guard
  const sumD = lines.reduce((acc, l) => acc.plus(new Decimal(l.debit)), new Decimal(0));
  const sumC = lines.reduce((acc, l) => acc.plus(new Decimal(l.credit)), new Decimal(0));
  if (!sumD.equals(sumC)) {
    throw new Error(
      `Jurnal penggajian tidak seimbang: Debit ${sumD.toFixed(4)} != Kredit ${sumC.toFixed(4)}`
    );
  }

  return {
    id: entryId,
    tenantId: params.slip.tenantId,
    entryNumber,
    entryDate: nowIso,
    sourceModule: 'EXPENSE',
    sourceId: params.slip.id,
    description: `Pembayaran Gaji ${params.slip.staffName} (${params.slip.periodMonth}) · ${params.slip.slipNumber}`,
    status: 'POSTED',
    reversedEntryId: null,
    lines,
    createdAt: nowIso,
  };
}

// ============================================================================
// ON-DEVICE FACE BIOMETRIC VECTOR SIMILARITY (PURE MATH, 0 EXTERNAL BLOAT)
// ============================================================================

export function normalizeFaceDescriptor(raw: number[]): number[] {
  if (!raw.length) return [];
  const mean = raw.reduce((s, v) => s + v, 0) / raw.length;
  const centered = raw.map((v) => v - mean);
  const norm = Math.sqrt(centered.reduce((s, v) => s + v * v, 0));
  if (norm < 1e-8) return centered.map(() => 0);
  return centered.map((v) => Number((v / norm).toFixed(5)));
}

export function averageFaceDescriptors(samples: number[][]): number[] {
  if (samples.length === 0) return [];
  const len = samples[0].length;
  if (len === 0) return [];
  const sums = new Array<number>(len).fill(0);
  let validCount = 0;
  for (const s of samples) {
    if (s.length !== len) continue;
    validCount += 1;
    for (let i = 0; i < len; i += 1) {
      sums[i] += s[i];
    }
  }
  if (validCount === 0) return [];
  return normalizeFaceDescriptor(sums.map((v) => v / validCount));
}

/**
 * Returns similarity percentage in [0, 100] mapped from cosine similarity of two unit descriptors.
 */
export function computeFaceDescriptorSimilarityPct(
  enrolledDescriptor: number[],
  probeDescriptor: number[]
): number {
  if (
    !enrolledDescriptor.length ||
    enrolledDescriptor.length !== probeDescriptor.length
  ) {
    return 0;
  }
  const a = normalizeFaceDescriptor(enrolledDescriptor);
  const b = normalizeFaceDescriptor(probeDescriptor);
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
  }
  // Cosine in [-1, 1] -> clamp positive correlation to [0, 100]%
  const clamped = Math.max(0, Math.min(1, (dot + 1) / 2));
  return Math.round(clamped * 100);
}
