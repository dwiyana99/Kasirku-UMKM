import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import {
  encryptSecret,
  decryptSecret,
  maskSecretKey,
} from './crypto';
import { getPaymentChannelMeta } from '../pos/payment-verifier';
import {
  getPaymentAdapter,
  signSimulatorWebhook,
} from './adapters';
import {
  buildDokuQrisCheckoutPayload,
  generateDokuSignature,
} from './adapters/doku';
import {
  buildSubscriptionDokuChargeInput,
  hasDokuWebhookHeaders,
  isDokuSubscriptionAmountValid,
  resolvePlatformDokuCredentials,
  verifySubscriptionDokuWebhook,
} from './subscription-doku';
import {
  computePaymentBreakdown,
  buildGatewayPaymentJournalLines,
  buildSettlementBatchJournalLines,
} from './fee-calculator';
import {
  DEFAULT_WA_MESSAGE_TEMPLATES,
  renderWaTemplate,
  normalizeWaPhone,
  buildWaMeUrl,
} from './wa-templates';
import {
  ADDON_DEFINITIONS,
  calculateHybridPricing,
  getHybridPlan,
  tenantHasAddOn,
} from '../saas/hybrid-pricing';

// =============================================================================
// 1. AES-256-GCM ENCRYPTION & MASKING
// =============================================================================
test('AES-256-GCM encryptSecret / decryptSecret round-trip and random IV', () => {
  const secret = 'SB-Mid-server-AbCdEf123456789a2b';
  const enc1 = encryptSecret(secret);
  const enc2 = encryptSecret(secret);

  assert.notEqual(enc1, secret);
  assert.notEqual(enc1, enc2, 'Each encryption must use a fresh random IV');
  assert.equal(decryptSecret(enc1), secret);
  assert.equal(decryptSecret(enc2), secret);
});

test('maskSecretKey hides middle secret material safely', () => {
  const masked = maskSecretKey('SB-Mid-server-AbCdEf123456789a2b');
  assert.ok(masked && masked.includes('****'));
  assert.ok(masked && masked.endsWith('9a2b'));
  assert.ok(masked && !masked.includes('AbCdEf123456'));
  assert.equal(maskSecretKey(''), null);
});

test('decryptSecret rejects tampered ciphertext / auth tag', () => {
  const enc = encryptSecret('SB-Mid-server-Secret-9988');
  const parts = enc.split(':');
  parts[2] = parts[2].slice(0, -4) + 'ffff';
  assert.throws(() => decryptSecret(parts.join(':')));
});

// =============================================================================
// 2. PAYMENT GATEWAY SIGNATURE VERIFICATION (DOKU QRIS, MIDTRANS LEGACY & SIMULATOR)
// =============================================================================
test('DOKU QRIS-only payload and HMAC-SHA256 webhook signature accept valid callback and reject tampered body', () => {
  const doku = getPaymentAdapter('DOKU');
  const clientId = 'BRN-0210-TEST99';
  const secretKey = 'SK-TEST-SECRET-DOKU-9988';
  const requestId = 'req-doku-001';
  const requestTimestamp = '2026-11-30T10:00:00Z';
  const requestTarget = '/api/webhooks/payment/doku/tenant-1';

  const checkoutPayload = buildDokuQrisCheckoutPayload({
    tenantId: 'tenant-1',
    tenantName: 'Warung Makmur',
    orderNumber: 'INV-DOKU-001',
    paymentCategory: 'QRIS_DYNAMIC',
    channelCode: 'QRIS',
    checkoutMode: 'COUNTER_SCREEN',
    totalPayable: '75000.0000',
    customerName: 'Pelanggan Umum',
    callbackUrl: 'http://localhost:3000/api/webhooks/payment/doku/tenant-1',
    returnUrl: 'http://localhost:3000',
    credentials: { merchantCode: clientId, serverKey: secretKey, environment: 'SANDBOX' },
  });
  const paymentObj = checkoutPayload.payment as { payment_method_types: string[] };
  assert.deepEqual(paymentObj.payment_method_types, ['QRIS']);

  const parsedBody = {
    order: { invoice_number: 'INV-DOKU-001', amount: 75000 },
    transaction: { status: 'SUCCESS', original_request_id: 'doku-tx-001' },
  };
  const rawBody = JSON.stringify(parsedBody);
  const signature = generateDokuSignature({
    clientId,
    secretKey,
    requestId,
    requestTimestamp,
    requestTarget,
    rawBody,
  });

  const valid = doku.verifyWebhook({
    headers: {
      'Client-Id': clientId,
      'Request-Id': requestId,
      'Request-Timestamp': requestTimestamp,
      Signature: signature,
    },
    parsedBody,
    rawBody,
    requestTarget,
    credentials: { merchantCode: clientId, serverKey: secretKey, environment: 'SANDBOX' },
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.isPaid, true);
  assert.equal(valid.orderNumber, 'INV-DOKU-001');
  assert.equal(valid.gatewayRefId, 'doku-tx-001');

  const tamperedBody = JSON.stringify({
    order: { invoice_number: 'INV-DOKU-001', amount: 1000 },
    transaction: { status: 'SUCCESS' },
  });
  const tampered = doku.verifyWebhook({
    headers: {
      'Client-Id': clientId,
      'Request-Id': requestId,
      'Request-Timestamp': requestTimestamp,
      Signature: signature,
    },
    parsedBody: JSON.parse(tamperedBody),
    rawBody: tamperedBody,
    requestTarget,
    credentials: { merchantCode: clientId, serverKey: secretKey, environment: 'SANDBOX' },
  });
  assert.equal(tampered.isValid, false);
  assert.equal(tampered.isPaid, false);
});

test('Midtrans legacy SHA-512 webhook signature accepts valid payload and rejects tampered gross_amount', () => {
  const midtrans = getPaymentAdapter('MIDTRANS');
  const serverKey = 'SB-Mid-server-TESTKEY99';
  const orderId = 'ORD-2026-001';
  const statusCode = '200';
  const grossAmount = '50000.00';
  const sig = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');

  const valid = midtrans.verifyWebhook({
    headers: {},
    parsedBody: {
      order_id: orderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      signature_key: sig,
      transaction_status: 'settlement',
      transaction_id: 'mid-tx-123',
    },
    rawBody: '',
    credentials: { serverKey, environment: 'SANDBOX' },
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.isPaid, true);
  assert.equal(valid.orderNumber, orderId);

  const tampered = midtrans.verifyWebhook({
    headers: {},
    parsedBody: {
      order_id: orderId,
      status_code: statusCode,
      gross_amount: '1000.00',
      signature_key: sig,
      transaction_status: 'settlement',
    },
    rawBody: '',
    credentials: { serverKey, environment: 'SANDBOX' },
  });
  assert.equal(tampered.isValid, false);
});

test('Simulator creates valid EMVCo QRIS + GoPay deeplink and verifies HMAC webhook', async () => {
  const simulator = getPaymentAdapter('SIMULATOR');

  const qrisRes = await simulator.createCharge({
    tenantId: 'tenant-1',
    tenantName: 'Warung Makmur',
    orderNumber: 'POS-101',
    paymentCategory: 'QRIS_DYNAMIC',
    channelCode: 'QRIS',
    checkoutMode: 'COUNTER_SCREEN',
    totalPayable: '45000.0000',
    customerName: 'Pelanggan Umum',
    callbackUrl: 'http://localhost:3000/api/webhooks/payment/simulator/tenant-1',
    returnUrl: 'http://localhost:3000',
    credentials: { environment: 'SANDBOX' },
  });
  assert.ok(qrisRes.qrString?.startsWith('000201010212'));
  assert.match(qrisRes.qrString ?? '', /6304[0-9A-F]{4}$/);

  const gopayRes = await simulator.createCharge({
    tenantId: 'tenant-1',
    tenantName: 'Resto Rasa Bali',
    orderNumber: 'POS-102',
    paymentCategory: 'EWALLET_DIRECT',
    channelCode: 'GOPAY',
    checkoutMode: 'MOBILE_SELF_ORDER',
    totalPayable: '60000.0000',
    customerName: 'Meja 03',
    callbackUrl: 'http://localhost:3000/api/webhooks/payment/simulator/tenant-1',
    returnUrl: 'http://localhost:3000/order/resto/meja3/status/ord-1',
    credentials: { environment: 'SANDBOX' },
  });
  assert.ok(
    gopayRes.deeplinkUrl?.includes('gojek://') || gopayRes.deeplinkUrl?.includes('gopay'),
    `Expected GoPay deeplink, got ${gopayRes.deeplinkUrl}`
  );

  const payload = {
    order_id: 'POS-101',
    gateway_ref_id: qrisRes.gatewayRefId,
    gross_amount: '45000.0000',
    status: 'PAID',
  };
  const rawBody = JSON.stringify(payload);
  const sig = signSimulatorWebhook(rawBody);

  const verified = simulator.verifyWebhook({
    headers: { 'x-simulator-signature': sig },
    parsedBody: payload,
    rawBody,
    credentials: { environment: 'SANDBOX' },
  });
  assert.equal(verified.isValid, true);
  assert.equal(verified.isPaid, true);

  const badSig = simulator.verifyWebhook({
    headers: { 'x-simulator-signature': 'deadbeef' },
    parsedBody: payload,
    rawBody,
    credentials: { environment: 'SANDBOX' },
  });
  assert.equal(badSig.isValid, false);
});

// =============================================================================
// 3. ANTI-TAX-INFLATION DOUBLE-ENTRY & DECIMAL-SAFE FEE BREAKDOWN
// =============================================================================
test('CUSTOMER feeBearer separates 2109 Titipan Biaya Admin PG so 4101 Omzet is never inflated', () => {
  const breakdown = computePaymentBreakdown({
    baseAmount: '110000',
    paymentCategory: 'VIRTUAL_ACCOUNT',
    feeBearer: 'CUSTOMER',
    vaFlatFee: '4250.0000',
  });
  assert.equal(new Decimal(breakdown.gatewayMdrFee).toFixed(0), '4250');
  assert.equal(new Decimal(breakdown.customerAdminFee).toFixed(0), '4250');
  assert.equal(new Decimal(breakdown.totalPayable).toFixed(0), '114250');
  assert.equal(new Decimal(breakdown.netSettlementAmount).toFixed(0), '110000');

  const journal = buildGatewayPaymentJournalLines({
    orderNumber: 'ORD-VA-101',
    subtotal: '100000.0000',
    taxAmount: '10000.0000',
    taxAccountCode: '2103',
    taxAccountName: 'Utang Pajak Daerah PB1 10%',
    customerAdminFee: breakdown.customerAdminFee,
    gatewayMdrFee: breakdown.gatewayMdrFee,
    totalPayable: breakdown.totalPayable,
    feeBearer: 'CUSTOMER',
    paymentCategory: 'VIRTUAL_ACCOUNT',
    totalCogs: '40000.0000',
  });

  assert.equal(journal.isBalanced, true);
  assert.equal(journal.totalDebit, journal.totalCredit);

  const revenueLine = journal.lines.find((l) => l.accountCode === '4101');
  const titipanLine = journal.lines.find((l) => l.accountCode === '2109');
  assert.equal(new Decimal(revenueLine!.credit).toFixed(0), '100000', '4101 Omzet must stay Rp100.000');
  assert.equal(new Decimal(titipanLine!.credit).toFixed(0), '4250', '2109 holds customer PG admin fee');
});

test('MERCHANT feeBearer posts 6105 Beban MDR PG and 1103 net receivables accurately', () => {
  const breakdown = computePaymentBreakdown({
    baseAmount: '100000',
    paymentCategory: 'QRIS_DYNAMIC',
    feeBearer: 'MERCHANT',
    qrisMdrPercent: '0.0070',
  });
  // QRIS MDR 0.7% of 100,000 = 700
  assert.equal(new Decimal(breakdown.gatewayMdrFee).toFixed(0), '700');
  assert.equal(new Decimal(breakdown.customerAdminFee).toFixed(0), '0');
  assert.equal(new Decimal(breakdown.totalPayable).toFixed(0), '100000');
  assert.equal(new Decimal(breakdown.netSettlementAmount).toFixed(0), '99300');

  const journal = buildGatewayPaymentJournalLines({
    orderNumber: 'ORD-QRIS-202',
    subtotal: '100000.0000',
    taxAmount: '0.0000',
    customerAdminFee: breakdown.customerAdminFee,
    gatewayMdrFee: breakdown.gatewayMdrFee,
    totalPayable: breakdown.totalPayable,
    feeBearer: 'MERCHANT',
    paymentCategory: 'QRIS_DYNAMIC',
    totalCogs: '60000.0000',
  });

  assert.equal(journal.isBalanced, true);
  const pgBalance = journal.lines.find((l) => l.accountCode === '1103');
  const pgFeeExpense = journal.lines.find((l) => l.accountCode === '6105');
  assert.equal(new Decimal(pgBalance!.debit).toFixed(0), '99300');
  assert.equal(new Decimal(pgFeeExpense!.debit).toFixed(0), '700');
});

test('H+1 Settlement batch journal transfers 1103 Saldo Payment Gateway to 1102 Bank', () => {
  const journal = buildSettlementBatchJournalLines({
    provider: 'DOKU',
    settlementDate: '2026-11-20',
    totalNetReceived: '2500000.0000',
    destinationBankAccountName: 'Bank BCA Operasional',
  });
  assert.equal(journal.isBalanced, true);
  assert.equal(journal.lines[0].accountCode, '1102');
  assert.equal(journal.lines[1].accountCode, '1103');
  assert.equal(journal.totalDebit, '2500000.0000');
});

// =============================================================================
// 4. CUSTOM WA TEMPLATES & WA.ME URL BUILDER
// =============================================================================
test('Default WA templates include 4 Indonesian presets and anti-OTP/PIN safety notice', () => {
  assert.equal(DEFAULT_WA_MESSAGE_TEMPLATES.length, 4);
  const combined = DEFAULT_WA_MESSAGE_TEMPLATES.map((t) => t.bodyTemplate).join('\n');
  assert.ok(combined.includes('OTP') && combined.includes('PIN'));
  assert.ok(combined.includes('QRIS Dinamis'));
});

test('renderWaTemplate replaces placeholders and buildWaMeUrl formats Indonesian phone', () => {
  const rendered = renderWaTemplate(
    'Halo {{nama_pemilik}} dari {{nama_usaha}}, akun {{provider}} siap: {{link_daftar_provider}}',
    {
      nama_pemilik: 'Pak Budi',
      nama_usaha: 'Warung Makmur',
      provider: 'DOKU (QRIS Dinamis)',
      link_daftar_provider: 'https://dashboard.doku.com/bo/register',
    }
  );
  assert.equal(
    rendered,
    'Halo Pak Budi dari Warung Makmur, akun DOKU (QRIS Dinamis) siap: https://dashboard.doku.com/bo/register'
  );
  assert.equal(normalizeWaPhone('0812-3456-7890'), '6281234567890');
  const url = buildWaMeUrl('0812-3456-7890', rendered);
  assert.ok(url.startsWith('https://wa.me/6281234567890?text='));

  const nonCashAddon = ADDON_DEFINITIONS.find((a) => a.code === 'ADDON_NON_CASH_PAYMENT');
  assert.ok(nonCashAddon?.name.includes('QRIS Dinamis'));
  assert.ok(nonCashAddon?.description.includes('DOKU'));
});

// =============================================================================
// 5. SIMPLIFIED 2 PLANS: BASIC (Rp49.000/bln) & PRO (Rp99.000/bln) + MODULAR ADD-ONS
// =============================================================================
test('Paket BASIC costs Rp49.000/bln (2 staff incl. owner) & includes Receipt, Simulator, Promo, while PRO costs Rp99.000/bln (4 staff incl. owner)', () => {
  const basic = getHybridPlan('BASIC');
  assert.equal(basic.monthlyPrice, '49000.0000');
  assert.equal(basic.annualPrice, '490000.0000');
  assert.equal(basic.maxStaff, 2);

  const pro = getHybridPlan('PRO');
  assert.equal(pro.monthlyPrice, '99000.0000');
  assert.equal(pro.annualPrice, '990000.0000');
  assert.equal(pro.maxStaff, 4);

  // Legacy LITE normalizes transparently to BASIC
  const legacyLite = getHybridPlan('LITE');
  assert.equal(legacyLite.code, 'BASIC');
  assert.equal(legacyLite.monthlyPrice, '49000.0000');

  const basicTenant = { subscriptionPlan: 'BASIC' as const, activeAddOns: [] };
  assert.equal(tenantHasAddOn(basicTenant, 'ADDON_THERMAL_RECEIPT'), true);
  assert.equal(tenantHasAddOn(basicTenant, 'ADDON_PRICING_SIMULATOR'), true);
  assert.equal(tenantHasAddOn(basicTenant, 'ADDON_PROMO_CRM'), true);
  assert.equal(tenantHasAddOn(basicTenant, 'ADDON_NON_CASH_PAYMENT'), false);
  assert.equal(tenantHasAddOn(basicTenant, 'ADDON_INVENTORY_PRO'), false);

  const basicWithQris = {
    subscriptionPlan: 'BASIC' as const,
    activeAddOns: ['ADDON_NON_CASH_PAYMENT' as const],
  };
  assert.equal(tenantHasAddOn(basicWithQris, 'ADDON_NON_CASH_PAYMENT'), true);

  const proTenant = { subscriptionPlan: 'PRO' as const, activeAddOns: [] };
  assert.equal(tenantHasAddOn(proTenant, 'ADDON_INVENTORY_PRO'), true);
  assert.equal(tenantHasAddOn(proTenant, 'ADDON_PURCHASE_ORDER'), true);
  assert.equal(tenantHasAddOn(proTenant, 'ADDON_ACCOUNTING_PRO'), true);
  assert.equal(tenantHasAddOn(proTenant, 'ADDON_TAX_CORETAX'), true);
  assert.equal(tenantHasAddOn(proTenant, 'ADDON_EXTRA_WAREHOUSE'), false);
});

test('Paket BASIC with 2 Pro add-ons triggers smart upsell to Paket PRO (Rp99.000/bln)', () => {
  const pricing = calculateHybridPricing({
    planCode: 'BASIC',
    selectedAddOns: [
      'ADDON_INVENTORY_PRO', // 29k
      'ADDON_ACCOUNTING_PRO', // 29k
    ],
    billingCycle: 'MONTHLY',
  });
  // 49k + 58k = 107k > 99k PRO
  assert.equal(new Decimal(pricing.effectiveMonthlySubtotal).toFixed(0), '107000');
  assert.ok(pricing.smartUpsellRecommendation?.toLowerCase().includes('pro'));
});

test('QRIS Instan (QRIS_STATIC) metadata is registered cleanly for manual cashier verification', () => {
  const meta = getPaymentChannelMeta('QRIS_STATIC');
  assert.equal(meta.id, 'QRIS_STATIC');
  assert.equal(meta.group, 'QRIS');
  assert.equal(meta.requiresAutoVerify, false);
  assert.equal(meta.settlementAccountCode, '1102');
  assert.equal(meta.label.toLowerCase().includes('qris instan'), true);
});

// =============================================================================
// 6. PLATFORM SAAS SUBSCRIPTION DOKU QRIS DINAMIS CHECKOUT & WEBHOOK
// =============================================================================
test('Platform SaaS Subscription resolves Master DOKU env vars, builds QRIS-only DOKU charge, and verifies signed webhook', () => {
  const unconfigured = resolvePlatformDokuCredentials({});
  assert.equal(unconfigured.configured, false);

  const mockEnv: NodeJS.ProcessEnv = {
    DOKU_CLIENT_ID: 'BRN-MASTER-9901',
    DOKU_SECRET_KEY: 'SK-MASTER-SECRET-9901',
    DOKU_ENVIRONMENT: 'SANDBOX',
  };
  const resolved = resolvePlatformDokuCredentials(mockEnv);
  assert.equal(resolved.configured, true);
  assert.equal(resolved.credentials.environment, 'SANDBOX');
  assert.equal(resolved.credentials.merchantCode, 'BRN-MASTER-9901');

  const pricing = calculateHybridPricing({
    planCode: 'BASIC',
    selectedAddOns: ['ADDON_WA_FONNTE'],
    billingCycle: 'MONTHLY',
  });
  const chargeInput = buildSubscriptionDokuChargeInput({
    invoiceNumber: 'SUB-20261130-8812',
    grandTotal: pricing.grandTotal,
    customerEmail: 'owner@toko.id',
    customerName: 'Toko Sumber Rejeki',
    callbackUrl: 'https://kasirakun.id/api/webhooks/payment/doku/master',
    returnUrl: 'https://kasirakun.id/onboarding',
    credentials: resolved.credentials,
  });
  const dokuPayload = buildDokuQrisCheckoutPayload(chargeInput);
  assert.deepEqual((dokuPayload.payment as { payment_method_types: string[] }).payment_method_types, [
    'QRIS',
  ]);
  assert.equal((dokuPayload.order as { invoice_number: string }).invoice_number, 'SUB-20261130-8812');

  const parsedWebhook = {
    order: {
      invoice_number: 'SUB-20261130-8812',
      amount: Number(new Decimal(pricing.grandTotal).toFixed(0)),
    },
    transaction: {
      status: 'SUCCESS',
      original_request_id: 'doku-sub-tx-77',
    },
  };
  const rawBody = JSON.stringify(parsedWebhook);
  const requestTarget = '/api/webhooks/payment/doku/master';
  const requestId = 'req-sub-001';
  const requestTimestamp = '2026-11-30T17:10:00Z';
  const sig = generateDokuSignature({
    clientId: 'BRN-MASTER-9901',
    secretKey: 'SK-MASTER-SECRET-9901',
    requestId,
    requestTimestamp,
    requestTarget,
    rawBody,
  });

  const headers = {
    'Client-Id': 'BRN-MASTER-9901',
    'Request-Id': requestId,
    'Request-Timestamp': requestTimestamp,
    Signature: sig,
  };
  assert.equal(hasDokuWebhookHeaders(headers), true);

  const verified = verifySubscriptionDokuWebhook({
    rawBody,
    parsedBody: parsedWebhook,
    headers,
    requestTarget,
    env: mockEnv,
  });
  assert.equal(verified.isValid, true);
  assert.equal(verified.isPaid, true);
  assert.equal(verified.orderNumber, 'SUB-20261130-8812');
  assert.equal(isDokuSubscriptionAmountValid(pricing.grandTotal, verified.grossAmount), true);
  assert.equal(isDokuSubscriptionAmountValid(pricing.grandTotal, '1000'), false);

  const tampered = verifySubscriptionDokuWebhook({
    rawBody: JSON.stringify({
      order: { invoice_number: 'SUB-20261130-8812', amount: 1000 },
      transaction: { status: 'SUCCESS' },
    }),
    parsedBody: parsedWebhook,
    headers,
    requestTarget,
    env: mockEnv,
  });
  assert.equal(tampered.isValid, false);
  assert.equal(tampered.isPaid, false);
});
