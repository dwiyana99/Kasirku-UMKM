import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Plus,
  RefreshCw,
  ScanBarcode,
  SwitchCamera,
  Usb,
  X,
} from 'lucide-react';
import type { Product } from '../types/domain';
import { formatRupiah } from '../lib/pos/checkout-service';
import {
  buildCameraStartTargets,
  computeScannerViewportLayout,
  createInitialHidBufferState,
  describeActiveCamera,
  evaluateCameraScanCooldown,
  isCameraPermissionError,
  normalizeBarcodeCode,
  playScannerBeep,
  processHidKeystroke,
  resolveInitialCameraIndex,
  sortCamerasRearFirst,
  type CameraDeviceInfo,
  type CameraPermissionState,
} from '../lib/pos/barcode-scanner-engine';

export type ScanSource = 'CAMERA' | 'HARDWARE_HID' | 'MANUAL';

export interface BarcodeScanFeedback {
  ok: boolean;
  code: string;
  title: string;
  detail?: string;
  cartQty?: number;
  /** True when barcode is not registered in the catalog yet (enables 1-click quick add) */
  isNotFound?: boolean;
}

interface BarcodeScannerModalProps {
  products?: Product[];
  /**
   * Called when a barcode/QR is detected via Camera, USB/Bluetooth HID, or Manual entry.
   * May return BarcodeScanFeedback so the modal displays instant in-modal confirmation.
   */
  onDetected: (barcode: string, source: ScanSource) => BarcodeScanFeedback | void;
  /** Optional callback triggered when a USB/Bluetooth HID scanner burst is detected while modal is open */
  onHardwareAutoSwitch?: (barcode: string) => void;
  /** Optional 1-click handler to quickly add an unknown barcode to catalog right from POS */
  onQuickAddUnknownBarcode?: (barcode: string) => void;
  /** Continuous scanning keeps camera open for multiple items (ideal for POS). False auto-closes after 1 scan (ideal for Add Product form). */
  continuousDefault?: boolean;
  /** Whether hardware scanner was already detected on this device */
  hardwareDetected?: boolean;
  title?: string;
  onClose: () => void;
}

type CameraStatus = 'INITIALIZING' | 'ACTIVE' | 'ERROR' | 'PAUSED_HANDOFF';

// Module-level serialization lock: ensures Android/iOS mobile browsers fully release
// the previous MediaStream camera hardware lock before a reopened scanner calls start().
let pendingCameraStopPromise: Promise<void> = Promise.resolve();
let lastCameraStoppedAt = 0;

// Session cache of enumerated video inputs so reopening the modal never triggers extra probing.
let cachedDeviceCameras: CameraDeviceInfo[] = [];

const CAMERA_PREF_STORAGE_KEY = 'kasirakun_camera_pref_v1';

interface SavedCameraPreference {
  preferredDeviceId: string | null;
  permissionGrantedOnce: boolean;
}

function readSavedCameraPref(): SavedCameraPreference {
  if (typeof window === 'undefined') {
    return { preferredDeviceId: null, permissionGrantedOnce: false };
  }
  try {
    const raw = window.localStorage.getItem(CAMERA_PREF_STORAGE_KEY);
    if (!raw) return { preferredDeviceId: null, permissionGrantedOnce: false };
    const parsed = JSON.parse(raw) as Partial<SavedCameraPreference>;
    return {
      preferredDeviceId:
        typeof parsed.preferredDeviceId === 'string' && parsed.preferredDeviceId.trim()
          ? parsed.preferredDeviceId.trim()
          : null,
      permissionGrantedOnce: Boolean(parsed.permissionGrantedOnce),
    };
  } catch {
    return { preferredDeviceId: null, permissionGrantedOnce: false };
  }
}

function writeSavedCameraPref(patch: Partial<SavedCameraPreference>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readSavedCameraPref();
    const next: SavedCameraPreference = {
      preferredDeviceId:
        patch.preferredDeviceId !== undefined ? patch.preferredDeviceId : current.preferredDeviceId,
      permissionGrantedOnce:
        patch.permissionGrantedOnce !== undefined
          ? patch.permissionGrantedOnce
          : current.permissionGrantedOnce,
    };
    window.localStorage.setItem(CAMERA_PREF_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

async function queryCameraPermissionState(): Promise<CameraPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
      return status.state;
    }
    return 'unknown';
  } catch {
    // Safari < 16 or embedded webviews may not support querying 'camera' permission
    return 'unknown';
  }
}

/**
 * Enumerates cameras via native MediaDevices.enumerateDevices() WITHOUT calling getUserMedia(),
 * so it NEVER triggers an extra browser camera permission prompt.
 */
async function enumerateVideoInputsSilently(): Promise<CameraDeviceInfo[]> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return [];
  }
  try {
    const allDevices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = allDevices
      .filter((d) => d.kind === 'videoinput' && Boolean(d.deviceId))
      .map((d, idx) => ({
        id: d.deviceId,
        label: d.label || `Kamera ${idx + 1}`,
      }));
    return sortCamerasRearFirst(videoInputs);
  } catch {
    return [];
  }
}

function readCurrentViewportLayout() {
  if (typeof window === 'undefined') {
    return computeScannerViewportLayout(1024, 800);
  }
  const height = window.visualViewport?.height || window.innerHeight;
  return computeScannerViewportLayout(window.innerWidth, height);
}

export function BarcodeScannerModal({
  products = [],
  onDetected,
  onHardwareAutoSwitch,
  onQuickAddUnknownBarcode,
  continuousDefault = true,
  hardwareDetected = false,
  title = 'Scan Barcode / QR Produk',
  onClose,
}: BarcodeScannerModalProps) {
  const reactId = useId().replace(/:/g, '');
  const readerDomId = `kasirakun-barcode-reader-${reactId}`;

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('INITIALIZING');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<CameraPermissionState>(() =>
    readSavedCameraPref().permissionGrantedOnce ? 'granted' : 'unknown'
  );
  const [manualCode, setManualCode] = useState('');
  const [continuousMode, setContinuousMode] = useState<boolean>(continuousDefault);
  const [cameras, setCameras] = useState<CameraDeviceInfo[]>(() => cachedDeviceCameras);
  const [activeCameraIdx, setActiveCameraIdx] = useState<number>(() =>
    resolveInitialCameraIndex(cachedDeviceCameras, readSavedCameraPref().preferredDeviceId)
  );
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [scanCount, setScanCount] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<BarcodeScanFeedback | null>(null);
  const [restartNonce, setRestartNonce] = useState(0);
  const [viewportLayout, setViewportLayout] = useState(() => readCurrentViewportLayout());
  const manualSelectedDeviceIdRef = useRef<string | null>(null);

  // Stable refs so parent re-renders NEVER tear down or blank out the active camera stream!
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onHardwareAutoSwitchRef = useRef(onHardwareAutoSwitch);
  onHardwareAutoSwitchRef.current = onHardwareAutoSwitch;
  const continuousModeRef = useRef(continuousMode);
  continuousModeRef.current = continuousMode;
  const viewportLayoutRef = useRef(viewportLayout);
  viewportLayoutRef.current = viewportLayout;

  const cooldownRef = useRef({ lastCode: '', lastTimestamp: 0 });
  const hidBufferRef = useRef(createInitialHidBufferState());
  const scannerInstanceRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
    getRunningTrackCameraCapabilities?: () => {
      torchFeature?: () => { isSupported: () => boolean; apply: (on: boolean) => Promise<void> };
    };
  } | null>(null);
  const isMountedRef = useRef(true);
  const runIdRef = useRef(0);

  // Adapt camera height cleanly on viewport resize / orientation change (phones & short screens only)
  useEffect(() => {
    const syncViewport = () => {
      setViewportLayout(readCurrentViewportLayout());
    };
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      vv?.removeEventListener('resize', syncViewport);
    };
  }, []);

  const stopActiveScanner = useCallback(async () => {
    const inst = scannerInstanceRef.current;
    scannerInstanceRef.current = null;
    setTorchSupported(false);
    setTorchOn(false);

    const doStop = async () => {
      if (inst) {
        try {
          await inst.stop();
        } catch {
          // Already stopped or not started
        }
        try {
          inst.clear();
        } catch {
          // Ignore clear errors on detached DOM
        }
      }

      // Defensive cleanup: stop any orphaned MediaStreamTrack inside the container so mobile browsers release the camera cleanly
      const container = document.getElementById(readerDomId);
      if (container) {
        const videos = container.querySelectorAll('video');
        videos.forEach((v) => {
          const stream = v.srcObject as MediaStream | null;
          if (stream) {
            stream.getTracks().forEach((t) => t.stop());
            v.srcObject = null;
          }
        });
      }
      if (inst) {
        lastCameraStoppedAt = Date.now();
      }
    };

    const stopTask = doStop();
    pendingCameraStopPromise = pendingCameraStopPromise.then(
      () => stopTask,
      () => stopTask
    );
    await stopTask;
  }, [readerDomId]);

  const dispatchScanResult = useCallback(
    (rawCode: string, source: ScanSource) => {
      const clean = normalizeBarcodeCode(rawCode);
      if (!clean) return;

      if (source === 'CAMERA') {
        const decision = evaluateCameraScanCooldown({
          code: clean,
          nowMs: Date.now(),
          state: cooldownRef.current,
          sameCodeCooldownMs: 1500,
          differentCodeDebounceMs: 350,
        });
        if (!decision.accepted) return;
        cooldownRef.current = decision.nextState;
      }

      const result = onDetectedRef.current(clean, source);

      if (result) {
        setLastFeedback(result);
        if (result.ok) {
          setScanCount((prev) => prev + 1);
          playScannerBeep(source === 'HARDWARE_HID' ? 'handoff' : 'success');
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate(50);
            } catch {
              // ignore
            }
          }
        } else {
          playScannerBeep('error');
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate([40, 60, 40]);
            } catch {
              // ignore
            }
          }
        }
      } else {
        setScanCount((prev) => prev + 1);
        setLastFeedback({
          ok: true,
          code: clean,
          title: `Kode ${clean} terbaca`,
        });
        playScannerBeep(source === 'HARDWARE_HID' ? 'handoff' : 'success');
      }

      // Auto-close only when in single-scan mode AND scan succeeded
      if (!continuousModeRef.current && (!result || result.ok)) {
        void stopActiveScanner().finally(() => {
          if (isMountedRef.current) {
            onCloseRef.current();
          }
        });
      }
    },
    [stopActiveScanner]
  );

  // Camera initialization & recovery effect — intentionally NEVER depends on onDetected!
  useEffect(() => {
    isMountedRef.current = true;
    const currentRunId = ++runIdRef.current;

    async function bootCamera() {
      setCameraStatus('INITIALIZING');
      setCameraError(null);
      // Wait for any previous modal unmount's camera teardown to fully finish releasing mobile hardware
      await pendingCameraStopPromise.catch(() => {});
      await stopActiveScanner();

      // Give mobile OS camera HAL a short 120ms breath if a previous stream just closed
      const msSinceStop = Date.now() - lastCameraStoppedAt;
      if (lastCameraStoppedAt > 0 && msSinceStop < 120) {
        await new Promise((r) => window.setTimeout(r, 120 - msSinceStop));
      }

      if (!isMountedRef.current || currentRunId !== runIdRef.current) return;

      const containerEl = document.getElementById(readerDomId);
      if (!containerEl) return;

      // Clear residual DOM nodes left by previous camera instances
      containerEl.innerHTML = '';

      try {
        // 1. Check browser camera permission status BEFORE touching getUserMedia
        const permState = await queryCameraPermissionState();
        if (!isMountedRef.current || currentRunId !== runIdRef.current) return;
        if (permState !== 'unknown') {
          setPermissionState(permState);
        }

        // If browser explicitly blocked camera, abort cleanly without triggering useless calls
        if (permState === 'denied') {
          setCameraStatus('ERROR');
          setCameraError(
            'Izin kamera diblokir browser. Buka ikon gembok / pengaturan situs di bilah alamat, ubah Kamera ke Izinkan, lalu ketuk Coba Kamera Lagi.'
          );
          return;
        }

        const mod = await import('html5-qrcode');
        if (!isMountedRef.current || currentRunId !== runIdRef.current) return;

        // 2. NEVER call Html5Qrcode.getCameras() before start() — it calls getUserMedia()
        //    under the hood and causes duplicate permission prompts on mobile browsers!
        //    When already granted, enumerate silently (zero getUserMedia calls).
        const savedPref = readSavedCameraPref();
        let availableCameras: CameraDeviceInfo[] = cachedDeviceCameras;
        if (permState === 'granted') {
          const silentListed = await enumerateVideoInputsSilently();
          if (!isMountedRef.current || currentRunId !== runIdRef.current) return;
          if (silentListed.length > 0) {
            cachedDeviceCameras = silentListed;
            availableCameras = silentListed;
            setCameras(silentListed);
            if (!manualSelectedDeviceIdRef.current) {
              setActiveCameraIdx(
                resolveInitialCameraIndex(silentListed, savedPref.preferredDeviceId)
              );
            }
          }
        }

        const formats = mod.Html5QrcodeSupportedFormats
          ? [
              mod.Html5QrcodeSupportedFormats.EAN_13,
              mod.Html5QrcodeSupportedFormats.EAN_8,
              mod.Html5QrcodeSupportedFormats.UPC_A,
              mod.Html5QrcodeSupportedFormats.UPC_E,
              mod.Html5QrcodeSupportedFormats.CODE_128,
              mod.Html5QrcodeSupportedFormats.CODE_39,
              mod.Html5QrcodeSupportedFormats.ITF,
              mod.Html5QrcodeSupportedFormats.QR_CODE,
            ].filter((f) => f !== undefined)
          : undefined;

        const scanner = new mod.Html5Qrcode(readerDomId, {
          verbose: false,
          formatsToSupport: formats,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        scannerInstanceRef.current = scanner as unknown as typeof scannerInstanceRef.current;

        const activeLayout = viewportLayoutRef.current;
        const scanConfig = {
          fps: 10,
          aspectRatio: activeLayout.aspectRatio,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const w = Math.max(180, Math.min(300, Math.floor(viewfinderWidth * 0.84)));
            const targetH = Math.floor(viewfinderHeight * activeLayout.qrboxHeightRatio);
            const h = Math.max(
              activeLayout.qrboxMinHeight,
              Math.min(activeLayout.qrboxMaxHeight, targetH)
            );
            return { width: w, height: Math.min(h, Math.max(72, viewfinderHeight - 20)) };
          },
          disableFlip: false,
        };

        const onSuccess = (decodedText: string) => {
          if (!isMountedRef.current || currentRunId !== runIdRef.current) return;
          dispatchScanResult(decodedText, 'CAMERA');
        };
        const onFrameMiss = () => {
          // Per-frame misses are expected
        };

        const attempts = buildCameraStartTargets({
          manualDeviceId: manualSelectedDeviceIdRef.current,
          preferredDeviceId:
            permState === 'granted' || savedPref.permissionGrantedOnce
              ? savedPref.preferredDeviceId
              : null,
          availableCameras,
        });

        let started = false;
        let lastErr: unknown = null;
        for (const target of attempts) {
          if (!isMountedRef.current || currentRunId !== runIdRef.current) return;
          try {
            await scanner.start(target, scanConfig, onSuccess, onFrameMiss);
            started = true;
            break;
          } catch (err) {
            lastErr = err;
            // CRITICAL: Stop immediately on permission denial so browser never pops a 2nd/3rd dialog!
            if (isCameraPermissionError(err)) {
              break;
            }
            // If a saved deviceId became stale (hardware/device rotation), clear it and fall back cleanly
            if (typeof target === 'string' && target === savedPref.preferredDeviceId) {
              writeSavedCameraPref({ preferredDeviceId: null });
            }
          }
        }

        if (!started) {
          throw lastErr || new Error('Kamera tidak dapat dimulai');
        }

        if (!isMountedRef.current || currentRunId !== runIdRef.current) {
          await stopActiveScanner();
          return;
        }

        setCameraStatus('ACTIVE');
        setPermissionState('granted');

        // 3. After active stream starts (permission granted), read active lens + silently
        //    enumerate available lenses (ZERO extra getUserMedia prompts) and save preferred deviceId.
        try {
          const videoEl = document.getElementById(readerDomId)?.querySelector('video');
          const stream = videoEl?.srcObject as MediaStream | null;
          const activeTrack = stream?.getVideoTracks?.()[0];
          const runningDeviceId = activeTrack?.getSettings?.()?.deviceId || null;

          writeSavedCameraPref({
            permissionGrantedOnce: true,
            ...(runningDeviceId ? { preferredDeviceId: runningDeviceId } : {}),
          });

          const postListed = await enumerateVideoInputsSilently();
          if (isMountedRef.current && currentRunId === runIdRef.current && postListed.length > 0) {
            cachedDeviceCameras = postListed;
            setCameras(postListed);
            const matchedIdx = resolveInitialCameraIndex(
              postListed,
              manualSelectedDeviceIdRef.current || runningDeviceId || savedPref.preferredDeviceId
            );
            setActiveCameraIdx(matchedIdx);
          }
        } catch {
          writeSavedCameraPref({ permissionGrantedOnce: true });
        }

        // Detect flashlight / torch capability via both html5-qrcode API and native WebRTC video track capabilities
        try {
          const caps = scannerInstanceRef.current?.getRunningTrackCameraCapabilities?.();
          const torch = caps?.torchFeature?.();
          let supported = Boolean(torch && torch.isSupported());
          if (!supported) {
            const videoEl = document.getElementById(readerDomId)?.querySelector('video');
            const stream = videoEl?.srcObject as MediaStream | null;
            const track = stream?.getVideoTracks?.()[0];
            const nativeCaps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
            if (nativeCaps?.torch) {
              supported = true;
            }
          }
          setTorchSupported(supported);
        } catch {
          setTorchSupported(false);
        }
      } catch (err) {
        if (!isMountedRef.current || currentRunId !== runIdRef.current) return;
        const denied = isCameraPermissionError(err);
        if (denied) {
          setPermissionState('denied');
        }
        setCameraStatus('ERROR');
        setCameraError(
          denied
            ? 'Izin kamera ditolak. Buka pengaturan situs di browser lalu pilih Izinkan Kamera, atau gunakan Scanner USB/Bluetooth / ketik kode di bawah.'
            : 'Kamera belum aktif pada perangkat ini. Tetap bisa langsung tembak pakai Scanner USB/Bluetooth atau ketik kode di bawah.'
        );
      }
    }

    void bootCamera();

    // Auto-recover camera if mobile OS puts the tab/camera stream to sleep after switching apps
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isMountedRef.current) {
        const container = document.getElementById(readerDomId);
        const video = container?.querySelector('video');
        const stream = video?.srcObject as MediaStream | null;
        const hasLiveTrack = stream
          ? stream.getVideoTracks().some((t) => t.readyState === 'live')
          : false;
        if (video && !hasLiveTrack) {
          setRestartNonce((n) => n + 1);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      isMountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      void stopActiveScanner();
    };
  }, [restartNonce, readerDomId, stopActiveScanner, dispatchScanResult]);

  // Automatic Hardware Scanner (USB / Bluetooth HID) Handoff while Camera Modal is open!
  useEffect(() => {
    const handleModalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void stopActiveScanner().finally(() => onCloseRef.current());
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const result = processHidKeystroke({
        key: e.key,
        nowMs: Date.now(),
        state: hidBufferRef.current,
      });
      hidBufferRef.current = result.nextState;

      if (result.isHardwareBurst && result.detectedCode) {
        e.preventDefault();
        e.stopPropagation();
        const scannedCode = result.detectedCode;
        setManualCode('');
        setCameraStatus('PAUSED_HANDOFF');
        if (onHardwareAutoSwitchRef.current) {
          onHardwareAutoSwitchRef.current(scannedCode);
        } else {
          dispatchScanResult(scannedCode, 'HARDWARE_HID');
        }
        // Cleanly stop HP camera and close modal so hardware scanner takes over seamlessly
        void stopActiveScanner().finally(() => {
          if (isMountedRef.current) {
            onCloseRef.current();
          }
        });
      }
    };

    window.addEventListener('keydown', handleModalKeyDown, true);
    return () => window.removeEventListener('keydown', handleModalKeyDown, true);
  }, [dispatchScanResult, stopActiveScanner]);

  const handleToggleTorch = async () => {
    if (!torchSupported || cameraStatus !== 'ACTIVE') return;
    const next = !torchOn;
    try {
      const caps = scannerInstanceRef.current?.getRunningTrackCameraCapabilities?.();
      const torch = caps?.torchFeature?.();
      if (torch && torch.isSupported()) {
        await torch.apply(next);
        setTorchOn(next);
        return;
      }
      // Fallback: standard MediaStreamTrack advanced constraints (Android Chrome / Edge)
      const videoEl = document.getElementById(readerDomId)?.querySelector('video');
      const stream = videoEl?.srcObject as MediaStream | null;
      const track = stream?.getVideoTracks?.()[0];
      if (track && typeof track.applyConstraints === 'function') {
        await track.applyConstraints({
          advanced: [{ torch: next } as MediaTrackConstraintSet],
        });
        setTorchOn(next);
      }
    } catch {
      // Ignore torch errors on unsupported devices
    }
  };

  const handleCloseSafely = () => {
    void stopActiveScanner().finally(() => {
      onClose();
    });
  };

  const retailSamples = products.filter((p) => p.barcodeQr).slice(0, 4);
  const isCompact = viewportLayout.isCompactViewport;
  const activeCameraOption =
    cameras.length > 0 ? cameras[activeCameraIdx % cameras.length] : undefined;
  const activeCameraMeta = describeActiveCamera(
    activeCameraOption?.label,
    activeCameraIdx,
    cameras.length
  );
  const canSwitchCamera = cameras.length > 1 && cameraStatus === 'ACTIVE';
  const canToggleTorch = torchSupported && cameraStatus === 'ACTIVE';

  // Compact height ONLY on phones / short screens where tall camera pushes status & manual input off-screen.
  // Tablet (>= 768x760) & PC keep full comfortable camera height.
  const cameraHeightClass = !isCompact
    ? 'min-h-[240px]'
    : viewportLayout.cameraHeightPx <= 155
    ? 'h-[144px] max-h-[144px]'
    : viewportLayout.cameraHeightPx <= 178
    ? 'h-[168px] max-h-[168px]'
    : 'h-[188px] max-h-[188px]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pemindai Barcode dan QR"
      data-testid="barcode-scanner-modal"
      data-compact={isCompact ? 'true' : 'false'}
      className="fixed inset-0 z-50 bg-stone-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className={`bg-white border border-stone-200 rounded-t-2xl sm:rounded-xl max-w-md w-full flex flex-col overflow-hidden shadow-xl ${
          isCompact ? 'max-h-[95dvh]' : 'max-h-[92vh]'
        }`}
      >
        {/* Header */}
        <div
          className={`border-b border-stone-200 flex items-center justify-between gap-2 shrink-0 ${
            isCompact ? 'px-3.5 py-2.5' : 'px-4 sm:px-5 py-3.5'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-stone-900 truncate">{title}</h2>
              {!isCompact && (
                <p className="text-[11px] text-stone-500 truncate">
                  {hardwareDetected
                    ? 'Scanner USB/Bluetooth siap — tembak langsung untuk beralih otomatis'
                    : 'Arahkan barcode kemasan atau QR ke kotak kamera'}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseSafely}
            aria-label="Tutup Pemindai"
            className={`${
              isCompact ? 'min-h-[34px] min-w-[34px]' : 'min-h-[40px] min-w-[40px]'
            } flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg shrink-0`}
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Scrollable Content (Primary stack fits in 1 screen with zero scroll on compact phones) */}
        <div
          className={`overflow-y-auto flex-1 ${
            isCompact ? 'p-3 space-y-2.5' : 'p-4 sm:p-5 space-y-3.5'
          }`}
        >
          {/* Continuous vs Single Mode Bar + Camera Controls */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="inline-flex items-center p-0.5 bg-stone-100 rounded-lg border border-stone-200">
              <button
                type="button"
                data-testid="scanner-mode-continuous"
                onClick={() => setContinuousMode(true)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  continuousMode
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Scan Beruntun
              </button>
              <button
                type="button"
                data-testid="scanner-mode-single"
                onClick={() => setContinuousMode(false)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  !continuousMode
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                1x Scan Tutup
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                data-testid="scanner-torch-btn"
                data-active={torchOn ? 'true' : 'false'}
                disabled={!canToggleTorch}
                aria-pressed={torchOn}
                onClick={() => void handleToggleTorch()}
                title={
                  !canToggleTorch
                    ? 'Senter hanya aktif pada kamera belakang yang mendukung lampu kilat'
                    : torchOn
                    ? 'Matikan senter kamera'
                    : 'Nyalakan senter kamera'
                }
                aria-label={
                  !canToggleTorch
                    ? 'Senter tidak tersedia di kamera ini'
                    : torchOn
                    ? 'Senter aktif, ketuk untuk matikan'
                    : 'Senter mati, ketuk untuk nyalakan'
                }
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  !canToggleTorch
                    ? 'bg-stone-50 border-stone-200 text-stone-400 cursor-not-allowed'
                    : torchOn
                    ? 'bg-amber-500 border-amber-600 text-white shadow-xs'
                    : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                }`}
              >
                {torchOn ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" aria-hidden="true" />
                    <Flashlight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>Senter: ON</span>
                  </>
                ) : (
                  <>
                    <FlashlightOff className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{canToggleTorch ? 'Senter: OFF' : 'Senter'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="scanner-switch-camera-btn"
                data-active={activeCameraMeta.isSwitched ? 'true' : 'false'}
                disabled={!canSwitchCamera}
                aria-pressed={activeCameraMeta.isSwitched}
                onClick={() => {
                  if (!canSwitchCamera) return;
                  const nextIdx = (activeCameraIdx + 1) % cameras.length;
                  const nextCam = cameras[nextIdx];
                  manualSelectedDeviceIdRef.current = nextCam?.id ?? null;
                  if (nextCam?.id) {
                    writeSavedCameraPref({ preferredDeviceId: nextCam.id });
                  }
                  setTorchOn(false);
                  setActiveCameraIdx(nextIdx);
                  setRestartNonce((n) => n + 1);
                }}
                title={
                  !canSwitchCamera
                    ? 'Hanya 1 kamera terdeteksi pada perangkat ini'
                    : `Kamera aktif: ${activeCameraMeta.shortLabel}. Ketuk untuk ganti kamera.`
                }
                aria-label={
                  !canSwitchCamera
                    ? 'Ganti kamera tidak tersedia'
                    : `Kamera aktif ${activeCameraMeta.shortLabel}, ketuk untuk ganti`
                }
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  !canSwitchCamera
                    ? 'bg-stone-50 border-stone-200 text-stone-400 cursor-not-allowed'
                    : activeCameraMeta.isSwitched
                    ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                    : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                }`}
              >
                {canSwitchCamera && activeCameraMeta.isSwitched && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-200 shrink-0" aria-hidden="true" />
                )}
                <SwitchCamera className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{canSwitchCamera ? activeCameraMeta.shortLabel : 'Ganti'}</span>
              </button>

              <button
                type="button"
                data-testid="scanner-restart-camera-btn"
                onClick={() => {
                  cooldownRef.current = { lastCode: '', lastTimestamp: 0 };
                  setRestartNonce((n) => n + 1);
                }}
                aria-label="Muat ulang kamera"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Ulang</span>
              </button>
            </div>
          </div>

          {/* Camera Viewport — Compact on phones/short viewports, full height on tablet/PC */}
          <div
            data-testid="scanner-camera-viewport"
            className={`relative w-full ${cameraHeightClass} bg-stone-950 rounded-lg overflow-hidden border border-stone-800 flex items-center justify-center`}
          >
            <div
              id={readerDomId}
              className={`w-full ${cameraHeightClass} [&_video]:w-full [&_video]:h-full [&_video]:object-cover`}
            />

            {cameraStatus === 'INITIALIZING' && (
              <div className="absolute inset-0 bg-stone-950/90 flex flex-col items-center justify-center gap-1.5 p-3 text-center">
                <Camera className="w-5 h-5 text-emerald-400" strokeWidth={1.75} />
                <p className="text-xs font-medium text-stone-200">
                  {permissionState === 'granted' ? 'Membuka kamera...' : 'Menyiapkan kamera...'}
                </p>
                {!isCompact && permissionState !== 'granted' && (
                  <p className="text-[11px] text-stone-400 max-w-xs">
                    Pilih &ldquo;Izinkan saat mengunjungi situs&rdquo; agar izin kamera cukup sekali di perangkat ini.
                  </p>
                )}
              </div>
            )}

            {cameraStatus === 'ERROR' && (
              <div className="absolute inset-0 bg-stone-950/95 flex flex-col items-center justify-center gap-2 p-3.5 text-center">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" strokeWidth={1.75} />
                <p className="text-[11px] sm:text-xs text-stone-200 leading-snug max-w-xs">
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={() => setRestartNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-950 bg-white hover:bg-stone-100 rounded-lg"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Coba Kamera Lagi</span>
                </button>
              </div>
            )}

            {cameraStatus === 'PAUSED_HANDOFF' && (
              <div className="absolute inset-0 bg-emerald-950/95 flex flex-col items-center justify-center gap-1.5 p-3 text-center">
                <Usb className="w-5 h-5 text-emerald-400" strokeWidth={1.75} />
                <p className="text-xs font-semibold text-white">
                  Alat Scanner USB/Bluetooth Terdeteksi
                </p>
                <p className="text-[11px] text-emerald-200">
                  Kamera dimatikan otomatis. Silakan lanjut tembak barang langsung.
                </p>
              </div>
            )}
          </div>

          {/* Instant In-Modal Live Scan Status (Always visible directly below camera without scrolling) */}
          {lastFeedback ? (
            <div
              role="status"
              aria-live="polite"
              data-testid="scanner-live-feedback"
              className={`rounded-lg px-3 py-2 border flex items-start gap-2 text-xs ${
                lastFeedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              {lastFeedback.ok ? (
                <CheckCircle2
                  className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
              ) : (
                <AlertTriangle
                  className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug truncate">{lastFeedback.title}</p>
                {lastFeedback.detail && (
                  <p className="text-[11px] opacity-85 truncate mt-0.5">{lastFeedback.detail}</p>
                )}
              </div>
              {typeof lastFeedback.cartQty === 'number' && lastFeedback.cartQty > 0 && (
                <span className="font-mono font-bold tabular-nums text-emerald-800 shrink-0">
                  x{lastFeedback.cartQty}
                </span>
              )}
              {!lastFeedback.ok && lastFeedback.isNotFound && onQuickAddUnknownBarcode && (
                <button
                  type="button"
                  data-testid="scanner-quick-add-unknown-btn"
                  onClick={() => {
                    const unknownCode = lastFeedback.code;
                    void stopActiveScanner().finally(() => {
                      onClose();
                      onQuickAddUnknownBarcode(unknownCode);
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tambah ke Katalog</span>
                </button>
              )}
            </div>
          ) : (
            <div
              role="status"
              aria-live="polite"
              data-testid="scanner-live-feedback"
              className="rounded-lg px-3 py-2 border border-stone-200 bg-stone-50 text-stone-600 flex items-center gap-2 text-xs"
            >
              <ScanBarcode className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <span className="truncate">
                {hardwareDetected
                  ? 'Siap scan · Arahkan barcode atau tembak Scanner USB'
                  : 'Siap scan · Arahkan barcode ke kotak atau ketik kode di bawah'}
              </span>
            </div>
          )}

          {/* Manual Input / USB-Bluetooth Fallback Input (Visible in 1 screen together with camera & status) */}
          <form
            data-testid="scanner-manual-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                dispatchScanResult(manualCode.trim(), 'MANUAL');
                setManualCode('');
              }
            }}
            className="flex gap-2"
          >
            <label htmlFor="manual-barcode-input" className="sr-only">
              Masukkan Kode Barcode Manual
            </label>
            <input
              id="manual-barcode-input"
              data-testid="scanner-manual-input"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Ketik kode barcode / SKU manual..."
              className={`flex-1 ${
                isCompact ? 'min-h-[40px]' : 'min-h-[42px]'
              } px-3 py-1.5 text-sm font-mono border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600`}
            />
            <button
              type="submit"
              data-testid="scanner-manual-submit"
              className={`${
                isCompact ? 'min-h-[40px]' : 'min-h-[42px]'
              } px-4 py-1.5 text-sm font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap`}
            >
              Scan
            </button>
          </form>

          {/* Hardware Auto-Switch Hint */}
          <div className="flex items-center gap-2 text-[11px] text-stone-600 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">
            <Usb className="w-3.5 h-3.5 text-stone-500 shrink-0" strokeWidth={1.75} />
            <span>
              Colokkan <strong>Alat Scanner USB / Bluetooth</strong> kapan saja — saat ditembak,
              kamera otomatis berhenti dan berpindah ke scanner fisik.
            </span>
          </div>

          {/* Quick Barcode Test / Tap List (Helpful when camera unavailable or testing) */}
          {retailSamples.length > 0 && (
            <div className="pt-2 border-t border-stone-100 space-y-2">
              <p className="text-xs font-medium text-stone-500">Pilih Cepat Barcode Katalog:</p>
              <div className="grid grid-cols-1 gap-1.5">
                {retailSamples.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    data-testid={`scanner-sample-${prod.id}`}
                    onClick={() => dispatchScanResult(prod.barcodeQr, 'MANUAL')}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-left bg-stone-50 hover:bg-emerald-50 border border-stone-200 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-stone-900 truncate">{prod.name}</p>
                      <p className="text-[11px] font-mono text-stone-500 flex items-center gap-1">
                        <ScanBarcode className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">{prod.barcodeQr}</span>
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700 shrink-0">
                      {formatRupiah(prod.sellingPrice)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Action for Continuous Mode */}
        <div
          className={`border-t border-stone-200 bg-stone-50 flex items-center justify-between gap-3 shrink-0 ${
            isCompact ? 'px-3.5 py-2.5' : 'px-4 sm:px-5 py-3'
          }`}
        >
          <span className="text-xs text-stone-600 font-mono tabular-nums">
            {scanCount > 0 ? `${scanCount}x scan berhasil sesi ini` : 'Siap memindai'}
          </span>
          <button
            type="button"
            data-testid="scanner-done-btn"
            onClick={handleCloseSafely}
            className={`${
              isCompact ? 'min-h-[36px]' : 'min-h-[40px]'
            } px-4 py-1.5 text-xs sm:text-sm font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg whitespace-nowrap`}
          >
            {scanCount > 0 ? `Selesai (${scanCount})` : 'Tutup'}
          </button>
        </div>
      </div>
    </div>
  );
}
