/**
 * Express routes for:
 * 1. Single-Device Session Conflict Resolution (Takeover / Cancel / Status / Logout)
 * 2. Post-Login Seamless Web-to-APK/PWA Session Handoff (No Re-Login Required)
 */

import type express from 'express';
import {
  signSessionToken,
  verifySessionToken,
  type PartitionedTenantDatabase,
  type SignedSessionPayload,
} from '../lib/db/tenant-db.ts';
import {
  buildAccountSessionKey,
  buildAppHandoffLinks,
  buildUserRealtimeChannel,
  generateSessionId,
  getSingleSessionGuardStore,
} from '../lib/auth/session-guard.ts';
import { publishRealtimeEvent } from './realtime-bus.ts';
import { recordSystemActivityLog } from '../lib/security/system-activity-log.ts';

export interface MountSessionHandoffDeps {
  tenantDb: PartitionedTenantDatabase;
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
  sanitizeCustomerForApi: (customer: any) => any;
  sanitizeStaffAccountForApi: (staff: any) => any;
  sanitizeWorkspaceStaffForApi: (workspace: any) => any;
  clearBetterAuthCookies: (res: express.Response) => void;
}

export function mountSessionHandoffRoutes(
  app: express.Express,
  deps: MountSessionHandoffDeps,
): void {
  const guard = getSingleSessionGuardStore();

  // POST /api/auth/session/takeover — User on Device B chooses "Pindah ke Perangkat Ini"
  app.post('/api/auth/session/takeover', (req, res) => {
    const conflictToken = String(req.body?.conflictToken || '').trim();
    if (!conflictToken) {
      return res.status(400).json({ error: 'Token konfirmasi pindah perangkat tidak ditemukan.' });
    }

    const pending = guard.consumeConflictForTakeover(conflictToken);
    if (!pending) {
      return res.status(410).json({
        error: 'Permintaan pindah perangkat sudah kedaluwarsa. Silakan masukkan ulang email & sandi Anda.',
      });
    }

    const newSessionId = generateSessionId();
    const { replacedSessionId } = guard.activateSession({
      accountKey: pending.accountKey,
      sessionId: newSessionId,
      deviceLabel: pending.incomingDeviceLabel,
      ipAddress: pending.incomingIpAddress,
    });

    const signedToken = signSessionToken({
      ...pending.sessionPayload,
      sessionId: newSessionId,
      issuedAt: Date.now(),
    });

    const realtimeUserChannel = buildUserRealtimeChannel(pending.accountKey);
    if (replacedSessionId) {
      publishRealtimeEvent(realtimeUserChannel, 'SESSION_REVOKED', {
        revokedSessionId: replacedSessionId,
        replacedByDevice: pending.incomingDeviceLabel,
        revokedAt: new Date().toISOString(),
        message: `Akun Anda baru saja dipindahkan ke ${pending.incomingDeviceLabel}. Sesi di perangkat ini dinonaktifkan otomatis agar tidak bentrok.`,
      });
    }

    recordSystemActivityLog({
      actorEmail: pending.sessionPayload.email,
      actorName: String(pending.authResponsePayload.fullName || pending.sessionPayload.email),
      actorRole:
        pending.sessionPayload.role === 'MASTER_ADMIN'
          ? 'MASTER_ADMIN'
          : pending.sessionPayload.role === 'STAFF'
            ? 'STAFF'
            : 'OWNER',
      category: 'AUTH_LOGIN',
      action: 'SESSION_DEVICE_TAKEOVER',
      status: 'SUCCESS',
      summary: `Sesi dipindahkan ke ${pending.incomingDeviceLabel}; perangkat sebelumnya (${pending.existingDeviceLabel}) otomatis dinonaktifkan.`,
      ipAddress: pending.incomingIpAddress,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 220),
    });

    deps.clearBetterAuthCookies(res);
    return res.status(200).json({
      ...pending.authResponsePayload,
      token: signedToken,
      sessionId: newSessionId,
      realtimeUserChannel,
      tookOverFromDevice: pending.existingDeviceLabel,
    });
  });

  // POST /api/auth/session/cancel — User on Device B chooses "Tetap di Perangkat Sebelumnya"
  app.post('/api/auth/session/cancel', (req, res) => {
    const conflictToken = String(req.body?.conflictToken || '').trim();
    if (conflictToken) {
      guard.cancelConflict(conflictToken);
    }
    return res.status(200).json({
      ok: true,
      message: 'Login dibatalkan. Sesi di perangkat sebelumnya tetap aktif.',
    });
  });

  // GET /api/auth/session/status — Lightweight 0-DB check if current device session is still active
  app.get('/api/auth/session/status', (req, res) => {
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ active: false, code: 'UNAUTHORIZED' });
    }
    const rawToken = authHeader.slice(7).trim();
    const payload = verifySessionToken(rawToken);
    if (!payload) {
      return res.status(401).json({ active: false, code: 'INVALID_TOKEN' });
    }
    const accountKey = buildAccountSessionKey(payload.role, payload.email);
    const check = guard.verifyAndTouchSession(accountKey, payload.sessionId);
    if (!check.ok) {
      return res.status(401).json({
        active: false,
        code: 'SESSION_TAKEN_OVER',
        replacedByDevice: check.replacedByDevice,
        error: `Akun Anda telah dipindahkan ke ${check.replacedByDevice}. Sesi di perangkat ini dinonaktifkan otomatis.`,
      });
    }
    return res.status(200).json({
      active: true,
      sessionId: payload.sessionId || null,
      realtimeUserChannel: buildUserRealtimeChannel(accountKey),
    });
  });

  // POST /api/auth/session/logout — Explicitly release active device session lock
  app.post('/api/auth/session/logout', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (session) {
      const accountKey = buildAccountSessionKey(session.role, session.email);
      guard.clearSession(accountKey, session.sessionId);
    }
    return res.status(200).json({ ok: true });
  });

  // POST /api/auth/handoff/create — Authenticated user creates a 1-time Web -> APK/PWA handoff link
  app.post('/api/auth/handoff/create', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu sebelum pindah ke aplikasi.' });
    }

    const authHeader = String(req.headers.authorization || '');
    const currentToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const accountKey = buildAccountSessionKey(session.role, session.email);
    const activeSid = session.sessionId || generateSessionId();

    // Build fresh, authoritative auth snapshot for the target APK/PWA container
    let authResponsePayload: Record<string, unknown> | null = null;
    if (session.role === 'MASTER_ADMIN') {
      const masterAcc = deps.tenantDb.findMasterAccountByUsernameOrEmail(session.email);
      authResponsePayload = {
        authenticated: true,
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        email: session.email,
        username: masterAcc?.username,
        fullName: masterAcc?.fullName || 'Master Admin',
        phone: masterAcc?.phone || '',
        token: currentToken,
        sessionId: activeSid,
        realtimeUserChannel: buildUserRealtimeChannel(accountKey),
        customers: deps.tenantDb.listCustomers().map(deps.sanitizeCustomerForApi),
        workspaces: deps.tenantDb.listAllWorkspaces(),
      };
    } else if (session.role === 'CUSTOMER') {
      const cust =
        deps.tenantDb.findCustomerById(session.ownerAccountId) ||
        deps.tenantDb.findCustomerByEmail(session.email);
      if (cust) {
        const workspaces = deps.tenantDb.listWorkspacesForOwner(session.accountScope, cust.id);
        authResponsePayload = {
          authenticated: true,
          role: 'CUSTOMER',
          accountScope: session.accountScope,
          email: cust.email,
          token: currentToken,
          sessionId: activeSid,
          realtimeUserChannel: buildUserRealtimeChannel(accountKey),
          customer: deps.sanitizeCustomerForApi(cust),
          workspaces,
        };
      }
    } else if (session.role === 'STAFF' && session.staffTenantId && session.staffId) {
      const wsRec = deps.tenantDb.findWorkspaceByTenantId(session.staffTenantId);
      const staffAcc = wsRec?.workspace.staffAccounts?.find((s) => s.id === session.staffId);
      const ownerAcc = wsRec ? deps.tenantDb.findCustomerById(wsRec.ownerAccountId) : null;
      if (wsRec && staffAcc) {
        authResponsePayload = {
          authenticated: true,
          role: 'STAFF',
          accountScope: wsRec.scope,
          email: staffAcc.email,
          token: currentToken,
          sessionId: activeSid,
          realtimeUserChannel: buildUserRealtimeChannel(accountKey),
          staff: deps.sanitizeStaffAccountForApi(staffAcc),
          ownerAccount: ownerAcc ? deps.sanitizeCustomerForApi(ownerAcc) : null,
          workspaces: [deps.sanitizeWorkspaceStaffForApi(wsRec.workspace)],
        };
      }
    }

    if (!authResponsePayload) {
      return res.status(404).json({ error: 'Data akun tidak ditemukan untuk perpindahan aplikasi.' });
    }

    const targetPreference = req.body?.targetPreference === 'PWA' ? 'PWA' : 'APK_FIRST';
    const handoff = guard.createAppHandoff({
      accountKey,
      sessionId: activeSid,
      targetPreference,
      authResponsePayload,
    });

    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').trim();
    const proto = String(
      req.headers['x-forwarded-proto'] || (rawHost.includes('localhost') || rawHost.startsWith('127.') ? 'http' : 'https'),
    )
      .split(',')[0]
      .trim();
    const origin = `${proto}://${rawHost}`;
    const links = buildAppHandoffLinks({ origin, token: handoff.token });

    return res.status(200).json({
      ok: true,
      token: handoff.token,
      expiresAt: handoff.expiresAt,
      links,
    });
  });

  // POST /api/auth/handoff/exchange — Target APK/PWA exchanges 1-time token to lock logged-in account (NO re-login!)
  app.post('/api/auth/handoff/exchange', (req, res) => {
    const token = String(req.body?.token || req.body?.handoffToken || '').trim();
    if (!token) {
      return res.status(400).json({ error: 'Kode perpindahan sesi tidak ditemukan.' });
    }

    const consumed = guard.consumeAppHandoff(token);
    if (!consumed) {
      return res.status(410).json({
        error: 'Tautan perpindahan aplikasi sudah digunakan atau kedaluwarsa. Silakan masuk kembali.',
      });
    }

    return res.status(200).json({
      ok: true,
      ...consumed.authResponsePayload,
      handoffCompleted: true,
    });
  });
}
