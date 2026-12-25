import Decimal from 'decimal.js';
import type { Product } from '../../types/domain.ts';
import { isWeightDecimalUnit, matchProductByBarcode, normalizeBarcodeCode } from './barcode-scanner-engine.ts';

/**
 * GS1 Variable-Measure EAN-13 Prefixes commonly configured on Indonesian retail weighing scales
 * (DIGI SM-100/SM-120, CAS CL5200, Rongta RLS1000, Mettler Toledo bCom):
 * Format: PP (2 digits) + XXXXX (5-digit PLU) + WWWWW (5-digit weight in grams) + C (EAN-13 check digit)
 */
export const WEIGHT_SCALE_EAN13_PREFIXES = new Set(['20', '22', '28', '29']);

export interface ParsedScaleBarcode {
  rawCode: string;
  prefix: string;
  pluRaw: string;
  pluNormalized: string;
  weightGrams: number;
  weightKg: number;
  checksumValid: boolean;
}

export interface ParsedPluWeightShorthand {
  pluOrCode: string;
  weightGrams: number;
  weightKg: number;
}

export type PosBarcodeResolution =
  | {
      kind: 'SCALE_BARCODE_AUTO_WEIGHT';
      product: Product;
      weightKg: number;
      weightGrams: number;
      pluCode: string;
      rawCode: string;
    }
  | {
      kind: 'SHELF_BARCODE_NEEDS_WEIGHT';
      product: Product;
      rawCode: string;
    }
  | {
      kind: 'STANDARD_PRODUCT';
      product: Product;
      rawCode: string;
    }
  | {
      kind: 'SCALE_PLU_NOT_FOUND';
      pluCode: string;
      weightKg: number;
      weightGrams: number;
      rawCode: string;
    }
  | {
      kind: 'NOT_FOUND';
      rawCode: string;
    };

export function normalizePluCode(raw?: string | null): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+/, '') || '0';
}

export function padPlu5(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(-5);
  return digits.padStart(5, '0');
}

/**
 * Computes standard GS1 EAN-13 check digit for a 12-digit payload.
 */
export function computeEan13CheckDigit(payload12: string): string {
  const digits = payload12.replace(/\D/g, '');
  if (digits.length !== 12) {
    throw new Error('EAN-13 payload must be exactly 12 digits.');
  }
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const d = Number(digits[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const mod = sum % 10;
  return String((10 - mod) % 10);
}

export function isValidEan13Checksum(code13: string): boolean {
  const digits = code13.replace(/\D/g, '');
  if (digits.length !== 13) return false;
  return computeEan13CheckDigit(digits.slice(0, 12)) === digits[12];
}

/**
 * Generates a valid 13-digit EAN-13 weighing-scale barcode embedding PLU + weight in grams.
 * Example: PLU 101 + 650g (prefix '20') -> "2000101006506"
 */
export function generateScaleWeightBarcode(
  pluCode: string,
  weightGrams: number,
  prefix: '20' | '22' | '28' | '29' = '20'
): string {
  const safeGrams = Math.max(1, Math.min(99999, Math.round(weightGrams)));
  const plu5 = padPlu5(pluCode);
  const weight5 = String(safeGrams).padStart(5, '0');
  const body12 = `${prefix}${plu5}${weight5}`;
  return `${body12}${computeEan13CheckDigit(body12)}`;
}

/**
 * Generates a valid 13-digit EAN-13 shelf/rack barcode for a product PLU (weight field = 00000).
 * Scanning this rack barcode at POS identifies the fruit/vegetable and prompts the cashier for scale weight.
 */
export function generateShelfPluBarcode(pluCode: string, prefix: '21' | '25' = '21'): string {
  const plu5 = padPlu5(pluCode);
  const body12 = `${prefix}${plu5}00000`;
  return `${body12}${computeEan13CheckDigit(body12)}`;
}

/**
 * Parses a 13-digit EAN-13 barcode printed by a weighing scale (prefix 20/22/28/29).
 * Returns null if the code is not a weight-embedded scale barcode (e.g., normal 899... factory barcode).
 */
export function parseScaleWeightBarcode(rawCode: string): ParsedScaleBarcode | null {
  const clean = normalizeBarcodeCode(rawCode);
  if (!/^\d{13}$/.test(clean)) return null;
  const prefix = clean.slice(0, 2);
  if (!WEIGHT_SCALE_EAN13_PREFIXES.has(prefix)) return null;

  const pluRaw = clean.slice(2, 7);
  const weightRaw = clean.slice(7, 12);
  const weightGrams = parseInt(weightRaw, 10);
  if (!Number.isFinite(weightGrams) || weightGrams <= 0) return null;

  const weightKg = Number(
    new Decimal(weightGrams).div(1000).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toString()
  );

  return {
    rawCode: clean,
    prefix,
    pluRaw,
    pluNormalized: normalizePluCode(pluRaw),
    weightGrams,
    weightKg,
    checksumValid: isValidEan13Checksum(clean),
  };
}

/**
 * Parses fast cashier keyboard shorthand for PLU/SKU + weight:
 * - "101*650"   -> PLU 101, 650 gram (0.65 kg) when >= 20 and integer
 * - "101*650g"  -> PLU 101, 650 gram (0.65 kg)
 * - "101*0.65"  -> PLU 101, 0.65 kg (650 gram)
 * - "101*1,25kg"-> PLU 101, 1.25 kg (1250 gram)
 */
export function parsePluWeightShorthand(rawInput: string): ParsedPluWeightShorthand | null {
  const clean = normalizeBarcodeCode(rawInput);
  const match = clean.match(/^([A-Za-z0-9-]+)\s*[*xX]\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gr|gram)?$/i);
  if (!match) return null;

  const [, codePart, numPart, unitPart] = match;
  const numVal = Number(numPart.replace(',', '.'));
  if (!Number.isFinite(numVal) || numVal <= 0) return null;

  const unitLower = (unitPart || '').toLowerCase();
  let weightKgDec: Decimal;
  if (unitLower === 'g' || unitLower === 'gr' || unitLower === 'gram') {
    weightKgDec = new Decimal(numVal).div(1000);
  } else if (unitLower === 'kg') {
    weightKgDec = new Decimal(numVal);
  } else {
    // Heuristic: integer >= 20 without decimal point is grams (e.g. 250, 500, 650); otherwise kg (e.g. 0.5, 1.25, 2)
    const hasDecimal = numPart.includes('.') || numPart.includes(',');
    weightKgDec = !hasDecimal && numVal >= 20 ? new Decimal(numVal).div(1000) : new Decimal(numVal);
  }

  const weightGrams = Math.max(1, weightKgDec.times(1000).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber());
  const weightKg = Number(weightKgDec.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toString());

  return {
    pluOrCode: codePart.trim(),
    weightGrams,
    weightKg,
  };
}

/**
 * Matches a product by PLU code (exact or normalized without leading zeros), shelf PLU barcode, or SKU.
 */
export function matchProductByPlu(products: Product[], rawPlu: string): Product | null {
  const normPlu = normalizePluCode(rawPlu);
  if (!normPlu) return null;

  // 1. Direct pluCode match
  const byPluField = products.find((p) => normalizePluCode(p.pluCode) === normPlu);
  if (byPluField) return byPluField;

  // 2. Match customAttributes.pluCode
  const byCustomAttr = products.find((p) => {
    const attrPlu = p.customAttributes?.pluCode;
    return typeof attrPlu === 'string' || typeof attrPlu === 'number'
      ? normalizePluCode(String(attrPlu)) === normPlu
      : false;
  });
  if (byCustomAttr) return byCustomAttr;

  // 3. Match shelf barcode embedded PLU (21XXXXX00000C or 25XXXXX00000C)
  const byShelfBarcode = products.find((p) => {
    const bc = normalizeBarcodeCode(p.barcodeQr);
    if (/^(21|25)\d{11}$/.test(bc)) {
      return normalizePluCode(bc.slice(2, 7)) === normPlu;
    }
    return false;
  });
  if (byShelfBarcode) return byShelfBarcode;

  // 4. Match trailing numeric digits of SKU if exact match (e.g. BUAH-101 -> 101)
  const bySkuSuffix = products.find((p) => {
    const suffix = p.sku.match(/(\d+)$/)?.[1];
    return suffix ? normalizePluCode(suffix) === normPlu : false;
  });
  if (bySkuSuffix) return bySkuSuffix;

  // 5. Fallback deterministic PLU (101 + index) matching ShelfBarcodeLabelModal when a legacy/new item has no explicit pluCode yet
  const fallbackIdx = Number(normPlu) - 101;
  if (
    Number.isInteger(fallbackIdx) &&
    fallbackIdx >= 0 &&
    fallbackIdx < products.length &&
    !products[fallbackIdx].pluCode?.trim()
  ) {
    return products[fallbackIdx];
  }

  return null;
}

/**
 * Resolves any scanned barcode or keyboard entry at POS:
 * 1. Scale-printed EAN-13 barcode (20/22/28/29 + PLU + grams) -> SCALE_BARCODE_AUTO_WEIGHT
 * 2. Quick keyboard PLU*weight (e.g. "101*650" or "101*0.75") -> SCALE_BARCODE_AUTO_WEIGHT
 * 3. Shelf/Rack PLU barcode or standard barcode on a weight-unit item (when promptWeightForShelfItems=true)
 *    -> SHELF_BARCODE_NEEDS_WEIGHT (opens cashier scale weight prompt!)
 * 4. Standard barcode / SKU (e.g. factory nugget/sauce or per-pack item) -> STANDARD_PRODUCT
 */
export function resolvePosBarcodeInput(params: {
  products: Product[];
  rawCode: string;
  promptWeightForShelfItems?: boolean;
}): PosBarcodeResolution {
  const { products, rawCode, promptWeightForShelfItems = false } = params;
  const clean = normalizeBarcodeCode(rawCode);
  if (!clean) return { kind: 'NOT_FOUND', rawCode: clean };

  // 1. Check scale-printed EAN-13 barcode (embedded weight in grams)
  const scaleParsed = parseScaleWeightBarcode(clean);
  if (scaleParsed) {
    const matched = matchProductByPlu(products, scaleParsed.pluNormalized);
    if (matched) {
      return {
        kind: 'SCALE_BARCODE_AUTO_WEIGHT',
        product: matched,
        weightKg: scaleParsed.weightKg,
        weightGrams: scaleParsed.weightGrams,
        pluCode: matched.pluCode || scaleParsed.pluNormalized,
        rawCode: clean,
      };
    }
    return {
      kind: 'SCALE_PLU_NOT_FOUND',
      pluCode: scaleParsed.pluNormalized,
      weightKg: scaleParsed.weightKg,
      weightGrams: scaleParsed.weightGrams,
      rawCode: clean,
    };
  }

  // 2. Check quick keyboard PLU*weight shorthand (e.g. 101*650 or 101*1.25)
  const shorthand = parsePluWeightShorthand(clean);
  if (shorthand) {
    const matched =
      matchProductByPlu(products, shorthand.pluOrCode) ??
      matchProductByBarcode(products, shorthand.pluOrCode);
    if (matched) {
      return {
        kind: 'SCALE_BARCODE_AUTO_WEIGHT',
        product: matched,
        weightKg: shorthand.weightKg,
        weightGrams: shorthand.weightGrams,
        pluCode: matched.pluCode || shorthand.pluOrCode,
        rawCode: clean,
      };
    }
  }

  // 3. Check standard barcode / SKU / shelf barcode / PLU direct lookup
  let matched = matchProductByBarcode(products, clean);
  if (!matched && /^(21|25)\d{11}$/.test(clean)) {
    matched = matchProductByPlu(products, clean.slice(2, 7));
  }
  if (!matched && /^\d{1,5}$/.test(clean)) {
    matched = matchProductByPlu(products, clean);
  }

  if (!matched) {
    return { kind: 'NOT_FOUND', rawCode: clean };
  }

  if (promptWeightForShelfItems && isWeightDecimalUnit(matched.unit)) {
    return {
      kind: 'SHELF_BARCODE_NEEDS_WEIGHT',
      product: matched,
      rawCode: clean,
    };
  }

  return {
    kind: 'STANDARD_PRODUCT',
    product: matched,
    rawCode: clean,
  };
}

/**
 * Computes exact Rupiah price per 100 gram (1 ons) for a per-kg product using Decimal.js.
 */
export function computePricePer100Gram(pricePerKg: Decimal.Value): string {
  const perKg = new Decimal(pricePerKg || '0');
  if (perKg.lte(0)) return '0';
  return perKg.div(10).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString();
}

/**
 * Computes exact subtotal for a weight in grams or kilograms using Decimal.js.
 */
export function computeWeightedSubtotal(params: {
  pricePerKg: Decimal.Value;
  weightValue: Decimal.Value;
  inputUnit: 'gram' | 'kg';
}): { weightKg: number; weightGrams: number; subtotalRp: string } {
  const price = new Decimal(params.pricePerKg || '0');
  const raw = new Decimal(params.weightValue || '0');
  if (raw.lte(0)) {
    return { weightKg: 0, weightGrams: 0, subtotalRp: '0' };
  }
  const weightKgDec = params.inputUnit === 'gram' ? raw.div(1000) : raw;
  const weightGrams = weightKgDec.times(1000).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  const weightKg = Number(weightKgDec.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toString());
  const subtotalRp = price.times(weightKgDec).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString();
  return { weightKg, weightGrams, subtotalRp };
}

/**
 * Pure EAN-13 bit-pattern encoder (95 modules) for rendering genuine, scannable SVG barcodes
 * on Shelf Price Tags & Scale Weight Stickers with zero external runtime libraries.
 */
const EAN13_L_CODES = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];
const EAN13_G_CODES = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];
const EAN13_R_CODES = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];
const EAN13_PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

export function encodeEan13Modules(rawCode: string): string | null {
  const digits = rawCode.replace(/\D/g, '');
  if (digits.length !== 13) return null;
  const firstDigit = Number(digits[0]);
  const parity = EAN13_PARITY[firstDigit];
  if (!parity) return null;

  let bits = '101'; // Left guard
  for (let i = 1; i <= 6; i += 1) {
    const d = Number(digits[i]);
    bits += parity[i - 1] === 'L' ? EAN13_L_CODES[d] : EAN13_G_CODES[d];
  }
  bits += '01010'; // Center guard
  for (let i = 7; i <= 12; i += 1) {
    const d = Number(digits[i]);
    bits += EAN13_R_CODES[d];
  }
  bits += '101'; // Right guard
  return bits; // Exactly 95 binary modules
}
