/**
 * KasirAkun UMKM — Cross-Platform Local Backup Exporter (Web, PWA, Android APK & Play Store AAB)
 *
 * On Web/Desktop: triggers standard Blob download.
 * On Android APK / AAB (Capacitor WebView): `<a download>` on `blob:` URLs often fails silently,
 * so this helper routes through:
 *   1. Capacitor `@capacitor/filesystem` + `@capacitor/share` (when available in APK/AAB)
 *   2. Web Share API (`navigator.share({ files })`) on mobile browsers/WebViews
 *   3. Standard Blob `<a download>` fallback
 */

import { isNativeCapacitorPlatform } from './mobile-fetch-bridge.ts';

export interface LocalBackupExportResult {
  ok: boolean;
  method: 'CAPACITOR_SHARE' | 'WEB_SHARE' | 'BLOB_DOWNLOAD' | 'FAILED';
  fileName: string;
  sizeBytes: number;
  message: string;
}

interface CapacitorFilesystemPlugin {
  writeFile?: (opts: {
    path: string;
    data: string;
    directory?: string;
    encoding?: string;
    recursive?: boolean;
  }) => Promise<{ uri?: string }>;
  getUri?: (opts: { path: string; directory?: string }) => Promise<{ uri?: string }>;
}

interface CapacitorSharePlugin {
  share?: (opts: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }) => Promise<unknown>;
}

export async function exportLocalBackupJsonFile(params: {
  fileName: string;
  payload: unknown;
}): Promise<LocalBackupExportResult> {
  const safeName =
    params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.json$/i, '') + '.json';
  const jsonText = JSON.stringify(params.payload, null, 2);
  const sizeBytes =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(jsonText).byteLength
      : jsonText.length;

  const isNative = isNativeCapacitorPlatform();

  // 1. Native Android APK / Play Store AAB via Capacitor Filesystem + Share plugins
  if (isNative && typeof window !== 'undefined') {
    const capPlugins = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            Filesystem?: CapacitorFilesystemPlugin;
            Share?: CapacitorSharePlugin;
          };
        };
      }
    ).Capacitor?.Plugins;

    if (capPlugins?.Filesystem?.writeFile) {
      try {
        const writeRes = await capPlugins.Filesystem.writeFile({
          path: `KasirAkun/${safeName}`,
          data: jsonText,
          directory: 'CACHE',
          encoding: 'utf8',
          recursive: true,
        });
        let fileUri = writeRes?.uri;
        if (!fileUri && capPlugins.Filesystem.getUri) {
          const uriRes = await capPlugins.Filesystem.getUri({
            path: `KasirAkun/${safeName}`,
            directory: 'CACHE',
          });
          fileUri = uriRes?.uri;
        }
        if (fileUri && capPlugins.Share?.share) {
          await capPlugins.Share.share({
            title: 'Backup Data KasirAkun UMKM',
            text: `Salinan backup lokal ${safeName} (${Math.max(1, Math.round(sizeBytes / 1024))} KB)`,
            url: fileUri,
            files: [fileUri],
            dialogTitle: 'Simpan / Bagikan File Backup (.json)',
          });
          return {
            ok: true,
            method: 'CAPACITOR_SHARE',
            fileName: safeName,
            sizeBytes,
            message: `File backup ${safeName} siap disimpan ke penyimpanan HP, Google Drive, atau WhatsApp.`,
          };
        }
        // Saved to device Documents if Share plugin isn't present
        await capPlugins.Filesystem.writeFile({
          path: `KasirAkun/${safeName}`,
          data: jsonText,
          directory: 'DOCUMENTS',
          encoding: 'utf8',
          recursive: true,
        });
        return {
          ok: true,
          method: 'CAPACITOR_SHARE',
          fileName: safeName,
          sizeBytes,
          message: `File backup tersimpan di folder Documents/KasirAkun/${safeName}.`,
        };
      } catch {
        // Fall through to Web Share / Blob fallback
      }
    }
  }

  // 2. Mobile Web Share API (works on Android Chrome / modern WebViews when Filesystem plugin absent)
  if (
    isNative &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File === 'function'
  ) {
    try {
      const file = new File([jsonText], safeName, { type: 'application/json' });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
      if (canShareFiles) {
        await navigator.share({
          title: 'Backup Data KasirAkun UMKM',
          text: `Salinan backup lokal ${safeName}`,
          files: [file],
        });
        return {
          ok: true,
          method: 'WEB_SHARE',
          fileName: safeName,
          sizeBytes,
          message: `File backup ${safeName} berhasil dibagikan/disimpan.`,
        };
      }
    } catch (err) {
      // If user dismissed share dialog, don't trigger a broken blob download on native
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          method: 'WEB_SHARE',
          fileName: safeName,
          sizeBytes,
          message: 'Pengunduhan backup dibatalkan.',
        };
      }
    }
  }

  // 3. Standard Web / Desktop Blob Download
  try {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return {
      ok: true,
      method: 'BLOB_DOWNLOAD',
      fileName: safeName,
      sizeBytes,
      message: `Salinan data lokal (${safeName}) berhasil diunduh ke perangkat Anda.`,
    };
  } catch {
    return {
      ok: false,
      method: 'FAILED',
      fileName: safeName,
      sizeBytes,
      message: 'Gagal membuat file backup lokal di perangkat ini.',
    };
  }
}
