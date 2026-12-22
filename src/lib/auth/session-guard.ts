/**
 * Single-Device Active Session Guard & Seamless Web-to-APK/PWA Session Handoff Engine.
 *
 * Responsibilities:
 * 1. Single Active Device Guard:
 *    - Tracks the active session per account (`role:email`) with friendly device labels.
 *    - When the same account logs in from a second device while another session is active,
 *      returns a structured conflict + short-lived signed `conflictToken` so the user can
 *      choose:
 *        (a) Stay active on the previous device (cancel new login), OR
 *        (b) Move login to this device (atomically revokes previous session + pushes SSE kick).
 * 2. Seamless Post-Login Handoff (Web -> Android APK [Priority 1] -> Installed PWA [Priority 2]):
 *    - Mints a short-lived (5 min), single-use CSPRNG handoff token bound to the EXACT active
 *      session (`sessionId`) and auth payload snapshot.
 *    - Consuming the handoff token inside the APK or PWA locks that exact account immediately
 *      WITHOUT re-entering password/Google/Passkey and WITHOUT triggering a device conflict.
 */

import crypto from 'node:crypto';
import type { SignedSessionPayload } from '../db/tenant-db.ts';

export const ACTIVE_SESSION_IDLE_CONFLICT_MS = 12 * 60 * 60 * 1000; // 12 hours
export const CONFLICT_TOKEN_TTL_MS = 3 * 60 * 1000; // 3 minutes
export const HANDOFF_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const REVOKED_SESSION_RETENTION_MS = 24 * 60 * 60 * 1000; // 24 hours
export const ANDROID_APK_PACKAGE_ID = 'id.kasirakun.umkm';
export const ANDROID_APK_SCHEME = 'id.kasirakun.umkm';

export interface ActiveDeviceSessionRecord {
  accountKey: string;
  sessionId: string;
  deviceLabel: string;
  ipAddress: string;
  loggedInAt: string;
  lastSeenAt: string;
  loggedInAtMs: number;
  lastSeenAtMs: number;
}

export interface PendingSessionConflictRecord {
  conflictToken: string;
  accountKey: string;
  existingSessionId: string;
  existingDeviceLabel: string;
  existingLastSeenAt: string;
  incomingDeviceLabel: string;
  incomingIpAddress: string;
  sessionPayload: Omit<SignedSessionPayload, 'sessionId'>;
  authResponsePayload: Record<string, unknown>;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface PendingAppHandoffRecord {
  token: string;
  accountKey: string;
  sessionId: string;
  targetPreference: 'APK_FIRST' | 'PWA';
  authResponsePayload: Record<string, unknown>;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface SessionConflictCheckResult {
  hasConflict: boolean;
  conflictToken?: string;
  activeDevice?: {
    deviceLabel: string;
    loggedInAt: string;
    lastSeenAt: string;
  };
}

export function buildAccountSessionKey(role: string, email: string): string {
  return `${role.trim().toUpperCase()}:${email.trim().toLowerCase()}`;
}

export function buildUserRealtimeChannel(accountKey: string): string {
  const hash = crypto.createHash('sha256').update(`ka-user-ch:${accountKey}`).digest('hex').slice(0, 20);
  return `user:${hash}`;
}

export function formatFriendlyDeviceLabel(userAgent?: string | null): string {
  const ua = (userAgent || '').trim();
  if (!ua) return 'Perangkat Browser';

  const isAndroid = /Android/i.test(ua);
  const isIphone = /iPhone/i.test(ua);
  const isIpad = /iPad/i.test(ua);
  const isWindows = /Windows/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua);
  const isLinux = /Linux/i.test(ua) && !isAndroid;

  const isCapacitor = /KasirAkunAPK|Capacitor|wv\)/i.test(ua);
  const isEdge = /Edg\//i.test(ua);
  const isFirefox = /Firefox\//i.test(ua);
  const isChrome = /Chrome\//i.test(ua) && !isEdge;
  const isSafari = /Safari\//i.test(ua) && !isChrome && !isEdge;

  const browser = isCapacitor
    ? 'Aplikasi Android'
    : isEdge
      ? 'Edge'
      : isChrome
        ? 'Chrome'
        : isFirefox
          ? 'Firefox'
          : isSafari
            ? 'Safari'
            : 'Browser';

  const os = isAndroid
    ? 'Android'
    : isIphone
      ? 'iPhone'
      : isIpad
        ? 'iPad'
        : isWindows
          ? 'Windows'
          : isMac
            ? 'Mac'
            : isLinux
              ? 'Linux'
              : 'Perangkat';

  if (isCapacitor) return 'Aplikasi Android (APK)';
  return `${browser} di ${os}`;
}

export function generateSessionId(): string {
  return `sid_${Date.now().toString(36)}_${crypto.randomBytes(10).toString('hex')}`;
}

/**
 * Builds prioritized handoff URLs for Web -> Android APK (Priority 1) -> PWA (Priority 2).
 */
export function buildAppHandoffLinks(params: {
  origin: string;
  token: string;
  packageId?: string;
}): {
  pwaUrl: string;
  apkCustomSchemeUrl: string;
  androidIntentUrl: string;
} {
  const cleanOrigin = params.origin.replace(/\/+$/, '');
  const encodedToken = encodeURIComponent(params.token);
  const pkg = params.packageId || ANDROID_APK_PACKAGE_ID;

  // Fallback & PWA target URL (HTTPS same origin -> opens installed PWA or stays logged in cleanly)
  const pwaUrl = `${cleanOrigin}/app-handoff?token=${encodedToken}&target=pwa`;
  // Direct custom scheme URL for Android Capacitor APK
  const apkCustomSchemeUrl = `${ANDROID_APK_SCHEME}://app-handoff?token=${encodedToken}`;
  // Chrome Android Intent URI: opens APK if installed; otherwise seamlessly redirects to pwaUrl!
  const androidIntentUrl =
    `intent://app-handoff?token=${encodedToken}` +
    `#Intent;scheme=${ANDROID_APK_SCHEME};package=${pkg};` +
    `S.browser_fallback_url=${encodeURIComponent(pwaUrl)};end`;

  return {
    pwaUrl,
    apkCustomSchemeUrl,
    androidIntentUrl,
  };
}

export class SingleSessionGuardStore {
  private activeByAccount = new Map<string, ActiveDeviceSessionRecord>();
  private revokedSessions = new Map<string, { accountKey: string; revokedAtMs: number; replacedByDevice: string }>();
  private pendingConflicts = new Map<string, PendingSessionConflictRecord>();
  private pendingHandoffs = new Map<string, PendingAppHandoffRecord>();

  private cleanup(nowMs: number): void {
    for (const [k, rec] of this.pendingConflicts.entries()) {
      if (rec.expiresAtMs <= nowMs) this.pendingConflicts.delete(k);
    }
    for (const [k, rec] of this.pendingHandoffs.entries()) {
      if (rec.expiresAtMs <= nowMs) this.pendingHandoffs.delete(k);
    }
    for (const [sid, rec] of this.revokedSessions.entries()) {
      if (nowMs - rec.revokedAtMs > REVOKED_SESSION_RETENTION_MS) {
        this.revokedSessions.delete(sid);
      }
    }
  }

  /**
   * Registers a brand-new active session for an account. If an existing session is active
   * and `forceTakeover` is true, revokes the previous session and returns its ID.
   */
  activateSession(params: {
    accountKey: string;
    sessionId: string;
    deviceLabel: string;
    ipAddress: string;
    nowMs?: number;
  }): { replacedSessionId: string | null } {
    const nowMs = params.nowMs ?? Date.now();
    this.cleanup(nowMs);
    const prev = this.activeByAccount.get(params.accountKey);
    let replacedSessionId: string | null = null;

    if (prev && prev.sessionId !== params.sessionId) {
      replacedSessionId = prev.sessionId;
      this.revokedSessions.set(prev.sessionId, {
        accountKey: params.accountKey,
        revokedAtMs: nowMs,
        replacedByDevice: params.deviceLabel,
      });
    }

    const nowIso = new Date(nowMs).toISOString();
    this.activeByAccount.set(params.accountKey, {
      accountKey: params.accountKey,
      sessionId: params.sessionId,
      deviceLabel: params.deviceLabel,
      ipAddress: params.ipAddress,
      loggedInAt: nowIso,
      lastSeenAt: nowIso,
      loggedInAtMs: nowMs,
      lastSeenAtMs: nowMs,
    });

    return { replacedSessionId };
  }

  /**
   * Checks whether logging in on a new device conflicts with an existing live session.
   * If conflict exists, stores a short-lived signed `conflictToken` so the user can choose
   * to cancel or move their session here without re-typing password/CAPTCHA.
   */
  checkOrCreateConflict(params: {
    accountKey: string;
    currentRequestSessionId?: string | null;
    incomingDeviceLabel: string;
    incomingIpAddress: string;
    sessionPayload: Omit<SignedSessionPayload, 'sessionId'>;
    authResponsePayload: Record<string, unknown>;
    nowMs?: number;
  }): SessionConflictCheckResult {
    const nowMs = params.nowMs ?? Date.now();
    this.cleanup(nowMs);

    const existing = this.activeByAccount.get(params.accountKey);
    if (!existing) {
      return { hasConflict: false };
    }

    // Expired/stale session (>12h idle) does not trigger a conflict
    if (nowMs - existing.lastSeenAtMs > ACTIVE_SESSION_IDLE_CONFLICT_MS) {
      return { hasConflict: false };
    }

    // Same session refreshing does not conflict
    if (params.currentRequestSessionId && params.currentRequestSessionId === existing.sessionId) {
      return { hasConflict: false };
    }

    const conflictToken = `cft_${crypto.randomBytes(20).toString('hex')}`;
    this.pendingConflicts.set(conflictToken, {
      conflictToken,
      accountKey: params.accountKey,
      existingSessionId: existing.sessionId,
      existingDeviceLabel: existing.deviceLabel,
      existingLastSeenAt: existing.lastSeenAt,
      incomingDeviceLabel: params.incomingDeviceLabel,
      incomingIpAddress: params.incomingIpAddress,
      sessionPayload: params.sessionPayload,
      authResponsePayload: params.authResponsePayload,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + CONFLICT_TOKEN_TTL_MS,
    });

    return {
      hasConflict: true,
      conflictToken,
      activeDevice: {
        deviceLabel: existing.deviceLabel,
        loggedInAt: existing.loggedInAt,
        lastSeenAt: existing.lastSeenAt,
      },
    };
  }

  /**
   * Consumes a pending conflict token when the user chooses "Pindah ke Perangkat Ini".
   */
  consumeConflictForTakeover(
    conflictToken: string,
    nowMs: number = Date.now(),
  ): PendingSessionConflictRecord | null {
    this.cleanup(nowMs);
    const rec = this.pendingConflicts.get(conflictToken);
    if (!rec || rec.expiresAtMs <= nowMs) {
      this.pendingConflicts.delete(conflictToken);
      return null;
    }
    this.pendingConflicts.delete(conflictToken);
    return rec;
  }

  /**
   * Cancels a pending conflict when the user chooses "Tetap di Perangkat Sebelumnya".
   */
  cancelConflict(conflictToken: string): boolean {
    return this.pendingConflicts.delete(conflictToken);
  }

  /**
   * Touches lastSeenAt on active authenticated requests and verifies the session wasn't revoked.
   */
  verifyAndTouchSession(
    accountKey: string,
    sessionId?: string,
    nowMs: number = Date.now(),
  ): { ok: true } | { ok: false; replacedByDevice: string } {
    if (!sessionId) {
      return { ok: true };
    }
    const revoked = this.revokedSessions.get(sessionId);
    if (revoked) {
      return { ok: false, replacedByDevice: revoked.replacedByDevice };
    }
    const active = this.activeByAccount.get(accountKey);
    if (active && active.sessionId === sessionId) {
      active.lastSeenAtMs = nowMs;
      active.lastSeenAt = new Date(nowMs).toISOString();
    }
    return { ok: true };
  }

  /**
   * Explicit logout releases the active session lock so the next device won't see a stale conflict.
   */
  clearSession(accountKey: string, sessionId?: string): void {
    const active = this.activeByAccount.get(accountKey);
    if (!active) return;
    if (!sessionId || active.sessionId === sessionId) {
      this.activeByAccount.delete(accountKey);
    }
  }

  /**
   * Mints a single-use 5-minute handoff token bound to the active session so switching
   * from Web -> APK or Web -> PWA locks the exact same account without re-login.
   */
  createAppHandoff(params: {
    accountKey: string;
    sessionId: string;
    targetPreference: 'APK_FIRST' | 'PWA';
    authResponsePayload: Record<string, unknown>;
    nowMs?: number;
  }): { token: string; expiresAt: string } {
    const nowMs = params.nowMs ?? Date.now();
    this.cleanup(nowMs);
    const token = `hnd_${crypto.randomBytes(24).toString('hex')}`;
    const expiresAtMs = nowMs + HANDOFF_TOKEN_TTL_MS;

    this.pendingHandoffs.set(token, {
      token,
      accountKey: params.accountKey,
      sessionId: params.sessionId,
      targetPreference: params.targetPreference,
      authResponsePayload: params.authResponsePayload,
      createdAtMs: nowMs,
      expiresAtMs,
    });

    return {
      token,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  /**
   * Atomically consumes a handoff token once and returns the locked account payload.
   */
  consumeAppHandoff(
    token: string,
    nowMs: number = Date.now(),
  ): PendingAppHandoffRecord | null {
    this.cleanup(nowMs);
    const rec = this.pendingHandoffs.get(token);
    if (!rec || rec.expiresAtMs <= nowMs) {
      this.pendingHandoffs.delete(token);
      return null;
    }
    // Single-use: immediately delete upon exchange
    this.pendingHandoffs.delete(token);

    // Ensure the underlying session was not revoked in the meantime
    if (this.revokedSessions.has(rec.sessionId)) {
      return null;
    }
    return rec;
  }

  getActiveSession(accountKey: string): ActiveDeviceSessionRecord | null {
    return this.activeByAccount.get(accountKey) ?? null;
  }
}

let singletonGuard: SingleSessionGuardStore | null = null;

export function getSingleSessionGuardStore(): SingleSessionGuardStore {
  if (!singletonGuard) {
    singletonGuard = new SingleSessionGuardStore();
  }
  return singletonGuard;
}
