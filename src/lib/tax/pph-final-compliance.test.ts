import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import type { Order } from '../../types/domain.ts';
import {
  buildAnnualPphFinalRecap,
  buildDailyTurnoverForMonth,
  buildDjpPphFinalCsv,
  buildDjpPphFinalJson,
  checkPphFinal05Eligibility,
  DJP_KAP_PPH_FINAL,
  DJP_KJS_UMKM_SETOR_SENDIRI,
  extractOrderDjpTurnover,
} from './pph-final-compliance.ts';
import { buildDjpPphFinalRecapPdfDoc } from '../pdf/djp-pph-recap-pdf.ts';

function makeTaxOrder(params: {
  id: string;
  createdAt: string;
  subtotal: string;
  discountAmount?: string;
  serviceCharge?: string;
  taxAmount?: string;
  paymentStatus?: Order['paymentStatus'];
}): Order {
  const sub = new Decimal(params.subtotal);
  const disc = new Decimal(params.discountAmount ?? '0');
  const svc = new Decimal(params.serviceCharge ?? '0');
  const tax = new Decimal(params.taxAmount ?? '0');
  const grandTotal = sub.minus(disc).plus(svc).plus(tax).toFixed(4);
  return {
    id: params.id,
    tenantId: 'tenant-1',
    branchId: 'branch-1',
    orderNumber: `INV-${params.id}`,
    orderSource: 'POS_CASHIER',
    tableId: null,
    customerName: 'Pelanggan',
    subtotal: sub.toFixed(4),
    discountAmount: disc.toFixed(4),
    serviceCharge: svc.toFixed(4),
    taxType: tax.gt(0) ? 'PB1_RESTO_10' : 'NONE',
    dppNilaiLain: '0.0000',
    taxAmount: tax.toFixed(4),
    grandTotal,
    totalCogs: '0.0000',
    paymentStatus: params.paymentStatus ?? 'PAID',
    kitchenStatus: 'SERVED',
    isReceiptPrinted: false,
    customAttributes: {},
    createdAt: params.createdAt,
    items: [],
    payment: undefined,
  };
}

describe('Modul Kepatuhan Pajak — PPh Final 0,5% & Rekapitulasi DJP (PP 20/2026)', () => {
  it('excludes PB1/PPN collected taxes and VOID/UNPAID orders from DJP gross turnover', () => {
    const paidWithPb1 = makeTaxOrder({
      id: '1',
      createdAt: '2026-03-10T10:00:00.000Z',
      subtotal: '100000',
      discountAmount: '10000',
      serviceCharge: '5000',
      taxAmount: '9500', // PB1 10% must NOT be counted as gross turnover
    });
    assert.equal(extractOrderDjpTurnover(paidWithPb1).toFixed(0), '95000');

    const voidOrder = makeTaxOrder({
      id: '2',
      createdAt: '2026-03-10T11:00:00.000Z',
      subtotal: '500000',
      paymentStatus: 'VOID',
    });
    assert.equal(extractOrderDjpTurnover(voidOrder).toFixed(0), '0');
  });

  it('applies WP_OP Rp500jt cumulative exemption accurately including exact crossing-month split', () => {
    const orders: Order[] = [
      // Jan: Rp300jt -> fully exempt
      makeTaxOrder({ id: 'jan', createdAt: '2026-01-15T10:00:00.000Z', subtotal: '300000000' }),
      // Feb: Rp160jt -> cumulative Rp460jt -> fully exempt
      makeTaxOrder({ id: 'feb', createdAt: '2026-02-15T10:00:00.000Z', subtotal: '160000000' }),
      // Mar: Rp80jt -> Rp40jt exempt, Rp40jt taxable -> 0,5% = Rp200.000
      makeTaxOrder({ id: 'mar', createdAt: '2026-03-15T10:00:00.000Z', subtotal: '80000000' }),
      // Apr: Rp50jt -> fully taxable -> 0,5% = Rp250.000
      makeTaxOrder({ id: 'apr', createdAt: '2026-04-15T10:00:00.000Z', subtotal: '50000000' }),
    ];

    const recap = buildAnnualPphFinalRecap({
      year: 2026,
      vertical: 'WARUNG_SEMBAKO',
      taxEntity: 'WP_OP',
      orders,
    });

    assert.equal(recap.isEligibleFinal05, true);
    assert.equal(recap.hasWpOpExemption500M, true);

    const jan = recap.months[0];
    assert.equal(jan.exemptPortion, '300000000.0000');
    assert.equal(jan.taxableTurnover, '0.0000');
    assert.equal(jan.pphFinalPayable, '0.0000');
    assert.equal(jan.status, 'BEBAS_500JT');

    const feb = recap.months[1];
    assert.equal(feb.cumulativeAfter, '460000000.0000');
    assert.equal(feb.pphFinalPayable, '0.0000');
    assert.equal(feb.status, 'BEBAS_500JT');

    const mar = recap.months[2];
    assert.equal(mar.exemptPortion, '40000000.0000');
    assert.equal(mar.taxableTurnover, '40000000.0000');
    assert.equal(mar.pphFinalPayable, '200000.0000');
    assert.equal(mar.status, 'WAJIB_SETOR');
    assert.equal(mar.kap, DJP_KAP_PPH_FINAL);
    assert.equal(mar.kjs, DJP_KJS_UMKM_SETOR_SENDIRI);
    assert.equal(mar.dueDateIso, '2026-04-15');

    const apr = recap.months[3];
    assert.equal(apr.exemptPortion, '0.0000');
    assert.equal(apr.taxableTurnover, '50000000.0000');
    assert.equal(apr.pphFinalPayable, '250000.0000');

    assert.equal(recap.totalAnnualGrossTurnover, '590000000.0000');
    assert.equal(recap.totalExemptPortion, '500000000.0000');
    assert.equal(recap.totalTaxableTurnover, '90000000.0000');
    assert.equal(recap.totalAnnualPphPayable, '450000.0000');
    assert.equal(recap.remainingWpOpExemption, '0.0000');
  });

  it('taxes PT_PERORANGAN at 0.5% from Rupiah 1 and supports manual off-app monthly turnover adjustments', () => {
    const recap = buildAnnualPphFinalRecap({
      year: 2026,
      vertical: 'RESTORAN',
      taxEntity: 'PT_PERORANGAN',
      orders: [
        makeTaxOrder({ id: 'pt-1', createdAt: '2026-05-10T10:00:00.000Z', subtotal: '20000000' }),
      ],
      manualMonthlyAdjustments: {
        '2026-05': '10000000',
      },
    });

    const may = recap.months[4];
    assert.equal(may.appTurnover, '20000000.0000');
    assert.equal(may.manualAdjustment, '10000000.0000');
    assert.equal(may.grossTurnover, '30000000.0000');
    assert.equal(may.exemptPortion, '0.0000');
    assert.equal(may.taxableTurnover, '30000000.0000');
    assert.equal(may.pphFinalPayable, '150000.0000');
    assert.equal(may.status, 'WAJIB_SETOR');
  });

  it('correctly marks FREELANCE (Pasal 56) and KOST_KONTRAKAN (PPh 4(2) 10%) ineligible for PPh Final 0.5%', () => {
    const freelance = checkPphFinal05Eligibility('FREELANCE', 'WP_OP');
    assert.equal(freelance.isEligibleFinal05, false);
    assert.ok(freelance.ineligibilityReason?.includes('Pasal 56'));

    const kost = checkPphFinal05Eligibility('KOST_KONTRAKAN', 'WP_OP');
    assert.equal(kost.isEligibleFinal05, false);
    assert.ok(kost.ineligibilityReason?.includes('10%'));
  });

  it('generates DJP-ready CSV (UTF-8 BOM), JSON Coretax payload, and valid A4 PDF binary', () => {
    const orders = [
      makeTaxOrder({
        id: 'nov-1',
        createdAt: '2026-11-05T09:00:00.000Z',
        subtotal: '12000000',
        taxAmount: '1200000',
      }),
    ];
    const recap = buildAnnualPphFinalRecap({
      year: 2026,
      vertical: 'WARUNG_SEMBAKO',
      taxEntity: 'PT_PERORANGAN',
      orders,
    });
    const novRow = recap.months[10];
    const dailyRows = buildDailyTurnoverForMonth(orders, 2026, 11);
    assert.equal(dailyRows.length, 1);
    assert.equal(dailyRows[0].grossTurnover, '12000000.0000');
    assert.equal(dailyRows[0].taxExcluded, '1200000.0000');

    const csv = buildDjpPphFinalCsv({
      tenantName: 'Warung Sembako Berkah',
      npwp16: '3273010101900001',
      nitku22: '3273010101900001000000',
      recap,
    });
    assert.ok(csv.startsWith('\uFEFFTAHUN_PAJAK,MASA_PAJAK,'));
    assert.ok(csv.includes('2026-11'));
    assert.ok(csv.includes(',411128,420,2026-12-15,WAJIB_SETOR'));

    const jsonText = buildDjpPphFinalJson({
      tenantName: 'Warung Sembako Berkah',
      npwp16: '3273010101900001',
      nitku22: '3273010101900001000000',
      address: 'Jl. Pasar Baru No. 88',
      recap,
      selectedMonthIndex: 11,
    });
    const parsed = JSON.parse(jsonText);
    assert.equal(parsed.schema, 'KASIRAKUN_DJP_PPH_FINAL_UMKM_2026_V1');
    assert.equal(parsed.masaPajakTerpilih.pphFinalPayable, '60000.0000');

    const pdfDoc = buildDjpPphFinalRecapPdfDoc({
      tenantName: 'Warung Sembako Berkah',
      npwp16: '3273010101900001',
      nitku22: '3273010101900001000000',
      address: 'Jl. Pasar Baru No. 88',
      recap,
      selectedMonth: novRow,
      dailyRows,
    });
    const pdfBuf = Buffer.from(pdfDoc.output('arraybuffer'));
    assert.ok(pdfBuf.byteLength > 1500);
    assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  });
});
