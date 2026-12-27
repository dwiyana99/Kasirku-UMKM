/**
 * KasirAkun UMKM — Web Bluetooth Thermal ESC/POS Printer Service
 * Supports 58mm & 80mm BLE thermal printers commonly used in Indonesia
 * (RPP02N, Eppos, Panda, Xprinter, Iware, Cashino, Blueprint, VSC).
 *
 * Uses safe MTU chunking (<= 180 bytes) with pacing so Android Chrome / Desktop Web Bluetooth
 * prints reliably without dropping characters.
 */

import type { Order, Tenant } from '../../types/domain.ts';
import { buildEscPosReceiptCommands } from './checkout-service.ts';
import { buildKitchenCheckerEscPosBytes } from './kitchen-checker.ts';

/** Standard GATT service UUIDs exposed by Indonesian 58mm/80mm Bluetooth thermal printers */
export const THERMAL_PRINTER_SERVICE_UUIDS: string[] = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
];

export const DEFAULT_BLE_CHUNK_SIZE = 180;

interface MinimalBluetoothCharacteristic {
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValue: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
}

interface MinimalBluetoothService {
  getCharacteristics: () => Promise<MinimalBluetoothCharacteristic[]>;
}

interface MinimalBluetoothServer {
  connected: boolean;
  connect: () => Promise<MinimalBluetoothServer>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<MinimalBluetoothService[]>;
}

interface MinimalBluetoothDevice {
  id: string;
  name?: string;
  gatt?: MinimalBluetoothServer;
}

interface MinimalNavigatorBluetooth {
  requestDevice: (options: {
    acceptAllDevices: boolean;
    optionalServices: string[];
  }) => Promise<MinimalBluetoothDevice>;
}

export interface BluetoothPrinterStatus {
  supported: boolean;
  connected: boolean;
  deviceName: string | null;
}

export interface BluetoothPrintResult {
  ok: boolean;
  deviceName?: string;
  bytesSent: number;
  chunksSent: number;
  message: string;
  fallbackSuggested?: boolean;
}

let activeDevice: MinimalBluetoothDevice | null = null;
let activeCharacteristic: MinimalBluetoothCharacteristic | null = null;

function getNavigatorBluetooth(): MinimalNavigatorBluetooth | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { bluetooth?: MinimalNavigatorBluetooth };
  return nav.bluetooth ?? null;
}

export function isWebBluetoothSupported(): boolean {
  return Boolean(getNavigatorBluetooth());
}

export function getBluetoothPrinterStatus(): BluetoothPrinterStatus {
  const connected = Boolean(activeDevice?.gatt?.connected && activeCharacteristic);
  return {
    supported: isWebBluetoothSupported(),
    connected,
    deviceName: connected ? activeDevice?.name || 'Printer Thermal Bluetooth' : null,
  };
}

/**
 * Pure helper to split ESC/POS bytes into BLE-safe chunks (default 180 bytes).
 */
export function chunkEscPosPayload(
  payload: Uint8Array,
  maxChunkBytes = DEFAULT_BLE_CHUNK_SIZE
): Uint8Array[] {
  const safeSize = Math.max(20, Math.min(512, Math.floor(maxChunkBytes || DEFAULT_BLE_CHUNK_SIZE)));
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < payload.byteLength; offset += safeSize) {
    chunks.push(payload.slice(offset, Math.min(offset + safeSize, payload.byteLength)));
  }
  return chunks;
}

/**
 * Generates a short ESC/POS test print ticket for verifying printer alignment and paper width.
 */
export function buildBluetoothTestPrintCommands(
  tenant: Pick<Tenant, 'name' | 'address' | 'receiptFooter' | 'settings'>,
  paperWidth: '58mm' | '80mm'
): Uint8Array {
  const ESC = 0x1b;
  const GS = 0x1d;
  const lineWidth = paperWidth === '58mm' ? 32 : 48;
  const sep = '-'.repeat(lineWidth) + '\n';
  const nowStr = new Date().toLocaleString('id-ID');
  const waNum = (tenant.settings?.businessWhatsappNumber || '').trim();

  const lines = [
    `${tenant.name.toUpperCase()}\n`,
    tenant.address ? `${tenant.address}\n` : '',
    sep,
    `TES CETAK PRINTER BLUETOOTH\n`,
    `Lebar Kertas : ${paperWidth} (${lineWidth} kolom)\n`,
    `Waktu        : ${nowStr}\n`,
    `Status       : Koneksi ESC/POS Siap\n`,
    sep,
    tenant.receiptFooter ? `${tenant.receiptFooter}\n` : 'Terima kasih!\n',
    waNum ? `WA Toko: ${waNum}\n` : '',
    'KasirAkun UMKM\n\n\n',
  ].join('');

  const encoder = new TextEncoder();
  const body = encoder.encode(lines);
  const init = new Uint8Array([ESC, 0x40]);
  const cut = new Uint8Array([GS, 0x56, 0x41, 0x03]);
  const out = new Uint8Array(init.length + body.length + cut.length);
  out.set(init, 0);
  out.set(body, init.length);
  out.set(cut, init.length + body.length);
  return out;
}

async function resolveWritableCharacteristic(
  device: MinimalBluetoothDevice
): Promise<MinimalBluetoothCharacteristic | null> {
  if (!device.gatt) return null;
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  const services = await server.getPrimaryServices();
  for (const svc of services) {
    try {
      const chars = await svc.getCharacteristics();
      const writable = chars.find(
        (c) => c.properties?.writeWithoutResponse || c.properties?.write
      );
      if (writable) return writable;
    } catch {
      // Try next service
    }
  }
  return null;
}

export async function connectBluetoothThermalPrinter(): Promise<{
  ok: boolean;
  deviceName?: string;
  message: string;
}> {
  const bt = getNavigatorBluetooth();
  if (!bt) {
    return {
      ok: false,
      message:
        'Browser ini belum mendukung Web Bluetooth. Gunakan Chrome di Android/Desktop atau cetak lewat tombol Cetak Struk sistem.',
    };
  }

  try {
    const device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: THERMAL_PRINTER_SERVICE_UUIDS,
    });
    const writable = await resolveWritableCharacteristic(device);
    if (!writable) {
      return {
        ok: false,
        message: `Perangkat "${device.name || 'Bluetooth'}" terhubung, tetapi layanan cetak thermal ESC/POS tidak ditemukan.`,
      };
    }
    activeDevice = device;
    activeCharacteristic = writable;
    const name = device.name || 'Printer Thermal Bluetooth';
    return {
      ok: true,
      deviceName: name,
      message: `Printer "${name}" berhasil terhubung dan siap mencetak.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('user')) {
      return {
        ok: false,
        message: 'Pemilihan printer Bluetooth dibatalkan.',
      };
    }
    return {
      ok: false,
      message:
        'Gagal menghubungkan printer Bluetooth. Pastikan printer menyala, baterai cukup, dan Bluetooth aktif.',
    };
  }
}

export function disconnectBluetoothThermalPrinter(): void {
  try {
    if (activeDevice?.gatt?.connected) {
      activeDevice.gatt.disconnect();
    }
  } catch {
    // Ignore disconnect errors
  } finally {
    activeDevice = null;
    activeCharacteristic = null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function printBytesViaBluetooth(payload: Uint8Array): Promise<BluetoothPrintResult> {
  if (!isWebBluetoothSupported()) {
    return {
      ok: false,
      bytesSent: 0,
      chunksSent: 0,
      fallbackSuggested: true,
      message: `Data ESC/POS (${payload.byteLength} byte) siap. Browser ini belum mendukung Web Bluetooth, gunakan tombol Cetak Struk atau buka di Chrome Android.`,
    };
  }

  if (!activeDevice || !activeCharacteristic || !activeDevice.gatt?.connected) {
    if (activeDevice) {
      try {
        const reconnected = await resolveWritableCharacteristic(activeDevice);
        if (reconnected) {
          activeCharacteristic = reconnected;
        }
      } catch {
        activeDevice = null;
        activeCharacteristic = null;
      }
    }
  }

  if (!activeDevice || !activeCharacteristic) {
    const connectRes = await connectBluetoothThermalPrinter();
    if (!connectRes.ok) {
      return {
        ok: false,
        bytesSent: 0,
        chunksSent: 0,
        fallbackSuggested: true,
        message: connectRes.message,
      };
    }
  }

  const char = activeCharacteristic;
  const deviceName = activeDevice?.name || 'Printer Thermal Bluetooth';
  if (!char) {
    return {
      ok: false,
      bytesSent: 0,
      chunksSent: 0,
      fallbackSuggested: true,
      message: 'Printer Bluetooth belum siap menerima data cetak.',
    };
  }

  const chunks = chunkEscPosPayload(payload, DEFAULT_BLE_CHUNK_SIZE);
  try {
    for (const chunk of chunks) {
      const buf = chunk.slice().buffer;
      if (char.properties.writeWithoutResponse && typeof char.writeValueWithoutResponse === 'function') {
        await char.writeValueWithoutResponse(buf);
      } else {
        await char.writeValue(buf);
      }
      if (chunks.length > 1) {
        await sleep(25);
      }
    }
    return {
      ok: true,
      deviceName,
      bytesSent: payload.byteLength,
      chunksSent: chunks.length,
      message: `Struk berhasil dikirim ke ${deviceName} (${payload.byteLength} byte).`,
    };
  } catch {
    activeCharacteristic = null;
    return {
      ok: false,
      deviceName,
      bytesSent: 0,
      chunksSent: 0,
      fallbackSuggested: true,
      message: `Gagal mengirim struk ke ${deviceName}. Pastikan kertas terpasang dan jarak printer dekat, lalu coba hubungkan ulang.`,
    };
  }
}

export async function printOrderViaBluetooth(
  order: Order,
  tenant: Tenant,
  paperWidthOverride?: '58mm' | '80mm'
): Promise<BluetoothPrintResult> {
  const effectiveTenant: Tenant = paperWidthOverride
    ? {
        ...tenant,
        settings: {
          ...tenant.settings,
          thermalPaperWidth: paperWidthOverride,
        },
      }
    : tenant;
  const bytes = buildEscPosReceiptCommands(order, effectiveTenant);
  return printBytesViaBluetooth(bytes);
}

export interface BarcodeLabelPrintItem {
  name: string;
  priceLabel: string;
  unitLabel: string;
  barcode: string;
  sku?: string;
  mode: 'SHELF_TAG' | 'ITEM_TAG';
  copies?: number;
}

/**
 * Pure ESC/POS builder for thermal barcode / label printers (58mm/label roll).
 * Emits standard Code128 (`GS k 73`) or EAN-13 (`GS k 67`) native printer barcode bytes.
 */
export function buildEscPosBarcodeLabelCommands(
  tenantName: string,
  items: BarcodeLabelPrintItem[]
): Uint8Array {
  const ESC = 0x1b;
  const GS = 0x1d;
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];

  chunks.push(new Uint8Array([ESC, 0x40])); // Initialize printer

  for (const item of items) {
    const copies = Math.max(1, Math.min(50, Math.floor(item.copies ?? 1)));
    const safeBarcode = (item.barcode || item.sku || '0000000000000').replace(/[^\x20-\x7e]/g, '').slice(0, 24);
    const digitsOnly = safeBarcode.replace(/\D/g, '');
    const isEan13 = digitsOnly.length === 13 && digitsOnly === safeBarcode;
    const cleanName = item.name.slice(0, 28);
    const headerLine =
      item.mode === 'SHELF_TAG'
        ? `${tenantName.slice(0, 28).toUpperCase()}\n`
        : '';

    for (let c = 0; c < copies; c += 1) {
      chunks.push(new Uint8Array([ESC, 0x61, 0x01])); // Center align
      if (headerLine) {
        chunks.push(encoder.encode(headerLine));
      }
      chunks.push(new Uint8Array([ESC, 0x45, 0x01])); // Bold ON
      chunks.push(encoder.encode(`${cleanName}\n`));
      chunks.push(encoder.encode(`${item.priceLabel}${item.unitLabel ? ` /${item.unitLabel}` : ''}\n`));
      chunks.push(new Uint8Array([ESC, 0x45, 0x00])); // Bold OFF

      // Barcode configuration: HRI below (GS H 2), height 56 dots (GS h 56), width 2 (GS w 2)
      chunks.push(new Uint8Array([GS, 0x48, 0x02, GS, 0x68, 0x38, GS, 0x77, 0x02]));

      if (isEan13) {
        // GS k 67 12 <12 digits> (printer computes 13th check digit)
        const eanPayload = encoder.encode(digitsOnly.slice(0, 12));
        chunks.push(new Uint8Array([GS, 0x6b, 67, eanPayload.length]));
        chunks.push(eanPayload);
      } else {
        // Code128 subset B: GS k 73 <len> {B <data>
        const codeData = encoder.encode(`{B${safeBarcode}`);
        chunks.push(new Uint8Array([GS, 0x6b, 73, codeData.length]));
        chunks.push(codeData);
      }

      chunks.push(encoder.encode(`\n${item.mode === 'SHELF_TAG' ? '--------------------------------\n' : '\n'}\n`));
    }
  }

  chunks.push(new Uint8Array([GS, 0x56, 0x41, 0x03])); // Partial cut / feed

  const totalLen = chunks.reduce((sum, arr) => sum + arr.byteLength, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const arr of chunks) {
    out.set(arr, offset);
    offset += arr.byteLength;
  }
  return out;
}

/**
 * Attempts direct printing ONLY if a Bluetooth barcode/thermal printer is already connected.
 * If no printer is connected, immediately returns `fallbackSuggested: true` so the caller can
 * automatically fall back to PDF download without blocking the user.
 */
export async function printBarcodeLabelsIfPrinterConnected(
  tenantName: string,
  items: BarcodeLabelPrintItem[]
): Promise<BluetoothPrintResult> {
  const status = getBluetoothPrinterStatus();
  if (!status.connected) {
    return {
      ok: false,
      bytesSent: 0,
      chunksSent: 0,
      fallbackSuggested: true,
      message: 'Printer barcode belum tersambung. Mengalihkan otomatis ke unduh PDF.',
    };
  }
  const bytes = buildEscPosBarcodeLabelCommands(tenantName, items);
  return printBytesViaBluetooth(bytes);
}

/**
 * Sends a price-free Kitchen / Barista Checker ticket to a connected Bluetooth thermal printer.
 */
export async function printKitchenCheckerViaBluetooth(
  order: Order,
  tenant: Pick<Tenant, 'name'>,
  paperWidth: '58mm' | '80mm'
): Promise<BluetoothPrintResult> {
  const bytes = buildKitchenCheckerEscPosBytes(order, tenant, paperWidth);
  return printBytesViaBluetooth(bytes);
}
