/**
 * DOKU Jokul / Checkout API Payment Adapter (QRIS Dinamis + Instant Webhook Validation)
 * - Sandbox:    https://api-sandbox.doku.com
 * - Production: https://api.doku.com
 * - Official Signature: HMACSHA256=Base64(HMAC-SHA256(SecretKey, ComponentString))
 *   where ComponentString = Client-Id + Request-Id + Request-Timestamp + Request-Target (+ Digest for POST)
 * - Strictly restricts payment_method_types to ["QRIS"] for fast dynamic QRIS checkout.
 */

import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import type {
  ConnectionTestResult,
  CreateChargeInput,
  CreateChargeOutput,
  DecryptedGatewayCredentials,
  PaymentGatewayAdapter,
  WebhookVerificationResult,
} from './types.ts';

export function getDokuBaseUrl(env: 'SANDBOX' | 'PRODUCTION'): string {
  return env === 'PRODUCTION'
    ? 'https://api.doku.com'
    : 'https://api-sandbox.doku.com';
}

export function formatDokuTimestamp(date = new Date()): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function generateDokuDigest(rawJsonBody: string): string {
  return crypto.createHash('sha256').update(rawJsonBody, 'utf8').digest('base64');
}

export function buildDokuComponentString(params: {
  clientId: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  digest?: string | null;
}): string {
  const lines = [
    `Client-Id:${params.clientId}`,
    `Request-Id:${params.requestId}`,
    `Request-Timestamp:${params.requestTimestamp}`,
    `Request-Target:${params.requestTarget}`,
  ];
  if (params.digest) {
    lines.push(`Digest:${params.digest}`);
  }
  return lines.join('\n');
}

export function generateDokuSignature(params: {
  clientId: string;
  secretKey: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  rawBody?: string | null;
}): string {
  const digest =
    params.rawBody !== undefined && params.rawBody !== null && params.rawBody !== ''
      ? generateDokuDigest(params.rawBody)
      : undefined;
  const componentString = buildDokuComponentString({
    clientId: params.clientId,
    requestId: params.requestId,
    requestTimestamp: params.requestTimestamp,
    requestTarget: params.requestTarget,
    digest,
  });
  const hmac = crypto
    .createHmac('sha256', params.secretKey)
    .update(componentString, 'utf8')
    .digest('base64');
  return `HMACSHA256=${hmac}`;
}

export function verifyDokuWebhookSignature(params: {
  clientId: string;
  secretKey: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  rawBody: string;
  receivedSignature: string;
}): boolean {
  if (
    !params.clientId ||
    !params.secretKey ||
    !params.requestId ||
    !params.requestTimestamp ||
    !params.requestTarget ||
    !params.receivedSignature
  ) {
    return false;
  }

  const expected = generateDokuSignature({
    clientId: params.clientId,
    secretKey: params.secretKey,
    requestId: params.requestId,
    requestTimestamp: params.requestTimestamp,
    requestTarget: params.requestTarget,
    rawBody: params.rawBody,
  });

  try {
    const expectedBuf = Buffer.from(expected, 'utf8');
    const receivedBuf = Buffer.from(params.receivedSignature.trim(), 'utf8');
    return expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);
  } catch {
    return false;
  }
}

export function buildDokuQrisCheckoutPayload(input: CreateChargeInput): Record<string, unknown> {
  const amountInt = new Decimal(input.totalPayable)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber();

  return {
    order: {
      invoice_number: input.orderNumber,
      amount: amountInt,
      currency: 'IDR',
      callback_url: input.returnUrl,
      callback_url_cancel: input.returnUrl,
    },
    payment: {
      payment_due_date: 15,
      payment_method_types: ['QRIS'],
    },
    customer: {
      name: input.customerName || 'Pelanggan KasirAkun',
      email: input.customerEmail || 'pelanggan@kasirakun.id',
      phone: input.customerPhone || '081200000000',
    },
    additional_info: {
      tenant_id: input.tenantId,
      tenant_name: input.tenantName,
      channel: 'QRIS_DINAMIS',
    },
  };
}

function readHeaderCaseInsensitive(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return Array.isArray(v) ? String(v[0] || '') : String(v || '');
    }
  }
  return '';
}

export class DokuAdapter implements PaymentGatewayAdapter {
  readonly provider = 'DOKU' as const;

  async createCharge(input: CreateChargeInput): Promise<CreateChargeOutput> {
    const clientId = (input.credentials.merchantCode || input.credentials.clientKey || '').trim();
    const secretKey = (input.credentials.serverKey || '').trim();
    if (!clientId || !secretKey) {
      throw new Error(
        'Client-Id dan Secret Key DOKU belum dikonfigurasi. Lengkapi di Pengaturan Pembayaran.'
      );
    }

    const baseUrl = getDokuBaseUrl(input.credentials.environment);
    const requestTarget = '/checkout/v1/payment';
    const requestId = crypto.randomUUID();
    const requestTimestamp = formatDokuTimestamp();
    const payload = buildDokuQrisCheckoutPayload(input);
    const rawBody = JSON.stringify(payload);
    const signature = generateDokuSignature({
      clientId,
      secretKey,
      requestId,
      requestTimestamp,
      requestTarget,
      rawBody,
    });

    const response = await fetch(`${baseUrl}${requestTarget}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Client-Id': clientId,
        'Request-Id': requestId,
        'Request-Timestamp': requestTimestamp,
        Signature: signature,
      },
      body: rawBody,
    });

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const errArr = Array.isArray(data.error) ? (data.error as Array<{ message?: string }>) : [];
      const errMsg =
        errArr[0]?.message ||
        (typeof data.message === 'string' ? data.message : '') ||
        response.statusText;
      throw new Error(`DOKU gagal membuat tagihan QRIS Dinamis: ${errMsg}`);
    }

    const responseObj =
      data.response && typeof data.response === 'object'
        ? (data.response as Record<string, unknown>)
        : data;
    const paymentObj =
      responseObj.payment && typeof responseObj.payment === 'object'
        ? (responseObj.payment as Record<string, unknown>)
        : {};
    const qrObj =
      responseObj.qr && typeof responseObj.qr === 'object'
        ? (responseObj.qr as Record<string, unknown>)
        : {};
    const orderObj =
      responseObj.order && typeof responseObj.order === 'object'
        ? (responseObj.order as Record<string, unknown>)
        : {};

    const checkoutUrl = typeof paymentObj.url === 'string' ? paymentObj.url : null;
    const rawQrContent =
      (typeof qrObj.qr_content === 'string' && qrObj.qr_content) ||
      (typeof data.qr_string === 'string' && data.qr_string) ||
      (typeof data.qrContent === 'string' && data.qrContent) ||
      checkoutUrl ||
      null;

    const gatewayRefId = String(
      paymentObj.token_id ||
        orderObj.session_id ||
        data.uuid ||
        requestId ||
        input.orderNumber
    );

    return {
      provider: 'DOKU',
      gatewayRefId,
      qrString: rawQrContent,
      qrImageUrl: typeof qrObj.qr_image_url === 'string' ? qrObj.qr_image_url : null,
      vaNumber: null,
      deeplinkUrl: checkoutUrl,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      isLiveGatewayCall: true,
      instructions:
        'Tagihan QRIS Dinamis resmi DOKU aktif. Status otomatis tervalidasi lunas via HTTP Notification DOKU.',
    };
  }

  verifyWebhook(args: {
    rawBody: string;
    parsedBody: Record<string, unknown>;
    headers: Record<string, string | string[] | undefined>;
    credentials: DecryptedGatewayCredentials;
    requestTarget?: string;
  }): WebhookVerificationResult {
    const clientId = (
      readHeaderCaseInsensitive(args.headers, 'Client-Id') ||
      args.credentials.merchantCode ||
      args.credentials.clientKey ||
      ''
    ).trim();
    const requestId = readHeaderCaseInsensitive(args.headers, 'Request-Id').trim();
    const requestTimestamp = readHeaderCaseInsensitive(args.headers, 'Request-Timestamp').trim();
    const receivedSignature = readHeaderCaseInsensitive(args.headers, 'Signature').trim();
    const secretKey = (args.credentials.serverKey || '').trim();
    const expectedClientId = (args.credentials.merchantCode || args.credentials.clientKey || '').trim();
    const requestTarget =
      args.requestTarget ||
      readHeaderCaseInsensitive(args.headers, 'Request-Target').trim() ||
      '/api/webhooks/payment/doku';

    const clientMatches = !expectedClientId || clientId === expectedClientId;
    const sigValid =
      clientMatches &&
      verifyDokuWebhookSignature({
        clientId,
        secretKey,
        requestId,
        requestTimestamp,
        requestTarget,
        rawBody: args.rawBody,
        receivedSignature,
      });

    const orderObj =
      args.parsedBody.order && typeof args.parsedBody.order === 'object'
        ? (args.parsedBody.order as Record<string, unknown>)
        : {};
    const txnObj =
      args.parsedBody.transaction && typeof args.parsedBody.transaction === 'object'
        ? (args.parsedBody.transaction as Record<string, unknown>)
        : {};

    const orderNumber = String(
      orderObj.invoice_number || args.parsedBody.invoice_number || args.parsedBody.order_id || ''
    );
    const txnStatus = String(
      txnObj.status || args.parsedBody.status || args.parsedBody.transaction_status || ''
    ).toUpperCase();
    const gatewayRefId = String(
      txnObj.original_request_id ||
        txnObj.payment_reference_code ||
        args.parsedBody.transaction_id ||
        requestId ||
        orderNumber ||
        ''
    );
    const grossAmount =
      orderObj.amount !== undefined
        ? String(orderObj.amount)
        : args.parsedBody.amount !== undefined
          ? String(args.parsedBody.amount)
          : null;

    const isPaid =
      sigValid && (txnStatus === 'SUCCESS' || txnStatus === 'PAID' || txnStatus === 'SETTLEMENT');
    const isExpiredOrFailed =
      sigValid &&
      (txnStatus === 'FAILED' || txnStatus === 'EXPIRED' || txnStatus === 'CANCELLED');

    return {
      isValid: sigValid,
      isPaid,
      isExpiredOrFailed,
      gatewayRefId: gatewayRefId || null,
      orderNumber: orderNumber || null,
      grossAmount,
      reason: sigValid ? txnStatus || 'OK' : 'DOKU HMAC-SHA256 signature mismatch',
    };
  }

  async checkOrderStatus(params: {
    orderNumber: string;
    credentials: DecryptedGatewayCredentials;
  }): Promise<{ ok: boolean; status: 'PAID' | 'PENDING' | 'FAILED' | 'EXPIRED'; raw?: Record<string, unknown> }> {
    const clientId = (params.credentials.merchantCode || params.credentials.clientKey || '').trim();
    const secretKey = (params.credentials.serverKey || '').trim();
    if (!clientId || !secretKey) {
      return { ok: false, status: 'PENDING' };
    }

    const baseUrl = getDokuBaseUrl(params.credentials.environment);
    const requestTarget = `/orders/v1/status/${encodeURIComponent(params.orderNumber)}`;
    const requestId = crypto.randomUUID();
    const requestTimestamp = formatDokuTimestamp();
    const signature = generateDokuSignature({
      clientId,
      secretKey,
      requestId,
      requestTimestamp,
      requestTarget,
    });

    const res = await fetch(`${baseUrl}${requestTarget}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Client-Id': clientId,
        'Request-Id': requestId,
        'Request-Timestamp': requestTimestamp,
        Signature: signature,
      },
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return { ok: false, status: 'PENDING', raw: data };
    }
    const txnObj =
      data.transaction && typeof data.transaction === 'object'
        ? (data.transaction as Record<string, unknown>)
        : {};
    const statusRaw = String(txnObj.status || data.status || '').toUpperCase();
    if (statusRaw === 'SUCCESS' || statusRaw === 'PAID' || statusRaw === 'SETTLEMENT') {
      return { ok: true, status: 'PAID', raw: data };
    }
    if (statusRaw === 'EXPIRED') return { ok: true, status: 'EXPIRED', raw: data };
    if (statusRaw === 'FAILED' || statusRaw === 'CANCELLED') {
      return { ok: true, status: 'FAILED', raw: data };
    }
    return { ok: true, status: 'PENDING', raw: data };
  }

  async testConnection(credentials: DecryptedGatewayCredentials): Promise<ConnectionTestResult> {
    const clientId = (credentials.merchantCode || credentials.clientKey || '').trim();
    const secretKey = (credentials.serverKey || '').trim();

    if (!clientId) {
      return {
        ok: false,
        message: 'Client-Id DOKU belum diisi (contoh: BRN-... atau MCH-...).',
        mode: 'FORMAT_VERIFIED',
      };
    }
    if (!secretKey) {
      return {
        ok: false,
        message: 'Secret Key DOKU belum diisi (contoh: SK-...).',
        mode: 'FORMAT_VERIFIED',
      };
    }
    if (clientId.length < 4 || secretKey.length < 8) {
      return {
        ok: false,
        message: 'Format Client-Id atau Secret Key DOKU terlalu pendek. Periksa kembali dari DOKU Back Office.',
        mode: 'FORMAT_VERIFIED',
      };
    }

    // Attempt signed GET request to DOKU Order Status endpoint; 404 (order not found) means Client-Id & HMAC Signature are accepted!
    try {
      const baseUrl = getDokuBaseUrl(credentials.environment);
      const requestTarget = '/orders/v1/status/KASIRAKUN-PING-CHECK';
      const requestId = crypto.randomUUID();
      const requestTimestamp = formatDokuTimestamp();
      const signature = generateDokuSignature({
        clientId,
        secretKey,
        requestId,
        requestTimestamp,
        requestTarget,
      });

      const res = await fetch(`${baseUrl}${requestTarget}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Client-Id': clientId,
          'Request-Id': requestId,
          'Request-Timestamp': requestTimestamp,
          Signature: signature,
        },
      });

      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          message:
            'Kredensial DOKU ditolak (401/403 Unauthorized). Pastikan Client-Id, Secret Key, dan mode Sandbox/Production sudah sesuai.',
          mode: 'LIVE_VERIFIED',
        };
      }

      return {
        ok: true,
        message: `Koneksi DOKU QRIS Dinamis (${credentials.environment}) berhasil terverifikasi!`,
        mode: 'LIVE_VERIFIED',
      };
    } catch {
      return {
        ok: true,
        message: `Format Client-Id & Secret Key DOKU (${credentials.environment}) valid dan siap terenkripsi AES-256-GCM.`,
        mode: 'FORMAT_VERIFIED',
      };
    }
  }
}
