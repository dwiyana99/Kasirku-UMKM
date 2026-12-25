import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import {
  buildEscPosReceiptCommands,
  calculateSplitCashQris,
  processOrderCheckout,
} from './checkout-service.ts';
import { chunkEscPosPayload, buildBluetoothTestPrintCommands } from './bluetooth-escpos.ts';
import { computeLiveShiftReconciliation } from './shift-reconciliation.ts';
import {
  buildCustomerReceiptWaMessage,
  formatPaymentMethodIndonesian,
} from '../messaging/whatsapp-policy.ts';
import { formatPaymentMethodLabelSimple } from '../pdf/pdf-share-service.ts';
import { createInitialWorkspaces } from '../../data/seedData.ts';
import type { CashierShift } from '../../types/domain.ts';

describe('POS Enhancements: Split Payment (Tunai + QRIS Instan) & Bluetooth ESC/POS', () => {
  it('calculateSplitCashQris validates positive split portions accurately', () => {
    const valid = calculateSplitCashQris('125000.0000', '50000');
    assert.equal(valid.isValid, true);
    assert.equal(valid.cashAmount, '50000.0000');
    assert.equal(valid.qrisAmount, '75000.0000');

    const zeroCash = calculateSplitCashQris('125000.0000', '0');
    assert.equal(zeroCash.isValid, false);

    const tooMuchCash = calculateSplitCashQris('125000.0000', '125000');
    assert.equal(tooMuchCash.isValid, false);
  });

  it('processOrderCheckout with SPLIT_CASH_QRIS produces balanced two-line Debit journal (1101 + 1102)', () => {
    const ws = createInitialWorkspaces()[0];
    const sellable = ws.products.find((p) => p.isAvailable && new Decimal(p.sellingPrice).gt(0));
    assert.ok(sellable, 'Demo workspace must have a sellable product');

    // Buy qty 3 so total is comfortably split
    const baseTotal = new Decimal(sellable.sellingPrice).times(3);
    const cashPart = baseTotal.div(2).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

    // Pre-calculate exact grand total via a preview or disable tax on non-PKP
    const nonPkpTenant = {
      ...ws.tenant,
      isPkp: false,
      serviceChargeRate: '0',
      vertical: 'WARUNG_SEMBAKO' as const,
      settings: {
        ...ws.tenant.settings,
        businessWhatsappNumber: '081234567890',
        receiptDesign: {
          ...ws.tenant.settings.receiptDesign,
          showLogo: true,
          logoSize: 'md' as const,
          headerAlignment: 'center' as const,
          headerTagline: 'Belanja Hemat Setiap Hari',
          showAddress: true,
          showNpwp: false,
          showCustomerInfo: true,
          showCashierInfo: true,
          showItemNotes: true,
          showDiscountLine: true,
          showServiceChargeLine: true,
          showTaxLine: true,
          showDppDetailLine: true,
          dividerStyle: 'dashed' as const,
          showFeedbackQr: false,
          feedbackQrUrl: '',
          feedbackQrLabel: '',
          showFooter: true,
          showWhatsappFooter: true,
          whatsappFooterNote: 'Pesan antar gratis via WA toko',
          showPoweredBy: true,
        },
      },
    };

    const result = processOrderCheckout({
      tenant: nonPkpTenant,
      products: ws.products,
      recipes: ws.recipes,
      accounts: ws.accounts,
      cart: [{ productId: sellable.id, qty: 3 }],
      orderSource: 'POS_CASHIER',
      paymentMethod: 'SPLIT_CASH_QRIS',
      splitPayment: {
        cashAmount: cashPart.toFixed(0),
      },
      customerName: 'Ibu Sari',
      journalSeqStart: 100,
    });

    assert.equal(result.payment?.paymentMethod, 'SPLIT_CASH_QRIS');
    assert.equal(result.payment?.cashPortion, cashPart.toFixed(4));
    const expectedQris = new Decimal(result.order.grandTotal).minus(cashPart);
    assert.equal(result.payment?.nonCashPortion, expectedQris.toFixed(4));

    // Verify Double-Entry Accounting Balance on Revenue Journal Entry
    const revEntry = result.newJournalEntries[0];
    assert.ok(revEntry, 'Revenue journal entry must exist');
    const sumDebit = revEntry.lines.reduce((s, l) => s.plus(l.debit), new Decimal(0));
    const sumCredit = revEntry.lines.reduce((s, l) => s.plus(l.credit), new Decimal(0));
    assert.equal(sumDebit.toFixed(4), sumCredit.toFixed(4));

    const kasLine = revEntry.lines.find((l) => l.accountCodeSnapshot === '1101');
    const bankLine = revEntry.lines.find((l) => l.accountCodeSnapshot === '1102');
    assert.ok(kasLine, 'Must debit 1101 Kas Tunai for cash portion');
    assert.ok(bankLine, 'Must debit 1102 Kas di Bank/QRIS for QRIS Instan portion');
    assert.equal(kasLine.debit, cashPart.toFixed(4));
    assert.equal(bankLine.debit, expectedQris.toFixed(4));

    // Verify Shift Reconciliation only adds cashPortion to expected drawer cash
    const openShift: CashierShift = {
      id: 'shift-split-test',
      tenantId: nonPkpTenant.id,
      cashierName: 'Rina',
      cashierEmail: 'rina@toko.id',
      openingCash: '100000.0000',
      expectedCash: '100000.0000',
      nonCashTotal: '0.0000',
      status: 'OPEN',
      openedAt: new Date(Date.now() - 60_000).toISOString(),
    };
    const recon = computeLiveShiftReconciliation({
      tenantName: nonPkpTenant.name,
      shift: openShift,
      orders: [result.order],
      expenses: [],
    });
    assert.equal(recon.cashSales, cashPart.toFixed(4));
    assert.equal(recon.totalNonCashSales, expectedQris.toFixed(4));
    assert.equal(
      recon.expectedCashInDrawer,
      new Decimal('100000').plus(cashPart).toFixed(4)
    );

    // Verify ESC/POS receipt commands include split breakdown & WA footer
    const escBytes = buildEscPosReceiptCommands(result.order, nonPkpTenant);
    const decoded = new TextDecoder().decode(escBytes);
    assert.match(decoded, /Bayar \(Campur\)/);
    assert.match(decoded, /- Tunai/);
    assert.match(decoded, /- QRIS Instan/);
    assert.match(decoded, /WA Toko: 081234567890/);
    assert.match(decoded, /Pesan antar gratis via WA toko/);

    // Verify WA message & PDF label formatting
    const waText = buildCustomerReceiptWaMessage({ tenant: nonPkpTenant, order: result.order });
    assert.match(waText, /Campur \(Tunai \+ QRIS Instan\)/);
    assert.match(waText, /- Tunai:/);
    assert.match(waText, /- QRIS Instan:/);
    assert.equal(formatPaymentMethodIndonesian('SPLIT_CASH_QRIS'), 'Campur (Tunai + QRIS Instan)');
    assert.equal(formatPaymentMethodLabelSimple('SPLIT_CASH_QRIS'), 'Campur (Tunai + QRIS Instan)');
  });

  it('chunkEscPosPayload splits large tickets into BLE-safe chunks & builds test print bytes', () => {
    const ws = createInitialWorkspaces()[0];
    const testTicket = buildBluetoothTestPrintCommands(ws.tenant, '58mm');
    assert.equal(testTicket[0], 0x1b);
    assert.equal(testTicket[1], 0x40);
    const decoded = new TextDecoder().decode(testTicket);
    assert.match(decoded, /TES CETAK PRINTER BLUETOOTH/);
    assert.match(decoded, /58mm/);

    const chunks = chunkEscPosPayload(testTicket, 100);
    assert.ok(chunks.length >= 2, 'Should split into multiple chunks');
    for (const c of chunks) {
      assert.ok(c.byteLength <= 100, 'Every chunk must respect max BLE chunk size');
    }
    const reassembledLength = chunks.reduce((s, c) => s + c.byteLength, 0);
    assert.equal(reassembledLength, testTicket.byteLength);
  });
});
