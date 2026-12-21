/**
 * Additional Frictionless, Non-Colliding Login Methods for Registered Users:
 *
 * 1. Kode Masuk 1x Pakai (OTP Email / WhatsApp):
 *    - 6-digit single-use HMAC-hashed code strictly bound to ONE registered account.
 *    - 5-minute TTL, max 5 tries, zero cross-user collision.
 *
 * 2. Login Cepat via QR Perangkat (Cross-Device QR Pairing):
 *    - Target device requests a single-use challengeId + 6-char pairing code (3-min TTL).
 *    - User approves from their ALREADY SIGNED-IN device (e.g. HP owner via Profil Akun).
 *    - Cryptographically binds the new session to the approving account — zero collision.
 */

import type express from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getCurrentSession } from '../lib/auth.ts';
import {
  resolveAccountScope,
  type PartitionedTenantDatabase,
  type SignedSessionPayload,
} from '../lib/db/tenant-db.ts';
import { sanitizeCustomerForApi } from '../lib/auth/account-management.ts';
import {
  DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
  DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
  normalizeIdleTimeoutMinutes,
} from '../lib/auth/session-timeout.ts';
import { recordSystemActivityLog } from '../lib/security/system-activity-log.ts';

interface OtpChallengeRecord {
  email: string;
  role: 'CUSTOMER' | 'MASTER_ADMIN';
  accountId: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
}

interface QrPairingChallenge {
  challengeId: string;
  pairCode: string;
  deviceLabel: string;
  status: 'PENDING' | 'APPROVED' | 'EXPIRED' | 'CONSUMED';
  createdAt: number;
  expiresAt: number;
  approvedResponse?: Record<string, unknown>;
}

const OTP_TTL_MS = 5 * 60 * 1000;
const QR_TTL_MS = 3 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const otpStore = new Map<string, OtpChallengeRecord>();
const qrStore = new Map<string, QrPairingChallenge>();
const qrPairCodeIndex = new Map<string, string>(); // pairCode -> challengeId

function hashOtpCode(email: string, code: string): string {
  const secret = process.env.AUTH_SESSION_SECRET || 'kasirakun-otp-ephemeral-secret';
  return crypto
    .createHmac('sha256', secret)
    .update(`${email.toLowerCase()}::${code}`)
    .digest('hex');
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

function generatePairCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

function cleanupExpiredChallenges(): void {
  const now = Date.now();
  for (const [k, v] of otpStore.entries()) {
    if (v.expiresAt <= now) otpStore.delete(k);
  }
  for (const [k, v] of qrStore.entries()) {
    if (v.expiresAt <= now) {
      qrStore.delete(k);
      qrPairCodeIndex.delete(v.pairCode);
    }
  }
}

export interface MountAuthExtraRoutesDeps {
  tenantDb: PartitionedTenantDatabase;
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
  signSessionToken: (payload: SignedSessionPayload) => string;
  clearBetterAuthCookies?: (res: express.Response) => void;
}

export function mountAuthExtraRoutes(
  app: express.Express,
  deps: MountAuthExtraRoutesDeps,
): void {
  const { tenantDb, extractSessionFromRequest, signSessionToken, clearBetterAuthCookies } = deps;

  // ---------------------------------------------------------------------------
  // METHOD 1: KODE MASUK 1x PAKAI (OTP EMAIL / WHATSAPP)
  // ---------------------------------------------------------------------------

  app.post('/api/auth/otp/request', async (req, res) => {
    cleanupExpiredChallenges();
    const schema = z.object({
      identifier: z.string().trim().min(3, 'Masukkan email atau username terdaftar.').max(180),
      channel: z.enum(['EMAIL', 'WHATSAPP']).optional().default('WHATSAPP'),
      whatsappNumber: z.string().trim().max(30).optional().default(''),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Email atau username tidak valid.',
      });
    }

    const needle = parsed.data.identifier.toLowerCase().replace(/^@/, '');
    const customer = tenantDb.findCustomerByUsernameOrEmail(needle);
    const masterAcc = !customer ? tenantDb.findMasterAccountByUsernameOrEmail(needle) : null;

    if (!customer && !masterAcc) {
      recordSystemActivityLog({
        actorEmail: needle,
        actorName: 'Pengunjung',
        actorRole: 'GUEST',
        category: 'AUTH_LOGIN',
        action: 'AUTH_OTP_REQUEST_UNKNOWN',
        status: 'FAILED',
        summary: `Permintaan kode masuk 1x pakai ditolak — akun "${needle}" tidak terdaftar.`,
        ipAddress: req.ip || '',
      });
      return res.status(404).json({
        error: 'Akun tersebut belum terdaftar. Pastikan email atau username sudah benar.',
      });
    }

    if (customer && (customer.status === 'SUSPENDED' || customer.status === 'DEACTIVATED')) {
      return res.status(403).json({
        error: 'Akun ini sedang dinonaktifkan. Hubungi admin untuk mengaktifkan kembali.',
      });
    }
    if (masterAcc && masterAcc.status !== 'ACTIVE') {
      return res.status(403).json({
        error: 'Akun Master Admin ini sedang ditangguhkan.',
      });
    }

    const resolvedEmail = (customer ? customer.email : masterAcc!.email).trim().toLowerCase();
    const resolvedName = customer ? customer.fullName : masterAcc!.fullName;
    const resolvedRole: 'CUSTOMER' | 'MASTER_ADMIN' = customer ? 'CUSTOMER' : 'MASTER_ADMIN';
    const accountId = customer ? customer.id : masterAcc!.id;

    const code = generateSixDigitOtp();
    const expiresAt = Date.now() + OTP_TTL_MS;
    otpStore.set(resolvedEmail, {
      email: resolvedEmail,
      role: resolvedRole,
      accountId,
      codeHash: hashOtpCode(resolvedEmail, code),
      expiresAt,
      attempts: 0,
      maxAttempts: MAX_OTP_ATTEMPTS,
    });

    // Optional live WhatsApp Fonnte delivery if configured in environment
    let deliveredVia: 'WHATSAPP_LIVE' | 'PREVIEW_SANDBOX' = 'PREVIEW_SANDBOX';
    const fonnteToken = (process.env.FONNTE_TOKEN || '').trim();
    const targetWa = (
      parsed.data.whatsappNumber ||
      (customer ? customer.phone : masterAcc?.phone) ||
      ''
    ).replace(/\D/g, '');
    if (parsed.data.channel === 'WHATSAPP' && fonnteToken && targetWa.length >= 10) {
      try {
        const waResp = await fetch('https://api.fonnte.com/send', {
          method: 'POST',
          headers: {
            Authorization: fonnteToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            target: targetWa,
            message: `Kode Masuk KasirAkun UMKM Anda: ${code}\nBerlaku 5 menit. Jangan bagikan ke siapa pun.`,
          }),
        });
        if (waResp.ok) {
          deliveredVia = 'WHATSAPP_LIVE';
        }
      } catch {
        deliveredVia = 'PREVIEW_SANDBOX';
      }
    }

    recordSystemActivityLog({
      actorEmail: resolvedEmail,
      actorName: resolvedName,
      actorRole: resolvedRole === 'MASTER_ADMIN' ? 'MASTER_ADMIN' : 'OWNER',
      tenantId: customer?.tenantIds?.[0] || '',
      category: 'AUTH_LOGIN',
      action: 'AUTH_OTP_REQUESTED',
      status: 'SUCCESS',
      summary: `Kode masuk 1x pakai dibuat untuk ${resolvedEmail} (${deliveredVia === 'WHATSAPP_LIVE' ? 'terkirim via WA' : 'mode langsung'}).`,
      ipAddress: req.ip || '',
    });

    const isProdLiveWa = process.env.NODE_ENV === 'production' && deliveredVia === 'WHATSAPP_LIVE';

    return res.status(200).json({
      ok: true,
      email: resolvedEmail,
      deliveredVia,
      expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
      ...(isProdLiveWa ? {} : { previewCode: code }),
      message:
        deliveredVia === 'WHATSAPP_LIVE'
          ? 'Kode 6 angka telah dikirim ke WhatsApp terdaftar.'
          : 'Kode masuk 6 angka siap digunakan (berlaku 5 menit).',
    });
  });

  app.post('/api/auth/otp/verify', async (req, res) => {
    cleanupExpiredChallenges();
    const schema = z.object({
      email: z.string().trim().min(3, 'Email wajib diisi.').max(180),
      code: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Kode masuk harus tepat 6 angka.'),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Format kode masuk tidak valid.',
      });
    }

    const emailKey = parsed.data.email.toLowerCase();
    const challenge = otpStore.get(emailKey);
    if (!challenge || challenge.expiresAt <= Date.now()) {
      otpStore.delete(emailKey);
      recordSystemActivityLog({
        actorEmail: emailKey,
        actorName: 'Pengguna',
        actorRole: 'GUEST',
        category: 'AUTH_LOGIN',
        action: 'AUTH_OTP_EXPIRED',
        status: 'FAILED',
        summary: `Verifikasi kode 1x pakai gagal — kode kedaluwarsa (${emailKey}).`,
        ipAddress: req.ip || '',
      });
      return res.status(401).json({
        error: 'Kode masuk sudah kedaluwarsa. Silakan minta kode baru.',
      });
    }

    challenge.attempts += 1;
    const expectedHash = challenge.codeHash;
    const suppliedHash = hashOtpCode(emailKey, parsed.data.code);
    const matches =
      expectedHash.length === suppliedHash.length &&
      crypto.timingSafeEqual(Buffer.from(expectedHash), Buffer.from(suppliedHash));

    if (!matches) {
      if (challenge.attempts >= challenge.maxAttempts) {
        otpStore.delete(emailKey);
      }
      recordSystemActivityLog({
        actorEmail: emailKey,
        actorName: 'Pengguna',
        actorRole: 'GUEST',
        category: 'AUTH_LOGIN',
        action: 'AUTH_OTP_INVALID',
        status: 'FAILED',
        summary: `Kode masuk 6 angka salah (percobaan ${challenge.attempts}/${challenge.maxAttempts}) untuk ${emailKey}.`,
        ipAddress: req.ip || '',
      });
      return res.status(401).json({
        error: `Kode masuk salah. Sisa percobaan: ${Math.max(0, challenge.maxAttempts - challenge.attempts)}.`,
      });
    }

    otpStore.delete(emailKey);

    if (challenge.role === 'MASTER_ADMIN') {
      const masterAcc = tenantDb.findMasterAccountByUsernameOrEmail(emailKey);
      if (!masterAcc || masterAcc.status !== 'ACTIVE') {
        return res.status(403).json({ error: 'Akun Master Admin tidak aktif.' });
      }
      tenantDb.upsertMasterAccount({ ...masterAcc, lastLoginAt: new Date().toISOString() });
      const token = signSessionToken({
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        ownerAccountId: masterAcc.id,
        email: masterAcc.email.toLowerCase(),
        allowedTenantIds: [],
        issuedAt: Date.now(),
      });
      clearBetterAuthCookies?.(res);
      recordSystemActivityLog({
        actorEmail: masterAcc.email,
        actorName: masterAcc.fullName,
        actorRole: 'MASTER_ADMIN',
        category: 'AUTH_LOGIN',
        action: 'LOGIN_OTP_MASTER_SUCCESS',
        status: 'SUCCESS',
        summary: `Master Admin masuk menggunakan Kode Masuk 1x Pakai (${masterAcc.email}).`,
        ipAddress: req.ip || '',
        userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
      });
      return res.status(200).json({
        authenticated: true,
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        email: masterAcc.email.toLowerCase(),
        username: masterAcc.username,
        fullName: masterAcc.fullName,
        phone: masterAcc.phone,
        idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
          masterAcc.idleTimeoutMinutes,
          DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
        ),
        token,
        customers: tenantDb.listCustomers().map(sanitizeCustomerForApi),
        workspaces: tenantDb.listAllWorkspaces(),
      });
    }

    const customer = tenantDb.findCustomerByUsernameOrEmail(emailKey);
    if (!customer) {
      return res.status(404).json({ error: 'Akun tidak ditemukan.' });
    }
    const scope = resolveAccountScope(customer);
    const workspaces = tenantDb.listWorkspacesForOwner(scope, customer.id);
    const token = signSessionToken({
      role: 'CUSTOMER',
      accountScope: scope,
      ownerAccountId: customer.id,
      email: customer.email,
      allowedTenantIds: customer.tenantIds,
      issuedAt: Date.now(),
    });
    clearBetterAuthCookies?.(res);

    recordSystemActivityLog({
      actorEmail: customer.email,
      actorName: customer.fullName,
      actorRole: 'OWNER',
      tenantId: customer.tenantIds[0] || '',
      category: 'AUTH_LOGIN',
      action: 'LOGIN_OTP_SUCCESS',
      status: 'SUCCESS',
      summary: `Berhasil masuk menggunakan Kode Masuk 1x Pakai (${customer.email}).`,
      ipAddress: req.ip || '',
      userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
    });

    return res.status(200).json({
      authenticated: true,
      role: 'CUSTOMER',
      accountScope: scope,
      idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
        customer.idleTimeoutMinutes,
        DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
      ),
      token,
      customer: sanitizeCustomerForApi(customer),
      workspaces,
    });
  });

  // ---------------------------------------------------------------------------
  // METHOD 2: LOGIN CEPAT VIA QR PERANGKAT (CROSS-DEVICE PAIRING)
  // ---------------------------------------------------------------------------

  app.post('/api/auth/qr-login/init', (req, res) => {
    cleanupExpiredChallenges();
    const deviceLabel = String(req.body?.deviceLabel || 'Perangkat Baru').trim().slice(0, 80);
    const challengeId = `qr_${crypto.randomBytes(12).toString('hex')}`;
    let pairCode = generatePairCode();
    while (qrPairCodeIndex.has(pairCode)) {
      pairCode = generatePairCode();
    }
    const now = Date.now();
    const record: QrPairingChallenge = {
      challengeId,
      pairCode,
      deviceLabel,
      status: 'PENDING',
      createdAt: now,
      expiresAt: now + QR_TTL_MS,
    };
    qrStore.set(challengeId, record);
    qrPairCodeIndex.set(pairCode, challengeId);

    return res.status(201).json({
      ok: true,
      challengeId,
      pairCode,
      expiresInSeconds: Math.round(QR_TTL_MS / 1000),
      qrPayload: `KASIRAKUN-LOGIN:${pairCode}`,
    });
  });

  app.get('/api/auth/qr-login/status/:challengeId', (req, res) => {
    cleanupExpiredChallenges();
    const challengeId = String(req.params.challengeId || '').trim();
    const record = qrStore.get(challengeId);
    if (!record) {
      return res.status(404).json({ ok: false, status: 'EXPIRED', error: 'Kode QR sudah kedaluwarsa.' });
    }
    if (record.expiresAt <= Date.now()) {
      qrStore.delete(challengeId);
      qrPairCodeIndex.delete(record.pairCode);
      return res.status(200).json({ ok: false, status: 'EXPIRED' });
    }
    if (record.status === 'APPROVED' && record.approvedResponse) {
      const payload = record.approvedResponse;
      record.status = 'CONSUMED';
      qrStore.delete(challengeId);
      qrPairCodeIndex.delete(record.pairCode);
      clearBetterAuthCookies?.(res);
      return res.status(200).json({
        ok: true,
        status: 'APPROVED',
        ...payload,
      });
    }
    return res.status(200).json({
      ok: true,
      status: record.status,
      remainingSeconds: Math.max(0, Math.round((record.expiresAt - Date.now()) / 1000)),
    });
  });

  app.post('/api/auth/qr-login/approve', async (req, res) => {
    cleanupExpiredChallenges();
    const session = await getCurrentSession(req, extractSessionFromRequest);
    if (!session) {
      return res.status(401).json({
        error: 'Anda harus sudah masuk di perangkat ini untuk menyetujui perangkat baru.',
      });
    }

    const rawCode = String(req.body?.pairCode || '')
      .replace(/^KASIRAKUN-LOGIN:/i, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase();

    if (rawCode.length !== 6) {
      return res.status(400).json({ error: 'Kode perangkat harus tepat 6 karakter.' });
    }

    const challengeId = qrPairCodeIndex.get(rawCode);
    const record = challengeId ? qrStore.get(challengeId) : undefined;
    if (!record || record.expiresAt <= Date.now() || record.status !== 'PENDING') {
      return res.status(404).json({
        error: 'Kode perangkat tidak ditemukan atau sudah kedaluwarsa. Muat ulang kode di layar masuk.',
      });
    }

    if (session.role === 'MASTER_ADMIN') {
      const masterAcc = tenantDb.findMasterAccountByUsernameOrEmail(session.email.toLowerCase());
      const token = signSessionToken({
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        ownerAccountId: masterAcc?.id || session.userId || 'master-admin',
        email: session.email.toLowerCase(),
        allowedTenantIds: [],
        issuedAt: Date.now(),
      });
      record.status = 'APPROVED';
      record.approvedResponse = {
        authenticated: true,
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        email: session.email.toLowerCase(),
        username: masterAcc?.username,
        fullName: masterAcc?.fullName || session.fullName,
        phone: masterAcc?.phone || '',
        idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
          masterAcc?.idleTimeoutMinutes,
          DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
        ),
        token,
        customers: tenantDb.listCustomers().map(sanitizeCustomerForApi),
        workspaces: tenantDb.listAllWorkspaces(),
      };
    } else {
      const customer = tenantDb.findCustomerByUsernameOrEmail(session.email.toLowerCase());
      if (!customer) {
        return res.status(404).json({ error: 'Profil akun tidak ditemukan untuk menyetujui perangkat.' });
      }
      const scope = resolveAccountScope(customer);
      const workspaces = tenantDb.listWorkspacesForOwner(scope, customer.id);
      const token = signSessionToken({
        role: 'CUSTOMER',
        accountScope: scope,
        ownerAccountId: customer.id,
        email: customer.email,
        allowedTenantIds: customer.tenantIds,
        issuedAt: Date.now(),
      });
      record.status = 'APPROVED';
      record.approvedResponse = {
        authenticated: true,
        role: 'CUSTOMER',
        accountScope: scope,
        idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
          customer.idleTimeoutMinutes,
          DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
        ),
        token,
        customer: sanitizeCustomerForApi(customer),
        workspaces,
      };
    }

    recordSystemActivityLog({
      actorEmail: session.email,
      actorName: session.fullName,
      actorRole: session.role === 'MASTER_ADMIN' ? 'MASTER_ADMIN' : 'OWNER',
      tenantId: session.allowedTenantIds?.[0] || '',
      category: 'AUTH_LOGIN',
      action: 'LOGIN_QR_DEVICE_APPROVED',
      status: 'SUCCESS',
      summary: `Menyetujui login cepat QR untuk perangkat "${record.deviceLabel}" (kode ${rawCode}).`,
      ipAddress: req.ip || '',
    });

    return res.status(200).json({
      ok: true,
      message: `Perangkat "${record.deviceLabel}" berhasil disetujui dan langsung masuk ke akun Anda.`,
    });
  });
}
