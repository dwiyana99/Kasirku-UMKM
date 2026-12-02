/**
 * KasirAkun UMKM — Hierarchical Master Taxonomy Presets & Contextual Cascading Filters
 * Hierarchy:
 *   Kategori (Category)
 *     └── Jenis (TaxonomyProductType, linked to categoryId + allowedMeasurementUnits)
 *           └── Merek (TaxonomyBrand, linked to categoryId + productTypeId)
 *                 └── Ukuran / Berat / Spek & Satuan (strictly filtered by Jenis + Merek, 0 AI tokens)
 *
 * Referensi pengelompokan ritel diambil dari standar Indomaret, Alfamart, Indogrosir, Bintang Supermarket, serta distributor warung sembako & jajan UMKM Indonesia.
 */

import type {
  BusinessVertical,
  CatalogTaxonomy,
  Category,
  TaxonomyBrand,
  TaxonomyProductType,
  TaxonomySize,
  TaxonomyUnit,
  TenantWorkspaceData,
} from '../../types/domain.ts';

export const CURRENT_TAXONOMY_PRESET_VERSION = 3;

export interface HierarchicalPresetType {
  name: string;
  brands: string[];
  sizes?: string[];
  units?: string[];
  allowedMeasurementUnits?: string[];
  brandPacks?: Record<string, { sizes?: string[]; units?: string[] }>;
}

export interface HierarchicalPresetGroup {
  categoryName: string;
  aliases?: string[];
  types: HierarchicalPresetType[];
}

export interface VerticalTaxonomyPresets {
  commonCategories: string[];
  globalSizes: Array<{ label: string; measurementUnit: string }>;
  globalUnits: string[];
  hierarchicalPresets: HierarchicalPresetGroup[];
  defaultTaxonomy: CatalogTaxonomy;
}

export const WEIGHT_VOLUME_MEASUREMENT_UNITS = [
  'kg',
  'gram',
  'mg',
  'liter',
  'ml',
  'gsm',
  'oz',
  'cm',
  'mm',
  'lembar',
  'pcs',
] as const;

/**
 * Standar pengelompokan Indomaret & Alfamart untuk Warung Sembako, Minimarket & Toko Retail sejenis.
 * 100% deterministik (0 token AI) dengan pemetaan ketat Ukuran & Satuan per Jenis dan Merek.
 */
const INDOMARET_ALFAMART_RETAIL_GROUPS: HierarchicalPresetGroup[] = [
  {
    categoryName: 'Bahan Pokok',
    aliases: ['sembako', 'bahan pokok & sembako', 'beras & minyak'],
    types: [
      {
        name: 'Beras',
        brands: [
          'Rojolele',
          'Pandan Wangi',
          'Sania',
          'Topi Koki',
          'Anak Raja',
          'Maknyuss',
          'BMW',
          'Cap Bunga',
          'Idola',
          'Beras Bulog (SPHP)',
          'Beras Ketan Putih/Hitam',
          'Tanpa Merek / Curah',
        ],
        sizes: ['1 kg', '2.5 kg', '3 kg', '5 kg', '10 kg', '20 kg', '25 kg'],
        units: ['karung', 'pack', 'kg'],
        allowedMeasurementUnits: ['kg', 'gram'],
      },
      {
        name: 'Minyak Goreng',
        brands: [
          'Bimoli',
          'Filma',
          'Tropical',
          'Sania',
          'SunCo',
          'Fortune',
          'Minyakita',
          'Sovia',
          'Kunci Mas',
          'Hemart',
          'Resto',
          'Minyak Curah',
        ],
        sizes: ['220 ml (Bantal)', '450 ml', '500 ml', '900 ml', '1 liter', '2 liter', '5 liter', '18 liter (Jerigen)'],
        units: ['pouch', 'botol', 'jerigen', 'dus', 'liter'],
        allowedMeasurementUnits: ['ml', 'liter'],
        brandPacks: {
          Minyakita: {
            sizes: ['1 liter', '2 liter', '5 liter'],
            units: ['pouch', 'botol', 'jerigen', 'dus', 'liter'],
          },
          SunCo: {
            sizes: ['500 ml', '1 liter', '2 liter', '5 liter'],
            units: ['pouch', 'botol', 'jerigen', 'dus', 'liter'],
          },
        },
      },
      {
        name: 'Gula Pasir',
        brands: ['Gulaku', 'Rose Brand', 'GMP', 'Gula Vit', 'PSM', 'KBA', 'Tanpa Merek / Curah'],
        sizes: ['250 gram', '500 gram', '1 kg', '50 kg (Karung)'],
        units: ['pack', 'kg', 'karung', 'dus'],
        allowedMeasurementUnits: ['gram', 'kg'],
      },
      {
        name: 'Gula Merah, Gula Jawa & Aren',
        brands: ['Tanpa Merek / Curah', 'Gula Aren Organik', 'Gula Batu Lokal', 'Mahkota'],
        sizes: ['250 gram', '500 gram', '1 kg', '5 kg'],
        units: ['kg', 'pack', 'bungkus', 'bal'],
        allowedMeasurementUnits: ['gram', 'kg'],
      },
      {
        name: 'Tepung Terigu & Tapioka',
        brands: [
          'Segitiga Biru',
          'Cakra Kembar',
          'Kunci Biru',
          'Lencana Merah',
          'Kompas',
          'Sriboga',
          'Rose Brand',
          'Bola Deli (Beras/Ketan)',
          'Pak Tani Gunung (Tapioka)',
          'Sania',
        ],
        sizes: ['250 gram', '500 gram', '1 kg', '25 kg (Sak)'],
        units: ['pack', 'pcs', 'dus', 'karung', 'kg'],
        allowedMeasurementUnits: ['gram', 'kg'],
      },
      {
        name: 'Telur Ayam',
        brands: [
          'Telur Ayam Negeri',
          'Telur Omega-3',
          'Telur Kampung',
          'Telur Bebek',
          'Telur Asin Brebes',
          'Telur Puyuh',
        ],
        sizes: ['250 gram', '500 gram', '1 kg', '10 butir', '1 Tray (30 butir)', '1 Peti (15 kg)'],
        units: ['kg', 'tray', 'butir', 'pack', 'peti'],
        allowedMeasurementUnits: ['kg', 'gram', 'pcs'],
      },
      {
        name: 'Kacang Hijau, Kacang Tanah & Kedelai',
        brands: ['Tanpa Merek / Curah', 'Kacang Hijau Impor/Lokal', 'Kacang Tanah Kupas', 'Kedelai Kuning'],
        sizes: ['250 gram', '500 gram', '1 kg', '5 kg', '25 kg'],
        units: ['kg', 'pack', 'karung', 'bungkus'],
        allowedMeasurementUnits: ['gram', 'kg'],
      },
    ],
  },
  {
    categoryName: 'Mie & Makanan Instan',
    aliases: ['makanan instan', 'mie instan', 'mie, bihun & makanan instan', 'mie & bihun', 'makanan'],
    types: [
      {
        name: 'Mie Instan',
        brands: [
          'Indomie',
          'Mie Sedaap',
          'Sarimi',
          'Supermi',
          "Mie Sukses's Isi 2",
          'Mie Gaga 100',
          'Lemonilo',
          'Bakmi Mewah',
          'Intermie',
          'Migelas',
          'Samyang',
        ],
        sizes: ['70 gram', '85 gram', '129 gram (Jumbo)', '133 gram (Isi 2)', '1 Dus (40 pcs)', '1 Dus (24 pcs)'],
        units: ['pcs', 'pack', 'dus'],
        allowedMeasurementUnits: ['gram', 'pcs'],
        brandPacks: {
          Migelas: {
            sizes: ['28 gram', '1 Renteng (10 pcs)'],
            units: ['sachet', 'renceng', 'pcs', 'dus'],
          },
        },
      },
      {
        name: 'Bihun, Soun & Mie Telor Kering',
        brands: [
          'Bihun Jagung Padamu',
          'Bihun Tanam Jagung',
          'Bihunku (Instan)',
          'Bihun Superior',
          'Bihun Cap Atom',
          'Mie Burung Dara',
          'Mie Cap 3 Ayam',
          'Eko Mie',
          'Soun Cap Naga',
          'Kwetiau Kering',
          'Makaroni Kering Curah',
        ],
        sizes: ['140 gram', '200 gram', '250 gram', '320 gram', '450 gram', '1 Bal / Dus'],
        units: ['bungkus', 'pcs', 'pack', 'bal', 'dus'],
        allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
        brandPacks: {
          'Bihunku (Instan)': {
            sizes: ['55 gram', '60 gram', '1 Dus (24 pcs)'],
            units: ['pcs', 'bungkus', 'pack', 'dus'],
          },
        },
      },
      {
        name: 'Mie Cup',
        brands: ['Pop Mie', 'Pop Mie Mini', 'Mie Sedaap Cup', 'Indomie Cup', 'Nissin Cup'],
        sizes: ['38 gram (Mini)', '75 gram', '1 Dus (24 cup)'],
        units: ['cup', 'pcs', 'dus'],
        allowedMeasurementUnits: ['gram', 'pcs'],
      },
      {
        name: 'Sarden & Makanan Kaleng',
        brands: ['ABC Sarden', 'Maya', 'Botan', 'King Fisher', 'Gaga Sarden', 'Pronas Kornet', 'Cip Kornet'],
        sizes: ['155 gram', '425 gram', '198 gram (Kornet)'],
        units: ['kaleng', 'pcs', 'dus'],
        allowedMeasurementUnits: ['gram'],
      },
      {
        name: 'Bubur & Oatmeal Instan',
        brands: ['Super Bubur', 'Quaker Oat', 'Energen', 'Bubur Ku', 'Cerelac', 'Promina'],
        sizes: ['45 gram', '120 gram', '200 gram', '800 gram'],
        units: ['sachet', 'pack', 'renceng', 'pcs'],
        allowedMeasurementUnits: ['gram'],
      },
      {
        name: 'Sosis Siap Makan, Nugget & Frozen Food',
        brands: ['So Nice', 'Kimbo Reddi', 'Kanzler Singles', 'Fiesta', 'Champ', 'So Good', 'Cedea'],
        sizes: ['21 gram (Sosis Mini)', '65 gram (Singles)', '250 gram', '500 gram', '1 kg', '1 Toples (24 pcs)'],
        units: ['pcs', 'pack', 'toples', 'bungkus', 'box', 'dus'],
        allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
      },
    ],
  },
  {
    categoryName: 'Minuman Kemasan',
    aliases: ['minuman', 'minuman dingin', 'minuman & es'],
    types: [
      {
        name: 'Air Mineral',
        brands: ['Aqua', 'Le Minerale', 'Ades', 'Cleo', 'Vit', 'Pristine', 'Club', 'Oasis', 'Amidis', 'Nestle Pure Life'],
        sizes: ['220 ml (Gelas)', '240 ml (Gelas)', '330 ml', '600 ml', '1.5 liter', '1 Dus (48 gelas)', '1 Dus (24 botol)'],
        units: ['botol', 'gelas', 'dus', 'pcs'],
        allowedMeasurementUnits: ['ml', 'liter'],
        brandPacks: {
          Aqua: {
            sizes: ['220 ml (Gelas)', '330 ml', '600 ml', '1.5 liter', '19 liter (Galon)'],
            units: ['botol', 'gelas', 'galon', 'dus'],
          },
          'Le Minerale': {
            sizes: ['330 ml', '600 ml', '1.5 liter', '15 liter (Galon)'],
            units: ['botol', 'galon', 'dus'],
          },
        },
      },
      {
        name: 'Teh & Minuman Siap Minum',
        brands: [
          'Teh Pucuk Harum',
          'Teh Botol Sosro',
          'Teh Gelas',
          'Mountea',
          'Ale-Ale',
          'Teh Kotak',
          'Fruit Tea',
          'Frestea',
          'Ichitan',
          'Nu Green Tea',
          'Floridina',
          'Hydro Coco',
          'Cap Panda Cincau',
          'Larutan Cap Badak',
        ],
        sizes: ['180 ml (Cup)', '200 ml', '250 ml', '350 ml', '450 ml', '500 ml', '1 liter', '1 Dus (24 cup)'],
        units: ['botol', 'cup', 'kotak', 'kaleng', 'dus', 'pcs'],
        allowedMeasurementUnits: ['ml', 'liter'],
      },
      {
        name: 'Minuman Soda, Susu Botol & Jelly Cup',
        brands: [
          'Coca-Cola',
          'Sprite',
          'Fanta',
          'Nipis Madu',
          'Big Cola',
          'Milku',
          'Yakult',
          'Cimory Yogurt',
          'Okky Jelly Drink',
          'Inaco Nata de Coco',
        ],
        sizes: ['180 ml (Cup)', '200 ml', '250 ml', '390 ml', '1 liter', '1.5 liter'],
        units: ['botol', 'cup', 'pack', 'kaleng', 'dus'],
        allowedMeasurementUnits: ['ml', 'liter'],
        brandPacks: {
          Yakult: {
            sizes: ['65 ml', '1 Pack (5 botol)', '1 Dus (50 botol)'],
            units: ['pack', 'botol', 'dus'],
          },
        },
      },
      {
        name: 'Minuman Kopi Botol / Kaleng',
        brands: [
          'Golda Coffee',
          'Good Day Botol',
          'Nescafe Kaleng',
          'Kopiko 78',
          'Kopi Kenangan Mantan',
          'Torabika Botol',
          'Caffino Botol',
        ],
        sizes: ['180 ml', '200 ml', '220 ml', '250 ml'],
        units: ['botol', 'kaleng', 'dus', 'pcs'],
        allowedMeasurementUnits: ['ml'],
      },
      {
        name: 'Minuman Isotonik & Energi',
        brands: [
          'Pocari Sweat',
          'Mizone',
          'You C1000',
          'Kratindaeng',
          'M150',
          'Extra Joss',
          'Kuku Bima Ener-G',
          'Hemaviton',
          'Adem Sari Ching Ku',
          'Larutan Cap Kaki Tiga',
        ],
        sizes: ['140 ml', '150 ml', '320 ml', '500 ml'],
        units: ['botol', 'kaleng', 'sachet', 'dus', 'pcs'],
        allowedMeasurementUnits: ['ml', 'gram'],
      },
    ],
  },
  {
    categoryName: 'Kopi, Teh & Susu',
    aliases: ['kopi & teh', 'telur, susu & roti', 'susu & sarapan', 'minuman seduh'],
    types: [
      {
        name: 'Kopi Sachet / Bubuk',
        brands: [
          'Kapal Api',
          'Kapal Api Special Mix',
          'ABC Kopi Susu',
          'Good Day',
          'Luwak White Koffie',
          'Torabika',
          'Top Coffee',
          'Nescafe Classic',
          'Indocafe Coffeemix',
          'Caffino',
          'Kopi Liong Bulan',
          'Kopi Gajah',
        ],
        sizes: ['6.5 gram', '20 gram (Sachet)', '25 gram (3-in-1)', '65 gram', '165 gram', '380 gram', '1 Renteng (10 pcs)'],
        units: ['sachet', 'renceng', 'pack', 'pcs', 'dus'],
        allowedMeasurementUnits: ['gram', 'pcs'],
      },
      {
        name: 'Teh Celup & Serbuk',
        brands: [
          'Sariwangi',
          'Teh Sosro Celup',
          'Tong Tji',
          'Kepala Djenggot',
          'Teh Cap Botol',
          'Teh Gopek',
          'Teh 2 Tang',
          'Teh Poci',
          'Teh Dandang',
          'MaxTea Tarik',
        ],
        sizes: ['25 kantong', '50 kantong', '40 gram', '100 gram'],
        units: ['box', 'pack', 'pcs', 'dus'],
        allowedMeasurementUnits: ['gram', 'pcs'],
      },
      {
        name: 'Minuman Serbuk Sachet (Es & Rasa Buah)',
        brands: [
          'NutriSari',
          'Marimas',
          'Jas Jus',
          'Pop Ice',
          'Teajus',
          'Sisri',
          'Chocolatos Drink',
          'Beng-Beng Drink',
          'Milo Sachet',
          'Dancow Fortigro Sachet',
        ],
        sizes: ['8 gram', '14 gram', '22 gram', '28 gram', '1 Renteng (10 pcs)'],
        units: ['sachet', 'renceng', 'pack', 'box', 'dus'],
        allowedMeasurementUnits: ['gram', 'pcs'],
      },
      {
        name: 'Susu UHT & Steril',
        brands: [
          'Ultra Milk',
          'Frisian Flag',
          'Indomilk',
          'Milku',
          'Real Good',
          'Cimory UHT',
          'Greenfields',
          'Bear Brand',
          'Milo UHT',
          'Dancow Fortigro',
          'Tujuh Kurma',
        ],
        sizes: ['115 ml', '125 ml', '200 ml', '250 ml', '1 liter'],
        units: ['kotak', 'pcs', 'pack', 'dus'],
        allowedMeasurementUnits: ['ml', 'liter'],
        brandPacks: {
          'Bear Brand': {
            sizes: ['189 ml'],
            units: ['kaleng', 'dus', 'pack'],
          },
          'Ultra Milk': {
            sizes: ['125 ml', '200 ml', '250 ml', '1 liter'],
            units: ['kotak', 'pcs', 'dus'],
          },
        },
      },
      {
        name: 'Susu Kental Manis & Bubuk',
        brands: [
          'Frisian Flag',
          'Carnation',
          'Omela',
          'Indomilk',
          'Tiga Sapi',
          'Cap Enaak',
          'Dairy Champ',
          'Dancow',
          'Zee',
          'Hilo',
          'SGM Eksplor',
          'Bebelac',
          'Anlene',
        ],
        sizes: ['38 gram (Sachet)', '370 gram (Kaleng)', '490 gram (Kaleng)', '545 gram (Pouch)', '400 gram (Box)', '800 gram (Box)'],
        units: ['kaleng', 'pouch', 'box', 'sachet', 'renceng', 'dus'],
        allowedMeasurementUnits: ['gram', 'kg'],
      },
    ],
  },
  {
    categoryName: 'Telur, Roti & Sarapan',
    aliases: ['roti & sarapan', 'sarapan', 'roti & kue'],
    types: [
      {
        name: 'Roti Tawar & Roti Manis',
        brands: ['Sari Roti', 'Mr. Bread', 'Aoka', 'Roti Jordan', 'Paroti', 'Sharon', 'MyRoti', 'Padimas'],
        sizes: ['65 gram', '70 gram', '200 gram', '370 gram'],
        units: ['bungkus', 'pcs', 'pack', 'dus'],
        allowedMeasurementUnits: ['gram'],
      },
      {
        name: 'Mentega, Margarin & Selai',
        brands: ['Blue Band', 'Forvita', 'Palmboom', 'Simas', 'Royal Palmia', 'Amanda', 'Nutella', 'Morin', 'Skippy', 'Ceres Meses', 'Madu TJ'],
        sizes: ['200 gram', '250 gram', '500 gram', '1 kg'],
        units: ['sachet', 'cup', 'jar', 'pack', 'dus'],
        allowedMeasurementUnits: ['gram', 'kg'],
      },
      {
        name: 'Sereal & Minuman Sarapan',
        brands: ['Energen', 'Milo', 'Koko Krunch', 'Simba Choco Chips', 'Honey Stars', 'Quaker', 'Oatbits'],
        sizes: ['30 gram (Sachet)', '170 gram', '330 gram', '1 Renteng (10 pcs)'],
        units: ['sachet', 'renceng', 'box', 'pack', 'pcs'],
        allowedMeasurementUnits: ['gram', 'pcs'],
      },
    ],
  },
  {
    categoryName: 'Bumbu & Masakan',
    aliases: ['bumbu dapur', 'bumbu', 'bumbu & penyedap'],
    types: [
      {
        name: 'Kecap & Saus Sambal',
        brands: [
          'Kecap Bango',
          'Kecap ABC',
          'Kecap Sedaap',
          'Kecap Nasional',
          'Kecap Cap Lele',
          'Sambal ABC',
          'Sambal Indofood',
          'Sambal Sasa',
          'Del Monte',
          'Saori Saus Tiram',
          'Saori Teriyaki',
          'Mayumi Mayones',
        ],
        sizes: ['18 ml (Sachet)', '60 ml', '135 ml', '275 ml', '520 ml', '700 ml', '1 kg (Pouch)'],
        units: ['pouch', 'botol', 'sachet', 'renceng', 'dus'],
        allowedMeasurementUnits: ['ml', 'liter', 'gram'],
      },
      {
        name: 'Kaldu & Penyedap Rasa',
        brands: ['Royco', 'Masako', 'Sasa', 'Ajinomoto', 'Miwon', 'Totole', 'Ladaku Merica', 'Desaku Ketumbar/Kunyit', 'BonCabe', 'Aida Cabe Bubuk'],
        sizes: ['4 gram (Merica)', '8 gram (Sachet)', '100 gram', '230 gram', '500 gram', '1 Renteng (12 pcs)'],
        units: ['sachet', 'renceng', 'pack', 'botol', 'dus'],
        allowedMeasurementUnits: ['gram', 'pcs'],
      },
      {
        name: 'Tepung Bumbu & Bumbu Instan',
        brands: ['Sajiku', 'Kobe', 'Racik Indofood', 'Bamboe', 'Munik', 'Desaku Marinasi', 'Sasa Tepung'],
        sizes: ['20 gram', '75 gram', '225 gram', '900 gram'],
        units: ['sachet', 'pack', 'renceng', 'dus'],
        allowedMeasurementUnits: ['gram'],
      },
      {
        name: 'Garam, Terasi & Santan Kemasan',
        brands: ['Garam Cap Kapal', 'Garam Dolpin', 'Garam Refina', 'Kara Santan', 'Sasa Santan', 'Terasi ABC', 'Cuka Dixi'],
        sizes: ['65 ml', '200 ml', '250 gram', '500 gram', '1 Renteng (20 pcs)'],
        units: ['pcs', 'pack', 'sachet', 'renceng', 'box', 'dus'],
        allowedMeasurementUnits: ['ml', 'gram'],
      },
      {
        name: 'Agar-Agar, Ragi & Bahan Kue',
        brands: ['Swallow Globe', 'Nutrijell', 'Fermipan', 'Maizenaku', 'Koepoe-Koepoe', 'Van Houten', 'Susu Evaporasi F&N'],
        sizes: ['7 gram', '10 gram', '15 gram', '150 gram', '300 gram', '405 ml (Kaleng)'],
        units: ['sachet', 'box', 'pack', 'kaleng', 'pcs'],
        allowedMeasurementUnits: ['gram', 'ml', 'pcs'],
      },
    ],
  },
  {
    categoryName: 'Camilan & Biskuit',
    aliases: ['camilan & snack', 'snack', 'makanan ringan'],
    types: [
      {
        name: 'Keripik & Snack Gurih',
        brands: [
          'Chitato',
          'Chiki',
          'Qtela',
          'Kusuka',
          'Taro',
          'Piattos',
          'JetZ',
          'Potabee',
          'Pilus Garuda',
          'Kacang Dua Kelinci',
          'Sukro',
          'Garuda Rosta',
          'Tic Tac',
          'Momogi',
        ],
        sizes: ['12 gram', '15 gram', '35 gram', '68 gram', '120 gram', '180 gram', '1 Renteng (10 pcs)'],
        units: ['pcs', 'pack', 'renceng', 'dus'],
        allowedMeasurementUnits: ['gram'],
      },
      {
        name: 'Biskuit, Wafer & Cokelat',
        brands: [
          'Oreo',
          'Roma Kelapa',
          'Roma Malkist',
          'Roma Sari Gandum',
          'Slai Olai',
          'Better',
          'Tango',
          'Nabati',
          'Gery Chocolatos',
          'Nextar',
          'Beng-Beng',
          'Choki-Choki',
          'SilverQueen',
          'Cadbury',
          'Regal Marie',
          'Good Time',
          'Khong Guan',
          'Monde Butter Cookies',
        ],
        sizes: ['10 gram', '20 gram', '50 gram', '120 gram', '240 gram', '650 gram (Kaleng)', '1 Box (20 pcs)'],
        units: ['pcs', 'pack', 'kaleng', 'box', 'renceng', 'dus'],
        allowedMeasurementUnits: ['gram'],
      },
      {
        name: 'Permen & Es Krim',
        brands: ['Kopiko', 'Relaxa', 'Kiss', 'Mentos', 'Yupi', 'Foxs', 'Milkita', 'Mintz', 'Walls', 'Aice', 'Campina', 'Glico Wings', 'Joyday'],
        sizes: ['60 ml', '90 ml', '120 gram', '1 Toples / Pack'],
        units: ['pcs', 'pack', 'toples', 'cup', 'stik', 'box', 'renceng'],
        allowedMeasurementUnits: ['ml', 'gram', 'pcs'],
      },
    ],
  },
  {
    categoryName: 'Jajan & Keripik UMKM',
    aliases: ['jajan pasar', 'jajanan umkm', 'keripik & jajan titipan', 'snack rumahan', 'kue basah & jajan'],
    types: [
      {
        name: 'Donat & Kue Basah',
        brands: ['Tanpa Merek (Titipan UMKM)', 'Produksi Rumahan', 'Titipan Pagi / Pasar'],
        sizes: ['Satuan (1 pcs)', 'Rp1.000-an', 'Rp2.000-an', 'Rp2.500-an', 'Isi 5 pcs', 'Isi 10 pcs', '1 Mika / Box'],
        units: ['pcs', 'bungkus', 'mika', 'box', 'nampan', 'pack'],
        allowedMeasurementUnits: ['pcs', 'gram'],
      },
      {
        name: 'Jajan 1000-an & 2000-an',
        brands: ['Tanpa Merek (Titipan UMKM)', 'Jajan Titipan Warung', 'Produksi Rumahan', 'Titipan Anak Sekolah'],
        sizes: ['Rp500-an', 'Rp1.000-an', 'Rp2.000-an', 'Rp5.000-an', '1 Renteng (10 pcs)', '1 Bal'],
        units: ['pcs', 'bungkus', 'renceng', 'pack', 'bal', 'toples'],
        allowedMeasurementUnits: ['pcs', 'gram'],
      },
      {
        name: 'Gorengan & Lauk Titipan',
        brands: ['Tanpa Merek (Titipan UMKM)', 'Produksi Rumahan', 'Titipan Pagi / Sore'],
        sizes: ['Satuan (1 pcs)', 'Rp1.000-an', 'Rp2.000-an', 'Paket Rp5.000', '1 Mika / Porsi'],
        units: ['pcs', 'bungkus', 'mika', 'porsi'],
        allowedMeasurementUnits: ['pcs', 'gram'],
      },
      {
        name: 'Keripik Singkong, Pisang & Tempe',
        brands: ['Tanpa Merek (Titipan UMKM)', 'Produksi Rumahan', 'Curah / Kiloan Distributor'],
        sizes: ['Rp1.000-an', 'Rp2.000-an', 'Rp5.000-an', '50 gram', '100 gram', '200 gram', '250 gram', '500 gram', '1 kg (Bal)'],
        units: ['bungkus', 'pcs', 'pack', 'bal', 'toples', 'kg'],
        allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
      },
      {
        name: 'Kerupuk, Peyek & Basreng UMKM',
        brands: ['Tanpa Merek (Titipan UMKM)', 'Produksi Rumahan', 'Kerupuk Kaleng / Warung', 'Distributor Snack Curah'],
        sizes: ['Rp1.000-an', 'Rp2.000-an', '50 gram', '100 gram', '250 gram', '500 gram', '1 kg', '1 Bal (2 kg)'],
        units: ['bungkus', 'pcs', 'pack', 'kaleng', 'toples', 'bal', 'kg'],
        allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
      },
      {
        name: 'Kacang-Kacangan & Biji Rumahan',
        brands: ['Tanpa Merek (Titipan UMKM)', 'Produksi Rumahan', 'Kacang Curah Distributor'],
        sizes: ['Rp1.000-an', 'Rp2.000-an', '50 gram', '100 gram', '250 gram', '500 gram', '1 kg'],
        units: ['bungkus', 'pcs', 'pack', 'toples', 'bal', 'kg'],
        allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
      },
      {
        name: 'Kue Kering & Jajan Toples',
        brands: ['Tanpa Merek (Titipan UMKM)', 'Produksi Rumahan', 'Kue Lebaran / Harian UMKM'],
        sizes: ['100 gram', '250 gram', '500 gram', '1 Toples', '1 Mika', '1 Bal'],
        units: ['toples', 'bungkus', 'mika', 'box', 'bal', 'pcs'],
        allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
      },
    ],
  },
  {
    categoryName: 'Perawatan Tubuh & Kosmetik',
    aliases: ['kosmetik & skincare', 'perawatan tubuh', 'sabun & shampo', 'personal care'],
    types: [
      {
        name: 'Sabun Mandi',
        brands: ['Lifebuoy', 'Lux', 'Nuvo', 'Dettol', 'Biore', 'Dove', 'Giv', 'Shinzui', 'Zen', 'Harmony'],
        sizes: [
          '70 gram (Batang)',
          '100 gram (Batang)',
          '250 ml (Cair)',
          '400 ml (Refill)',
          '825 ml (Refill)',
        ],
        units: ['pcs', 'pouch', 'botol', 'pack', 'dus'],
        allowedMeasurementUnits: ['gram', 'ml'],
      },
      {
        name: 'Shampo & Kondisioner',
        brands: [
          'Sunsilk',
          'Pantene',
          'Clear',
          'Head & Shoulders',
          'Lifebuoy Shampo',
          'Zinc',
          'Emeron',
          'Rejoice',
          'Serasoft',
          'Dove',
          'TRESemme',
          'Ellips Vitamin Rambut',
        ],
        sizes: ['10 ml (Sachet)', '160 ml', '340 ml', '1 Renteng (12 pcs)'],
        units: ['sachet', 'renceng', 'botol', 'pcs', 'dus'],
        allowedMeasurementUnits: ['ml', 'pcs'],
      },
      {
        name: 'Pasta & Sikat Gigi',
        brands: ['Pepsodent', 'Ciptadent', 'Close Up', 'Sensodyne', 'Darlie', 'Systema', 'Kodomo', 'Formula'],
        sizes: ['75 gram', '120 gram', '190 gram', '225 gram', '1 Pcs (Sikat)'],
        units: ['tube', 'pcs', 'pack', 'lusin', 'dus'],
        allowedMeasurementUnits: ['gram', 'pcs'],
      },
      {
        name: 'Skincare & Deodoran',
        brands: [
          'Garnier',
          'Ponds',
          'Nivea',
          'Rexona',
          'Posh',
          'Casablanca',
          'Wardah',
          'Emina',
          'Kahf',
          'Biore Men',
          'Citra',
          'Marina',
          'Vaseline',
          'Gatsby',
          'Scarlett',
        ],
        sizes: ['45 ml', '50 ml', '100 ml', '200 ml', '100 gram'],
        units: ['pcs', 'tube', 'botol', 'jar', 'dus'],
        allowedMeasurementUnits: ['ml', 'gram'],
      },
      {
        name: 'Pembalut Wanita & Kapas',
        brands: ['Charm', 'Laurier', 'Softex', 'Hers Protex', 'Selection Kapas', 'Sariayu Kapas'],
        sizes: ['Isi 2 (Sachet)', 'Isi 8', 'Isi 16', 'Isi 20', '35 gram (Kapas)', '75 gram (Kapas)'],
        units: ['pack', 'pcs', 'sachet', 'renceng', 'dus'],
        allowedMeasurementUnits: ['pcs', 'gram'],
      },
    ],
  },
  {
    categoryName: 'Kebersihan Rumah & Laundry',
    aliases: ['kebutuhan rumah tangga', 'perlengkapan rumah', 'deterjen & kebersihan'],
    types: [
      {
        name: 'Deterjen & Pelembut Pakaian',
        brands: ['Rinso', 'Attack', 'Daia', 'So Klin', 'Boom', 'Gentle Gen', 'Sayang', 'Ekonomi Krim', 'Molto', 'Downy', 'Kispray', 'Rapika', 'Bayclin', 'Vanish'],
        sizes: [
          '20 ml (Sachet)',
          '400 gram',
          '770 gram',
          '1.8 kg',
          '700 ml (Cair)',
          '1.5 liter (Cair)',
        ],
        units: ['sachet', 'renceng', 'pack', 'pouch', 'botol', 'dus'],
        allowedMeasurementUnits: ['ml', 'liter', 'gram', 'kg'],
      },
      {
        name: 'Sabun Cuci Piring & Lantai',
        brands: ['Sunlight', 'Mama Lemon', 'Ekonomi', 'Super Pell', 'So Klin Lantai', 'Wipol', 'Vixal', 'Harpic', 'Porstex', 'SOS', 'Scotch-Brite'],
        sizes: ['90 ml', '210 ml', '420 ml', '750 ml', '1.5 liter'],
        units: ['pouch', 'botol', 'sachet', 'pcs', 'dus'],
        allowedMeasurementUnits: ['ml', 'liter', 'pcs'],
      },
      {
        name: 'Tisu & Pembasmi Serangga',
        brands: ['Paseo', 'Nice', 'Tessa', 'Jolly', 'Montiss', 'Baygon', 'HIT', 'Stella', 'Autan', 'Soffell', 'Kamper Bagus'],
        sizes: ['180 lembar', '250 lembar', '600 ml', '15 gram (Sachet Lotion)'],
        units: ['pack', 'box', 'kaleng', 'sachet', 'renceng', 'pcs', 'dus'],
        allowedMeasurementUnits: ['lembar', 'ml', 'gram', 'pcs'],
      },
      {
        name: 'Plastik, Karet, Sedotan & Kemasan Warung',
        brands: [
          'Kresek Locomotif',
          'Kresek Sparta',
          'Plastik PE Tomat',
          'Plastik PP Bening',
          'Kertas Minyak Cap Gajah',
          'Cup Plastik Starindo',
          'Sedotan Steril',
          'Karet Gelang Pentil',
        ],
        sizes: ['Ukuran 15 (Kecil)', 'Ukuran 24 (Sedang)', 'Ukuran 28 (Jumbo)', '250 gram', '500 gram', '1 kg', 'Isi 50 pcs', 'Isi 100 lembar'],
        units: ['pack', 'ikat', 'bal', 'pcs', 'roll'],
        allowedMeasurementUnits: ['pcs', 'gram', 'kg', 'lembar'],
      },
    ],
  },
  {
    categoryName: 'Kebutuhan Bayi & Anak',
    aliases: ['perlengkapan bayi', 'bayi & anak', 'popok & susu bayi'],
    types: [
      {
        name: 'Popok Bayi (Diapers)',
        brands: ['MamyPoko', 'Sweety', 'Merries', 'Makuku', 'Pampers', 'Happy Nappy', 'Fitti', 'Baby Happy', 'Lifree (Dewasa)'],
        sizes: ['S (Isi 38)', 'M (Isi 34)', 'L (Isi 30)', 'XL (Isi 26)', 'Renceng / Satuan'],
        units: ['pack', 'ball', 'pcs', 'renceng', 'dus'],
        allowedMeasurementUnits: ['pcs'],
      },
      {
        name: 'Minyak Telon & Perlengkapan Bayi',
        brands: ['My Baby', 'Konicare', 'Telon Lang', 'Zwitsal', 'Cussons Baby', 'Johnsons Baby', 'Mitu Baby Wipes', 'Paseo Baby Wipes'],
        sizes: ['60 ml', '90 ml', '150 ml', '200 gram', 'Isi 50 lembar'],
        units: ['botol', 'pcs', 'pack', 'lembar'],
        allowedMeasurementUnits: ['ml', 'gram', 'lembar'],
      },
      {
        name: 'Makanan Bayi & Bubur Tim',
        brands: ['Promina', 'Milna', 'Sun Bubur', 'Cerelac', 'Yummy Bites'],
        sizes: ['20 gram (Sachet)', '50 gram (Biskuit)', '120 gram (Box)'],
        units: ['sachet', 'box', 'pack', 'renceng'],
        allowedMeasurementUnits: ['gram'],
      },
    ],
  },
  {
    categoryName: 'Kertas & ATK',
    aliases: ['atk & kertas', 'alat tulis', 'kertas'],
    types: [
      {
        name: 'A4',
        brands: ['Sinar Dunia (SiDU)', 'PaperOne', 'Natural', 'Copy Paper', 'Bola Dunia'],
        sizes: ['70 gsm', '75 gsm', '80 gsm'],
        units: ['rim', 'dus', 'pack'],
        allowedMeasurementUnits: ['gsm', 'lembar'],
      },
      {
        name: 'Folio (F4)',
        brands: ['Sinar Dunia (SiDU)', 'PaperOne', 'Bola Dunia'],
        sizes: ['70 gsm', '75 gsm', '80 gsm'],
        units: ['rim', 'dus', 'pack'],
        allowedMeasurementUnits: ['gsm', 'lembar'],
      },
      {
        name: 'A3',
        brands: ['Sinar Dunia (SiDU)', 'PaperOne'],
        sizes: ['70 gsm', '80 gsm'],
        units: ['rim', 'dus'],
        allowedMeasurementUnits: ['gsm', 'lembar'],
      },
      {
        name: 'Alat Tulis & Lakban',
        brands: ['Standard', 'Snowman', 'Pilot', 'Joyko', 'Kenko', 'Faber-Castell', 'Daimaru', '3M Scotch'],
        sizes: ['0.5 mm', '48 mm x 90 yard', '1 Pack (12 pcs)'],
        units: ['pcs', 'pack', 'box', 'roll', 'lusin'],
        allowedMeasurementUnits: ['mm', 'pcs'],
      },
      {
        name: 'Buku Tulis, Nota & Amplop',
        brands: ['SiDU Buku Tulis', 'Kiky', 'Paperline Nota', 'Merpati Amplop', 'Jaya Amplop'],
        sizes: ['38 lembar', '58 lembar', '100 lembar', 'Isi 100 pcs (Amplop)'],
        units: ['pcs', 'pack', 'box', 'lusin'],
        allowedMeasurementUnits: ['lembar', 'pcs'],
      },
    ],
  },
  {
    categoryName: 'Gas, Galon & Obat Harian',
    aliases: ['gas & galon', 'gas elpiji', 'obat bebas & p3k', 'obat & kesehatan'],
    types: [
      {
        name: 'Gas Elpiji (LPG)',
        brands: ['Elpiji Melon (Subsidi)', 'Bright Gas', 'Blue Gaz'],
        sizes: ['3 kg', '5.5 kg', '12 kg'],
        units: ['tabung', 'pcs'],
        allowedMeasurementUnits: ['kg'],
        brandPacks: {
          'Elpiji Melon (Subsidi)': {
            sizes: ['3 kg'],
            units: ['tabung'],
          },
          'Bright Gas': {
            sizes: ['5.5 kg', '12 kg'],
            units: ['tabung'],
          },
          'Blue Gaz': {
            sizes: ['5.5 kg'],
            units: ['tabung'],
          },
        },
      },
      {
        name: 'Air Galon Isi Ulang / Baru',
        brands: ['Aqua Galon', 'Le Minerale Galon', 'Cleo Galon', 'Isi Ulang RO'],
        sizes: ['15 liter', '19 liter'],
        units: ['galon', 'pcs'],
        allowedMeasurementUnits: ['liter'],
        brandPacks: {
          'Aqua Galon': {
            sizes: ['19 liter'],
            units: ['galon'],
          },
          'Le Minerale Galon': {
            sizes: ['15 liter'],
            units: ['galon'],
          },
        },
      },
      {
        name: 'Obat Bebas & P3K',
        brands: [
          'Tolak Angin',
          'Antangin',
          'Panadol',
          'Bodrex',
          'Paramex',
          'Oskadon',
          'Mixagrip',
          'Ultraflu',
          'Promag',
          'Mylanta',
          'Entrostop',
          'Diapet',
          'Antimo',
          'Komix',
          'OBH Combi',
          'Salonpas Koyo',
          'FreshCare',
          'Safe Care',
          'Balsem Geliga',
          'Betadine',
          'Hansaplast',
          'Minyak Kayu Putih Cap Lang',
        ],
        sizes: ['15 ml', '30 ml', '60 ml', '120 ml', '1 Strip (4-10 tablet)', '1 Sachet (15 ml)'],
        units: ['sachet', 'strip', 'box', 'botol', 'pcs'],
        allowedMeasurementUnits: ['ml', 'pcs'],
      },
      {
        name: 'Rokok, Korek Api & Lilin',
        brands: [
          'Sampoerna Mild',
          'Gudang Garam Surya',
          'Djarum Super',
          'LA Bold',
          'Marlboro',
          'Dji Sam Soe',
          'Korek Tokai',
          'Korek Cricket',
          'Lilin Putih',
        ],
        sizes: ['12 batang', '16 batang', '20 batang', '1 Pack (Isi 8/50)', '1 Slop (10 bungkus)'],
        units: ['bungkus', 'slop', 'pcs', 'box'],
        allowedMeasurementUnits: ['pcs'],
      },
    ],
  },
];

const RETAIL_COMMON_CATEGORY_NAMES = INDOMARET_ALFAMART_RETAIL_GROUPS.map((g) => g.categoryName);

export const VERTICAL_TAXONOMY_PRESETS: Record<BusinessVertical, VerticalTaxonomyPresets> = {
  WARUNG_SEMBAKO: {
    commonCategories: RETAIL_COMMON_CATEGORY_NAMES,
    globalSizes: [
      { label: '250 ml', measurementUnit: 'ml' },
      { label: '500 ml', measurementUnit: 'ml' },
      { label: '1 liter', measurementUnit: 'liter' },
      { label: '2 liter', measurementUnit: 'liter' },
      { label: '250 gram', measurementUnit: 'gram' },
      { label: '500 gram', measurementUnit: 'gram' },
      { label: '1 kg', measurementUnit: 'kg' },
      { label: '5 kg', measurementUnit: 'kg' },
      { label: '70 gsm', measurementUnit: 'gsm' },
      { label: '80 gsm', measurementUnit: 'gsm' },
    ],
    globalUnits: [
      'pcs',
      'pack',
      'pouch',
      'botol',
      'karung',
      'dus',
      'rim',
      'renceng',
      'kg',
      'liter',
      'tabung',
      'galon',
    ],
    hierarchicalPresets: INDOMARET_ALFAMART_RETAIL_GROUPS,
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Beras',
        'Minyak Goreng',
        'Gula Pasir',
        'Tepung Terigu & Tapioka',
        'Mie Instan',
        'Air Mineral',
        'Kopi Sachet / Bubuk',
        'Susu UHT & Steril',
        'Sabun Mandi',
        'Deterjen & Pelembut Pakaian',
        'A4',
        'Gas Elpiji (LPG)',
      ],
      brands: [
        'Bimoli',
        'Minyakita',
        'Gulaku',
        'Rojolele',
        'Indomie',
        'Kapal Api',
        'Aqua',
        'Le Minerale',
        'Ultra Milk',
        'Lifebuoy',
        'Rinso',
        'Sinar Dunia (SiDU)',
        'PaperOne',
      ],
      sizes: [
        '500 ml',
        '1 liter',
        '2 liter',
        '250 gram',
        '500 gram',
        '1 kg',
        '5 kg',
        '70 gsm',
        '80 gsm',
      ],
      units: [
        'pcs',
        'pack',
        'pouch',
        'botol',
        'karung',
        'dus',
        'rim',
        'renceng',
        'kg',
        'liter',
        'tabung',
        'galon',
      ],
    },
  },
  TOKO_RETAIL: {
    commonCategories: [
      ...RETAIL_COMMON_CATEGORY_NAMES,
      'Elektronik & Gadget',
      'Fashion & Aksesoris',
    ],
    globalSizes: [
      { label: '250 ml', measurementUnit: 'ml' },
      { label: '500 ml', measurementUnit: 'ml' },
      { label: '1 liter', measurementUnit: 'liter' },
      { label: '2 liter', measurementUnit: 'liter' },
      { label: '250 gram', measurementUnit: 'gram' },
      { label: '500 gram', measurementUnit: 'gram' },
      { label: '1 kg', measurementUnit: 'kg' },
      { label: '70 gsm', measurementUnit: 'gsm' },
      { label: 'All Size', measurementUnit: 'pcs' },
    ],
    globalUnits: ['pcs', 'pack', 'pouch', 'botol', 'dus', 'box', 'rim', 'renceng', 'pasang', 'set'],
    hierarchicalPresets: [
      ...INDOMARET_ALFAMART_RETAIL_GROUPS,
      {
        categoryName: 'Elektronik & Gadget',
        aliases: ['gadget', 'aksesoris hp'],
        types: [
          {
            name: 'Aksesoris HP & Charger',
            brands: ['Anker', 'Baseus', 'Robot', 'Ugreen', 'Vivan'],
            sizes: ['1 Meter', '2 Meter', '20W', '33W', 'All Size'],
            units: ['pcs', 'box', 'pack'],
            allowedMeasurementUnits: ['pcs', 'cm'],
          },
          {
            name: 'Baterai & Lampu LED',
            brands: ['ABC Alkaline', 'Energizer', 'Philips LED', 'Hannochs'],
            sizes: ['AA (Isi 2)', 'AAA (Isi 2)', '9 Watt', '12 Watt'],
            units: ['pack', 'pcs', 'box', 'dus'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Fashion & Aksesoris',
        aliases: ['fashion & pakaian', 'aksesoris & tas'],
        types: [
          {
            name: 'Kemeja & Kaos',
            brands: ['Sentosa Basic', 'Urban Cotton', 'Nusantara Batik', 'Polos Premium'],
            sizes: ['S', 'M', 'L', 'XL'],
            units: ['pcs', 'lusin', 'pack'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Sandal & Kaos Kaki',
            brands: ['Swallow', 'Carvil', 'World Cup', 'Soka'],
            sizes: ['39', '40', '41', '42', 'All Size'],
            units: ['pasang', 'pcs', 'lusin'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Beras',
        'Minyak Goreng',
        'Mie Instan',
        'Air Mineral',
        'Susu UHT & Steril',
        'Sabun Mandi',
        'Deterjen & Pelembut Pakaian',
        'A4',
        'Aksesoris HP & Charger',
        'Baterai & Lampu LED',
      ],
      brands: [
        'Bimoli',
        'Indomie',
        'Aqua',
        'Ultra Milk',
        'Lifebuoy',
        'Rinso',
        'Sinar Dunia (SiDU)',
        'Anker',
        'Philips LED',
      ],
      sizes: ['500 ml', '1 liter', '2 liter', '500 gram', '1 kg', '70 gsm', 'All Size'],
      units: ['pcs', 'pack', 'pouch', 'botol', 'dus', 'box', 'rim', 'pasang'],
    },
  },
  TOKO_FASHION: {
    commonCategories: [
      'Atasan & Distro',
      'Celana & Bawahan',
      'Sepatu & Sneakers',
      'Hijab & Busana Muslim',
      'Tas & Aksesoris',
    ],
    globalSizes: [
      { label: 'S', measurementUnit: 'pcs' },
      { label: 'M', measurementUnit: 'pcs' },
      { label: 'L', measurementUnit: 'pcs' },
      { label: 'XL', measurementUnit: 'pcs' },
      { label: 'XXL', measurementUnit: 'pcs' },
      { label: 'All Size', measurementUnit: 'pcs' },
    ],
    globalUnits: ['pcs', 'pasang', 'set', 'lusin', 'kodi', 'box'],
    hierarchicalPresets: [
      {
        categoryName: 'Atasan & Distro',
        aliases: ['atasan', 'kaos & kemeja'],
        types: [
          {
            name: 'Kaos & T-Shirt Distro',
            brands: ['Erigo', 'Roughneck 1991', 'Screamous', 'Thanksinsomnia', 'Cotton Combed 24s'],
            sizes: ['S', 'M', 'L', 'XL', 'XXL'],
            units: ['pcs', 'lusin', 'kodi'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Kemeja, Hoodie & Jaket',
            brands: ['Erigo', 'Uniqlo Lokal', 'Executive', 'Eiger', 'Consina'],
            sizes: ['S', 'M', 'L', 'XL', 'XXL'],
            units: ['pcs', 'lusin'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Celana & Bawahan',
        aliases: ['celana', 'bawahan'],
        types: [
          {
            name: 'Celana Jeans / Chino / Cargo',
            brands: ['Lea', 'Cardinal', 'Lois', 'Emba Denim', 'Hammer'],
            sizes: ['28', '29', '30', '31', '32', '34', '36'],
            units: ['pcs', 'lusin'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Sepatu & Sneakers',
        aliases: ['sepatu', 'sandal & sepatu'],
        types: [
          {
            name: 'Sneakers & Sepatu Kasual',
            brands: ['Compass', 'Ventela', 'Patrobas', 'Aerostreet', 'Geoff Max', 'Brodo'],
            sizes: ['38', '39', '40', '41', '42', '43', '44'],
            units: ['pasang', 'box'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Hijab & Busana Muslim',
        aliases: ['busana muslim', 'hijab'],
        types: [
          {
            name: 'Hijab Voal / Pashmina',
            brands: ['Buttonscarves', 'Umama', 'Azara', 'Rabbani', 'Elzatta'],
            sizes: ['110 x 110 cm', '115 x 115 cm', '175 x 75 cm', 'All Size'],
            units: ['pcs', 'kodi', 'lusin', 'box'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
          {
            name: 'Baju Koko & Gamis',
            brands: ['Wadimor', 'Gajah Duduk', 'Rabbani', 'Al-Mia', 'Zoya'],
            sizes: ['S', 'M', 'L', 'XL', 'All Size'],
            units: ['pcs', 'box', 'kodi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Tas & Aksesoris',
        aliases: ['aksesoris', 'tas'],
        types: [
          {
            name: 'Tas Ransel, Selempang & Dompet',
            brands: ['Eiger', 'Bodypack', 'Exsport', 'Kalibre', 'Torch'],
            sizes: ['15 Liter', '20 Liter', '25 Liter', 'All Size'],
            units: ['pcs', 'set'],
            allowedMeasurementUnits: ['pcs', 'liter'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Kaos & T-Shirt Distro',
        'Kemeja, Hoodie & Jaket',
        'Celana Jeans / Chino / Cargo',
        'Sneakers & Sepatu Kasual',
        'Hijab Voal / Pashmina',
        'Tas Ransel, Selempang & Dompet',
      ],
      brands: ['Erigo', 'Ventela', 'Compass', 'Eiger', 'Lea', 'Rabbani', 'Umama'],
      sizes: ['S', 'M', 'L', 'XL', '30', '32', '40', '41', '42'],
      units: ['pcs', 'pasang', 'set', 'lusin', 'kodi', 'box'],
    },
  },
  TOKO_BANGUNAN: {
    commonCategories: [
      'Semen, Pasir & Bata',
      'Cat & Pelapis',
      'Besi, Baja Ringan & Kayu',
      'Pipa, Keramik & Sanitasi',
      'Alat Pertukangan & Listrik',
    ],
    globalSizes: [
      { label: '40 Kg', measurementUnit: 'kg' },
      { label: '50 Kg', measurementUnit: 'kg' },
      { label: '5 Kg', measurementUnit: 'kg' },
      { label: '20 Kg', measurementUnit: 'kg' },
      { label: '6 Meter', measurementUnit: 'cm' },
    ],
    globalUnits: ['sak', 'kubik', 'batang', 'lembar', 'dus', 'kaleng', 'pail', 'pcs', 'kg'],
    hierarchicalPresets: [
      {
        categoryName: 'Semen, Pasir & Bata',
        aliases: ['semen & perekat', 'material dasar'],
        types: [
          {
            name: 'Semen Portland',
            brands: ['Tiga Roda', 'Semen Gresik', 'Holcim / Dynamix', 'Semen Padang', 'Merah Putih'],
            sizes: ['40 Kg', '50 Kg'],
            units: ['sak', 'ton'],
            allowedMeasurementUnits: ['kg'],
          },
          {
            name: 'Semen Instan / Mortar',
            brands: ['MU (Mortar Utama)', 'AM Mortar', 'Sika', 'Lemkra'],
            sizes: ['5 Kg', '25 Kg', '40 Kg'],
            units: ['sak', 'pack'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
      {
        categoryName: 'Cat & Pelapis',
        aliases: ['cat', 'cat & pelapis anti bocor'],
        types: [
          {
            name: 'Cat Tembok Interior / Eksterior',
            brands: ['Nippon Paint', 'Dulux', 'Avitex', 'Jotun', 'Vinilex', 'Property'],
            sizes: ['1 Kg', '2.5 Liter', '5 Kg', '20 Liter', '25 Kg (Pail)'],
            units: ['kaleng', 'galon', 'pail', 'dus'],
            allowedMeasurementUnits: ['kg', 'liter'],
          },
          {
            name: 'Pelapis Anti Bocor & Thinner',
            brands: ['No Drop', 'Aquaproof', 'Avian', 'Impala'],
            sizes: ['1 Kg', '4 Kg', '20 Kg', '1 Liter'],
            units: ['kaleng', 'pail', 'botol'],
            allowedMeasurementUnits: ['kg', 'liter'],
          },
        ],
      },
      {
        categoryName: 'Besi, Baja Ringan & Kayu',
        aliases: ['besi & baja', 'kayu & triplek'],
        types: [
          {
            name: 'Besi Beton & Baja Ringan',
            brands: ['Krakatau Steel', 'Master Steel', 'Taso', 'Kencana'],
            sizes: ['8 mm x 12 m', '10 mm x 12 m', '12 mm x 12 m', 'C75 x 6 m'],
            units: ['batang', 'ikat'],
            allowedMeasurementUnits: ['mm', 'cm'],
          },
          {
            name: 'Triplek, GRC & Gypsum',
            brands: ['Jayaboard', 'Elephant', 'Aplus', 'Meranti'],
            sizes: ['3 mm (122x244 cm)', '9 mm (122x244 cm)', '12 mm (122x244 cm)'],
            units: ['lembar', 'kodi'],
            allowedMeasurementUnits: ['mm', 'lembar'],
          },
        ],
      },
      {
        categoryName: 'Pipa, Keramik & Sanitasi',
        aliases: ['pipa & keramik', 'keramik & sanitasi'],
        types: [
          {
            name: 'Pipa PVC & Fitting',
            brands: ['Rucika', 'Wavin', 'Maspion', 'Vinilon'],
            sizes: ['1/2 inch x 4 m', '3/4 inch x 4 m', '1 inch x 4 m', '3 inch x 4 m', '4 inch x 4 m'],
            units: ['batang', 'pcs'],
            allowedMeasurementUnits: ['mm', 'cm', 'pcs'],
          },
          {
            name: 'Keramik & Granit Lantai',
            brands: ['Roman', 'Platinum', 'Mulia', 'Asia Tile', 'Granito'],
            sizes: ['30x30 cm', '40x40 cm', '50x50 cm', '60x60 cm'],
            units: ['dus', 'm2', 'pcs'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Alat Pertukangan & Listrik',
        aliases: ['pertukangan', 'listrik & lampu'],
        types: [
          {
            name: 'Paku, Baut & Perkakas',
            brands: ['Tekiro', 'Bosch', 'Makita', 'Camel', 'Kenmaster'],
            sizes: ['2 inch', '3 inch', '5 cm', '7 cm', '1 Set'],
            units: ['kg', 'dus', 'pcs', 'set'],
            allowedMeasurementUnits: ['kg', 'cm', 'pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Semen Portland',
        'Cat Tembok Interior / Eksterior',
        'Besi Beton & Baja Ringan',
        'Pipa PVC & Fitting',
        'Keramik & Granit Lantai',
      ],
      brands: ['Tiga Roda', 'Semen Gresik', 'Nippon Paint', 'Dulux', 'Rucika', 'Roman'],
      sizes: ['40 Kg', '50 Kg', '5 Kg', '25 Kg (Pail)', '40x40 cm', '60x60 cm'],
      units: ['sak', 'kaleng', 'pail', 'batang', 'lembar', 'dus', 'pcs', 'kg'],
    },
  },
  PET_SHOP: {
    commonCategories: [
      'Makanan Kucing',
      'Makanan Anjing',
      'Pasir, Vitamin & Kebersihan',
      'Layanan Grooming & Pet Hotel',
      'Aksesoris & Kandang',
    ],
    globalSizes: [
      { label: '400 gram', measurementUnit: 'gram' },
      { label: '800 gram', measurementUnit: 'gram' },
      { label: '1.5 kg', measurementUnit: 'kg' },
      { label: '7 kg', measurementUnit: 'kg' },
      { label: '10 Liter', measurementUnit: 'liter' },
    ],
    globalUnits: ['pcs', 'pack', 'sak', 'kaleng', 'sesi', 'malam', 'botol'],
    hierarchicalPresets: [
      {
        categoryName: 'Makanan Kucing',
        aliases: ['makanan kucing & anjing', 'cat food'],
        types: [
          {
            name: 'Dry Food Kucing',
            brands: [
              'Royal Canin',
              'Whiskas',
              'Me-O',
              'Bolt',
              'Pro Plan',
              'Equilibrio',
              'Felibite',
              'Maxi',
            ],
            sizes: ['500 gram', '800 gram', '1.2 kg', '3 kg', '7 kg', '20 kg (Sak)'],
            units: ['pack', 'sak', 'kg', 'pcs'],
            allowedMeasurementUnits: ['gram', 'kg'],
          },
          {
            name: 'Wet Food / Kaleng & Pouch',
            brands: ['Whiskas', 'Sheba', 'Supercat', 'Me-O Creamy', 'Kit Cat'],
            sizes: ['80 gram (Pouch)', '85 gram (Pouch)', '400 gram (Kaleng)'],
            units: ['pouch', 'kaleng', 'pcs', 'dus'],
            allowedMeasurementUnits: ['gram'],
          },
        ],
      },
      {
        categoryName: 'Makanan Anjing',
        aliases: ['dog food'],
        types: [
          {
            name: 'Dry Food Anjing',
            brands: ['Royal Canin', 'Pedigree', 'Pro Plan', 'Alpo', 'Nature Bridge'],
            sizes: ['1.5 kg', '3 kg', '10 kg', '15 kg (Sak)'],
            units: ['pack', 'sak', 'kg'],
            allowedMeasurementUnits: ['kg', 'gram'],
          },
        ],
      },
      {
        categoryName: 'Pasir, Vitamin & Kebersihan',
        aliases: ['pasir, vitamin & aksesoris', 'pasir kucing'],
        types: [
          {
            name: 'Pasir Kucing (Bentonite / Tofu)',
            brands: ['Markotop', 'Top Cat', 'Soya Tofu', 'Clean Cat', 'Fuku'],
            sizes: ['5 Liter', '10 Liter', '25 Liter (Sak)'],
            units: ['sak', 'pack', 'pcs'],
            allowedMeasurementUnits: ['liter', 'kg'],
          },
          {
            name: 'Shampo, Obat & Vitamin Hewan',
            brands: ['Nutri-Plus Gel', 'Olive Care', 'Raid All', 'Revolution', 'Drontal'],
            sizes: ['100 ml', '250 ml', '1 Tablet'],
            units: ['botol', 'tube', 'tablet', 'pcs'],
            allowedMeasurementUnits: ['ml', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Layanan Grooming & Pet Hotel',
        aliases: ['layanan grooming', 'penitipan / pet hotel'],
        types: [
          {
            name: 'Grooming Sehat / Kutu / Jamur',
            brands: ['Kucing Kecil', 'Kucing Dewasa', 'Anjing Kecil', 'Anjing Besar'],
            sizes: ['1 Sesi (60 Menit)'],
            units: ['sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Penitipan / Pet Hotel',
            brands: ['Kandang Standar', 'VIP Room'],
            sizes: ['Per Malam'],
            units: ['malam', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Dry Food Kucing',
        'Wet Food / Kaleng & Pouch',
        'Dry Food Anjing',
        'Pasir Kucing (Bentonite / Tofu)',
        'Shampo, Obat & Vitamin Hewan',
      ],
      brands: ['Royal Canin', 'Whiskas', 'Bolt', 'Me-O', 'Pro Plan', 'Markotop'],
      sizes: ['85 gram (Pouch)', '500 gram', '1.2 kg', '7 kg', '10 Liter'],
      units: ['pack', 'pouch', 'kaleng', 'sak', 'botol', 'sesi', 'malam', 'pcs'],
    },
  },
  KEDAI_MAKAN: {
    commonCategories: [
      'Kopi & Espresso',
      'Non-Kopi & Teh',
      'Makanan Kedai',
      'Camilan & Pastry',
      'Bahan Baku',
      'Kemasan & Cup',
    ],
    globalSizes: [
      { label: 'Regular (250 ml)', measurementUnit: 'ml' },
      { label: 'Large (350 ml)', measurementUnit: 'ml' },
      { label: '1 liter', measurementUnit: 'liter' },
      { label: '500 gram', measurementUnit: 'gram' },
      { label: '1 kg', measurementUnit: 'kg' },
      { label: '1 Porsi', measurementUnit: 'pcs' },
    ],
    globalUnits: ['gelas', 'cup', 'porsi', 'botol', 'pcs', 'kg', 'liter', 'gram', 'pack'],
    hierarchicalPresets: [
      {
        categoryName: 'Kopi & Espresso',
        types: [
          {
            name: 'Kopi Susu',
            brands: ['House Blend', 'Arabika Gayo', 'Arabika Flores'],
            sizes: ['Regular (250 ml)', 'Large (350 ml)', '1 liter'],
            units: ['gelas', 'cup', 'botol'],
            allowedMeasurementUnits: ['ml', 'liter'],
          },
          {
            name: 'Kopi Hitam / Manual Brew',
            brands: ['Arabika Gayo', 'Arabika Toraja', 'House Blend'],
            sizes: ['Regular (250 ml)', 'Large (350 ml)'],
            units: ['gelas', 'cup'],
            allowedMeasurementUnits: ['ml'],
          },
        ],
      },
      {
        categoryName: 'Non-Kopi & Teh',
        types: [
          {
            name: 'Matcha, Cokelat & Thai Tea',
            brands: ['Uji Matcha', 'Belgian Choco', 'Thai Tea'],
            sizes: ['Regular (250 ml)', 'Large (350 ml)', '1 liter'],
            units: ['gelas', 'cup', 'botol'],
            allowedMeasurementUnits: ['ml', 'liter'],
          },
        ],
      },
      {
        categoryName: 'Makanan Kedai',
        types: [
          {
            name: 'Nasi & Mie Spesial',
            brands: ['Homemade', 'Signature Kedai'],
            sizes: ['Reguler', 'Jumbo'],
            units: ['porsi', 'piring', 'box'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Camilan & Pastry',
        aliases: ['jajan & keripik umkm', 'pastry & snack'],
        types: [
          {
            name: 'Donat, Croissant & Kue Titipan',
            brands: ['Tanpa Merek (Titipan UMKM)', 'Homemade', 'Produksi Rumahan'],
            sizes: ['Satuan (1 pcs)', 'Rp2.000-an', 'Isi 6 pcs'],
            units: ['pcs', 'box', 'mika', 'pack'],
            allowedMeasurementUnits: ['pcs', 'gram'],
          },
          {
            name: 'Keripik & Snack Kedai',
            brands: ['Tanpa Merek (Titipan UMKM)', 'Homemade'],
            sizes: ['1 Porsi', '100 gram', '200 gram'],
            units: ['porsi', 'bungkus', 'pack', 'toples'],
            allowedMeasurementUnits: ['gram', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Bahan Baku',
        types: [
          {
            name: 'Biji Kopi',
            brands: ['Arabika Gayo', 'Robusta Lampung', 'House Blend'],
            sizes: ['250 gram', '500 gram', '1 kg'],
            units: ['kg', 'pack', 'gram'],
            allowedMeasurementUnits: ['gram', 'kg'],
          },
          {
            name: 'Susu & Sirup',
            brands: ['Greenfields', 'Diamond', 'Oatside', 'Monin', 'Denali'],
            sizes: ['750 ml', '1 liter'],
            units: ['liter', 'botol', 'pack'],
            allowedMeasurementUnits: ['ml', 'liter'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Kopi Susu', 'Kopi Hitam / Manual Brew', 'Matcha, Cokelat & Thai Tea', 'Nasi & Mie Spesial', 'Biji Kopi', 'Susu & Sirup'],
      brands: ['House Blend', 'Arabika Gayo', 'Greenfields', 'Diamond', 'Oatside', 'Monin', 'Homemade'],
      sizes: ['Regular (250 ml)', 'Large (350 ml)', '1 liter', '500 gram', '1 kg', '1 Porsi'],
      units: ['gelas', 'cup', 'porsi', 'botol', 'pcs', 'kg', 'liter', 'gram', 'pack'],
    },
  },
  RESTORAN: {
    commonCategories: [
      'Hidangan Utama',
      'Menu Pembuka',
      'Minuman & Jus',
      'Dessert',
      'Paket Keluarga',
      'Bahan Baku Dapur',
    ],
    globalSizes: [
      { label: 'Reguler', measurementUnit: 'pcs' },
      { label: 'Jumbo', measurementUnit: 'pcs' },
      { label: '500 gram', measurementUnit: 'gram' },
      { label: '1 kg', measurementUnit: 'kg' },
      { label: '1 liter', measurementUnit: 'liter' },
    ],
    globalUnits: ['porsi', 'piring', 'mangkok', 'gelas', 'teko', 'paket', 'kg', 'liter', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Hidangan Utama',
        types: [
          {
            name: 'Ayam / Bebek',
            brands: ['Signature Chef', 'Lokal Segar'],
            sizes: ['Reguler', 'Jumbo'],
            units: ['porsi', 'piring', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Daging Sapi',
            brands: ['Signature Chef', 'Impor Premium'],
            sizes: ['Reguler', 'Jumbo'],
            units: ['porsi', 'mangkok', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Minuman & Jus',
        types: [
          {
            name: 'Jus Segar & Es Teh',
            brands: ['Fresh Made', 'Homemade'],
            sizes: ['300 ml (Gelas)', '1 Liter (Pitcher)'],
            units: ['gelas', 'teko', 'botol'],
            allowedMeasurementUnits: ['ml', 'liter'],
          },
        ],
      },
      {
        categoryName: 'Bahan Baku Dapur',
        types: [
          {
            name: 'Daging & Unggas',
            brands: ['PT Unggas Jaya', 'RPH Dharma Jaya', 'Lokal Segar'],
            sizes: ['500 gram', '1 kg', '5 kg'],
            units: ['kg', 'pack'],
            allowedMeasurementUnits: ['gram', 'kg'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Ayam / Bebek', 'Daging Sapi', 'Jus Segar & Es Teh', 'Daging & Unggas'],
      brands: ['Signature Chef', 'Lokal Segar', 'Impor Premium', 'Homemade'],
      sizes: ['Reguler', 'Jumbo', '500 gram', '1 kg'],
      units: ['porsi', 'piring', 'mangkok', 'gelas', 'teko', 'paket', 'kg', 'liter', 'pcs'],
    },
  },
  FREELANCE: {
    commonCategories: [
      'Layanan Desain & Konsultasi',
      'Desain & Branding',
      'Pengembangan Web & App',
      'Konten & Pemasaran Digital',
      'Maintenance Bulanan',
    ],
    globalSizes: [
      { label: '1-3 Hari Kerja', measurementUnit: 'pcs' },
      { label: '1 Minggu', measurementUnit: 'pcs' },
      { label: '2 Minggu', measurementUnit: 'pcs' },
      { label: '1 Bulan', measurementUnit: 'pcs' },
    ],
    globalUnits: ['proyek', 'jam', 'paket', 'bulan', 'halaman', 'sesi'],
    hierarchicalPresets: [
      {
        categoryName: 'Layanan Desain & Konsultasi',
        types: [
          {
            name: 'Brand Identity & Logo',
            brands: ['Paket Basic', 'Paket Professional', 'Paket Enterprise'],
            sizes: ['1 Minggu', '2 Minggu'],
            units: ['proyek', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'UI/UX & Website',
            brands: ['Paket Basic', 'Paket Professional', 'Custom'],
            sizes: ['2 Minggu', '1 Bulan'],
            units: ['proyek', 'halaman', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Brand Identity & Logo', 'UI/UX & Website', 'Audit & Konsultasi', 'Maintenance Bulanan'],
      brands: ['Paket Basic', 'Paket Professional', 'Paket Enterprise', 'Custom'],
      sizes: ['1-3 Hari Kerja', '1 Minggu', '2 Minggu', '1 Bulan'],
      units: ['proyek', 'jam', 'paket', 'bulan', 'halaman', 'sesi'],
    },
  },
  KOST_KONTRAKAN: {
    commonCategories: ['Sewa Kamar', 'Utilitas & Listrik', 'Layanan Tambahan', 'Perlengkapan Kamar'],
    globalSizes: [
      { label: '3x3 m', measurementUnit: 'cm' },
      { label: '3x4 m', measurementUnit: 'cm' },
      { label: '4x5 m', measurementUnit: 'cm' },
      { label: '1 Bulan', measurementUnit: 'pcs' },
      { label: '1 Tahun', measurementUnit: 'pcs' },
    ],
    globalUnits: ['bulan', 'tahun', 'kamar', 'kwh', 'm3', 'paket'],
    hierarchicalPresets: [
      {
        categoryName: 'Sewa Kamar',
        types: [
          {
            name: 'Kamar Standar',
            brands: ['AC + KM Dalam', 'Non-AC + KM Luar'],
            sizes: ['3x3 m', '3x4 m'],
            units: ['bulan', 'tahun'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
          {
            name: 'Kamar VIP / Studio',
            brands: ['Full Furnished', 'Semi Furnished'],
            sizes: ['4x5 m'],
            units: ['bulan', 'tahun'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Kamar Standar', 'Kamar VIP / Studio', 'Token Listrik', 'Air & WiFi', 'Laundry'],
      brands: ['AC + KM Dalam', 'Full Furnished', 'PLN', 'PDAM'],
      sizes: ['3x3 m', '3x4 m', '4x5 m', '1 Bulan', '1 Tahun'],
      units: ['bulan', 'tahun', 'kamar', 'kwh', 'm3', 'paket'],
    },
  },
  PETERNAKAN_PERTANIAN: {
    commonCategories: ['Hasil Panen', 'Pakan Ternak', 'Bibit & Benih', 'Pupuk & Nutrisi', 'Obat & Vitamin'],
    globalSizes: [
      { label: '1 kg', measurementUnit: 'kg' },
      { label: '5 kg', measurementUnit: 'kg' },
      { label: '25 kg', measurementUnit: 'kg' },
      { label: '50 kg', measurementUnit: 'kg' },
      { label: '500 ml', measurementUnit: 'ml' },
      { label: '1 liter', measurementUnit: 'liter' },
    ],
    globalUnits: ['kg', 'ekor', 'ton', 'karung', 'sak', 'liter', 'botol', 'box', 'tray'],
    hierarchicalPresets: [
      {
        categoryName: 'Pakan Ternak',
        types: [
          {
            name: 'Pakan Broiler Starter/Finisher',
            brands: ['Pokphand (CP)', 'Japfa Comfeed', 'Malindo', 'New Hope'],
            sizes: ['25 kg', '50 kg'],
            units: ['sak', 'karung', 'kg'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
      {
        categoryName: 'Pupuk & Nutrisi',
        types: [
          {
            name: 'Pupuk Urea / NPK',
            brands: ['Pupuk Indonesia', 'Phonska', 'Mutiara 16-16-16'],
            sizes: ['25 kg', '50 kg'],
            units: ['karung', 'kg'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
      {
        categoryName: 'Hasil Panen',
        types: [
          {
            name: 'Ayam Broiler Hidup / Karkas',
            brands: ['Grade A', 'Grade B'],
            sizes: ['1 kg', '1.8 kg', '2 kg'],
            units: ['kg', 'ekor'],
            allowedMeasurementUnits: ['kg'],
          },
          {
            name: 'Gabah Kering Panen / Beras',
            brands: ['IR64', 'Ciherang', 'Invari 32'],
            sizes: ['25 kg', '50 kg'],
            units: ['kg', 'karung', 'ton'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Ayam Broiler Hidup / Karkas', 'Gabah Kering Panen / Beras', 'Pakan Broiler Starter/Finisher', 'Bibit DOC', 'Pupuk Urea / NPK', 'Vitamin & Vaksin'],
      brands: ['Pokphand (CP)', 'Japfa Comfeed', 'Pupuk Indonesia', 'Phonska', 'Medion', 'Grade A'],
      sizes: ['1 kg', '5 kg', '25 kg', '50 kg', '500 ml', '1 liter'],
      units: ['kg', 'ekor', 'ton', 'karung', 'sak', 'liter', 'botol', 'box', 'tray'],
    },
  },
  BARBERSHOP_SALON: {
    commonCategories: ['Layanan Potong & Styling', 'Perawatan Rambut & Creambath', 'Pewarnaan & Smoothing', 'Produk Retail Haircare'],
    globalSizes: [
      { label: '30 Menit', measurementUnit: 'pcs' },
      { label: '45 Menit', measurementUnit: 'pcs' },
      { label: '60 Menit', measurementUnit: 'pcs' },
      { label: '100 gram', measurementUnit: 'gram' },
      { label: '100 ml', measurementUnit: 'ml' },
      { label: '250 ml', measurementUnit: 'ml' },
    ],
    globalUnits: ['sesi', 'paket', 'jar', 'botol', 'tube', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Layanan Potong & Styling',
        types: [
          {
            name: 'Gentleman Haircut',
            brands: ['Senior Barber', 'Junior Barber', 'VIP Stylist'],
            sizes: ['30 Menit', '45 Menit'],
            units: ['sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Shaving & Beard Trim',
            brands: ['Senior Barber', 'VIP Stylist'],
            sizes: ['30 Menit'],
            units: ['sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Produk Retail Haircare',
        types: [
          {
            name: 'Pomade & Clay',
            brands: ['Suavecito', 'Smith Men Supply', 'Gatsby', 'Chief Barber'],
            sizes: ['100 gram'],
            units: ['jar', 'pcs'],
            allowedMeasurementUnits: ['gram'],
          },
          {
            name: 'Hair Tonic & Serum',
            brands: ['Makarizo', 'Loreal', 'Chief Barber'],
            sizes: ['100 ml', '250 ml'],
            units: ['botol', 'pcs'],
            allowedMeasurementUnits: ['ml'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Gentleman Haircut', 'Shaving & Beard Trim', 'Creambath & Spa', 'Hair Coloring', 'Pomade & Clay', 'Hair Tonic & Serum'],
      brands: ['Senior Barber', 'VIP Stylist', 'Suavecito', 'Chief Barber', 'Makarizo', 'Loreal'],
      sizes: ['30 Menit', '45 Menit', '60 Menit', '100 gram', '100 ml', '250 ml'],
      units: ['sesi', 'paket', 'jar', 'botol', 'tube', 'pcs'],
    },
  },
  MANUFAKTUR_KECIL: {
    commonCategories: ['Produk Jadi Konveksi / Mebel', 'Bahan Baku Kain & Kayu', 'Aksesoris & Finishing'],
    globalSizes: [
      { label: 'S', measurementUnit: 'pcs' },
      { label: 'M', measurementUnit: 'pcs' },
      { label: 'L', measurementUnit: 'pcs' },
      { label: 'XL', measurementUnit: 'pcs' },
      { label: '1 Meter', measurementUnit: 'cm' },
      { label: '1 Lembar', measurementUnit: 'lembar' },
    ],
    globalUnits: ['pcs', 'meter', 'yard', 'lembar', 'batang', 'set', 'lusin', 'kodi'],
    hierarchicalPresets: [
      {
        categoryName: 'Produk Jadi Konveksi / Mebel',
        types: [
          {
            name: 'Baju Jahit / Seragam Custom',
            brands: ['Produksi Sendiri', 'Custom Order'],
            sizes: ['S', 'M', 'L', 'XL'],
            units: ['pcs', 'lusin', 'kodi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Bahan Baku Kain & Kayu',
        types: [
          {
            name: 'Kain Katun & Bahan Baku',
            brands: ['Toyobo', 'Cotton Combed 24s', 'Nagata Drill'],
            sizes: ['1 Meter', '1 Roll (50 Yard)'],
            units: ['meter', 'yard', 'roll'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Baju Jahit / Seragam Custom', 'Furniture Kayu', 'Kain Katun & Bahan Baku', 'Benang & Aksesoris'],
      brands: ['Produksi Sendiri', 'Custom Order', 'Toyobo', 'Cotton Combed 24s'],
      sizes: ['S', 'M', 'L', 'XL', '1 Meter', '1 Lembar'],
      units: ['pcs', 'meter', 'yard', 'lembar', 'batang', 'set', 'lusin', 'kodi'],
    },
  },
  LAUNDRY: {
    commonCategories: ['Cuci Kiloan', 'Cuci Satuan & Dry Clean', 'Express & Kilat', 'Parfum & Deterjen'],
    globalSizes: [
      { label: 'Reguler 2 Hari', measurementUnit: 'pcs' },
      { label: 'Express 6 Jam', measurementUnit: 'pcs' },
      { label: '1 Kg', measurementUnit: 'kg' },
    ],
    globalUnits: ['kg', 'pcs', 'pasang', 'paket', 'set'],
    hierarchicalPresets: [
      {
        categoryName: 'Cuci Kiloan',
        types: [
          {
            name: 'Cuci Komplit Lipat / Setrika',
            brands: ['Reguler', 'Express'],
            sizes: ['1 Kg', '3 Kg', '5 Kg'],
            units: ['kg', 'paket'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Cuci Komplit Lipat / Setrika', 'Setrika Saja', 'Bedcover & Selimut', 'Cuci Sepatu / Tas'],
      brands: ['Reguler', 'Express', 'VIP'],
      sizes: ['Reguler 2 Hari', 'Express 6 Jam', '1 Kg'],
      units: ['kg', 'pcs', 'pasang', 'paket', 'set'],
    },
  },
  CUCI_KENDARAAN: {
    commonCategories: ['Cuci Motor', 'Cuci Mobil', 'Detailing & Salon Mobil', 'Aksesoris & Parfum'],
    globalSizes: [
      { label: 'Motor Bebek/Matic', measurementUnit: 'pcs' },
      { label: 'Motor Besar', measurementUnit: 'pcs' },
      { label: 'Mobil Kecil/City Car', measurementUnit: 'pcs' },
      { label: 'Mobil SUV/MPV', measurementUnit: 'pcs' },
    ],
    globalUnits: ['unit', 'sesi', 'paket', 'botol', 'pcs'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Cuci Salju Motor', 'Cuci Hidrolik Mobil', 'Vacuum Interior', 'Wax & Poles Body'],
      brands: ['Standar', 'Premium Wax', 'Nano Ceramic'],
      sizes: ['Motor Bebek/Matic', 'Motor Besar', 'Mobil Kecil/City Car', 'Mobil SUV/MPV'],
      units: ['unit', 'sesi', 'paket', 'botol', 'pcs'],
    },
  },
  BARBERSHOP: {
    commonCategories: ['Potong Rambut Pria', 'Shaving & Grooming', 'Produk Pomade & Haircare'],
    globalSizes: [
      { label: '30 Menit', measurementUnit: 'pcs' },
      { label: '45 Menit', measurementUnit: 'pcs' },
      { label: '100 gram', measurementUnit: 'gram' },
    ],
    globalUnits: ['sesi', 'paket', 'jar', 'botol', 'pcs'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Gentleman Haircut', 'Skin Fade', 'Beard Trim & Shave', 'Hot Towel Massage', 'Pomade & Clay'],
      brands: ['Senior Kapster', 'Master Barber', 'Chief', 'Smith'],
      sizes: ['30 Menit', '45 Menit', '100 gram'],
      units: ['sesi', 'paket', 'jar', 'botol', 'pcs'],
    },
  },
  SALON_KECANTIKAN: {
    commonCategories: ['Potong & Blow Wanita', 'Smoothing & Rebonding', 'Nail Art & Mani-Pedi', 'Hair Coloring & Treatment'],
    globalSizes: [
      { label: 'Rambut Pendek', measurementUnit: 'pcs' },
      { label: 'Rambut Sedang', measurementUnit: 'pcs' },
      { label: 'Rambut Panjang', measurementUnit: 'pcs' },
    ],
    globalUnits: ['sesi', 'paket', 'set', 'botol', 'pcs'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Rebonding / Smoothing', 'Nail Art Gel', 'Manicure & Pedicure', 'Hair Coloring', 'Creambath & Hair Spa'],
      brands: ['Loreal', 'Makarizo', 'Matrix', 'OPI Gel'],
      sizes: ['Rambut Pendek', 'Rambut Sedang', 'Rambut Panjang'],
      units: ['sesi', 'paket', 'set', 'botol', 'pcs'],
    },
  },
  SPA_WELLNESS: {
    commonCategories: ['Pijat & Refleksi', 'Body Scrub & Lulur', 'Paket Couple & VIP SPA', 'Essential Oil & Herbal'],
    globalSizes: [
      { label: '60 Menit', measurementUnit: 'pcs' },
      { label: '90 Menit', measurementUnit: 'pcs' },
      { label: '120 Menit', measurementUnit: 'pcs' },
    ],
    globalUnits: ['sesi', 'paket', 'botol', 'pcs'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Traditional Massage', 'Reflexology', 'Balinese Boreh / Lulur', 'Aromatherapy SPA', 'Sauna & Bath'],
      brands: ['Terapis Senior', 'VIP Room', 'Bali Botanical'],
      sizes: ['60 Menit', '90 Menit', '120 Menit'],
      units: ['sesi', 'paket', 'botol', 'pcs'],
    },
  },
  BAKERY_CATERING: {
    commonCategories: ['Roti & Pastry Harian', 'Kue Ulang Tahun (Pre-Order)', 'Nasi Box & Catering', 'Hampers & Parcel'],
    globalSizes: [
      { label: 'Diameter 16 cm', measurementUnit: 'cm' },
      { label: 'Diameter 20 cm', measurementUnit: 'cm' },
      { label: 'Box Isi 6', measurementUnit: 'pcs' },
      { label: 'Box Isi 12', measurementUnit: 'pcs' },
    ],
    globalUnits: ['pcs', 'box', 'loyang', 'paket', 'porsi', 'keranjang'],
    hierarchicalPresets: [
      {
        categoryName: 'Roti & Pastry Harian',
        types: [
          {
            name: 'Roti Manis & Croissant',
            brands: ['Homemade Kitchen', 'Premium Butter'],
            sizes: ['Satuan', 'Box Isi 6', 'Box Isi 12'],
            units: ['pcs', 'box'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Kue Ulang Tahun (Pre-Order)',
        types: [
          {
            name: 'Birthday Cake Custom',
            brands: ['Custom PO', 'Premium Butter'],
            sizes: ['Diameter 16 cm', 'Diameter 20 cm', 'Diameter 24 cm'],
            units: ['loyang', 'box', 'pcs'],
            allowedMeasurementUnits: ['cm'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Birthday Cake Custom', 'Nasi Box Catering', 'Hampers Lebaran/Natal', 'Roti Manis & Croissant', 'Kue Kering'],
      brands: ['Homemade Kitchen', 'Premium Butter', 'Custom PO'],
      sizes: ['Diameter 16 cm', 'Diameter 20 cm', 'Box Isi 6', 'Box Isi 12'],
      units: ['pcs', 'box', 'loyang', 'paket', 'porsi', 'keranjang'],
    },
  },
  RENTAL_KENDARAAN: {
    commonCategories: ['Sewa Mobil Lepas Kunci', 'Sewa Mobil + Sopir', 'Sewa Motor Harian', 'Biaya Tambahan (Overtime/BBM)'],
    globalSizes: [
      { label: '12 Jam', measurementUnit: 'pcs' },
      { label: '24 Jam / Harian', measurementUnit: 'pcs' },
      { label: 'Mingguan', measurementUnit: 'pcs' },
    ],
    globalUnits: ['hari', 'jam', 'paket', 'unit'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['MPV 7-Seater', 'City Car Matic', 'Motor Matic 150cc', 'Jasa Sopir', 'Antar-Jemput Bandara'],
      brands: ['Toyota', 'Honda', 'Daihatsu', 'Yamaha'],
      sizes: ['12 Jam', '24 Jam / Harian', 'Mingguan'],
      units: ['hari', 'jam', 'paket', 'unit'],
    },
  },
  SEWA_LAPANGAN: {
    commonCategories: ['Lapangan Badminton', 'Lapangan Futsal', 'Lapangan Padel', 'Sewa Alat & Kantin'],
    globalSizes: [
      { label: '1 Jam', measurementUnit: 'pcs' },
      { label: '2 Jam', measurementUnit: 'pcs' },
      { label: 'Member Bulanan', measurementUnit: 'pcs' },
    ],
    globalUnits: ['jam', 'sesi', 'paket', 'tabung', 'botol', 'pcs'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Court Badminton', 'Court Futsal Vinyl', 'Court Padel', 'Shuttlecock', 'Sewa Raket', 'Minuman Dingin'],
      brands: ['Reguler Siang', 'Prime Time Malam', 'Yonex', 'Pocari'],
      sizes: ['1 Jam', '2 Jam', 'Member Bulanan'],
      units: ['jam', 'sesi', 'paket', 'tabung', 'botol', 'pcs'],
    },
  },
  BIMBEL_KURSUS_GYM: {
    commonCategories: ['SPP & Paket Kursus', 'Membership Gym / Studio', 'Kelas Privat & Personal Trainer', 'Modul & Perlengkapan'],
    globalSizes: [
      { label: 'Bulanan', measurementUnit: 'pcs' },
      { label: 'Per 8 Sesi', measurementUnit: 'pcs' },
      { label: 'Harian / Visit', measurementUnit: 'pcs' },
    ],
    globalUnits: ['bulan', 'sesi', 'paket', 'visit', 'pcs'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['SPP Bimbel Bulanan', 'Kursus Bahasa / Musik', 'Daycare Bulanan', 'Gym Membership', 'Personal Trainer'],
      brands: ['Reguler', 'Intensif', 'VIP Privat'],
      sizes: ['Bulanan', 'Per 8 Sesi', 'Harian / Visit'],
      units: ['bulan', 'sesi', 'paket', 'visit', 'pcs'],
    },
  },
  HOMESTAY_VILLA: {
    commonCategories: ['Sewa Kamar & Villa', 'Sewa Slot Jam / Transit', 'Extra Bed & Sarapan', 'Layanan Tamu'],
    globalSizes: [
      { label: 'Per Malam', measurementUnit: 'pcs' },
      { label: 'Slot 3 Jam', measurementUnit: 'pcs' },
      { label: 'Slot 6 Jam', measurementUnit: 'pcs' },
    ],
    globalUnits: ['malam', 'slot', 'paket', 'pcs'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Private Pool Villa', 'Deluxe Room', 'Family Suite', 'Extra Bed', 'Floating Breakfast'],
      brands: ['Direct Booking', 'Traveloka', 'Airbnb', 'Tiket.com'],
      sizes: ['Per Malam', 'Slot 3 Jam', 'Slot 6 Jam'],
      units: ['malam', 'slot', 'paket', 'pcs'],
    },
  },
  SEWA_GARASI: {
    commonCategories: ['Sewa Garasi Bulanan', 'Parkir Harian / Mingguan', 'Layanan Tambahan'],
    globalSizes: [
      { label: 'Indoor Tertutup', measurementUnit: 'pcs' },
      { label: 'Kanopi', measurementUnit: 'pcs' },
    ],
    globalUnits: ['bulan', 'hari', 'slot', 'paket'],
    hierarchicalPresets: [],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Slot Mobil Indoor', 'Slot Mobil Kanopi', 'Slot Motor', 'Cuci Mobil Bulanan'],
      brands: ['Bulanan', 'Harian'],
      sizes: ['Indoor Tertutup', 'Kanopi'],
      units: ['bulan', 'hari', 'slot', 'paket'],
    },
  },
};

export const RETAIL_PRESET_AUTO_HYDRATE_VERTICALS: ReadonlySet<BusinessVertical> = new Set([
  'WARUNG_SEMBAKO',
  'TOKO_RETAIL',
  'TOKO_FASHION',
  'TOKO_BANGUNAN',
  'PET_SHOP',
]);

export function mergeUniqueTaxonomyValues(existing: string[], incoming: string[]): string[] {
  const seen = new Set(existing.map((v) => v.trim().toLowerCase()));
  const result = [...existing];
  for (const raw of incoming) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function inferMeasurementUnit(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes('gsm')) return 'gsm';
  if (lower.includes('lembar') || lower.includes('sheet')) return 'lembar';
  if (lower.includes('kg')) return 'kg';
  if (lower.includes('gram') || /\b\d+(\.\d+)?\s*gr\b/.test(lower)) return 'gram';
  if (lower.includes('ml')) return 'ml';
  if (lower.includes('liter') || /\b\d+(\.\d+)?\s*l\b/.test(lower)) return 'liter';
  if (lower.includes('mg')) return 'mg';
  if (lower.includes('oz')) return 'oz';
  if (lower.includes('mm')) return 'mm';
  if (lower.includes('cm') || /\d+\s*x\s*\d+\s*m\b/.test(lower)) return 'cm';
  return 'pcs';
}

/**
 * Deterministically infers compatible measurement units for a custom/untyped Jenis name (0 AI tokens).
 */
export function inferAllowedMeasurementUnitsFromTypeName(typeName: string): string[] | null {
  const lower = typeName.trim().toLowerCase();
  if (!lower) return null;
  if (
    lower.includes('minyak') ||
    lower.includes('kecap') ||
    lower.includes('saus') ||
    lower.includes('sambal') ||
    lower.includes('air mineral') ||
    lower.includes('galon') ||
    lower.includes('sirup') ||
    lower.includes('shampo') ||
    lower.includes('sabun cair') ||
    lower.includes('cuci piring') ||
    lower.includes('pembersih lantai') ||
    lower.includes('minuman') ||
    lower.includes('susu uht') ||
    lower.includes('susu cair') ||
    lower.includes('oli') ||
    lower.includes('parfum') ||
    lower.includes('telon')
  ) {
    return ['ml', 'liter'];
  }
  if (
    lower.includes('kertas') ||
    lower.includes('hvs') ||
    /\ba4\b/.test(lower) ||
    /\bf4\b/.test(lower) ||
    lower.includes('folio') ||
    /\ba3\b/.test(lower)
  ) {
    return ['gsm', 'lembar'];
  }
  if (
    lower.includes('beras') ||
    lower.includes('gula') ||
    lower.includes('tepung') ||
    lower.includes('kopi bubuk') ||
    lower.includes('garam') ||
    lower.includes('telur') ||
    lower.includes('semen') ||
    lower.includes('pakan') ||
    lower.includes('dry food') ||
    lower.includes('wet food') ||
    lower.includes('snack') ||
    lower.includes('keripik') ||
    lower.includes('biskuit') ||
    lower.includes('elpiji') ||
    lower.includes('lpg')
  ) {
    return ['gram', 'kg'];
  }
  if (
    lower.includes('cat tembok') ||
    lower.includes('pelapis') ||
    lower.includes('deterjen') ||
    lower.includes('sabun mandi')
  ) {
    return ['ml', 'liter', 'gram', 'kg'];
  }
  if (
    lower.includes('pipa') ||
    lower.includes('besi') ||
    lower.includes('keramik') ||
    lower.includes('triplek')
  ) {
    return ['mm', 'cm', 'lembar', 'pcs'];
  }
  return null;
}

export function findMatchingPresetGroup(
  vertical: BusinessVertical,
  categoryName: string
): HierarchicalPresetGroup | null {
  const preset = VERTICAL_TAXONOMY_PRESETS[vertical];
  if (!preset) return null;
  const clean = categoryName.trim().toLowerCase();
  if (!clean) return null;

  for (const group of preset.hierarchicalPresets) {
    if (group.categoryName.trim().toLowerCase() === clean) {
      return group;
    }
    if (group.aliases?.some((a) => a.trim().toLowerCase() === clean)) {
      return group;
    }
  }
  return null;
}

export function syncFlatArraysFromItems(taxonomy: CatalogTaxonomy): CatalogTaxonomy {
  const ptItems = taxonomy.productTypeItems ?? [];
  const brItems = taxonomy.brandItems ?? [];
  const szItems = taxonomy.sizeItems ?? [];
  const unItems = taxonomy.unitItems ?? [];

  return {
    ...taxonomy,
    productTypeItems: ptItems,
    brandItems: brItems,
    sizeItems: szItems,
    unitItems: unItems,
    productTypes:
      ptItems.length > 0
        ? mergeUniqueTaxonomyValues([], ptItems.map((i) => i.name))
        : taxonomy.productTypes,
    brands:
      brItems.length > 0
        ? mergeUniqueTaxonomyValues([], brItems.map((i) => i.name))
        : taxonomy.brands,
    sizes:
      szItems.length > 0
        ? mergeUniqueTaxonomyValues([], szItems.map((i) => i.label))
        : taxonomy.sizes,
    units:
      unItems.length > 0
        ? mergeUniqueTaxonomyValues([], unItems.map((i) => i.name))
        : taxonomy.units,
  };
}

function appendPresetGroupRecords(params: {
  group: HierarchicalPresetGroup;
  matchedCat: Category;
  productTypeItems: TaxonomyProductType[];
  brandItems: TaxonomyBrand[];
  sizeItems: TaxonomySize[];
  unitItems: TaxonomyUnit[];
  seqBase: number;
}): number {
  const { group, matchedCat, productTypeItems, brandItems, sizeItems, unitItems } = params;
  let seq = params.seqBase;

  for (const typeDef of group.types) {
    let existingType = productTypeItems.find(
      (pt) =>
        pt.categoryId === matchedCat.id &&
        pt.name.trim().toLowerCase() === typeDef.name.trim().toLowerCase()
    );

    if (!existingType) {
      existingType = {
        id: `pt-${matchedCat.id}-${seq++}`,
        categoryId: matchedCat.id,
        name: typeDef.name,
        allowedMeasurementUnits: typeDef.allowedMeasurementUnits
          ? [...typeDef.allowedMeasurementUnits]
          : undefined,
        brandPacks: typeDef.brandPacks ? { ...typeDef.brandPacks } : undefined,
      };
      productTypeItems.push(existingType);
    } else {
      if (
        typeDef.allowedMeasurementUnits &&
        (!existingType.allowedMeasurementUnits || existingType.allowedMeasurementUnits.length === 0)
      ) {
        existingType.allowedMeasurementUnits = [...typeDef.allowedMeasurementUnits];
      }
      if (typeDef.brandPacks && !existingType.brandPacks) {
        existingType.brandPacks = { ...typeDef.brandPacks };
      }
    }

    const typeId = existingType.id;

    for (const brandName of typeDef.brands) {
      const existsBrand = brandItems.some(
        (b) =>
          b.categoryId === matchedCat.id &&
          b.productTypeId === typeId &&
          b.name.trim().toLowerCase() === brandName.trim().toLowerCase()
      );
      if (!existsBrand) {
        brandItems.push({
          id: `br-${typeId}-${seq++}`,
          categoryId: matchedCat.id,
          productTypeId: typeId,
          name: brandName,
        });
      }
    }

    const baseSizeSet = new Set((typeDef.sizes ?? []).map((s) => s.trim().toLowerCase()));
    const baseUnitSet = new Set((typeDef.units ?? []).map((u) => u.trim().toLowerCase()));

    // Only tag brandNames on brand-exclusive items (not part of base typeDef.sizes/units)
    const brandSizeMap = new Map<string, string[]>();
    const brandUnitMap = new Map<string, string[]>();
    if (typeDef.brandPacks) {
      for (const [bName, pack] of Object.entries(typeDef.brandPacks)) {
        for (const sz of pack.sizes ?? []) {
          const k = sz.trim().toLowerCase();
          if (baseSizeSet.has(k)) continue;
          const list = brandSizeMap.get(k) ?? [];
          if (!list.includes(bName)) list.push(bName);
          brandSizeMap.set(k, list);
        }
        for (const un of pack.units ?? []) {
          const k = un.trim().toLowerCase();
          if (baseUnitSet.has(k)) continue;
          const list = brandUnitMap.get(k) ?? [];
          if (!list.includes(bName)) list.push(bName);
          brandUnitMap.set(k, list);
        }
      }
    }

    const allSizeLabels = mergeUniqueTaxonomyValues(
      typeDef.sizes ?? [],
      Object.values(typeDef.brandPacks ?? {}).flatMap((p) => p.sizes ?? [])
    );
    for (const szLabel of allSizeLabels) {
      const key = szLabel.trim().toLowerCase();
      const brandNamesForSize = brandSizeMap.get(key);
      const existingSz = sizeItems.find(
        (s) =>
          s.categoryId === matchedCat.id &&
          s.productTypeId === typeId &&
          s.label.trim().toLowerCase() === key
      );
      if (!existingSz) {
        sizeItems.push({
          id: `sz-${typeId}-${seq++}`,
          categoryId: matchedCat.id,
          productTypeId: typeId,
          label: szLabel,
          measurementUnit: inferMeasurementUnit(szLabel),
          brandNames: brandNamesForSize && brandNamesForSize.length > 0 ? brandNamesForSize : undefined,
        });
      } else {
        existingSz.brandNames =
          brandNamesForSize && brandNamesForSize.length > 0 ? brandNamesForSize : undefined;
      }
    }

    const allUnitNames = mergeUniqueTaxonomyValues(
      typeDef.units ?? [],
      Object.values(typeDef.brandPacks ?? {}).flatMap((p) => p.units ?? [])
    );
    for (const uName of allUnitNames) {
      const key = uName.trim().toLowerCase();
      const brandNamesForUnit = brandUnitMap.get(key);
      const existingUn = unitItems.find(
        (u) =>
          u.categoryId === matchedCat.id &&
          u.productTypeId === typeId &&
          u.name.trim().toLowerCase() === key
      );
      if (!existingUn) {
        unitItems.push({
          id: `unit-${typeId}-${seq++}`,
          categoryId: matchedCat.id,
          productTypeId: typeId,
          name: uName,
          brandNames: brandNamesForUnit && brandNamesForUnit.length > 0 ? brandNamesForUnit : undefined,
        });
      } else {
        existingUn.brandNames =
          brandNamesForUnit && brandNamesForUnit.length > 0 ? brandNamesForUnit : undefined;
      }
    }
  }

  return seq;
}

/**
 * Builds structured hierarchical taxonomy items linked to the tenant's actual Categories.
 */
export function buildHierarchicalTaxonomyFromPresets(
  vertical: BusinessVertical,
  categories: Category[]
): CatalogTaxonomy {
  const preset = VERTICAL_TAXONOMY_PRESETS[vertical];
  const productTypeItems: TaxonomyProductType[] = [];
  const brandItems: TaxonomyBrand[] = [];
  const sizeItems: TaxonomySize[] = [];
  const unitItems: TaxonomyUnit[] = [];

  // 1. Add global measurement sizes & units (fallback only when no specific type/category scope exists)
  preset.globalSizes.forEach((sz, idx) => {
    sizeItems.push({
      id: `sz-global-${idx + 1}`,
      categoryId: null,
      productTypeId: null,
      label: sz.label,
      measurementUnit: sz.measurementUnit,
    });
  });

  preset.globalUnits.forEach((u, idx) => {
    unitItems.push({
      id: `unit-global-${idx + 1}`,
      categoryId: null,
      productTypeId: null,
      name: u,
    });
  });

  // 2. Link preset hierarchical groups to matching categories (exact or alias match)
  let seq = 1;
  for (const cat of categories) {
    if (typeof cat?.name !== 'string' || !cat.name.trim()) continue;
    const matchedGroup = findMatchingPresetGroup(vertical, cat.name);
    if (!matchedGroup) continue;
    seq = appendPresetGroupRecords({
      group: matchedGroup,
      matchedCat: cat,
      productTypeItems,
      brandItems,
      sizeItems,
      unitItems,
      seqBase: seq,
    });
  }

  return syncFlatArraysFromItems({
    presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
    productTypes: [...preset.defaultTaxonomy.productTypes],
    brands: [...preset.defaultTaxonomy.brands],
    sizes: [...preset.defaultTaxonomy.sizes],
    units: [...preset.defaultTaxonomy.units],
    productTypeItems,
    brandItems,
    sizeItems,
    unitItems,
  });
}

/**
 * Non-destructively merges v2 hierarchical presets into an existing taxonomy for a given category list,
 * preserving all user-created types, brands, sizes, and units.
 */
export function mergePresetTaxonomyWithExisting(
  vertical: BusinessVertical,
  categories: Category[],
  existing?: CatalogTaxonomy | null
): CatalogTaxonomy {
  const preset = VERTICAL_TAXONOMY_PRESETS[vertical];
  if (!existing) {
    return buildHierarchicalTaxonomyFromPresets(vertical, categories);
  }

  const productTypeItems: TaxonomyProductType[] = (existing.productTypeItems ?? []).map((i) => ({ ...i }));
  const brandItems: TaxonomyBrand[] = (existing.brandItems ?? []).map((i) => ({ ...i }));
  const sizeItems: TaxonomySize[] = (existing.sizeItems ?? []).map((i) => ({ ...i }));
  const unitItems: TaxonomyUnit[] = (existing.unitItems ?? []).map((i) => ({ ...i }));

  // Ensure global sizes/units exist
  preset.globalSizes.forEach((sz, idx) => {
    const exists = sizeItems.some(
      (s) => s.categoryId === null && s.label.trim().toLowerCase() === sz.label.trim().toLowerCase()
    );
    if (!exists) {
      sizeItems.push({
        id: `sz-global-${idx + 1}`,
        categoryId: null,
        productTypeId: null,
        label: sz.label,
        measurementUnit: sz.measurementUnit,
      });
    }
  });
  preset.globalUnits.forEach((u, idx) => {
    const exists = unitItems.some(
      (item) => item.categoryId === null && item.name.trim().toLowerCase() === u.trim().toLowerCase()
    );
    if (!exists) {
      unitItems.push({
        id: `unit-global-${idx + 1}`,
        categoryId: null,
        productTypeId: null,
        name: u,
      });
    }
  });

  let seq =
    productTypeItems.length + brandItems.length + sizeItems.length + unitItems.length + 100;

  for (const cat of categories) {
    if (typeof cat?.name !== 'string' || !cat.name.trim()) continue;
    const matchedGroup = findMatchingPresetGroup(vertical, cat.name);
    if (!matchedGroup) continue;
    seq = appendPresetGroupRecords({
      group: matchedGroup,
      matchedCat: cat,
      productTypeItems,
      brandItems,
      sizeItems,
      unitItems,
      seqBase: seq,
    });
  }

  return syncFlatArraysFromItems({
    presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
    productTypes: mergeUniqueTaxonomyValues(existing.productTypes ?? [], preset.defaultTaxonomy.productTypes),
    brands: mergeUniqueTaxonomyValues(existing.brands ?? [], preset.defaultTaxonomy.brands),
    sizes: mergeUniqueTaxonomyValues(existing.sizes ?? [], preset.defaultTaxonomy.sizes),
    units: mergeUniqueTaxonomyValues(existing.units ?? [], preset.defaultTaxonomy.units),
    productTypeItems,
    brandItems,
    sizeItems,
    unitItems,
  });
}

/**
 * Upgrades an existing or newly loaded retail workspace once (presetVersion < 2)
 * so both legacy and new UMKM accounts get full Indomaret/Alfamart categories & hierarchical specs
 * without overwriting custom items or re-adding items the user deletes later.
 */
export function upgradeWorkspaceRetailPresetsIfNeeded(
  ws: TenantWorkspaceData
): TenantWorkspaceData {
  const currentVersion = ws.taxonomy?.presetVersion ?? 1;
  if (currentVersion >= CURRENT_TAXONOMY_PRESET_VERSION) {
    return ws;
  }

  const preset = VERTICAL_TAXONOMY_PRESETS[ws.tenant.vertical];
  if (!preset) return ws;

  let nextCategories = [...ws.categories];
  if (RETAIL_PRESET_AUTO_HYDRATE_VERTICALS.has(ws.tenant.vertical)) {
    const existingLower = new Set(nextCategories.map((c) => c.name.trim().toLowerCase()));
    let sortBase = nextCategories.length;
    for (const presetCatName of preset.commonCategories) {
      const clean = presetCatName.trim();
      const lower = clean.toLowerCase();
      if (existingLower.has(lower)) continue;
      // Also avoid creating a near-duplicate if an alias category already exists
      const matchedGroup = findMatchingPresetGroup(ws.tenant.vertical, clean);
      const aliasExists = matchedGroup?.aliases?.some((a) =>
        existingLower.has(a.trim().toLowerCase())
      );
      if (aliasExists) continue;
      existingLower.add(lower);
      sortBase += 1;
      nextCategories.push({
        id: `cat-preset-${ws.tenant.id.slice(0, 6)}-${sortBase}`,
        tenantId: ws.tenant.id,
        name: clean,
        sortOrder: sortBase,
      });
    }
  }

  const nextTaxonomy = mergePresetTaxonomyWithExisting(
    ws.tenant.vertical,
    nextCategories,
    ws.taxonomy
  );

  return {
    ...ws,
    categories: nextCategories,
    taxonomy: nextTaxonomy,
  };
}

/**
 * Returns normalized CatalogTaxonomy guaranteeing populated hierarchical arrays even on legacy workspaces.
 */
export function getEffectiveTaxonomy(
  ws: Pick<TenantWorkspaceData, 'tenant' | 'taxonomy' | 'categories'>
): CatalogTaxonomy {
  const builtDefault = buildHierarchicalTaxonomyFromPresets(ws.tenant.vertical, ws.categories);

  if (!ws.taxonomy) {
    return builtDefault;
  }

  const hasStructured =
    (ws.taxonomy.productTypeItems && ws.taxonomy.productTypeItems.length > 0) ||
    (ws.taxonomy.brandItems && ws.taxonomy.brandItems.length > 0) ||
    (ws.taxonomy.sizeItems && ws.taxonomy.sizeItems.length > 0) ||
    (ws.taxonomy.unitItems && ws.taxonomy.unitItems.length > 0);

  if (!hasStructured) {
    return syncFlatArraysFromItems({
      ...builtDefault,
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: mergeUniqueTaxonomyValues(builtDefault.productTypes, ws.taxonomy.productTypes),
      brands: mergeUniqueTaxonomyValues(builtDefault.brands, ws.taxonomy.brands),
      sizes: mergeUniqueTaxonomyValues(builtDefault.sizes, ws.taxonomy.sizes),
      units: mergeUniqueTaxonomyValues(builtDefault.units, ws.taxonomy.units),
    });
  }

  if ((ws.taxonomy.presetVersion ?? 1) < CURRENT_TAXONOMY_PRESET_VERSION) {
    return mergePresetTaxonomyWithExisting(ws.tenant.vertical, ws.categories, ws.taxonomy);
  }

  return syncFlatArraysFromItems({
    presetVersion: ws.taxonomy.presetVersion,
    productTypes: ws.taxonomy.productTypes,
    brands: ws.taxonomy.brands,
    sizes: ws.taxonomy.sizes,
    units: ws.taxonomy.units,
    productTypeItems: ws.taxonomy.productTypeItems ?? [],
    brandItems: ws.taxonomy.brandItems ?? [],
    sizeItems: ws.taxonomy.sizeItems ?? builtDefault.sizeItems ?? [],
    unitItems: ws.taxonomy.unitItems ?? builtDefault.unitItems ?? [],
  });
}

/**
 * Cascading Selector 1: Jenis filtered strictly by selected Category.
 */
export function getProductTypesForCategory(
  taxonomy: CatalogTaxonomy,
  categoryId: string | null | undefined
): TaxonomyProductType[] {
  const items = taxonomy.productTypeItems ?? [];
  if (!categoryId) return items;
  return items.filter((pt) => pt.categoryId === categoryId);
}

/**
 * Cascading Selector 2: Merek filtered by selected Category AND Jenis.
 */
export function getBrandsForSelection(
  taxonomy: CatalogTaxonomy,
  categoryId: string | null | undefined,
  productTypeId: string | null | undefined
): TaxonomyBrand[] {
  const items = taxonomy.brandItems ?? [];
  const rawList = (() => {
    if (!categoryId) return items;
    const byCategory = items.filter((b) => b.categoryId === categoryId);
    if (!productTypeId) return byCategory;
    const exactOrCatWide = byCategory.filter(
      (b) => b.productTypeId === productTypeId || b.productTypeId === null
    );
    return exactOrCatWide.length > 0 ? exactOrCatWide : byCategory;
  })();

  const seen = new Set<string>();
  const deduped: TaxonomyBrand[] = [];
  for (const item of rawList) {
    const key = item.name.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(item);
    }
  }
  return deduped;
}

/**
 * Resolves allowed measurement units (e.g. ['ml', 'liter'] for Minyak Goreng, ['gsm', 'lembar'] for A4)
 * deterministically with 0 AI tokens.
 */
export function getAllowedMeasurementUnitsForSelection(params: {
  taxonomy: CatalogTaxonomy;
  categoryId?: string | null;
  productTypeId?: string | null;
  productTypeName?: string | null;
}): string[] {
  const { taxonomy, categoryId, productTypeId, productTypeName } = params;
  const ptItems = taxonomy.productTypeItems ?? [];
  const matchedPt = productTypeId
    ? ptItems.find((t) => t.id === productTypeId)
    : productTypeName
    ? ptItems.find(
        (t) =>
          (!categoryId || t.categoryId === categoryId) &&
          t.name.trim().toLowerCase() === productTypeName.trim().toLowerCase()
      )
    : undefined;

  if (matchedPt?.allowedMeasurementUnits && matchedPt.allowedMeasurementUnits.length > 0) {
    return [...matchedPt.allowedMeasurementUnits];
  }

  if (matchedPt) {
    const typeSizes = (taxonomy.sizeItems ?? []).filter(
      (s) => s.productTypeId === matchedPt.id && s.measurementUnit
    );
    if (typeSizes.length > 0) {
      const derived = Array.from(
        new Set(typeSizes.map((s) => s.measurementUnit!).filter(Boolean))
      );
      if (derived.length > 0) return derived;
    }
  }

  const inferred = inferAllowedMeasurementUnitsFromTypeName(
    matchedPt?.name ?? productTypeName ?? ''
  );
  if (inferred && inferred.length > 0) {
    return inferred;
  }

  return [...WEIGHT_VOLUME_MEASUREMENT_UNITS];
}

/**
 * Cascading Selector 3: Ukuran / Berat / Spek filtered STRICTLY by Category, Jenis & Merek (0 AI tokens).
 * When Jenis has specific sizes (e.g. Minyak Goreng -> 500 ml / 1 liter / 2 liter), unrelated global sizes
 * like '70 gsm' or '25 kg' are strictly excluded.
 */
export function getSizesForSelection(
  taxonomy: CatalogTaxonomy,
  categoryId: string | null | undefined,
  productTypeId: string | null | undefined,
  brandName?: string | null
): TaxonomySize[] {
  const items = taxonomy.sizeItems ?? [];
  const brandLower = brandName?.trim().toLowerCase() || '';

  const dedupe = (list: TaxonomySize[]): TaxonomySize[] => {
    const seen = new Set<string>();
    const out: TaxonomySize[] = [];
    for (const item of list) {
      const key = item.label.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
    return out;
  };

  if (categoryId && productTypeId) {
    const typeSpecific = items.filter(
      (i) => i.categoryId === categoryId && i.productTypeId === productTypeId
    );
    const allowedUnits = getAllowedMeasurementUnitsForSelection({
      taxonomy,
      categoryId,
      productTypeId,
    });
    const categoryWideCompatible = items.filter(
      (i) =>
        i.categoryId === categoryId &&
        i.productTypeId === null &&
        (!i.measurementUnit || allowedUnits.includes(i.measurementUnit))
    );

    if (typeSpecific.length > 0) {
      const matchedPt = (taxonomy.productTypeItems ?? []).find((t) => t.id === productTypeId);
      const matchedPackEntry =
        brandLower && matchedPt?.brandPacks
          ? Object.entries(matchedPt.brandPacks).find(
              ([bKey]) => bKey.trim().toLowerCase() === brandLower
            )
          : undefined;
      const packSizes = matchedPackEntry?.[1]?.sizes;

      let scoped = typeSpecific;
      if (packSizes && packSizes.length > 0) {
        const ordered: TaxonomySize[] = [];
        for (const targetLabel of packSizes) {
          const found = typeSpecific.find(
            (i) => i.label.trim().toLowerCase() === targetLabel.trim().toLowerCase()
          );
          if (found) ordered.push(found);
        }
        if (ordered.length > 0) {
          scoped = ordered;
        }
      } else if (brandLower) {
        const brandExplicit = typeSpecific.filter((i) =>
          i.brandNames?.some((bn) => bn.trim().toLowerCase() === brandLower)
        );
        if (brandExplicit.length > 0) {
          scoped = brandExplicit;
        } else {
          const genericForType = typeSpecific.filter(
            (i) => !i.brandNames || i.brandNames.length === 0
          );
          if (genericForType.length > 0) {
            scoped = genericForType;
          }
        }
      } else {
        const genericForType = typeSpecific.filter(
          (i) => !i.brandNames || i.brandNames.length === 0
        );
        if (genericForType.length > 0) {
          scoped = genericForType;
        }
      }
      return dedupe([...scoped, ...categoryWideCompatible]);
    }

    if (categoryWideCompatible.length > 0) {
      return dedupe(categoryWideCompatible);
    }

    // Fallback to global items strictly filtered by allowed measurement units of this Jenis
    const globalFiltered = items.filter(
      (i) =>
        i.categoryId === null &&
        (!i.measurementUnit || allowedUnits.includes(i.measurementUnit))
    );
    return dedupe(globalFiltered.length > 0 ? globalFiltered : items.filter((i) => i.categoryId === null));
  }

  if (categoryId) {
    const catScoped = items.filter((i) => i.categoryId === categoryId);
    if (catScoped.length > 0) {
      return dedupe(catScoped);
    }
    return dedupe(items.filter((i) => i.categoryId === null));
  }

  return dedupe(items);
}

/**
 * Cascading Selector 4: Satuan Jual/Stok filtered STRICTLY by Category, Jenis & Merek (0 AI tokens).
 * Selecting Minyak Goreng returns ['pouch', 'botol', 'jerigen', 'dus', 'liter'] and NEVER leaks 'rim' or 'karung'.
 */
export function getUnitsForSelection(
  taxonomy: CatalogTaxonomy,
  categoryId: string | null | undefined,
  productTypeId: string | null | undefined,
  brandName?: string | null
): TaxonomyUnit[] {
  const items = taxonomy.unitItems ?? [];
  const brandLower = brandName?.trim().toLowerCase() || '';

  const dedupe = (list: TaxonomyUnit[]): TaxonomyUnit[] => {
    const seen = new Set<string>();
    const out: TaxonomyUnit[] = [];
    for (const item of list) {
      const key = item.name.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
    return out;
  };

  if (categoryId && productTypeId) {
    const typeSpecific = items.filter(
      (i) => i.categoryId === categoryId && i.productTypeId === productTypeId
    );
    const categoryWide = items.filter(
      (i) => i.categoryId === categoryId && i.productTypeId === null
    );

    if (typeSpecific.length > 0) {
      const matchedPt = (taxonomy.productTypeItems ?? []).find((t) => t.id === productTypeId);
      const matchedPackEntry =
        brandLower && matchedPt?.brandPacks
          ? Object.entries(matchedPt.brandPacks).find(
              ([bKey]) => bKey.trim().toLowerCase() === brandLower
            )
          : undefined;
      const packUnits = matchedPackEntry?.[1]?.units;

      let scoped = typeSpecific;
      if (packUnits && packUnits.length > 0) {
        const ordered: TaxonomyUnit[] = [];
        for (const targetName of packUnits) {
          const found = typeSpecific.find(
            (i) => i.name.trim().toLowerCase() === targetName.trim().toLowerCase()
          );
          if (found) ordered.push(found);
        }
        if (ordered.length > 0) {
          scoped = ordered;
        }
      } else if (brandLower) {
        const brandExplicit = typeSpecific.filter((i) =>
          i.brandNames?.some((bn) => bn.trim().toLowerCase() === brandLower)
        );
        if (brandExplicit.length > 0) {
          scoped = brandExplicit;
        } else {
          const genericForType = typeSpecific.filter(
            (i) => !i.brandNames || i.brandNames.length === 0
          );
          if (genericForType.length > 0) {
            scoped = genericForType;
          }
        }
      } else {
        const genericForType = typeSpecific.filter(
          (i) => !i.brandNames || i.brandNames.length === 0
        );
        if (genericForType.length > 0) {
          scoped = genericForType;
        }
      }
      return dedupe([...scoped, ...categoryWide]);
    }

    if (categoryWide.length > 0) {
      return dedupe(categoryWide);
    }

    return dedupe(items.filter((i) => i.categoryId === null));
  }

  if (categoryId) {
    const catScoped = items.filter((i) => i.categoryId === categoryId);
    if (catScoped.length > 0) {
      return dedupe(catScoped);
    }
    return dedupe(items.filter((i) => i.categoryId === null));
  }

  return dedupe(items);
}

export function buildSuggestedProductName(parts: {
  productType?: string;
  brand?: string;
  sizeLabel?: string;
}): string {
  const rawTokens = [parts.productType, parts.brand, parts.sizeLabel]
    .map((v) => (v ?? '').trim())
    .filter((v) => {
      if (!v) return false;
      const lower = v.toLowerCase();
      return !lower.startsWith('tanpa merek');
    });

  const result: string[] = [];
  for (const token of rawTokens) {
    const normalized = token.toLowerCase().replace(/\s+/g, '');
    const alreadyCovered = result.some((prev) =>
      prev.toLowerCase().replace(/\s+/g, '').includes(normalized)
    );
    if (!alreadyCovered) {
      result.push(token);
    }
  }
  return result.join(' ');
}

/**
 * Resolves live product name whenever cascading taxonomy selectors (Jenis, Merek, Ukuran) change.
 * - While `autoSynced === true`, product name updates automatically from taxonomy choices.
 * - Once the user edits the name manually (`autoSynced === false`), dropdown changes never
 *   overwrite their custom rename unless they explicitly re-sync or clear the name field.
 */
export function resolveAutoFilledProductName(params: {
  currentName: string;
  autoSynced: boolean;
  productType?: string;
  brand?: string;
  sizeLabel?: string;
}): {
  nextName: string;
  suggestedName: string;
  wasAutoUpdated: boolean;
} {
  const suggestedName = buildSuggestedProductName({
    productType: params.productType,
    brand: params.brand,
    sizeLabel: params.sizeLabel,
  });

  if (!params.autoSynced) {
    return {
      nextName: params.currentName,
      suggestedName,
      wasAutoUpdated: false,
    };
  }

  return {
    nextName: suggestedName,
    suggestedName,
    wasAutoUpdated: suggestedName !== params.currentName,
  };
}

/**
 * Determines whether manual typing in the product name input should preserve or detach auto-sync.
 */
export function shouldKeepNameAutoSyncAfterManualEdit(
  manualInput: string,
  currentSuggestedName: string
): boolean {
  const trimmed = manualInput.trim();
  if (trimmed.length === 0) return true;
  if (currentSuggestedName.trim().length > 0 && trimmed === currentSuggestedName.trim()) {
    return true;
  }
  return false;
}
