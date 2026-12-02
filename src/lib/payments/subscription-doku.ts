/**
 * Platform Subscription DOKU QRIS Dinamis Helper
 * Bridges KasirAkun UMKM SaaS package purchases & upgrades (/api/subscriptions/*)
 * to DOKU Checkout QRIS Dinamis using Master Platform credentials
 * (DOKU_CLIENT_ID, DOKU_SECRET_KEY, DOKU_ENVIRONMENT).
 */

import Decimal from 'decimal.js';
import type { DecryptedGatewayCredentials } from './adapters/index.ts';
import { DokuAdapter } from './adapters/doku.ts';
import type { CreateChargeInput, WebhookVerificationResult } from './adapters/types.ts';
import {
  hasRequiredGatewayCredentials,
  resolveEffectiveGatewayCredentials,
} from './gateway-credentials.ts';

export interface PlatformDokuResolution {
  configured: boolean;
  credentials: DecryptedGatewayCredentials;
}

export function resolvePlatformDokuCredentials(
  env: NodeJS.ProcessEnv = process.env,
): PlatformDokuResolution {
  const credentials = resolveEffectiveGatewayCredentials(
    {
      provider: 'DOKU',
      environment: 'SANDBOX',
      merchantCode: null,
      encryptedServerKey: null,
      encryptedClientKey: null,
      encryptedPrivateKey: null,
    },
    env,
    'DOKU',
  );
  const configured = hasRequiredGatewayCredentials('DOKU', credentials);
  return { configured, credentials };
}

export function buildSubscriptionDokuChargeInput(params: {
  invoiceNumber: string;
  grandTotal: string;
  customerEmail: string;
  customerName?: string;
  customerPhone?: string;
  callbackUrl: string;
  returnUrl: string;
  credentials: DecryptedGatewayCredentials;
}): CreateChargeInput {
  return {
    tenantId: 'master',
    tenantName: 'KasirAkun UMKM SaaS',
    orderNumber: params.invoiceNumber,
    paymentCategory: 'QRIS_DYNAMIC',
    channelCode: 'QRIS',
    checkoutMode: 'COUNTER_SCREEN',
    totalPayable: params.grandTotal,
    customerName: params.customerName?.trim() || 'Pelanggan KasirAkun UMKM',
    customerEmail: params.customerEmail.trim() || 'calon.user@umkm.id',
    customerPhone: params.customerPhone?.trim() || '081200000000',
    callbackUrl: params.callbackUrl,
    returnUrl: params.returnUrl,
    credentials: params.credentials,
  };
}

export function hasDokuWebhookHeaders(
  headers: Record<string, string | string[] | undefined>,
): boolean {
  let hasSignature = false;
  let hasClientOrRequestId = false;
  for (const [key, val] of Object.entries(headers)) {
    const low = key.toLowerCase();
    const strVal = Array.isArray(val) ? String(val[0] || '') : String(val || '');
    if (!strVal.trim()) continue;
    if (low === 'signature') hasSignature = true;
    if (low === 'client-id' || low === 'request-id') hasClientOrRequestId = true;
  }
  return hasSignature && hasClientOrRequestId;
}

export function verifySubscriptionDokuWebhook(params: {
  rawBody: string;
  parsedBody: Record<string, unknown>;
  headers: Record<string, string | string[] | undefined>;
  requestTarget?: string;
  env?: NodeJS.ProcessEnv;
}): WebhookVerificationResult {
  const { configured, credentials } = resolvePlatformDokuCredentials(params.env ?? process.env);
  if (!configured) {
    return {
      isValid: false,
      isPaid: false,
      isExpiredOrFailed: false,
      gatewayRefId: null,
      orderNumber: null,
      grossAmount: null,
      reason: 'DOKU_CLIENT_ID / DOKU_SECRET_KEY Master Platform belum dikonfigurasi.',
    };
  }

  const adapter = new DokuAdapter();
  return adapter.verifyWebhook({
    rawBody: params.rawBody,
    parsedBody: params.parsedBody,
    headers: params.headers,
    credentials,
    requestTarget: params.requestTarget || '/api/webhooks/payment/doku/master',
  });
}

export function isDokuSubscriptionAmountValid(
  expectedGrandTotal: string,
  receivedAmount: string | null | undefined,
): boolean {
  if (!receivedAmount) return true;
  try {
    const expected = new Decimal(expectedGrandTotal).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const received = new Decimal(receivedAmount).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    return expected.equals(received);
  } catch {
    return false;
  }
}

export function isSafeHttpRedirectUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
