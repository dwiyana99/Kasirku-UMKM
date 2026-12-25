/**
 * Real Excel (.xlsx / .xls / .csv) Catalog Template Builder & Parser via SheetJS (xlsx).
 * Allows Indonesian UMKM owners to download a clean .xlsx template, edit in Microsoft Excel /
 * Google Sheets / WPS Office, preview validated rows, and bulk-import into Catalog.
 */
import * as XLSX from 'xlsx';
import Decimal from 'decimal.js';

export interface ParsedExcelCatalogRow {
  rowNumber: number;
  sku: string;
  barcodeQr: string;
  name: string;
  categoryName: string;
  unit: string;
  costPriceAvg: string;
  sellingPrice: string;
  stockQty: string;
  minStockAlert: string;
  expiryDate?: string;
}

export interface CatalogImportRowError {
  rowNumber: number;
  name: string;
  reason: string;
}

export interface ExcelCatalogParseResult {
  validRows: ParsedExcelCatalogRow[];
  errorRows: CatalogImportRowError[];
  totalRowsRead: number;
}

const TEMPLATE_HEADERS = [
  'SKU',
  'Barcode',
  'Nama Barang',
  'Kategori',
  'Satuan',
  'Harga Modal',
  'Harga Jual',
  'Stok',
  'Stok Minimum',
  'Tanggal Kedaluwarsa (YYYY-MM-DD)',
];

const TEMPLATE_EXAMPLES: Array<Array<string | number>> = [
  ['BRG-001', '8991002101234', 'Beras Premium 5kg', 'Sembako', 'karung', 68000, 78000, 20, 5, ''],
  ['BRG-002', '8992761111015', 'Minyak Goreng 2L', 'Sembako', 'pouch', 33000, 38500, 35, 10, '2027-06-30'],
  ['BRG-003', '', 'Kopi Susu Gula Aren', 'Minuman', 'cup', 9500, 18000, 50, 10, ''],
];

export function buildCatalogXlsxTemplateBytes(): Uint8Array {
  const wb = XLSX.utils.book_new();
  const wsData = [TEMPLATE_HEADERS, ...TEMPLATE_EXAMPLES];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 18 },
    { wch: 28 },
    { wch: 16 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
    { wch: 13 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Template Katalog');

  const guideWs = XLSX.utils.aoa_to_sheet([
    ['Panduan Pengisian Template Katalog KasirAkun UMKM'],
    ['1. Wajib diisi: Nama Barang dan Harga Jual (> 0).'],
    ['2. SKU & Barcode boleh dikosongkan jika belum ada (SKU dibuat otomatis).'],
    ['3. Harga Modal, Harga Jual, Stok cukup tulis angka biasa tanpa "Rp" atau titik ribuan.'],
    ['4. Tanggal Kedaluwarsa bersifat opsional, format YYYY-MM-DD (contoh: 2027-06-30).'],
    ['5. Hapus 3 baris contoh di sheet "Template Katalog" lalu isi barang usaha Anda.'],
  ]);
  guideWs['!cols'] = [{ wch: 76 }];
  XLSX.utils.book_append_sheet(wb, guideWs, 'Panduan');

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

export function downloadCatalogXlsxTemplate(): string {
  const filename = 'template-katalog-kasirakun.xlsx';
  if (typeof window === 'undefined' || typeof document === 'undefined') return filename;
  const bytes = buildCatalogXlsxTemplateBytes();
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  return filename;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseNumericField(raw: unknown): Decimal | null {
  if (raw === null || raw === undefined || raw === '') return new Decimal(0);
  if (typeof raw === 'number' && Number.isFinite(raw)) return new Decimal(raw);
  const cleaned = String(raw)
    .replace(/rp/gi, '')
    .replace(/\s+/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  try {
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

function parseOptionalDateIso(raw: unknown): string | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  if (typeof raw === 'number' && raw > 25569) {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const dt = new Date(utcDays * 86_400_000);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return undefined;
}

export function parseCatalogSpreadsheetBuffer(buffer: ArrayBuffer | Uint8Array): ExcelCatalogParseResult {
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    return { validRows: [], errorRows: [], totalRowsRead: 0 };
  }
  const sheet = wb.Sheets[firstSheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const validRows: ParsedExcelCatalogRow[] = [];
  const errorRows: CatalogImportRowError[] = [];

  rawObjects.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // 1-indexed with header on row 1
    const lookup = new Map<string, unknown>();
    for (const [k, v] of Object.entries(rawRow)) {
      lookup.set(normalizeHeaderKey(k), v);
    }

    const getVal = (...keys: string[]): unknown => {
      for (const key of keys) {
        for (const [normKey, v] of lookup.entries()) {
          if (normKey === key || normKey.includes(key)) {
            if (v !== '' && v !== undefined && v !== null) return v;
          }
        }
      }
      return '';
    };

    const name = String(getVal('nama barang', 'nama produk', 'nama', 'product name', 'item')).trim();
    const skuRaw = String(getVal('sku', 'kode barang', 'kode')).trim();
    const barcodeQr = String(getVal('barcode', 'ean', 'plu')).trim();
    const categoryName = String(getVal('kategori', 'category')).trim() || 'Umum';
    const unit = String(getVal('satuan', 'unit')).trim() || 'pcs';

    const sellDec = parseNumericField(getVal('harga jual', 'selling price', 'harga'));
    const costDec = parseNumericField(getVal('harga modal', 'hpp', 'cost', 'modal'));
    const stockDec = parseNumericField(getVal('stok', 'stock', 'qty'));
    const minStockDec = parseNumericField(getVal('stok minimum', 'min stock', 'minimum'));
    const expiryDate = parseOptionalDateIso(getVal('kedaluwarsa', 'expired', 'expiry'));

    if (!name && !skuRaw && (!sellDec || sellDec.lte(0))) {
      // Blank trailing row
      return;
    }

    if (!name) {
      errorRows.push({ rowNumber, name: skuRaw || '(Kosong)', reason: 'Nama barang wajib diisi.' });
      return;
    }
    if (!sellDec || sellDec.lte(0)) {
      errorRows.push({ rowNumber, name, reason: 'Harga jual harus berupa angka lebih dari 0.' });
      return;
    }
    if (!costDec || costDec.lt(0)) {
      errorRows.push({ rowNumber, name, reason: 'Harga modal tidak valid (tidak boleh negatif).' });
      return;
    }
    if (!stockDec || stockDec.lt(0)) {
      errorRows.push({ rowNumber, name, reason: 'Stok tidak valid (tidak boleh negatif).' });
      return;
    }

    const autoSku =
      skuRaw ||
      `SKU-${name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '')
        .slice(0, 6)}-${String(rowNumber).padStart(3, '0')}`;

    validRows.push({
      rowNumber,
      sku: autoSku,
      barcodeQr,
      name,
      categoryName,
      unit,
      costPriceAvg: costDec.toFixed(4),
      sellingPrice: sellDec.toFixed(4),
      stockQty: stockDec.toFixed(4),
      minStockAlert: (minStockDec && minStockDec.gte(0) ? minStockDec : new Decimal(5)).toFixed(4),
      expiryDate,
    });
  });

  return {
    validRows,
    errorRows,
    totalRowsRead: validRows.length + errorRows.length,
  };
}
