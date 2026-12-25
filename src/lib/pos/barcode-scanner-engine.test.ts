import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCameraStartTargets,
  buildQuickCashSuggestions,
  calculateCashChange,
  classifyCameraBootError,
  computeScannerViewportLayout,
  createInitialHidBufferState,
  describeActiveCamera,
  evaluateCameraScanCooldown,
  isCameraPermissionError,
  isWeightDecimalUnit,
  matchProductByBarcode,
  processHidKeystroke,
  resolveInitialCameraIndex,
  resolveManualCartQty,
  sortCamerasRearFirst,
  upsertCartItemNewestFirst,
  verticalSupportsBarcodeScanner,
} from './barcode-scanner-engine';
import type { Product } from '../../types/domain';

const sampleProducts: Product[] = [
  {
    id: 'p-indomie',
    tenantId: 't-warung',
    categoryId: 'cat-1',
    sku: 'IND-GOR',
    barcodeQr: '089686010947',
    name: 'Indomie Goreng Original',
    description: 'Mi instan',
    itemType: 'RETAIL_GOODS',
    unit: 'pcs',
    sellingPrice: '3500.0000',
    costPriceAvg: '2950.0000',
    stockQty: '120.0000',
    minStockAlert: '20.0000',
    isLuxuryGoods: false,
    isTaxExempt: false,
    isAvailable: true,
    customAttributes: {},
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p-minyak',
    tenantId: 't-warung',
    categoryId: 'cat-1',
    sku: 'MYK-2L',
    barcodeQr: '8992761110015',
    name: 'Minyak Goreng 2L',
    description: 'Minyak pouch',
    itemType: 'RETAIL_GOODS',
    unit: 'pouch',
    sellingPrice: '37500.0000',
    costPriceAvg: '33000.0000',
    stockQty: '18.0000',
    minStockAlert: '5.0000',
    isLuxuryGoods: false,
    isTaxExempt: false,
    isAvailable: true,
    customAttributes: {},
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

test('matchProductByBarcode handles exact barcode, SKU, whitespace, and leading-zero UPC/EAN differences', () => {
  assert.equal(matchProductByBarcode(sampleProducts, '8992761110015')?.id, 'p-minyak');
  assert.equal(matchProductByBarcode(sampleProducts, '  ind-gor \r\n')?.id, 'p-indomie');
  // Scanner strips leading zero from 089686010947 -> 89686010947
  assert.equal(matchProductByBarcode(sampleProducts, '89686010947')?.id, 'p-indomie');
  // Scanner prepends leading zero to 8992761110015
  assert.equal(matchProductByBarcode(sampleProducts, '08992761110015')?.id, 'p-minyak');
  assert.equal(matchProductByBarcode(sampleProducts, '999999999999'), null);
});

test('evaluateCameraScanCooldown prevents frame spam while allowing repeated scans cleanly', () => {
  let state = { lastCode: '', lastTimestamp: 0 };

  // Scan 1 at t=1000ms -> accepted
  const r1 = evaluateCameraScanCooldown({ code: '8992761110015', nowMs: 1000, state });
  assert.equal(r1.accepted, true);
  state = r1.nextState;

  // Same code at t=1400ms (400ms later) -> blocked by cooldown
  const r2 = evaluateCameraScanCooldown({ code: '8992761110015', nowMs: 1400, state });
  assert.equal(r2.accepted, false);
  assert.equal(r2.reason, 'SAME_CODE_COOLDOWN');

  // Different code at t=1500ms (500ms later, >= 350ms switch debounce) -> accepted immediately!
  const r3 = evaluateCameraScanCooldown({ code: '089686010947', nowMs: 1500, state });
  assert.equal(r3.accepted, true);
  state = r3.nextState;

  // Same code again after cooldown expires (t=3200ms, 1700ms later) -> accepted for repeated scan!
  const r4 = evaluateCameraScanCooldown({ code: '089686010947', nowMs: 3200, state });
  assert.equal(r4.accepted, true);
});

test('processHidKeystroke detects USB/Bluetooth hardware scanner bursts vs human typing', () => {
  // Fast hardware burst: 15ms per keystroke + Enter
  let hidState = createInitialHidBufferState();
  const code = '8992761110015';
  let t = 1000;
  for (const ch of code) {
    const res = processHidKeystroke({ key: ch, nowMs: t, state: hidState });
    assert.equal(res.detectedCode, null);
    hidState = res.nextState;
    t += 15;
  }
  const enterRes = processHidKeystroke({ key: 'Enter', nowMs: t + 10, state: hidState });
  assert.equal(enterRes.isHardwareBurst, true);
  assert.equal(enterRes.detectedCode, '8992761110015');

  // Slow human typing: 160ms per keystroke + Enter -> NOT treated as hardware scanner
  let humanState = createInitialHidBufferState();
  let th = 5000;
  for (const ch of 'beras') {
    const res = processHidKeystroke({ key: ch, nowMs: th, state: humanState });
    humanState = res.nextState;
    th += 160;
  }
  const humanEnter = processHidKeystroke({ key: 'Enter', nowMs: th + 120, state: humanState });
  assert.equal(humanEnter.isHardwareBurst, false);
  assert.equal(humanEnter.detectedCode, null);
});

test('verticalSupportsBarcodeScanner enables shared barcode flow across retail, frozen food, and scale-label buah/sayur verticals', () => {
  assert.equal(verticalSupportsBarcodeScanner('WARUNG_SEMBAKO'), true);
  assert.equal(verticalSupportsBarcodeScanner('TOKO_RETAIL'), true);
  assert.equal(verticalSupportsBarcodeScanner('TOKO_FASHION'), true);
  assert.equal(verticalSupportsBarcodeScanner('TOKO_BANGUNAN'), true);
  assert.equal(verticalSupportsBarcodeScanner('PET_SHOP'), true);
  assert.equal(verticalSupportsBarcodeScanner('KEDAI_MAKAN'), true);
  assert.equal(verticalSupportsBarcodeScanner('TOKO_BUAH_SAYUR'), true);
  assert.equal(verticalSupportsBarcodeScanner('TOKO_FROZEN_FOOD'), true);
  assert.equal(verticalSupportsBarcodeScanner('TOKO_DUPA_SEMBAHYANG'), false);
  assert.equal(verticalSupportsBarcodeScanner('KOST_KONTRAKAN'), false);
  assert.equal(verticalSupportsBarcodeScanner('FREELANCE'), false);
  assert.equal(verticalSupportsBarcodeScanner('RENTAL_KENDARAAN'), false);
});

test('isWeightDecimalUnit, resolveManualCartQty & upsertCartItemNewestFirst support fractional weights (0.25 / 0.5 / 1.5 kg)', () => {
  assert.equal(isWeightDecimalUnit('kg'), true);
  assert.equal(isWeightDecimalUnit('ons'), true);
  assert.equal(isWeightDecimalUnit('liter'), true);
  assert.equal(isWeightDecimalUnit('pcs'), false);
  assert.equal(isWeightDecimalUnit('bungkus'), false);

  const halfKg = resolveManualCartQty({
    rawInput: '0,5',
    currentQty: 1,
    tracksStock: true,
    maxAvailableQty: 20,
    allowDecimal: true,
  });
  assert.deepEqual(halfKg, { action: 'SET', qty: 0.5, clampedToStock: false });

  const clampedDecimal = resolveManualCartQty({
    rawInput: '5.75',
    currentQty: 1,
    tracksStock: true,
    maxAvailableQty: 2.5,
    allowDecimal: true,
  });
  assert.deepEqual(clampedDecimal, { action: 'SET', qty: 2.5, clampedToStock: true });

  const mangga: Product = { ...sampleProducts[0], id: 'p-mangga', name: 'Mangga Harum Manis', unit: 'kg', barcodeQr: '' };
  let cart: Array<{ product: Product; qty: number; notes: string }> = [];
  cart = upsertCartItemNewestFirst(cart, mangga, 0.25);
  cart = upsertCartItemNewestFirst(cart, mangga, 0.5);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].qty, 0.75);
});

test('buildQuickCashSuggestions & calculateCashChange compute accurate Rupiah denominations and kembalian', () => {
  const suggestions = buildQuickCashSuggestions('37500.0000');
  assert.deepEqual(suggestions, [37500, 40000, 50000, 100000]);

  // Empty input defaults to Uang Pas (sufficient, 0 change)
  const exact = calculateCashChange('37500.0000', '');
  assert.equal(exact.hasTenderedInput, false);
  assert.equal(exact.isSufficient, true);
  assert.equal(exact.changeAmount.toNumber(), 0);

  // Rp 50.000 for Rp 37.500 -> Kembalian Rp 12.500
  const over = calculateCashChange('37500.0000', '50000');
  assert.equal(over.hasTenderedInput, true);
  assert.equal(over.isSufficient, true);
  assert.equal(over.changeAmount.toNumber(), 12500);
  assert.equal(over.shortfallAmount.toNumber(), 0);

  // Rp 30.000 for Rp 37.500 -> Kurang Rp 7.500
  const under = calculateCashChange('37500.0000', '30000');
  assert.equal(under.isSufficient, false);
  assert.equal(under.shortfallAmount.toNumber(), 7500);
});

test('computeScannerViewportLayout compacts camera height only on phones/short viewports while keeping tablet/PC full', () => {
  // Short phone browser with address bar (390x640) -> compact camera <= 190px
  const shortPhone = computeScannerViewportLayout(390, 640);
  assert.equal(shortPhone.isCompactViewport, true);
  assert.ok(shortPhone.cameraHeightPx >= 132 && shortPhone.cameraHeightPx <= 190);

  // Standard portrait phone (390x844) -> compact camera <= 190px so status + manual input stay above fold
  const stdPhone = computeScannerViewportLayout(390, 844);
  assert.equal(stdPhone.isCompactViewport, true);
  assert.equal(stdPhone.cameraHeightPx, 190);

  // Short laptop window (1280x680) -> compact so nothing gets clipped vertically
  const shortLaptop = computeScannerViewportLayout(1280, 680);
  assert.equal(shortLaptop.isCompactViewport, true);

  // Tablet portrait (768x1024) & Desktop (1440x900) -> NOT compact, keeps full height
  const tablet = computeScannerViewportLayout(768, 1024);
  assert.equal(tablet.isCompactViewport, false);
  assert.equal(tablet.cameraHeightPx, 240);

  const desktop = computeScannerViewportLayout(1440, 900);
  assert.equal(desktop.isCompactViewport, false);
  assert.equal(desktop.cameraHeightPx, 240);
});

test('resolveManualCartQty handles direct numeric input, stock clamping, zero removal, and blank revert', () => {
  // Normal direct input within stock
  const ok = resolveManualCartQty({
    rawInput: '15',
    currentQty: 1,
    tracksStock: true,
    maxAvailableQty: 50,
  });
  assert.deepEqual(ok, { action: 'SET', qty: 15, clampedToStock: false });

  // Exceeds available stock -> clamps cleanly to stock limit
  const clamped = resolveManualCartQty({
    rawInput: '99',
    currentQty: 2,
    tracksStock: true,
    maxAvailableQty: 18,
  });
  assert.deepEqual(clamped, { action: 'SET', qty: 18, clampedToStock: true });

  // Explicit 0 -> removes item
  const zero = resolveManualCartQty({
    rawInput: '0',
    currentQty: 3,
    tracksStock: true,
    maxAvailableQty: 18,
  });
  assert.deepEqual(zero, { action: 'REMOVE', qty: 0, clampedToStock: false });

  // Empty string on blur -> reverts safely to currentQty
  const blank = resolveManualCartQty({
    rawInput: '',
    currentQty: 4,
    tracksStock: true,
    maxAvailableQty: 18,
  });
  assert.deepEqual(blank, { action: 'REVERT', qty: 4, clampedToStock: false });

  // Non-tracked service item allows large quantities without clamping
  const service = resolveManualCartQty({
    rawInput: '25pcs',
    currentQty: 1,
    tracksStock: false,
    maxAvailableQty: 0,
  });
  assert.deepEqual(service, { action: 'SET', qty: 25, clampedToStock: false });
});

test('upsertCartItemNewestFirst always places the latest added or incremented item at index 0', () => {
  const pA = sampleProducts[0];
  const pB = sampleProducts[1];
  const pC: Product = { ...pA, id: 'p-gula', name: 'Gula Pasir 1kg', sku: 'GUL-1KG' };

  let cart: Array<{ product: Product; qty: number; notes: string }> = [];
  cart = upsertCartItemNewestFirst(cart, pA, 1);
  cart = upsertCartItemNewestFirst(cart, pB, 2);
  cart = upsertCartItemNewestFirst(cart, pC, 1);
  assert.deepEqual(
    cart.map((i) => `${i.product.id}:${i.qty}`),
    ['p-gula:1', 'p-minyak:2', 'p-indomie:1']
  );

  // Re-adding pA moves it back to index 0 with incremented qty
  cart = upsertCartItemNewestFirst(cart, pA, 3);
  assert.deepEqual(
    cart.map((i) => `${i.product.id}:${i.qty}`),
    ['p-indomie:4', 'p-gula:1', 'p-minyak:2']
  );
});

test('describeActiveCamera clearly differentiates rear default vs switched front/secondary camera', () => {
  const rearDefault = describeActiveCamera('camera2 0, facing back', 0, 2);
  assert.deepEqual(rearDefault, { isFront: false, isSwitched: false, shortLabel: 'Belakang' });

  const frontActive = describeActiveCamera('camera2 1, facing front', 1, 2);
  assert.deepEqual(frontActive, { isFront: true, isSwitched: true, shortLabel: 'Depan' });

  const secondRear = describeActiveCamera('Ultra Wide Back Camera', 1, 3);
  assert.deepEqual(secondRear, { isFront: false, isSwitched: true, shortLabel: 'Belakang 2' });

  const singleCam = describeActiveCamera('FaceTime HD Camera', 0, 1);
  assert.deepEqual(singleCam, { isFront: true, isSwitched: false, shortLabel: 'Depan' });
});

test('isCameraPermissionError distinguishes permission denials from hardware errors', () => {
  const notAllowed = Object.assign(new Error('The request is not allowed by the user agent'), {
    name: 'NotAllowedError',
  });
  assert.equal(isCameraPermissionError(notAllowed), true);
  assert.equal(isCameraPermissionError('Permission denied by user'), true);
  assert.equal(isCameraPermissionError({ name: 'SecurityError', message: 'Blocked' }), true);

  // Hardware / constraint failures must NOT be classified as permission denials
  const notFound = Object.assign(new Error('Requested device not found'), {
    name: 'NotFoundError',
  });
  const overconstrained = Object.assign(new Error('Constraint cannot be satisfied'), {
    name: 'OverconstrainedError',
  });
  assert.equal(isCameraPermissionError(notFound), false);
  assert.equal(isCameraPermissionError(overconstrained), false);
  assert.equal(isCameraPermissionError(null), false);
});

test('sortCamerasRearFirst and resolveInitialCameraIndex prioritize rear camera and restore saved lens', () => {
  const sorted = sortCamerasRearFirst([
    { id: 'cam-front', label: 'Front Selfie Camera' },
    { id: 'cam-rear-1', label: 'camera2 0, facing back' },
    { id: 'cam-rear-2', label: 'Ultra Wide Rear Camera' },
  ]);
  assert.deepEqual(
    sorted.map((c) => c.id),
    ['cam-rear-1', 'cam-rear-2', 'cam-front']
  );

  assert.equal(resolveInitialCameraIndex(sorted, 'cam-rear-2'), 1);
  assert.equal(resolveInitialCameraIndex(sorted, 'cam-missing'), 0);
  assert.equal(resolveInitialCameraIndex(sorted, null), 0);
});

test('buildCameraStartTargets starts fresh devices directly with environment facingMode and honors saved or manual lenses', () => {
  // Fresh device (no prior permission / no saved device): direct single environment facingMode first
  const freshTargets = buildCameraStartTargets({
    manualDeviceId: null,
    preferredDeviceId: null,
    availableCameras: [],
  });
  assert.deepEqual(freshTargets, [
    { facingMode: 'environment' },
    { facingMode: 'user' },
  ]);

  // Previously granted device with saved rear camera ID
  const cameras = [
    { id: 'cam-rear', label: 'Back Camera' },
    { id: 'cam-front', label: 'Front Camera' },
  ];
  const savedTargets = buildCameraStartTargets({
    manualDeviceId: null,
    preferredDeviceId: 'cam-rear',
    availableCameras: cameras,
  });
  assert.deepEqual(savedTargets, [
    'cam-rear',
    { facingMode: 'environment' },
    { facingMode: 'user' },
  ]);

  // Stale saved ID not present in enumerated list -> falls back to rear camera index 0
  const staleTargets = buildCameraStartTargets({
    manualDeviceId: null,
    preferredDeviceId: 'old-unplugged-id',
    availableCameras: cameras,
  });
  assert.equal(staleTargets[0], 'cam-rear');

  // Manual camera switch overrides preferredDeviceId
  const manualTargets = buildCameraStartTargets({
    manualDeviceId: 'cam-front',
    preferredDeviceId: 'cam-rear',
    availableCameras: cameras,
  });
  assert.equal(manualTargets[0], 'cam-front');
});

test('classifyCameraBootError returns clear manual browser unlock steps when permission is denied', () => {
  const denied = classifyCameraBootError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
  );
  assert.equal(denied.kind, 'PERMISSION_DENIED');
  assert.ok(denied.steps.length >= 3);
  assert.ok(denied.steps.some((s) => s.toLowerCase().includes('pengaturan') || s.toLowerCase().includes('gembok')));

  const noDevice = classifyCameraBootError(
    Object.assign(new Error('Requested device not found'), { name: 'NotFoundError' }),
  );
  assert.equal(noDevice.kind, 'NO_CAMERA_DEVICE');
  assert.equal(noDevice.steps.length, 0);

  const busy = classifyCameraBootError(
    Object.assign(new Error('Could not start video source'), { name: 'NotReadableError' }),
  );
  assert.equal(busy.kind, 'CAMERA_BUSY');
  assert.ok(busy.summary.toLowerCase().includes('aplikasi'));

  const generic = classifyCameraBootError(new Error('Unknown stream glitch'));
  assert.equal(generic.kind, 'GENERIC_ERROR');
});


