/**
 * Universal Barcode & Price Label PDF Generator (A4 Grid)
 * Supports:
 * 1. Label Rak (SHELF_TAG) — 3x7 cards per A4 page (ideal for display shelves & pricing)
 * 2. Tag Tempel Barang (ITEM_TAG) — 4x10 compact adhesive tags per A4 page (ideal to stick on products)
 * 3. Works for BOTH factory barcodes AND auto-generated custom EAN-13 barcodes for non-barcode items.
 */

import { jsPDF } from 'jspdf';
import Decimal from 'decimal.js';
import {
  computePricePer100Gram,
  encodeEan13Modules,
  generateShelfPluBarcode,
} from '../pos/weight-scale-barcode-engine.ts';
import { isWeightDecimalUnit } from '../pos/barcode-scanner-engine.ts';
import type { Category, Product } from '../../types/domain.ts';

export type BarcodeLabelMode = 'SHELF_TAG' | 'ITEM_TAG';

export interface ResolvedItemBarcode {
  code: string;
  plu: string;
  isCustomGenerated: boolean;
  isEan13: boolean;
}

function formatRpLabel(value: string): string {
  const num = new Decimal(value || '0').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const formatted = num.abs().toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp${formatted}`;
}

function computeDeterministicNumericSeed(seedText: string): number {
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = (hash * 31 + seedText.charCodeAt(i)) % 90000;
  }
  return 10000 + Math.abs(hash);
}

/**
 * Resolves a scannable barcode for ANY product:
 * - Uses factory/existing barcode if present.
 * - Generates a deterministic internal custom EAN-13 barcode (prefix 21 + 5-digit PLU) if product has no barcode.
 */
export function resolveUniversalItemBarcode(
  product: Pick<Product, 'id' | 'sku' | 'barcodeQr' | 'pluCode'>,
  fallbackIndex = 0
): ResolvedItemBarcode {
  const rawExisting = (product.barcodeQr || '').trim();
  const cleanPluDigits = (product.pluCode || '').replace(/\D/g, '');

  if (rawExisting.length >= 6) {
    const digitsOnly = rawExisting.replace(/\D/g, '');
    const isEan13 = digitsOnly.length === 13 && digitsOnly === rawExisting;
    const plu =
      cleanPluDigits ||
      (digitsOnly.length >= 5 ? digitsOnly.slice(-5) : String(101 + fallbackIndex));
    return {
      code: rawExisting,
      plu,
      isCustomGenerated: false,
      isEan13,
    };
  }

  const plu =
    cleanPluDigits ||
    String(computeDeterministicNumericSeed(product.sku || product.id || String(fallbackIndex))).slice(
      0,
      5
    );
  const generatedEan13 = generateShelfPluBarcode(plu, '21');
  return {
    code: generatedEan13,
    plu,
    isCustomGenerated: true,
    isEan13: true,
  };
}

function drawVectorBarcode(
  doc: jsPDF,
  code: string,
  x: number,
  y: number,
  width: number,
  height: number
) {
  const modules = encodeEan13Modules(code);
  doc.setFillColor(28, 25, 23);

  if (modules) {
    const quietZone = 2;
    const usableW = Math.max(8, width - quietZone * 2);
    const modW = usableW / modules.length;
    for (let i = 0; i < modules.length; i += 1) {
      if (modules[i] === '1') {
        doc.rect(x + quietZone + i * modW, y, modW * 1.02, height, 'F');
      }
    }
    return;
  }

  // Deterministic Code-style bar pattern for non-EAN13 alphanumeric SKUs/barcodes
  const safeCode = (code || '000000').toUpperCase();
  const totalBars = 42;
  const barUnit = width / (totalBars * 1.45);
  let cursor = x;
  for (let i = 0; i < totalBars; i += 1) {
    const ch = safeCode.charCodeAt(i % safeCode.length);
    const isThick = (ch + i * 7) % 3 === 0;
    const drawBar = (ch + i * 3) % 2 === 0 || i < 2 || i >= totalBars - 2;
    const barW = isThick ? barUnit * 1.35 : barUnit * 0.85;
    if (drawBar && cursor + barW <= x + width) {
      doc.rect(cursor, y, barW, height, 'F');
    }
    cursor += barUnit * 1.45;
  }
}

export function downloadBarcodeLabelsPdf(params: {
  tenantName: string;
  products: Product[];
  categories?: Category[];
  mode?: BarcodeLabelMode;
  copiesPerItem?: number;
}): string | null {
  const {
    tenantName,
    products,
    categories = [],
    mode = 'SHELF_TAG',
    copiesPerItem = 1,
  } = params;

  const activeProducts = products.filter(
    (p) => p.isAvailable && p.itemType !== 'RAW_MATERIAL'
  );
  if (activeProducts.length === 0) return null;

  const copies = Math.max(1, Math.min(40, Math.floor(copiesPerItem || 1)));
  const expanded: Array<{ product: Product; originalIndex: number }> = [];
  activeProducts.forEach((product, originalIndex) => {
    for (let c = 0; c < copies; c += 1) {
      expanded.push({ product, originalIndex });
    }
  });

  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const marginX = 10;
  const marginY = 14;

  const isShelf = mode === 'SHELF_TAG';
  const cols = isShelf ? 3 : 4;
  const rowsPerPage = isShelf ? 7 : 10;
  const gapX = isShelf ? 4 : 3;
  const gapY = isShelf ? 4 : 2.5;
  const cardW = (pageWidth - marginX * 2 - gapX * (cols - 1)) / cols;
  const cardH = isShelf ? 35 : 24.5;

  const modeLabel = isShelf ? 'Label Harga Rak' : 'Tag Tempel Barang';

  const renderPageHeader = (pageNum: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(87, 83, 78);
    doc.text(`${tenantName}  |  ${modeLabel}`, marginX, 9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Hal ${pageNum}`, pageWidth - marginX, 9, { align: 'right' });
  };

  let pageNum = 1;
  renderPageHeader(pageNum);

  expanded.forEach(({ product, originalIndex }, idx) => {
    const posInPage = idx % (cols * rowsPerPage);
    if (idx > 0 && posInPage === 0) {
      doc.addPage();
      pageNum += 1;
      renderPageHeader(pageNum);
    }

    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    const resolved = resolveUniversalItemBarcode(product, originalIndex);

    doc.setDrawColor(214, 211, 209);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, cardH, 1.5, 1.5, 'S');

    if (isShelf) {
      doc.setFillColor(5, 150, 105);
      doc.rect(x, y, cardW, 2.2, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(28, 25, 23);
      const titleLines = doc.splitTextToSize(product.name, cardW - 6).slice(0, 2);
      doc.text(titleLines, x + 3, y + 6.8);

      const catLabel = (product.categoryId && catMap.get(product.categoryId)) || 'Produk';
      const isWeighted = isWeightDecimalUnit(product.unit);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(120, 113, 108);
      doc.text(
        `${catLabel} · /${product.unit}${resolved.isCustomGenerated ? ' · Custom' : ''}`,
        x + 3,
        y + 13.8
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(5, 150, 105);
      doc.text(formatRpLabel(product.sellingPrice), x + 3, y + 20.8);

      if (isWeighted && product.unit.toLowerCase() === 'kg') {
        const per100g = computePricePer100Gram(product.sellingPrice);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(87, 83, 78);
        doc.text(`${formatRpLabel(per100g)}/100g`, x + cardW - 3, y + 20.8, { align: 'right' });
      }

      drawVectorBarcode(doc, resolved.code, x + 3, y + 22.8, cardW - 6, 7.2);
      doc.setFont('courier', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(41, 37, 36);
      doc.text(resolved.code, x + cardW / 2, y + 32.8, { align: 'center' });
    } else {
      // Compact Item Tag (Tag Tempel Barang)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(28, 25, 23);
      const nameLine = doc.splitTextToSize(product.name, cardW - 4)[0] || product.name;
      doc.text(nameLine, x + 2, y + 4.4);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(5, 150, 105);
      doc.text(`${formatRpLabel(product.sellingPrice)}/${product.unit}`, x + 2, y + 9.2);

      drawVectorBarcode(doc, resolved.code, x + 2, y + 11, cardW - 4, 8.6);

      doc.setFont('courier', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(41, 37, 36);
      doc.text(resolved.code, x + cardW / 2, y + 22.5, { align: 'center' });
    }
  });

  const slug = tenantName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28) || 'toko';
  const prefix = isShelf ? 'label-rak' : 'tag-barang';
  const filename = `${prefix}-${slug}.pdf`;
  doc.save(filename);
  return filename;
}

/**
 * Backward-compatible alias for existing callers expecting shelf labels PDF.
 */
export function downloadShelfLabelsPdf(params: {
  tenantName: string;
  products: Product[];
  categories?: Category[];
}): string | null {
  return downloadBarcodeLabelsPdf({
    ...params,
    mode: 'SHELF_TAG',
  });
}
