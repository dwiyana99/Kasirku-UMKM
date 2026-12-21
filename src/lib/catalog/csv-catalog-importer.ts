/**
 * Pure CSV / TSV Master Catalog Importer & Category Sorter.
 *
 * Supports:
 * 1. OpenFoodFacts TSV exports (1000+ columns, tab-separated: code, product_name, brands,
 *    quantity, categories, categories_en, main_category_en, packaging, countries_en, etc.)
 * 2. Standard KasirAkun CSV / semicolon / comma files (barcode/sku, name, category, brand,
 *    variant, size, unit, price)
 *
 * Sorts and groups items cleanly into Indonesian UMKM categories and separates rows that
 * only have a barcode/SKU (so they can be enriched via web/Google lookup).
 */

export interface ParsedCatalogCsvItem {
  barcode: string;
  name: string;
  category: string;
  productType: string;
  brand: string;
  variant: string;
  sizeLabel: string;
  unit: string;
  estimatedPrice: string;
  rawCategory: string;
  sourceRow: number;
  needsEnrichment: boolean;
}

export interface CategoryGroupSummary {
  category: string;
  count: number;
  sampleNames: string[];
}

export interface CatalogCsvParseResult {
  delimiter: '\t' | ',' | ';';
  totalDataRows: number;
  skippedEmptyRows: number;
  completeItems: ParsedCatalogCsvItem[];
  barcodeOnlyItems: ParsedCatalogCsvItem[];
  categoryGroups: CategoryGroupSummary[];
  detectedFormat: 'OPENFOODFACTS' | 'STANDARD_CSV';
}

const MAX_BARCODE_LEN = 40;
const MAX_NAME_LEN = 200;
const MAX_META_LEN = 120;
const MAX_SIZE_LEN = 80;
const MAX_UNIT_LEN = 30;

function trimLimit(value: string, maxLen: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Clean barcode / SKU while preserving alphanumeric SKUs (for non-EAN entries).
 */
export function normalizeImportBarcode(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return '';
  // Scientific notation guard (e.g. 8.99999E+12 from Excel exports)
  if (/^\d+[.,]\d+e\+\d+$/i.test(cleaned)) {
    const num = Number(cleaned.replace(',', '.'));
    if (Number.isFinite(num)) {
      return Math.round(num).toString().slice(0, MAX_BARCODE_LEN);
    }
  }
  return cleaned.slice(0, MAX_BARCODE_LEN);
}

/**
 * Detect delimiter from header line (\t vs ; vs ,).
 */
export function detectCsvDelimiter(headerLine: string): '\t' | ',' | ';' {
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  const commaCount = (headerLine.match(/,/g) || []).length;
  if (tabCount >= semiCount && tabCount >= commaCount && tabCount > 0) return '\t';
  if (semiCount > commaCount && semiCount > 0) return ';';
  return ',';
}

/**
 * Parse a single CSV/TSV line respecting double quotes for comma/semicolon files.
 * For tab-separated files (OpenFoodFacts), fields are split fast on `\t`.
 */
export function splitDelimitedLine(line: string, delimiter: '\t' | ',' | ';'): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((cell) => cell.replace(/^"|"$/g, '').trim());
  }
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Map raw OpenFoodFacts / multilingual category tags + product name into
 * tidy Indonesian UMKM retail categories.
 */
export function mapToIndonesianCategory(rawCategory: string, productName: string): {
  category: string;
  productType: string;
} {
  const text = `${rawCategory} ${productName}`.toLowerCase();

  if (/\b(coffee|kopi|tea|teh|beverage|beverages|drink|drinks|minuman|water|air mineral|juice|jus|soda|syrup|sirup|isotonic|energy drink|cocoa|cokelat minum|milk tea|boba)\b/.test(text)) {
    return {
      category: 'Minuman',
      productType: /\b(coffee|kopi)\b/.test(text)
        ? 'Kopi'
        : /\b(tea|teh)\b/.test(text)
          ? 'Teh'
          : /\b(water|air mineral)\b/.test(text)
            ? 'Air Mineral'
            : /\b(juice|jus)\b/.test(text)
              ? 'Jus & Sari Buah'
              : 'Minuman Kemasan',
    };
  }

  if (/\b(dairies|dairy|milk|susu|yogurt|yoghurt|cheese|keju|butter|mentega|cream|krimer|ice cream|es krim)\b/.test(text)) {
    return {
      category: 'Susu & Olahan',
      productType: /\b(cheese|keju)\b/.test(text)
        ? 'Keju'
        : /\b(yogurt|yoghurt)\b/.test(text)
          ? 'Yogurt'
          : /\b(butter|mentega)\b/.test(text)
            ? 'Mentega & Krim'
            : 'Susu Kemasan',
    };
  }

  if (/\b(noodle|noodles|mie|mi instan|pasta|spaghetti|macaroni|bihun|sohun|ramen)\b/.test(text)) {
    return { category: 'Mie & Pasta', productType: 'Mie Instan & Pasta' };
  }

  if (/\b(snack|snacks|chips|keripik|biscuit|biskuit|cookie|cookies|wafer|cracker|krekers|chocolate|cokelat|candy|permen|confectionery|sweets|popcorn|nuts|kacang|chiki|snack manis)\b/.test(text)) {
    return {
      category: 'Makanan Ringan',
      productType: /\b(chocolate|cokelat)\b/.test(text)
        ? 'Cokelat'
        : /\b(biscuit|biskuit|cookie|wafer)\b/.test(text)
          ? 'Biskuit & Wafer'
          : /\b(candy|permen)\b/.test(text)
            ? 'Permen'
            : 'Camilan & Keripik',
    };
  }

  if (/\b(bakery|bread|roti|cake|kue|pastry|donut|croissant|bun|cereal|sereal|oat|granola)\b/.test(text)) {
    return { category: 'Roti, Kue & Sereal', productType: 'Roti & Sereal' };
  }

  if (/\b(condiment|condiments|sauce|sauces|saus|kecap|sambal|seasoning|bumbu|spice|spices|rempah|mayonnaise|ketchup|vinegar|cuka|salt|garam|sugar|gula|oil|minyak goreng|margarine|margarin|flour|tepung|rice|beras)\b/.test(text)) {
    return {
      category: 'Bumbu & Bahan Pokok',
      productType: /\b(sauce|saus|kecap|sambal)\b/.test(text)
        ? 'Saus & Kecap'
        : /\b(oil|minyak)\b/.test(text)
          ? 'Minyak & Lemak'
          : /\b(rice|beras|flour|tepung|sugar|gula)\b/.test(text)
            ? 'Sembako'
            : 'Bumbu Masak',
    };
  }

  if (/\b(canned|kaleng|sardine|sarden|tuna|corned|kornet|frozen|beku|nugget|sausage|sosis|meat|daging|seafood|ikan)\b/.test(text)) {
    return { category: 'Makanan Kaleng & Beku', productType: 'Lauk Kemasan' };
  }

  if (/\b(supplement|supplements|vitamin|herbal|jamu|medicine|obat|madu|honey|health|kesehatan)\b/.test(text)) {
    return { category: 'Kesehatan & Suplemen', productType: 'Suplemen & Herbal' };
  }

  if (/\b(baby|bayi|infant|diaper|popok|formula)\b/.test(text)) {
    return { category: 'Perlengkapan Bayi', productType: 'Kebutuhan Bayi' };
  }

  if (/\b(soap|sabun|shampoo|sampo|toothpaste|pasta gigi|detergent|deterjen|cleaner|pembersih|tissue|tisu|cosmetic|skincare|lotion|deodorant|parfum|personal care|beauty)\b/.test(text)) {
    return { category: 'Perawatan & Kebersihan', productType: 'Kebutuhan Harian' };
  }

  if (/\b(pet|cat food|dog food|kucing|anjing|pakan)\b/.test(text)) {
    return { category: 'Pakan Hewan', productType: 'Kebutuhan Hewan' };
  }

  if (/\b(plant-based|nabati|fruit|buah|vegetable|sayur|jam|selai|spread|olesan)\b/.test(text)) {
    return { category: 'Produk Nabati & Selai', productType: 'Olahan Nabati' };
  }

  return { category: 'Produk Umum', productType: 'Umum' };
}

/**
 * Infer a tidy unit label from quantity/size string (e.g., "250 ml" -> "Botol", "85 g" -> "Bungkus").
 */
export function inferUnitFromSize(sizeLabel: string, packaging = ''): string {
  const combined = `${sizeLabel} ${packaging}`.toLowerCase();
  if (/\b(botol|bottle|pet)\b/.test(combined)) return 'Botol';
  if (/\b(kaleng|can|tin)\b/.test(combined)) return 'Kaleng';
  if (/\b(kotak|box|karton|tetra|dus)\b/.test(combined)) return 'Kotak';
  if (/\b(sachet|saset)\b/.test(combined)) return 'Sachet';
  if (/\b(cup|gelas)\b/.test(combined)) return 'Cup';
  if (/\b(jar|toples)\b/.test(combined)) return 'Toples';
  if (/\b(ml|l|liter)\b/.test(combined)) return 'Botol';
  if (/\b(kg|g|gr|gram)\b/.test(combined)) return 'Pcs';
  return 'Pcs';
}

function findColumnIndex(headersLower: string[], candidates: string[]): number {
  for (const candidate of candidates) {
    const idx = headersLower.indexOf(candidate);
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Parse raw CSV/TSV text into sorted, category-grouped items + barcode-only enrichment queue.
 */
export function parseCatalogCsvText(
  rawText: string,
  options?: { maxRows?: number }
): CatalogCsvParseResult {
  const maxRows = options?.maxRows ?? 25000;
  const cleanedText = rawText.replace(/^\uFEFF/, '');
  const lines = cleanedText.split(/\r?\n/);

  let headerLineIdx = 0;
  while (headerLineIdx < lines.length && !lines[headerLineIdx].trim()) {
    headerLineIdx++;
  }

  if (headerLineIdx >= lines.length) {
    return {
      delimiter: ',',
      totalDataRows: 0,
      skippedEmptyRows: 0,
      completeItems: [],
      barcodeOnlyItems: [],
      categoryGroups: [],
      detectedFormat: 'STANDARD_CSV',
    };
  }

  const headerLine = lines[headerLineIdx];
  const delimiter = detectCsvDelimiter(headerLine);
  const headers = splitDelimitedLine(headerLine, delimiter);
  const headersLower = headers.map((h) => h.toLowerCase().trim());

  const hasMultiLangProductName = headersLower.some(
    (h) => h === 'product_name' || h.startsWith('product_name_'),
  );
  const isOpenFoodFacts =
    headersLower.includes('code') &&
    (hasMultiLangProductName ||
      headersLower.includes('categories_en') ||
      headersLower.includes('brands_tags'));

  const colCode = findColumnIndex(headersLower, [
    'code',
    'barcode',
    'sku',
    'kode',
    'kode_barang',
    'ean',
    'gtin',
  ]);
  // Prioritized list of product name columns (handles both standard CSV and OpenFoodFacts product_name_id / _en / _fr ...)
  const nameColIndices: number[] = [];
  const pushCol = (idx: number) => {
    if (idx >= 0 && !nameColIndices.includes(idx)) nameColIndices.push(idx);
  };
  for (const preferred of [
    'product_name_id',
    'product_name_in',
    'product_name',
    'product_name_ms',
    'product_name_en',
    'name',
    'nama',
    'nama_barang',
    'nama_produk',
    'title',
    'abbreviated_product_name_en',
    'abbreviated_product_name',
  ]) {
    pushCol(headersLower.indexOf(preferred));
  }
  headersLower.forEach((h, idx) => {
    if (h.startsWith('product_name_') || h.startsWith('abbreviated_product_name_')) {
      pushCol(idx);
    }
  });

  const genericNameColIndices: number[] = [];
  const pushGenericCol = (idx: number) => {
    if (idx >= 0 && !genericNameColIndices.includes(idx)) genericNameColIndices.push(idx);
  };
  for (const preferred of ['generic_name_id', 'generic_name_en', 'generic_name', 'deskripsi', 'description']) {
    pushGenericCol(headersLower.indexOf(preferred));
  }
  headersLower.forEach((h, idx) => {
    if (h.startsWith('generic_name_')) pushGenericCol(idx);
  });

  const colBrand = findColumnIndex(headersLower, ['brands', 'brand', 'merek', 'merk', 'brands_tags']);
  const colQty = findColumnIndex(headersLower, ['quantity', 'size', 'ukuran', 'size_label', 'net_weight', 'berat', 'serving_size']);
  const colCategoryEn = findColumnIndex(headersLower, [
    'main_category_en',
    'categories_en',
    'categories',
    'category',
    'kategori',
  ]);
  const colCategoryFallback = findColumnIndex(headersLower, ['categories', 'categories_tags', 'product_type', 'jenis']);
  const colPackaging = findColumnIndex(headersLower, ['packaging_en', 'packaging', 'unit', 'satuan']);
  const colVariant = findColumnIndex(headersLower, ['variant', 'varian', 'flavor', 'rasa']);
  const colPrice = findColumnIndex(headersLower, ['price', 'harga', 'estimated_price', 'harga_jual']);

  const completeItems: ParsedCatalogCsvItem[] = [];
  const barcodeOnlyItems: ParsedCatalogCsvItem[] = [];
  const seenBarcodes = new Set<string>();
  let skippedEmptyRows = 0;
  let totalDataRows = 0;

  for (let i = headerLineIdx + 1; i < lines.length && totalDataRows < maxRows; i++) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) {
      skippedEmptyRows++;
      continue;
    }

    const cols = splitDelimitedLine(rawLine, delimiter);
    const barcode = colCode >= 0 ? normalizeImportBarcode(cols[colCode] || '') : '';

    // Guard against embedded multiline text fragments in OpenFoodFacts TSV (e.g. ingredients split across newlines)
    if (isOpenFoodFacts && cols.length < 15 && !/^[0-9]{4,20}$/.test(barcode)) {
      skippedEmptyRows++;
      continue;
    }

    totalDataRows++;

    const isMeaningfulName = (val: string): boolean => {
      if (!val || val.length < 2) return false;
      const stripped = val.replace(/[-_.,/\\:;'"`~!?*#\s]/g, '');
      if (!stripped) return false;
      if (/^(n\/?a|none|null|unknown|untitled|undefined|test)$/i.test(val.trim())) return false;
      return true;
    };

    let primaryName = '';
    for (const idx of nameColIndices) {
      const candidate = trimLimit(cols[idx] || '', MAX_NAME_LEN);
      if (isMeaningfulName(candidate)) {
        primaryName = candidate;
        break;
      }
    }
    let fallbackName = '';
    if (!primaryName) {
      for (const idx of genericNameColIndices) {
        const candidate = trimLimit(cols[idx] || '', MAX_NAME_LEN);
        if (isMeaningfulName(candidate)) {
          fallbackName = candidate;
          break;
        }
      }
    }

    const brandRaw = colBrand >= 0 ? trimLimit((cols[colBrand] || '').split(',')[0] || '', MAX_META_LEN) : '';
    const name = primaryName || fallbackName;
    const rawCatPrimary = colCategoryEn >= 0 ? cols[colCategoryEn] || '' : '';
    const rawCatSecondary = colCategoryFallback >= 0 ? cols[colCategoryFallback] || '' : '';
    const rawCategory = trimLimit(rawCatPrimary || rawCatSecondary, 180);
    const sizeLabel = colQty >= 0 ? trimLimit(cols[colQty] || '', MAX_SIZE_LEN) : '';
    const packaging = colPackaging >= 0 ? trimLimit(cols[colPackaging] || '', MAX_UNIT_LEN) : '';
    const variant = colVariant >= 0 ? trimLimit(cols[colVariant] || '', MAX_META_LEN) : '';
    const rawPrice = colPrice >= 0 ? (cols[colPrice] || '').replace(/[^\d.]/g, '') : '';
    const estimatedPrice = rawPrice && Number(rawPrice) > 0 ? Number(rawPrice).toFixed(2) : '0.00';

    // Skip rows that have neither barcode nor name
    if (!barcode && !name) {
      skippedEmptyRows++;
      continue;
    }

    // Deduplicate identical barcodes within the same CSV file
    if (barcode) {
      if (seenBarcodes.has(barcode)) continue;
      seenBarcodes.add(barcode);
    }

    if (!name && barcode) {
      barcodeOnlyItems.push({
        barcode,
        name: '',
        category: 'Perlu Dilengkapi',
        productType: 'Belum Teridentifikasi',
        brand: brandRaw,
        variant,
        sizeLabel,
        unit: inferUnitFromSize(sizeLabel, packaging),
        estimatedPrice,
        rawCategory,
        sourceRow: i + 1,
        needsEnrichment: true,
      });
      continue;
    }

    const mapped = mapToIndonesianCategory(rawCategory, `${name} ${brandRaw}`);
    const unit =
      !isOpenFoodFacts && packaging && packaging.length <= 20
        ? packaging
        : inferUnitFromSize(sizeLabel, packaging);

    completeItems.push({
      barcode,
      name,
      category: mapped.category,
      productType: mapped.productType,
      brand: brandRaw,
      variant,
      sizeLabel,
      unit: trimLimit(unit || 'Pcs', MAX_UNIT_LEN),
      estimatedPrice,
      rawCategory,
      sourceRow: i + 1,
      needsEnrichment: false,
    });
  }

  // Sort strictly by category (A-Z), then product name (A-Z)
  completeItems.sort((a, b) => {
    const catCmp = a.category.localeCompare(b.category, 'id-ID');
    if (catCmp !== 0) return catCmp;
    return a.name.localeCompare(b.name, 'id-ID');
  });

  barcodeOnlyItems.sort((a, b) => a.barcode.localeCompare(b.barcode));

  // Build grouped summary by category
  const groupMap = new Map<string, { count: number; sampleNames: string[] }>();
  for (const item of completeItems) {
    const existing = groupMap.get(item.category) || { count: 0, sampleNames: [] };
    existing.count++;
    if (existing.sampleNames.length < 4) {
      existing.sampleNames.push(item.name);
    }
    groupMap.set(item.category, existing);
  }

  const categoryGroups: CategoryGroupSummary[] = Array.from(groupMap.entries())
    .map(([category, info]) => ({
      category,
      count: info.count,
      sampleNames: info.sampleNames,
    }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, 'id-ID'));

  return {
    delimiter,
    totalDataRows,
    skippedEmptyRows,
    completeItems,
    barcodeOnlyItems,
    categoryGroups,
    detectedFormat: isOpenFoodFacts ? 'OPENFOODFACTS' : 'STANDARD_CSV',
  };
}
