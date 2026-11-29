/**
 * KasirAkun UMKM — WebAuthn / Passkey Authentication & Device Management Routes
 *
 * Security invariants:
 * - Registration, listing, and revocation require a valid signed Bearer session token.
 * - Every Passkey is bound to a unique `principalKey` (`MASTER_ADMIN:<id>`, `CUSTOMER:<scope>:<id>`,
 *   `STAFF:<scope>:<ownerId>:<staffId>`) and a 32-byte collision-free SHA-256 `userID`, so multiple
 *   users sharing one phone/tablet never collide.
 * - Challenges are single-use (consumed atomically on first verify) with a 5-minute TTL.
 * - RP ID and expected origins are derived strictly from trusted HTTP headers, never client body.
 * - Login re-verifies LIVE account status (ACTIVE / not suspended / not expired) before issuing a token.
 */

import type express from 'express';
import { z } from 'zod';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import {
  PartitionedTenantDatabase,
  resolveAccountScope,
  signSessionToken,
  type SignedSessionPayload,
} from '../lib/db/tenant-db.ts';
import { sanitizeCustomerForApi } from '../lib/auth/account-management.ts';
import {
  DEFAULT_MASTER_IDLE_TIMEOUT_MINUTES,
  DEFAULT_STAFF_IDLE_TIMEOUT_MINUTES,
  DEFAULT_USER_IDLE_TIMEOUT_MINUTES,
  normalizeIdleTimeoutMinutes,
} from '../lib/auth/session-timeout.ts';
import {
  PasskeyChallengeStore,
  buildPasskeyPrincipalKey,
  deriveWebAuthnUserId,
  isPasskeyAllowedForLoginTab,
  resolveRequestWebAuthnOriginAndRpId,
  sanitizePasskeyDeviceLabel,
  sanitizePasskeySummary,
  type PasskeyLoginTab,
  type UserPasskeyRecord,
} from '../lib/auth/passkey-service.ts';

export interface MountPasskeyRoutesDeps {
  tenantDb: PartitionedTenantDatabase;
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
  challengeStore?: PasskeyChallengeStore;
}

const registerVerifySchema = z.object({
  challengeId: z.string().trim().min(8).max(200),
  response: z.record(z.string(), z.unknown()),
  deviceLabel: z.string().max(100).optional(),
});

const loginOptionsSchema = z.object({
  identifier: z.string().trim().max(255).optional(),
  targetTab: z.enum(['CUSTOMER', 'MASTER']).optional(),
});

const loginVerifySchema = z.object({
  challengeId: z.string().trim().min(8).max(200),
  response: z.record(z.string(), z.unknown()),
  targetTab: z.enum(['CUSTOMER', 'MASTER']).optional(),
});

interface ResolvedLivePrincipal {
  principalKey: string;
  email: string;
  userName: string;
  displayName: string;
  staffTenantId?: string;
}

function resolveLivePrincipalForSession(
  tenantDb: PartitionedTenantDatabase,
  session: SignedSessionPayload,
): { ok: true; principal: ResolvedLivePrincipal } | { ok: false; status: number; error: string } {
  const principalKey = buildPasskeyPrincipalKey({
    role: session.role,
    accountScope: session.accountScope,
    ownerAccountId: session.ownerAccountId,
    staffId: session.staffId,
  });

  if (session.role === 'MASTER_ADMIN') {
    const master =
      tenantDb.findMasterAccountById(session.ownerAccountId) ||
      tenantDb.findMasterAccountByEmail(session.email);
    if (master && master.status !== 'ACTIVE') {
      return {
        ok: false,
        status: 403,
        error: 'Akun Master Admin ini sedang ditangguhkan sehingga tidak dapat mendaftarkan Passkey.',
      };
    }
    const email = master?.email || session.email;
    const displayName = master?.fullName || 'Master Admin KasirAkun';
    return {
      ok: true,
      principal: {
        principalKey,
        email,
        userName: `${email} (Master Admin)`,
        displayName,
      },
    };
  }

  if (session.role === 'STAFF') {
    if (!session.staffId) {
      return { ok: false, status: 401, error: 'Sesi pegawai tidak lengkap.' };
    }
    const ownerWorkspaces = tenantDb.listWorkspacesForOwner(
      session.accountScope,
      session.ownerAccountId,
    );
    const matchedWs =
      (session.staffTenantId
        ? ownerWorkspaces.find((w) => w.tenant.id === session.staffTenantId)
        : undefined) ||
      ownerWorkspaces.find((w) => (w.staffAccounts ?? []).some((s) => s.id === session.staffId));
    const staff = matchedWs?.staffAccounts?.find((s) => s.id === session.staffId);
    if (!matchedWs || !staff) {
      return { ok: false, status: 404, error: 'Akun pegawai tidak ditemukan.' };
    }
    if (!staff.isActive) {
      return { ok: false, status: 403, error: 'Akun pegawai ini sedang dinonaktifkan.' };
    }
    const owner = tenantDb.findCustomerById(session.ownerAccountId);
    if (owner && (owner.status === 'SUSPENDED' || owner.status === 'DEACTIVATED')) {
      return { ok: false, status: 403, error: 'Akun pemilik usaha sedang nonaktif.' };
    }
    return {
      ok: true,
      principal: {
        principalKey,
        email: staff.email,
        userName: `${staff.email} (${staff.roleTitle} · ${matchedWs.tenant.name})`,
        displayName: `${staff.fullName} (${staff.roleTitle})`,
        staffTenantId: matchedWs.tenant.id,
      },
    };
  }

  // CUSTOMER
  const customer =
    tenantDb.findCustomerById(session.ownerAccountId) ||
    tenantDb.findCustomerByEmail(session.email);
  if (!customer) {
    return { ok: false, status: 404, error: 'Akun pelanggan tidak ditemukan.' };
  }
  if (customer.status === 'SUSPENDED' || customer.status === 'DEACTIVATED') {
    return {
      ok: false,
      status: 403,
      error: `Akun ini berstatus ${customer.status}. Hubungi Master Admin.`,
    };
  }
  if (
    customer.accountScope === 'DEMO' &&
    customer.demoExpiresAt &&
    new Date(customer.demoExpiresAt).getTime() < Date.now()
  ) {
    return {
      ok: false,
      status: 403,
      error: 'Masa uji coba akun demo ini telah berakhir.',
    };
  }
  const workspaces = tenantDb.listWorkspacesForOwner(session.accountScope, customer.id);
  const primaryBizName =
    workspaces.find((w) => w.tenant.id === customer.primaryTenantId)?.tenant.name ||
    workspaces[0]?.tenant.name;
  return {
    ok: true,
    principal: {
      principalKey,
      email: customer.email,
      userName: primaryBizName ? `${customer.email} (${primaryBizName})` : customer.email,
      displayName: customer.fullName,
    },
  };
}

function resolveCandidatePasskeysForIdentifier(
  tenantDb: PartitionedTenantDatabase,
  identifier: string,
  targetTab?: PasskeyLoginTab,
): UserPasskeyRecord[] {
  const norm = identifier.trim().toLowerCase().replace(/^@/, '');
  if (!norm) return [];

  const matchedKeys = new Set<string>();

  if (targetTab !== 'CUSTOMER') {
    const master = tenantDb.findMasterAccountByUsernameOrEmail(norm);
    if (master) {
      matchedKeys.add(
        buildPasskeyPrincipalKey({
          role: 'MASTER_ADMIN',
          accountScope: 'REAL',
          ownerAccountId: master.id,
        }),
      );
    }
  }

  if (targetTab !== 'MASTER') {
    const customer = tenantDb.findCustomerByUsernameOrEmail(norm);
    if (customer) {
      const scope = resolveAccountScope(customer);
      matchedKeys.add(
        buildPasskeyPrincipalKey({
          role: 'CUSTOMER',
          accountScope: scope,
          ownerAccountId: customer.id,
        }),
      );
    }
    const staffHit = tenantDb.findStaffByEmail(norm);
    if (staffHit) {
      matchedKeys.add(
        buildPasskeyPrincipalKey({
          role: 'STAFF',
          accountScope: staffHit.scope,
          ownerAccountId: staffHit.ownerAccountId,
          staffId: staffHit.staff.id,
        }),
      );
    }
  }

  if (matchedKeys.size === 0) return [];
  const all = tenantDb.listAllPasskeys();
  return all.filter((rec) => matchedKeys.has(rec.principalKey));
}

export function mountPasskeyRoutes(
  app: express.Express,
  deps: MountPasskeyRoutesDeps,
): { challengeStore: PasskeyChallengeStore } {
  const { tenantDb, extractSessionFromRequest } = deps;
  const challengeStore = deps.challengeStore ?? new PasskeyChallengeStore();

  // 1. List caller's own registered Passkeys
  app.get('/api/auth/passkey/list', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Sesi login diperlukan untuk melihat daftar Passkey.' });
    }
    const principalKey = buildPasskeyPrincipalKey({
      role: session.role,
      accountScope: session.accountScope,
      ownerAccountId: session.ownerAccountId,
      staffId: session.staffId,
    });
    const passkeys = tenantDb
      .listPasskeysByPrincipal(principalKey)
      .map(sanitizePasskeySummary);
    return res.status(200).json({ passkeys });
  });

  // 2. Generate WebAuthn registration options for the currently logged-in user
  app.post('/api/auth/passkey/register/options', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu sebelum mendaftarkan Passkey.' });
    }

    const live = resolveLivePrincipalForSession(tenantDb, session);
    if (!live.ok) {
      return res.status(live.status).json({ error: live.error });
    }

    const { rpID, expectedOrigins } = resolveRequestWebAuthnOriginAndRpId(req.headers);
    const existing = tenantDb.listPasskeysByPrincipal(live.principal.principalKey);

    try {
      const options = await generateRegistrationOptions({
        rpName: 'KasirAkun UMKM',
        rpID,
        userID: deriveWebAuthnUserId(live.principal.principalKey),
        userName: live.principal.userName,
        userDisplayName: live.principal.displayName,
        attestationType: 'none',
        excludeCredentials: existing.map((p) => ({
          id: p.credentialId,
          transports: p.transports as AuthenticatorTransport[],
        })),
        authenticatorSelection: {
          residentKey: 'required',
          requireResidentKey: true,
          userVerification: 'preferred',
        },
      });

      const issued = challengeStore.issue({
        challenge: options.challenge,
        purpose: 'REGISTER',
        rpId: rpID,
        expectedOrigins,
        principalKey: live.principal.principalKey,
      });

      return res.status(200).json({
        challengeId: issued.challengeId,
        options,
      });
    } catch {
      return res.status(500).json({
        error: 'Gagal membuat tantangan registrasi Passkey di server.',
      });
    }
  });

  // 3. Verify WebAuthn registration response and bind public key to caller's unique principalKey
  app.post('/api/auth/passkey/register/verify', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Sesi login diperlukan untuk menyimpan Passkey.' });
    }

    const parsed = registerVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Data verifikasi Passkey tidak lengkap atau tidak valid.' });
    }

    const live = resolveLivePrincipalForSession(tenantDb, session);
    if (!live.ok) {
      return res.status(live.status).json({ error: live.error });
    }

    const challenge = challengeStore.consume(parsed.data.challengeId, 'REGISTER');
    if (!challenge || challenge.principalKey !== live.principal.principalKey) {
      return res.status(400).json({
        error: 'Sesi pendaftaran Passkey sudah kedaluwarsa atau sudah digunakan. Silakan coba lagi.',
      });
    }

    try {
      const verification = await verifyRegistrationResponse({
        response: parsed.data.response as unknown as RegistrationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin: challenge.expectedOrigins,
        expectedRPID: challenge.rpId,
        requireUserVerification: false,
      });

      if (!verification.verified || !verification.registrationInfo) {
        return res.status(400).json({
          error: 'Verifikasi kriptografi Passkey gagal. Coba ulangi pendaftaran sidik jari Anda.',
        });
      }

      const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
      const existingOwner = tenantDb.findPasskeyByCredentialId(credential.id);
      if (existingOwner && existingOwner.principalKey !== live.principal.principalKey) {
        return res.status(409).json({
          error: 'Kredensial Passkey ini sudah terdaftar pada akun pengguna lain.',
        });
      }

      const nowIso = new Date().toISOString();
      const record: UserPasskeyRecord = {
        credentialId: credential.id,
        publicKeyBase64Url: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        transports: Array.isArray(credential.transports) ? credential.transports : [],
        deviceType: credentialDeviceType === 'multiDevice' ? 'multiDevice' : 'singleDevice',
        backedUp: Boolean(credentialBackedUp),
        principalKey: live.principal.principalKey,
        role: session.role,
        accountScope: session.accountScope,
        ownerAccountId: session.ownerAccountId,
        staffId: session.staffId,
        staffTenantId: live.principal.staffTenantId ?? session.staffTenantId,
        email: live.principal.email,
        displayName: live.principal.displayName,
        deviceLabel: sanitizePasskeyDeviceLabel(
          parsed.data.deviceLabel,
          typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
        ),
        rpId: challenge.rpId,
        createdAt: existingOwner?.createdAt ?? nowIso,
        lastUsedAt: existingOwner?.lastUsedAt ?? null,
      };

      tenantDb.upsertPasskey(record);
      const passkeys = tenantDb
        .listPasskeysByPrincipal(live.principal.principalKey)
        .map(sanitizePasskeySummary);

      return res.status(201).json({
        ok: true,
        passkey: sanitizePasskeySummary(record),
        passkeys,
      });
    } catch {
      return res.status(400).json({
        error: 'Verifikasi pendaftaran Passkey gagal. Pastikan domain/browser mendukung WebAuthn.',
      });
    }
  });

  // 4. Revoke one of caller's own Passkeys (strict per-principal ownership check)
  app.delete('/api/auth/passkey/:credentialId', (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({ error: 'Sesi login diperlukan untuk menghapus Passkey.' });
    }
    const credentialId = String(req.params.credentialId || '').trim();
    if (!credentialId || credentialId.length > 512) {
      return res.status(400).json({ error: 'ID Passkey tidak valid.' });
    }

    const principalKey = buildPasskeyPrincipalKey({
      role: session.role,
      accountScope: session.accountScope,
      ownerAccountId: session.ownerAccountId,
      staffId: session.staffId,
    });

    const deleted = tenantDb.deletePasskeyForPrincipal(credentialId, principalKey);
    if (!deleted) {
      return res.status(404).json({
        error: 'Passkey tidak ditemukan atau bukan milik akun Anda.',
      });
    }

    const passkeys = tenantDb
      .listPasskeysByPrincipal(principalKey)
      .map(sanitizePasskeySummary);
    return res.status(200).json({ ok: true, passkeys });
  });

  // 5. Generate WebAuthn authentication options (supports Discoverable multi-user picker on shared devices)
  app.post('/api/auth/passkey/login/options', async (req, res) => {
    const parsed = loginOptionsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Parameter permintaan login Passkey tidak valid.' });
    }

    const { rpID, expectedOrigins } = resolveRequestWebAuthnOriginAndRpId(req.headers);
    const identifier = parsed.data.identifier?.trim() || '';
    const candidates = identifier
      ? resolveCandidatePasskeysForIdentifier(tenantDb, identifier, parsed.data.targetTab)
      : [];

    try {
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: 'preferred',
        // When empty, browser shows native Passkey account picker for all users registered on this device
        allowCredentials: candidates.map((c) => ({
          id: c.credentialId,
          transports: c.transports as AuthenticatorTransport[],
        })),
      });

      const issued = challengeStore.issue({
        challenge: options.challenge,
        purpose: 'LOGIN',
        rpId: rpID,
        expectedOrigins,
        targetTab: parsed.data.targetTab,
      });

      return res.status(200).json({
        challengeId: issued.challengeId,
        options,
      });
    } catch {
      return res.status(500).json({
        error: 'Gagal memulai sesi verifikasi Passkey.',
      });
    }
  });

  // 6. Verify WebAuthn assertion, re-check live account status, and issue fresh signed session token
  app.post('/api/auth/passkey/login/verify', async (req, res) => {
    const parsed = loginVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Respons verifikasi Passkey tidak valid.' });
    }

    const challenge = challengeStore.consume(parsed.data.challengeId, 'LOGIN');
    if (!challenge) {
      return res.status(400).json({
        error: 'Sesi verifikasi Passkey kedaluwarsa atau sudah terpakai. Silakan tekan tombol Passkey kembali.',
      });
    }

    const rawResponse = parsed.data.response as unknown as AuthenticationResponseJSON;
    const credentialId = typeof rawResponse?.id === 'string' ? rawResponse.id : '';
    if (!credentialId) {
      return res.status(400).json({ error: 'ID kredensial Passkey tidak ditemukan pada respons perangkat.' });
    }

    const passkey = tenantDb.findPasskeyByCredentialId(credentialId);
    if (!passkey) {
      return res.status(401).json({
        error: 'Passkey ini tidak terdaftar atau sudah dicabut dari akun Anda. Silakan masuk dengan Google atau kata sandi.',
      });
    }

    const effectiveTab = challenge.targetTab ?? parsed.data.targetTab;
    const tabCheck = isPasskeyAllowedForLoginTab(passkey.role, effectiveTab);
    if (!tabCheck.allowed) {
      return res.status(403).json({
        error: tabCheck.reason || 'Passkey ini tidak sesuai dengan tab login yang dipilih.',
      });
    }

    try {
      const verification = await verifyAuthenticationResponse({
        response: rawResponse,
        expectedChallenge: challenge.challenge,
        expectedOrigin: challenge.expectedOrigins,
        expectedRPID: challenge.rpId,
        requireUserVerification: false,
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(Buffer.from(passkey.publicKeyBase64Url, 'base64url')),
          counter: passkey.counter,
          transports: passkey.transports as AuthenticatorTransport[],
        },
      });

      if (!verification.verified) {
        return res.status(401).json({
          error: 'Verifikasi sidik jari / Passkey tidak cocok. Silakan coba lagi.',
        });
      }

      // Update authenticator counter & lastUsedAt timestamp
      const nowIso = new Date().toISOString();
      tenantDb.upsertPasskey({
        ...passkey,
        counter: verification.authenticationInfo.newCounter,
        lastUsedAt: nowIso,
      });

      // Re-verify LIVE account status before signing session token
      if (passkey.role === 'MASTER_ADMIN') {
        const masterAcc =
          tenantDb.findMasterAccountById(passkey.ownerAccountId) ||
          tenantDb.findMasterAccountByEmail(passkey.email);
        if (!masterAcc) {
          return res.status(403).json({
            error: 'Akun Master Admin untuk Passkey ini tidak lagi tersedia.',
          });
        }
        if (masterAcc.status !== 'ACTIVE') {
          return res.status(403).json({
            error: 'Akun Master Admin ini sedang ditangguhkan. Hubungi pengelola utama.',
          });
        }

        tenantDb.upsertMasterAccount({
          ...masterAcc,
          lastLoginAt: nowIso,
        });

        const token = signSessionToken({
          role: 'MASTER_ADMIN',
          accountScope: 'REAL',
          ownerAccountId: masterAcc.id,
          email: masterAcc.email,
          allowedTenantIds: [],
          issuedAt: Date.now(),
        });

        return res.status(200).json({
          authenticated: true,
          role: 'MASTER_ADMIN',
          accountScope: 'REAL',
          email: masterAcc.email,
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

      if (passkey.role === 'CUSTOMER') {
        const customer =
          tenantDb.findCustomerById(passkey.ownerAccountId) ||
          tenantDb.findCustomerByEmail(passkey.email);
        if (!customer) {
          return res.status(403).json({
            error: 'Akun pemilik usaha untuk Passkey ini tidak lagi ditemukan.',
          });
        }
        if (customer.status === 'SUSPENDED' || customer.status === 'DEACTIVATED') {
          return res.status(403).json({
            error: `Akun ini berstatus ${customer.status}. Hubungi Master Admin untuk mengaktifkan kembali.`,
          });
        }
        if (
          customer.accountScope === 'DEMO' &&
          customer.demoExpiresAt &&
          new Date(customer.demoExpiresAt).getTime() < Date.now()
        ) {
          return res.status(403).json({
            error: 'Masa uji coba akun demo ini telah berakhir. Hubungi Master Admin untuk perpanjangan.',
          });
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
      }

      // STAFF
      const ownerWorkspaces = tenantDb.listWorkspacesForOwner(
        passkey.accountScope,
        passkey.ownerAccountId,
      );
      const workspace =
        (passkey.staffTenantId
          ? ownerWorkspaces.find((w) => w.tenant.id === passkey.staffTenantId)
          : undefined) ||
        ownerWorkspaces.find((w) =>
          (w.staffAccounts ?? []).some((s) => s.id === passkey.staffId),
        );
      const staff = workspace?.staffAccounts?.find((s) => s.id === passkey.staffId);
      if (!workspace || !staff) {
        return res.status(403).json({
          error: 'Akun pegawai untuk Passkey ini tidak lagi ditemukan.',
        });
      }
      if (!staff.isActive) {
        return res.status(403).json({
          error: 'Akun pegawai ini sedang dinonaktifkan oleh pemilik usaha.',
        });
      }
      const ownerAccount = tenantDb.findCustomerById(passkey.ownerAccountId);
      if (
        ownerAccount &&
        (ownerAccount.status === 'SUSPENDED' || ownerAccount.status === 'DEACTIVATED')
      ) {
        return res.status(403).json({
          error: 'Akun pemilik usaha sedang nonaktif. Hubungi pemilik usaha.',
        });
      }

      const token = signSessionToken({
        role: 'STAFF',
        accountScope: passkey.accountScope,
        ownerAccountId: passkey.ownerAccountId,
        email: staff.email,
        allowedTenantIds: [workspace.tenant.id],
        staffId: staff.id,
        staffTenantId: workspace.tenant.id,
        issuedAt: Date.now(),
      });

      return res.status(200).json({
        authenticated: true,
        role: 'STAFF',
        accountScope: passkey.accountScope,
        idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
          staff.idleTimeoutMinutes,
          DEFAULT_STAFF_IDLE_TIMEOUT_MINUTES,
        ),
        token,
        staff,
        ownerAccount: ownerAccount ? sanitizeCustomerForApi(ownerAccount) : null,
        workspaces: [workspace],
      });
    } catch {
      return res.status(401).json({
        error: 'Verifikasi Passkey ditolak oleh server. Silakan coba ulangi atau masuk dengan kata sandi.',
      });
    }
  });

  return { challengeStore };
}
