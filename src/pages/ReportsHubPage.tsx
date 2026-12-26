import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  MessageCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useApp } from '../context/AppContext';
import { generateThreeTierFinancialReport } from '../lib/accounting/journal-engine';
import { downloadExcelWorkbook } from '../lib/export/excel-spreadsheet';
import {
  buildStructuredReportPdfDoc,
  deliverPdfDocument,
  slugifyPdfFilenamePart,
} from '../lib/pdf/pdf-share-service';
import { formatRupiah } from '../lib/pos/checkout-service';
import {
  buildFmiSmiDmiOwnerReport,
  buildSalesTransactionReport,
  buildStockMovementReport,
  buildStockOpnameReport,
  buildTodayStockSummaryReport,
  type ReportPeriodFilter,
} from '../lib/reports/owner-reports-engine';
import type { InventorySpeedClass } from '../lib/inventory/warehouse-fmi-engine';

export type OwnerReportSection =
  | 'SALES'
  | 'STOCK_SUMMARY'
  | 'STOCK_MOVEMENT'
  | 'FMI_SMI_DMI'
  | 'STOCK_OPNAME'
  | 'FINANCE';

const PERIOD_OPTIONS: Array<{ value: ReportPeriodFilter; label: string }> = [
  { value: 'TODAY', label: 'Hari Ini' },
  { value: '7D', label: '7 Hari' },
  { value: '30D', label: '30 Hari' },
  { value: 'MONTH', label: 'Bulan Ini' },
  { value: 'ALL', label: 'Semua Waktu' },
];

const REPORT_HEADER_META: Record<OwnerReportSection, { title: string; subtitle: string }> = {
  SALES: {
    title: 'Laporan Penjualan & Transaksi',
    subtitle: 'Ringkasan omzet, metode pembayaran, produk terlaris, dan daftar transaksi.',
  },
  STOCK_SUMMARY: {
    title: 'Laporan Sisa Stok Hari Ini',
    subtitle: 'Posisi stok gudang, rak pajangan, nilai modal persediaan, dan status stok menipis.',
  },
  STOCK_MOVEMENT: {
    title: 'Laporan Pergerakan Barang',
    subtitle: 'Rekap jumlah barang masuk, keluar, dan sisa stok dari seluruh aktivitas toko.',
  },
  FMI_SMI_DMI: {
    title: 'Laporan FMI, SMI & DMI',
    subtitle: 'Kelompok barang cepat laku (FMI), sedang (SMI), dan lambat/mengendap (DMI) untuk keputusan restok & promo.',
  },
  STOCK_OPNAME: {
    title: 'Laporan Stok Opname',
    subtitle: 'Rekap hasil hitung fisik dibandingkan stok sistem beserta nilai selisihnya.',
  },
  FINANCE: {
    title: 'Laporan Keuangan (Laba Rugi, Neraca & Arus Kas)',
    subtitle: 'Ringkasan laba bersih, posisi aset & kewajiban, serta arus kas usaha.',
  },
};

export function ReportsHubPage({ section }: { section: OwnerReportSection }) {
  const { activeWorkspace, navigate } = useApp();
  const [period, setPeriod] = useState<ReportPeriodFilter>('30D');
  const [movementProdId, setMovementProdId] = useState<string>('');
  const [fmiLookbackDays, setFmiLookbackDays] = useState<number>(30);
  const [fmiSpeedFilter, setFmiSpeedFilter] = useState<'ALL' | InventorySpeedClass>('ALL');
  const [opnameSessionId, setOpnameSessionId] = useState<string>('');
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'HABIS' | 'MENIPIS' | 'AMAN'>('ALL');
  const [notice, setNotice] = useState<string | null>(null);

  const tenantName = activeWorkspace.tenant.name;
  const tenantSlug = slugifyPdfFilenamePart(activeWorkspace.tenant.slug || tenantName);
  const opnameSessions =
    activeWorkspace.opnameSessions ?? activeWorkspace.stockOpnameSessions ?? [];

  const salesReport = useMemo(
    () =>
      buildSalesTransactionReport({
        orders: activeWorkspace.orders,
        products: activeWorkspace.products,
        period,
      }),
    [activeWorkspace.orders, activeWorkspace.products, period]
  );

  const stockSummary = useMemo(
    () =>
      buildTodayStockSummaryReport({
        products: activeWorkspace.products,
        categories: activeWorkspace.categories,
      }),
    [activeWorkspace.products, activeWorkspace.categories]
  );

  const stockMovement = useMemo(
    () =>
      buildStockMovementReport({
        products: activeWorkspace.products,
        inventoryMovements: activeWorkspace.inventoryMovements,
        productIdFilter: movementProdId || undefined,
        period,
      }),
    [activeWorkspace.products, activeWorkspace.inventoryMovements, movementProdId, period]
  );

  const fmiReport = useMemo(
    () =>
      buildFmiSmiDmiOwnerReport({
        products: activeWorkspace.products,
        orders: activeWorkspace.orders,
        lookbackDays: fmiLookbackDays,
      }),
    [activeWorkspace.products, activeWorkspace.orders, fmiLookbackDays]
  );

  const opnameReport = useMemo(
    () =>
      buildStockOpnameReport({
        sessions: opnameSessions,
        sessionIdFilter: opnameSessionId || undefined,
      }),
    [opnameSessions, opnameSessionId]
  );

  const financeReport = useMemo(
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

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  // Strict 3-Option Export: ONLY Excel (.xls), PDF, or Kirim PDF via WA
  const handleExportExcel = () => {
    switch (section) {
      case 'SALES':
        downloadExcelWorkbook(`laporan-penjualan-${tenantSlug}.xls`, [
          {
            name: 'Penjualan & Transaksi',
            headers: ['No. Nota', 'Tanggal', 'Pelanggan', 'Metode Bayar', 'Status', 'Total (Rp)'],
            rows: salesReport.orders.map((o) => [
              o.orderNumber,
              o.createdAt.replace('T', ' ').slice(0, 16),
              o.customerName || 'Umum',
              o.payment?.paymentMethod || 'CASH',
              o.paymentStatus,
              Number(new Decimal(o.grandTotal || '0').toFixed(0)),
            ]),
          },
          {
            name: 'Produk Terlaris',
            headers: ['Produk', 'Jumlah Terjual', 'Omzet (Rp)', 'Est. Laba Kotor (Rp)'],
            rows: salesReport.topProducts.map((p) => [
              p.productName,
              Number(p.qtySold),
              Number(new Decimal(p.revenue).toFixed(0)),
              Number(new Decimal(p.estimatedProfit).toFixed(0)),
            ]),
          },
        ]);
        break;
      case 'STOCK_SUMMARY':
        downloadExcelWorkbook(`laporan-sisa-stok-${stockSummary.asOfDate}-${tenantSlug}.xls`, [
          {
            name: 'Sisa Stok Hari Ini',
            headers: [
              'SKU',
              'Nama Barang',
              'Kategori',
              'Satuan',
              'Stok Gudang',
              'Stok Rak',
              'Total Sisa Stok',
              'Modal Rata-rata (Rp)',
              'Nilai Persediaan (Rp)',
              'Status',
            ],
            rows: stockSummary.rows.map((r) => [
              r.sku,
              r.name,
              r.categoryName,
              r.unit,
              Number(r.warehouseQty),
              Number(r.shelfQty),
              Number(r.totalQty),
              Number(new Decimal(r.costPriceAvg).toFixed(0)),
              Number(new Decimal(r.inventoryValue).toFixed(0)),
              r.status,
            ]),
          },
        ]);
        break;
      case 'STOCK_MOVEMENT':
        downloadExcelWorkbook(`laporan-pergerakan-barang-${tenantSlug}.xls`, [
          {
            name: 'Pergerakan Barang',
            headers: [
              'Waktu',
              'Nama Barang',
              'SKU',
              'Aktivitas',
              'Jumlah Masuk',
              'Jumlah Keluar',
              'Satuan',
              'Sisa Stok Kini',
              'Petugas',
              'Catatan',
            ],
            rows: stockMovement.rows.map((r) => [
              r.createdAt.replace('T', ' ').slice(0, 16),
              r.productName,
              r.sku,
              r.activityLabel,
              Number(r.qtyIn),
              Number(r.qtyOut),
              r.unit,
              Number(r.currentStockSnapshot),
              r.actorName,
              r.notes,
            ]),
          },
        ]);
        break;
      case 'FMI_SMI_DMI':
        downloadExcelWorkbook(`laporan-fmi-smi-dmi-${tenantSlug}.xls`, [
          {
            name: 'Analisis FMI SMI DMI',
            headers: [
              'Kategori',
              'Nama Barang',
              'SKU',
              `Terjual (${fmiLookbackDays} hr)`,
              'Rata-rata / Hari',
              'Sisa Stok',
              'Nilai Modal Stok (Rp)',
              'Saran Keputusan',
            ],
            rows: fmiReport.items.map((it) => [
              it.classification,
              it.name,
              it.sku,
              Number(it.unitsSold),
              Number(it.dailyVelocity),
              Number(it.totalQty),
              Number(new Decimal(it.stockValue).toFixed(0)),
              it.recommendation,
            ]),
          },
        ]);
        break;
      case 'STOCK_OPNAME':
        downloadExcelWorkbook(`laporan-stok-opname-${tenantSlug}.xls`, [
          {
            name: 'Laporan Stok Opname',
            headers: [
              'No. Sesi',
              'Tanggal',
              'Cabang',
              'Nama Barang',
              'SKU',
              'Satuan',
              'Stok Sistem',
              'Hitungan Fisik',
              'Selisih',
              'Nilai Selisih (Rp)',
            ],
            rows: opnameReport.rows.map((r) => [
              r.sessionNumber,
              r.sessionDate,
              r.branchName,
              r.productName,
              r.sku,
              r.unit,
              Number(r.systemQty),
              Number(r.physicalQty),
              Number(r.varianceQty),
              Number(new Decimal(r.varianceValue).toFixed(0)),
            ]),
          },
        ]);
        break;
      case 'FINANCE': {
        const grossProfitDec = new Decimal(financeReport.tier2.totalRevenue || '0').minus(
          new Decimal(financeReport.tier2.totalCogs || '0')
        );
        downloadExcelWorkbook(`laporan-keuangan-${tenantSlug}.xls`, [
          {
            name: 'Laba Rugi & Neraca',
            headers: ['Bagian', 'Pos Keuangan', 'Nominal (Rp)'],
            rows: [
              ['Laba Rugi', 'Pendapatan Usaha', Number(new Decimal(financeReport.tier2.totalRevenue).toFixed(0))],
              ['Laba Rugi', 'Harga Pokok Penjualan (HPP)', Number(new Decimal(financeReport.tier2.totalCogs).toFixed(0))],
              ['Laba Rugi', 'Laba Kotor', Number(grossProfitDec.toFixed(0))],
              ['Laba Rugi', 'Biaya Operasional', Number(new Decimal(financeReport.tier2.totalExpenses).toFixed(0))],
              ['Laba Rugi', 'Laba Bersih', Number(new Decimal(financeReport.tier2.netIncome).toFixed(0))],
              ['Neraca', 'Total Aset', Number(new Decimal(financeReport.tier2.totalAssets).toFixed(0))],
              ['Neraca', 'Total Kewajiban', Number(new Decimal(financeReport.tier2.totalLiabilities).toFixed(0))],
              ['Neraca', 'Ekuitas / Modal Bersih', Number(new Decimal(financeReport.tier2.totalEquity).toFixed(0))],
              ['Arus Kas', 'Uang Masuk', Number(new Decimal(financeReport.tier1.cashInTotal).toFixed(0))],
              ['Arus Kas', 'Uang Keluar', Number(new Decimal(financeReport.tier1.cashOutTotal).toFixed(0))],
              ['Arus Kas', 'Sisa Kas Bersih', Number(new Decimal(financeReport.tier1.netCashFlow).toFixed(0))],
            ],
          },
        ]);
        break;
      }
    }
    flashNotice(`File Excel ${REPORT_HEADER_META[section].title} berhasil diunduh.`);
  };

  const handleExportPdfOrWa = async (mode: 'download' | 'share_wa') => {
    const meta = REPORT_HEADER_META[section];
    let periodLabel = salesReport.periodLabel;
    let kpis: Array<{ label: string; value: string; sub?: string }> = [];
    let sections: Array<{
      title: string;
      rows: Array<{ label: string; value: string; bold?: boolean; tone?: 'neutral' | 'positive' | 'negative' }>;
    }> = [];
    let shareSummary = '';

    if (section === 'SALES') {
      periodLabel = salesReport.periodLabel;
      kpis = [
        { label: 'Total Omzet', value: formatRupiah(salesReport.netSales) },
        { label: 'Transaksi Lunas', value: `${salesReport.paidOrdersCount} nota` },
        { label: 'Rata-rata Nota', value: formatRupiah(salesReport.averageTicket) },
        { label: 'Est. Laba Kotor', value: formatRupiah(salesReport.estimatedGrossProfit) },
      ];
      sections = [
        {
          title: 'Ringkasan Metode Pembayaran',
          rows: salesReport.paymentBreakdown.map((m) => ({
            label: `${m.label} (${m.count} transaksi)`,
            value: formatRupiah(m.totalAmount),
          })),
        },
        {
          title: 'Produk Terlaris (Top 15)',
          rows: salesReport.topProducts.slice(0, 15).map((p) => ({
            label: `${p.productName} (${Number(p.qtySold)} terjual)`,
            value: formatRupiah(p.revenue),
            tone: 'positive',
          })),
        },
      ];
      shareSummary = `${meta.title} - ${tenantName}\nPeriode: ${periodLabel}\nOmzet: ${formatRupiah(salesReport.netSales)} (${salesReport.paidOrdersCount} transaksi).`;
    } else if (section === 'STOCK_SUMMARY') {
      periodLabel = `Per Tanggal ${stockSummary.asOfDate}`;
      kpis = [
        { label: 'Jenis Barang', value: `${stockSummary.totalSkus} item` },
        { label: 'Total Unit', value: Number(stockSummary.totalUnits).toLocaleString('id-ID') },
        { label: 'Nilai Modal Stok', value: formatRupiah(stockSummary.totalInventoryValue) },
        {
          label: 'Habis / Menipis',
          value: `${stockSummary.outOfStockCount} / ${stockSummary.lowStockCount}`,
        },
      ];
      sections = [
        {
          title: 'Daftar Sisa Stok Barang',
          rows: stockSummary.rows.slice(0, 60).map((r) => ({
            label: `${r.name} [${r.status}]`,
            value: `${Number(r.totalQty)} ${r.unit} · ${formatRupiah(r.inventoryValue)}`,
            tone: r.status === 'HABIS' || r.status === 'MENIPIS' ? 'negative' : 'neutral',
          })),
        },
      ];
      shareSummary = `${meta.title} - ${tenantName} (${stockSummary.asOfDate})\nTotal Nilai Stok: ${formatRupiah(stockSummary.totalInventoryValue)} | Habis: ${stockSummary.outOfStockCount}, Menipis: ${stockSummary.lowStockCount}.`;
    } else if (section === 'STOCK_MOVEMENT') {
      periodLabel = stockMovement.periodLabel;
      kpis = [
        { label: 'Total Aktivitas', value: `${stockMovement.totalEvents} catatan` },
        { label: 'Total Masuk', value: `+${Number(stockMovement.totalQtyIn).toLocaleString('id-ID')}` },
        { label: 'Total Keluar', value: `-${Number(stockMovement.totalQtyOut).toLocaleString('id-ID')}` },
        { label: 'Selisih Bersih', value: Number(stockMovement.netQtyChange).toLocaleString('id-ID') },
      ];
      sections = [
        {
          title: 'Rincian Pergerakan Barang',
          rows: stockMovement.rows.slice(0, 60).map((r) => {
            const inN = Number(r.qtyIn);
            const outN = Number(r.qtyOut);
            return {
              label: `${r.createdAt.slice(0, 10)} · ${r.productName} (${r.activityLabel})`,
              value:
                inN > 0
                  ? `Masuk +${inN} ${r.unit} | Sisa ${Number(r.currentStockSnapshot)} ${r.unit}`
                  : `Keluar -${outN} ${r.unit} | Sisa ${Number(r.currentStockSnapshot)} ${r.unit}`,
              tone: inN > 0 ? 'positive' : 'negative',
            };
          }),
        },
      ];
      shareSummary = `${meta.title} - ${tenantName}\nPeriode: ${periodLabel}\nMasuk: +${Number(stockMovement.totalQtyIn)} | Keluar: -${Number(stockMovement.totalQtyOut)}.`;
    } else if (section === 'FMI_SMI_DMI') {
      periodLabel = `Analisis ${fmiLookbackDays} Hari Terakhir`;
      kpis = [
        { label: 'FMI (Cepat Laku)', value: `${fmiReport.fmiCount} item` },
        { label: 'SMI (Sedang)', value: `${fmiReport.smiCount} item` },
        { label: 'DMI (Mengendap)', value: `${fmiReport.dmiCount} item` },
        { label: 'Modal di DMI', value: formatRupiah(fmiReport.dmiStockValue) },
      ];
      sections = [
        {
          title: 'Klasifikasi & Saran Keputusan',
          rows: fmiReport.items.slice(0, 60).map((it) => ({
            label: `[${it.classification}] ${it.name} (Terjual ${Number(it.unitsSold)})`,
            value: `Stok ${Number(it.totalQty)} · ${formatRupiah(it.stockValue)}`,
            tone:
              it.classification === 'FMI'
                ? 'positive'
                : it.classification === 'DMI'
                ? 'negative'
                : 'neutral',
          })),
        },
      ];
      shareSummary = `${meta.title} - ${tenantName}\nFMI: ${fmiReport.fmiCount} | SMI: ${fmiReport.smiCount} | DMI: ${fmiReport.dmiCount} (Modal mengendap: ${formatRupiah(fmiReport.dmiStockValue)}).`;
    } else if (section === 'STOCK_OPNAME') {
      periodLabel = `${opnameReport.totalSessions} Sesi Opname`;
      kpis = [
        { label: 'Sesi Disetujui', value: `${opnameReport.approvedSessions}/${opnameReport.totalSessions}` },
        { label: 'Item Sesuai', value: `${opnameReport.matchedCount} item` },
        { label: 'Kurang / Lebih', value: `${opnameReport.shortageCount} / ${opnameReport.surplusCount}` },
        { label: 'Nilai Selisih', value: formatRupiah(opnameReport.netVarianceValue) },
      ];
      sections = [
        {
          title: 'Hasil Audit Stok Opname',
          rows: opnameReport.rows.slice(0, 60).map((r) => {
            const diff = Number(r.varianceQty);
            return {
              label: `${r.sessionNumber} · ${r.productName}`,
              value: `Sistem ${Number(r.systemQty)} · Fisik ${Number(r.physicalQty)} (${diff > 0 ? '+' : ''}${diff} ${r.unit})`,
              tone: diff < 0 ? 'negative' : diff > 0 ? 'positive' : 'neutral',
            };
          }),
        },
      ];
      shareSummary = `${meta.title} - ${tenantName}\nTotal Item Dicek: ${opnameReport.totalItemsChecked} | Nilai Selisih: ${formatRupiah(opnameReport.netVarianceValue)}.`;
    } else {
      const grossProfitStr = new Decimal(financeReport.tier2.totalRevenue || '0')
        .minus(new Decimal(financeReport.tier2.totalCogs || '0'))
        .toFixed(4);
      periodLabel = 'Posisi Pembukuan Terkini';
      kpis = [
        { label: 'Pendapatan Usaha', value: formatRupiah(financeReport.tier2.totalRevenue) },
        { label: 'Laba Bersih', value: formatRupiah(financeReport.tier2.netIncome) },
        { label: 'Total Aset', value: formatRupiah(financeReport.tier2.totalAssets) },
        { label: 'Kas Bersih', value: formatRupiah(financeReport.tier1.netCashFlow) },
      ];
      sections = [
        {
          title: 'Laporan Laba Rugi',
          rows: [
            { label: 'Pendapatan Usaha', value: formatRupiah(financeReport.tier2.totalRevenue) },
            { label: 'Harga Pokok Penjualan (HPP)', value: `-${formatRupiah(financeReport.tier2.totalCogs)}`, tone: 'negative' },
            { label: 'Laba Kotor', value: formatRupiah(grossProfitStr), bold: true },
            { label: 'Biaya Operasional', value: `-${formatRupiah(financeReport.tier2.totalExpenses)}`, tone: 'negative' },
            {
              label: 'Laba Bersih Usaha',
              value: formatRupiah(financeReport.tier2.netIncome),
              bold: true,
              tone: new Decimal(financeReport.tier2.netIncome).gte(0) ? 'positive' : 'negative',
            },
          ],
        },
        {
          title: 'Laporan Posisi Keuangan (Neraca)',
          rows: [
            { label: 'Total Aset', value: formatRupiah(financeReport.tier2.totalAssets), bold: true },
            { label: 'Total Kewajiban (Hutang)', value: formatRupiah(financeReport.tier2.totalLiabilities) },
            { label: 'Total Ekuitas (Modal)', value: formatRupiah(financeReport.tier2.totalEquity), bold: true },
          ],
        },
        {
          title: 'Ringkasan Arus Kas',
          rows: [
            { label: 'Total Kas Masuk', value: formatRupiah(financeReport.tier1.cashInTotal), tone: 'positive' },
            { label: 'Total Kas Keluar', value: `-${formatRupiah(financeReport.tier1.cashOutTotal)}`, tone: 'negative' },
            { label: 'Arus Kas Bersih', value: formatRupiah(financeReport.tier1.netCashFlow), bold: true },
          ],
        },
      ];
      shareSummary = `${meta.title} - ${tenantName}\nPendapatan: ${formatRupiah(financeReport.tier2.totalRevenue)} | Laba Bersih: ${formatRupiah(financeReport.tier2.netIncome)} | Total Aset: ${formatRupiah(financeReport.tier2.totalAssets)}.`;
    }

    const doc = buildStructuredReportPdfDoc({
      tenantName,
      reportTitle: meta.title,
      periodLabel,
      kpis,
      sections,
    });
    const fileName = `${slugifyPdfFilenamePart(meta.title)}-${tenantSlug}.pdf`;
    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: meta.title,
      shareText: shareSummary,
      mode,
    });
    flashNotice(res.message);
  };

  const filteredStockRows = useMemo(
    () =>
      stockStatusFilter === 'ALL'
        ? stockSummary.rows
        : stockSummary.rows.filter((r) => r.status === stockStatusFilter),
    [stockSummary.rows, stockStatusFilter]
  );

  const filteredFmiRows = useMemo(
    () =>
      fmiSpeedFilter === 'ALL'
        ? fmiReport.items
        : fmiReport.items.filter((it) => it.classification === fmiSpeedFilter),
    [fmiReport.items, fmiSpeedFilter]
  );

  const headerMeta = REPORT_HEADER_META[section];

  return (
    <AppShell
      title={headerMeta.title}
      subtitle={headerMeta.subtitle}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="report-export-excel-btn"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
            <span>Excel</span>
          </button>
          <button
            type="button"
            data-testid="report-export-pdf-btn"
            onClick={() => void handleExportPdfOrWa('download')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5 text-rose-600" strokeWidth={1.75} />
            <span>PDF</span>
          </button>
          <button
            type="button"
            data-testid="report-share-wa-btn"
            onClick={() => void handleExportPdfOrWa('share_wa')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Kirim PDF via WA</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5" data-testid={`report-view-${section.toLowerCase()}`}>
        {notice && (
          <div
            role="status"
            className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            <span>{notice}</span>
          </div>
        )}

        {/* 1. LAPORAN PENJUALAN & TRANSAKSI */}
        {section === 'SALES' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap gap-1 bg-stone-100 p-1 rounded-lg border border-stone-200">
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPeriod(opt.value)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                      period === opt.value
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-stone-500">{salesReport.periodLabel}</span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Total Omzet Bersih</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  {formatRupiah(salesReport.netSales)}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Transaksi Lunas</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {salesReport.paidOrdersCount} nota
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Rata-rata Belanja</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {formatRupiah(salesReport.averageTicket)}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Estimasi Laba Kotor</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {formatRupiah(salesReport.estimatedGrossProfit)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-200">
                  <h2 className="text-sm font-bold text-stone-900">Ringkasan Metode Pembayaran</h2>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
                    <tr>
                      <th className="py-2.5 px-4">Metode</th>
                      <th className="py-2.5 px-4 text-right">Transaksi</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {salesReport.paymentBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-stone-500">
                          Belum ada transaksi pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      salesReport.paymentBreakdown.map((pm) => (
                        <tr key={pm.methodKey}>
                          <td className="py-2.5 px-4 font-medium text-stone-900">{pm.label}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-600">
                            {pm.count}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-stone-900">
                            {formatRupiah(pm.totalAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-200">
                  <h2 className="text-sm font-bold text-stone-900">Produk / Layanan Terlaris</h2>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
                    <tr>
                      <th className="py-2.5 px-4">Nama Item</th>
                      <th className="py-2.5 px-4 text-right">Terjual</th>
                      <th className="py-2.5 px-4 text-right">Omzet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {salesReport.topProducts.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-stone-500">
                          Belum ada penjualan item pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      salesReport.topProducts.slice(0, 10).map((item) => (
                        <tr key={item.productId}>
                          <td className="py-2.5 px-4 font-medium text-stone-900">
                            {item.productName}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-600">
                            {Number(item.qtySold).toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            {formatRupiah(item.revenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 2. LAPORAN SISA STOK HARI INI */}
        {section === 'STOCK_SUMMARY' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Total Jenis Barang</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {stockSummary.totalSkus} item
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Total Nilai Modal Stok</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  {formatRupiah(stockSummary.totalInventoryValue)}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Stok Habis</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-700">
                  {stockSummary.outOfStockCount} item
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Stok Menipis</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-700">
                  {stockSummary.lowStockCount} item
                </p>
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap gap-1 bg-stone-100 p-1 rounded-lg">
                  {(['ALL', 'HABIS', 'MENIPIS', 'AMAN'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStockStatusFilter(st)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                        stockStatusFilter === st
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {st === 'ALL'
                        ? `Semua (${stockSummary.rows.length})`
                        : st === 'HABIS'
                        ? `Habis (${stockSummary.outOfStockCount})`
                        : st === 'MENIPIS'
                        ? `Menipis (${stockSummary.lowStockCount})`
                        : `Aman (${stockSummary.healthyCount})`}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-mono text-stone-500">
                  Posisi: {stockSummary.asOfDate}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
                    <tr>
                      <th className="py-2.5 px-4">Barang &amp; Kategori</th>
                      <th className="py-2.5 px-4 text-right">Gudang</th>
                      <th className="py-2.5 px-4 text-right">Rak</th>
                      <th className="py-2.5 px-4 text-right">Total Sisa</th>
                      <th className="py-2.5 px-4 text-right">Nilai Modal</th>
                      <th className="py-2.5 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredStockRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-stone-500">
                          Tidak ada barang pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredStockRows.map((row) => (
                        <tr key={row.productId}>
                          <td className="py-2.5 px-4">
                            <p className="font-semibold text-stone-900">{row.name}</p>
                            <p className="text-[11px] text-stone-500 font-mono">
                              {row.sku} · {row.categoryName}
                            </p>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-600">
                            {Number(row.warehouseQty).toLocaleString('id-ID')} {row.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-600">
                            {Number(row.shelfQty).toLocaleString('id-ID')} {row.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-stone-900">
                            {Number(row.totalQty).toLocaleString('id-ID')} {row.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-800">
                            {formatRupiah(row.inventoryValue)}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <span
                              className={`text-xs font-semibold ${
                                row.status === 'HABIS'
                                  ? 'text-rose-700'
                                  : row.status === 'MENIPIS'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {row.status === 'HABIS'
                                ? 'Habis'
                                : row.status === 'MENIPIS'
                                ? 'Menipis'
                                : 'Aman'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 3. LAPORAN PERGERAKAN BARANG */}
        {section === 'STOCK_MOVEMENT' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter periode pergerakan"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as ReportPeriodFilter)}
                  className="px-3 py-1.5 text-xs border border-stone-200 rounded-lg bg-white"
                >
                  {PERIOD_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter barang"
                  value={movementProdId}
                  onChange={(e) => setMovementProdId(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-stone-200 rounded-lg bg-white max-w-[240px]"
                >
                  <option value="">Semua Barang</option>
                  {activeWorkspace.products
                    .filter((p) => p.itemType !== 'SERVICE_FREELANCE')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                </select>
              </div>
              <span className="text-xs text-stone-500">{stockMovement.periodLabel}</span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Total Catatan</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {stockMovement.totalEvents}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-emerald-700">Jumlah Masuk</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  +{Number(stockMovement.totalQtyIn).toLocaleString('id-ID')}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-rose-700">Jumlah Keluar</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-700">
                  -{Number(stockMovement.totalQtyOut).toLocaleString('id-ID')}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Selisih Bersih</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {Number(stockMovement.netQtyChange).toLocaleString('id-ID')}
                </p>
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
                  <tr>
                    <th className="py-2.5 px-4">Waktu</th>
                    <th className="py-2.5 px-4">Barang</th>
                    <th className="py-2.5 px-4">Aktivitas</th>
                    <th className="py-2.5 px-4 text-right">Jumlah Masuk</th>
                    <th className="py-2.5 px-4 text-right">Jumlah Keluar</th>
                    <th className="py-2.5 px-4 text-right">Sisa Kini</th>
                    <th className="py-2.5 px-4">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {stockMovement.rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-stone-500">
                        Belum ada catatan pergerakan barang pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    stockMovement.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-stone-500 whitespace-nowrap">
                          {r.createdAt.slice(0, 10)} {r.createdAt.slice(11, 16)}
                        </td>
                        <td className="py-2.5 px-4">
                          <p className="font-semibold text-stone-900">{r.productName}</p>
                          <p className="text-[11px] font-mono text-stone-500">{r.sku}</p>
                        </td>
                        <td className="py-2.5 px-4 text-stone-700 whitespace-nowrap">
                          {r.activityLabel}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                          {Number(r.qtyIn) > 0 ? (
                            <span className="inline-flex items-center gap-0.5">
                              <ArrowDownLeft className="w-3 h-3" strokeWidth={1.75} />
                              {Number(r.qtyIn).toLocaleString('id-ID')} {r.unit}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                          {Number(r.qtyOut) > 0 ? (
                            <span className="inline-flex items-center gap-0.5">
                              <ArrowUpRight className="w-3 h-3" strokeWidth={1.75} />
                              {Number(r.qtyOut).toLocaleString('id-ID')} {r.unit}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-stone-900 whitespace-nowrap">
                          {Number(r.currentStockSnapshot).toLocaleString('id-ID')} {r.unit}
                        </td>
                        <td className="py-2.5 px-4 text-stone-600">{r.notes}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. LAPORAN FMI, SMI & DMI */}
        {section === 'FMI_SMI_DMI' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap gap-1 bg-stone-100 p-1 rounded-lg border border-stone-200">
                {(['ALL', 'FMI', 'SMI', 'DMI'] as const).map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setFmiSpeedFilter(cls)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                      fmiSpeedFilter === cls
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {cls === 'ALL'
                      ? `Semua (${fmiReport.items.length})`
                      : cls === 'FMI'
                      ? `FMI · Cepat (${fmiReport.fmiCount})`
                      : cls === 'SMI'
                      ? `SMI · Sedang (${fmiReport.smiCount})`
                      : `DMI · Lambat (${fmiReport.dmiCount})`}
                  </button>
                ))}
              </div>
              <select
                aria-label="Rentang analisis FMI"
                value={fmiLookbackDays}
                onChange={(e) => setFmiLookbackDays(Number(e.target.value))}
                className="px-3 py-1.5 text-xs border border-stone-200 rounded-lg bg-white"
              >
                <option value={30}>30 Hari Terakhir</option>
                <option value={60}>60 Hari Terakhir</option>
                <option value={90}>90 Hari Terakhir</option>
              </select>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-emerald-700">FMI (Cepat Laku)</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  {fmiReport.fmiCount} item
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Prioritas restok</p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-600">SMI (Laku Sedang)</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {fmiReport.smiCount} item
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Belanja normal</p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-amber-700">DMI (Lambat / Mengendap)</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-700">
                  {fmiReport.dmiCount} item
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Perlu promo / kurangi beli</p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-rose-700">Modal Mengendap (DMI)</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-700">
                  {formatRupiah(fmiReport.dmiStockValue)}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Dana tertahan di stok</p>
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
                  <tr>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Barang</th>
                    <th className="py-2.5 px-4 text-right">Terjual ({fmiLookbackDays} hr)</th>
                    <th className="py-2.5 px-4 text-right">Sisa Stok</th>
                    <th className="py-2.5 px-4 text-right">Nilai Stok</th>
                    <th className="py-2.5 px-4">Saran Keputusan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredFmiRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-stone-500">
                        Belum ada data produk untuk klasifikasi FMI, SMI &amp; DMI.
                      </td>
                    </tr>
                  ) : (
                    filteredFmiRows.map((it) => (
                      <tr key={it.productId}>
                        <td className="py-2.5 px-4 font-mono font-bold">
                          <span
                            className={
                              it.classification === 'FMI'
                                ? 'text-emerald-700'
                                : it.classification === 'DMI'
                                ? 'text-rose-700'
                                : 'text-stone-700'
                            }
                          >
                            {it.classification}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <p className="font-semibold text-stone-900">{it.name}</p>
                          <p className="text-[11px] font-mono text-stone-500">{it.sku}</p>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-800">
                          {Number(it.unitsSold).toLocaleString('id-ID')} {it.unit}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-700">
                          {Number(it.totalQty).toLocaleString('id-ID')} {it.unit}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-900">
                          {formatRupiah(it.stockValue)}
                        </td>
                        <td className="py-2.5 px-4 text-stone-600">{it.recommendation}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 5. LAPORAN STOK OPNAME */}
        {section === 'STOCK_OPNAME' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                aria-label="Filter sesi opname"
                value={opnameSessionId}
                onChange={(e) => setOpnameSessionId(e.target.value)}
                className="px-3 py-1.5 text-xs border border-stone-200 rounded-lg bg-white"
              >
                <option value="">Semua Sesi Opname ({opnameSessions.length})</option>
                {opnameSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sessionNumber} · {s.branchName} ({s.status === 'APPROVED' ? 'Selesai' : 'Draft'})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => navigate('/stock-opname')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
              >
                <span>Buka Input Stok Opname</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Total Sesi</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {opnameReport.totalSessions}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-emerald-700">Item Sesuai</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  {opnameReport.matchedCount}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-rose-700">Selisih Kurang / Lebih</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-700">
                  {opnameReport.shortageCount} / {opnameReport.surplusCount}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Nilai Selisih Total</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {formatRupiah(opnameReport.netVarianceValue)}
                </p>
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
                  <tr>
                    <th className="py-2.5 px-4">Sesi &amp; Tanggal</th>
                    <th className="py-2.5 px-4">Barang</th>
                    <th className="py-2.5 px-4 text-right">Stok Sistem</th>
                    <th className="py-2.5 px-4 text-right">Hitungan Fisik</th>
                    <th className="py-2.5 px-4 text-right">Selisih</th>
                    <th className="py-2.5 px-4 text-right">Nilai Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {opnameReport.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-stone-500">
                        Belum ada riwayat Stok Opname. Mulai sesi pertama di menu Stok Opname.
                      </td>
                    </tr>
                  ) : (
                    opnameReport.rows.map((r, i) => {
                      const diff = Number(r.varianceQty);
                      return (
                        <tr key={`${r.sessionId}-${r.productId}-${i}`}>
                          <td className="py-2.5 px-4 font-mono text-stone-600 whitespace-nowrap">
                            <p className="font-semibold text-stone-900">{r.sessionNumber}</p>
                            <p className="text-[11px] text-stone-500">{r.sessionDate}</p>
                          </td>
                          <td className="py-2.5 px-4">
                            <p className="font-semibold text-stone-900">{r.productName}</p>
                            <p className="text-[11px] font-mono text-stone-500">{r.sku}</p>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-600">
                            {Number(r.systemQty).toLocaleString('id-ID')} {r.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-stone-900">
                            {Number(r.physicalQty).toLocaleString('id-ID')} {r.unit}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                              diff < 0
                                ? 'text-rose-700'
                                : diff > 0
                                ? 'text-emerald-700'
                                : 'text-stone-500'
                            }`}
                          >
                            {diff > 0 ? '+' : ''}
                            {diff.toLocaleString('id-ID')} {r.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-stone-900">
                            {formatRupiah(r.varianceValue)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 6. LAPORAN KEUANGAN (LABA RUGI, NERACA & ARUS KAS) */}
        {section === 'FINANCE' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Pendapatan Usaha</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {formatRupiah(financeReport.tier2.totalRevenue)}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Laba Bersih</p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    new Decimal(financeReport.tier2.netIncome).gte(0)
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {formatRupiah(financeReport.tier2.netIncome)}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Total Aset</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-stone-900">
                  {formatRupiah(financeReport.tier2.totalAssets)}
                </p>
              </div>
              <div className="bg-white p-4">
                <p className="text-[11px] font-medium text-stone-500">Arus Kas Bersih</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  {formatRupiah(financeReport.tier1.netCashFlow)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Laba Rugi */}
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-stone-900 pb-2 border-b border-stone-100">
                  Laporan Laba Rugi
                </h2>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-stone-600">Pendapatan Usaha</span>
                    <span className="font-mono tabular-nums font-medium text-stone-900">
                      {formatRupiah(financeReport.tier2.totalRevenue)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Harga Pokok (HPP)</span>
                    <span className="font-mono tabular-nums text-rose-700">
                      -{formatRupiah(financeReport.tier2.totalCogs)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-stone-100 font-semibold">
                    <span className="text-stone-800">Laba Kotor</span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatRupiah(
                        new Decimal(financeReport.tier2.totalRevenue || '0')
                          .minus(new Decimal(financeReport.tier2.totalCogs || '0'))
                          .toFixed(4)
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Biaya Operasional</span>
                    <span className="font-mono tabular-nums text-rose-700">
                      -{formatRupiah(financeReport.tier2.totalExpenses)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-stone-200 font-bold text-sm">
                    <span className="text-stone-900">Laba Bersih</span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      {formatRupiah(financeReport.tier2.netIncome)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Neraca */}
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-stone-900 pb-2 border-b border-stone-100">
                  Laporan Posisi Keuangan (Neraca)
                </h2>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-stone-600">Total Aset</span>
                    <span className="font-mono tabular-nums font-bold text-stone-900">
                      {formatRupiah(financeReport.tier2.totalAssets)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Total Kewajiban</span>
                    <span className="font-mono tabular-nums text-stone-800">
                      {formatRupiah(financeReport.tier2.totalLiabilities)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-stone-200 font-bold text-sm">
                    <span className="text-stone-900">Ekuitas / Modal Bersih</span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      {formatRupiah(financeReport.tier2.totalEquity)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Arus Kas */}
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-stone-900 pb-2 border-b border-stone-100">
                  Ringkasan Arus Kas
                </h2>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-stone-600">Total Uang Masuk</span>
                    <span className="font-mono tabular-nums font-medium text-emerald-700">
                      +{formatRupiah(financeReport.tier1.cashInTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Total Uang Keluar</span>
                    <span className="font-mono tabular-nums text-rose-700">
                      -{formatRupiah(financeReport.tier1.cashOutTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-stone-200 font-bold text-sm">
                    <span className="text-stone-900">Kas Bersih</span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatRupiah(financeReport.tier1.netCashFlow)}
                    </span>
                  </div>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => navigate('/accounting')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    <span>Buka Buku Besar &amp; Jurnal Umum</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
