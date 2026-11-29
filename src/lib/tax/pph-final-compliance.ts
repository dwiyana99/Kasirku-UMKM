/**
 * KasirAkun UMKM — Modul Kepatuhan Pajak: PPh Final UMKM 0,5% & Rekapitulasi DJP
 *
 * Strictly uses Decimal.js (NUMERIC(19, 4)) with zero floating-point arithmetic.
 * Implements PP No. 20 Tahun 2026 (jo. PP 55/2022) monthly gross turnover recapitulation:
 * - WP_OP: Cumulative annual turnover up to Rp500.000.000 is exempt (0%). Above Rp500jt -> 0,5% final.
 * - PT_PERORANGAN: 0,5% final from Rupiah 1 while cumulative turnover <= Rp4,8 Miliar/tahun.
 * - Excludes VOID/UNPAID orders and strictly excludes collected PB1/PPN taxes from gross omzet.
 * - Generates DJP-ready monthly recapitulation reports (CSV & JSON) with KAP 411128 / KJS 420
 *   and statutory due date (tanggal 15 bulan berikutnya).
 */

import Decimal from 'decimal.js';
import type { BusinessVertical, Order, TaxEntityType } from '../../types/domain.ts';
import {
  PPH_FINAL_RATE,
  UMKM_ANNUAL_CAP,
  WP_OP_EXEMPT_THRESHOLD,
} from './indonesia-tax-engine.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export const DJP_KAP_PPH_FINAL = '411128';
export const DJP_KJS_UMKM_SETOR_SENDIRI = '420';

export const INDONESIAN_MONTHS = [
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
] as const;

export type MonthlyTaxComplianceStatus =
  | 'BEBAS_500JT'
  | 'WAJIB_SETOR'
  | 'NIHIL'
  | 'NON_FINAL_05';

export interface MonthlyPphFinalRow {
  monthIndex: number; // 1..12
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g., "November 2026"
  monthShortName: string; // e.g., "Nov"
  orderCount: number;
  appTurnover: string; // Omzet dari transaksi POS/Invoice lunas di aplikasi (NUMERIC 19,4)
  manualAdjustment: string; // Omzet tambahan / luar aplikasi (NUMERIC 19,4)
  grossTurnover: string; // appTurnover + manualAdjustment (NUMERIC 19,4)
  cumulativeBefore: string; // Akumulasi omzet sebelum bulan ini
  cumulativeAfter: string; // Akumulasi omzet s.d. bulan ini
  exemptPortion: string; // Bagian bebas pajak Rp500jt WP OP pada bulan ini
  taxableTurnover: string; // DPP PPh Final 0,5% bulan ini
  pphFinalRatePct: string; // "0.5" or "0.0"
  pphFinalPayable: string; // PPh Final 0,5% terutang (dibulatkan ke bawah satuan Rupiah sesuai DJP)
  kap: string; // 411128
  kjs: string; // 420
  dueDateIso: string; // YYYY-MM-15 bulan berikutnya
  dueDateLabel: string; // "15 Des 2026"
  status: MonthlyTaxComplianceStatus;
  statusLabel: string;
}

export interface DailyTurnoverRow {
  dateIso: string; // YYYY-MM-DD
  dateLabel: string; // e.g. "28 Nov 2026"
  orderCount: number;
  grossTurnover: string;
  taxExcluded: string; // PB1/PPN yang dipisahkan dari omzet
}

export interface AnnualPphFinalRecap {
  year: number;
  taxEntity: TaxEntityType;
  vertical: BusinessVertical;
  isEligibleFinal05: boolean;
  hasWpOpExemption500M: boolean;
  ineligibilityReason: string | null;
  priorYearCarryOpening: string;
  months: MonthlyPphFinalRow[];
  totalOrders: number;
  totalAnnualGrossTurnover: string;
  totalExemptPortion: string;
  totalTaxableTurnover: string;
  totalAnnualPphPayable: string;
  remainingWpOpExemption: string;
  exemptionUsedPct: number;
  exceedsUmkmCap48B: boolean;
}

/**
 * Extracts pure gross turnover (peredaran bruto) from an Order strictly excluding
 * PB1/PPN taxes collected on behalf of the government.
 */
export function extractOrderDjpTurnover(order: Order): Decimal {
  if (order.paymentStatus !== 'PAID') return new Decimal(0);
  const subtotal = new Decimal(order.subtotal || '0');
  const discount = new Decimal(order.discountAmount || '0');
  const service = new Decimal(order.serviceCharge || '0');
  const netRevenue = subtotal.minus(discount).plus(service);
  return Decimal.max(new Decimal(0), netRevenue);
}

export function formatDueDateForMonth(year: number, monthIndex1to12: number): {
  dueDateIso: string;
  dueDateLabel: string;
} {
  const nextMonth = monthIndex1to12 === 12 ? 1 : monthIndex1to12 + 1;
  const nextYear = monthIndex1to12 === 12 ? year + 1 : year;
  const mm = String(nextMonth).padStart(2, '0');
  const shortMonth = INDONESIAN_MONTHS[nextMonth - 1].slice(0, 3);
  return {
    dueDateIso: `${nextYear}-${mm}-15`,
    dueDateLabel: `15 ${shortMonth} ${nextYear}`,
  };
}

export function checkPphFinal05Eligibility(
  vertical: BusinessVertical,
  taxEntity: TaxEntityType
): {
  isEligibleFinal05: boolean;
  hasWpOpExemption500M: boolean;
  ineligibilityReason: string | null;
} {
  if (vertical === 'FREELANCE') {
    return {
      isEligibleFinal05: false,
      hasWpOpExemption500M: false,
      ineligibilityReason:
        'Pekerjaan Bebas / Jasa Profesional (Pasal 56 PP 20/2026) dikecualikan dari PPh Final 0,5% dan wajib menggunakan tarif umum Pasal 17 / NPPN.',
    };
  }
  if (vertical === 'KOST_KONTRAKAN' || vertical === 'SEWA_GARASI') {
    return {
      isEligibleFinal05: false,
      hasWpOpExemption500M: false,
      ineligibilityReason:
        'Sewa tanah & bangunan (Kost/Kontrakan/Garasi) tunduk pada PPh Final Pasal 4 ayat (2) tarif 10%, bukan PPh Final UMKM 0,5%.',
    };
  }
  if (taxEntity === 'CV_FIRMA' || taxEntity === 'PT_BIASA') {
    return {
      isEligibleFinal05: false,
      hasWpOpExemption500M: false,
      ineligibilityReason:
        'Entitas CV/Firma atau PT Biasa baru pasca PP 20/2026 menggunakan tarif PPh Badan umum Pasal 17 / Fasilitas Pasal 31E (11% efektif).',
    };
  }
  if (taxEntity === 'WP_OP') {
    return {
      isEligibleFinal05: true,
      hasWpOpExemption500M: true,
      ineligibilityReason: null,
    };
  }
  // PT_PERORANGAN
  return {
    isEligibleFinal05: true,
    hasWpOpExemption500M: false,
    ineligibilityReason: null,
  };
}

/**
 * Computes full 12-month PPh Final 0,5% compliance schedule for a fiscal year.
 */
export function buildAnnualPphFinalRecap(params: {
  year: number;
  vertical: BusinessVertical;
  taxEntity: TaxEntityType;
  orders: Order[];
  manualMonthlyAdjustments?: Record<string, string>;
  openingPriorMonthsTurnover?: string; // Optional YTD turnover already recorded before app usage
}): AnnualPphFinalRecap {
  const { year, vertical, taxEntity, orders } = params;
  const eligibility = checkPphFinal05Eligibility(vertical, taxEntity);
  const manualMap = params.manualMonthlyAdjustments ?? {};
  const openingPrior = Decimal.max(
    new Decimal(0),
    new Decimal(params.openingPriorMonthsTurnover || '0')
  );

  // Bucket paid orders by month (1..12) for the target year
  const monthlyAppSums = new Map<number, Decimal>();
  const monthlyCounts = new Map<number, number>();
  for (let m = 1; m <= 12; m += 1) {
    monthlyAppSums.set(m, new Decimal(0));
    monthlyCounts.set(m, 0);
  }

  for (const ord of orders) {
    if (ord.paymentStatus !== 'PAID') continue;
    const dt = new Date(ord.createdAt);
    if (Number.isNaN(dt.getTime())) continue;
    if (dt.getFullYear() !== year) continue;
    const m = dt.getMonth() + 1;
    const rev = extractOrderDjpTurnover(ord);
    monthlyAppSums.set(m, (monthlyAppSums.get(m) ?? new Decimal(0)).plus(rev));
    monthlyCounts.set(m, (monthlyCounts.get(m) ?? 0) + 1);
  }

  let runningCumulative = openingPrior;
  let totalOrders = 0;
  let totalAnnualGross = new Decimal(0);
  let totalExempt = new Decimal(0);
  let totalTaxable = new Decimal(0);
  let totalPph = new Decimal(0);

  const months: MonthlyPphFinalRow[] = [];

  for (let m = 1; m <= 12; m += 1) {
    const mm = String(m).padStart(2, '0');
    const monthKey = `${year}-${mm}`;
    const monthName = INDONESIAN_MONTHS[m - 1];
    const orderCount = monthlyCounts.get(m) ?? 0;
    const appTurnover = monthlyAppSums.get(m) ?? new Decimal(0);
    const rawManual = (manualMap[monthKey] ?? '').replace(/[^\d.]/g, '');
    const manualAdjustment = rawManual ? new Decimal(rawManual) : new Decimal(0);
    const grossTurnover = appTurnover.plus(manualAdjustment);

    const cumulativeBefore = runningCumulative;
    const cumulativeAfter = runningCumulative.plus(grossTurnover);
    runningCumulative = cumulativeAfter;

    let exemptPortion = new Decimal(0);
    let taxableTurnover = new Decimal(0);
    let pphPayable = new Decimal(0);
    let status: MonthlyTaxComplianceStatus = 'NIHIL';
    let statusLabel = 'Nihil (Rp0)';

    if (!eligibility.isEligibleFinal05) {
      status = 'NON_FINAL_05';
      statusLabel = 'Bukan Objek 0,5%';
    } else if (grossTurnover.lte(0)) {
      status = 'NIHIL';
      statusLabel = 'Nihil (Belum Ada Omzet)';
    } else if (eligibility.hasWpOpExemption500M) {
      const remainingExemptBefore = Decimal.max(
        new Decimal(0),
        WP_OP_EXEMPT_THRESHOLD.minus(cumulativeBefore)
      );
      exemptPortion = Decimal.min(grossTurnover, remainingExemptBefore);
      taxableTurnover = Decimal.max(new Decimal(0), grossTurnover.minus(exemptPortion));
      // DJP rounding rule: PPh Final terutang dibulatkan ke bawah ke satuan Rupiah penuh
      pphPayable = taxableTurnover.times(PPH_FINAL_RATE).toDecimalPlaces(0, Decimal.ROUND_FLOOR);

      if (taxableTurnover.lte(0)) {
        status = 'BEBAS_500JT';
        statusLabel = 'Bebas PPh (<= Rp500jt)';
      } else {
        status = 'WAJIB_SETOR';
        statusLabel = 'Wajib Setor 0,5%';
      }
    } else {
      // PT Perorangan: 0,5% flat from Rupiah 1
      taxableTurnover = grossTurnover;
      pphPayable = taxableTurnover.times(PPH_FINAL_RATE).toDecimalPlaces(0, Decimal.ROUND_FLOOR);
      status = pphPayable.gt(0) ? 'WAJIB_SETOR' : 'NIHIL';
      statusLabel = pphPayable.gt(0) ? 'Wajib Setor 0,5%' : 'Nihil (Rp0)';
    }

    const { dueDateIso, dueDateLabel } = formatDueDateForMonth(year, m);

    totalOrders += orderCount;
    totalAnnualGross = totalAnnualGross.plus(grossTurnover);
    totalExempt = totalExempt.plus(exemptPortion);
    totalTaxable = totalTaxable.plus(taxableTurnover);
    totalPph = totalPph.plus(pphPayable);

    months.push({
      monthIndex: m,
      monthKey,
      monthLabel: `${monthName} ${year}`,
      monthShortName: monthName.slice(0, 3),
      orderCount,
      appTurnover: appTurnover.toFixed(4),
      manualAdjustment: manualAdjustment.toFixed(4),
      grossTurnover: grossTurnover.toFixed(4),
      cumulativeBefore: cumulativeBefore.toFixed(4),
      cumulativeAfter: cumulativeAfter.toFixed(4),
      exemptPortion: exemptPortion.toFixed(4),
      taxableTurnover: taxableTurnover.toFixed(4),
      pphFinalRatePct: eligibility.isEligibleFinal05 ? '0.5' : '0.0',
      pphFinalPayable: pphPayable.toFixed(4),
      kap: DJP_KAP_PPH_FINAL,
      kjs: DJP_KJS_UMKM_SETOR_SENDIRI,
      dueDateIso,
      dueDateLabel,
      status,
      statusLabel,
    });
  }

  const finalYtd = openingPrior.plus(totalAnnualGross);
  const remainingWpOpExemption = eligibility.hasWpOpExemption500M
    ? Decimal.max(new Decimal(0), WP_OP_EXEMPT_THRESHOLD.minus(finalYtd))
    : new Decimal(0);
  const exemptionUsedPct = eligibility.hasWpOpExemption500M
    ? Math.min(100, Number(finalYtd.div(WP_OP_EXEMPT_THRESHOLD).times(100).toFixed(1)))
    : 100;

  return {
    year,
    taxEntity,
    vertical,
    isEligibleFinal05: eligibility.isEligibleFinal05,
    hasWpOpExemption500M: eligibility.hasWpOpExemption500M,
    ineligibilityReason: eligibility.ineligibilityReason,
    priorYearCarryOpening: openingPrior.toFixed(4),
    months,
    totalOrders,
    totalAnnualGrossTurnover: totalAnnualGross.toFixed(4),
    totalExemptPortion: totalExempt.toFixed(4),
    totalTaxableTurnover: totalTaxable.toFixed(4),
    totalAnnualPphPayable: totalPph.toFixed(4),
    remainingWpOpExemption: remainingWpOpExemption.toFixed(4),
    exemptionUsedPct,
    exceedsUmkmCap48B: finalYtd.gt(UMKM_ANNUAL_CAP),
  };
}

/**
 * Builds daily gross turnover breakdown for a specific Masa Pajak (YYYY-MM).
 */
export function buildDailyTurnoverForMonth(orders: Order[], year: number, monthIndex1to12: number): DailyTurnoverRow[] {
  const byDay = new Map<
    string,
    { orderCount: number; grossTurnover: Decimal; taxExcluded: Decimal }
  >();

  for (const ord of orders) {
    if (ord.paymentStatus !== 'PAID') continue;
    const dt = new Date(ord.createdAt);
    if (Number.isNaN(dt.getTime())) continue;
    if (dt.getFullYear() !== year || dt.getMonth() + 1 !== monthIndex1to12) continue;

    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const dateIso = `${yyyy}-${mm}-${dd}`;
    const existing = byDay.get(dateIso) ?? {
      orderCount: 0,
      grossTurnover: new Decimal(0),
      taxExcluded: new Decimal(0),
    };
    existing.orderCount += 1;
    existing.grossTurnover = existing.grossTurnover.plus(extractOrderDjpTurnover(ord));
    existing.taxExcluded = existing.taxExcluded.plus(new Decimal(ord.taxAmount || '0'));
    byDay.set(dateIso, existing);
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateIso, val]) => {
      const [y, m, d] = dateIso.split('-').map(Number);
      const shortMonth = INDONESIAN_MONTHS[(m || 1) - 1].slice(0, 3);
      return {
        dateIso,
        dateLabel: `${String(d).padStart(2, '0')} ${shortMonth} ${y}`,
        orderCount: val.orderCount,
        grossTurnover: val.grossTurnover.toFixed(4),
        taxExcluded: val.taxExcluded.toFixed(4),
      };
    });
}

function escapeCsvField(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

/**
 * Generates DJP-ready monthly PPh Final 0,5% CSV recapitulation file (UTF-8 BOM for Excel & Coretax).
 */
export function buildDjpPphFinalCsv(params: {
  tenantName: string;
  npwp16: string;
  nitku22: string;
  recap: AnnualPphFinalRecap;
  onlyMonthIndex?: number;
}): string {
  const header = [
    'TAHUN_PAJAK',
    'MASA_PAJAK',
    'NAMA_BULAN',
    'NPWP_16_NIK',
    'NITKU_22',
    'NAMA_WAJIB_PAJAK',
    'ENTITAS_PAJAK',
    'JUMLAH_TRANSAKSI',
    'OMZET_APLIKASI_RP',
    'OMZET_TAMBAHAN_RP',
    'OMZET_BRUTO_TOTAL_RP',
    'AKUMULASI_YTD_RP',
    'BAGIAN_BEBAS_500JT_RP',
    'DPP_KENA_PAJAK_RP',
    'TARIF_PERSEN',
    'PPH_FINAL_TERUTANG_RP',
    'KAP',
    'KJS',
    'JATUH_TEMPO_SETOR',
    'STATUS',
  ];

  const rows = params.recap.months
    .filter((m) => (params.onlyMonthIndex ? m.monthIndex === params.onlyMonthIndex : true))
    .map((m) => [
      String(params.recap.year),
      m.monthKey,
      m.monthLabel,
      params.npwp16 || '0000000000000000',
      params.nitku22 || '0000000000000000000000',
      escapeCsvField(params.tenantName),
      params.recap.taxEntity,
      String(m.orderCount),
      new Decimal(m.appTurnover).toFixed(0),
      new Decimal(m.manualAdjustment).toFixed(0),
      new Decimal(m.grossTurnover).toFixed(0),
      new Decimal(m.cumulativeAfter).toFixed(0),
      new Decimal(m.exemptPortion).toFixed(0),
      new Decimal(m.taxableTurnover).toFixed(0),
      m.pphFinalRatePct,
      new Decimal(m.pphFinalPayable).toFixed(0),
      m.kap,
      m.kjs,
      m.dueDateIso,
      m.status,
    ]);

  return `\uFEFF${[header, ...rows].map((r) => r.join(',')).join('\n')}`;
}

/**
 * Generates structured JSON payload ready for DJP Coretax archival / e-Billing verification.
 */
export function buildDjpPphFinalJson(params: {
  tenantName: string;
  npwp16: string;
  nitku22: string;
  address: string;
  recap: AnnualPphFinalRecap;
  selectedMonthIndex: number;
}): string {
  const selectedMonth =
    params.recap.months.find((m) => m.monthIndex === params.selectedMonthIndex) ??
    params.recap.months[0];

  return JSON.stringify(
    {
      schema: 'KASIRAKUN_DJP_PPH_FINAL_UMKM_2026_V1',
      regulasi: 'PP No. 20 Tahun 2026 jo. PP No. 55 Tahun 2022',
      generatedAt: new Date().toISOString(),
      wajibPajak: {
        namaUsaha: params.tenantName,
        npwp16: params.npwp16,
        nitku22: params.nitku22,
        alamat: params.address,
        entitas: params.recap.taxEntity,
        eligiblePphFinal05: params.recap.isEligibleFinal05,
      },
      masaPajakTerpilih: selectedMonth,
      ringkasanTahunan: {
        tahunPajak: params.recap.year,
        totalOmzetBruto: new Decimal(params.recap.totalAnnualGrossTurnover).toFixed(0),
        totalBagianBebas500Jt: new Decimal(params.recap.totalExemptPortion).toFixed(0),
        totalDppKenaPajak: new Decimal(params.recap.totalTaxableTurnover).toFixed(0),
        totalPphFinalTerutang: new Decimal(params.recap.totalAnnualPphPayable).toFixed(0),
        sisaBatasBebasWpOp: new Decimal(params.recap.remainingWpOpExemption).toFixed(0),
      },
      rekapitulasiBulanan: params.recap.months,
    },
    null,
    2
  );
}
