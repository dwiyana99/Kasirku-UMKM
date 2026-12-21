import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectCsvDelimiter,
  mapToIndonesianCategory,
  normalizeImportBarcode,
  parseCatalogCsvText,
} from './csv-catalog-importer';

test('detectCsvDelimiter identifies tab, semicolon, and comma delimiters accurately', () => {
  assert.equal(detectCsvDelimiter('code\tproduct_name\tbrands\tcategories_en'), '\t');
  assert.equal(detectCsvDelimiter('barcode;nama_barang;kategori;harga'), ';');
  assert.equal(detectCsvDelimiter('barcode,name,category,price'), ',');
});

test('normalizeImportBarcode cleans quotes, spaces, and Excel scientific notation', () => {
  assert.equal(normalizeImportBarcode('  "8992770094117"  '), '8992770094117');
  assert.equal(normalizeImportBarcode('8.99277E+12'), '8992770000000');
  assert.equal(normalizeImportBarcode('   '), '');
});

test('parseCatalogCsvText parses OpenFoodFacts TSV, groups by Indonesian categories, sorts A-Z, and separates barcode-only rows', () => {
  const sampleTsv = [
    'code\tproduct_name\tbrands\tquantity\tcategories_en\tpackaging_en',
    '8991002101234\tKopi Kapal Api Special\tKapal Api\t165 g\tBeverages, Coffee\tSachet',
    '8998866200578\tIndomie Goreng Original\tIndomie\t85 g\tInstant noodles\tPlastic',
    '8999999000001\t\t\t\t\t',
    '8992775210101\tSusu Ultra Milk Cokelat\tUltra Milk\t250 ml\tDairies, Milk\tTetra Pak',
    '8991002101234\tDuplicate Barcode Row\tKapal Api\t165 g\tBeverages\tSachet',
    '\t\t\t\t\t',
  ].join('\n');

  const parsed = parseCatalogCsvText(sampleTsv);
  assert.equal(parsed.detectedFormat, 'OPENFOODFACTS');
  assert.equal(parsed.delimiter, '\t');
  assert.equal(parsed.completeItems.length, 3);
  assert.equal(parsed.barcodeOnlyItems.length, 1);
  assert.equal(parsed.barcodeOnlyItems[0].barcode, '8999999000001');
  assert.equal(parsed.barcodeOnlyItems[0].needsEnrichment, true);

  // Sorted by category A-Z: Mie & Pasta -> Minuman -> Susu & Olahan
  assert.deepEqual(
    parsed.completeItems.map((i) => i.category),
    ['Mie & Pasta', 'Minuman', 'Susu & Olahan']
  );
  assert.equal(parsed.categoryGroups.length, 3);
});

test('parseCatalogCsvText supports standard CSV with optional/blank barcodes (nullable DB alignment)', () => {
  const csv = [
    'barcode,nama_barang,kategori,merek,ukuran,satuan,harga',
    ',Gula Pasir Curah,Bumbu Masak,,1 kg,Kg,17500',
    '8991234567890,Kecap Bango Manis,Sauces,Bango,135 ml,Botol,12000',
  ].join('\n');

  const parsed = parseCatalogCsvText(csv);
  assert.equal(parsed.detectedFormat, 'STANDARD_CSV');
  assert.equal(parsed.completeItems.length, 2);
  const blankBarcodeItem = parsed.completeItems.find((i) => i.name === 'Gula Pasir Curah');
  assert.ok(blankBarcodeItem);
  assert.equal(blankBarcodeItem.barcode, '');
  assert.equal(blankBarcodeItem.category, 'Bumbu & Bahan Pokok');
});

test('mapToIndonesianCategory maps common food & retail terms cleanly', () => {
  assert.equal(mapToIndonesianCategory('Snacks, Biscuits', 'Oreo').category, 'Makanan Ringan');
  assert.equal(mapToIndonesianCategory('', 'Sabun Mandi Lifebuoy').category, 'Perawatan & Kebersihan');
});

test('parseCatalogCsvText handles multi-language OpenFoodFacts TSV (product_name_id/en/fr) and skips multiline fragments', () => {
  const header = [
    'code', 'lc', 'product_name_en', 'product_name_fr', 'product_name_id',
    'quantity', 'brands', 'categories',
    'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8',
  ].join('\t');
  const rowId = ['8998866200318', 'id', '', '', 'Kecap Manis Bango', '220 ml', 'Bango', 'Sauces', '', '', '', '', '', '', '', ''].join('\t');
  const rowFr = ['3760100173024', 'fr', '', 'Jus de Pomme Bio', '', '1 L', 'Bio', 'Beverages', '', '', '', '', '', '', '', ''].join('\t');
  const rowFragment = '_Balacan_, contains shrimp paste';
  const rowBarcodeOnly = ['8999999001122', 'id', '', '', '', '', '', '', '', '', '', '', '', '', '', ''].join('\t');

  const res = parseCatalogCsvText([header, rowId, rowFr, rowFragment, rowBarcodeOnly].join('\n'));
  assert.equal(res.detectedFormat, 'OPENFOODFACTS');
  assert.equal(res.completeItems.length, 2);
  assert.equal(res.barcodeOnlyItems.length, 1);
  assert.equal(res.barcodeOnlyItems[0].barcode, '8999999001122');
  assert.ok(res.completeItems.some((item) => item.name === 'Kecap Manis Bango'));
  assert.ok(res.completeItems.some((item) => item.name === 'Jus de Pomme Bio' && item.category === 'Minuman'));
});

