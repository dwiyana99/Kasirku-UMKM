import Decimal from 'decimal.js';
import type { BusinessVertical, Product } from '../../types/domain.ts';

export type ScanInputMode = 'AUTO' | 'HARDWARE_HID' | 'CAMERA';

export interface CameraCooldownState {
  lastCode: string;
  lastTimestamp: number;
}

export interface CameraScanDecision {
  accepted: boolean;
  reason?: 'EMPTY' | 'SAME_CODE_COOLDOWN' | 'RAPID_SWITCH_DEBOUNCE';
  nextState: CameraCooldownState;
}

export interface HidBufferState {
  buffer: string;
  lastKeyAt: number;
  charIntervals: number[];
}

export interface HidKeystrokeResult {
  nextState: HidBufferState;
  detectedCode: string | null;
  isHardwareBurst: boolean;
}

export interface CashChangeResult {
  hasTenderedInput: boolean;
  grandTotal: Decimal;
  cashTendered: Decimal;
  changeAmount: Decimal;
  shortfallAmount: Decimal;
  isSufficient: boolean;
}

const BARCODE_CAPABLE_VERTICALS = new Set<BusinessVertical>([
  'WARUNG_SEMBAKO',
  'TOKO_RETAIL',
  'TOKO_FASHION',
  'TOKO_BANGUNAN',
  'TOKO_BUAH_SAYUR',
  'TOKO_FROZEN_FOOD',
  'PET_SHOP',
  'KEDAI_MAKAN',
  'BAKERY_CATERING',
  'BARBERSHOP',
  'BARBERSHOP_SALON',
  'SALON_KECANTIKAN',
  'SPA_WELLNESS',
  'SEWA_LAPANGAN',
  'PETERNAKAN_PERTANIAN',
  'MANUFAKTUR_KECIL',
]);

/**
 * Returns true if the UMKM vertical sells physical goods / SKU items that benefit
 * from Camera QR/Barcode scanning and USB/Bluetooth HID Barcode Scanner integration.
 */
export function verticalSupportsBarcodeScanner(vertical: BusinessVertical): boolean {
  return BARCODE_CAPABLE_VERTICALS.has(vertical);
}

/**
 * Returns true if the unit represents a weighed/measured quantity that commonly
 * accepts fractional decimal amounts at POS (e.g., 0.25 kg, 0.5 kg, 1.5 kg).
 */
export function isWeightDecimalUnit(unit?: string | null): boolean {
  const clean = (unit || '').trim().toLowerCase();
  return clean === 'kg' || clean === 'kilogram' || clean === 'ons' || clean === 'liter' || clean === 'l' || clean === 'meter' || clean === 'm';
}

/**
 * Normalizes barcode/SKU strings by trimming whitespace and stripping invisible control chars
 * that some USB/Bluetooth scanners emit (e.g., \r, \n, zero-width spaces).
 */
export function normalizeBarcodeCode(raw: string): string {
  return raw.replace(/[\r\n\t\u200B-\u200D\uFEFF]/g, '').trim();
}

function stripLeadingZerosIfNumeric(code: string): string {
  if (!/^\d+$/.test(code)) return code.toLowerCase();
  return code.replace(/^0+/, '') || '0';
}

export function isSameBarcodeNumber(a: string, b: string): boolean {
  const cleanA = normalizeBarcodeCode(a);
  const cleanB = normalizeBarcodeCode(b);
  if (!cleanA || !cleanB) return false;
  if (cleanA.toLowerCase() === cleanB.toLowerCase()) return true;
  if (/^\d{6,}$/.test(cleanA) && /^\d{6,}$/.test(cleanB)) {
    return stripLeadingZerosIfNumeric(cleanA) === stripLeadingZerosIfNumeric(cleanB);
  }
  return false;
}

/**
 * Matches a scanned barcode or QR code against sellable products:
 * 1. Exact case-insensitive match on barcodeQr
 * 2. Exact case-insensitive match on SKU
 * 3. Numeric leading-zero tolerant match (e.g. UPC-A 12-digit vs EAN-13 with leading 0)
 */
export function matchProductByBarcode(
  products: Product[],
  rawCode: string
): Product | null {
  const clean = normalizeBarcodeCode(rawCode);
  if (!clean) return null;
  const lower = clean.toLowerCase();

  const exactBarcode = products.find(
    (p) => normalizeBarcodeCode(p.barcodeQr).toLowerCase() === lower
  );
  if (exactBarcode) return exactBarcode;

  const exactSku = products.find(
    (p) => normalizeBarcodeCode(p.sku).toLowerCase() === lower
  );
  if (exactSku) return exactSku;

  if (/^\d{6,}$/.test(clean)) {
    const normalizedNum = stripLeadingZerosIfNumeric(clean);
    const numericMatch = products.find((p) => {
      const candidate = normalizeBarcodeCode(p.barcodeQr);
      return /^\d{6,}$/.test(candidate) && stripLeadingZerosIfNumeric(candidate) === normalizedNum;
    });
    if (numericMatch) return numericMatch;
  }

  return null;
}

/**
 * Prevents camera decoder frame-flooding (e.g. 10 callbacks/sec on the same barcode)
 * while still allowing:
 * - Immediate scanning of a DIFFERENT product after a brief 350ms settle gap
 * - Repeated scanning of the SAME product after sameCodeCooldownMs (default 1500ms)
 */
export function evaluateCameraScanCooldown(params: {
  code: string;
  nowMs: number;
  state: CameraCooldownState;
  sameCodeCooldownMs?: number;
  differentCodeDebounceMs?: number;
}): CameraScanDecision {
  const {
    code,
    nowMs,
    state,
    sameCodeCooldownMs = 1500,
    differentCodeDebounceMs = 350,
  } = params;
  const clean = normalizeBarcodeCode(code);
  if (!clean) {
    return { accepted: false, reason: 'EMPTY', nextState: state };
  }

  const elapsed = nowMs - state.lastTimestamp;
  const isSameCode = state.lastCode.toLowerCase() === clean.toLowerCase();

  if (state.lastTimestamp > 0) {
    if (isSameCode && elapsed < sameCodeCooldownMs) {
      return { accepted: false, reason: 'SAME_CODE_COOLDOWN', nextState: state };
    }
    if (!isSameCode && elapsed < differentCodeDebounceMs) {
      return { accepted: false, reason: 'RAPID_SWITCH_DEBOUNCE', nextState: state };
    }
  }

  return {
    accepted: true,
    nextState: { lastCode: clean, lastTimestamp: nowMs },
  };
}

export function createInitialHidBufferState(): HidBufferState {
  return { buffer: '', lastKeyAt: 0, charIntervals: [] };
}

/**
 * Processes keyboard events to reliably distinguish USB/Bluetooth HID Barcode Scanners
 * from normal human typing.
 *
 * Hardware scanners emit characters rapidly (typically 5–45ms per key) followed by Enter/Tab.
 * Human typing averages >90–180ms per key.
 */
export function processHidKeystroke(params: {
  key: string;
  nowMs: number;
  state: HidBufferState;
  maxInterKeyMs?: number;
  minLength?: number;
  maxAverageBurstMs?: number;
}): HidKeystrokeResult {
  const {
    key,
    nowMs,
    state,
    maxInterKeyMs = 85,
    minLength = 4,
    maxAverageBurstMs = 65,
  } = params;

  const gap = state.lastKeyAt > 0 ? nowMs - state.lastKeyAt : 0;

  if (key === 'Enter' || key === 'Tab') {
    const clean = normalizeBarcodeCode(state.buffer);
    const intervals = state.charIntervals;
    const avgInterval =
      intervals.length > 0
        ? intervals.reduce((sum, v) => sum + v, 0) / intervals.length
        : 999;

    const isHardwareBurst =
      clean.length >= minLength &&
      intervals.length >= minLength - 1 &&
      avgInterval <= maxAverageBurstMs &&
      (state.lastKeyAt === 0 || gap <= maxInterKeyMs * 2);

    return {
      nextState: createInitialHidBufferState(),
      detectedCode: isHardwareBurst ? clean : null,
      isHardwareBurst,
    };
  }

  // Ignore modifier / navigation keys without breaking an active burst
  if (key.length !== 1) {
    return {
      nextState: state,
      detectedCode: null,
      isHardwareBurst: false,
    };
  }

  // Start a fresh buffer if too much time passed since previous character
  if (state.lastKeyAt > 0 && gap > maxInterKeyMs) {
    return {
      nextState: {
        buffer: key,
        lastKeyAt: nowMs,
        charIntervals: [],
      },
      detectedCode: null,
      isHardwareBurst: false,
    };
  }

  return {
    nextState: {
      buffer: state.buffer + key,
      lastKeyAt: nowMs,
      charIntervals:
        state.lastKeyAt > 0 ? [...state.charIntervals, gap] : state.charIntervals,
    },
    detectedCode: null,
    isHardwareBurst: false,
  };
}

/**
 * Generates realistic Indonesian Rupiah quick-cash buttons for fast warung/retail checkout.
 * Always starts with exact amount (Uang Pas), followed by up to 3 realistic higher denominations.
 */
export function buildQuickCashSuggestions(grandTotalInput: Decimal.Value): number[] {
  const total = new Decimal(grandTotalInput || 0).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const totalNum = total.toNumber();
  if (!Number.isFinite(totalNum) || totalNum <= 0) return [];

  const candidates = new Set<number>();
  candidates.add(totalNum);

  const commonBills = [
    5000, 10000, 20000, 50000, 100000, 150000, 200000, 300000, 500000, 1000000,
  ];

  // Next neat Rp5.000 or Rp10.000 rounding above total (e.g., 37.500 -> 40.000)
  const step = totalNum < 50000 ? 5000 : totalNum < 200000 ? 10000 : 50000;
  const roundedUp = Math.ceil(totalNum / step) * step;
  if (roundedUp > totalNum) {
    candidates.add(roundedUp);
  }

  for (const bill of commonBills) {
    if (bill > totalNum) {
      candidates.add(bill);
    }
    if (candidates.size >= 4) break;
  }

  return Array.from(candidates)
    .sort((a, b) => a - b)
    .slice(0, 4);
}

/**
 * Calculates cash change (kembalian) or shortfall (kurang bayar) using Decimal.js.
 * Blank input means exact cash ("Uang Pas") so laypersons can tap Bayar in 1 click.
 */
export function calculateCashChange(
  grandTotalInput: Decimal.Value,
  tenderedRaw: string
): CashChangeResult {
  const grandTotal = new Decimal(grandTotalInput || 0).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const cleaned = tenderedRaw.replace(/[^\d]/g, '');

  if (!cleaned) {
    return {
      hasTenderedInput: false,
      grandTotal,
      cashTendered: grandTotal,
      changeAmount: new Decimal(0),
      shortfallAmount: new Decimal(0),
      isSufficient: true,
    };
  }

  const cashTendered = new Decimal(cleaned);
  const diff = cashTendered.minus(grandTotal);

  return {
    hasTenderedInput: true,
    grandTotal,
    cashTendered,
    changeAmount: diff.gt(0) ? diff : new Decimal(0),
    shortfallAmount: diff.lt(0) ? diff.abs() : new Decimal(0),
    isSufficient: diff.gte(0),
  };
}

/**
 * Plays a crisp, low-latency scanner beep via Web Audio API (no external audio assets needed).
 */
export function playScannerBeep(kind: 'success' | 'error' | 'handoff' = 'success'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const scheduleTone = (freq: number, startOffset: number, duration: number, type: OscillatorType) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'success') {
      scheduleTone(1320, 0, 0.09, 'sine');
    } else if (kind === 'handoff') {
      scheduleTone(880, 0, 0.08, 'sine');
      scheduleTone(1320, 0.09, 0.1, 'sine');
    } else {
      scheduleTone(280, 0, 0.12, 'triangle');
      scheduleTone(220, 0.14, 0.14, 'triangle');
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore autoplay restrictions
  }
}

export interface ScannerViewportLayout {
  /** True on phones or short viewports where a tall camera pushes feedback & manual input off-screen */
  isCompactViewport: boolean;
  /** Target height (px) for the camera preview box */
  cameraHeightPx: number;
  /** Aspect ratio passed to html5-qrcode */
  aspectRatio: number;
  /** Dynamic qrbox height bounds so the scan guide fits cleanly inside the shortened preview */
  qrboxMinHeight: number;
  qrboxMaxHeight: number;
  qrboxHeightRatio: number;
}

/**
 * Determines whether the current device viewport needs a compact camera height so that
 * the camera + barcode guide + scan result notification + manual barcode input are ALL
 * visible in a single screen without vertical scrolling.
 *
 * Tablets (>= 768px wide AND >= 760px tall) and PCs keep the full comfortable camera height.
 */
export function computeScannerViewportLayout(
  viewportWidth: number,
  viewportHeight: number
): ScannerViewportLayout {
  const safeW = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1024;
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 800;

  // Compact ONLY when screen is phone-width (< 768px) or too short vertically (< 760px)
  // to display full camera + status banner + manual input simultaneously.
  const isCompactViewport = safeW < 768 || safeH < 760;

  if (!isCompactViewport) {
    return {
      isCompactViewport: false,
      cameraHeightPx: 240,
      aspectRatio: 1.45,
      qrboxMinHeight: 110,
      qrboxMaxHeight: 180,
      qrboxHeightRatio: 0.56,
    };
  }

  // Reserve ~375px for compact modal chrome (header + mode bar + live status banner + manual input + footer + paddings)
  // so every primary scan element fits cleanly inside 100dvh with zero scroll on mobile HP.
  const availableForCamera = Math.floor(safeH - 375);
  const cameraHeightPx = Math.max(132, Math.min(190, availableForCamera));

  return {
    isCompactViewport: true,
    cameraHeightPx,
    aspectRatio: safeW < 500 ? 1.85 : 1.7,
    qrboxMinHeight: Math.min(84, Math.floor(cameraHeightPx * 0.55)),
    qrboxMaxHeight: Math.min(132, Math.floor(cameraHeightPx * 0.72)),
    qrboxHeightRatio: 0.68,
  };
}

export interface ManualCartQtyResolution {
  action: 'SET' | 'REMOVE' | 'REVERT';
  qty: number;
  clampedToStock: boolean;
}

/**
 * Safely parses and validates a cashier's direct numeric quantity input in the POS cart.
 * - Blank string on commit -> REVERT to currentQty (prevents accidental deletion while editing)
 * - Explicit "0" -> REMOVE item from cart
 * - Positive integer exceeding tracked stock -> clamp to maxAvailableQty (with clampedToStock=true)
 */
export function resolveManualCartQty(params: {
  rawInput: string;
  currentQty: number;
  tracksStock: boolean;
  maxAvailableQty: number;
  allowDecimal?: boolean;
}): ManualCartQtyResolution {
  const { rawInput, currentQty, tracksStock, maxAvailableQty, allowDecimal = false } = params;

  if (allowDecimal) {
    const normalized = rawInput.replace(',', '.').replace(/[^0-9.]/g, '');
    const parts = normalized.split('.');
    const cleanDecStr = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('')}` : parts[0];
    if (!cleanDecStr || cleanDecStr === '.') {
      return {
        action: 'REVERT',
        qty: Math.max(0.05, Number(currentQty || 1)),
        clampedToStock: false,
      };
    }
    const parsedDec = Number(new Decimal(cleanDecStr).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
    if (!Number.isFinite(parsedDec) || parsedDec <= 0) {
      return { action: 'REMOVE', qty: 0, clampedToStock: false };
    }
    const safeCap = Math.min(99999, parsedDec);
    if (tracksStock) {
      const allowedMax = Math.max(0, Number(new Decimal(maxAvailableQty || 0).toDecimalPlaces(2, Decimal.ROUND_DOWN).toString()));
      if (allowedMax <= 0) {
        return { action: 'REMOVE', qty: 0, clampedToStock: true };
      }
      if (safeCap > allowedMax) {
        return { action: 'SET', qty: allowedMax, clampedToStock: true };
      }
    }
    return { action: 'SET', qty: safeCap, clampedToStock: false };
  }

  const digits = rawInput.replace(/[^\d]/g, '');

  if (!digits) {
    return {
      action: 'REVERT',
      qty: Math.max(1, Math.floor(currentQty || 1)),
      clampedToStock: false,
    };
  }

  const parsed = parseInt(digits, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return {
      action: 'REMOVE',
      qty: 0,
      clampedToStock: false,
    };
  }

  const safeCap = Math.min(99999, parsed);
  if (tracksStock) {
    const allowedMax = Math.max(0, Math.floor(maxAvailableQty));
    if (allowedMax <= 0) {
      return {
        action: 'REMOVE',
        qty: 0,
        clampedToStock: true,
      };
    }
    if (safeCap > allowedMax) {
      return {
        action: 'SET',
        qty: allowedMax,
        clampedToStock: true,
      };
    }
  }

  return {
    action: 'SET',
    qty: safeCap,
    clampedToStock: false,
  };
}

/**
 * Adds or increments a product in the POS cart and ALWAYS places the most recently
 * added/scanned item at index 0 (top of the cart) so cashiers immediately see what
 * just entered without scrolling. Supports fractional quantities (e.g., 0.25 kg, 0.5 kg).
 */
export function upsertCartItemNewestFirst<
  TProduct extends { id: string },
  TItem extends { product: TProduct; qty: number; notes: string }
>(cart: TItem[], product: TProduct, qtyToAdd: number): TItem[] {
  const rawQty = Number.isFinite(qtyToAdd) && qtyToAdd > 0 ? qtyToAdd : 1;
  const safeQty = Number(new Decimal(rawQty).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
  const existing = cart.find((item) => item.product.id === product.id);
  if (existing) {
    const nextQty = Number(
      new Decimal(existing.qty).plus(safeQty).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString()
    );
    const updated: TItem = { ...existing, qty: nextQty };
    const others = cart.filter((item) => item.product.id !== product.id);
    return [updated, ...others];
  }
  const created = { product, qty: safeQty, notes: '' } as TItem;
  return [created, ...cart];
}

export interface ActiveCameraDescriptor {
  isFront: boolean;
  isSwitched: boolean;
  shortLabel: string;
}

/**
 * Produces a concise, human-readable label and active-switch state for the
 * currently selected camera lens in BarcodeScannerModal.
 */
export function describeActiveCamera(
  label: string | undefined,
  activeIndex: number,
  totalCameras: number
): ActiveCameraDescriptor {
  const safeLabel = (label || '').trim();
  const isFront = /front|user|selfie|facetime|depan/i.test(safeLabel);
  const isRear = /back|rear|environment|belakang/i.test(safeLabel);

  if (totalCameras <= 1) {
    return {
      isFront,
      isSwitched: false,
      shortLabel: isFront ? 'Depan' : 'Kamera',
    };
  }

  const normalizedIdx = ((activeIndex % totalCameras) + totalCameras) % totalCameras;
  if (isFront) {
    return {
      isFront: true,
      isSwitched: true,
      shortLabel: 'Depan',
    };
  }
  if (isRear) {
    return {
      isFront: false,
      isSwitched: normalizedIdx > 0,
      shortLabel: normalizedIdx > 0 ? `Belakang ${normalizedIdx + 1}` : 'Belakang',
    };
  }
  return {
    isFront: false,
    isSwitched: normalizedIdx > 0,
    shortLabel: normalizedIdx === 0 ? 'Belakang' : `Kamera ${normalizedIdx + 1}`,
  };
}

export interface CameraDeviceInfo {
  id: string;
  label: string;
}

export type CameraPermissionState = 'granted' | 'prompt' | 'denied' | 'unknown';

export type CameraStartTarget = string | { facingMode: 'environment' | 'user' };

/**
 * Classifies whether a MediaDevices / html5-qrcode error is a user/browser permission denial.
 * When true, callers MUST abort fallback attempts immediately so browsers never display
 * multiple consecutive permission dialogs.
 */
export function isCameraPermissionError(err: unknown): boolean {
  if (!err) return false;
  const errName =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const errMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : String(err);
  const combined = `${errName} ${errMsg}`;
  return /NotAllowedError|PermissionDeniedError|SecurityError|Permission denied|permission dismissed|not allowed|izin kamera/i.test(
    combined
  );
}

/**
 * Sorts enumerated video input devices so rear/environment cameras appear first
 * (ideal default for mobile phone barcode scanning), preserving relative order otherwise.
 */
export function sortCamerasRearFirst(devices: CameraDeviceInfo[]): CameraDeviceInfo[] {
  return [...devices]
    .filter((d) => Boolean(d.id))
    .sort((a, b) => {
      const aRear = /back|rear|environment|belakang/i.test(a.label || '') ? 1 : 0;
      const bRear = /back|rear|environment|belakang/i.test(b.label || '') ? 1 : 0;
      if (bRear !== aRear) return bRear - aRear;
      const aFront = /front|user|selfie|facetime|depan/i.test(a.label || '') ? 1 : 0;
      const bFront = /front|user|selfie|facetime|depan/i.test(b.label || '') ? 1 : 0;
      return aFront - bFront;
    })
    .map((c, idx) => ({
      id: c.id,
      label: c.label?.trim() || `Kamera ${idx + 1}`,
    }));
}

/**
 * Resolves the index of the preferred camera device (or 0 if unavailable).
 */
export function resolveInitialCameraIndex(
  devices: CameraDeviceInfo[],
  preferredDeviceId?: string | null
): number {
  if (devices.length === 0) return 0;
  if (preferredDeviceId) {
    const idx = devices.findIndex((d) => d.id === preferredDeviceId);
    if (idx >= 0) return idx;
  }
  return 0;
}

/**
 * Builds the minimal, deduplicated list of camera start targets so that:
 * 1. Fresh devices start directly with `{ facingMode: 'environment' }` in a SINGLE getUserMedia call
 *    (never invoking Html5Qrcode.getCameras() beforehand; string facingMode is valid in html5-qrcode
 *    and acts as a soft/ideal preference in WebRTC).
 * 2. Previously authorized devices with a saved or manually switched lens start directly on that exact deviceId.
 * 3. Hardware fallback targets only run on constraint/hardware failures (never on permission denial).
 */
export function buildCameraStartTargets(params: {
  manualDeviceId?: string | null;
  preferredDeviceId?: string | null;
  availableCameras: CameraDeviceInfo[];
}): CameraStartTarget[] {
  const { manualDeviceId, preferredDeviceId, availableCameras } = params;
  const targets: CameraStartTarget[] = [];
  const addedDeviceIds = new Set<string>();

  const pushDeviceId = (id: string | null | undefined) => {
    const clean = (id || '').trim();
    if (!clean || addedDeviceIds.has(clean)) return;
    addedDeviceIds.add(clean);
    targets.push(clean);
  };

  if (manualDeviceId) {
    pushDeviceId(manualDeviceId);
  } else if (preferredDeviceId) {
    // Only trust a saved deviceId directly if either we haven't enumerated yet or it exists in current cameras
    const existsInList =
      availableCameras.length === 0 || availableCameras.some((c) => c.id === preferredDeviceId);
    if (existsInList) {
      pushDeviceId(preferredDeviceId);
    } else if (availableCameras.length > 0) {
      pushDeviceId(availableCameras[0].id);
    }
  } else if (availableCameras.length > 0) {
    pushDeviceId(availableCameras[0].id);
  }

  targets.push({ facingMode: 'environment' });
  targets.push({ facingMode: 'user' });
  return targets;
}

export type CameraBootErrorKind =
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA_DEVICE'
  | 'CAMERA_BUSY'
  | 'GENERIC_ERROR';

export interface CameraBootErrorGuidance {
  kind: CameraBootErrorKind;
  title: string;
  summary: string;
  steps: string[];
}

/**
 * Classifies `html5-qrcode` / `getUserMedia` errors into actionable Indonesian fallback instructions
 * so cashiers immediately know how to unlock camera permissions in browser settings.
 */
export function classifyCameraBootError(err: unknown): CameraBootErrorGuidance {
  if (isCameraPermissionError(err)) {
    return {
      kind: 'PERMISSION_DENIED',
      title: 'Izin Kamera Ditolak Browser',
      summary:
        'Akses kamera belum diizinkan pada browser ini. Ikuti langkah berikut atau langsung pakai Scanner USB/ketik kode di bawah:',
      steps: [
        'Ketuk ikon gembok atau pengaturan situs di sebelah kiri alamat URL browser.',
        'Buka menu Izin (Permissions), lalu ubah Kamera dari Blokir ke Izinkan atau Tanya.',
        'Ketuk tombol Coba Kamera Lagi di bawah (atau muat ulang halaman jika diminta browser).',
      ],
    };
  }

  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const combined = `${name} ${msg}`.toLowerCase();

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    combined.includes('requested device not found') ||
    combined.includes('no video input')
  ) {
    return {
      kind: 'NO_CAMERA_DEVICE',
      title: 'Kamera Tidak Terdeteksi',
      summary:
        'Perangkat ini tidak memiliki kamera aktif yang terhubung. Gunakan Scanner USB/Bluetooth atau ketik kode barcode manual di bawah.',
      steps: [],
    };
  }

  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    combined.includes('could not start video source') ||
    combined.includes('in use')
  ) {
    return {
      kind: 'CAMERA_BUSY',
      title: 'Kamera Sedang Dipakai Aplikasi Lain',
      summary:
        'Tutup aplikasi atau tab lain yang sedang mengakses kamera (mis. WhatsApp/Zoom), lalu ketuk Coba Kamera Lagi.',
      steps: [],
    };
  }

  return {
    kind: 'GENERIC_ERROR',
    title: 'Kamera Belum Aktif',
    summary:
      'Kamera belum dapat dijalankan saat ini. Anda tetap bisa langsung menembak pakai Scanner USB/Bluetooth atau ketik kode manual di bawah.',
    steps: [],
  };
}

