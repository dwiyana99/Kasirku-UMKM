/**
 * KasirAkun UMKM — Deterministic Factory Barcode Lookup & Taxonomy Auto-Mapper (0 AI Tokens)
 *
 * Tier 0: Duplicate check inside active workspace inventory
 * Tier 1: Built-in verified Indonesian FMCG EAN-13/UPC-A registry + user-learned store dictionary
 * Tier 2: Live backend proxy (`GET /api/barcode/lookup/:code`) backed by Open Food Facts
 */

import type { Product, TenantWorkspaceData } from '../../types/domain.ts';
import {
  matchProductByBarcode,
  normalizeBarcodeCode,
} from '../pos/barcode-scanner-engine.ts';
import {
  findMatchingPresetGroup,
  getBrandsForSelection,
  getEffectiveTaxonomy,
  getProductTypesForCategory,
  getSizesForSelection,
  getUnitsForSelection,
} from './taxonomy-presets.ts';

export type BarcodeLookupSource =
  | 'STORE_EXISTING'
  | 'MASTER_CATALOG_DB'
  | 'VERIFIED_ID_REGISTRY'
  | 'LEARNED_STORE_CACHE'
  | 'OPEN_FOOD_FACTS'
  | 'NONE';

export interface BarcodeTaxonomyHint {
  barcode: string;
  name: string;
  categoryName: string;
  productType: string;
  brand: string;
  sizeLabel: string;
  unit: string;
  isTaxExempt: boolean;
  source: Exclude<BarcodeLookupSource, 'STORE_EXISTING' | 'NONE'>;
}

export interface RemoteBarcodeApiProduct {
  code: string;
  productName: string;
  brands: string;
  quantity: string;
  categoriesTags: string[];
}

export interface RemoteBarcodeApiResponse {
  found: boolean;
  barcode: string;
  source: 'OPEN_FOOD_FACTS' | 'NONE';
  product?: RemoteBarcodeApiProduct;
}

export interface ResolvedBarcodeAutofill {
  found: boolean;
  barcode: string;
  source: BarcodeLookupSource;
  existingStoreProduct?: Product | null;
  categoryId?: string;
  categoryName?: string;
  productType?: string;
  brand?: string;
  sizeLabel?: string;
  unit?: string;
  name?: string;
  isTaxExempt?: boolean;
}

const LEARNED_BARCODE_STORAGE_KEY = 'kasirakun_learned_barcodes_v1';

interface VerifiedBarcodeEntry {
  barcode: string;
  name: string;
  categoryName: string;
  productType: string;
  brand: string;
  sizeLabel: string;
  unit: string;
  isTaxExempt?: boolean;
}

/**
 * Verified Indonesian EAN-13 / UPC-A factory barcodes (checked directly against official GS1 / Open Food Facts).
 * Never fabricate random codes; unknown barcodes fall through to Tier 2 live lookup or manual entry.
 */
export const VERIFIED_INDONESIA_BARCODES: VerifiedBarcodeEntry[] = [
  {
    barcode: '0089686010947',
    name: 'Indomie Mi Goreng Original 85 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Indomie',
    sizeLabel: '85 gram',
    unit: 'pcs',
  },
  {
    barcode: '0089686170795',
    name: 'Indomie Mi Goreng Paket 5 (425 gram)',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Indomie',
    sizeLabel: '425 gram',
    unit: 'pack',
  },
  {
    barcode: '8994963002824',
    name: 'Indomie Rasa Ayam 70 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Indomie',
    sizeLabel: '70 gram',
    unit: 'pcs',
  },
  {
    barcode: '8998866200301',
    name: 'Mie Sedaap Goreng 90 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Mie Sedaap',
    sizeLabel: '90 gram',
    unit: 'pcs',
  },
  {
    barcode: '8992696404441',
    name: 'Bear Brand Susu Steril 189 ml',
    categoryName: 'Kopi, Teh & Susu',
    productType: 'Susu UHT & Steril',
    brand: 'Bear Brand',
    sizeLabel: '189 ml',
    unit: 'kaleng',
  },
  {
    barcode: '8998009010613',
    name: 'Ultra Milk Full Cream 1 liter',
    categoryName: 'Kopi, Teh & Susu',
    productType: 'Susu UHT & Steril',
    brand: 'Ultra Milk',
    sizeLabel: '1 liter',
    unit: 'kotak',
  },
  {
    barcode: '8997240600041',
    name: 'Oatside Oat Milk Barista 1 liter',
    categoryName: 'Kopi, Teh & Susu',
    productType: 'Susu UHT & Steril',
    brand: 'Oatside',
    sizeLabel: '1 liter',
    unit: 'kotak',
  },
  {
    barcode: '8996001600269',
    name: 'Le Minerale Air Mineral 600 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Le Minerale',
    sizeLabel: '600 ml',
    unit: 'botol',
  },
  {
    barcode: '8996001600375',
    name: 'Le Minerale Air Mineral 330 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Le Minerale',
    sizeLabel: '330 ml',
    unit: 'botol',
  },
  {
    barcode: '8996001600399',
    name: 'Le Minerale Air Mineral 1.5 liter',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Le Minerale',
    sizeLabel: '1.5 liter',
    unit: 'botol',
  },
  {
    barcode: '8886008101053',
    name: 'Aqua Air Mineral 600 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Aqua',
    sizeLabel: '600 ml',
    unit: 'botol',
  },
  {
    barcode: '8886008101091',
    name: 'Aqua Air Mineral 1.5 liter',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Aqua',
    sizeLabel: '1.5 liter',
    unit: 'botol',
  },
  {
    barcode: '8996129809131',
    name: 'Cleo Air Murni 220 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Cleo',
    sizeLabel: '220 ml (Gelas)',
    unit: 'gelas',
  },
  {
    barcode: '8998866632287',
    name: 'Aquviva Air Mineral 600 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Aquviva',
    sizeLabel: '600 ml',
    unit: 'botol',
  },
  {
    barcode: '8996001600146',
    name: 'Teh Pucuk Harum Jasmine 350 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Teh Pucuk Harum',
    sizeLabel: '350 ml',
    unit: 'botol',
  },
  {
    barcode: '8996006858030',
    name: 'Teh Botol Sosro Less Sugar 450 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Teh Botol Sosro',
    sizeLabel: '450 ml',
    unit: 'botol',
  },
  {
    barcode: '8997035563414',
    name: 'Pocari Sweat 500 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Minuman Isotonik & Energi',
    brand: 'Pocari Sweat',
    sizeLabel: '500 ml',
    unit: 'botol',
  },
  {
    barcode: '8997035563544',
    name: 'Pocari Sweat 350 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Minuman Isotonik & Energi',
    brand: 'Pocari Sweat',
    sizeLabel: '350 ml',
    unit: 'botol',
  },
  {
    barcode: '8997009510123',
    name: 'You C1000 Orange Water 500 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Minuman Isotonik & Energi',
    brand: 'You C1000',
    sizeLabel: '500 ml',
    unit: 'botol',
  },
  {
    barcode: '8996001440124',
    name: 'Energen Sereal Susu Vanilla 30 gram',
    categoryName: 'Telur, Roti & Sarapan',
    productType: 'Sereal & Minuman Sarapan',
    brand: 'Energen',
    sizeLabel: '30 gram (Sachet)',
    unit: 'sachet',
  },
  {
    barcode: '8996001440049',
    name: 'Energen Sereal Susu Coklat 30 gram',
    categoryName: 'Telur, Roti & Sarapan',
    productType: 'Sereal & Minuman Sarapan',
    brand: 'Energen',
    sizeLabel: '30 gram (Sachet)',
    unit: 'sachet',
  },
  {
    barcode: '8997020180961',
    name: 'Quaker 3 in 1 Oats Vanilla 200 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Bubur & Oatmeal Instan',
    brand: 'Quaker Oat',
    sizeLabel: '200 gram',
    unit: 'sachet',
  },
  {
    barcode: '8992770094117',
    name: 'Saori Saus Tiram 135 ml',
    categoryName: 'Bumbu & Masakan',
    productType: 'Kecap & Saus Sambal',
    brand: 'Saori Saus Tiram',
    sizeLabel: '135 ml',
    unit: 'sachet',
  },
  {
    barcode: '8996001301142',
    name: 'Roma Biskuit Kelapa 240 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Biskuit, Wafer & Cokelat',
    brand: 'Roma Kelapa',
    sizeLabel: '240 gram',
    unit: 'pack',
  },
  {
    barcode: '8996001302620',
    name: 'Roma Malkist Crackers 120 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Biskuit, Wafer & Cokelat',
    brand: 'Roma Malkist',
    sizeLabel: '120 gram',
    unit: 'pack',
  },
  {
    barcode: '8992760221028',
    name: 'Oreo Original Vanilla 120 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Biskuit, Wafer & Cokelat',
    brand: 'Oreo',
    sizeLabel: '120 gram',
    unit: 'pack',
  },
  {
    barcode: '8992760121014',
    name: 'Oreo Vanilla Mini 27 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Biskuit, Wafer & Cokelat',
    brand: 'Oreo',
    sizeLabel: '27 gram',
    unit: 'pcs',
  },
];

function stripLeadingZerosNumeric(code: string): string {
  const clean = normalizeBarcodeCode(code);
  if (!/^\d+$/.test(clean)) return clean.toLowerCase();
  return clean.replace(/^0+/, '') || '0';
}

export function isSameBarcodeNumber(a: string, b: string): boolean {
  const cleanA = normalizeBarcodeCode(a);
  const cleanB = normalizeBarcodeCode(b);
  if (!cleanA || !cleanB) return false;
  if (cleanA.toLowerCase() === cleanB.toLowerCase()) return true;
  if (/^\d{6,}$/.test(cleanA) && /^\d{6,}$/.test(cleanB)) {
    return stripLeadingZerosNumeric(cleanA) === stripLeadingZerosNumeric(cleanB);
  }
  return false;
}

export function normalizeQuantityLabel(rawQty: string): {
  sizeLabel: string;
  unitKind: 'ml' | 'liter' | 'gram' | 'kg' | 'pcs' | '';
} {
  const clean = rawQty.trim();
  if (!clean) return { sizeLabel: '', unitKind: '' };

  const match = clean.match(/(\d+(?:[.,]\d+)?)\s*(ml|l|liter|lt|g|gr|gram|kg|pcs|sachet|bungkus)\b/i);
  if (!match) {
    return { sizeLabel: clean, unitKind: '' };
  }
  const num = match[1].replace(',', '.');
  const rawUnit = match[2].toLowerCase();

  if (rawUnit === 'ml') {
    return { sizeLabel: `${num} ml`, unitKind: 'ml' };
  }
  if (rawUnit === 'l' || rawUnit === 'liter' || rawUnit === 'lt') {
    return { sizeLabel: `${num} liter`, unitKind: 'liter' };
  }
  if (rawUnit === 'g' || rawUnit === 'gr' || rawUnit === 'gram') {
    return { sizeLabel: `${num} gram`, unitKind: 'gram' };
  }
  if (rawUnit === 'kg') {
    return { sizeLabel: `${num} kg`, unitKind: 'kg' };
  }
  return { sizeLabel: `${num} ${rawUnit}`, unitKind: 'pcs' };
}

/**
 * Deterministically classifies an Open Food Facts API product payload into Indonesian
 * KasirAkun taxonomy (Kategori -> Jenis -> Merek -> Ukuran -> Satuan) using 0 AI tokens.
 */
export function inferTaxonomyHintFromOpenFoodFacts(
  barcode: string,
  product: RemoteBarcodeApiProduct
): BarcodeTaxonomyHint {
  const cleanName = (product.productName || '').trim();
  const primaryBrand = (product.brands || '')
    .split(',')
    .map((b) => b.trim())
    .find(Boolean) || '';
  const { sizeLabel, unitKind } = normalizeQuantityLabel(product.quantity || '');
  const tagsJoined = (product.categoriesTags || []).join(' ').toLowerCase();
  const searchBlob = `${cleanName} ${primaryBrand} ${tagsJoined}`.toLowerCase();

  let categoryName = 'Camilan & Biskuit';
  let productType = '';
  let unit = 'pcs';
  let isTaxExempt = false;

  if (
    /instant-noodles|indomie|mie sedaap|sarimi|supermi|pop mie|bihun|soun|noodles/.test(searchBlob)
  ) {
    categoryName = 'Mie & Makanan Instan';
    if (/cup|pop mie/.test(searchBlob)) {
      productType = 'Mie Cup';
      unit = 'cup';
    } else if (/bihun|soun|kwetiau|mie telur|burung dara/.test(searchBlob)) {
      productType = 'Bihun, Soun & Mie Telor Kering';
      unit = 'bungkus';
    } else {
      productType = 'Mie Instan';
      unit = 'pcs';
    }
  } else if (/sardines|canned|kornet|sarden|makarel/.test(searchBlob)) {
    categoryName = 'Mie & Makanan Instan';
    productType = 'Sarden & Makanan Kaleng';
    unit = 'kaleng';
  } else if (/oatmeal|quaker|oat|bubur/.test(searchBlob)) {
    categoryName = 'Mie & Makanan Instan';
    productType = 'Bubur & Oatmeal Instan';
    unit = 'sachet';
  } else if (/cooking-oils|palm-oils|minyak goreng|bimoli|filma|sunco|sania|tropical|fortune|minyakita/.test(searchBlob)) {
    categoryName = 'Bahan Pokok';
    productType = 'Minyak Goreng';
    unit = 'pouch';
  } else if (/\brices\b|\bberas\b|rojolele|pandan wangi|topi koki|anak raja/.test(searchBlob)) {
    categoryName = 'Bahan Pokok';
    productType = 'Beras';
    unit = 'karung';
    isTaxExempt = true;
  } else if (/\bsugars\b|gula pasir|gulaku/.test(searchBlob)) {
    categoryName = 'Bahan Pokok';
    productType = 'Gula Pasir';
    unit = 'pack';
    isTaxExempt = true;
  } else if (/flours|tepung|segitiga biru|cakra kembar|kunci biru|rose brand/.test(searchBlob)) {
    categoryName = 'Bahan Pokok';
    productType = 'Tepung Terigu & Tapioka';
    unit = 'pack';
  } else if (/mineral-waters|spring-waters|waters|air mineral|\baqua\b|le minerale|cleo|vit|ades|pristine/.test(searchBlob)) {
    categoryName = 'Minuman Kemasan';
    productType = 'Air Mineral';
    unit = /gelas|220\s*ml|240\s*ml/.test(searchBlob) ? 'gelas' : 'botol';
  } else if (/iced-teas|teas|teh pucuk|teh botol|teh kotak|teh gelas|fruit tea|frestea|nu green tea/.test(searchBlob)) {
    categoryName = 'Minuman Kemasan';
    productType = 'Teh & Minuman Siap Minum';
    unit = /kotak|200\s*ml|250\s*ml/.test(searchBlob) ? 'kotak' : 'botol';
  } else if (/isotonic|energy-drinks|pocari|mizone|you c1000|kratindaeng|hemaviton/.test(searchBlob)) {
    categoryName = 'Minuman Kemasan';
    productType = 'Minuman Isotonik & Energi';
    unit = 'botol';
  } else if (/sodas|carbonated|coca-cola|sprite|fanta|yakult|yogurt|milku|jelly/.test(searchBlob)) {
    categoryName = 'Minuman Kemasan';
    productType = 'Minuman Soda, Susu Botol & Jelly Cup';
    unit = 'botol';
  } else if (/milk|susu|bear brand|ultra milk|frisian flag|indomilk|dancow|oatside|greenfields|cimory/.test(searchBlob)) {
    categoryName = 'Kopi, Teh & Susu';
    if (/condensed|kental manis|powder|bubuk|dancow|sgm|anlene/.test(searchBlob)) {
      productType = 'Susu Kental Manis & Bubuk';
      unit = unitKind === 'gram' || unitKind === 'kg' ? 'kaleng' : 'sachet';
    } else {
      productType = 'Susu UHT & Steril';
      unit = /bear brand|kaleng/.test(searchBlob) ? 'kaleng' : 'kotak';
    }
  } else if (/coffees|kopi|kapal api|good day|luwak|torabika|nescafe|indocafe/.test(searchBlob)) {
    categoryName = 'Kopi, Teh & Susu';
    productType = 'Kopi Sachet / Bubuk';
    unit = 'sachet';
  } else if (/cereal|sereal|energen|koko krunch/.test(searchBlob)) {
    categoryName = 'Telur, Roti & Sarapan';
    productType = 'Sereal & Minuman Sarapan';
    unit = 'sachet';
  } else if (/breads|roti|sari roti|aoka|mr\.? bread/.test(searchBlob)) {
    categoryName = 'Telur, Roti & Sarapan';
    productType = 'Roti Tawar & Roti Manis';
    unit = 'bungkus';
  } else if (/margarine|butter|jam|mentega|margarin|selai|blue band|nutella|meses/.test(searchBlob)) {
    categoryName = 'Telur, Roti & Sarapan';
    productType = 'Mentega, Margarin & Selai';
    unit = 'pack';
  } else if (/sauces|soy-sauces|kecap|sambal|saori|saus|bango|mayumi/.test(searchBlob)) {
    categoryName = 'Bumbu & Masakan';
    productType = 'Kecap & Saus Sambal';
    unit = /botol/.test(searchBlob) ? 'botol' : 'pouch';
  } else if (/seasoning|broths|kaldu|penyedap|royco|masako|sasa|ajinomoto|boncabe|ladaku/.test(searchBlob)) {
    categoryName = 'Bumbu & Masakan';
    productType = 'Kaldu & Penyedap Rasa';
    unit = 'sachet';
  } else if (/chips|crisps|crackers|chitato|qtela|kusuka|taro|piattos|kacang|dua kelinci|garuda/.test(searchBlob)) {
    categoryName = 'Camilan & Biskuit';
    productType = 'Keripik & Snack Gurih';
    unit = 'pcs';
  } else if (/biscuits|cookies|wafers|chocolate|oreo|roma|tango|nabati|beng-beng|silverqueen|cadbury/.test(searchBlob)) {
    categoryName = 'Camilan & Biskuit';
    productType = 'Biskuit, Wafer & Cokelat';
    unit = 'pack';
  } else if (/candies|ice-cream|permen|kopiko|mentos|yupi|walls|aice/.test(searchBlob)) {
    categoryName = 'Camilan & Biskuit';
    productType = 'Permen & Es Krim';
    unit = 'pcs';
  } else if (/soaps|body-wash|sabun|lifebuoy|lux|nuvo|dettol|biore/.test(searchBlob)) {
    categoryName = 'Perawatan Tubuh & Kosmetik';
    productType = 'Sabun Mandi';
    unit = 'pcs';
  } else if (/shampoos|shampo|sunsilk|pantene|clear|head & shoulders|zinc/.test(searchBlob)) {
    categoryName = 'Perawatan Tubuh & Kosmetik';
    productType = 'Shampo & Kondisioner';
    unit = 'botol';
  } else if (/toothpaste|pasta gigi|pepsodent|ciptadent|close up|sensodyne/.test(searchBlob)) {
    categoryName = 'Perawatan Tubuh & Kosmetik';
    productType = 'Pasta & Sikat Gigi';
    unit = 'tube';
  } else if (/detergents|laundry|rinso|daia|attack|so klin|molto|downy|sunlight|mama lemon/.test(searchBlob)) {
    categoryName = 'Kebersihan Rumah & Laundry';
    productType = /sunlight|mama lemon|piring|lantai|wipol/.test(searchBlob)
      ? 'Sabun Cuci Piring & Lantai'
      : 'Deterjen & Pelembut Pakaian';
    unit = 'pouch';
  }

  let displayName = cleanName || [primaryBrand, sizeLabel].filter(Boolean).join(' ') || `Produk ${barcode}`;
  if (
    primaryBrand &&
    !displayName.toLowerCase().includes(primaryBrand.toLowerCase())
  ) {
    displayName = `${primaryBrand} ${displayName}`;
  }
  if (
    sizeLabel &&
    !displayName.toLowerCase().replace(/\s+/g, '').includes(sizeLabel.toLowerCase().replace(/\s+/g, ''))
  ) {
    displayName = `${displayName} ${sizeLabel}`;
  }

  return {
    barcode: normalizeBarcodeCode(barcode),
    name: displayName.trim(),
    categoryName,
    productType,
    brand: primaryBrand,
    sizeLabel,
    unit,
    isTaxExempt,
    source: 'OPEN_FOOD_FACTS',
  };
}

function readLearnedBarcodesMap(): Record<string, BarcodeTaxonomyHint> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(LEARNED_BARCODE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, BarcodeTaxonomyHint>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getLearnedBarcodeHint(rawBarcode: string): BarcodeTaxonomyHint | null {
  const clean = normalizeBarcodeCode(rawBarcode);
  if (!clean) return null;
  const map = readLearnedBarcodesMap();
  if (map[clean]) return map[clean];
  for (const [key, val] of Object.entries(map)) {
    if (isSameBarcodeNumber(key, clean)) {
      return val;
    }
  }
  return null;
}

/**
 * Remembers a user-confirmed barcode -> product & taxonomy mapping locally so scanning the
 * same factory barcode again (in another branch or after edits) resolves instantaneously in 0ms.
 */
export function saveLearnedBarcodeMapping(params: {
  barcode: string;
  name: string;
  categoryName?: string;
  productType?: string;
  brand?: string;
  sizeLabel?: string;
  unit?: string;
  isTaxExempt?: boolean;
}): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const clean = normalizeBarcodeCode(params.barcode);
  // Only store genuine factory/custom barcodes >= 8 chars with non-empty product name
  if (clean.length < 8 || !params.name.trim()) return;

  try {
    const map = readLearnedBarcodesMap();
    map[clean] = {
      barcode: clean,
      name: params.name.trim(),
      categoryName: (params.categoryName || '').trim(),
      productType: (params.productType || '').trim(),
      brand: (params.brand || '').trim(),
      sizeLabel: (params.sizeLabel || '').trim(),
      unit: (params.unit || 'pcs').trim(),
      isTaxExempt: Boolean(params.isTaxExempt),
      source: 'LEARNED_STORE_CACHE',
    };
    const keys = Object.keys(map);
    if (keys.length > 500) {
      for (const oldKey of keys.slice(0, keys.length - 500)) {
        delete map[oldKey];
      }
    }
    window.localStorage.setItem(LEARNED_BARCODE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function findVerifiedIndonesianBarcode(rawBarcode: string): BarcodeTaxonomyHint | null {
  const clean = normalizeBarcodeCode(rawBarcode);
  if (!clean) return null;
  const hit = VERIFIED_INDONESIA_BARCODES.find((entry) =>
    isSameBarcodeNumber(entry.barcode, clean)
  );
  if (!hit) return null;
  return {
    barcode: clean,
    name: hit.name,
    categoryName: hit.categoryName,
    productType: hit.productType,
    brand: hit.brand,
    sizeLabel: hit.sizeLabel,
    unit: hit.unit,
    isTaxExempt: Boolean(hit.isTaxExempt),
    source: 'VERIFIED_ID_REGISTRY',
  };
}

/**
 * Maps a resolved BarcodeTaxonomyHint onto the active workspace's exact Category IDs
 * and hierarchical Taxonomy items (Jenis, Merek, Ukuran, Satuan).
 */
export function mapBarcodeHintToWorkspaceTaxonomy(
  hint: BarcodeTaxonomyHint,
  workspace: TenantWorkspaceData
): ResolvedBarcodeAutofill {
  const taxonomy = getEffectiveTaxonomy(workspace);
  const categories = workspace.categories ?? [];
  const targetCatLower = hint.categoryName.trim().toLowerCase();

  // 1. Resolve Category ID (exact -> preset group alias -> shared group -> substring)
  const hintPresetGroup = findMatchingPresetGroup(workspace.tenant.vertical, hint.categoryName);
  const hintAliasesLower = new Set(
    [
      targetCatLower,
      hintPresetGroup?.categoryName.trim().toLowerCase() ?? '',
      ...(hintPresetGroup?.aliases ?? []).map((a) => a.trim().toLowerCase()),
      ...(targetCatLower === 'obat bebas & p3k' ? ['gas, galon & obat harian'] : []),
    ].filter(Boolean)
  );

  const matchedCat =
    categories.find((c) => c.name.trim().toLowerCase() === targetCatLower) ??
    categories.find((c) => {
      const cLower = c.name.trim().toLowerCase();
      if (hintAliasesLower.has(cLower)) return true;
      const group = findMatchingPresetGroup(workspace.tenant.vertical, c.name);
      if (!group) return false;
      const groupLower = group.categoryName.trim().toLowerCase();
      return (
        groupLower === targetCatLower ||
        Boolean(hintPresetGroup && groupLower === hintPresetGroup.categoryName.trim().toLowerCase()) ||
        hintAliasesLower.has(groupLower)
      );
    }) ??
    categories.find((c) => {
      const cLower = c.name.trim().toLowerCase();
      return cLower.includes(targetCatLower) || targetCatLower.includes(cLower);
    });

  const resolvedCategoryId = matchedCat?.id ?? '';
  const resolvedCategoryName = matchedCat?.name ?? hint.categoryName;

  // 2. Resolve Jenis (ProductType)
  const typeCandidates = getProductTypesForCategory(taxonomy, resolvedCategoryId || null);
  const targetTypeLower = hint.productType.trim().toLowerCase();
  const matchedType = targetTypeLower
    ? typeCandidates.find((t) => t.name.trim().toLowerCase() === targetTypeLower) ??
      typeCandidates.find((t) => {
        const tl = t.name.trim().toLowerCase();
        return tl.includes(targetTypeLower) || targetTypeLower.includes(tl);
      })
    : undefined;
  const resolvedProductType = matchedType?.name ?? hint.productType;

  // 3. Resolve Merek (Brand)
  const brandCandidates = getBrandsForSelection(
    taxonomy,
    resolvedCategoryId || null,
    matchedType?.id ?? null
  );
  const targetBrandLower = hint.brand.trim().toLowerCase();
  const matchedBrand = targetBrandLower
    ? brandCandidates.find((b) => b.name.trim().toLowerCase() === targetBrandLower) ??
      brandCandidates.find((b) => {
        const bl = b.name.trim().toLowerCase();
        return bl.includes(targetBrandLower) || targetBrandLower.includes(bl);
      })
    : undefined;
  const resolvedBrand = matchedBrand?.name ?? hint.brand;

  // 4. Resolve Ukuran (SizeLabel)
  const sizeCandidates = getSizesForSelection(
    taxonomy,
    resolvedCategoryId || null,
    matchedType?.id ?? null,
    resolvedBrand || null
  );
  const targetSizeNorm = hint.sizeLabel.trim().toLowerCase().replace(/\s+/g, '');
  const matchedSize = targetSizeNorm
    ? sizeCandidates.find(
        (s) => s.label.trim().toLowerCase().replace(/\s+/g, '') === targetSizeNorm
      ) ??
      sizeCandidates.find((s) =>
        s.label.trim().toLowerCase().replace(/\s+/g, '').startsWith(targetSizeNorm)
      )
    : undefined;
  const resolvedSizeLabel = matchedSize?.label ?? hint.sizeLabel;

  // 5. Resolve Satuan (Unit)
  const unitCandidates = getUnitsForSelection(
    taxonomy,
    resolvedCategoryId || null,
    matchedType?.id ?? null,
    resolvedBrand || null
  );
  const targetUnitLower = hint.unit.trim().toLowerCase();
  const matchedUnit = targetUnitLower
    ? unitCandidates.find((u) => u.name.trim().toLowerCase() === targetUnitLower)
    : undefined;
  const resolvedUnit = matchedUnit?.name ?? (hint.unit || unitCandidates[0]?.name || 'pcs');

  return {
    found: true,
    barcode: hint.barcode,
    source: hint.source,
    categoryId: resolvedCategoryId,
    categoryName: resolvedCategoryName,
    productType: resolvedProductType,
    brand: resolvedBrand,
    sizeLabel: resolvedSizeLabel,
    unit: resolvedUnit,
    name: hint.name,
    isTaxExempt: hint.isTaxExempt,
  };
}

export interface MasterCatalogSearchHit {
  id: string;
  barcode: string;
  skuRef?: string;
  name: string;
  categoryName: string;
  productType: string;
  brand: string;
  sizeLabel: string;
  unit: string;
  verticalScope: string;
  itemType: 'RETAIL_GOODS' | 'RAW_MATERIAL';
  isTaxExempt: boolean;
}

export async function searchMasterCatalogRemote(params: {
  query: string;
  authToken?: string | null;
  limit?: number;
  signal?: AbortSignal;
}): Promise<MasterCatalogSearchHit[]> {
  if (typeof fetch !== 'function') return [];
  const q = params.query.trim();
  if (!q) return [];
  try {
    const qs = new URLSearchParams({
      q,
      limit: String(params.limit ?? 12),
    });
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (params.authToken) {
      headers.Authorization = `Bearer ${params.authToken}`;
    }
    const resp = await fetch(`/api/catalog/master/search?${qs.toString()}`, {
      method: 'GET',
      headers,
      signal: params.signal,
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { items?: MasterCatalogSearchHit[] };
    return Array.isArray(json.items) ? json.items : [];
  } catch {
    return [];
  }
}

export function mapMasterCatalogHitToAutofill(
  hit: MasterCatalogSearchHit,
  workspace: TenantWorkspaceData
): ResolvedBarcodeAutofill {
  return mapBarcodeHintToWorkspaceTaxonomy(
    {
      barcode: hit.barcode,
      name: hit.name,
      categoryName: hit.categoryName,
      productType: hit.productType || '',
      brand: hit.brand || '',
      sizeLabel: hit.sizeLabel || '',
      unit: hit.unit || 'pcs',
      isTaxExempt: Boolean(hit.isTaxExempt),
      source: 'MASTER_CATALOG_DB',
    },
    workspace
  );
}

/**
 * Full DB-first lookup entry point used by AddEditItemModal and QuickAddBarcodeProductModal.
 * Tier 0: Store duplicate check
 * Tier 1: Indexed Master Catalog Database (50,000-product scale)
 * Tier 1.5: Verified built-in ID registry & learned store cache
 * Tier 2: Live Open Food Facts proxy
 */
export async function lookupBarcodeForAutofill(params: {
  barcode: string;
  workspace: TenantWorkspaceData;
  excludeProductId?: string | null;
  authToken?: string | null;
  signal?: AbortSignal;
}): Promise<ResolvedBarcodeAutofill> {
  const clean = normalizeBarcodeCode(params.barcode);
  if (clean.length < 4) {
    return { found: false, barcode: clean, source: 'NONE' };
  }

  // Tier 0: Check duplicate inside active workspace store first
  const candidates = params.excludeProductId
    ? params.workspace.products.filter((p) => p.id !== params.excludeProductId)
    : params.workspace.products;
  const existingStoreProduct = matchProductByBarcode(candidates, clean);
  if (existingStoreProduct) {
    return {
      found: true,
      barcode: clean,
      source: 'STORE_EXISTING',
      existingStoreProduct,
      categoryId: existingStoreProduct.categoryId ?? '',
      productType: existingStoreProduct.productType ?? '',
      brand: existingStoreProduct.brand ?? '',
      sizeLabel: existingStoreProduct.sizeLabel ?? '',
      unit: existingStoreProduct.unit,
      name: existingStoreProduct.name,
      isTaxExempt: existingStoreProduct.isTaxExempt,
    };
  }

  // Tier 1: Master Catalog Database Lookup (when authToken provided or browser fetch available)
  if (
    typeof fetch === 'function' &&
    (params.authToken || typeof window !== 'undefined') &&
    /^[a-zA-Z0-9._-]{4,40}$/.test(clean)
  ) {
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (params.authToken) {
        headers.Authorization = `Bearer ${params.authToken}`;
      }
      const dbResp = await fetch(`/api/catalog/master/lookup/${encodeURIComponent(clean)}`, {
        method: 'GET',
        headers,
        signal: params.signal,
      });
      if (dbResp.ok) {
        const dbData = (await dbResp.json()) as {
          found?: boolean;
          product?: MasterCatalogSearchHit;
        };
        if (dbData.found && dbData.product) {
          return mapMasterCatalogHitToAutofill(dbData.product, params.workspace);
        }
      }
    } catch {
      // Fall through cleanly to local built-in & Open Food Facts lookup
    }
  }

  if (clean.length < 6) {
    return { found: false, barcode: clean, source: 'NONE' };
  }

  // Tier 1.5A: Verified built-in Indonesian FMCG registry (0ms)
  const verifiedHint = findVerifiedIndonesianBarcode(clean);
  if (verifiedHint) {
    return mapBarcodeHintToWorkspaceTaxonomy(verifiedHint, params.workspace);
  }

  // Tier 1.5B: Learned store/device cache (0ms)
  const learnedHint = getLearnedBarcodeHint(clean);
  if (learnedHint) {
    return mapBarcodeHintToWorkspaceTaxonomy(learnedHint, params.workspace);
  }

  // Tier 2: Live backend proxy -> Open Food Facts (numeric 6..14 digit EAN/UPC only)
  if (/^\d{6,14}$/.test(clean) && typeof fetch === 'function') {
    try {
      const resp = await fetch(`/api/barcode/lookup/${encodeURIComponent(clean)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: params.signal,
      });
      if (resp.ok) {
        const data = (await resp.json()) as RemoteBarcodeApiResponse;
        if (data.found && data.product?.productName) {
          const hint = inferTaxonomyHintFromOpenFoodFacts(clean, data.product);
          return mapBarcodeHintToWorkspaceTaxonomy(hint, params.workspace);
        }
      }
    } catch {
      // Offline or aborted -> graceful fallback to manual entry
    }
  }

  return {
    found: false,
    barcode: clean,
    source: 'NONE',
  };
}
