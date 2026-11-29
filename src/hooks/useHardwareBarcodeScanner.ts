import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createInitialHidBufferState,
  processHidKeystroke,
  type ScanInputMode,
} from '../lib/pos/barcode-scanner-engine';

const STORAGE_KEY_MODE = 'kasirakun_scan_mode_v1';
const STORAGE_KEY_HW_SEEN = 'kasirakun_hw_scanner_seen_v1';

interface UseHardwareBarcodeScannerOptions {
  enabled: boolean;
  /** Called whenever a hardware USB/Bluetooth HID barcode burst completes */
  onHardwareScan: (code: string) => void;
  /** Allow capturing HID scanner bursts even when an input is focused (e.g. search bar or modal) */
  allowWhenInputFocused?: boolean;
}

export interface HardwareScannerState {
  scanMode: ScanInputMode;
  setScanMode: (mode: ScanInputMode) => void;
  hardwareDetected: boolean;
  hardwareDeviceLabel: string | null;
  lastHardwareScanAt: number | null;
  resetHardwareDetection: () => void;
}

function readStoredMode(): ScanInputMode {
  if (typeof window === 'undefined') return 'AUTO';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_MODE);
    if (raw === 'AUTO' || raw === 'HARDWARE_HID' || raw === 'CAMERA') return raw;
  } catch {
    // ignore storage errors
  }
  return 'AUTO';
}

function readStoredHardwareSeen(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY_HW_SEEN) === '1';
  } catch {
    return false;
  }
}

/**
 * Unified USB / Bluetooth HID Barcode Scanner hook.
 *
 * Works across all browsers and mobile/desktop OSes without drivers:
 * - Passively probes WebHID (`navigator.hid.getDevices()`) when available for previously paired USB scanners.
 * - Continuously listens for high-speed HID keyboard bursts (`processHidKeystroke`) and automatically
 *   flags `hardwareDetected = true` + switches AUTO mode smoothly to hardware scanning.
 */
export function useHardwareBarcodeScanner({
  enabled,
  onHardwareScan,
  allowWhenInputFocused = false,
}: UseHardwareBarcodeScannerOptions): HardwareScannerState {
  const [scanMode, setScanModeState] = useState<ScanInputMode>(readStoredMode);
  const [hardwareDetected, setHardwareDetected] = useState<boolean>(readStoredHardwareSeen);
  const [hardwareDeviceLabel, setHardwareDeviceLabel] = useState<string | null>(
    readStoredHardwareSeen() ? 'Scanner USB / Bluetooth (HID)' : null
  );
  const [lastHardwareScanAt, setLastHardwareScanAt] = useState<number | null>(null);

  const onHardwareScanRef = useRef(onHardwareScan);
  onHardwareScanRef.current = onHardwareScan;

  const bufferStateRef = useRef(createInitialHidBufferState());

  const setScanMode = useCallback((mode: ScanInputMode) => {
    setScanModeState(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY_MODE, mode);
    } catch {
      // ignore
    }
  }, []);

  const resetHardwareDetection = useCallback(() => {
    setHardwareDetected(false);
    setHardwareDeviceLabel(null);
    setLastHardwareScanAt(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY_HW_SEEN);
    } catch {
      // ignore
    }
  }, []);

  // Passive WebHID check (does NOT prompt permissions; checks already-authorized/connected HID barcode readers)
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined') return;
    const navWithHid = navigator as Navigator & {
      hid?: {
        getDevices: () => Promise<Array<{ productName?: string }>>;
        addEventListener?: (event: string, listener: (e: { device?: { productName?: string } }) => void) => void;
        removeEventListener?: (event: string, listener: (e: { device?: { productName?: string } }) => void) => void;
      };
    };
    const hidApi = navWithHid.hid;
    if (!hidApi?.getDevices) return;

    let active = true;
    const inspectDevices = async () => {
      try {
        const devices = await hidApi.getDevices();
        if (!active) return;
        const barcodeLike = devices.find((d) =>
          /barcode|scanner|honeywell|zebra|symbol|datalogic|eppos|iware|kassen|minipos|hid/i.test(
            d.productName || ''
          )
        );
        if (barcodeLike) {
          setHardwareDetected(true);
          setHardwareDeviceLabel(barcodeLike.productName || 'Scanner USB / Bluetooth');
        }
      } catch {
        // WebHID blocked by iframe Permissions-Policy; behavioral detection still works seamlessly
      }
    };

    void inspectDevices();

    const handleConnect = (e: { device?: { productName?: string } }) => {
      if (!active) return;
      if (e.device) {
        setHardwareDetected(true);
        setHardwareDeviceLabel(e.device.productName || 'Scanner USB / Bluetooth');
      }
    };

    hidApi.addEventListener?.('connect', handleConnect);
    return () => {
      active = false;
      hidApi.removeEventListener?.('connect', handleConnect);
    };
  }, [enabled]);

  // Universal HID Keyboard Burst Listener (works on Android OTG, Bluetooth SPP/HID, Windows/macOS USB guns)
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditable && !allowWhenInputFocused) {
        // Still allow burst detection if the focused input explicitly opts in via data-hid-scan-input="true"
        if (!target?.getAttribute('data-hid-scan-input')) {
          return;
        }
      }

      const result = processHidKeystroke({
        key: e.key,
        nowMs: Date.now(),
        state: bufferStateRef.current,
      });
      bufferStateRef.current = result.nextState;

      if (result.isHardwareBurst && result.detectedCode) {
        e.preventDefault();
        e.stopPropagation();

        setHardwareDetected(true);
        setHardwareDeviceLabel((prev) => prev || 'Scanner USB / Bluetooth (Otomatis)');
        setLastHardwareScanAt(Date.now());
        try {
          window.localStorage.setItem(STORAGE_KEY_HW_SEEN, '1');
        } catch {
          // ignore
        }

        onHardwareScanRef.current(result.detectedCode);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      bufferStateRef.current = createInitialHidBufferState();
    };
  }, [enabled, allowWhenInputFocused]);

  return {
    scanMode,
    setScanMode,
    hardwareDetected,
    hardwareDeviceLabel,
    lastHardwareScanAt,
    resetHardwareDetection,
  };
}
