/**
 * Browser-side Biometric Helpers for Staff Attendance:
 * 1. Face Recognition: Extracts a compact 64-dim normalized luminance+gradient facial vector
 *    directly from a live camera `<video>` frame or uploaded portrait `<img>` via offscreen `<canvas>`,
 *    producing a lightweight <= 35KB JPEG thumbnail for audit proof.
 * 2. Device Fingerprint / Platform Authenticator (WebAuthn):
 *    Detects hardware capability (Touch ID / Windows Hello / Android Biometric) and performs
 *    on-device registration & verification when the device supports it.
 */

import { detectPasskeyCapability } from '../auth/passkey-client.ts';
import { normalizeFaceDescriptor } from './payroll-attendance-engine.ts';

export interface BiometricHardwareCapabilities {
  cameraSupported: boolean;
  fingerprintSupported: boolean;
  fingerprintReason?: string;
}

export async function detectAttendanceBiometricCapabilities(): Promise<BiometricHardwareCapabilities> {
  const cameraSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

  const passkeyCap = await detectPasskeyCapability();
  const fingerprintSupported =
    passkeyCap.supported && passkeyCap.platformAuthenticator && !passkeyCap.isCrossOriginIframe;

  let fingerprintReason: string | undefined;
  if (!passkeyCap.supported) {
    fingerprintReason = 'Browser ini belum mendukung sensor sidik jari / biometrik perangkat.';
  } else if (passkeyCap.isCrossOriginIframe) {
    fingerprintReason =
      'Sensor sidik jari perangkat perlu dibuka di tab penuh atau aplikasi PWA agar diizinkan browser.';
  } else if (!passkeyCap.platformAuthenticator) {
    fingerprintReason =
      'Perangkat ini tidak memiliki sensor sidik jari / Face ID / Windows Hello aktif.';
  }

  return {
    cameraSupported,
    fingerprintSupported,
    fingerprintReason,
  };
}

/**
 * Extracts a 64-dim facial vector (8x8 center-cropped grayscale + local contrast)
 * and a compact JPEG thumbnail (< 35KB) from a video or image element.
 */
export function extractFaceDescriptorFromSource(
  source: HTMLVideoElement | HTMLImageElement
): { descriptor: number[]; thumbnailDataUrl: string; brightnessOk: boolean } {
  const srcW =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth || source.width;
  const srcH =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight || source.height;

  if (!srcW || !srcH) {
    throw new Error('Kamera belum siap menampilkan gambar wajah. Tunggu 1 detik lalu coba lagi.');
  }

  // Center square crop focusing on the face guide oval (60% of shorter dimension)
  const cropSize = Math.round(Math.min(srcW, srcH) * 0.65);
  const sx = Math.round((srcW - cropSize) / 2);
  const sy = Math.round((srcH - cropSize) / 2);

  // 1. Small 8x8 grayscale canvas for compact 64-dim facial luminance descriptor
  const vecCanvas = document.createElement('canvas');
  vecCanvas.width = 8;
  vecCanvas.height = 8;
  const vCtx = vecCanvas.getContext('2d', { willReadFrequently: true });
  if (!vCtx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar wajah (Canvas 2D).');
  }
  vCtx.drawImage(source, sx, sy, cropSize, cropSize, 0, 0, 8, 8);
  const imgData = vCtx.getImageData(0, 0, 8, 8).data;

  const rawLuminance: number[] = [];
  let sumLum = 0;
  for (let i = 0; i < imgData.length; i += 4) {
    const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
    rawLuminance.push(lum);
    sumLum += lum;
  }
  const avgLum = sumLum / Math.max(1, rawLuminance.length);
  const brightnessOk = avgLum >= 25 && avgLum <= 242;

  const descriptor = normalizeFaceDescriptor(rawLuminance);

  // 2. Compact 200x200 JPEG thumbnail proof (~12-25KB)
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 200;
  thumbCanvas.height = 200;
  const tCtx = thumbCanvas.getContext('2d');
  if (!tCtx) {
    return { descriptor, thumbnailDataUrl: '', brightnessOk };
  }
  tCtx.drawImage(source, sx, sy, cropSize, cropSize, 0, 0, 200, 200);
  const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);

  return { descriptor, thumbnailDataUrl, brightnessOk };
}

export async function extractFaceFromImageFile(
  file: File
): Promise<{ descriptor: number[]; thumbnailDataUrl: string; brightnessOk: boolean }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File foto wajah tidak valid atau rusak.'));
      el.src = objectUrl;
    });
    return extractFaceDescriptorFromSource(img);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64url: string): Uint8Array {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

/**
 * Registers a local WebAuthn platform biometric credential (Fingerprint / Touch ID / Windows Hello)
 * specifically bound to a staff member on this device for attendance check-in/out.
 */
export async function registerStaffDeviceFingerprint(params: {
  staffId: string;
  staffName: string;
  staffEmail: string;
}): Promise<{ ok: boolean; credentialId?: string; deviceLabel?: string; error?: string }> {
  try {
    const cap = await detectAttendanceBiometricCapabilities();
    if (!cap.fingerprintSupported) {
      return {
        ok: false,
        error: cap.fingerprintReason || 'Perangkat tidak mendukung pendaftaran sidik jari.',
      };
    }

    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userIdBytes = new TextEncoder().encode(`staff:${params.staffId}`.slice(0, 64));

    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'KasirAkun UMKM Absensi',
          id: window.location.hostname,
        },
        user: {
          id: userIdBytes,
          name: params.staffEmail || params.staffId,
          displayName: params.staffName,
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },
          { alg: -257, type: 'public-key' },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 45000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) {
      return { ok: false, error: 'Pendaftaran sidik jari dibatalkan.' };
    }

    const credentialId = bufferToBase64Url(cred.rawId);
    const ua = navigator.userAgent || '';
    const deviceLabel = /Android/i.test(ua)
      ? 'Sensor Sidik Jari Android'
      : /iPhone|iPad/i.test(ua)
        ? 'Touch ID / Face ID iOS'
        : /Mac/i.test(ua)
          ? 'Touch ID Mac'
          : /Windows/i.test(ua)
            ? 'Windows Hello Biometrik'
            : 'Sensor Biometrik Perangkat';

    return { ok: true, credentialId, deviceLabel };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError') {
      return { ok: false, error: 'Verifikasi sidik jari dibatalkan atau waktu habis.' };
    }
    return {
      ok: false,
      error: msg || 'Gagal mendaftarkan sidik jari pada perangkat ini.',
    };
  }
}

/**
 * Verifies a staff member's previously enrolled platform biometric credential for Check-In / Check-Out.
 */
export async function verifyStaffDeviceFingerprint(params: {
  credentialId: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const cap = await detectAttendanceBiometricCapabilities();
    if (!cap.fingerprintSupported) {
      return {
        ok: false,
        error: cap.fingerprintReason || 'Perangkat tidak mendukung sensor sidik jari.',
      };
    }

    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const credIdBytes = base64UrlToUint8Array(params.credentialId);

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          {
            id: credIdBytes as BufferSource,
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 45000,
      },
    });

    if (!assertion) {
      return { ok: false, error: 'Verifikasi sidik jari dibatalkan.' };
    }
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        error: 'Sidik jari tidak cocok, dibatalkan, atau belum terdaftar di perangkat ini.',
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal memverifikasi sidik jari perangkat.',
    };
  }
}
