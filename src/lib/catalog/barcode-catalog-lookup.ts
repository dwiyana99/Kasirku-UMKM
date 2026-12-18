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
  buildSuggestedProductName,
  findMatchingPresetGroup,
  getBrandsForSelection,
  getEffectiveTaxonomy,
  getProductTypesForCategory,
  getSizesForSelection,
  getUnitsForSelection,
  getVariantsForSelection,
} from './taxonomy-presets.ts';
import {
  getLocalMasterCatalogMetaFast,
  lookupLocalMasterCatalogByBarcode,
  queuePendingMasterContribution,
  searchLocalMasterCatalog,
} from '../offline/local-master-catalog.ts';

import type {
  RemoteBarcodeLookupResult,
  RemoteBarcodeLookupSource,
  RemoteBarcodeProductPayload,
} from './web-barcode-fallback.ts';

export type BarcodeLookupSource =
  | 'STORE_EXISTING'
  | 'MASTER_CATALOG_DB'
  | 'VERIFIED_ID_REGISTRY'
  | 'LEARNED_STORE_CACHE'
  | 'OPEN_FOOD_FACTS'
  | 'OPEN_BEAUTY_FACTS'
  | 'OPEN_PRODUCTS_FACTS'
  | 'OPEN_PET_FOOD_FACTS'
  | 'UPC_ITEM_DB'
  | 'GOOGLE_WEB_SEARCH'
  | 'NONE';

export interface BarcodeTaxonomyHint {
  barcode: string;
  name: string;
  categoryName: string;
  productType: string;
  brand: string;
  variant?: string;
  sizeLabel: string;
  unit: string;
  isTaxExempt: boolean;
  source: Exclude<BarcodeLookupSource, 'STORE_EXISTING' | 'NONE'>;
}

export type RemoteBarcodeApiProduct = RemoteBarcodeProductPayload;

export type RemoteBarcodeApiResponse = RemoteBarcodeLookupResult;

export interface ResolvedBarcodeAutofill {
  found: boolean;
  barcode: string;
  source: BarcodeLookupSource;
  existingStoreProduct?: Product | null;
  categoryId?: string;
  categoryName?: string;
  productType?: string;
  brand?: string;
  variant?: string;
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
  variant?: string;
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
    name: 'Indomie Goreng Original 85 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Indomie',
    variant: 'Goreng Original',
    sizeLabel: '85 gram',
    unit: 'pcs',
  },
  {
    barcode: '0089686170795',
    name: 'Indomie Goreng Paket 5 425 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Indomie',
    variant: 'Goreng Paket 5',
    sizeLabel: '425 gram',
    unit: 'pack',
  },
  {
    barcode: '8994963002824',
    name: 'Indomie Rasa Ayam 70 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Indomie',
    variant: 'Rasa Ayam',
    sizeLabel: '70 gram',
    unit: 'pcs',
  },
  {
    barcode: '8998866200301',
    name: 'Mie Sedaap Goreng 90 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Mie Instan',
    brand: 'Mie Sedaap',
    variant: 'Goreng',
    sizeLabel: '90 gram',
    unit: 'pcs',
  },
  {
    barcode: '8992696404441',
    name: 'Bear Brand Susu Steril 189 ml',
    categoryName: 'Kopi, Teh & Susu',
    productType: 'Susu UHT & Steril',
    brand: 'Bear Brand',
    variant: 'Susu Steril',
    sizeLabel: '189 ml',
    unit: 'kaleng',
  },
  {
    barcode: '8998009010613',
    name: 'Ultra Milk Full Cream 1 liter',
    categoryName: 'Kopi, Teh & Susu',
    productType: 'Susu UHT & Steril',
    brand: 'Ultra Milk',
    variant: 'Full Cream',
    sizeLabel: '1 liter',
    unit: 'kotak',
  },
  {
    barcode: '8997240600041',
    name: 'Oatside Oat Milk Barista 1 liter',
    categoryName: 'Kopi, Teh & Susu',
    productType: 'Susu UHT & Steril',
    brand: 'Oatside',
    variant: 'Oat Milk Barista',
    sizeLabel: '1 liter',
    unit: 'kotak',
  },
  {
    barcode: '8996001600269',
    name: 'Le Minerale Air Mineral 600 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Le Minerale',
    variant: 'Air Mineral',
    sizeLabel: '600 ml',
    unit: 'botol',
  },
  {
    barcode: '8996001600375',
    name: 'Le Minerale Air Mineral 330 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Le Minerale',
    variant: 'Air Mineral',
    sizeLabel: '330 ml',
    unit: 'botol',
  },
  {
    barcode: '8996001600399',
    name: 'Le Minerale Air Mineral 1.5 liter',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Le Minerale',
    variant: 'Air Mineral',
    sizeLabel: '1.5 liter',
    unit: 'botol',
  },
  {
    barcode: '8886008101053',
    name: 'Aqua Air Mineral 600 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Aqua',
    variant: 'Air Mineral',
    sizeLabel: '600 ml',
    unit: 'botol',
  },
  {
    barcode: '8886008101091',
    name: 'Aqua Air Mineral 1.5 liter',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Aqua',
    variant: 'Air Mineral',
    sizeLabel: '1.5 liter',
    unit: 'botol',
  },
  {
    barcode: '8996129809131',
    name: 'Cleo Air Murni 220 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Cleo',
    variant: 'Air Murni',
    sizeLabel: '220 ml (Gelas)',
    unit: 'gelas',
  },
  {
    barcode: '8998866632287',
    name: 'Aquviva Air Mineral 600 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Air Mineral',
    brand: 'Aquviva',
    variant: 'Air Mineral',
    sizeLabel: '600 ml',
    unit: 'botol',
  },
  {
    barcode: '8996001600146',
    name: 'Teh Pucuk Harum Jasmine 350 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Teh Pucuk Harum',
    variant: 'Jasmine',
    sizeLabel: '350 ml',
    unit: 'botol',
  },
  {
    barcode: '8996006858030',
    name: 'Teh Botol Sosro Less Sugar 450 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Teh Botol Sosro',
    variant: 'Less Sugar',
    sizeLabel: '450 ml',
    unit: 'botol',
  },
  {
    barcode: '8997035563414',
    name: 'Pocari Sweat Original 500 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Minuman Isotonik & Energi',
    brand: 'Pocari Sweat',
    variant: 'Original',
    sizeLabel: '500 ml',
    unit: 'botol',
  },
  {
    barcode: '8997035563544',
    name: 'Pocari Sweat Original 350 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Minuman Isotonik & Energi',
    brand: 'Pocari Sweat',
    variant: 'Original',
    sizeLabel: '350 ml',
    unit: 'botol',
  },
  {
    barcode: '8997009510123',
    name: 'You C1000 Orange Water 500 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Minuman Isotonik & Energi',
    brand: 'You C1000',
    variant: 'Orange Water',
    sizeLabel: '500 ml',
    unit: 'botol',
  },
  {
    barcode: '8996001440124',
    name: 'Energen Vanilla 30 gram',
    categoryName: 'Telur, Roti & Sarapan',
    productType: 'Sereal & Minuman Sarapan',
    brand: 'Energen',
    variant: 'Vanilla',
    sizeLabel: '30 gram (Sachet)',
    unit: 'sachet',
  },
  {
    barcode: '8996001440049',
    name: 'Energen Coklat 30 gram',
    categoryName: 'Telur, Roti & Sarapan',
    productType: 'Sereal & Minuman Sarapan',
    brand: 'Energen',
    variant: 'Coklat',
    sizeLabel: '30 gram (Sachet)',
    unit: 'sachet',
  },
  {
    barcode: '8997020180961',
    name: 'Quaker Oat 3 in 1 Oats Vanilla 200 gram',
    categoryName: 'Mie & Makanan Instan',
    productType: 'Bubur & Oatmeal Instan',
    brand: 'Quaker Oat',
    variant: '3 in 1 Oats Vanilla',
    sizeLabel: '200 gram',
    unit: 'sachet',
  },
  {
    barcode: '8992770094117',
    name: 'Saori Saus Tiram 135 ml',
    categoryName: 'Bumbu & Masakan',
    productType: 'Kecap & Saus Sambal',
    brand: 'Saori Saus Tiram',
    variant: 'Saus Tiram',
    sizeLabel: '135 ml',
    unit: 'sachet',
  },
  {
    barcode: '8996001301142',
    name: 'Roma Kelapa Biskuit Kelapa 240 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Biskuit, Wafer & Cokelat',
    brand: 'Roma Kelapa',
    variant: 'Biskuit Kelapa',
    sizeLabel: '240 gram',
    unit: 'pack',
  },
  {
    barcode: '8996001302620',
    name: 'Roma Malkist Crackers 120 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Biskuit, Wafer & Cokelat',
    brand: 'Roma Malkist',
    variant: 'Crackers',
    sizeLabel: '120 gram',
    unit: 'pack',
  },
  {
    barcode: '8992760221028',
    name: 'Oreo Original Vanilla 120 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Biskuit, Wafer & Cokelat',
    brand: 'Oreo',
    variant: 'Original Vanilla',
    sizeLabel: '120 gram',
    unit: 'pack',
  },
  {
    barcode: '8992760121014',
    name: 'Oreo Vanilla Mini 27 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Biskuit, Wafer & Cokelat',
    brand: 'Oreo',
    variant: 'Vanilla Mini',
    sizeLabel: '27 gram',
    unit: 'pcs',
  },
  {
    barcode: '8996001321188',
    name: 'Kopiko Coffee Candy 5 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Permen & Es Krim',
    brand: 'Kopiko',
    variant: 'Coffee Candy',
    sizeLabel: '5 gram',
    unit: 'pcs',
  },
  {
    barcode: '8996001330722',
    name: 'Kopiko Coffee Candy 175 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Permen & Es Krim',
    brand: 'Kopiko',
    variant: 'Coffee Candy',
    sizeLabel: '175 gram',
    unit: 'pack',
  },
  {
    barcode: '8996001330739',
    name: 'Kopiko Cappuccino 120 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Permen & Es Krim',
    brand: 'Kopiko',
    variant: 'Cappuccino',
    sizeLabel: '120 gram',
    unit: 'pack',
  },
  {
    barcode: '8991102222006',
    name: 'Teh Gelas Original 180 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Teh Gelas',
    variant: 'Original',
    sizeLabel: '180 ml (Cup)',
    unit: 'cup',
  },
  {
    barcode: '8991102222211',
    name: 'Teh Gelas Big Cup 300 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Teh Gelas',
    variant: 'Big Cup',
    sizeLabel: '300 ml',
    unit: 'cup',
  },
  {
    barcode: '8996006841018',
    name: 'Fruit Tea Apel 350 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Fruit Tea',
    variant: 'Apel',
    sizeLabel: '350 ml',
    unit: 'botol',
  },
  {
    barcode: '8996006862099',
    name: 'Fruit Tea Blackcurrant 500 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Fruit Tea',
    variant: 'Blackcurrant',
    sizeLabel: '500 ml',
    unit: 'botol',
  },
  {
    barcode: '8997009781110',
    name: 'Hydro Coco Original 250 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Hydro Coco',
    variant: 'Original',
    sizeLabel: '250 ml',
    unit: 'kotak',
  },
  {
    barcode: '8997009781493',
    name: 'Hydro Coco Original 500 ml',
    categoryName: 'Minuman Kemasan',
    productType: 'Teh & Minuman Siap Minum',
    brand: 'Hydro Coco',
    variant: 'Original',
    sizeLabel: '500 ml',
    unit: 'kotak',
  },
  {
    barcode: '0089686598766',
    name: 'Chitato Sapi Panggang 68 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Keripik & Snack Gurih',
    brand: 'Chitato',
    variant: 'Sapi Panggang',
    sizeLabel: '68 gram',
    unit: 'pcs',
  },
  {
    barcode: '0089686732009',
    name: 'Chitato Keju Supreme 68 gram',
    categoryName: 'Camilan & Biskuit',
    productType: 'Keripik & Snack Gurih',
    brand: 'Chitato',
    variant: 'Keju Supreme',
    sizeLabel: '68 gram',
    unit: 'pcs',
  },
  {
    barcode: '8999999100506',
    name: 'Kecap Bango Kecap Manis 275 ml',
    categoryName: 'Bumbu & Masakan',
    productType: 'Kecap & Saus Sambal',
    brand: 'Kecap Bango',
    variant: 'Kecap Manis',
    sizeLabel: '275 ml',
    unit: 'botol',
  },
  {
    barcode: '8999999012625',
    name: 'Kecap Bango Kecap Manis 520 ml',
    categoryName: 'Bumbu & Masakan',
    productType: 'Kecap & Saus Sambal',
    brand: 'Kecap Bango',
    variant: 'Kecap Manis',
    sizeLabel: '520 ml',
    unit: 'pouch',
  },
  {
    barcode: '8998898101447',
    name: 'Tolak Angin Cair Dewasa 15 ml',
    categoryName: 'Obat Bebas & P3K',
    productType: 'Obat Masuk Angin, Flu & Batuk',
    brand: 'Tolak Angin',
    variant: 'Cair Dewasa',
    sizeLabel: '15 ml (Sachet)',
    unit: 'sachet',
  },
  {
    barcode: '8998898101416',
    name: 'Tolak Angin Cair Dewasa 1 Box (12 sachet)',
    categoryName: 'Obat Bebas & P3K',
    productType: 'Obat Masuk Angin, Flu & Batuk',
    brand: 'Tolak Angin',
    variant: 'Cair Dewasa',
    sizeLabel: '1 Box (12 sachet)',
    unit: 'box',
  },
  {
    barcode: '9300673894021',
    name: 'Panadol Regular (Biru) 1 Strip (10 kaplet)',
    categoryName: 'Obat Bebas & P3K',
    productType: 'Obat Demam, Sakit Kepala & Nyeri',
    brand: 'Panadol',
    variant: 'Regular (Biru)',
    sizeLabel: '1 Strip (10 kaplet)',
    unit: 'strip',
  },
  {
    barcode: '8992843103050',
    name: 'Betadine Antiseptic Solution 30 ml',
    categoryName: 'Obat Bebas & P3K',
    productType: 'Antiseptik, Plester & P3K',
    brand: 'Betadine',
    variant: 'Antiseptic Solution',
    sizeLabel: '30 ml',
    unit: 'botol',
  },
  {
    barcode: '8997021870014',
    name: 'FreshCare Citrus 10 ml',
    categoryName: 'Obat Bebas & P3K',
    productType: 'Minyak Angin, Balsem & Koyo',
    brand: 'FreshCare',
    variant: 'Citrus',
    sizeLabel: '10 ml',
    unit: 'botol',
  },
  {
    barcode: '8997021870052',
    name: 'FreshCare Strong / Hot 10 ml',
    categoryName: 'Obat Bebas & P3K',
    productType: 'Minyak Angin, Balsem & Koyo',
    brand: 'FreshCare',
    variant: 'Strong / Hot',
    sizeLabel: '10 ml',
    unit: 'botol',
  },
  {
    barcode: '8997021870090',
    name: 'FreshCare Lavender 10 ml',
    categoryName: 'Obat Bebas & P3K',
    productType: 'Minyak Angin, Balsem & Koyo',
    brand: 'FreshCare',
    variant: 'Lavender',
    sizeLabel: '10 ml',
    unit: 'botol',
  },
  {
    barcode: '8999909096004',
    name: 'Sampoerna A Mild 16 Batang',
    categoryName: 'Gas, Galon & Obat Harian',
    productType: 'Rokok, Korek Api & Lilin',
    brand: 'Sampoerna Mild',
    variant: 'Original',
    sizeLabel: '16 batang',
    unit: 'bungkus',
  },
  {
    barcode: '8998989110167',
    name: 'Gudang Garam Surya 16 Batang',
    categoryName: 'Gas, Galon & Obat Harian',
    productType: 'Rokok, Korek Api & Lilin',
    brand: 'Gudang Garam Surya',
    variant: 'Filter 16',
    sizeLabel: '16 batang',
    unit: 'bungkus',
  },
  {
    barcode: '8991906101026',
    name: 'Djarum Super 16 Batang',
    categoryName: 'Gas, Galon & Obat Harian',
    productType: 'Rokok, Korek Api & Lilin',
    brand: 'Djarum Super',
    variant: 'Filter 16',
    sizeLabel: '16 batang',
    unit: 'bungkus',
  },
  {
    barcode: '8999909028234',
    name: 'Dji Sam Soe 234 Kretek 12 Batang',
    categoryName: 'Gas, Galon & Obat Harian',
    productType: 'Rokok, Korek Api & Lilin',
    brand: 'Dji Sam Soe',
    variant: '234 Kretek',
    sizeLabel: '12 batang',
    unit: 'bungkus',
  },
  {
    barcode: '8999909000544',
    name: 'Marlboro Filter Black 20 Batang',
    categoryName: 'Gas, Galon & Obat Harian',
    productType: 'Rokok, Korek Api & Lilin',
    brand: 'Marlboro',
    variant: 'Filter Black',
    sizeLabel: '20 batang',
    unit: 'bungkus',
  },
  {
    barcode: '8991389291078',
    name: 'Kertas HVS Sinar Dunia (SiDU) A4 70 gsm',
    categoryName: 'Kertas & ATK',
    productType: 'Kertas HVS (A4 & F4)',
    brand: 'Sinar Dunia (SiDU)',
    variant: 'A4',
    sizeLabel: '70 gsm (500 Lembar)',
    unit: 'rim',
  },
  {
    barcode: '8993242596955',
    name: 'Kertas HVS PaperOne A4 70 gsm',
    categoryName: 'Kertas & ATK',
    productType: 'Kertas HVS (A4 & F4)',
    brand: 'PaperOne',
    variant: 'A4',
    sizeLabel: '70 gsm (500 Lembar)',
    unit: 'rim',
  },
  {
    barcode: '8995026900804',
    name: 'Pulpen Standard AE7 Hitam 0.5 mm',
    categoryName: 'Kertas & ATK',
    productType: 'Pulpen, Pensil & Spidol',
    brand: 'Standard',
    variant: 'AE7 Hitam',
    sizeLabel: '0.5 mm',
    unit: 'pcs',
  },
  {
    barcode: '4970129727514',
    name: 'Spidol Whiteboard Snowman BG-12 Hitam',
    categoryName: 'Kertas & ATK',
    productType: 'Pulpen, Pensil & Spidol',
    brand: 'Snowman',
    variant: 'Whiteboard BG-12 Hitam',
    sizeLabel: 'Standar',
    unit: 'pcs',
  },
  {
    barcode: '8993988055174',
    name: 'Correction Tape Joyko CT-522 12m',
    categoryName: 'Kertas & ATK',
    productType: 'Gunting, Cutter, Penggaris & Tipe-X',
    brand: 'Joyko',
    variant: 'CT-522',
    sizeLabel: '12 meter x 5 mm',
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

const KNOWN_ID_BRAND_EXTRACTOR = [
  'Frisian Flag',
  'Susu Bendera',
  'Tolak Angin',
  'Antangin',
  'Indomie',
  'Mie Sedaap',
  'Pop Mie',
  'Kapal Api',
  'Good Day',
  'Torabika',
  'Nescafé',
  'Nescafe',
  'Indocafe',
  'Luwak',
  'Le Minerale',
  'Aqua',
  'Teh Pucuk Harum',
  'Teh Botol Sosro',
  'Teh Gelas',
  'Fruit Tea',
  'Frestea',
  'Pocari Sweat',
  'Bear Brand',
  'Ultra Milk',
  'Indomilk',
  'Dancow',
  'Oatside',
  'Greenfields',
  'Cimory',
  'Yakult',
  'Bimoli',
  'SunCo',
  'Filma',
  'Sania',
  'Tropical',
  'Minyakita',
  'Gulaku',
  'Kecap Bango',
  'Bango',
  'Saori',
  'Royco',
  'Masako',
  'Sasa',
  'Ajinomoto',
  'Sari Roti',
  'Blue Band',
  'Roma',
  'Oreo',
  'Nabati',
  'Tango',
  'Kopiko',
  'Chitato',
  'Qtela',
  'Taro',
  'Garuda',
  'Dua Kelinci',
  'Panadol',
  'Bodrexin',
  'Bodrex',
  'Promag',
  'Betadine',
  'FreshCare',
  'Pepsodent',
  'Ciptadent',
  'Sensodyne',
  'Close Up',
  'Lifebuoy',
  'Lux',
  'Nuvo',
  'Biore',
  'Dettol',
  'Sunsilk',
  'Pantene',
  'Clear',
  'Dove',
  'Vaseline',
  'Ponds',
  "Pond's",
  'Garnier',
  'Wardah',
  "Shinzu'i",
  'Shinzui',
  'Poise',
  'Pixy',
  'Gatsby',
  'Miranda',
  'Cussons',
  'Cusson',
  'My Baby',
  'Zwitsal',
  'Sleek Baby',
  'Doremi',
  'MamyPoko',
  'Sweety',
  'Charm',
  'Laurier',
  'Rinso',
  'Molto',
  'Sunlight',
  'Mama Lemon',
  'So Klin',
  'Attack',
  'Daia',
  'Downy',
  'Wipol',
  'Vixal',
  'Baygon',
  'Whiskas',
  'Royal Canin',
  'Pedigree',
  'Me-O',
  'Joyko',
  'Kenko',
  'Faber-Castell',
  'Snowman',
  'Some By Mi',
  'Scora',
  'Satto',
  'Nivea',
  'Marina',
  'Sariayu',
  'Viva',
  'Herborist',
  'Makarizo',
  'Kahf',
  'Implora',
  'Hanasui',
  'Azarine',
  'Facetology',
  'The Originote',
  'Glad2Glow',
  'G2G',
  'Pigeon',
  'Kodomo',
  'Rejoice',
  'Head & Shoulders',
  'Casablanca',
  'Enchanteur',
  'Rexona',
  'SKIN1004',
  'Xi Xiu',
  'RDL',
  'Bizarre',
  'MBK',
  'Scarlett',
  'Emina',
  'Somethinc',
  'Soffel',
  'Autan',
  'Herocyn',
  'La Roche Posay',
  'CeraVe',
  'Paws N Tails',
  'Natur',
  'Sampoerna',
  'Dji Sam Soe',
  'Gudang Garam',
  'Djarum',
  'LA Bold',
  'LA Lights',
  'Marlboro',
  'Clas Mild',
  'Dunhill',
  'Esse',
  'Camel',
  'WIN',
  'Korek Cricket',
  'Cricket',
  'Tokai',
  'Sinar Dunia',
  'SiDU',
  'PaperOne',
  'Paperline',
  'Kiky',
  'Standard',
  'Staedtler',
  'Pilot',
  'Daimaru',
  'UHU',
  'Philips',
  'Insto',
  'Hot in Cream',
  'Mixagrip',
  'Paramex',
  'Oskadon',
  'Cap Lang',
  'Segitiga Biru',
  'Kara',
  'Sariwangi',
  'Sajiku',
  'Ladaku',
  'Paseo',
  'HIT',
  'Vape',
  'ABC',
];

function extractBrandFallback(cleanName: string): string {
  const lower = cleanName.toLowerCase();
  for (const b of KNOWN_ID_BRAND_EXTRACTOR) {
    const escaped = b.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return b === 'Cusson' ? 'Cussons' : b === 'Shinzui' ? "Shinzu'i" : b === 'Nescafe' ? 'Nescafé' : b;
    }
  }
  return '';
}

export function normalizeQuantityLabel(rawQty: string): {
  sizeLabel: string;
  unitKind: 'ml' | 'liter' | 'gram' | 'kg' | 'pcs' | '';
} {
  const clean = rawQty.trim();
  if (!clean) return { sizeLabel: '', unitKind: '' };

  const match = clean.match(
    /(\d+(?:[.,]\d+)?)\s*(ml|l|liter|lt|g|gr|gram|kg|pcs|sachet|bungkus|kaplet|kapsul|tablet|strip|lembar)\b/i
  );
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
 * Deterministically classifies an Open*Facts / Web Search product payload into Indonesian
 * KasirAkun taxonomy (Kategori -> Jenis -> Merek -> Varian -> Ukuran -> Satuan) using 0 AI tokens.
 */
export function inferTaxonomyHintFromOpenFoodFacts(
  barcode: string,
  product: RemoteBarcodeApiProduct,
  resolvedSource: Exclude<RemoteBarcodeLookupSource, 'NONE'> = 'OPEN_FOOD_FACTS'
): BarcodeTaxonomyHint {
  const cleanName = (product.productName || '').trim();
  const explicitBrand =
    (product.brands || '')
      .split(',')
      .map((b) => b.trim())
      .find(Boolean) || '';
  const primaryBrand = explicitBrand || extractBrandFallback(cleanName);
  const rawQty = (product.quantity || '').trim();
  const inferredQtyFromTitle = rawQty
    ? normalizeQuantityLabel(rawQty)
    : normalizeQuantityLabel(cleanName);
  const sizeLabel = inferredQtyFromTitle.unitKind
    ? inferredQtyFromTitle.sizeLabel
    : rawQty
    ? normalizeQuantityLabel(rawQty).sizeLabel
    : '';
  const unitKind = inferredQtyFromTitle.unitKind;

  const tagsJoined = (product.categoriesTags || []).join(' ').toLowerCase();
  const searchBlob = `${cleanName} ${primaryBrand} ${tagsJoined} ${product.snippetHint || ''}`.toLowerCase();

  let categoryName = 'Camilan & Biskuit';
  let productType = '';
  let unit = 'pcs';
  let isTaxExempt = false;

  // Check Cigarette/Tobacco, ATK/Stationery, Electronics, Pet Care, Baby Care, OTC Medicine BEFORE generic food/cosmetic words
  if (/\brokok\b|\bkretek\b|cigarettes?|tobacco|sampoerna|dji sam soe|gudang garam|djarum|marlboro|clas mild|dunhill|\besse\b|la bold|la lights|win kretek|surya kaleng|korek api|korek cricket|tokai/.test(searchBlob)) {
    categoryName = 'Gas, Galon & Obat Harian';
    productType = 'Rokok, Korek Api & Lilin';
    unit = /kaleng|50\s*batang/.test(searchBlob) ? 'kaleng' : /korek|tokai|cricket/.test(searchBlob) ? 'pcs' : 'bungkus';
  } else if (/kertas hvs|paperone|paper one|\bsidu\b|sinar dunia|paperline|kiky|buku tulis|nota kontan|kertas struk|thermal|pulpen|ballpoint|gel ink pen|pensil|\b2b\b|spidol|snowman|faber-castell|faber castell|staedtler|joyko|kenko|daimaru|lakban|correction tape|cutter|stapler|staples|penghapus|eraser|\buhu\b|povinal|kalkulator/.test(searchBlob)) {
    categoryName = 'Kertas & ATK';
    if (/\bf4\b|\bfolio\b/.test(searchBlob) && /hvs|kertas|paper|70|75|80/.test(searchBlob)) {
      productType = 'Folio (F4)';
      unit = 'rim';
    } else if (/\ba4\b/.test(searchBlob) && /hvs|kertas|paper|copy paper|70|75|80/.test(searchBlob)) {
      productType = 'A4';
      unit = 'rim';
    } else if (/buku tulis|nota kontan|amplop/.test(searchBlob)) {
      productType = 'Buku Tulis, Nota & Amplop';
      unit = 'pcs';
    } else if (/thermal|struk|map|binder/.test(searchBlob)) {
      productType = 'Map, Binder & Kertas Struk Thermal';
      unit = /thermal|struk/.test(searchBlob) ? 'roll' : 'pcs';
    } else if (/lakban|isolasi|tape|lem|\buhu\b|povinal|stapler|staples/.test(searchBlob)) {
      productType = 'Lakban, Lem & Staples';
      unit = /lakban|isolasi|double tape/.test(searchBlob) ? 'roll' : /staples|no\.?\s*10/.test(searchBlob) ? 'box' : 'pcs';
    } else if (/cutter|gunting|penggaris|correction|tipe-x|penghapus|eraser|kalkulator/.test(searchBlob)) {
      productType = 'Gunting, Cutter, Penggaris & Tipe-X';
      unit = 'pcs';
    } else {
      productType = 'Pulpen, Pensil & Spidol';
      unit = 'pcs';
    }
  } else if (/led bulb|lampu led|philips led|hannochs|baterai|\balkaline\b/.test(searchBlob)) {
    categoryName = 'Elektronik Harian & Aksesoris HP';
    productType = 'Baterai & Lampu LED';
    unit = /baterai|alkaline/.test(searchBlob) ? 'pack' : 'pcs';
  } else if (/pet|whiskas|royal canin|pedigree|me-o|bolt|cat food|dog food|makanan kucing|makanan anjing|kutu hewan|paws n tails/.test(searchBlob)) {
    categoryName = 'Makanan & Kebutuhan Hewan';
    productType = /pasir|litter/.test(searchBlob) ? 'Pasir & Perawatan Hewan' : 'Makanan Kucing & Hewan';
    unit = 'pack';
  } else if (/tolak angin|antangin|panadol|bodrex|promag|diapet|betadine|betadin|hansaplast|freshcare|vicks|paracetamol|obat|kaplet|tablet sakit|maag|vitamin|blackmores|enervon|imboost|sakatonik|fatigon|sangobion|neurobion|suplemen|insto|rohto|tetes mata|hot in cream|oskadon|mixagrip|paramex|counterpain|salonpas|minyak kayu putih|cap lang/.test(searchBlob)) {
    if (/vitamin|suplemen|blackmores|enervon|imboost|sakatonik|fatigon|sangobion|neurobion|l-men|ensure|biotin/.test(searchBlob)) {
      categoryName = 'Skincare, Kosmetik & Vitamin';
      productType = 'Vitamin & Suplemen Harian';
      unit = /botol|sirup|ml/.test(searchBlob) ? 'botol' : 'pack';
    } else {
      categoryName = 'Obat Bebas & P3K';
      productType = /panadol|bodrex|paracetamol|oskadon|paramex|sakit kepala|demam/.test(searchBlob)
        ? 'Obat Demam, Sakit Kepala & Nyeri'
        : /promag|diapet|maag|pencernaan|norit/.test(searchBlob)
        ? 'Obat Maag, Diare & Pencernaan'
        : /betadine|betadin|hansaplast|antiseptik|plester|luka|insto|rohto|tetes mata/.test(searchBlob)
        ? 'Antiseptik, Plester & P3K'
        : /freshcare|minyak angin|balsem|koyo|hot in cream|counterpain|salonpas|kayu putih/.test(searchBlob)
        ? 'Minyak Angin, Balsem & Koyo'
        : 'Obat Masuk Angin, Flu & Batuk';
      unit = /ml|botol|sirup|tetes mata/.test(searchBlob) ? 'botol' : /tube|gram/.test(searchBlob) && /cream|balsem/.test(searchBlob) ? 'tube' : /strip|blister/.test(searchBlob) ? 'strip' : 'box';
    }
  } else if (/my baby|cussons|cusson|zwitsal|sleek baby|mamypoko|sweety|cerelac|promina|popok|diaper|minyak telon|bedak bayi/.test(searchBlob)) {
    if (/cerelac|promina|yummy bites|bubur bayi|biskuit bayi/.test(searchBlob)) {
      categoryName = 'Kebutuhan Bayi & Anak';
      productType = 'Makanan Bayi & Bubur Tim';
      unit = 'pack';
    } else if (/mamypoko|sweety|popok|diaper/.test(searchBlob)) {
      categoryName = 'Kebutuhan Bayi & Anak';
      productType = 'Popok Bayi & Tisu Basah';
      unit = 'pack';
    } else {
      categoryName = 'Kebutuhan Bayi & Anak';
      productType = 'Minyak Telon & Perawatan Bayi';
      unit = 'botol';
    }
  } else if (/facial tissue|tissue basah|tisu basah|saniter|titi facial|anggun tissue|\btissue\b|\btisu\b|\bpaseo\b|baygon|\bhit\b|fumakilla|vape\s*\d|detergents|detergent|laundry|rinso|daia|attack|so klin|molto|downy|sunlight|mama lemon|wipol|vixal|fogging/.test(searchBlob)) {
    categoryName = 'Kebersihan Rumah & Laundry';
    productType = /tissue|tisu|saniter|paseo|baygon|\bhit\b|vape|nyamuk|serangga/.test(searchBlob)
      ? 'Tisu & Pembasmi Serangga'
      : /sunlight|mama lemon|piring|lantai|wipol|vixal|fogging/.test(searchBlob)
      ? 'Sabun Cuci Piring & Lantai'
      : 'Deterjen & Pelembut Pakaian';
    unit = /baygon|\bhit\b|vape|aerosol/.test(searchBlob) ? 'kaleng' : /botol|spray/.test(searchBlob) ? 'botol' : /tissue|tisu|saniter|paseo/.test(searchBlob) ? 'pack' : 'pouch';
  } else if (/soaps|body-wash|milk bath|clean milk|cleansing milk|hair & body|sabun|lifebuoy|lux|nuvo|dettol|biore|shinzui|shinzu'i|shampoos|shampo|sampo|sunsilk|pantene|clear|zinc|toothpaste|pasta gigi|pepsodent|ciptadent|close up|sensodyne|moisturizer|facial foam|facial wash|body lotion|handbody|body serum|sunscreen|sunblock|skincare|serum|masker wajah|maskara|eyeliner|lipstick|lip care|lip tint|jelly tint|toner|foundation|alas bedak|bedak|setting spray|hair tonic|semir|micellar|miranda|pixy|gatsby|wardah|garnier|vaseline|ponds|pond's|scora|satto|some by mi|doremi|deodorant|roll on|charm|laurier|pembalut|panty\s*liner|natracare|hair color|sariayu|viva|marina|hanasui|implora|azarine|facetology|originote|glad2glow|g2g|kahf|herborist|makarizo|casablanca|enchanteur|rexona|skin1004|xi xiu|rdl|nivea|kodomo|rejoice|herocyn|soffel|cerave|la roche posay|brightening|whitening|acne|skin conditioner/.test(searchBlob)) {
    categoryName = 'Perawatan Tubuh & Kosmetik';
    if (/toothpaste|pasta gigi|pepsodent|ciptadent|close up|sensodyne/.test(searchBlob)) {
      productType = 'Pasta & Sikat Gigi';
      unit = 'tube';
    } else if (/shampoos|shampo|sampo|sunsilk|pantene|clear|head & shoulders|zinc|hair color|miranda|makarizo|rejoice|hair tonic|semir/.test(searchBlob)) {
      productType = 'Shampo & Kondisioner';
      unit = 'botol';
    } else if (/charm|laurier|pembalut|panty\s*liner|natracare|softex/.test(searchBlob)) {
      productType = 'Pembalut Wanita & Kapas';
      unit = 'pack';
    } else if (/soaps|body-wash|milk bath|hair & body|sabun|lifebuoy|lux|nuvo|dettol|biore|doremi/.test(searchBlob)) {
      productType = 'Sabun Mandi';
      unit = /refill|pouch|\d+\s*ml/.test(searchBlob) ? 'botol' : 'pcs';
    } else {
      productType = 'Skincare & Deodoran';
      unit = /ml|botol|toner|micellar|lotion|serum|spray/.test(searchBlob) ? 'botol' : 'pcs';
    }
  } else if (
    /instant-noodles|indomie|mie sedaap|sarimi|supermi|pop mie|bihun|soun|noodles|spaghetti|ramen/.test(searchBlob)
  ) {
    categoryName = 'Mie & Makanan Instan';
    if (/cup|pop mie/.test(searchBlob)) {
      productType = 'Mie Cup';
      unit = 'cup';
    } else if (/bihun|soun|kwetiau|mie telur|burung dara|spaghetti/.test(searchBlob)) {
      productType = 'Bihun, Soun & Mie Telor Kering';
      unit = 'bungkus';
    } else {
      productType = 'Mie Instan';
      unit = 'pcs';
    }
  } else if (/sardines|canned|kornet|sarden|makarel|tuna solid/.test(searchBlob)) {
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
  } else if (/flours|tepung|segitiga biru|cakra kembar|kunci biru|rose brand|maizena/.test(searchBlob)) {
    categoryName = 'Bahan Pokok';
    productType = 'Tepung Terigu & Tapioka';
    unit = 'pack';
  } else if (/mineral-waters|spring-waters|air mineral|\baqua\b|le minerale|cleo|\bair mineral vit\b|\bvit\s*\d+\s*ml\b|ades|pristine/.test(searchBlob)) {
    categoryName = 'Minuman Kemasan';
    productType = 'Air Mineral';
    unit = /gelas|220\s*ml|240\s*ml/.test(searchBlob) ? 'gelas' : 'botol';
  } else if (/iced-teas|teas|teh pucuk|teh botol|teh kotak|teh gelas|fruit tea|frestea|nu green tea/.test(searchBlob)) {
    categoryName = 'Minuman Kemasan';
    productType = 'Teh & Minuman Siap Minum';
    unit = /kotak|200\s*ml|250\s*ml/.test(searchBlob) ? 'kotak' : 'botol';
  } else if (/isotonic|energy-drinks|pocari|mizone|you c1000|kratindaeng|hemaviton|extra joss/.test(searchBlob)) {
    categoryName = 'Minuman Kemasan';
    productType = 'Minuman Isotonik & Energi';
    unit = 'botol';
  } else if (/sodas|carbonated|coca-cola|sprite|fanta|yakult|yogurt|milku|jelly/.test(searchBlob)) {
    categoryName = 'Minuman Kemasan';
    productType = 'Minuman Soda, Susu Botol & Jelly Cup';
    unit = 'botol';
  } else if (/milk|susu|bear brand|ultra milk|frisian flag|susu bendera|indomilk|dancow|oatside|greenfields|cimory/.test(searchBlob)) {
    categoryName = 'Kopi, Teh & Susu';
    if (/condensed|kental manis|skm|powder|bubuk|dancow|sgm|anlene/.test(searchBlob)) {
      productType = 'Susu Kental Manis & Bubuk';
      unit = unitKind === 'gram' || unitKind === 'kg' ? 'kaleng' : 'sachet';
    } else {
      productType = 'Susu UHT & Steril';
      unit = /bear brand|kaleng/.test(searchBlob) ? 'kaleng' : 'kotak';
    }
  } else if (/coffees|kopi|kapal api|good day|luwak|torabika|nescafe|nescafé|indocafe|pikopi/.test(searchBlob)) {
    categoryName = 'Kopi, Teh & Susu';
    productType = 'Kopi Sachet / Bubuk';
    unit = /botol|250\s*ml/.test(searchBlob) ? 'botol' : 'sachet';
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
  } else if (/sauces|soy-sauces|kecap|sambal|saori|saus|bango|mayumi|mayones|kewpie/.test(searchBlob)) {
    categoryName = 'Bumbu & Masakan';
    productType = 'Kecap & Saus Sambal';
    unit = /botol/.test(searchBlob) ? 'botol' : 'pouch';
  } else if (/seasoning|broths|kaldu|penyedap|royco|masako|sasa|ajinomoto|boncabe|ladaku|desaku|kobe/.test(searchBlob)) {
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
  }

  let inferredVariant = cleanName;
  if (primaryBrand) {
    const escapedBrand = primaryBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    inferredVariant = inferredVariant.replace(new RegExp(`^${escapedBrand}\\s*`, 'i'), '').trim();
    inferredVariant = inferredVariant.replace(new RegExp(`\\b${escapedBrand}\\b`, 'gi'), '').trim();
  }
  if (sizeLabel) {
    const numUnit = sizeLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
    inferredVariant = inferredVariant.replace(new RegExp(`\\b${numUnit}\\b`, 'gi'), '').trim();
  }
  inferredVariant = inferredVariant
    .replace(/\b\d+(?:[.,]\d+)?\s*(ml|l|liter|lt|g|gr|gram|kg|pcs|sachet|bungkus|kaplet|kapsul|tablet|strip|lembar)\b/gi, '')
    .replace(/^[-–·,\s]+|[-–·,\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (
    inferredVariant &&
    productType &&
    inferredVariant.toLowerCase() === productType.trim().toLowerCase()
  ) {
    inferredVariant = '';
  }

  const displayName =
    buildSuggestedProductName({
      productType,
      brand: primaryBrand,
      variant: inferredVariant,
      sizeLabel,
    }) ||
    cleanName ||
    [primaryBrand, sizeLabel].filter(Boolean).join(' ') ||
    `Produk ${barcode}`;

  return {
    barcode: normalizeBarcodeCode(barcode),
    name: displayName.trim(),
    categoryName,
    productType,
    brand: primaryBrand,
    variant: inferredVariant,
    sizeLabel,
    unit,
    isTaxExempt,
    source: resolvedSource,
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

export const ACTIVE_SYNC_MODE_STORAGE_KEY = 'kasirakun_active_sync_mode_v1';

export function isDailyScheduledSyncModeActive(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(ACTIVE_SYNC_MODE_STORAGE_KEY) === 'DAILY_SCHEDULED';
  } catch {
    return false;
  }
}

export function contributeProductToMasterCatalog(params: {
  barcode: string;
  name: string;
  categoryName?: string;
  productType?: string;
  brand?: string;
  variant?: string;
  sizeLabel?: string;
  unit?: string;
  isTaxExempt?: boolean;
  authToken?: string | null;
  immediateRemote?: boolean;
}): void {
  const clean = normalizeBarcodeCode(params.barcode);
  if (clean.length < 6 || clean.toUpperCase().startsWith('REF-') || !params.name.trim()) return;

  const payload = {
    barcode: clean,
    name: params.name.trim(),
    categoryName: (params.categoryName || 'Umum').trim() || 'Umum',
    productType: (params.productType || '').trim(),
    brand: (params.brand || '').trim(),
    variant: (params.variant || '').trim(),
    sizeLabel: (params.sizeLabel || '').trim(),
    unit: (params.unit || 'pcs').trim() || 'pcs',
    isTaxExempt: Boolean(params.isTaxExempt),
  };

  // Hemat DB & Anti-Thundering-Herd: default behavior ALWAYS queues locally into IndexedDB/fallback
  // and flushes safely in batch during scheduled backup or explicit DB sync (even in Mode Real-Time).
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (!params.immediateRemote || isOffline || isDailyScheduledSyncModeActive() || typeof fetch !== 'function') {
    void queuePendingMasterContribution(payload);
    return;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (params.authToken) {
    headers.Authorization = `Bearer ${params.authToken}`;
  }

  void fetch('/api/catalog/master/contribute', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  }).catch(() => {
    void queuePendingMasterContribution(payload);
  });
}

/**
 * Remembers a user-confirmed barcode -> product & taxonomy mapping locally (0ms) AND
 * queues it in local IndexedDB for safe, deduplicated batch contribution to Neon Master Catalog
 * during scheduled backup or explicit database sync (never waking Neon mid-shift).
 */
export function saveLearnedBarcodeMapping(params: {
  barcode: string;
  name: string;
  categoryName?: string;
  productType?: string;
  brand?: string;
  variant?: string;
  sizeLabel?: string;
  unit?: string;
  isTaxExempt?: boolean;
  authToken?: string | null;
  immediateRemote?: boolean;
}): void {
  const clean = normalizeBarcodeCode(params.barcode);
  // Only store genuine factory/custom barcodes >= 6 chars with non-empty product name
  if (clean.length < 6 || clean.toUpperCase().startsWith('REF-') || !params.name.trim()) return;

  if (typeof window !== 'undefined' && window.localStorage && clean.length >= 8) {
    try {
      const map = readLearnedBarcodesMap();
      map[clean] = {
        barcode: clean,
        name: params.name.trim(),
        categoryName: (params.categoryName || '').trim(),
        productType: (params.productType || '').trim(),
        brand: (params.brand || '').trim(),
        variant: (params.variant || '').trim(),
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

  contributeProductToMasterCatalog(params);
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
    variant: (hit.variant || '').trim(),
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

  // 3B. Resolve Varian (Variant) — preserve custom variant verbatim if absent from system presets
  const variantCandidates = getVariantsForSelection(
    taxonomy,
    resolvedCategoryId || null,
    matchedType?.id ?? null,
    resolvedBrand || null
  );
  const targetVariantClean = (hint.variant || '').trim();
  const targetVariantLower = targetVariantClean.toLowerCase();
  const matchedVariant = targetVariantLower
    ? variantCandidates.find((v) => v.name.trim().toLowerCase() === targetVariantLower)
    : undefined;
  const resolvedVariant = matchedVariant?.name ?? targetVariantClean;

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

  // 6. Compose final display name ensuring Brand + Variant + Size completeness
  const suggestedFull = buildSuggestedProductName({
    productType: resolvedProductType,
    brand: resolvedBrand,
    variant: resolvedVariant,
    sizeLabel: resolvedSizeLabel,
  });
  const hintNameClean = (hint.name || '').trim();
  const hintNameNorm = hintNameClean.toLowerCase().replace(/\s+/g, '');
  const variantNorm = resolvedVariant.toLowerCase().replace(/\s+/g, '');
  const isRemoteWebSource =
    hint.source === 'OPEN_FOOD_FACTS' ||
    hint.source === 'OPEN_BEAUTY_FACTS' ||
    hint.source === 'OPEN_PRODUCTS_FACTS' ||
    hint.source === 'OPEN_PET_FOOD_FACTS' ||
    hint.source === 'UPC_ITEM_DB' ||
    hint.source === 'GOOGLE_WEB_SEARCH';

  const resolvedName = isRemoteWebSource
    ? suggestedFull || hintNameClean
    : resolvedVariant && variantNorm && !hintNameNorm.includes(variantNorm)
    ? suggestedFull || hintNameClean
    : hintNameClean || suggestedFull;

  return {
    found: true,
    barcode: hint.barcode,
    source: hint.source,
    categoryId: resolvedCategoryId,
    categoryName: resolvedCategoryName,
    productType: resolvedProductType,
    brand: resolvedBrand,
    variant: resolvedVariant,
    sizeLabel: resolvedSizeLabel,
    unit: resolvedUnit,
    name: resolvedName,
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
  variant?: string;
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
  allowRemoteDbFallback?: boolean;
}): Promise<MasterCatalogSearchHit[]> {
  const q = params.query.trim();
  if (!q) return [];

  // Prefer local IndexedDB Master Catalog bundle (0ms, 0 Neon CU-hours)
  const localMeta = getLocalMasterCatalogMetaFast();
  if (localMeta.totalItems > 0) {
    const localHits = await searchLocalMasterCatalog({
      query: q,
      limit: params.limit ?? 12,
    });
    if (!params.allowRemoteDbFallback || localHits.length > 0) {
      return localHits;
    }
  }

  if (!params.allowRemoteDbFallback || typeof fetch !== 'function') return [];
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
      variant: (hit.variant || '').trim(),
      sizeLabel: hit.sizeLabel || '',
      unit: hit.unit || 'pcs',
      isTaxExempt: Boolean(hit.isTaxExempt),
      source: 'MASTER_CATALOG_DB',
    },
    workspace
  );
}

/**
 * Local-First lookup entry point used by AddEditItemModal and QuickAddBarcodeProductModal.
 * Tier 0: Store duplicate check
 * Tier 0B: Local IndexedDB Master Catalog bundle cache (0ms, 0 Neon queries)
 * Tier 1 (Opt-in only): Remote Master Catalog DB lookup (skipped by default so unknown scans NEVER wake Neon)
 * Tier 1.5: Verified built-in ID registry & learned store cache
 * Tier 2: Optional public OpenFoodFacts/Web proxy (never wakes Neon)
 */
export async function lookupBarcodeForAutofill(params: {
  barcode: string;
  workspace: TenantWorkspaceData;
  excludeProductId?: string | null;
  authToken?: string | null;
  signal?: AbortSignal;
  allowRemoteMasterDbLookup?: boolean;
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
      variant: existingStoreProduct.variant ?? '',
      sizeLabel: existingStoreProduct.sizeLabel ?? '',
      unit: existingStoreProduct.unit,
      name: existingStoreProduct.name,
      isTaxExempt: existingStoreProduct.isTaxExempt,
    };
  }

  // Tier 0B: Local IndexedDB Master Catalog cache (0ms, zero Neon CU-hour load)
  const localCatalogHit = await lookupLocalMasterCatalogByBarcode(clean);
  if (localCatalogHit) {
    return mapMasterCatalogHitToAutofill(localCatalogHit, params.workspace);
  }

  // Tier 1: Opt-in remote DB lookup ONLY when explicitly requested (default: false -> never wake Neon on unknown scan)
  if (
    params.allowRemoteMasterDbLookup === true &&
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

  // Tier 2: Zero-AI Live backend proxy -> Open*Facts + UPCitemdb + Public Web/Google Search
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
          const remoteSrc =
            data.source && data.source !== 'NONE' ? data.source : 'OPEN_FOOD_FACTS';
          const hint = inferTaxonomyHintFromOpenFoodFacts(clean, data.product, remoteSrc);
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
