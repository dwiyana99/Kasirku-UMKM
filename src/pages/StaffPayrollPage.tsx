import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  Banknote,
  Calculator,
  CheckCircle2,
  Copy,
  FileDown,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ModalShell } from '../components/ui/ModalShell';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { useApp } from '../context/AppContext';
import { useUrlSyncedTab } from '../lib/navigation/url-tab-sync';
import {
  computeLegalBpjsContributions,
  createDefaultStaffCompensation,
  formatCurrentPeriodYm,
} from '../lib/hr/payroll-attendance-engine';
import {
  buildPayrollSlipWhatsappText,
  downloadPayrollSlipPdf,
  formatPeriodMonthId,
} from '../lib/hr/payroll-slip-pdf';
import { safeDecimalInput } from '../lib/hr/hr-csv-export';
import { downloadExcelWorkbook } from '../lib/export/excel-spreadsheet';
import { formatRupiah } from '../lib/pos/checkout-service';
import type {
  BpjsRegistrationStatus,
  PayrollSlip,
  SalaryBasis,
  StaffCompensationProfile,
} from '../types/domain';

type PayrollTab = 'SLIPS' | 'COMPENSATION';

export function StaffPayrollPage() {
  const {
    activeWorkspace,
    session,
    navigate,
    saveStaffCompensationProfile,
    generateOrUpdatePayrollSlip,
    approveAndPayPayrollSlip,
  } = useApp();

  const isStaffReadOnly =
    session.role === 'STAFF' && !(session.staffPermissions ?? []).includes('ACCOUNTING_TAX');
  const staffList = useMemo(
    () => activeWorkspace.staffAccounts ?? [],
    [activeWorkspace.staffAccounts]
  );
  const activeStaffList = useMemo(() => staffList.filter((s) => s.isActive), [staffList]);
  const compensations = useMemo(
    () => activeWorkspace.staffCompensations ?? [],
    [activeWorkspace.staffCompensations]
  );
  const payrollSlips = useMemo(
    () => activeWorkspace.payrollSlips ?? [],
    [activeWorkspace.payrollSlips]
  );

  const [activeTab, setActiveTab] = useUrlSyncedTab<PayrollTab>({
    allowedTabs: ['SLIPS', 'COMPENSATION'],
    defaultTab: 'SLIPS',
    paramKey: 'tab',
  });
  const [periodMonth, setPeriodMonth] = useState<string>(() => formatCurrentPeriodYm());
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Selected staff for Compensation Setup
  const [compStaffId, setCompStaffId] = useState<string>(() => activeStaffList[0]?.id ?? '');
  const [compForm, setCompForm] = useState<StaffCompensationProfile | null>(null);

  // Generate Single Slip Modal (with optional Bonus / Kasbon)
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genStaffId, setGenStaffId] = useState('');
  const [genBonus, setGenBonus] = useState('0');
  const [genCashAdvance, setGenCashAdvance] = useState('0');
  const [genOtherDed, setGenOtherDed] = useState('');
  const [genNotes, setGenNotes] = useState('');

  // Kitir Gaji Preview & Pay Modal
  const [previewSlipId, setPreviewSlipId] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<'CASH' | 'BANK_TRANSFER'>('BANK_TRANSFER');
  const [recordToAccounting, setRecordToAccounting] = useState(true);

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 5500);
  };

  useEffect(() => {
    if (!compStaffId && activeStaffList.length > 0) {
      setCompStaffId(activeStaffList[0].id);
    }
  }, [compStaffId, activeStaffList]);

  useEffect(() => {
    if (!compStaffId) {
      setCompForm(null);
      return;
    }
    const existing = compensations.find((c) => c.staffId === compStaffId);
    setCompForm(
      existing
        ? { ...existing }
        : createDefaultStaffCompensation(activeWorkspace.tenant.id, compStaffId)
    );
  }, [compStaffId, compensations, activeWorkspace.tenant.id]);

  const staffOptions = useMemo(
    () =>
      activeStaffList.map((s) => ({
        value: s.id,
        label: s.fullName,
        sublabel: s.roleTitle,
      })),
    [activeStaffList]
  );

  const periodSlips = useMemo(() => {
    return payrollSlips.filter((s) => {
      if (s.periodMonth !== periodMonth) return false;
      if (isStaffReadOnly && session.staffId && s.staffId !== session.staffId) return false;
      return true;
    });
  }, [payrollSlips, periodMonth, isStaffReadOnly, session.staffId]);

  const previewSlip: PayrollSlip | null = useMemo(
    () => (previewSlipId ? payrollSlips.find((s) => s.id === previewSlipId) ?? null : null),
    [payrollSlips, previewSlipId]
  );

  const periodSummary = useMemo(() => {
    let totalNet = new Decimal(0);
    let totalDeductions = new Decimal(0);
    let totalEmployerBpjs = new Decimal(0);
    let paidCount = 0;

    for (const s of periodSlips) {
      totalNet = totalNet.plus(new Decimal(s.netTakeHomePay || '0'));
      totalDeductions = totalDeductions.plus(new Decimal(s.totalDeductions || '0'));
      totalEmployerBpjs = totalEmployerBpjs.plus(new Decimal(s.totalEmployerObligations || '0'));
      if (s.status === 'PAID') paidCount += 1;
    }

    return {
      totalNet: totalNet.toFixed(4),
      totalDeductions: totalDeductions.toFixed(4),
      totalEmployerBpjs: totalEmployerBpjs.toFixed(4),
      paidCount,
    };
  }, [periodSlips]);

  // Live Preview for Compensation & BPJS form (hardened against malformed / partial user typing)
  const compPreview = useMemo(() => {
    if (!compForm) return null;
    const base = new Decimal(safeDecimalInput(compForm.baseSalary, '0'));
    const fixedAllow = new Decimal(safeDecimalInput(compForm.positionAllowance, '0'));
    const meal = new Decimal(safeDecimalInput(compForm.mealAllowance, '0'));
    const transport = new Decimal(safeDecimalInput(compForm.transportAllowance, '0'));
    const grossEst = base.plus(fixedAllow).plus(meal).plus(transport);
    const sanitizedProfile: StaffCompensationProfile = {
      ...compForm,
      bpjsKesehatanEmployeePct: safeDecimalInput(compForm.bpjsKesehatanEmployeePct, '1'),
      bpjsKesehatanEmployerPct: safeDecimalInput(compForm.bpjsKesehatanEmployerPct, '4'),
      bpjsJhtEmployeePct: safeDecimalInput(compForm.bpjsJhtEmployeePct, '2'),
      bpjsJhtEmployerPct: safeDecimalInput(compForm.bpjsJhtEmployerPct, '3.7'),
      bpjsJpEmployeePct: safeDecimalInput(compForm.bpjsJpEmployeePct, '1'),
      bpjsJpEmployerPct: safeDecimalInput(compForm.bpjsJpEmployerPct, '2'),
      bpjsJkkEmployerPct: safeDecimalInput(compForm.bpjsJkkEmployerPct, '0.24'),
      bpjsJkmEmployerPct: safeDecimalInput(compForm.bpjsJkmEmployerPct, '0.30'),
    };
    const bpjs = computeLegalBpjsContributions({
      fixedWageBase: base.plus(fixedAllow).toFixed(4),
      profile: sanitizedProfile,
    });
    const otherDed = new Decimal(safeDecimalInput(compForm.otherDeductionDefault, '0')).plus(
      new Decimal(safeDecimalInput(compForm.pph21MonthlyAmount, '0'))
    );
    const totalEmpDed = new Decimal(bpjs.totalEmployeeBpjs).plus(otherDed);
    const estTakeHome = Decimal.max(new Decimal(0), grossEst.minus(totalEmpDed));
    return {
      grossEst: grossEst.toFixed(4),
      bpjs,
      totalEmpDed: totalEmpDed.toFixed(4),
      estTakeHome: estTakeHome.toFixed(4),
    };
  }, [compForm]);

  const handleGenerateAllSlips = () => {
    let created = 0;
    let skippedPaid = 0;
    for (const stf of activeStaffList) {
      const res = generateOrUpdatePayrollSlip({
        staffId: stf.id,
        periodMonth,
      });
      if (res.ok) created += 1;
      else skippedPaid += 1;
    }
    flashNotice(
      'success',
      `Berhasil menghitung ${created} kitir gaji untuk periode ${formatPeriodMonthId(periodMonth)}${skippedPaid > 0 ? ` (${skippedPaid} sudah dibayar & terkunci)` : ''}.`
    );
  };

  const handleGenerateSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = genStaffId || activeStaffList[0]?.id;
    if (!targetId) return;
    const res = generateOrUpdatePayrollSlip({
      staffId: targetId,
      periodMonth,
      bonusAmount: new Decimal(safeDecimalInput(genBonus, '0')).toFixed(4),
      cashAdvanceDeduction: new Decimal(safeDecimalInput(genCashAdvance, '0')).toFixed(4),
      extraOtherDeduction:
        genOtherDed.trim() !== ''
          ? new Decimal(safeDecimalInput(genOtherDed, '0')).toFixed(4)
          : undefined,
      notes: genNotes,
    });
    if (!res.ok) {
      flashNotice('error', res.error || 'Gagal menghitung kitir gaji.');
      return;
    }
    setGenModalOpen(false);
    if (res.slip) setPreviewSlipId(res.slip.id);
    flashNotice('success', `Kitir gaji "${res.slip?.staffName}" berhasil dihitung.`);
  };

  const handleSaveCompensation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!compForm) return;
    saveStaffCompensationProfile(compForm.staffId, {
      salaryBasis: compForm.salaryBasis,
      baseSalary: new Decimal(safeDecimalInput(compForm.baseSalary, '0')).toFixed(4),
      mealAllowance: new Decimal(safeDecimalInput(compForm.mealAllowance, '0')).toFixed(4),
      transportAllowance: new Decimal(safeDecimalInput(compForm.transportAllowance, '0')).toFixed(4),
      positionAllowance: new Decimal(safeDecimalInput(compForm.positionAllowance, '0')).toFixed(4),
      overtimeHourlyRate: new Decimal(safeDecimalInput(compForm.overtimeHourlyRate, '0')).toFixed(4),
      latePenaltyPerIncident: new Decimal(safeDecimalInput(compForm.latePenaltyPerIncident, '0')).toFixed(4),
      absentPenaltyPerDay: new Decimal(safeDecimalInput(compForm.absentPenaltyPerDay, '0')).toFixed(4),
      otherDeductionLabel: compForm.otherDeductionLabel?.trim() || '',
      otherDeductionDefault: new Decimal(safeDecimalInput(compForm.otherDeductionDefault, '0')).toFixed(4),
      bpjsKesehatanStatus: compForm.bpjsKesehatanStatus,
      bpjsKesehatanNumber: compForm.bpjsKesehatanNumber?.trim() || '',
      bpjsKesehatanEmployeePct: new Decimal(safeDecimalInput(compForm.bpjsKesehatanEmployeePct, '1')).toFixed(4),
      bpjsKesehatanEmployerPct: new Decimal(safeDecimalInput(compForm.bpjsKesehatanEmployerPct, '4')).toFixed(4),
      bpjsKetenagakerjaanStatus: compForm.bpjsKetenagakerjaanStatus,
      bpjsKetenagakerjaanNumber: compForm.bpjsKetenagakerjaanNumber?.trim() || '',
      bpjsJhtEmployeePct: new Decimal(safeDecimalInput(compForm.bpjsJhtEmployeePct, '2')).toFixed(4),
      bpjsJhtEmployerPct: new Decimal(safeDecimalInput(compForm.bpjsJhtEmployerPct, '3.7')).toFixed(4),
      bpjsJpEnrolled: compForm.bpjsJpEnrolled,
      bpjsJpEmployeePct: new Decimal(safeDecimalInput(compForm.bpjsJpEmployeePct, '1')).toFixed(4),
      bpjsJpEmployerPct: new Decimal(safeDecimalInput(compForm.bpjsJpEmployerPct, '2')).toFixed(4),
      bpjsJkkEmployerPct: new Decimal(safeDecimalInput(compForm.bpjsJkkEmployerPct, '0.24')).toFixed(4),
      bpjsJkmEmployerPct: new Decimal(safeDecimalInput(compForm.bpjsJkmEmployerPct, '0.30')).toFixed(4),
      pph21MonthlyAmount: new Decimal(safeDecimalInput(compForm.pph21MonthlyAmount, '0')).toFixed(4),
      bankAccountName: compForm.bankAccountName?.trim() || '',
      bankAccountNumber: compForm.bankAccountNumber?.trim() || '',
    });
    const stf = staffList.find((s) => s.id === compForm.staffId);
    flashNotice(
      'success',
      `Penetapan gaji, lembur, potongan & status BPJS untuk "${stf?.fullName ?? 'Pegawai'}" berhasil disimpan.`
    );
  };

  const handlePaySlip = (slip: PayrollSlip) => {
    const res = approveAndPayPayrollSlip({
      slipId: slip.id,
      paymentMethod: payMethod,
      recordToAccounting,
    });
    if (!res.ok) {
      flashNotice('error', res.error || 'Gagal menandai gaji dibayar.');
      return;
    }
    flashNotice(
      'success',
      `Gaji "${slip.staffName}" (${slip.slipNumber}) ditandai Dibayar${recordToAccounting ? ' & otomatis tercatat di Pembukuan (Jurnal Seimbang).' : '.'}`
    );
  };

  if (staffList.length === 0) {
    return (
      <AppShell
        title="Gaji, BPJS & Kitir Gaji"
        subtitle="Penetapan gaji, lembur, potongan sah BPJS Kesehatan/Ketenagakerjaan, dan cetak kitir gaji."
      >
        <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-xl p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <UserPlus className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-stone-900">Tambahkan Pegawai Terlebih Dahulu</h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              Menu penetapan gaji, BPJS, dan cetak kitir gaji akan aktif otomatis setelah Anda menambahkan pegawai usaha.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/staff')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            <UserPlus className="w-4 h-4" strokeWidth={1.75} />
            <span>Tambah Pegawai Sekarang</span>
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={isStaffReadOnly ? 'Kitir Gaji Saya' : 'Penggajian, BPJS & Cetak Kitir Gaji'}
      subtitle={
        isStaffReadOnly
          ? 'Lihat dan unduh kitir / slip gaji bulanan Anda.'
          : 'Tetapkan gaji pokok, uang lembur, potongan, status sah BPJS Kesehatan & Ketenagakerjaan, serta cetak kitir gaji.'
      }
      primaryAction={
        !isStaffReadOnly ? (
          <button
            type="button"
            onClick={() => navigate('/hr/attendance')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg whitespace-nowrap"
          >
            <span>Buka Absensi &amp; Lembur</span>
          </button>
        ) : undefined
      }
    >
      <div data-testid="staff-payroll-page" className="space-y-6">
        {notice && (
          <div
            role="status"
            className={`flex items-center gap-2.5 px-4 py-3 text-xs sm:text-sm font-medium rounded-xl border ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
            ) : (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Sub-Tabs */}
        {!isStaffReadOnly && (
          <div
            role="tablist"
            aria-label="Tab Penggajian dan BPJS"
            className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-stone-200 rounded-xl w-fit max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'SLIPS'}
              data-testid="payroll-tab-slips"
              onClick={() => setActiveTab('SLIPS')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
                activeTab === 'SLIPS'
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
              }`}
            >
              <Banknote className="w-4 h-4" strokeWidth={1.75} />
              <span>Daftar Gaji &amp; Cetak Kitir</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'COMPENSATION'}
              data-testid="payroll-tab-comp"
              onClick={() => setActiveTab('COMPENSATION')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
                activeTab === 'COMPENSATION'
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
              <span>Penetapan Gaji, Lembur &amp; Status BPJS</span>
            </button>
          </div>
        )}

        {/* TAB 1: MONTHLY PAYROLL & KITIR GAJI */}
        {(activeTab === 'SLIPS' || isStaffReadOnly) && (
          <div className="space-y-5">
            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Kitir Gaji ({formatPeriodMonthId(periodMonth)})</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
                  {periodSlips.length}
                </p>
                <p className="text-xs text-emerald-700 mt-0.5">{periodSummary.paidCount} sudah dibayar</p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Total Gaji Bersih</p>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {formatRupiah(periodSummary.totalNet)}
                </p>
                <p className="text-xs text-stone-500 mt-0.5">Take-home pay pegawai</p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Total Potongan Sah</p>
                <p className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                  {formatRupiah(periodSummary.totalDeductions)}
                </p>
                <p className="text-xs text-stone-500 mt-0.5">BPJS terdaftar, kasbon &amp; absensi</p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Tanggungan BPJS Usaha</p>
                <p className="text-xl font-bold font-mono tabular-nums text-stone-900 mt-1">
                  {formatRupiah(periodSummary.totalEmployerBpjs)}
                </p>
                <p className="text-xs text-stone-500 mt-0.5">Dibayar usaha (tidak potong gaji)</p>
              </div>
            </div>

            {/* Action Bar STRICTLY ABOVE Table */}
            <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    Daftar Kitir Gaji · {formatPeriodMonthId(periodMonth)}
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Potongan BPJS hanya diterapkan bila status kepesertaan pegawai sudah <span className="font-semibold text-stone-700">Terdaftar Aktif</span>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="month"
                    aria-label="Pilih bulan penggajian"
                    value={periodMonth}
                    onChange={(e) => setPeriodMonth(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-white border border-stone-200 rounded-lg"
                  />
                  {!isStaffReadOnly && (
                    <>
                      <button
                        type="button"
                        data-testid="generate-all-payroll-btn"
                        onClick={handleGenerateAllSlips}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                      >
                        <Calculator className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Hitung Semua Gaji Bulan Ini</span>
                      </button>
                      <button
                        type="button"
                        data-testid="open-single-payroll-btn"
                        onClick={() => {
                          setGenStaffId(activeStaffList[0]?.id ?? '');
                          setGenBonus('0');
                          setGenCashAdvance('0');
                          setGenOtherDed('');
                          setGenNotes('');
                          setGenModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Hitung Per Pegawai (+Bonus/Kasbon)</span>
                      </button>
                      <button
                        type="button"
                        data-testid="export-payroll-excel-btn"
                        disabled={periodSlips.length === 0}
                        onClick={() => {
                          downloadExcelWorkbook(`Rekap-Gaji-BPJS-${periodMonth}.xls`, [
                            {
                              name: 'Rekap Gaji & BPJS',
                              headers: [
                                'No. Kitir',
                                'Nama Pegawai',
                                'Periode',
                                'Hari Hadir',
                                'Lembur (Jam)',
                                'Gaji Bruto (Rp)',
                                'Total Potongan (Rp)',
                                'Gaji Bersih (Rp)',
                                'Status',
                              ],
                              rows: periodSlips.map((slip) => [
                                slip.slipNumber,
                                slip.staffName,
                                formatPeriodMonthId(slip.periodMonth),
                                slip.daysPresent,
                                Number(new Decimal(slip.totalOvertimeHours || '0').toFixed(2)),
                                Number(new Decimal(slip.grossEarnings || '0').toFixed(0)),
                                Number(new Decimal(slip.totalDeductions || '0').toFixed(0)),
                                Number(new Decimal(slip.netTakeHomePay || '0').toFixed(0)),
                                slip.status,
                              ]),
                            },
                          ]);
                          flashNotice(
                            'success',
                            `Rekap gaji & BPJS periode ${formatPeriodMonthId(periodMonth)} diunduh sebagai Excel.`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 disabled:opacity-40 border border-stone-200 rounded-lg whitespace-nowrap"
                      >
                        <FileDown className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                        <span>Ekspor Excel</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50/70 text-[11px] font-semibold text-stone-500">
                      <th className="px-4 py-3">Pegawai &amp; No. Kitir</th>
                      <th className="px-4 py-3">Hadir &amp; Lembur</th>
                      <th className="px-4 py-3">Status BPJS</th>
                      <th className="px-4 py-3 text-right">Bruto</th>
                      <th className="px-4 py-3 text-right">Potongan Sah</th>
                      <th className="px-4 py-3 text-right">Gaji Bersih</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs sm:text-sm">
                    {periodSlips.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center space-y-3">
                          <p className="text-sm text-stone-500">
                            Belum ada kitir gaji untuk periode {formatPeriodMonthId(periodMonth)}.
                          </p>
                          {!isStaffReadOnly && (
                            <button
                              type="button"
                              onClick={handleGenerateAllSlips}
                              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                            >
                              <Calculator className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Hitung Gaji Semua Pegawai Sekarang</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      periodSlips.map((slip) => (
                        <tr key={slip.id} className="hover:bg-stone-50/60">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-stone-900">{slip.staffName}</p>
                            <p className="text-[11px] font-mono text-stone-500">
                              {slip.slipNumber} · {slip.roleTitle}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-xs text-stone-700 whitespace-nowrap">
                            <p>{slip.daysPresent} hr hadir</p>
                            <p className="text-emerald-700">{slip.totalOvertimeHours} jam lembur</p>
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            <p
                              className={
                                slip.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF'
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-stone-500'
                              }
                            >
                              Kes: {slip.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF' ? 'Terdaftar' : 'Belum'}
                            </p>
                            <p
                              className={
                                slip.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF'
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-stone-500'
                              }
                            >
                              TK: {slip.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF' ? 'Terdaftar' : 'Belum'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-800 whitespace-nowrap">
                            {formatRupiah(slip.grossEarnings)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                            -{formatRupiah(slip.totalDeductions)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                            {formatRupiah(slip.netTakeHomePay)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                slip.status === 'PAID' ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {slip.status === 'PAID' ? 'Dibayar' : 'Draft'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                data-testid={`preview-slip-${slip.staffId}`}
                                onClick={() => setPreviewSlipId(slip.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                              >
                                <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Lihat &amp; Cetak Kitir</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: PENETAPAN GAJI, LEMBUR, POTONGAN & STATUS SAH BPJS */}
        {activeTab === 'COMPENSATION' && !isStaffReadOnly && compForm && compPreview && (
          <form onSubmit={handleSaveCompensation} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-5">
              {/* Staff Selector + Base Salary & Allowances */}
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200">
                  <div>
                    <h2 className="text-sm font-bold text-stone-900">
                      Penetapan Gaji Pokok, Tunjangan &amp; Lembur
                    </h2>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Pilih pegawai untuk mengatur gaji, tarif lembur, potongan, dan kepesertaan BPJS.
                    </p>
                  </div>
                  <div className="w-full sm:w-64">
                    <SearchableSelect
                      ariaLabel="Pilih pegawai"
                      value={compStaffId}
                      onChange={setCompStaffId}
                      options={staffOptions}
                      placeholder="Pilih pegawai..."
                      searchPlaceholder="Cari nama pegawai..."
                      allowClear={false}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Skema Gaji
                    </label>
                    <select
                      value={compForm.salaryBasis}
                      onChange={(e) =>
                        setCompForm({ ...compForm, salaryBasis: e.target.value as SalaryBasis })
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-stone-200 rounded-lg"
                    >
                      <option value="MONTHLY">Bulanan Tetap (Per Bulan)</option>
                      <option value="DAILY">Harian (Dikali Jumlah Hari Hadir)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      {compForm.salaryBasis === 'DAILY' ? 'Upah Harian (Rp/hari)' : 'Gaji Pokok Bulanan (Rp)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={new Decimal(compForm.baseSalary || '0').toFixed(0)}
                      onChange={(e) => setCompForm({ ...compForm, baseSalary: e.target.value || '0' })}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Uang Makan (Rp/bulan)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={new Decimal(compForm.mealAllowance || '0').toFixed(0)}
                      onChange={(e) => setCompForm({ ...compForm, mealAllowance: e.target.value || '0' })}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Uang Transport (Rp/bulan)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={new Decimal(compForm.transportAllowance || '0').toFixed(0)}
                      onChange={(e) =>
                        setCompForm({ ...compForm, transportAllowance: e.target.value || '0' })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Tunjangan Jabatan / Tetap (Rp/bulan)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={new Decimal(compForm.positionAllowance || '0').toFixed(0)}
                      onChange={(e) =>
                        setCompForm({ ...compForm, positionAllowance: e.target.value || '0' })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Tarif Uang Lembur (Rp/jam)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={new Decimal(compForm.overtimeHourlyRate || '0').toFixed(0)}
                      onChange={(e) =>
                        setCompForm({ ...compForm, overtimeHourlyRate: e.target.value || '0' })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                </div>
              </section>

              {/* Legal BPJS Kesehatan & BPJS Ketenagakerjaan Status Section */}
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-5">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    Kewajiban BPJS Kesehatan &amp; BPJS Ketenagakerjaan (Status Pemotongan Sah)
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Sesuai aturan ketenagakerjaan, pemotongan iuran BPJS dari gaji pegawai hanya sah jika pegawai sudah resmi berstatus <span className="font-semibold text-stone-800">Terdaftar Aktif</span>.
                  </p>
                </div>

                {/* BPJS Kesehatan */}
                <div className="p-4 rounded-xl border border-stone-200 bg-stone-50/50 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-stone-900">BPJS Kesehatan</h3>
                      <p className="text-xs text-stone-500">
                        Standar Perpres 64/2020: 1% potongan pegawai + 4% tanggungan usaha (batas upah Rp12 juta).
                      </p>
                    </div>
                    <select
                      data-testid="bpjs-kesehatan-status-select"
                      value={compForm.bpjsKesehatanStatus}
                      onChange={(e) =>
                        setCompForm({
                          ...compForm,
                          bpjsKesehatanStatus: e.target.value as BpjsRegistrationStatus,
                        })
                      }
                      className="px-3 py-2 text-xs font-semibold bg-white border border-stone-300 rounded-lg"
                    >
                      <option value="BELUM_TERDAFTAR">Belum Terdaftar (Tidak Dipotong)</option>
                      <option value="TERDAFTAR_AKTIF">Terdaftar Aktif (Pemotongan Sah)</option>
                    </select>
                  </div>

                  {compForm.bpjsKesehatanStatus === 'BELUM_TERDAFTAR' ? (
                    <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                      <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                      <span>
                        Status <strong>Belum Terdaftar</strong>: Sistem otomatis mengunci potongan BPJS Kesehatan sebesar <strong>Rp0</strong> agar tidak terjadi pemotongan gaji yang tidak sah.
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          No. Kartu BPJS (Opsional)
                        </label>
                        <input
                          type="text"
                          value={compForm.bpjsKesehatanNumber ?? ''}
                          onChange={(e) =>
                            setCompForm({ ...compForm, bpjsKesehatanNumber: e.target.value })
                          }
                          placeholder="0001234567890"
                          className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Potongan Pegawai (%)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={5}
                          value={new Decimal(compForm.bpjsKesehatanEmployeePct || '1').toString()}
                          onChange={(e) =>
                            setCompForm({
                              ...compForm,
                              bpjsKesehatanEmployeePct: e.target.value || '0',
                            })
                          }
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-stone-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          Tanggungan Usaha (%)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={10}
                          value={new Decimal(compForm.bpjsKesehatanEmployerPct || '4').toString()}
                          onChange={(e) =>
                            setCompForm({
                              ...compForm,
                              bpjsKesehatanEmployerPct: e.target.value || '0',
                            })
                          }
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-stone-200 rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* BPJS Ketenagakerjaan */}
                <div className="p-4 rounded-xl border border-stone-200 bg-stone-50/50 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-stone-900">BPJS Ketenagakerjaan</h3>
                      <p className="text-xs text-stone-500">
                        JHT (2% pegawai / 3,7% usaha), JKK+JKM (0,54% tanggungan penuh usaha), dan JP opsional (1% / 2%).
                      </p>
                    </div>
                    <select
                      data-testid="bpjs-tk-status-select"
                      value={compForm.bpjsKetenagakerjaanStatus}
                      onChange={(e) =>
                        setCompForm({
                          ...compForm,
                          bpjsKetenagakerjaanStatus: e.target.value as BpjsRegistrationStatus,
                        })
                      }
                      className="px-3 py-2 text-xs font-semibold bg-white border border-stone-300 rounded-lg"
                    >
                      <option value="BELUM_TERDAFTAR">Belum Terdaftar (Tidak Dipotong)</option>
                      <option value="TERDAFTAR_AKTIF">Terdaftar Aktif (Pemotongan Sah)</option>
                    </select>
                  </div>

                  {compForm.bpjsKetenagakerjaanStatus === 'BELUM_TERDAFTAR' ? (
                    <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                      <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                      <span>
                        Status <strong>Belum Terdaftar</strong>: Iuran JHT/JP otomatis <strong>Rp0</strong> dan tidak akan memotong gaji pegawai sampai kepesertaan didaftarkan.
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-stone-700 mb-1">
                            No. KPJ (Opsional)
                          </label>
                          <input
                            type="text"
                            value={compForm.bpjsKetenagakerjaanNumber ?? ''}
                            onChange={(e) =>
                              setCompForm({
                                ...compForm,
                                bpjsKetenagakerjaanNumber: e.target.value,
                              })
                            }
                            placeholder="KPJ-1234567890"
                            className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-stone-700 mb-1">
                            JHT Pegawai (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={10}
                            value={new Decimal(compForm.bpjsJhtEmployeePct || '2').toString()}
                            onChange={(e) =>
                              setCompForm({
                                ...compForm,
                                bpjsJhtEmployeePct: e.target.value || '0',
                              })
                            }
                            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-stone-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-stone-700 mb-1">
                            JHT Usaha (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={10}
                            value={new Decimal(compForm.bpjsJhtEmployerPct || '3.7').toString()}
                            onChange={(e) =>
                              setCompForm({
                                ...compForm,
                                bpjsJhtEmployerPct: e.target.value || '0',
                              })
                            }
                            className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-stone-200 rounded-lg"
                          />
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={compForm.bpjsJpEnrolled}
                          onChange={(e) =>
                            setCompForm({ ...compForm, bpjsJpEnrolled: e.target.checked })
                          }
                          className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
                        />
                        <span>
                          Ikut Program <strong>Jaminan Pensiun (JP)</strong> (1% pegawai &amp; 2% usaha, opsional untuk UMKM skala mikro/kecil)
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              </section>

              {/* Deductions & Other Obligations */}
              <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-stone-900">
                  Potongan Kehadiran, Kewajiban Lain &amp; Rekening Gaji
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Potongan Terlambat (Rp / kejadian)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={new Decimal(compForm.latePenaltyPerIncident || '0').toFixed(0)}
                      onChange={(e) =>
                        setCompForm({ ...compForm, latePenaltyPerIncident: e.target.value || '0' })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Potongan Alpa Tanpa Kabar (Rp / hari)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={new Decimal(compForm.absentPenaltyPerDay || '0').toFixed(0)}
                      onChange={(e) =>
                        setCompForm({ ...compForm, absentPenaltyPerDay: e.target.value || '0' })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Nama Potongan Rutin Lain (Opsional)
                    </label>
                    <input
                      type="text"
                      value={compForm.otherDeductionLabel ?? ''}
                      onChange={(e) =>
                        setCompForm({ ...compForm, otherDeductionLabel: e.target.value })
                      }
                      placeholder="Mis. Iuran Koperasi / Cicilan Seragam"
                      className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Nominal Potongan Rutin Lain (Rp/bulan)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={new Decimal(compForm.otherDeductionDefault || '0').toFixed(0)}
                      onChange={(e) =>
                        setCompForm({ ...compForm, otherDeductionDefault: e.target.value || '0' })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      PPh 21 Bulanan (Rp · 0 jika di bawah PTKP)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={new Decimal(compForm.pph21MonthlyAmount || '0').toFixed(0)}
                      onChange={(e) =>
                        setCompForm({ ...compForm, pph21MonthlyAmount: e.target.value || '0' })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      No. Rekening / Bank Pegawai (Opsional)
                    </label>
                    <input
                      type="text"
                      value={compForm.bankAccountNumber ?? ''}
                      onChange={(e) =>
                        setCompForm({ ...compForm, bankAccountNumber: e.target.value })
                      }
                      placeholder="Mis. BCA 1234567890"
                      className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Right Sticky Simulation Preview */}
            <aside className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-6">
              <div>
                <h3 className="text-sm font-bold text-stone-900">Ringkasan Estimasi Gaji Bulanan</h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Di luar uang lembur &amp; bonus bulanan.
                </p>
              </div>
              <div className="space-y-2 text-xs border-y border-stone-200 py-3">
                <div className="flex justify-between">
                  <span className="text-stone-600">Total Penerimaan Tetap</span>
                  <span className="font-mono tabular-nums font-semibold text-stone-900">
                    {formatRupiah(compPreview.grossEst)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600">
                    BPJS Kesehatan ({compPreview.bpjs.bpjsKesehatanLegal ? 'Aktif' : 'Belum'})
                  </span>
                  <span className="font-mono tabular-nums text-amber-700">
                    -{formatRupiah(compPreview.bpjs.bpjsKesehatanEmployee)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600">
                    BPJS TK JHT/JP ({compPreview.bpjs.bpjsKetenagakerjaanLegal ? 'Aktif' : 'Belum'})
                  </span>
                  <span className="font-mono tabular-nums text-amber-700">
                    -
                    {formatRupiah(
                      new Decimal(compPreview.bpjs.bpjsJhtEmployee)
                        .plus(new Decimal(compPreview.bpjs.bpjsJpEmployee))
                        .toFixed(4)
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600">Potongan Lain &amp; PPh 21</span>
                  <span className="font-mono tabular-nums text-amber-700">
                    -
                    {formatRupiah(
                      new Decimal(compForm.otherDeductionDefault || '0')
                        .plus(new Decimal(compForm.pph21MonthlyAmount || '0'))
                        .toFixed(4)
                    )}
                  </span>
                </div>
              </div>

              <div className="flex items-baseline justify-between">
                <span className="text-xs font-bold text-stone-800">Estimasi Gaji Bersih</span>
                <span className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                  {formatRupiah(compPreview.estTakeHome)}
                </span>
              </div>

              <div className="p-3 bg-stone-50 border border-stone-200 rounded-lg text-xs space-y-1">
                <div className="flex justify-between text-stone-600">
                  <span>Tanggungan BPJS Usaha</span>
                  <span className="font-mono tabular-nums font-semibold text-stone-900">
                    {formatRupiah(compPreview.bpjs.totalEmployerBpjs)}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500">
                  Iuran perusahaan (BPJS Kes 4% + JHT 3,7% + JKK/JKM 0,54%) dicatat sebagai beban usaha, bukan potongan gaji pegawai.
                </p>
              </div>

              <button
                type="submit"
                data-testid="save-compensation-btn"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                <span>Simpan Penetapan Gaji &amp; BPJS</span>
              </button>
            </aside>
          </form>
        )}
      </div>

      {/* Generate Single Employee Slip with Optional Bonus / Kasbon Modal */}
      <ModalShell
        open={genModalOpen}
        onClose={() => setGenModalOpen(false)}
        headerId="gen-slip-header"
        title="Hitung Kitir Gaji Per Pegawai"
        subtitle={`Periode ${formatPeriodMonthId(periodMonth)} · Tambahkan bonus/insentif atau potongan kasbon bila ada.`}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleGenerateSingleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Pilih Pegawai *
            </label>
            <SearchableSelect
              ariaLabel="Pilih pegawai"
              value={genStaffId}
              onChange={setGenStaffId}
              options={staffOptions}
              placeholder="Pilih pegawai..."
              searchPlaceholder="Cari nama pegawai..."
              allowClear={false}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Bonus / Insentif Bulan Ini (Rp)
              </label>
              <input
                type="number"
                min={0}
                step={5000}
                value={genBonus}
                onChange={(e) => setGenBonus(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Potongan Kasbon / Pinjaman (Rp)
              </label>
              <input
                type="number"
                min={0}
                step={5000}
                value={genCashAdvance}
                onChange={(e) => setGenCashAdvance(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Potongan Lain Khusus Bulan Ini (Opsional · Rp)
            </label>
            <input
              type="number"
              min={0}
              step={5000}
              value={genOtherDed}
              onChange={(e) => setGenOtherDed(e.target.value)}
              placeholder="Kosongkan untuk pakai nominal default profil"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Catatan pada Kitir Gaji (Opsional)
            </label>
            <input
              type="text"
              value={genNotes}
              onChange={(e) => setGenNotes(e.target.value)}
              placeholder="Mis. Terima kasih atas target penjualan bulan ini"
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
            />
          </div>
          <div className="pt-3 border-t border-stone-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setGenModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Hitung &amp; Lihat Kitir Gaji
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Kitir Gaji Preview, Print/PDF & Pay Modal */}
      <ModalShell
        open={Boolean(previewSlip)}
        onClose={() => setPreviewSlipId(null)}
        headerId="kitir-preview-header"
        title={previewSlip ? `Kitir Gaji · ${previewSlip.staffName}` : 'Kitir Gaji'}
        subtitle={
          previewSlip
            ? `${previewSlip.slipNumber} · Periode ${formatPeriodMonthId(previewSlip.periodMonth)}`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {previewSlip && (
          <div className="p-5 sm:p-6 space-y-5">
            {/* Printable Kitir Gaji Sheet */}
            <div
              data-testid="kitir-gaji-sheet"
              className="border border-stone-200 rounded-xl p-5 bg-white space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-stone-200">
                <div>
                  <h3 className="text-base font-bold text-stone-900">
                    {activeWorkspace.tenant.name}
                  </h3>
                  <p className="text-xs text-stone-500">
                    {activeWorkspace.tenant.address || 'Indonesia'}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-bold text-emerald-700">KITIR / SLIP GAJI PEGAWAI</p>
                  <p className="text-xs font-mono text-stone-600">
                    {previewSlip.slipNumber} · {formatPeriodMonthId(previewSlip.periodMonth)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-stone-50 border border-stone-200 rounded-lg p-3.5">
                <div className="space-y-1">
                  <p>
                    <span className="text-stone-500">Nama:</span>{' '}
                    <strong className="text-stone-900">{previewSlip.staffName}</strong>
                  </p>
                  <p>
                    <span className="text-stone-500">Jabatan:</span>{' '}
                    <span className="text-stone-800">{previewSlip.roleTitle}</span>
                  </p>
                  <p>
                    <span className="text-stone-500">Kehadiran:</span>{' '}
                    <span className="font-mono tabular-nums text-stone-800">
                      {previewSlip.daysPresent}h Hadir · {previewSlip.daysLate}x Telat ·{' '}
                      {previewSlip.totalOvertimeHours}j Lembur
                    </span>
                  </p>
                </div>
                <div className="space-y-1">
                  <p>
                    <span className="text-stone-500">BPJS Kesehatan:</span>{' '}
                    <strong
                      className={
                        previewSlip.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF'
                          ? 'text-emerald-700'
                          : 'text-stone-600'
                      }
                    >
                      {previewSlip.bpjsKesehatanStatus === 'TERDAFTAR_AKTIF'
                        ? 'Terdaftar Aktif'
                        : 'Belum Terdaftar (Rp0)'}
                    </strong>
                  </p>
                  <p>
                    <span className="text-stone-500">BPJS Ketenagakerjaan:</span>{' '}
                    <strong
                      className={
                        previewSlip.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF'
                          ? 'text-emerald-700'
                          : 'text-stone-600'
                      }
                    >
                      {previewSlip.bpjsKetenagakerjaanStatus === 'TERDAFTAR_AKTIF'
                        ? 'Terdaftar Aktif'
                        : 'Belum Terdaftar (Rp0)'}
                    </strong>
                  </p>
                  <p>
                    <span className="text-stone-500">Status Pembayaran:</span>{' '}
                    <strong
                      className={
                        previewSlip.status === 'PAID' ? 'text-emerald-700' : 'text-amber-700'
                      }
                    >
                      {previewSlip.status === 'PAID' ? 'Sudah Dibayar' : 'Draft'}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                {/* Penerimaan */}
                <div className="space-y-2">
                  <p className="font-bold text-emerald-800 pb-1 border-b border-stone-200">
                    A. Penerimaan
                  </p>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Gaji Pokok</span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatRupiah(previewSlip.baseSalary)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Uang Makan</span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatRupiah(previewSlip.mealAllowance)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Uang Transport</span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatRupiah(previewSlip.transportAllowance)}
                    </span>
                  </div>
                  {new Decimal(previewSlip.positionAllowance).gt(0) && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">Tunjangan Jabatan</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupiah(previewSlip.positionAllowance)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-stone-600">
                      Uang Lembur ({previewSlip.totalOvertimeHours} jam)
                    </span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatRupiah(previewSlip.overtimePay)}
                    </span>
                  </div>
                  {new Decimal(previewSlip.bonusAmount).gt(0) && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">Bonus / Insentif</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupiah(previewSlip.bonusAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-stone-200 font-bold text-stone-900">
                    <span>Total Bruto</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(previewSlip.grossEarnings)}
                    </span>
                  </div>
                </div>

                {/* Potongan Sah */}
                <div className="space-y-2">
                  <p className="font-bold text-amber-800 pb-1 border-b border-stone-200">
                    B. Potongan Sah
                  </p>
                  <div className="flex justify-between">
                    <span className="text-stone-600">BPJS Kesehatan Pegawai</span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatRupiah(previewSlip.bpjsKesehatanEmployee)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">BPJS TK (JHT Pegawai)</span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatRupiah(previewSlip.bpjsJhtEmployee)}
                    </span>
                  </div>
                  {new Decimal(previewSlip.bpjsJpEmployee).gt(0) && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">BPJS TK (JP Pegawai)</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupiah(previewSlip.bpjsJpEmployee)}
                      </span>
                    </div>
                  )}
                  {new Decimal(previewSlip.lateDeduction).gt(0) && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">Potongan Terlambat</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupiah(previewSlip.lateDeduction)}
                      </span>
                    </div>
                  )}
                  {new Decimal(previewSlip.absentDeduction).gt(0) && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">Potongan Alpa</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupiah(previewSlip.absentDeduction)}
                      </span>
                    </div>
                  )}
                  {new Decimal(previewSlip.cashAdvanceDeduction).gt(0) && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">Potongan Kasbon</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupiah(previewSlip.cashAdvanceDeduction)}
                      </span>
                    </div>
                  )}
                  {new Decimal(previewSlip.otherDeduction).gt(0) && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">
                        {previewSlip.otherDeductionLabel || 'Potongan Lainnya'}
                      </span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupiah(previewSlip.otherDeduction)}
                      </span>
                    </div>
                  )}
                  {new Decimal(previewSlip.pph21Deduction).gt(0) && (
                    <div className="flex justify-between">
                      <span className="text-stone-600">PPh 21</span>
                      <span className="font-mono tabular-nums text-stone-900">
                        {formatRupiah(previewSlip.pph21Deduction)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-stone-200 font-bold text-amber-800">
                    <span>Total Potongan</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(previewSlip.totalDeductions)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Net Take-Home Pay Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4 rounded-lg bg-emerald-50 border border-emerald-200">
                <div>
                  <p className="text-xs font-bold text-stone-900">
                    GAJI BERSIH DITERIMA (TAKE-HOME PAY)
                  </p>
                  <p className="text-[11px] text-stone-600">
                    Tanggungan BPJS perusahaan: {formatRupiah(previewSlip.totalEmployerObligations)} (tidak mengurangi gaji bersih)
                  </p>
                </div>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                  {formatRupiah(previewSlip.netTakeHomePay)}
                </p>
              </div>
            </div>

            {/* Owner Approve & Pay Bar (when still DRAFT) */}
            {!isStaffReadOnly && previewSlip.status !== 'PAID' && (
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl space-y-3">
                <p className="text-xs font-bold text-stone-900">
                  Konfirmasi Pembayaran Gaji &amp; Catat ke Pembukuan
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as 'CASH' | 'BANK_TRANSFER')}
                    className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                  >
                    <option value="BANK_TRANSFER">Transfer Bank / Rekening Usaha</option>
                    <option value="CASH">Kas Tunai Laci</option>
                  </select>
                  <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordToAccounting}
                      onChange={(e) => setRecordToAccounting(e.target.checked)}
                      className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>Catat otomatis di Biaya &amp; Jurnal Pembukuan</span>
                  </label>
                  <button
                    type="button"
                    data-testid="confirm-pay-slip-btn"
                    onClick={() => handlePaySlip(previewSlip)}
                    className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Tandai Dibayar</span>
                  </button>
                </div>
              </div>
            )}

            {/* Print & Export Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="download-kitir-a4-btn"
                  onClick={() =>
                    downloadPayrollSlipPdf({
                      slip: previewSlip,
                      tenant: activeWorkspace.tenant,
                      paperSize: 'A4',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Cetak / Unduh PDF Kitir (A4)</span>
                </button>
                <button
                  type="button"
                  data-testid="download-kitir-80mm-btn"
                  onClick={() =>
                    downloadPayrollSlipPdf({
                      slip: previewSlip,
                      tenant: activeWorkspace.tenant,
                      paperSize: 'THERMAL_80MM',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Cetak Struk Gaji (80mm)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const txt = buildPayrollSlipWhatsappText(
                      previewSlip,
                      activeWorkspace.tenant.name
                    );
                    navigator.clipboard?.writeText(txt).catch(() => {});
                    flashNotice('success', 'Ringkasan kitir gaji disalin, siap dikirim via WhatsApp.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Salin ke WA</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSlipId(null)}
                className="px-3.5 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </ModalShell>
    </AppShell>
  );
}
