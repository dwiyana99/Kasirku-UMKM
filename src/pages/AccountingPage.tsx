import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  RotateCcw,
  Plus,
  CheckCircle2,
  Calculator,
  BookOpen,
  Receipt,
  Building,
  Building2,
  FileDown,
  FileSpreadsheet,
  Landmark,
  MessageCircle,
  Share2,
  Search,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { BranchPnlComparisonPanel } from '../components/accounting/BranchPnlComparisonPanel';
import { PeriodLockPanel } from '../components/accounting/PeriodLockPanel';
import { ProfitLossTrendChart } from '../components/accounting/ProfitLossTrendChart';
import { QrisBankReconciliationPanel } from '../components/accounting/QrisBankReconciliationPanel';
import { Tier1SimpleFinancialReport } from '../components/accounting/Tier1SimpleFinancialReport';
import { ModalShell } from '../components/ui/ModalShell';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { WaDocShareModal } from '../components/whatsapp/WaDocShareModal';
import { useApp } from '../context/AppContext';
import {
  computeCashReconciliationBreakdown,
  generateThreeTierFinancialReport,
  type CashReconciliationBreakdown,
} from '../lib/accounting/journal-engine';
import { computeMonthlyBranchPnlComparison } from '../lib/accounting/reconciliation-and-branch-pnl';
import { downloadExcelWorkbook } from '../lib/export/excel-spreadsheet';
import { calculateWithholdingTax } from '../lib/tax/indonesia-tax-engine';
import { formatRupiah } from '../lib/pos/checkout-service';
import {
  buildStructuredReportPdfDoc,
  deliverPdfDocument,
  slugifyPdfFilenamePart,
} from '../lib/pdf/pdf-share-service';
import { buildFinancialReportPublicDocPayload } from '../lib/whatsapp/doc-payload-builders';
import {
  formatFinancialReportWaMessage,
  type PublicShareDocumentPayload,
} from '../lib/whatsapp/shareable-wa-doc';
import { useUrlSyncedTab } from '../lib/navigation/url-tab-sync';
import type { WithholdingTaxType } from '../types/domain';

type AccountingTab = 'REPORTS' | 'RECON' | 'BRANCH_PNL' | 'JOURNALS' | 'EXPENSES' | 'ASSETS';
const ACCOUNTING_TABS: readonly AccountingTab[] = [
  'REPORTS',
  'RECON',
  'BRANCH_PNL',
  'JOURNALS',
  'EXPENSES',
  'ASSETS',
];
type ReportTier = 'TIER_1' | 'TIER_2' | 'TIER_3';

export function AccountingPage({
  initialTab,
  initialTier,
  headerTitle,
  headerSubtitle,
}: {
  initialTab?: AccountingTab;
  initialTier?: ReportTier;
  headerTitle?: string;
  headerSubtitle?: string;
} = {}) {
  const {
    activeWorkspace,
    navigate,
    recordOperationalExpense,
    runMonthlyDepreciation,
    reverseJournal,
    addFixedAsset,
    hasAddOn,
    isQrisFrozen,
  } = useApp();

  const hasAccountingPro = hasAddOn('ADDON_ACCOUNTING_PRO');
  const hasMultipleBranches = (activeWorkspace.branches ?? []).length > 1;

  const [tab, setTab] = useUrlSyncedTab<AccountingTab>({
    allowedTabs: ACCOUNTING_TABS,
    defaultTab: initialTab ?? 'REPORTS',
    paramKey: 'tab',
  });
  const [tier, setTier] = useState<ReportTier>(
    initialTier ?? (hasAccountingPro ? 'TIER_2' : 'TIER_1')
  );

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab, setTab]);

  useEffect(() => {
    if (initialTier) setTier(initialTier);
  }, [initialTier]);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [journalSearch, setJournalSearch] = useState('');
  const [journalAccountFilter, setJournalAccountFilter] = useState('');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [waReportShare, setWaReportShare] = useState<{
    title: string;
    periodLabel: string;
    highlights: string[];
    payload: PublicShareDocumentPayload;
  } | null>(null);

  // Operational Expense Form State
  const expenseAccounts = activeWorkspace.accounts.filter(
    (a) => a.category === 'EXPENSE' && a.code.startsWith('6')
  );
  const paymentAccounts = activeWorkspace.accounts.filter(
    (a) => a.code === '1101' || a.code === '1102'
  );
  const [expAccountId, setExpAccountId] = useState(expenseAccounts[0]?.id ?? '');
  const [payAccountId, setPayAccountId] = useState(paymentAccounts[0]?.id ?? '');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expWhtType, setExpWhtType] = useState<WithholdingTaxType>('NONE');
  const [expCustomAttrs, setExpCustomAttrs] = useState<Record<string, string>>({});

  // Fixed Asset Form State
  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetDate, setAssetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [assetCost, setAssetCost] = useState('');
  const [assetSalvage, setAssetSalvage] = useState('0');
  const [assetLife, setAssetLife] = useState('48');

  const filteredJournalEntries = useMemo(() => {
    const q = journalSearch.trim().toLowerCase();
    return activeWorkspace.journalEntries.filter((je) => {
      if (journalAccountFilter) {
        const hasAcc = je.lines.some((l) => l.accountCodeSnapshot === journalAccountFilter);
        if (!hasAcc) return false;
      }
      if (!q) return true;
      return (
        je.entryNumber.toLowerCase().includes(q) ||
        je.description.toLowerCase().includes(q) ||
        je.lines.some(
          (l) =>
            l.accountNameSnapshot.toLowerCase().includes(q) ||
            l.accountCodeSnapshot.toLowerCase().includes(q)
        )
      );
    });
  }, [activeWorkspace.journalEntries, journalSearch, journalAccountFilter]);

  const report = useMemo(
    () =>
      generateThreeTierFinancialReport(
        activeWorkspace.accounts,
        activeWorkspace.journalEntries,
        activeWorkspace.orders,
        activeWorkspace.expenses,
        activeWorkspace.fixedAssets
      ),
    [activeWorkspace]
  );

  const cashRecon = useMemo(
    () => computeCashReconciliationBreakdown(activeWorkspace.journalEntries),
    [activeWorkspace.journalEntries]
  );

  const whtPreview = useMemo(
    () => calculateWithholdingTax(expAmount || '0', expWhtType),
    [expAmount, expWhtType]
  );

  const expenseCustomFields = activeWorkspace.customFields.filter(
    (f) => f.targetEntity === 'expenses'
  );

  const showNotice = (msg: string) => {
    setBannerMsg(msg);
    window.setTimeout(() => setBannerMsg(null), 5000);
  };

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expDesc.trim() || !expAmount || Number(expAmount) <= 0) return;
    const chosenExpAcc = expenseAccounts.find((a) => a.id === expAccountId) ?? expenseAccounts[0];
    const chosenPayAcc = paymentAccounts.find((a) => a.id === payAccountId) ?? paymentAccounts[0];
    if (!chosenExpAcc || !chosenPayAcc) return;

    try {
      recordOperationalExpense({
        expenseAccountId: chosenExpAcc.id,
        paymentAccountId: chosenPayAcc.id,
        expenseDate: expDate,
        description: expDesc,
        amount: expAmount,
        withholdingTaxType: expWhtType,
        customAttributes: expCustomAttrs,
      });
      setExpDesc('');
      setExpAmount('');
      setExpWhtType('NONE');
      setExpCustomAttrs({});
      setExpenseModalOpen(false);
      showNotice('Biaya usaha berhasil dicatat dan langsung masuk ke laporan serta jurnal otomatis.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Periode pembukuan bulan tersebut sudah dikunci.'
      );
    }
  };

  const handleAssetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetCode.trim() || !assetName.trim() || !assetCost || Number(assetCost) <= 0) return;
    addFixedAsset({
      assetCode: assetCode.trim().toUpperCase(),
      name: assetName.trim(),
      acquisitionDate: assetDate,
      acquisitionCost: new Decimal(assetCost).toFixed(4),
      salvageValue: new Decimal(assetSalvage || '0').toFixed(4),
      usefulLifeMonths: Math.max(1, parseInt(assetLife, 10) || 48),
      depreciationMethod: 'STRAIGHT_LINE',
    });
    setAssetCode('');
    setAssetName('');
    setAssetCost('');
    setAssetModalOpen(false);
    showNotice('Aset tetap baru berhasil didaftarkan ke daftar aset usaha.');
  };

  const handleBatchDepreciation = () => {
    const res = runMonthlyDepreciation();
    if (new Decimal(res.totalDepreciation).gt(0)) {
      showNotice(
        `Penyusutan garis lurus berhasil diposting untuk ${res.count} aset aktif senilai ${formatRupiah(res.totalDepreciation)}.`
      );
    } else {
      showNotice('Semua aset tetap sudah tersusutkan penuh.');
    }
  };

  const handleDeliverAccountingPdf = async (mode: 'download' | 'share_wa') => {
    const isTier3 = tier === 'TIER_3';
    const doc = buildStructuredReportPdfDoc({
      tenantName: activeWorkspace.tenant.name,
      reportTitle: isTier3
        ? 'Laporan Keuangan Lengkap & Rasio'
        : 'Laporan Posisi Keuangan & Laba Rugi',
      periodLabel: new Date().toLocaleDateString('id-ID', {
        month: 'long',
        year: 'numeric',
      }),
      kpis: [
        { label: 'Total Aset', value: formatRupiah(report.tier2.totalAssets) },
        { label: 'Total Kewajiban', value: formatRupiah(report.tier2.totalLiabilities) },
        { label: 'Total Modal', value: formatRupiah(report.tier2.totalEquity) },
        { label: 'Untung Bersih', value: formatRupiah(report.tier1.netProfit) },
      ],
      sections: [
        {
          title: 'Ringkasan Aset',
          rows: [
            ...report.tier2.assets.map((row) => ({
              label: `${row.code} · ${row.name}`,
              value: formatRupiah(row.amount),
            })),
            {
              label: 'Total Aset',
              value: formatRupiah(report.tier2.totalAssets),
              bold: true,
            },
          ],
        },
        {
          title: 'Ringkasan Kewajiban & Modal',
          rows: [
            ...report.tier2.liabilities.map((row) => ({
              label: `${row.code} · ${row.name}`,
              value: formatRupiah(row.amount),
            })),
            ...report.tier2.equity.map((row) => ({
              label: `${row.code} · ${row.name}`,
              value: formatRupiah(row.amount),
            })),
            {
              label: 'Total Kewajiban + Modal',
              value: formatRupiah(
                new Decimal(report.tier2.totalLiabilities || '0').plus(
                  new Decimal(report.tier2.totalEquity || '0')
                ).toFixed(4)
              ),
              bold: true,
            },
          ],
        },
        {
          title: 'Ringkasan Laba Rugi',
          rows: [
            { label: 'Penjualan Kotor', value: formatRupiah(report.tier1.grossSales) },
            { label: 'Modal Barang', value: `-${formatRupiah(report.tier1.totalHpp)}` },
            { label: 'Untung Bersih', value: formatRupiah(report.tier1.netProfit), bold: true, tone: 'positive' },
          ],
        },
      ],
    });
    const fileName = `Laporan-Keuangan-${slugifyPdfFilenamePart(activeWorkspace.tenant.name)}-${new Date().toISOString().slice(0, 10)}.pdf`;
    const shareText = `Laporan Keuangan ${activeWorkspace.tenant.name}: Total Aset ${formatRupiah(report.tier2.totalAssets)}, Untung Bersih ${formatRupiah(report.tier1.netProfit)}.`;
    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Laporan Keuangan ${activeWorkspace.tenant.name}`,
      shareText,
      customerWhatsapp: activeWorkspace.tenant.settings?.businessWhatsappNumber || undefined,
      mode,
    });
    showNotice(res.message);
  };

  const handleDownloadAccountingExcel = () => {
    const branchPnl = computeMonthlyBranchPnlComparison({
      branches: activeWorkspace.branches ?? [],
      orders: activeWorkspace.orders,
      expenses: activeWorkspace.expenses,
      periodMonth: '',
      fallbackBranchName: activeWorkspace.tenant.name,
    });
    const today = new Date().toISOString().slice(0, 10);
    const filename = `Laporan-Keuangan-${slugifyPdfFilenamePart(activeWorkspace.tenant.name)}-${today}.xls`;

    downloadExcelWorkbook(filename, [
      {
        name: 'Laba Rugi',
        headers: ['Kode', 'Pos Laba Rugi', 'Nominal (Rp)'],
        rows: [
          ...report.tier2.revenues.map((r) => [r.code, r.name, Number(new Decimal(r.amount).toFixed(0))]),
          ['', 'TOTAL PENDAPATAN', Number(new Decimal(report.tier2.totalRevenue).toFixed(0))],
          ...report.tier2.cogs.map((r) => [r.code, r.name, -Number(new Decimal(r.amount).toFixed(0))]),
          ...report.tier2.expenses.map((r) => [r.code, r.name, -Number(new Decimal(r.amount).toFixed(0))]),
          ['', 'LABA BERSIH', Number(new Decimal(report.tier1.netProfit).toFixed(0))],
        ],
      },
      {
        name: 'Neraca',
        headers: ['Kelompok', 'Kode', 'Nama Akun', 'Saldo (Rp)'],
        rows: [
          ...report.tier2.assets.map((r) => ['Aset', r.code, r.name, Number(new Decimal(r.amount).toFixed(0))]),
          ['Aset', '', 'TOTAL ASET', Number(new Decimal(report.tier2.totalAssets).toFixed(0))],
          ...report.tier2.liabilities.map((r) => ['Liabilitas', r.code, r.name, Number(new Decimal(r.amount).toFixed(0))]),
          ['Liabilitas', '', 'TOTAL LIABILITAS', Number(new Decimal(report.tier2.totalLiabilities).toFixed(0))],
          ...report.tier2.equity.map((r) => ['Ekuitas', r.code, r.name, Number(new Decimal(r.amount).toFixed(0))]),
          ['Ekuitas', '', 'TOTAL EKUITAS', Number(new Decimal(report.tier2.totalEquity).toFixed(0))],
        ],
      },
      {
        name: 'Arus Kas',
        headers: ['Aktivitas Arus Kas', 'Nominal (Rp)'],
        rows: [
          ['Kas Masuk Penjualan & Sewa', Number(new Decimal(cashRecon.salesAndRentCashIn).toFixed(0))],
          ['Kas Masuk Modal / Deposit', Number(new Decimal(cashRecon.depositCashIn).toFixed(0))],
          ['Kas Masuk Lainnya', Number(new Decimal(cashRecon.otherCashIn).toFixed(0))],
          ['Kas Keluar Biaya Operasional', -Number(new Decimal(cashRecon.expenseCashOut).toFixed(0))],
          ['Kas Keluar Kulakan & Hutang', -Number(new Decimal(cashRecon.purchaseAndDebtCashOut).toFixed(0))],
          ['Saldo Kas & Bank Saat Ini', Number(new Decimal(cashRecon.endingCashTotal).toFixed(0))],
        ],
      },
      {
        name: 'Jurnal Umum',
        headers: ['No. Jurnal', 'Tanggal', 'Keterangan', 'Akun', 'Debit (Rp)', 'Kredit (Rp)'],
        rows: activeWorkspace.journalEntries.slice(0, 150).flatMap((je) =>
          je.lines.map((line) => [
            je.entryNumber,
            je.entryDate,
            je.description,
            `${line.accountCodeSnapshot} - ${line.accountNameSnapshot}`,
            Number(new Decimal(line.debit || '0').toFixed(0)),
            Number(new Decimal(line.credit || '0').toFixed(0)),
          ])
        ),
      },
      {
        name: 'Perbandingan Cabang',
        headers: ['Cabang', 'Trx', 'Omzet (Rp)', 'HPP (Rp)', 'Biaya (Rp)', 'Laba Bersih (Rp)', 'Margin'],
        rows: branchPnl.rows.map((r) => [
          r.branchName,
          r.orderCount,
          Number(new Decimal(r.grossSales).toFixed(0)),
          Number(new Decimal(r.totalCogs).toFixed(0)),
          Number(new Decimal(r.operationalExpenses).toFixed(0)),
          Number(new Decimal(r.netProfit).toFixed(0)),
          `${r.netMarginPct}%`,
        ]),
      },
    ]);
    showNotice(`Workbook Excel 5-sheet "${filename}" berhasil diunduh.`);
  };

  const handleOpenAccountingWaLink = () => {
    const periodLabel = new Date().toLocaleDateString('id-ID', {
      month: 'long',
      year: 'numeric',
    });
    const payload = buildFinancialReportPublicDocPayload({
      tenant: activeWorkspace.tenant,
      documentNumber: `LAP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
      title: 'Laporan Keuangan Lengkap (Laba Rugi & Neraca)',
      subtitle: `Periode ${periodLabel}`,
      statusLabel: report.tier2.isEquationBalanced ? 'NERACA SEIMBANG' : 'CEK NERACA',
      kpis: [
        { label: 'Penjualan Kotor', value: formatRupiah(report.tier1.grossSales) },
        { label: 'Modal Barang (HPP)', value: formatRupiah(report.tier1.totalHpp) },
        {
          label: 'Untung Bersih',
          value: formatRupiah(report.tier1.netProfit),
          tone: new Decimal(report.tier1.netProfit).gte(0) ? 'positive' : 'danger',
        },
        { label: 'Total Aset', value: formatRupiah(report.tier2.totalAssets) },
      ],
      sections: [
        {
          title: 'Ringkasan Laba Rugi',
          headers: ['Pos', 'Nominal'],
          rows: [
            { cols: ['Pendapatan Usaha', formatRupiah(report.tier2.totalRevenue)] },
            { cols: ['Harga Pokok Penjualan (HPP)', `-${formatRupiah(report.tier1.totalHpp)}`] },
            { cols: ['Total Beban Operasional', `-${formatRupiah(report.tier1.operatingExpenses)}`] },
            { cols: ['LABA BERSIH', formatRupiah(report.tier1.netProfit)], bold: true },
          ],
        },
        {
          title: 'Posisi Keuangan (Neraca · SAK EMKM)',
          headers: ['Kode', 'Akun', 'Saldo'],
          rows: [
            ...report.tier2.assets.map((r) => ({ cols: [r.code, r.name, formatRupiah(r.amount)] })),
            { cols: ['', 'TOTAL ASET', formatRupiah(report.tier2.totalAssets)], bold: true },
            ...report.tier2.liabilities.map((r) => ({ cols: [r.code, r.name, formatRupiah(r.amount)] })),
            ...report.tier2.equity.map((r) => ({ cols: [r.code, r.name, formatRupiah(r.amount)] })),
            {
              cols: [
                '',
                'TOTAL LIABILITAS + EKUITAS',
                formatRupiah(
                  new Decimal(report.tier2.totalLiabilities || '0')
                    .plus(new Decimal(report.tier2.totalEquity || '0'))
                    .toFixed(4)
                ),
              ],
              bold: true,
            },
          ],
        },
      ],
    });
    setWaReportShare({
      title: 'Laporan Keuangan Lengkap',
      periodLabel,
      highlights: [
        `Omzet Penjualan: ${formatRupiah(report.tier1.grossSales)}`,
        `Untung Bersih: ${formatRupiah(report.tier1.netProfit)}`,
        `Total Aset: ${formatRupiah(report.tier2.totalAssets)}`,
        `Saldo Kas & Bank: ${formatRupiah(cashRecon.endingCashTotal)}`,
      ],
      payload,
    });
  };

  if (!hasAccountingPro && !initialTab && !initialTier) {
    return (
      <AppShell
        title={headerTitle || 'Laporan Laba & Kas'}
        subtitle={
          headerSubtitle ||
          'Pantau uang masuk, modal barang, biaya usaha, dan untung bersih dari harian hingga tahunan.'
        }
      >
        <div className="space-y-6">
          <CashOriginReconciliationCard
            cashRecon={cashRecon}
            isQrisFrozen={isQrisFrozen}
            onViewTransactions={() => navigate('/transactions')}
          />
          <Tier1SimpleFinancialReport />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={headerTitle || 'Pembukuan & Laporan Keuangan'}
      subtitle={
        headerSubtitle ||
        'Pantau laba rugi, neraca, arus kas, catatan jurnal otomatis, biaya usaha, serta daftar aset tetap dengan mudah.'
      }
    >
      <div className="space-y-6">
        {bannerMsg && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            <span>{bannerMsg}</span>
          </div>
        )}

        {/* Section Tabs — Responsive wrap, zero horizontal overflow */}
        <div
          role="tablist"
          aria-label="Menu Pembukuan Keuangan"
          className="flex flex-wrap gap-1.5 p-1.5 bg-white border border-stone-200 rounded-xl w-full max-w-full"
        >
          {(
            [
              { id: 'REPORTS', label: 'Ringkasan & Laporan', icon: BookOpen },
              { id: 'RECON', label: 'Rekonsiliasi Bank & QRIS', icon: Landmark },
              ...(hasMultipleBranches
                ? [{ id: 'BRANCH_PNL' as const, label: 'Laba Rugi Per Cabang', icon: Building2 }]
                : []),
              {
                id: 'JOURNALS',
                label: `Jurnal (${activeWorkspace.journalEntries.length})`,
                icon: Calculator,
              },
              {
                id: 'EXPENSES',
                label: `Biaya (${activeWorkspace.expenses.length})`,
                icon: Receipt,
              },
              {
                id: 'ASSETS',
                label: `Aset (${activeWorkspace.fixedAssets.length})`,
                icon: Building,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`accounting-tab-${item.id.toLowerCase()}`}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors ${
                  active ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: FINANCIAL REPORTS */}
        {tab === 'REPORTS' && (
          <div className="space-y-6">
            {/* Tutup Buku & Kunci Periode Bulanan (A7) */}
            <PeriodLockPanel onNotify={showNotice} />

            {/* Monthly Double-Entry Net Profit & Loss Trend (Recharts) */}
            <ProfitLossTrendChart
              journalEntries={activeWorkspace.journalEntries}
              accounts={activeWorkspace.accounts}
            />

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-stone-200 rounded-xl p-4">
              <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                {(
                  [
                    { id: 'TIER_1', label: 'Ringkas Harian' },
                    { id: 'TIER_2', label: 'Neraca & Laba Rugi (SAK EMKM)' },
                    { id: 'TIER_3', label: 'Arus Kas & Rasio Usaha' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`accounting-tier-${t.id.toLowerCase()}`}
                    onClick={() => setTier(t.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      tier === t.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-100 text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="accounting-download-excel-btn"
                  onClick={handleDownloadAccountingExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
                  <span>Unduh Excel</span>
                </button>
                <button
                  type="button"
                  data-testid="accounting-download-pdf-btn"
                  onClick={() => void handleDeliverAccountingPdf('download')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
                >
                  <FileDown className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
                  <span>Unduh PDF</span>
                </button>
                <button
                  type="button"
                  data-testid="accounting-wa-link-btn"
                  onClick={handleOpenAccountingWaLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>Kirim Link WA</span>
                </button>
                {tier !== 'TIER_1' && (
                  <button
                    type="button"
                    data-testid="accounting-share-pdf-wa-btn"
                    onClick={() => void handleDeliverAccountingPdf('share_wa')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-600 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg"
                  >
                    <Share2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>Share PDF</span>
                  </button>
                )}
                <div className="text-xs text-stone-600 font-mono">
                  Neraca:{' '}
                  <span
                    className={
                      report.tier2.isEquationBalanced
                        ? 'text-emerald-700 font-semibold'
                        : 'text-rose-600 font-semibold'
                    }
                  >
                    {report.tier2.isEquationBalanced
                      ? 'SEIMBANG'
                      : `Selisih ${formatRupiah(report.tier2.equationDiff)}`}
                  </span>
                </div>
              </div>
            </div>

            <CashOriginReconciliationCard
              cashRecon={cashRecon}
              isQrisFrozen={isQrisFrozen}
              onViewTransactions={() => navigate('/transactions')}
            />

            {/* TIER 1: Simple Period Financial Report (Harian, Mingguan, Bulanan, Triwulan, YTD + Cetak) */}
            {tier === 'TIER_1' && <Tier1SimpleFinancialReport />}

            {/* TIER 2: SAK EMKM Balance Sheet & Accrual P&L */}
            {tier === 'TIER_2' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Laporan Posisi Keuangan (Neraca) */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Laporan Posisi Keuangan (Neraca · SAK EMKM)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Persamaan akuntansi: Aset = Liabilitas + Ekuitas
                    </p>
                  </div>

                  <div className="space-y-4 text-xs sm:text-sm">
                    <div>
                      <p className="font-semibold text-slate-900 pb-2 border-b border-slate-200">
                        Aset
                      </p>
                      <div className="divide-y divide-slate-100">
                        {report.tier2.assets.map((row) => (
                          <div key={row.code} className="py-2 flex justify-between gap-4">
                            <span className="text-slate-700">
                              <span className="font-mono text-xs text-slate-400 mr-2">
                                {row.code}
                              </span>
                              {row.name}
                            </span>
                            <span className="font-mono tabular-nums text-slate-900 shrink-0">
                              {formatRupiah(row.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="pt-2 mt-1 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                        <span>Total Aset</span>
                        <span className="font-mono tabular-nums">
                          {formatRupiah(report.tier2.totalAssets)}
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="font-semibold text-slate-900 pb-2 border-b border-slate-200">
                        Liabilitas
                      </p>
                      <div className="divide-y divide-slate-100">
                        {report.tier2.liabilities.length === 0 ? (
                          <p className="py-2 text-xs text-slate-400">Tidak ada saldo liabilitas.</p>
                        ) : (
                          report.tier2.liabilities.map((row) => (
                            <div key={row.code} className="py-2 flex justify-between gap-4">
                              <span className="text-slate-700">
                                <span className="font-mono text-xs text-slate-400 mr-2">
                                  {row.code}
                                </span>
                                {row.name}
                              </span>
                              <span className="font-mono tabular-nums text-slate-900 shrink-0">
                                {formatRupiah(row.amount)}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="pt-2 mt-1 border-t border-slate-200 flex justify-between font-semibold text-slate-800">
                        <span>Total Liabilitas</span>
                        <span className="font-mono tabular-nums">
                          {formatRupiah(report.tier2.totalLiabilities)}
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="font-semibold text-slate-900 pb-2 border-b border-slate-200">
                        Ekuitas
                      </p>
                      <div className="divide-y divide-slate-100">
                        {report.tier2.equity.map((row) => (
                          <div key={row.code} className="py-2 flex justify-between gap-4">
                            <span className="text-slate-700">
                              <span className="font-mono text-xs text-slate-400 mr-2">
                                {row.code}
                              </span>
                              {row.name}
                            </span>
                            <span className="font-mono tabular-nums text-slate-900 shrink-0">
                              {formatRupiah(row.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="pt-2 mt-1 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                        <span>Total Liabilitas &amp; Ekuitas</span>
                        <span className="font-mono tabular-nums">
                          {formatRupiah(
                            new Decimal(report.tier2.totalLiabilities).plus(
                              new Decimal(report.tier2.totalEquity)
                            )
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Laporan Laba Rugi (Akrual) */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Laporan Laba Rugi (Basis Akrual · SAK EMKM)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Catatan atas Laporan Keuangan: Persediaan perpetual &amp; depresiasi garis lurus
                    </p>
                  </div>

                  <div className="space-y-4 text-xs sm:text-sm">
                    <div>
                      <p className="font-semibold text-slate-900 pb-2 border-b border-slate-200">
                        Pendapatan Usaha
                      </p>
                      <div className="divide-y divide-slate-100">
                        {report.tier2.revenues.map((row) => (
                          <div key={row.code} className="py-2 flex justify-between gap-4">
                            <span className="text-slate-700">
                              <span className="font-mono text-xs text-slate-400 mr-2">
                                {row.code}
                              </span>
                              {row.name}
                            </span>
                            <span className="font-mono tabular-nums text-slate-900 shrink-0">
                              {formatRupiah(row.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="pt-2 mt-1 border-t border-slate-200 flex justify-between font-semibold">
                        <span>Total Pendapatan</span>
                        <span className="font-mono tabular-nums">
                          {formatRupiah(report.tier2.totalRevenue)}
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="font-semibold text-slate-900 pb-2 border-b border-slate-200">
                        Harga Pokok Penjualan (HPP)
                      </p>
                      <div className="divide-y divide-slate-100">
                        {report.tier2.cogs.length === 0 ? (
                          <p className="py-2 text-xs text-slate-400">Rp0 (Usaha jasa / belum ada HPP)</p>
                        ) : (
                          report.tier2.cogs.map((row) => (
                            <div key={row.code} className="py-2 flex justify-between gap-4">
                              <span className="text-slate-700">
                                <span className="font-mono text-xs text-slate-400 mr-2">
                                  {row.code}
                                </span>
                                {row.name}
                              </span>
                              <span className="font-mono tabular-nums text-slate-900 shrink-0">
                                ({formatRupiah(row.amount)})
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="font-semibold text-slate-900 pb-2 border-b border-slate-200">
                        Beban Operasional
                      </p>
                      <div className="divide-y divide-slate-100">
                        {report.tier2.expenses.length === 0 ? (
                          <p className="py-2 text-xs text-slate-400">Belum ada beban operasional.</p>
                        ) : (
                          report.tier2.expenses.map((row) => (
                            <div key={row.code} className="py-2 flex justify-between gap-4">
                              <span className="text-slate-700">
                                <span className="font-mono text-xs text-slate-400 mr-2">
                                  {row.code}
                                </span>
                                {row.name}
                              </span>
                              <span className="font-mono tabular-nums text-slate-900 shrink-0">
                                ({formatRupiah(row.amount)})
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t-2 border-slate-900 flex justify-between text-base font-bold">
                      <span>Laba (Rugi) Bersih Periode Berjalan</span>
                      <span
                        className={`font-mono tabular-nums ${
                          new Decimal(report.tier2.netIncome).lt(0)
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatRupiah(report.tier2.netIncome)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TIER 3: Expert PSAK Cash Flow, Ratios & Fiscal Reconciliation */}
            {tier === 'TIER_3' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { label: 'Gross Profit Margin', value: `${report.tier3.ratios.grossProfitMarginPct}%` },
                    { label: 'Net Profit Margin', value: `${report.tier3.ratios.netProfitMarginPct}%` },
                    { label: 'Current Ratio', value: `${report.tier3.ratios.currentRatio}x` },
                    { label: 'Quick Ratio', value: `${report.tier3.ratios.quickRatio}x` },
                    { label: 'Inventory Turnover', value: `${report.tier3.ratios.inventoryTurnover}x` },
                    { label: 'Days Sales Inventory', value: `${report.tier3.ratios.daysSalesOfInventory} hari` },
                    { label: 'Return on Equity (ROE)', value: `${report.tier3.ratios.roePct}%` },
                    { label: 'Break-Even Revenue', value: formatRupiah(report.tier3.ratios.breakEvenRevenue) },
                  ].map((m) => (
                    <div key={m.label} className="bg-white border border-slate-200 rounded-xl p-4">
                      <p className="text-xs text-slate-500">{m.label}</p>
                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <h2 className="text-base font-bold text-slate-900">
                      Laporan Arus Kas (PSAK · Aktivitas Operasi, Investasi, Pendanaan)
                    </h2>
                    <div className="divide-y divide-slate-100 text-sm">
                      <div className="py-3 flex justify-between">
                        <span className="text-slate-600">Arus Kas dari Aktivitas Operasi</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {formatRupiah(report.tier3.cashFlowOperating)}
                        </span>
                      </div>
                      <div className="py-3 flex justify-between">
                        <span className="text-slate-600">Arus Kas dari Aktivitas Investasi (Capex)</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {formatRupiah(report.tier3.cashFlowInvesting)}
                        </span>
                      </div>
                      <div className="py-3 flex justify-between">
                        <span className="text-slate-600">Arus Kas dari Aktivitas Pendanaan (Modal)</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {formatRupiah(report.tier3.cashFlowFinancing)}
                        </span>
                      </div>
                      <div className="py-3 flex justify-between font-bold text-slate-900">
                        <span>Saldo Kas, Bank &amp; Piutang QRIS Akhir</span>
                        <span className="font-mono tabular-nums text-emerald-700">
                          {formatRupiah(report.tier3.endingCashBalance)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                    <h2 className="text-base font-bold text-slate-900">
                      Rekonsiliasi Fiskal (Komersial → Fiskal)
                    </h2>
                    <div className="divide-y divide-slate-100 text-sm">
                      <div className="py-3 flex justify-between">
                        <span className="text-slate-600">Laba (Rugi) Bersih Komersial</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {formatRupiah(report.tier3.fiscalReconciliation.commercialNetIncome)}
                        </span>
                      </div>
                      <div className="py-3 flex justify-between">
                        <span className="text-slate-600">Koreksi Fiskal Positif (Pasal 9 UU PPh)</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          +{formatRupiah(report.tier3.fiscalReconciliation.positiveFiscalCorrection)}
                        </span>
                      </div>
                      <div className="py-3 flex justify-between">
                        <span className="text-slate-600">Koreksi Fiskal Negatif</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          -{formatRupiah(report.tier3.fiscalReconciliation.negativeFiscalCorrection)}
                        </span>
                      </div>
                      <div className="py-3 flex justify-between font-bold text-slate-900">
                        <span>Penghasilan Neto Fiskal</span>
                        <span className="font-mono tabular-nums text-emerald-700">
                          {formatRupiah(report.tier3.fiscalReconciliation.fiscalNetIncome)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB: REKONSILIASI BANK & QRIS */}
        {tab === 'RECON' && (
          <QrisBankReconciliationPanel
            tenant={activeWorkspace.tenant}
            orders={activeWorkspace.orders}
            onShareViaWa={(args) => setWaReportShare(args)}
            onNotify={showNotice}
          />
        )}

        {/* TAB: LABA RUGI PER CABANG */}
        {tab === 'BRANCH_PNL' && (
          <BranchPnlComparisonPanel
            tenant={activeWorkspace.tenant}
            branches={activeWorkspace.branches ?? []}
            orders={activeWorkspace.orders}
            expenses={activeWorkspace.expenses}
            onShareViaWa={(args) => setWaReportShare(args)}
            onNotify={showNotice}
          />
        )}

        {/* TAB 2: IMMUTABLE DOUBLE-ENTRY JOURNAL VIEWER */}
        {tab === 'JOURNALS' && (
          <div className="space-y-4">
            <div className="bg-white border border-stone-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-6 relative">
                <Search
                  className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={journalSearch}
                  onChange={(e) => setJournalSearch(e.target.value)}
                  placeholder="Cari nomor jurnal, keterangan transaksi, atau nama akun..."
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
                />
              </div>
              <div className="md:col-span-4">
                <SearchableSelect
                  value={journalAccountFilter}
                  onChange={setJournalAccountFilter}
                  options={activeWorkspace.accounts.map((a) => ({
                    value: a.code,
                    label: `${a.code} · ${a.name}`,
                    keywords: a.category,
                  }))}
                  placeholder="Semua Akun (Opsional)"
                  searchPlaceholder="Cari kode atau nama akun..."
                  ariaLabel="Filter akun jurnal"
                />
              </div>
              <div className="md:col-span-2 text-xs text-stone-500 font-mono md:text-right">
                {filteredJournalEntries.length} / {activeWorkspace.journalEntries.length} catatan
              </div>
            </div>

            {filteredJournalEntries.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-stone-800">
                  Tidak ada catatan jurnal yang sesuai filter.
                </p>
                <p className="text-xs text-stone-500">
                  Ubah kata kunci pencarian atau hapus filter akun di atas.
                </p>
              </div>
            ) : (
              filteredJournalEntries.map((je) => {
                const totalD = je.lines.reduce(
                  (s, l) => s.plus(new Decimal(l.debit)),
                  new Decimal(0)
                );
                const totalC = je.lines.reduce(
                  (s, l) => s.plus(new Decimal(l.credit)),
                  new Decimal(0)
                );
                return (
                  <article
                    key={je.id}
                    className="bg-white border border-stone-200 rounded-xl overflow-hidden"
                  >
                    <div className="px-5 py-3.5 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-stone-900">
                          <span className="font-mono text-xs text-stone-500 mr-2">
                            {je.entryNumber}
                          </span>
                          {je.description}
                        </p>
                        <p className="text-xs text-stone-500 mt-0.5">
                          Tanggal: {je.entryDate} · Sumber: {je.sourceModule} · Status:{' '}
                          <span
                            className={
                              je.status === 'REVERSED'
                                ? 'text-amber-700 font-semibold'
                                : 'text-emerald-700 font-semibold'
                            }
                          >
                            {je.status === 'POSTED' ? 'Tercatat' : 'Dibalik'}
                          </span>
                        </p>
                      </div>

                      {je.status === 'POSTED' && je.sourceModule !== 'REVERSAL' && (
                        <button
                          type="button"
                          onClick={() =>
                            reverseJournal(je.id, 'Koreksi pencatatan via Jurnal Pembalik')
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-lg transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                          <span>Buat Koreksi Pembalik</span>
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="border-b border-stone-100 text-xs text-stone-500">
                            <th className="py-2.5 px-5">Akun</th>
                            <th className="py-2.5 px-4">Keterangan</th>
                            <th className="py-2.5 px-4 text-right">Debit</th>
                            <th className="py-2.5 px-5 text-right">Kredit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {je.lines.map((line) => (
                            <tr key={line.id}>
                              <td className="py-2.5 px-5 whitespace-nowrap">
                                <span className="font-mono text-xs text-stone-400 mr-2">
                                  {line.accountCodeSnapshot}
                                </span>
                                <span className="text-stone-900 font-medium">
                                  {line.accountNameSnapshot}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-xs text-stone-500">
                                {line.memo || '-'}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-900 whitespace-nowrap">
                                {new Decimal(line.debit).gt(0) ? formatRupiah(line.debit) : '-'}
                              </td>
                              <td className="py-2.5 px-5 text-right font-mono tabular-nums text-stone-900 whitespace-nowrap">
                                {new Decimal(line.credit).gt(0) ? formatRupiah(line.credit) : '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-stone-50/70 border-t border-stone-200 font-semibold text-xs">
                            <td colSpan={2} className="py-2 px-5 text-stone-600">
                              Total Seimbang (Catatan Permanen)
                            </td>
                            <td className="py-2 px-4 text-right font-mono tabular-nums text-stone-900">
                              {formatRupiah(totalD)}
                            </td>
                            <td className="py-2 px-5 text-right font-mono tabular-nums text-stone-900">
                              {formatRupiah(totalC)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: OPERATIONAL EXPENSES — Primary Add button ABOVE full-width detail table */}
        {tab === 'EXPENSES' && (
          <div className="space-y-4">
            <div className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-stone-900">
                  Biaya Usaha &amp; Pemotongan Pajak (PPh)
                </h2>
                <p className="text-xs text-stone-500 mt-0.5 max-w-[65ch]">
                  Catat sewa tempat, listrik, gaji, atau jasa perbaikan. Sistem otomatis membuat jurnal dan menghitung potongan PPh bila dipilih.
                </p>
              </div>
              <button
                type="button"
                data-testid="accounting-open-add-expense-btn"
                onClick={() => setExpenseModalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Catat Biaya Baru</span>
              </button>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-stone-900">
                  Daftar Riwayat Biaya Usaha ({activeWorkspace.expenses.length})
                </h3>
              </div>
              {activeWorkspace.expenses.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-stone-800">
                    Belum ada biaya usaha tercatat pada periode ini.
                  </p>
                  <p className="text-xs text-stone-500">
                    Klik tombol Catat Biaya Baru di atas untuk memasukkan pengeluaran operasional.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
                        <th className="py-3 px-5">Tanggal &amp; Keterangan</th>
                        <th className="py-3 px-4 text-right">Nominal Bruto</th>
                        <th className="py-3 px-5 text-right">Potongan PPh</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {activeWorkspace.expenses.map((exp) => (
                        <tr key={exp.id} className="hover:bg-stone-50/70">
                          <td className="py-3 px-5">
                            <p className="font-medium text-stone-900">{exp.description}</p>
                            <p className="text-xs text-stone-500">
                              {exp.expenseDate}
                              {exp.withholdingTaxType !== 'NONE' ? ` · ${exp.withholdingTaxType}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-900 whitespace-nowrap">
                            {formatRupiah(exp.amount)}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                            {formatRupiah(exp.withholdingTaxAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: FIXED ASSETS & MONTHLY DEPRECIATION — Primary Add button ABOVE full-width table */}
        {tab === 'ASSETS' && (
          <div className="space-y-4">
            <div className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-stone-900">
                  Daftar Aset Tetap &amp; Penyusutan Bulanan
                </h2>
                <p className="text-xs text-stone-500 mt-0.5 max-w-[65ch]">
                  Catat peralatan usaha (oven, kulkas, etalase, kendaraan) lalu hitung penyusutan bulanan otomatis dengan satu klik.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="accounting-open-add-asset-btn"
                  onClick={() => setAssetModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                >
                  <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>Tambah Aset Tetap</span>
                </button>
                <button
                  type="button"
                  data-testid="accounting-run-depreciation-btn"
                  onClick={handleBatchDepreciation}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg transition-colors"
                >
                  <span>Hitung Penyusutan Bulanan</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              {activeWorkspace.fixedAssets.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-stone-800">
                    Belum ada aset tetap yang terdaftar.
                  </p>
                  <p className="text-xs text-stone-500">
                    Klik tombol Tambah Aset Tetap di atas untuk mencatat peralatan atau inventaris usaha.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
                        <th className="py-3 px-5">Nama Aset &amp; Masa Pakai</th>
                        <th className="py-3 px-4 text-right">Harga Beli</th>
                        <th className="py-3 px-4 text-right">Total Penyusutan</th>
                        <th className="py-3 px-5 text-right">Nilai Sisa Buku</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {activeWorkspace.fixedAssets.map((fa) => {
                        const bookVal = new Decimal(fa.acquisitionCost).minus(
                          new Decimal(fa.accumulatedDepreciation)
                        );
                        const monthly = new Decimal(fa.acquisitionCost)
                          .minus(new Decimal(fa.salvageValue))
                          .div(fa.usefulLifeMonths);
                        return (
                          <tr key={fa.id} className="hover:bg-stone-50/70">
                            <td className="py-3 px-5">
                              <p className="font-medium text-stone-900">{fa.name}</p>
                              <p className="text-xs text-stone-500">
                                <span className="font-mono">{fa.assetCode}</span> · Masa pakai{' '}
                                {fa.usefulLifeMonths} bln · {formatRupiah(monthly)}/bln
                              </p>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-900 whitespace-nowrap">
                              {formatRupiah(fa.acquisitionCost)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                              {formatRupiah(fa.accumulatedDepreciation)}
                            </td>
                            <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums text-stone-900 whitespace-nowrap">
                              {formatRupiah(bookVal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal: Catat Biaya Baru */}
        <ModalShell
          open={expenseModalOpen}
          onClose={() => setExpenseModalOpen(false)}
          headerId="accounting-add-expense-modal"
          title="Catat Biaya Usaha Baru"
          subtitle="Otomatis masuk ke Laporan Laba Rugi, Arus Kas, dan Jurnal Keuangan."
          maxWidthClass="max-w-lg"
        >
          <form onSubmit={handleExpenseSubmit} className="p-5 space-y-4">
            <div>
              <span className="block text-xs font-medium text-stone-700 mb-1">
                Kategori Biaya / Akun Beban *
              </span>
              <SearchableSelect
                value={expAccountId || expenseAccounts[0]?.id || ''}
                onChange={(val) => setExpAccountId(val || expenseAccounts[0]?.id || '')}
                allowClear={false}
                options={expenseAccounts.map((a) => ({
                  value: a.id,
                  label: a.name,
                  sublabel: `Kode ${a.code}`,
                  keywords: a.code,
                }))}
                placeholder="Pilih kategori biaya..."
                searchPlaceholder="Cari kategori biaya..."
                ariaLabel="Pilih kategori biaya"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="exp-pay" className="block text-xs font-medium text-stone-700 mb-1">
                  Dibayar Dari
                </label>
                <select
                  id="exp-pay"
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
                >
                  {paymentAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} · {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="exp-date" className="block text-xs font-medium text-stone-700 mb-1">
                  Tanggal
                </label>
                <input
                  id="exp-date"
                  type="date"
                  required
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="exp-desc" className="block text-xs font-medium text-stone-700 mb-1">
                Keterangan Biaya *
              </label>
              <input
                id="exp-desc"
                type="text"
                required
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder="Contoh: Bayar Sewa Toko / Listrik Bulan Ini"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="exp-amt" className="block text-xs font-medium text-stone-700 mb-1">
                  Nominal (Rp) *
                </label>
                <input
                  id="exp-amt"
                  type="number"
                  min={1}
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="500000"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <span className="block text-xs font-medium text-stone-700 mb-1">
                  Potongan PPh (Opsional)
                </span>
                <SearchableSelect
                  value={expWhtType === 'NONE' ? '' : expWhtType}
                  onChange={(val) => setExpWhtType((val || 'NONE') as WithholdingTaxType)}
                  options={[
                    { value: 'PPH_4_2_SEWA_10PCT', label: 'PPh 4(2) Sewa Bangunan (10%)' },
                    { value: 'PPH_23_2PCT', label: 'PPh 23 Jasa / Konsultan (2%)' },
                    { value: 'PPH_21_TER', label: 'PPh 21 TER Gaji (2,5%)' },
                  ]}
                  placeholder="Tanpa Potongan PPh"
                  searchPlaceholder="Cari jenis PPh..."
                  ariaLabel="Pilih potongan PPh opsional"
                />
              </div>
            </div>

            {expenseCustomFields.map((cf) => (
              <div key={cf.id}>
                <label
                  htmlFor={`exp-cf-${cf.fieldKey}`}
                  className="block text-xs font-medium text-stone-700 mb-1"
                >
                  {cf.fieldLabel}
                </label>
                <input
                  id={`exp-cf-${cf.fieldKey}`}
                  type={cf.fieldType === 'NUMBER' ? 'number' : cf.fieldType === 'DATE' ? 'date' : 'text'}
                  value={expCustomAttrs[cf.fieldKey] ?? ''}
                  onChange={(e) =>
                    setExpCustomAttrs((p) => ({ ...p, [cf.fieldKey]: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                />
              </div>
            ))}

            {Number(expAmount) > 0 && (
              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>{whtPreview.rateLabel}</span>
                  <span className="font-mono tabular-nums text-amber-700">
                    {formatRupiah(whtPreview.withheldAmount)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-stone-900">
                  <span>Uang Kas / Bank Keluar Bersih</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(whtPreview.netCashOut)}
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>Simpan Biaya</span>
              </button>
            </div>
          </form>
        </ModalShell>

        {/* Modal: Tambah Aset Tetap */}
        <ModalShell
          open={assetModalOpen}
          onClose={() => setAssetModalOpen(false)}
          headerId="accounting-add-asset-modal"
          title="Tambah Aset Tetap Baru"
          subtitle="Catat mesin, kulkas, etalase, atau kendaraan agar penyusutannya terhitung otomatis."
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleAssetSubmit} className="p-5 space-y-3.5">
            <div>
              <label htmlFor="fa-code" className="block text-xs font-medium text-stone-700 mb-1">
                Kode Aset *
              </label>
              <input
                id="fa-code"
                type="text"
                required
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                placeholder="Contoh: AST-003"
                className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="fa-name" className="block text-xs font-medium text-stone-700 mb-1">
                Nama Aset *
              </label>
              <input
                id="fa-name"
                type="text"
                required
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                placeholder="Contoh: Freezer Box 300L / Oven Listrik"
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="fa-date" className="block text-xs font-medium text-stone-700 mb-1">
                  Tanggal Beli
                </label>
                <input
                  id="fa-date"
                  type="date"
                  required
                  value={assetDate}
                  onChange={(e) => setAssetDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="fa-life" className="block text-xs font-medium text-stone-700 mb-1">
                  Perkiraan Pakai (Bulan)
                </label>
                <input
                  id="fa-life"
                  type="number"
                  min={1}
                  required
                  value={assetLife}
                  onChange={(e) => setAssetLife(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="fa-cost" className="block text-xs font-medium text-stone-700 mb-1">
                  Harga Beli (Rp) *
                </label>
                <input
                  id="fa-cost"
                  type="number"
                  min={1}
                  required
                  value={assetCost}
                  onChange={(e) => setAssetCost(e.target.value)}
                  placeholder="6500000"
                  className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="fa-salv" className="block text-xs font-medium text-stone-700 mb-1">
                  Nilai Sisa (Opsional)
                </label>
                <input
                  id="fa-salv"
                  type="number"
                  min={0}
                  value={assetSalvage}
                  onChange={(e) => setAssetSalvage(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssetModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                Simpan Aset Tetap
              </button>
            </div>
          </form>
        </ModalShell>

        {/* Zero-API WhatsApp Share Modal for Accounting Reports */}
        <WaDocShareModal
          open={Boolean(waReportShare)}
          onClose={() => setWaReportShare(null)}
          title={`Kirim ${waReportShare?.title ?? 'Laporan'} via WhatsApp`}
          recipientLabel="Nomor WhatsApp Pemilik / Admin"
          defaultPhoneWa={activeWorkspace.tenant.settings?.businessWhatsappNumber || ''}
          payload={waReportShare?.payload || null}
          buildMessage={(shareUrl) =>
            waReportShare
              ? formatFinancialReportWaMessage({
                  tenantName: activeWorkspace.tenant.name,
                  reportTitle: waReportShare.title,
                  periodLabel: waReportShare.periodLabel,
                  highlights: waReportShare.highlights,
                  shareUrl,
                })
              : ''
          }
        />
      </div>
    </AppShell>
  );
}

function CashOriginReconciliationCard({
  cashRecon,
  isQrisFrozen,
  onViewTransactions,
}: {
  cashRecon: CashReconciliationBreakdown;
  isQrisFrozen: boolean;
  onViewTransactions: () => void;
}) {
  const hasDeposit = new Decimal(cashRecon.depositCashIn).gt(0);
  const hasOtherIn = new Decimal(cashRecon.otherCashIn).gt(0);
  const hasPurchaseOut = new Decimal(cashRecon.purchaseAndDebtCashOut).gt(0);
  const isZeroDiff = new Decimal(cashRecon.reconciledDiff).eq(0);

  return (
    <section
      data-testid="accounting-cash-origin-card"
      aria-label="Asal-Usul Saldo Uang & Rekening"
      className="bg-white border border-stone-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-stone-900">
            {isQrisFrozen
              ? 'Asal-Usul & Rekonsiliasi Saldo Uang (Kas & Bank)'
              : 'Asal-Usul & Rekonsiliasi Saldo Uang (Kas, Bank & Non-Tunai)'}
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Rincian sumber perhitungan saldo akhir dari modal awal, pemasukan transaksi, dan pengeluaran usaha.
          </p>
        </div>
        <button
          type="button"
          onClick={onViewTransactions}
          className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap"
        >
          Lihat rincian transaksi →
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
        <div className="border border-stone-200 rounded-lg divide-y divide-stone-100">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div>
              <p className="font-medium text-stone-700">Saldo Awal Periode</p>
              <p className="text-[11px] text-stone-500 font-mono">
                Kas {formatRupiah(cashRecon.openingKas)} · Bank {formatRupiah(cashRecon.openingBank)}
              </p>
            </div>
            <span className="font-mono tabular-nums font-semibold text-stone-900">
              {formatRupiah(cashRecon.openingTotal)}
            </span>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-stone-700">Pemasukan Penjualan / Sewa</span>
            <span className="font-mono tabular-nums font-semibold text-emerald-700">
              + {formatRupiah(cashRecon.salesAndRentCashIn)}
            </span>
          </div>

          {hasDeposit && (
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="text-stone-700">Deposit / Jaminan Penghuni (2106)</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                + {formatRupiah(cashRecon.depositCashIn)}
              </span>
            </div>
          )}

          {hasOtherIn && (
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="text-stone-700">Pemasukan Lainnya</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                + {formatRupiah(cashRecon.otherCashIn)}
              </span>
            </div>
          )}

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-stone-700">Pengeluaran Biaya Operasional</span>
            <span className="font-mono tabular-nums font-semibold text-rose-700">
              - {formatRupiah(cashRecon.expenseCashOut)}
            </span>
          </div>

          {hasPurchaseOut && (
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <span className="text-stone-700">Pembelian Stok, Kulakan &amp; Utang</span>
              <span className="font-mono tabular-nums font-semibold text-rose-700">
                - {formatRupiah(cashRecon.purchaseAndDebtCashOut)}
              </span>
            </div>
          )}
        </div>

        <div className="bg-stone-50 border border-stone-200 rounded-lg p-4 flex flex-col justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-stone-500">
              Saldo Akhir Uang &amp; Rekening (Tercocokkan)
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
              {formatRupiah(cashRecon.endingCashTotal)}
            </p>
          </div>

          <div className="space-y-1.5 text-xs border-t border-stone-200 pt-3">
            <div className="flex justify-between gap-2">
              <span className="text-stone-600">Kas Tunai Laci (1101)</span>
              <span className="font-mono tabular-nums font-medium text-stone-900">
                {formatRupiah(cashRecon.endingKas)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-stone-600">Rekening Bank Usaha (1102)</span>
              <span className="font-mono tabular-nums font-medium text-stone-900">
                {formatRupiah(cashRecon.endingBank)}
              </span>
            </div>
            {(!isQrisFrozen || new Decimal(cashRecon.endingQris || '0').gt(0)) && (
              <div className="flex justify-between gap-2">
                <span className="text-stone-600">
                  {isQrisFrozen ? 'Saldo Non-Tunai (1103)' : 'Piutang / Saldo Non-Tunai (1103)'}
                </span>
                <span className="font-mono tabular-nums font-medium text-stone-900">
                  {formatRupiah(cashRecon.endingQris)}
                </span>
              </div>
            )}
          </div>

          <p
            className={`text-[11px] font-mono ${
              isZeroDiff ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {isZeroDiff
              ? 'Cocok 100% (Saldo Awal + Pemasukan − Pengeluaran = Saldo Akhir)'
              : `Selisih rekonsiliasi: ${formatRupiah(cashRecon.reconciledDiff)}`}
          </p>
        </div>
      </div>
    </section>
  );
}

