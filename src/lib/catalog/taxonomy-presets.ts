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
  TaxonomyVariant,
  TenantWorkspaceData,
} from '../../types/domain.ts';

export const CURRENT_TAXONOMY_PRESET_VERSION = 6;

export interface HierarchicalPresetType {
  name: string;
  brands: string[];
  variants?: string[];
  brandVariants?: Record<string, string[]>;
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
        variants: ['Goreng Original', 'Goreng Rendang', 'Goreng Aceh', 'Ayam Bawang', 'Soto Mie', 'Kari Ayam', 'Ayam Geprek'],
        brandVariants: {
          Indomie: ['Goreng Original', 'Goreng Rendang', 'Goreng Aceh', 'Goreng Jumbo', 'Ayam Bawang', 'Soto Mie', 'Kari Ayam', 'Kaldu Ayam', 'Paket 5'],
          'Mie Sedaap': ['Goreng', 'Goreng Korean Spicy', 'Soto', 'Ayam Bawang', 'Kari Spesial'],
          Sarimi: ['Isi 2 Ayam Kecap', 'Isi 2 Ayam Bawang', 'Isi 2 Bakso Sapi'],
          Supermi: ['Ayam Bawang', 'Rasa Ayam', 'Nutrimi Goreng'],
        },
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
        variants: ['Rasa Ayam', 'Rasa Bakso', 'Rasa Soto Ayam', 'Rasa Kari Ayam', 'Goreng Spesial', 'Pedes Dower'],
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
        variants: ['Original', 'Jasmine', 'Less Sugar', 'Apel', 'Blackcurrant', 'Stroberi', 'Kelapa Muda', 'Jeruk'],
        brandVariants: {
          'Teh Pucuk Harum': ['Jasmine', 'Less Sugar'],
          'Teh Botol Sosro': ['Original', 'Less Sugar', 'Tawar'],
          'Teh Gelas': ['Original', 'Big Cup'],
          'Fruit Tea': ['Apel', 'Blackcurrant', 'Stroberi', 'Freeze'],
          'Hydro Coco': ['Original'],
          Floridina: ['Orange'],
        },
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
        variants: ['Original', 'Special Mix', 'Kopi Susu', 'Cappuccino', 'Mocacinno', 'Vanilla Latte', 'White Koffie', 'Classic'],
        brandVariants: {
          'Kapal Api': ['Special', 'Special Mix', 'Kopi Susu', 'Grande White Coffee'],
          'Good Day': ['Mocacinno', 'Cappuccino', 'Vanilla Latte', 'Chococinno', 'Caramel Macchiato'],
          'Luwak White Koffie': ['Original', 'Less Sugar', 'Caramel'],
          Torabika: ['Cappuccino', 'Creamy Latte', 'Duo'],
        },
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
        variants: ['Full Cream', 'Cokelat', 'Stroberi', 'Low Fat', 'Susu Steril', 'Oat Barista', 'Oat Original', 'Kurma'],
        brandVariants: {
          'Bear Brand': ['Susu Steril'],
          'Ultra Milk': ['Full Cream', 'Cokelat', 'Stroberi', 'Moka', 'Karamel', 'Low Fat High Calcium'],
          Oatside: ['Oat Milk Barista', 'Oat Milk Chocolate', 'Oat Milk Coffee'],
        },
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
        variants: ['Coffee Candy', 'Cappuccino', 'Blanca Twin', 'Creamy Caramelo', 'Barley Mint', 'Lemon Mint', 'Mint', 'Fruity', 'Cokelat', 'Vanilla'],
        brandVariants: {
          Kopiko: ['Coffee Candy', 'Cappuccino', 'Blanca Twin', 'Creamy Caramelo'],
          Relaxa: ['Barley Mint', 'Lemon Mint', 'Grape Mint'],
          Kiss: ['Barley Mint', 'Cherry Mint', 'Apple Peach'],
          Mentos: ['Mint', 'Fruity', 'Rainbow'],
          Yupi: ['Gummy Bear', 'Strawberry Kiss', 'Burger'],
        },
        sizes: ['5 gram', '60 ml', '90 ml', '120 gram', '175 gram', '1 Toples / Pack'],
        units: ['pcs', 'pack', 'toples', 'cup', 'stik', 'box', 'renceng'],
        allowedMeasurementUnits: ['ml', 'gram', 'pcs'],
        brandPacks: {
          Kopiko: {
            sizes: ['5 gram', '120 gram', '175 gram', '1 Toples / Pack'],
            units: ['pcs', 'pack', 'toples', 'renceng'],
          },
        },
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
    aliases: ['kosmetik & skincare', 'perawatan tubuh', 'perawatan tubuh & mandi', 'sabun & shampo', 'personal care'],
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
    aliases: ['kebersihan rumah & cucian', 'kebutuhan rumah tangga', 'perlengkapan rumah', 'deterjen & kebersihan'],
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
    aliases: ['perlengkapan bayi & anak', 'perlengkapan bayi', 'bayi & anak', 'popok & susu bayi'],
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
        name: 'Pulpen, Pensil & Spidol',
        brands: ['Standard', 'Kenko', 'Pilot', 'Joyko', 'Faber-Castell', 'Staedtler', 'Snowman', 'Faster'],
        sizes: ['0.5 mm', '0.7 mm', '2B (Satuan)', 'G-12 (Permanent)', 'BG-12 (Whiteboard)', '1 Box (12 pcs)'],
        units: ['pcs', 'box', 'pack', 'lusin'],
        allowedMeasurementUnits: ['mm', 'pcs'],
      },
      {
        name: 'Lakban, Lem & Staples',
        brands: ['Daimaru', 'Nachi', 'Joyko', 'Kenko', 'Povinal', 'UHU', 'Kangaro', '3M Scotch'],
        sizes: ['12 mm', '24 mm x 72 yard', '48 mm x 90 yard', '8.2 gram', '22 ml', 'HD-10', 'No. 10'],
        units: ['roll', 'pcs', 'botol', 'box', 'pack'],
        allowedMeasurementUnits: ['mm', 'gram', 'ml', 'pcs'],
      },
      {
        name: 'Gunting, Cutter, Penggaris & Tipe-X',
        brands: ['Joyko', 'Kenko', 'Butterfly', 'Faber-Castell'],
        sizes: ['7 ml', '12 meter', '30 cm', 'Sedang (SC-838)', 'L-500 (Besar)', 'Standar'],
        units: ['pcs', 'pack', 'box'],
        allowedMeasurementUnits: ['ml', 'cm', 'pcs'],
      },
      {
        name: 'Buku Tulis, Nota & Amplop',
        brands: ['SiDU Buku Tulis', 'Kiky', 'Paperline Nota', 'Merpati Amplop', 'Jaya Amplop'],
        sizes: ['38 lembar', '50 lembar', '58 lembar', '100 lembar', '2 Ply Sedang', '1 Pack (10 buku)', 'Isi 100 pcs (Amplop)'],
        units: ['pcs', 'pack', 'box', 'lusin'],
        allowedMeasurementUnits: ['lembar', 'pcs'],
      },
      {
        name: 'Map, Binder & Kertas Struk Thermal',
        brands: ['Thermal Kasir', 'Daiichi / InterX', 'Bantex', 'Paperline'],
        sizes: ['58 x 30 mm', '80 x 50 mm', 'Folio (F4)', 'A4'],
        units: ['roll', 'pcs', 'pack'],
        allowedMeasurementUnits: ['mm', 'pcs'],
      },
    ],
  },
  {
    categoryName: 'Obat Bebas & P3K',
    aliases: ['obat & p3k', 'apotek mini', 'kesehatan & p3k', 'obat warung'],
    types: [
      {
        name: 'Obat Demam, Sakit Kepala & Nyeri',
        brands: ['Panadol', 'Bodrex', 'Paramex', 'Sanmol', 'Oskadon', 'Biogesic'],
        sizes: ['1 Strip (4 tablet)', '1 Strip (4 kaplet)', '1 Strip (10 kaplet)', '1 Box'],
        units: ['strip', 'box', 'pcs'],
        allowedMeasurementUnits: ['pcs'],
      },
      {
        name: 'Obat Maag, Diare & Pencernaan',
        brands: ['Promag', 'Mylanta', 'Polysilane', 'Entrostop', 'Diapet', 'Norit'],
        sizes: ['7 ml (Sachet)', '50 ml', '150 ml', '1 Strip (4 kapsul)', '1 Blister (10 tablet)', '1 Strip (12 tablet)'],
        units: ['strip', 'sachet', 'botol', 'box'],
        allowedMeasurementUnits: ['ml', 'pcs'],
      },
      {
        name: 'Obat Masuk Angin, Flu & Batuk',
        brands: ['Tolak Angin', 'Antangin', 'Mixagrip', 'Ultraflu', 'Neozep', 'Komix', 'OBH Combi', 'Vicks', 'Woods', 'Antimo'],
        variants: ['Cair Dewasa', 'Cair Anak', 'Bebas Gula', 'Flu & Batuk', 'Herbal Mint', 'Jeruk Nipis'],
        brandVariants: {
          'Tolak Angin': ['Cair Dewasa', 'Cair Anak', 'Bebas Gula', 'Flu'],
          Antangin: ['JRG Cair', 'Habbatussauda', 'Junior'],
          Komix: ['OBH', 'Jeruk Nipis', 'Peppermint', 'Jahe'],
        },
        sizes: ['7 ml (Sachet)', '15 ml (Sachet)', '54 ml', '100 ml', '1 Strip (4 kaplet)', '1 Strip (10 tablet)', '1 Box (12 sachet)'],
        units: ['sachet', 'strip', 'botol', 'box', 'pcs'],
        allowedMeasurementUnits: ['ml', 'pcs'],
      },
      {
        name: 'Antiseptik, Plester & P3K',
        brands: ['Betadine', 'Hansaplast', 'OneMed', 'OneMed / Husada', 'Rivanol'],
        variants: ['Antiseptic Solution', 'Obat Kumur', 'Kain Elastis', 'Aqua Protect', 'Transparan'],
        sizes: ['15 ml', '30 ml', '100 ml', 'Isi 10 lembar', 'Isi 16 lembar', '50 gram'],
        units: ['botol', 'pack', 'box', 'roll', 'pcs'],
        allowedMeasurementUnits: ['ml', 'gram', 'pcs'],
      },
      {
        name: 'Minyak Angin, Balsem & Koyo',
        brands: ['Minyak Kayu Putih Cap Lang', 'FreshCare', 'Safe Care', 'Vicks', 'Counterpain', 'Balsem Geliga', 'Salonpas Koyo', 'Koyo Cabe'],
        variants: ['Citrus', 'Strong / Hot', 'Lavender', 'Green Tea', 'Kayu Putih', 'Original'],
        brandVariants: {
          FreshCare: ['Citrus', 'Strong / Hot', 'Lavender', 'Green Tea', 'Splash Fruity'],
          'Salonpas Koyo': ['Original', 'Hot'],
        },
        sizes: ['10 ml', '20 gram', '25 gram', '30 gram', '30 ml', '60 ml', '120 ml', 'Isi 10 lembar'],
        units: ['botol', 'jar', 'tube', 'pack', 'pcs'],
        allowedMeasurementUnits: ['ml', 'gram', 'pcs'],
      },
      {
        name: 'Masker Medis, Hand Sanitizer & Alkes',
        brands: ['Sensi', 'OneMed', 'Antis', 'Nuvo', 'Dettol'],
        sizes: ['50 ml', '95 ml', '250 ml', 'Isi 5 pcs', 'Box 50 pcs'],
        units: ['botol', 'pack', 'box', 'pcs'],
        allowedMeasurementUnits: ['ml', 'pcs'],
      },
    ],
  },
  {
    categoryName: 'Gas, Galon & Obat Harian',
    aliases: ['gas & galon', 'gas elpiji', 'obat & kesehatan'],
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
          'Sampoerna Hijau',
          'Sampoerna Avolution',
          'Dji Sam Soe',
          'Marlboro',
          'Gudang Garam Surya',
          'Gudang Garam Filter',
          'Gudang Garam Merah',
          'Gudang Garam Signature',
          'Djarum Super',
          'Djarum 76',
          'Djarum Coklat',
          'Djarum Black',
          'LA Bold',
          'LA Lights',
          'Clas Mild',
          'Dunhill',
          'Esse',
          'Camel',
          'WIN',
          'Korek Tokai',
          'Korek Cricket',
          'Lilin Putih',
        ],
        sizes: ['12 batang', '16 batang', '20 batang', '50 batang (Kaleng)', 'Satuan', '1 Pack (Isi 8/50)', '1 Slop (10 bungkus)'],
        units: ['bungkus', 'kaleng', 'slop', 'pcs', 'pack', 'box'],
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
      'Frozen Food, Es Krim & Chiller',
      'Skincare, Kosmetik & Vitamin',
      'Perlengkapan Rumah & Dapur',
      'Elektronik Harian & Aksesoris HP',
      'Kebutuhan Harian & Perjalanan',
    ],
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
      { label: 'All Size', measurementUnit: 'pcs' },
    ],
    globalUnits: [
      'pcs',
      'pack',
      'pouch',
      'botol',
      'kaleng',
      'karung',
      'dus',
      'box',
      'rim',
      'renceng',
      'strip',
      'pasang',
      'set',
    ],
    hierarchicalPresets: [
      ...INDOMARET_ALFAMART_RETAIL_GROUPS,
      {
        categoryName: 'Frozen Food, Es Krim & Chiller',
        aliases: ['frozen food', 'es krim', 'chiller & dairy', 'makanan beku'],
        types: [
          {
            name: 'Nugget, Sosis & Bakso Beku',
            brands: ['Fiesta', 'So Good', 'Kanzler', 'Champ', 'Belfoods', 'Bernardi', 'SunnyGold'],
            sizes: ['250 gram', '400 gram', '500 gram', '1 kg'],
            units: ['pack', 'pcs', 'dus'],
            allowedMeasurementUnits: ['gram', 'kg'],
          },
          {
            name: 'Es Krim Stick / Cup / Tub',
            brands: ["Wall's", 'Aice', 'Campina', 'Glico Wings', 'Joyday', 'Magnum'],
            sizes: ['50 ml', '80 ml', '90 ml', '350 ml', '700 ml'],
            units: ['pcs', 'cup', 'box', 'tub'],
            allowedMeasurementUnits: ['ml'],
          },
          {
            name: 'Keju, Mentega & Yoghurt Chiller',
            brands: ['Kraft', 'Prochiz', 'Blue Band', 'Cimory', 'Yakult', 'Greenfields', 'Anchor'],
            sizes: ['65 ml (Pack 5)', '120 gram', '165 gram', '200 gram', '250 ml', '1 liter'],
            units: ['pack', 'pcs', 'botol', 'box'],
            allowedMeasurementUnits: ['gram', 'ml', 'liter'],
          },
          {
            name: 'Roti Tawar & Kue Minimarket',
            brands: ['Sari Roti', 'Mr. Bread', 'Sharon Bakery', 'MyRoti', 'Padimas'],
            sizes: ['50 gram', '75 gram', '350 gram', '400 gram'],
            units: ['pcs', 'pack'],
            allowedMeasurementUnits: ['gram', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Skincare, Kosmetik & Vitamin',
        aliases: ['skincare', 'kosmetik', 'kesehatan & vitamin', 'kecantikan'],
        types: [
          {
            name: 'Facial Wash & Pembersih Wajah',
            brands: ['Wardah', 'Kahf', 'Garnier', 'Ponds', 'Nivea Men', 'Biore', 'Emina', 'Skintific'],
            sizes: ['50 ml', '100 ml', '125 ml', '150 ml'],
            units: ['tube', 'botol', 'pcs'],
            allowedMeasurementUnits: ['ml'],
          },
          {
            name: 'Sunscreen, Serum & Pelembap',
            brands: ['Azarine', 'Wardah', 'Emina', 'Garnier', 'Nivea', 'Vaseline', 'Scarlett'],
            sizes: ['20 ml', '30 ml', '50 ml', '100 ml', '200 ml'],
            units: ['tube', 'botol', 'pcs'],
            allowedMeasurementUnits: ['ml'],
          },
          {
            name: 'Vitamin & Suplemen Harian',
            brands: ['Enervon-C', 'Redoxon', 'Imboost', 'Vitamin C IPI', 'Sangobion', 'Madu TJ', 'Blackmores', 'CDR', 'You C1000', 'Hemaviton'],
            sizes: ['Strip 4 Tablet', 'Strip 10 Tablet', 'Strip 10 Kapsul', 'Tube 10 Tablet', 'Botol 30 Tablet', 'Botol 45 Tablet', '140 ml', '150 gram'],
            units: ['strip', 'tube', 'botol', 'box', 'pcs'],
            allowedMeasurementUnits: ['pcs', 'ml', 'gram'],
          },
          {
            name: 'Parfum & Body Mist',
            brands: ['Gatsby', 'Axe', 'Posh', 'Vitalis', 'Casablanca', 'Morris', 'Kahf'],
            sizes: ['50 ml', '100 ml', '150 ml'],
            units: ['botol', 'pcs'],
            allowedMeasurementUnits: ['ml'],
          },
        ],
      },
      {
        categoryName: 'Perlengkapan Rumah & Dapur',
        aliases: ['perlengkapan rumah', 'alat dapur', 'houseware'],
        types: [
          {
            name: 'Alat Kebersihan (Sapu, Pel & Spons)',
            brands: ['Scotch-Brite', 'Nagata', 'Lion Star', 'Bolde', 'Bagus'],
            sizes: ['Standar', 'Isi 3 pcs', 'Set Lengkap'],
            units: ['pcs', 'pack', 'set'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Wadah Makan, Botol Minum & Gelas',
            brands: ['Lion Star', 'LocknLock', 'Technoplast', 'Ecentio', 'Kedaung'],
            sizes: ['500 ml', '750 ml', '1 liter', 'Isi 6 pcs'],
            units: ['pcs', 'set', 'lusin'],
            allowedMeasurementUnits: ['ml', 'liter', 'pcs'],
          },
          {
            name: 'Kantong Sampah, Plastik & Aluminium Foil',
            brands: ['Bagus', 'Klin Pak', 'Loco', 'Bawang', 'Total'],
            sizes: ['Roll Kecil (40x50 cm)', 'Roll Sedang (60x80 cm)', 'Roll Besar (90x120 cm)', '1 Pack'],
            units: ['roll', 'pack', 'pcs'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Elektronik Harian & Aksesoris HP',
        aliases: ['elektronik & gadget', 'gadget', 'aksesoris hp', 'listrik harian'],
        types: [
          {
            name: 'Kabel Data, Charger & Earphone',
            brands: ['Anker', 'Baseus', 'Robot', 'Vivan', 'Ugreen', 'Foomee'],
            sizes: ['1 Meter', '2 Meter', '20W', '33W', 'Type-C', 'All Size'],
            units: ['pcs', 'box', 'pack'],
            allowedMeasurementUnits: ['pcs', 'cm'],
          },
          {
            name: 'Baterai & Lampu LED',
            brands: ['ABC Alkaline', 'Energizer', 'Panasonic', 'Philips LED', 'Hannochs', 'Broco'],
            sizes: ['AA (Isi 2)', 'AAA (Isi 2)', '7 Watt', '9 Watt', '12 Watt', '15 Watt'],
            units: ['pack', 'pcs', 'box', 'dus'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Stop Kontak & Steker Listrik',
            brands: ['Uticon', 'Broco', 'Matsui', 'Philips'],
            sizes: ['3 Lubang', '4 Lubang', '5 Lubang (1.5m)'],
            units: ['pcs', 'box'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Kebutuhan Harian & Perjalanan',
        aliases: ['kebutuhan harian', 'sandal & payung', 'travel'],
        types: [
          {
            name: 'Sandal, Kaos Kaki & Payung',
            brands: ['Swallow', 'Carvil', 'World Cup', 'Soka', 'Osaka'],
            sizes: ['38', '39', '40', '41', '42', 'All Size'],
            units: ['pasang', 'pcs', 'lusin'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Jas Hujan, Masker & Korek Api',
            brands: ['Tiger Head', 'Sensi', 'OneMed', 'Tokai', 'Cricket'],
            sizes: ['All Size', 'Isi 5 pcs', 'Box 50 pcs'],
            units: ['pcs', 'pack', 'box'],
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
        'Gula Pasir',
        'Mie Instan',
        'Air Mineral',
        'Susu UHT & Steril',
        'Nugget, Sosis & Bakso Beku',
        'Es Krim Stick / Cup / Tub',
        'Sabun Mandi',
        'Facial Wash & Pembersih Wajah',
        'Deterjen & Pelembut Pakaian',
        'Kabel Data, Charger & Earphone',
        'Baterai & Lampu LED',
      ],
      brands: [
        'Bimoli',
        'Indomie',
        'Aqua',
        'Ultra Milk',
        'Fiesta',
        'Kanzler',
        "Wall's",
        'Lifebuoy',
        'Wardah',
        'Rinso',
        'Sinar Dunia (SiDU)',
        'Anker',
        'Philips LED',
      ],
      sizes: ['250 ml', '500 ml', '1 liter', '2 liter', '250 gram', '500 gram', '1 kg', '5 kg', 'All Size'],
      units: ['pcs', 'pack', 'pouch', 'botol', 'kaleng', 'karung', 'dus', 'box', 'rim', 'pasang'],
    },
  },
  TOKO_FASHION: {
    commonCategories: [
      'Atasan & Distro',
      'Celana & Bawahan',
      'Sepatu & Sneakers',
      'Hijab & Busana Muslim',
      'Tas & Aksesoris',
      'Pakaian Dalam & Kaos Kaki',
    ],
    globalSizes: [
      { label: 'S', measurementUnit: 'pcs' },
      { label: 'M', measurementUnit: 'pcs' },
      { label: 'L', measurementUnit: 'pcs' },
      { label: 'XL', measurementUnit: 'pcs' },
      { label: 'XXL', measurementUnit: 'pcs' },
      { label: '39', measurementUnit: 'pcs' },
      { label: '40', measurementUnit: 'pcs' },
      { label: '41', measurementUnit: 'pcs' },
      { label: '42', measurementUnit: 'pcs' },
      { label: 'All Size', measurementUnit: 'pcs' },
    ],
    globalUnits: ['pcs', 'pasang', 'set', 'lusin', 'kodi', 'box'],
    hierarchicalPresets: [
      {
        categoryName: 'Atasan & Distro',
        aliases: ['atasan', 'kaos & kemeja', 'baju distro & jaket'],
        types: [
          {
            name: 'Kaos & T-Shirt Distro',
            brands: ['Erigo', 'Roughneck 1991', 'Screamous', 'Thanksinsomnia', '3Second', 'Cotton Combed 24s'],
            sizes: ['S', 'M', 'L', 'XL', 'XXL'],
            units: ['pcs', 'lusin', 'kodi'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Kemeja, Hoodie & Jaket',
            brands: ['Erigo', 'Executive', 'Eiger', 'Consina', 'M231', 'Cardinal'],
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
            brands: ['Lea', 'Cardinal', 'Lois', 'Emba Denim', 'Hammer', 'Edwin'],
            sizes: ['28', '29', '30', '31', '32', '34', '36'],
            units: ['pcs', 'lusin'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Rok & Celana Santai',
            brands: ['Berrybenka', 'This Is April', 'Colorbox', 'Lokal Butik'],
            sizes: ['S', 'M', 'L', 'XL', 'All Size'],
            units: ['pcs', 'lusin'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Sepatu & Sneakers',
        aliases: ['sepatu', 'sandal & sepatu', 'sepatu sneakers & boots'],
        types: [
          {
            name: 'Sneakers & Sepatu Kasual',
            brands: ['Compass', 'Ventela', 'Patrobas', 'Aerostreet', 'Geoff Max', 'Brodo', 'Ortuseight'],
            sizes: ['38', '39', '40', '41', '42', '43', '44'],
            units: ['pasang', 'box'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Sandal & Sepatu Formal',
            brands: ['Brodo', 'Buccheri', 'Carvil', 'Yongki Komaladi', 'Bata'],
            sizes: ['37', '38', '39', '40', '41', '42', '43'],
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
            brands: ['Buttonscarves', 'Umama', 'Azara', 'Rabbani', 'Elzatta', 'Lozy'],
            sizes: ['110 x 110 cm', '115 x 115 cm', '175 x 75 cm', 'All Size'],
            units: ['pcs', 'kodi', 'lusin', 'box'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
          {
            name: 'Baju Koko, Gamis & Sarung',
            brands: ['Wadimor', 'Gajah Duduk', 'Rabbani', 'Al-Mia', 'Zoya', 'Atlas'],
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
            brands: ['Eiger', 'Bodypack', 'Exsport', 'Kalibre', 'Torch', 'Visval'],
            sizes: ['15 Liter', '20 Liter', '25 Liter', 'All Size'],
            units: ['pcs', 'set'],
            allowedMeasurementUnits: ['pcs', 'liter'],
          },
          {
            name: 'Topi, Sabuk & Kacamata',
            brands: ['Eiger', 'Erigo', 'Cardinal', 'Urban Lokal'],
            sizes: ['All Size', '110 cm', '120 cm'],
            units: ['pcs', 'lusin'],
            allowedMeasurementUnits: ['pcs', 'cm'],
          },
        ],
      },
      {
        categoryName: 'Pakaian Dalam & Kaos Kaki',
        aliases: ['kaos kaki', 'pakaian dalam'],
        types: [
          {
            name: 'Kaos Kaki & Pakaian Dalam',
            brands: ['GT Man', 'Rider', 'Soka', 'World Cup', 'Sorex'],
            sizes: ['M', 'L', 'XL', 'All Size'],
            units: ['pack', 'pasang', 'lusin', 'box'],
            allowedMeasurementUnits: ['pcs'],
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
        'Kaos Kaki & Pakaian Dalam',
      ],
      brands: ['Erigo', 'Ventela', 'Compass', 'Brodo', 'Eiger', 'Lea', 'Rabbani', 'Umama'],
      sizes: ['S', 'M', 'L', 'XL', '30', '32', '40', '41', '42', 'All Size'],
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
      { label: '25 Kg (Pail)', measurementUnit: 'kg' },
      { label: '6 Meter', measurementUnit: 'cm' },
    ],
    globalUnits: ['sak', 'kubik', 'batang', 'lembar', 'dus', 'kaleng', 'pail', 'pcs', 'kg', 'roll'],
    hierarchicalPresets: [
      {
        categoryName: 'Semen, Pasir & Bata',
        aliases: ['semen & pasir', 'semen & perekat', 'material dasar'],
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
          {
            name: 'Pasir, Split & Bata Ringan (Hebel)',
            brands: ['Pasir Lumajang', 'Pasir Bangka', 'Blesscon', 'Citicon', 'Bata Merah Lokal'],
            sizes: ['1 Kubik (m3)', '7.5 cm (Hebel)', '10 cm (Hebel)', '1 Pick Up'],
            units: ['kubik', 'pcs', 'rit'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Cat & Pelapis',
        aliases: ['cat', 'cat & keramik', 'cat & pelapis anti bocor'],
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
            brands: ['No Drop', 'Aquaproof', 'Avian', 'Impala', 'Sika'],
            sizes: ['1 Kg', '4 Kg', '20 Kg', '1 Liter'],
            units: ['kaleng', 'pail', 'botol'],
            allowedMeasurementUnits: ['kg', 'liter'],
          },
        ],
      },
      {
        categoryName: 'Besi, Baja Ringan & Kayu',
        aliases: ['besi & baja ringan', 'besi & baja', 'kayu & triplek'],
        types: [
          {
            name: 'Besi Beton & Baja Ringan',
            brands: ['Krakatau Steel', 'Master Steel', 'Taso', 'Kencana', 'Bluescope'],
            sizes: ['8 mm x 12 m', '10 mm x 12 m', '12 mm x 12 m', 'C75 x 6 m'],
            units: ['batang', 'ikat'],
            allowedMeasurementUnits: ['mm', 'cm'],
          },
          {
            name: 'Triplek, GRC & Gypsum',
            brands: ['Jayaboard', 'Elephant', 'Aplus', 'Meranti', 'Sengon'],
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
            brands: ['Roman', 'Platinum', 'Mulia', 'Asia Tile', 'Granito', 'Niro Granite'],
            sizes: ['30x30 cm', '40x40 cm', '50x50 cm', '60x60 cm'],
            units: ['dus', 'm2', 'pcs'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
          {
            name: 'Kran Air, Kloset & Wastafel',
            brands: ['Toto', 'Onda', 'American Standard', 'Wasser'],
            sizes: ['1/2 inch', 'Standar'],
            units: ['pcs', 'set', 'unit'],
            allowedMeasurementUnits: ['pcs'],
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
          {
            name: 'Kabel Listrik, MCB & Saklar',
            brands: ['Eterna', 'Supreme', 'Schneider', 'Broco', 'Panasonic'],
            sizes: ['2x1.5 mm (50m)', '3x2.5 mm (50m)', '6A', '10A', 'Standar'],
            units: ['roll', 'meter', 'pcs', 'box'],
            allowedMeasurementUnits: ['mm', 'cm', 'pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Semen Portland',
        'Semen Instan / Mortar',
        'Cat Tembok Interior / Eksterior',
        'Besi Beton & Baja Ringan',
        'Pipa PVC & Fitting',
        'Keramik & Granit Lantai',
        'Paku, Baut & Perkakas',
      ],
      brands: ['Tiga Roda', 'Semen Gresik', 'Nippon Paint', 'Dulux', 'Krakatau Steel', 'Rucika', 'Roman'],
      sizes: ['40 Kg', '50 Kg', '5 Kg', '25 Kg (Pail)', '40x40 cm', '60x60 cm'],
      units: ['sak', 'kaleng', 'pail', 'batang', 'lembar', 'dus', 'kubik', 'pcs', 'kg'],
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
      { label: '85 gram (Pouch)', measurementUnit: 'gram' },
      { label: '400 gram', measurementUnit: 'gram' },
      { label: '800 gram', measurementUnit: 'gram' },
      { label: '1.5 kg', measurementUnit: 'kg' },
      { label: '2 kg', measurementUnit: 'kg' },
      { label: '7 kg', measurementUnit: 'kg' },
      { label: '7 Liter', measurementUnit: 'liter' },
      { label: '10 Liter', measurementUnit: 'liter' },
    ],
    globalUnits: ['pcs', 'pack', 'pouch', 'sak', 'kaleng', 'sesi', 'ekor', 'malam', 'botol'],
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
            sizes: ['500 gram', '800 gram', '1.2 kg', '2 kg', '3 kg', '7 kg', '20 kg (Sak)'],
            units: ['pack', 'sak', 'kg', 'pcs'],
            allowedMeasurementUnits: ['gram', 'kg'],
          },
          {
            name: 'Wet Food / Kaleng & Snack Kucing',
            brands: ['Whiskas', 'Sheba', 'Supercat', 'Me-O Creamy', 'Kit Cat', 'Life Cat'],
            sizes: ['60 gram (Isi 4)', '80 gram (Pouch)', '85 gram (Pouch)', '400 gram (Kaleng)'],
            units: ['pouch', 'kaleng', 'pack', 'pcs', 'dus'],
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
            brands: ['Royal Canin', 'Pedigree', 'Pro Plan', 'Alpo', 'Nature Bridge', 'Science Diet'],
            sizes: ['1.5 kg', '3 kg', '10 kg', '15 kg (Sak)'],
            units: ['pack', 'sak', 'kg'],
            allowedMeasurementUnits: ['kg', 'gram'],
          },
          {
            name: 'Wet Food & Snack Tulang Anjing',
            brands: ['Pedigree', 'Cesar', 'JerHigh', 'Dentastix'],
            sizes: ['70 gram', '130 gram', '400 gram (Kaleng)'],
            units: ['pouch', 'kaleng', 'pack', 'pcs'],
            allowedMeasurementUnits: ['gram'],
          },
        ],
      },
      {
        categoryName: 'Pasir, Vitamin & Kebersihan',
        aliases: ['pasir & aksesoris', 'pasir, vitamin & aksesoris', 'pasir kucing'],
        types: [
          {
            name: 'Pasir Kucing (Bentonite / Tofu)',
            brands: ['Markotop', 'Top Cat', 'Soya Tofu', 'Clean Cat', 'Fuku', 'Cub n Kit'],
            sizes: ['5 Liter', '7 Liter', '10 Liter', '25 Liter (Sak)'],
            units: ['pack', 'sak', 'pcs'],
            allowedMeasurementUnits: ['liter', 'kg'],
          },
          {
            name: 'Shampo, Obat & Vitamin Hewan',
            brands: ['Nutri-Plus Gel', 'Olive Care', 'Raid All', 'Revolution', 'Drontal', 'VCO Pet'],
            sizes: ['100 ml', '250 ml', '500 ml', '1 Tablet'],
            units: ['botol', 'tube', 'tablet', 'pcs'],
            allowedMeasurementUnits: ['ml', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Layanan Grooming & Pet Hotel',
        aliases: ['grooming & pet hotel', 'layanan grooming', 'penitipan / pet hotel'],
        types: [
          {
            name: 'Grooming Sehat / Kutu / Jamur',
            brands: ['Kucing Kecil', 'Kucing Dewasa', 'Anjing Kecil', 'Anjing Besar'],
            sizes: ['1 Sesi (60 Menit)', '1 Sesi (90 Menit)'],
            units: ['ekor', 'sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Penitipan / Pet Hotel',
            brands: ['Kandang Standar', 'VIP AC Room'],
            sizes: ['Per Malam'],
            units: ['malam', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Aksesoris & Kandang',
        aliases: ['kandang & aksesoris', 'mainan hewan'],
        types: [
          {
            name: 'Kandang, Pet Cargo & Litter Box',
            brands: ['Sweet', 'Octagon', 'Lucky Pet', 'Dayang'],
            sizes: ['Size S', 'Size M', 'Size L', 'Lipat 60 cm'],
            units: ['unit', 'pcs', 'set'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
          {
            name: 'Kalung, Harness & Mangkuk Makan',
            brands: ['PetMate', 'Pawise', 'Lokal Pet'],
            sizes: ['Size S', 'Size M', 'Size L', 'All Size'],
            units: ['pcs', 'set'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Dry Food Kucing',
        'Wet Food / Kaleng & Snack Kucing',
        'Dry Food Anjing',
        'Pasir Kucing (Bentonite / Tofu)',
        'Shampo, Obat & Vitamin Hewan',
        'Grooming Sehat / Kutu / Jamur',
        'Kandang, Pet Cargo & Litter Box',
      ],
      brands: ['Royal Canin', 'Whiskas', 'Bolt', 'Me-O', 'Pro Plan', 'Markotop', 'Soya Tofu'],
      sizes: ['85 gram (Pouch)', '500 gram', '1.2 kg', '2 kg', '7 Liter', '10 Liter'],
      units: ['pack', 'pouch', 'kaleng', 'sak', 'botol', 'ekor', 'sesi', 'malam', 'pcs'],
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
        aliases: ['kopi', 'coffee & espresso'],
        types: [
          {
            name: 'Kopi Susu',
            brands: ['House Blend', 'Arabika Gayo', 'Arabika Flores', 'Oat Milk Series'],
            sizes: ['Regular (250 ml)', 'Large (350 ml)', '1 liter'],
            units: ['gelas', 'cup', 'botol'],
            allowedMeasurementUnits: ['ml', 'liter'],
          },
          {
            name: 'Kopi Hitam / Manual Brew',
            brands: ['Arabika Gayo', 'Arabika Toraja', 'Arabika Kintamani', 'House Blend'],
            sizes: ['Regular (250 ml)', 'Large (350 ml)'],
            units: ['gelas', 'cup'],
            allowedMeasurementUnits: ['ml'],
          },
        ],
      },
      {
        categoryName: 'Non-Kopi & Teh',
        aliases: ['minuman non kopi', 'teh & cokelat'],
        types: [
          {
            name: 'Matcha, Cokelat & Thai Tea',
            brands: ['Uji Matcha', 'Belgian Choco', 'Thai Tea', 'Red Velvet'],
            sizes: ['Regular (250 ml)', 'Large (350 ml)', '1 liter'],
            units: ['gelas', 'cup', 'botol'],
            allowedMeasurementUnits: ['ml', 'liter'],
          },
          {
            name: 'Teh & Mocktail Segar',
            brands: ['Lychee Tea', 'Lemon Tea', 'Mojito Mocktail'],
            sizes: ['Regular (250 ml)', 'Large (350 ml)'],
            units: ['gelas', 'cup'],
            allowedMeasurementUnits: ['ml'],
          },
        ],
      },
      {
        categoryName: 'Makanan Kedai',
        aliases: ['makanan berat', 'nasi & mie'],
        types: [
          {
            name: 'Nasi & Mie Spesial',
            brands: ['Homemade', 'Signature Kedai'],
            sizes: ['Reguler', 'Jumbo'],
            units: ['porsi', 'piring', 'box'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Rice Bowl & Ayam Geprek',
            brands: ['Homemade', 'Signature Kedai'],
            sizes: ['Reguler', 'Large'],
            units: ['porsi', 'bowl', 'box'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Camilan & Pastry',
        aliases: ['jajan & keripik umkm', 'pastry & snack', 'snack'],
        types: [
          {
            name: 'Donat, Croissant & Kue Titipan',
            brands: ['Tanpa Merek (Titipan UMKM)', 'Homemade', 'Produksi Rumahan'],
            sizes: ['Satuan (1 pcs)', 'Isi 3 pcs', 'Isi 6 pcs'],
            units: ['pcs', 'box', 'mika', 'pack'],
            allowedMeasurementUnits: ['pcs', 'gram'],
          },
          {
            name: 'Kentang Goreng, Pisang & Toast',
            brands: ['Homemade', 'Signature Kedai'],
            sizes: ['1 Porsi', 'Sharing Platter'],
            units: ['porsi', 'box', 'pack'],
            allowedMeasurementUnits: ['pcs', 'gram'],
          },
        ],
      },
      {
        categoryName: 'Bahan Baku',
        aliases: ['bahan baku kedai', 'raw material'],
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
            brands: ['Greenfields', 'Diamond', 'Oatside', 'Monin', 'Denali', 'DRiPP'],
            sizes: ['750 ml', '1 liter'],
            units: ['liter', 'botol', 'pack'],
            allowedMeasurementUnits: ['ml', 'liter'],
          },
        ],
      },
      {
        categoryName: 'Kemasan & Cup',
        aliases: ['kemasan', 'packaging'],
        types: [
          {
            name: 'Cup Gelas, Tutup & Sedotan',
            brands: ['Starindo', 'Hok', 'Polos Custom'],
            sizes: ['12 oz (Isi 50)', '14 oz (Isi 50)', '16 oz (Isi 50)'],
            units: ['pack', 'slop', 'dus'],
            allowedMeasurementUnits: ['oz', 'pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Kopi Susu',
        'Kopi Hitam / Manual Brew',
        'Matcha, Cokelat & Thai Tea',
        'Nasi & Mie Spesial',
        'Donat, Croissant & Kue Titipan',
        'Biji Kopi',
        'Susu & Sirup',
      ],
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
        aliases: ['menu utama', 'main course'],
        types: [
          {
            name: 'Ayam / Bebek / Sate',
            brands: ['Signature Chef', 'Lokal Segar'],
            sizes: ['Reguler', 'Jumbo'],
            units: ['porsi', 'piring', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Daging Sapi / Soto / Rawon',
            brands: ['Signature Chef', 'Impor Premium'],
            sizes: ['Reguler', 'Jumbo'],
            units: ['porsi', 'mangkok', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Nasi Goreng, Mie & Seafood',
            brands: ['Signature Chef', 'Fresh Seafood'],
            sizes: ['Reguler', 'Jumbo'],
            units: ['porsi', 'piring'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Menu Pembuka',
        aliases: ['appetizer', 'lauk tambahan'],
        types: [
          {
            name: 'Gorengan, Lumpia & Salad',
            brands: ['Homemade Kitchen', 'Signature Chef'],
            sizes: ['Isi 4 pcs', '1 Porsi'],
            units: ['porsi', 'piring'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Minuman & Jus',
        aliases: ['minuman', 'beverage'],
        types: [
          {
            name: 'Jus Segar, Es Teh & Kopi',
            brands: ['Fresh Made', 'Homemade', 'Arabika Gayo'],
            sizes: ['300 ml (Gelas)', '450 ml (Large)', '1 Liter (Pitcher)'],
            units: ['gelas', 'teko', 'botol'],
            allowedMeasurementUnits: ['ml', 'liter'],
          },
        ],
      },
      {
        categoryName: 'Dessert',
        aliases: ['penutup', 'es campur & puding'],
        types: [
          {
            name: 'Es Campur, Puding & Kue',
            brands: ['Homemade Kitchen', 'Signature Chef'],
            sizes: ['1 Mangkok', '1 Porsi'],
            units: ['mangkok', 'porsi', 'pcs'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Paket Keluarga',
        aliases: ['paket hemat', 'paket katering'],
        types: [
          {
            name: 'Paket Bancakan / Keluarga',
            brands: ['Untuk 4 Orang', 'Untuk 6 Orang', 'Untuk 10 Orang'],
            sizes: ['Paket 4 Pax', 'Paket 6 Pax', 'Paket 10 Pax'],
            units: ['paket', 'set'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Bahan Baku Dapur',
        aliases: ['bahan baku', 'bahan dapur'],
        types: [
          {
            name: 'Daging & Unggas',
            brands: ['PT Unggas Jaya', 'RPH Dharma Jaya', 'Lokal Segar'],
            sizes: ['500 gram', '1 kg', '5 kg'],
            units: ['kg', 'pack'],
            allowedMeasurementUnits: ['gram', 'kg'],
          },
          {
            name: 'Bumbu, Sayur & Sembako Dapur',
            brands: ['Pasar Induk Segar', 'Racikan Dapur', 'Bango', 'Sania'],
            sizes: ['250 gram', '500 gram', '1 kg', '2 liter'],
            units: ['kg', 'liter', 'pack', 'ikat'],
            allowedMeasurementUnits: ['gram', 'kg', 'liter'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Ayam / Bebek / Sate',
        'Daging Sapi / Soto / Rawon',
        'Nasi Goreng, Mie & Seafood',
        'Jus Segar, Es Teh & Kopi',
        'Daging & Unggas',
        'Bumbu, Sayur & Sembako Dapur',
      ],
      brands: ['Signature Chef', 'Lokal Segar', 'Impor Premium', 'Homemade', 'PT Unggas Jaya'],
      sizes: ['Reguler', 'Jumbo', '300 ml (Gelas)', '500 gram', '1 kg'],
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
        aliases: ['desain & konsultasi', 'jasa konsultasi'],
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
      {
        categoryName: 'Desain & Branding',
        types: [
          {
            name: 'Desain Kemasan & Media Sosial',
            brands: ['Paket UMKM', 'Paket Brand', 'Revisi Fleksibel'],
            sizes: ['1-3 Hari Kerja', '1 Minggu'],
            units: ['paket', 'pcs', 'proyek'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Pengembangan Web & App',
        types: [
          {
            name: 'Landing Page & Company Profile',
            brands: ['Paket Starter', 'Paket Bisnis', 'Custom Fullstack'],
            sizes: ['1 Minggu', '2 Minggu', '1 Bulan'],
            units: ['proyek', 'halaman', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Konten & Pemasaran Digital',
        types: [
          {
            name: 'Foto Produk, Video Reels & Iklan',
            brands: ['Paket 10 Konten', 'Paket 20 Konten', 'Per Campaign'],
            sizes: ['1 Minggu', '1 Bulan'],
            units: ['paket', 'sesi', 'bulan'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Maintenance Bulanan',
        types: [
          {
            name: 'Retainer Support & Update',
            brands: ['Retainer Silver', 'Retainer Gold'],
            sizes: ['1 Bulan', 'Per Jam'],
            units: ['bulan', 'jam', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Brand Identity & Logo',
        'UI/UX & Website',
        'Desain Kemasan & Media Sosial',
        'Landing Page & Company Profile',
        'Foto Produk, Video Reels & Iklan',
        'Retainer Support & Update',
      ],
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
    globalUnits: ['bulan', 'tahun', 'kamar', 'kwh', 'm3', 'paket', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Sewa Kamar',
        types: [
          {
            name: 'Kamar Standar',
            brands: ['AC + KM Dalam', 'Non-AC + KM Luar'],
            sizes: ['3x3 m', '3x4 m'],
            units: ['bulan', 'tahun', 'kamar'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
          {
            name: 'Kamar VIP / Studio',
            brands: ['Full Furnished', 'Semi Furnished'],
            sizes: ['4x5 m'],
            units: ['bulan', 'tahun', 'kamar'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Utilitas & Listrik',
        types: [
          {
            name: 'Token Listrik, Air & WiFi',
            brands: ['PLN Prabayar', 'PDAM', 'WiFi Fiber'],
            sizes: ['1 Bulan', 'Per kWh'],
            units: ['bulan', 'kwh', 'm3', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Layanan Tambahan',
        types: [
          {
            name: 'Laundry, Parkir & Bersih Kamar',
            brands: ['Bulanan', 'Per Permintaan'],
            sizes: ['1 Bulan', '1 Sesi'],
            units: ['bulan', 'paket', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Perlengkapan Kamar',
        types: [
          {
            name: 'Sprei, Kunci & Akses Kartu',
            brands: ['Inventaris Kost'],
            sizes: ['Single', 'Queen', 'Standar'],
            units: ['pcs', 'set'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Kamar Standar', 'Kamar VIP / Studio', 'Token Listrik, Air & WiFi', 'Laundry, Parkir & Bersih Kamar'],
      brands: ['AC + KM Dalam', 'Full Furnished', 'PLN Prabayar', 'PDAM'],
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
        aliases: ['pakan', 'pakan ayam & ikan'],
        types: [
          {
            name: 'Pakan Broiler Starter/Finisher',
            brands: ['Pokphand (CP)', 'Japfa Comfeed', 'Malindo', 'New Hope', 'Sierad'],
            sizes: ['25 kg', '50 kg'],
            units: ['sak', 'karung', 'kg'],
            allowedMeasurementUnits: ['kg'],
          },
          {
            name: 'Pakan Ikan / Pelet & Konsentrat',
            brands: ['Hi-Pro-Vite', 'Matahari Sakti', 'Comfeed', 'Cargo'],
            sizes: ['10 kg', '30 kg', '50 kg'],
            units: ['sak', 'karung', 'kg'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
      {
        categoryName: 'Bibit & Benih',
        aliases: ['bibit', 'benih tanaman'],
        types: [
          {
            name: 'Bibit DOC Ayam & Ikan',
            brands: ['CP 707', 'MB 202 Platinum', 'Bibit Lele Sangkuriang', 'Nila Nirwana'],
            sizes: ['Box 100 Ekor', 'Per 1.000 Ekor'],
            units: ['box', 'ekor', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Benih Padi, Jagung & Sayur',
            brands: ['Inpari 32', 'Ciherang', 'Bisi-18', 'Cap Panah Merah'],
            sizes: ['1 kg', '5 kg', '250 gram'],
            units: ['pack', 'kg', 'sak'],
            allowedMeasurementUnits: ['gram', 'kg'],
          },
        ],
      },
      {
        categoryName: 'Pupuk & Nutrisi',
        aliases: ['pupuk', 'nutrisi tanaman'],
        types: [
          {
            name: 'Pupuk Urea / NPK / Organik',
            brands: ['Pupuk Indonesia', 'Phonska', 'Mutiara 16-16-16', 'Petroganik'],
            sizes: ['25 kg', '50 kg'],
            units: ['karung', 'sak', 'kg'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
      {
        categoryName: 'Obat & Vitamin',
        aliases: ['obat ternak', 'vaksin & pestisida'],
        types: [
          {
            name: 'Vitamin, Vaksin & Obat Hama',
            brands: ['Medion', 'Vita Chicks', 'Sanbe', 'Syngenta', 'Bayer'],
            sizes: ['100 ml', '250 ml', '500 ml', '1 liter', '250 gram'],
            units: ['botol', 'pack', 'sachet', 'liter'],
            allowedMeasurementUnits: ['ml', 'liter', 'gram'],
          },
        ],
      },
      {
        categoryName: 'Hasil Panen',
        aliases: ['panen', 'produk panen'],
        types: [
          {
            name: 'Ayam Broiler Hidup / Karkas',
            brands: ['Grade A', 'Grade B', 'Panen Kandang'],
            sizes: ['1 kg', '1.8 kg', '2 kg'],
            units: ['kg', 'ekor'],
            allowedMeasurementUnits: ['kg'],
          },
          {
            name: 'Telur Ayam & Hasil Kebun',
            brands: ['Grade A', 'Organik Segar', 'Panen Pagi'],
            sizes: ['1 kg', '1 Tray (30 Butir)', '15 kg (Peti)'],
            units: ['kg', 'tray', 'peti'],
            allowedMeasurementUnits: ['kg', 'pcs'],
          },
          {
            name: 'Gabah Kering Panen / Beras',
            brands: ['IR64', 'Ciherang', 'Inpari 32'],
            sizes: ['25 kg', '50 kg'],
            units: ['kg', 'karung', 'ton'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Ayam Broiler Hidup / Karkas',
        'Gabah Kering Panen / Beras',
        'Pakan Broiler Starter/Finisher',
        'Bibit DOC Ayam & Ikan',
        'Pupuk Urea / NPK / Organik',
        'Vitamin, Vaksin & Obat Hama',
      ],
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
        categoryName: 'Perawatan Rambut & Creambath',
        types: [
          {
            name: 'Creambath & Hair Spa',
            brands: ['Makarizo', 'Loreal', 'Matrix'],
            sizes: ['45 Menit', '60 Menit'],
            units: ['sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Pewarnaan & Smoothing',
        types: [
          {
            name: 'Hair Coloring & Smoothing',
            brands: ['Loreal', 'Matrix', 'Makarizo'],
            sizes: ['60 Menit', '120 Menit'],
            units: ['sesi', 'paket'],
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
            sizes: ['100 ml', '150 ml', '250 ml'],
            units: ['botol', 'pcs'],
            allowedMeasurementUnits: ['ml'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Gentleman Haircut', 'Shaving & Beard Trim', 'Creambath & Hair Spa', 'Hair Coloring & Smoothing', 'Pomade & Clay', 'Hair Tonic & Serum'],
      brands: ['Senior Barber', 'VIP Stylist', 'Suavecito', 'Chief Barber', 'Makarizo', 'Loreal'],
      sizes: ['30 Menit', '45 Menit', '60 Menit', '100 gram', '100 ml', '250 ml'],
      units: ['sesi', 'paket', 'jar', 'botol', 'tube', 'pcs'],
    },
  },
  MANUFAKTUR_KECIL: {
    commonCategories: ['Produk Jadi Konveksi / Mebel', 'Bahan Baku Kain & Kayu', 'Aksesoris & Finishing', 'Pesanan Custom'],
    globalSizes: [
      { label: 'S', measurementUnit: 'pcs' },
      { label: 'M', measurementUnit: 'pcs' },
      { label: 'L', measurementUnit: 'pcs' },
      { label: 'XL', measurementUnit: 'pcs' },
      { label: '120 x 60 cm', measurementUnit: 'cm' },
      { label: '1 Meter', measurementUnit: 'cm' },
      { label: '1 Lembar', measurementUnit: 'lembar' },
    ],
    globalUnits: ['pcs', 'unit', 'meter', 'yard', 'lembar', 'batang', 'set', 'lusin', 'kodi', 'roll'],
    hierarchicalPresets: [
      {
        categoryName: 'Produk Jadi Konveksi / Mebel',
        aliases: ['produk jadi jahit', 'produk jadi', 'hasil produksi'],
        types: [
          {
            name: 'Baju Jahit / Kemeja / Seragam',
            brands: ['Produksi Sendiri', 'Custom Order', 'Makloon'],
            sizes: ['S', 'M', 'L', 'XL', 'XXL'],
            units: ['pcs', 'lusin', 'kodi'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Meja, Kursi & Furniture Kayu',
            brands: ['Jati Grade A', 'Mahoni Oven', 'Produksi Sendiri'],
            sizes: ['100 x 60 cm', '120 x 60 cm', '150 x 80 cm', 'Custom'],
            units: ['unit', 'set', 'pcs'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Bahan Baku Kain & Kayu',
        aliases: ['bahan baku', 'kain & kayu'],
        types: [
          {
            name: 'Kain Katun, Linen & Drill',
            brands: ['Toyobo', 'Linen Premium', 'Cotton Combed 24s', 'Nagata Drill'],
            sizes: ['1 Meter', '1 Yard', '1 Roll (50 Yard)'],
            units: ['meter', 'yard', 'roll'],
            allowedMeasurementUnits: ['cm', 'pcs'],
          },
          {
            name: 'Papan Kayu & Multipleks',
            brands: ['Perhutani Jati', 'Mahoni', 'Meranti', 'Multipleks 18mm'],
            sizes: ['1 Lembar (122x244 cm)', '200 x 20 cm', '1 Batang'],
            units: ['lembar', 'batang', 'kubik'],
            allowedMeasurementUnits: ['cm', 'lembar'],
          },
        ],
      },
      {
        categoryName: 'Aksesoris & Finishing',
        aliases: ['aksesoris jahit', 'finishing'],
        types: [
          {
            name: 'Benang, Kancing & Resleting',
            brands: ['YKK', 'Extra', 'Yamalon', 'Batok Kelapa'],
            sizes: ['1 Lusin', '1 Gross', '1 Cone'],
            units: ['set', 'lusin', 'pcs', 'roll'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Pelitur, Vernis & Lem Kayu',
            brands: ['Propan Impra', 'Boyo', 'Fox Kuning', 'Presto'],
            sizes: ['1 Liter', '5 Liter', '600 gram'],
            units: ['kaleng', 'liter', 'pack'],
            allowedMeasurementUnits: ['liter', 'gram'],
          },
        ],
      },
      {
        categoryName: 'Pesanan Custom',
        aliases: ['makloon', 'pre-order custom'],
        types: [
          {
            name: 'Jasa Jahit / Produksi Custom (PO)',
            brands: ['Custom Order', 'Makloon Pabrik'],
            sizes: ['Min 12 pcs', 'Min 50 pcs', 'Per Unit'],
            units: ['pcs', 'lusin', 'unit', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Baju Jahit / Kemeja / Seragam',
        'Meja, Kursi & Furniture Kayu',
        'Kain Katun, Linen & Drill',
        'Papan Kayu & Multipleks',
        'Benang, Kancing & Resleting',
        'Pelitur, Vernis & Lem Kayu',
      ],
      brands: ['Produksi Sendiri', 'Custom Order', 'Toyobo', 'Linen Premium', 'Perhutani Jati', 'YKK'],
      sizes: ['S', 'M', 'L', 'XL', '120 x 60 cm', '1 Meter', '1 Lembar'],
      units: ['pcs', 'unit', 'meter', 'yard', 'lembar', 'batang', 'set', 'lusin', 'kodi'],
    },
  },
  LAUNDRY: {
    commonCategories: ['Cuci Kiloan', 'Cuci Satuan & Dry Clean', 'Express & Kilat', 'Parfum & Deterjen'],
    globalSizes: [
      { label: 'Reguler 2 Hari', measurementUnit: 'pcs' },
      { label: 'Express 6 Jam', measurementUnit: 'pcs' },
      { label: '1 Kg', measurementUnit: 'kg' },
      { label: '5 Liter', measurementUnit: 'liter' },
    ],
    globalUnits: ['kg', 'pcs', 'pasang', 'paket', 'set', 'jerigen', 'liter'],
    hierarchicalPresets: [
      {
        categoryName: 'Cuci Kiloan',
        aliases: ['laundry kiloan'],
        types: [
          {
            name: 'Cuci Komplit Lipat / Setrika',
            brands: ['Reguler 2 Hari', 'One Day Service', 'Express 6 Jam'],
            sizes: ['1 Kg', '3 Kg', '5 Kg'],
            units: ['kg', 'paket'],
            allowedMeasurementUnits: ['kg'],
          },
          {
            name: 'Setrika Saja / Cuci Lipat',
            brands: ['Reguler 2 Hari', 'Express'],
            sizes: ['1 Kg', '3 Kg'],
            units: ['kg'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
      {
        categoryName: 'Cuci Satuan & Dry Clean',
        aliases: ['laundry satuan', 'dry clean'],
        types: [
          {
            name: 'Bedcover, Selimut & Sprei',
            brands: ['Single', 'Queen', 'King Size'],
            sizes: ['Single', 'Queen / King'],
            units: ['pcs', 'set'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Jas, Kebaya, Sepatu & Karpet',
            brands: ['Dry Clean Premium', 'Deep Clean'],
            sizes: ['Standar', 'Besar'],
            units: ['pcs', 'pasang', 'm2'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Express & Kilat',
        aliases: ['layanan kilat', 'express'],
        types: [
          {
            name: 'Cuci Kilat 3 Jam / 6 Jam',
            brands: ['Express 6 Jam', 'Super Kilat 3 Jam'],
            sizes: ['1 Kg', 'Min 3 Kg'],
            units: ['kg', 'paket'],
            allowedMeasurementUnits: ['kg'],
          },
        ],
      },
      {
        categoryName: 'Parfum & Deterjen',
        aliases: ['perlengkapan deterjen', 'bahan laundry'],
        types: [
          {
            name: 'Deterjen Cair, Softener & Parfum',
            brands: ['Sakura Fresh', 'Snappy', 'Ocean Mist', 'Downy', 'Rinso Matic'],
            sizes: ['1 Liter', '5 Liter'],
            units: ['jerigen', 'liter', 'botol'],
            allowedMeasurementUnits: ['liter'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Cuci Komplit Lipat / Setrika',
        'Setrika Saja / Cuci Lipat',
        'Bedcover, Selimut & Sprei',
        'Jas, Kebaya, Sepatu & Karpet',
        'Cuci Kilat 3 Jam / 6 Jam',
        'Deterjen Cair, Softener & Parfum',
      ],
      brands: ['Reguler 2 Hari', 'Express 6 Jam', 'Dry Clean Premium', 'Sakura Fresh', 'Ocean Mist'],
      sizes: ['Reguler 2 Hari', 'Express 6 Jam', '1 Kg', '5 Liter'],
      units: ['kg', 'pcs', 'pasang', 'paket', 'set', 'jerigen'],
    },
  },
  CUCI_KENDARAAN: {
    commonCategories: ['Cuci Motor', 'Cuci Mobil', 'Detailing & Salon Mobil', 'Aksesoris & Parfum'],
    globalSizes: [
      { label: 'Motor Bebek/Matic', measurementUnit: 'pcs' },
      { label: 'Motor Besar (Moge)', measurementUnit: 'pcs' },
      { label: 'Mobil Kecil / City Car', measurementUnit: 'pcs' },
      { label: 'Mobil SUV / MPV', measurementUnit: 'pcs' },
    ],
    globalUnits: ['unit', 'sesi', 'paket', 'botol', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Cuci Motor',
        aliases: ['steam motor'],
        types: [
          {
            name: 'Cuci Steam / Salju Motor',
            brands: ['Standar', 'Plus Semir Ban & Wax'],
            sizes: ['Motor Bebek/Matic', 'Motor Sport 150-250cc', 'Motor Besar (Moge)'],
            units: ['unit', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Cuci Mobil',
        aliases: ['cuci mobil & wax', 'steam mobil'],
        types: [
          {
            name: 'Cuci Hidrolik & Vakum Interior',
            brands: ['Reguler Snow Wash', 'Premium + Wax'],
            sizes: ['Mobil Kecil / City Car', 'Mobil SUV / MPV', 'Minibus / Pick Up'],
            units: ['unit', 'sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Detailing & Salon Mobil',
        aliases: ['poles & detailing', 'salon mobil'],
        types: [
          {
            name: 'Poles Body, Jamur Kaca & Fogging',
            brands: ['Meguiars', '3M', 'Turtle Wax', 'Nano Ceramic'],
            sizes: ['Mobil Kecil / City Car', 'Mobil SUV / MPV'],
            units: ['paket', 'unit'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Aksesoris & Parfum',
        aliases: ['kantin & parfum', 'parfum mobil'],
        types: [
          {
            name: 'Parfum Mobil, Lap Microfiber & Minuman',
            brands: ['Kopi Bali', 'Stella', 'Glade', 'Little Trees', 'Teh Pucuk'],
            sizes: ['Standar', '350 ml', '500 ml'],
            units: ['pcs', 'botol', 'pack'],
            allowedMeasurementUnits: ['pcs', 'ml'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Cuci Steam / Salju Motor',
        'Cuci Hidrolik & Vakum Interior',
        'Poles Body, Jamur Kaca & Fogging',
        'Parfum Mobil, Lap Microfiber & Minuman',
      ],
      brands: ['Standar', 'Premium + Wax', 'Meguiars', '3M', 'Kopi Bali'],
      sizes: ['Motor Bebek/Matic', 'Motor Besar (Moge)', 'Mobil Kecil / City Car', 'Mobil SUV / MPV'],
      units: ['unit', 'sesi', 'paket', 'botol', 'pcs'],
    },
  },
  BARBERSHOP: {
    commonCategories: ['Potong Rambut Pria', 'Shaving & Grooming', 'Produk Pomade & Haircare'],
    globalSizes: [
      { label: '30 Menit', measurementUnit: 'pcs' },
      { label: '45 Menit', measurementUnit: 'pcs' },
      { label: '100 gram', measurementUnit: 'gram' },
      { label: '150 ml', measurementUnit: 'ml' },
    ],
    globalUnits: ['sesi', 'paket', 'jar', 'botol', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Potong Rambut Pria',
        aliases: ['haircut pria', 'potong rambut'],
        types: [
          {
            name: 'Gentleman Haircut & Fade',
            brands: ['Senior Kapster', 'Master Barber', 'Kids Cut'],
            sizes: ['30 Menit', '45 Menit'],
            units: ['sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Hair Coloring & Perm Pria',
            brands: ['Loreal', 'Makarizo', 'Natural Black'],
            sizes: ['60 Menit', '90 Menit'],
            units: ['sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Shaving & Grooming',
        aliases: ['perawatan jenggot & kepala', 'shaving'],
        types: [
          {
            name: 'Hot Towel Shave & Beard Trim',
            brands: ['Senior Kapster', 'Master Barber'],
            sizes: ['20 Menit', '30 Menit'],
            units: ['sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Creambath, Hair Spa & Pijat Kepala',
            brands: ['Ginseng', 'Mint Cool', 'Aloe Vera'],
            sizes: ['30 Menit', '45 Menit'],
            units: ['sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Produk Pomade & Haircare',
        aliases: ['pomade & haircare', 'produk grooming'],
        types: [
          {
            name: 'Pomade, Clay & Hair Powder',
            brands: ['Chief Barber', 'Smith Men Supply', 'Suavecito', 'Gatsby', 'Tezzen'],
            sizes: ['20 gram', '80 gram', '100 gram'],
            units: ['jar', 'pcs', 'botol'],
            allowedMeasurementUnits: ['gram'],
          },
          {
            name: 'Hair Tonic, Shampo & Beard Oil',
            brands: ['Chief Barber', 'Kahf', 'Makarizo', 'Wak Doyok'],
            sizes: ['50 ml', '100 ml', '150 ml'],
            units: ['botol', 'pcs'],
            allowedMeasurementUnits: ['ml'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Gentleman Haircut & Fade',
        'Hot Towel Shave & Beard Trim',
        'Creambath, Hair Spa & Pijat Kepala',
        'Pomade, Clay & Hair Powder',
        'Hair Tonic, Shampo & Beard Oil',
      ],
      brands: ['Senior Kapster', 'Master Barber', 'Chief Barber', 'Smith Men Supply', 'Gatsby'],
      sizes: ['30 Menit', '45 Menit', '100 gram', '150 ml'],
      units: ['sesi', 'paket', 'jar', 'botol', 'pcs'],
    },
  },
  SALON_KECANTIKAN: {
    commonCategories: [
      'Potong & Blow Wanita',
      'Smoothing & Rebonding',
      'Nail Art & Mani-Pedi',
      'Hair Coloring & Treatment',
      'Serum & Haircare',
    ],
    globalSizes: [
      { label: 'Rambut Pendek', measurementUnit: 'pcs' },
      { label: 'Rambut Sedang', measurementUnit: 'pcs' },
      { label: 'Rambut Panjang', measurementUnit: 'pcs' },
      { label: '60 ml', measurementUnit: 'ml' },
    ],
    globalUnits: ['sesi', 'paket', 'set', 'botol', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Potong & Blow Wanita',
        aliases: ['potong rambut wanita', 'styling'],
        types: [
          {
            name: 'Ladies Haircut, Cuci & Blow',
            brands: ['Stylist', 'Senior Stylist', 'Blow Variasi'],
            sizes: ['Rambut Pendek', 'Rambut Sedang', 'Rambut Panjang'],
            units: ['sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Smoothing & Rebonding',
        aliases: ['hair treatment (rebounding/coloring)', 'smoothing'],
        types: [
          {
            name: 'Smoothing Keratin & Rebonding',
            brands: ['Makarizo', 'Loreal', 'Matrix', 'Kerastase'],
            sizes: ['Rambut Pendek', 'Rambut Sedang', 'Rambut Panjang'],
            units: ['paket', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Nail Art & Mani-Pedi',
        aliases: ['nail art', 'manicure pedicure'],
        types: [
          {
            name: 'Gel Polish, Nail Art & Extension',
            brands: ['OPI Gel', 'Charzieg', 'AS Gel', 'Express Mani-Pedi'],
            sizes: ['10 Jari Standar', 'Custom Nail Art', 'Full Set'],
            units: ['paket', 'set', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Hair Coloring & Treatment',
        aliases: ['coloring', 'creambath & hair spa'],
        types: [
          {
            name: 'Hair Coloring, Balayage & Hair Spa',
            brands: ['Loreal', 'Matrix', 'Makarizo', 'Shiseido'],
            sizes: ['Rambut Pendek', 'Rambut Sedang', 'Rambut Panjang'],
            units: ['paket', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Serum & Haircare',
        aliases: ['produk kecantikan', 'haircare'],
        types: [
          {
            name: 'Hair Vitamin, Serum & Hair Mask',
            brands: ['Loreal Elseve', 'Ellips', 'Makarizo', 'Kerastase', 'Argan Oil'],
            sizes: ['60 ml', '100 ml', '250 ml', '500 gram'],
            units: ['botol', 'jar', 'pcs'],
            allowedMeasurementUnits: ['ml', 'gram'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Ladies Haircut, Cuci & Blow',
        'Smoothing Keratin & Rebonding',
        'Gel Polish, Nail Art & Extension',
        'Hair Coloring, Balayage & Hair Spa',
        'Hair Vitamin, Serum & Hair Mask',
      ],
      brands: ['Loreal', 'Makarizo', 'Matrix', 'OPI Gel', 'Ellips'],
      sizes: ['Rambut Pendek', 'Rambut Sedang', 'Rambut Panjang', '60 ml'],
      units: ['sesi', 'paket', 'set', 'botol', 'pcs'],
    },
  },
  SPA_WELLNESS: {
    commonCategories: ['Pijat & Refleksi', 'Body Scrub & Lulur', 'Paket Couple & VIP SPA', 'Essential Oil & Herbal'],
    globalSizes: [
      { label: '60 Menit', measurementUnit: 'pcs' },
      { label: '90 Menit', measurementUnit: 'pcs' },
      { label: '120 Menit', measurementUnit: 'pcs' },
      { label: '30 ml', measurementUnit: 'ml' },
    ],
    globalUnits: ['sesi', 'paket', 'botol', 'jar', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Pijat & Refleksi',
        aliases: ['refleksi & aromaterapi', 'body massage'],
        types: [
          {
            name: 'Balinese / Javanese Traditional Massage',
            brands: ['Terapis Senior', 'Aromatherapy Oil', 'Hot Stone'],
            sizes: ['60 Menit', '90 Menit', '120 Menit'],
            units: ['sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Foot Reflexology & Pijat Punggung',
            brands: ['Terapis Senior', 'Herbal Jahe'],
            sizes: ['60 Menit', '90 Menit'],
            units: ['sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Body Scrub & Lulur',
        aliases: ['body massage & lulur', 'lulur'],
        types: [
          {
            name: 'Lulur Tradisional, Boreh & Mandi Susu',
            brands: ['Royal Javanese', 'Bali Boreh', 'Green Tea', 'Bengkoang'],
            sizes: ['90 Menit', '120 Menit'],
            units: ['paket', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Paket Couple & VIP SPA',
        aliases: ['paket spa', 'vip spa'],
        types: [
          {
            name: 'Romantic Couple / Full Day SPA',
            brands: ['VIP Room', 'Jacuzzi Flower Bath'],
            sizes: ['120 Menit', '150 Menit'],
            units: ['paket', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Essential Oil & Herbal',
        aliases: ['produk essential oil', 'aromaterapi'],
        types: [
          {
            name: 'Essential Oil, Body Scrub & Wedang',
            brands: ['Bali Botanical', 'Sensatia', 'Utama Spice', 'Herbal House'],
            sizes: ['15 ml', '30 ml', '100 ml', '250 gram'],
            units: ['botol', 'jar', 'pcs'],
            allowedMeasurementUnits: ['ml', 'gram'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Balinese / Javanese Traditional Massage',
        'Foot Reflexology & Pijat Punggung',
        'Lulur Tradisional, Boreh & Mandi Susu',
        'Romantic Couple / Full Day SPA',
        'Essential Oil, Body Scrub & Wedang',
      ],
      brands: ['Terapis Senior', 'VIP Room', 'Bali Botanical', 'Sensatia'],
      sizes: ['60 Menit', '90 Menit', '120 Menit', '30 ml'],
      units: ['sesi', 'paket', 'botol', 'jar', 'pcs'],
    },
  },
  BAKERY_CATERING: {
    commonCategories: [
      'Roti & Pastry Harian',
      'Kue Ulang Tahun (Pre-Order)',
      'Nasi Box & Catering',
      'Hampers & Parcel',
      'Bahan Baku Kue',
    ],
    globalSizes: [
      { label: 'Diameter 16 cm', measurementUnit: 'cm' },
      { label: 'Diameter 20 cm', measurementUnit: 'cm' },
      { label: 'Box Isi 6', measurementUnit: 'pcs' },
      { label: 'Box Isi 12', measurementUnit: 'pcs' },
      { label: '1 Kg', measurementUnit: 'kg' },
    ],
    globalUnits: ['pcs', 'box', 'loyang', 'paket', 'porsi', 'kaleng', 'kg'],
    hierarchicalPresets: [
      {
        categoryName: 'Roti & Pastry Harian',
        aliases: ['roti & pastry', 'pastry'],
        types: [
          {
            name: 'Roti Manis, Croissant & Brownies',
            brands: ['Homemade Kitchen', 'Premium Butter'],
            sizes: ['Satuan', 'Box Isi 6', 'Box Isi 12', 'Loyang 20x10 cm'],
            units: ['pcs', 'box', 'loyang'],
            allowedMeasurementUnits: ['pcs', 'cm'],
          },
        ],
      },
      {
        categoryName: 'Kue Ulang Tahun (Pre-Order)',
        aliases: ['kue & cake custom', 'birthday cake'],
        types: [
          {
            name: 'Birthday Cake & Tart Custom',
            brands: ['Belgian Chocolate', 'Red Velvet', 'Cheese Cake', 'Custom PO'],
            sizes: ['Diameter 16 cm', 'Diameter 20 cm', 'Diameter 24 cm'],
            units: ['loyang', 'box', 'pcs'],
            allowedMeasurementUnits: ['cm'],
          },
        ],
      },
      {
        categoryName: 'Nasi Box & Catering',
        aliases: ['catering nasi kotak', 'nasi kotak'],
        types: [
          {
            name: 'Nasi Kotak, Tumpeng & Snack Box',
            brands: ['Paket Ekonomis', 'Paket Komplit', 'Paket VIP'],
            sizes: ['1 Box', 'Tumpeng 10 Pax', 'Tumpeng 20 Pax'],
            units: ['box', 'paket', 'porsi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Hampers & Parcel',
        aliases: ['hampers musiman', 'kue kering'],
        types: [
          {
            name: 'Kue Kering & Hampers Lebaran/Natal',
            brands: ['Wijsman Premium', 'Homemade Kitchen'],
            sizes: ['Toples 500 gram', 'Paket 2 Jar', 'Paket 3 Jar'],
            units: ['paket', 'toples', 'box'],
            allowedMeasurementUnits: ['gram', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Bahan Baku Kue',
        aliases: ['bahan kue', 'raw material'],
        types: [
          {
            name: 'Mentega, Tepung, Cokelat & Kemasan',
            brands: ['Wijsman', 'Anchor', 'Bogasari Segitiga Biru', 'Colatta', 'Tulip'],
            sizes: ['500 gram', '1 kg', '2.27 kg (Kaleng)', 'Pack 50 pcs'],
            units: ['kaleng', 'kg', 'pack', 'box'],
            allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Roti Manis, Croissant & Brownies',
        'Birthday Cake & Tart Custom',
        'Nasi Kotak, Tumpeng & Snack Box',
        'Kue Kering & Hampers Lebaran/Natal',
        'Mentega, Tepung, Cokelat & Kemasan',
      ],
      brands: ['Homemade Kitchen', 'Wijsman', 'Anchor', 'Belgian Chocolate', 'Custom PO'],
      sizes: ['Diameter 16 cm', 'Diameter 20 cm', 'Box Isi 6', 'Box Isi 12', '1 Kg'],
      units: ['pcs', 'box', 'loyang', 'paket', 'porsi', 'kaleng', 'kg'],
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
    hierarchicalPresets: [
      {
        categoryName: 'Sewa Mobil Lepas Kunci',
        aliases: ['sewa mobil'],
        types: [
          {
            name: 'MPV 7-Seater & City Car Matic',
            brands: ['Toyota Avanza', 'Toyota Innova Zenix', 'Honda Brio', 'Mitsubishi Xpander'],
            sizes: ['12 Jam', '24 Jam / Harian', 'Mingguan'],
            units: ['hari', 'paket', 'unit'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Sewa Mobil + Sopir',
        aliases: ['charter mobil'],
        types: [
          {
            name: 'Sewa Mobil + Driver + BBM',
            brands: ['Toyota Innova', 'Toyota Hiace', 'Alphard'],
            sizes: ['12 Jam (Dalam Kota)', 'Full Day Luar Kota'],
            units: ['hari', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Sewa Motor Harian',
        aliases: ['sewa motor'],
        types: [
          {
            name: 'Motor Matic 110cc - 160cc',
            brands: ['Honda Scoopy', 'Honda Vario 125', 'Honda PCX 160', 'Yamaha NMAX'],
            sizes: ['24 Jam / Harian', 'Mingguan'],
            units: ['hari', 'unit'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Biaya Tambahan (Overtime/BBM)',
        aliases: ['layanan tambahan'],
        types: [
          {
            name: 'Antar-Jemput Bandara, Overtime & Baby Seat',
            brands: ['Standar', 'VIP'],
            sizes: ['Per Jam', 'Per Trip'],
            units: ['jam', 'paket', 'unit'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['MPV 7-Seater & City Car Matic', 'Sewa Mobil + Driver + BBM', 'Motor Matic 110cc - 160cc', 'Antar-Jemput Bandara, Overtime & Baby Seat'],
      brands: ['Toyota Avanza', 'Toyota Innova Zenix', 'Honda PCX 160', 'Yamaha NMAX'],
      sizes: ['12 Jam', '24 Jam / Harian', 'Mingguan'],
      units: ['hari', 'jam', 'paket', 'unit'],
    },
  },
  SEWA_LAPANGAN: {
    commonCategories: ['Lapangan Badminton', 'Lapangan Futsal', 'Lapangan Padel', 'Minuman & Kantin', 'Shuttlecock & Sewa Alat'],
    globalSizes: [
      { label: '1 Jam', measurementUnit: 'pcs' },
      { label: '2 Jam', measurementUnit: 'pcs' },
      { label: '500 ml', measurementUnit: 'ml' },
      { label: '1 Slop (12 pcs)', measurementUnit: 'pcs' },
    ],
    globalUnits: ['jam', 'sesi', 'paket', 'slop', 'botol', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Lapangan Badminton',
        types: [
          {
            name: 'Booking Court Badminton',
            brands: ['Reguler Siang', 'Prime Time Malam', 'Member Bulanan'],
            sizes: ['1 Jam', '2 Jam', 'Member 4x/Bulan'],
            units: ['jam', 'sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Lapangan Futsal',
        types: [
          {
            name: 'Booking Court Futsal Sintetis/Vinyl',
            brands: ['Reguler Siang', 'Prime Time Malam'],
            sizes: ['1 Jam', '2 Jam'],
            units: ['jam', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Lapangan Padel',
        types: [
          {
            name: 'Booking Court Padel Panoramic',
            brands: ['Off-Peak', 'Prime Time'],
            sizes: ['1 Jam', '2 Jam'],
            units: ['jam', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Minuman & Kantin',
        aliases: ['kantin'],
        types: [
          {
            name: 'Minuman Isotonik & Air Mineral',
            brands: ['Pocari Sweat', 'Isoplus', 'Le Minerale', 'Aqua', 'Hydro Coco'],
            sizes: ['350 ml', '500 ml', '600 ml'],
            units: ['botol', 'pcs', 'dus'],
            allowedMeasurementUnits: ['ml'],
          },
        ],
      },
      {
        categoryName: 'Shuttlecock & Sewa Alat',
        aliases: ['sewa alat & kantin', 'sewa alat'],
        types: [
          {
            name: 'Shuttlecock & Bola Padel/Tenis',
            brands: ['Yonex', 'Li-Ning', 'JP Gold', 'Head Padel'],
            sizes: ['1 Slop (12 pcs)', '1 Tube (3 Bola)'],
            units: ['slop', 'tabung', 'pcs'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Sewa Raket, Grip & Rompi',
            brands: ['Yonex', 'Babolat Padel', 'Standar Arena'],
            sizes: ['Per Sesi', 'All Size'],
            units: ['sesi', 'pcs', 'set'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Booking Court Badminton',
        'Booking Court Futsal Sintetis/Vinyl',
        'Booking Court Padel Panoramic',
        'Minuman Isotonik & Air Mineral',
        'Shuttlecock & Bola Padel/Tenis',
        'Sewa Raket, Grip & Rompi',
      ],
      brands: ['Reguler Siang', 'Prime Time Malam', 'Yonex', 'Babolat Padel', 'Pocari Sweat'],
      sizes: ['1 Jam', '2 Jam', '500 ml', '1 Slop (12 pcs)'],
      units: ['jam', 'sesi', 'paket', 'slop', 'botol', 'pcs'],
    },
  },
  BIMBEL_KURSUS_GYM: {
    commonCategories: ['Program Bimbel & Kursus', 'Membership Gym / Studio', 'Daycare Anak', 'Modul & Perlengkapan'],
    globalSizes: [
      { label: 'Bulanan', measurementUnit: 'pcs' },
      { label: 'Per 8 Sesi', measurementUnit: 'pcs' },
      { label: 'Harian / Visit', measurementUnit: 'pcs' },
    ],
    globalUnits: ['bulan', 'sesi', 'paket', 'visit', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Program Bimbel & Kursus',
        aliases: ['spp & paket kursus', 'bimbel'],
        types: [
          {
            name: 'SPP Bimbel SD/SMP/SMA & UTBK',
            brands: ['Reguler 2x/Minggu', 'Intensif 3x/Minggu', 'Privat 1-on-1'],
            sizes: ['Bulanan', 'Per Semester'],
            units: ['bulan', 'paket', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Kursus Bahasa Inggris, Coding & Musik',
            brands: ['Level Basic', 'Level Intermediate', 'Privat'],
            sizes: ['Per 8 Sesi', 'Bulanan'],
            units: ['bulan', 'sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Membership Gym / Studio',
        aliases: ['gym & pilates', 'membership'],
        types: [
          {
            name: 'Membership Gym, Pilates & Zumba',
            brands: ['All-Access', 'Personal Trainer', 'Harian / Visit'],
            sizes: ['Harian / Visit', 'Bulanan', 'Paket 3 Bulan'],
            units: ['bulan', 'visit', 'sesi', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Daycare Anak',
        types: [
          {
            name: 'Penitipan Anak Full-Day / Half-Day',
            brands: ['Full-Day (07:30-17:00)', 'Half-Day', 'Harian'],
            sizes: ['Bulanan', 'Harian / Visit'],
            units: ['bulan', 'hari', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Modul & Perlengkapan',
        types: [
          {
            name: 'Buku Modul, Seragam & Matras Yoga',
            brands: ['Modul Akademi', 'Official Merch'],
            sizes: ['1 Buku', '1 Set', 'All Size'],
            units: ['pcs', 'set', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'SPP Bimbel SD/SMP/SMA & UTBK',
        'Kursus Bahasa Inggris, Coding & Musik',
        'Membership Gym, Pilates & Zumba',
        'Penitipan Anak Full-Day / Half-Day',
        'Buku Modul, Seragam & Matras Yoga',
      ],
      brands: ['Reguler 2x/Minggu', 'Intensif 3x/Minggu', 'All-Access', 'Full-Day (07:30-17:00)'],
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
    hierarchicalPresets: [
      {
        categoryName: 'Sewa Kamar & Villa',
        aliases: ['villa private pool', 'kamar homestay'],
        types: [
          {
            name: 'Private Pool Villa & Deluxe Room',
            brands: ['Direct Booking', 'Airbnb', 'Traveloka', 'Tiket.com'],
            sizes: ['Per Malam', 'Weekend Rate'],
            units: ['malam', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Sewa Slot Jam / Transit',
        types: [
          {
            name: 'Transit / Day-Use Room',
            brands: ['Direct Booking'],
            sizes: ['Slot 3 Jam', 'Slot 6 Jam'],
            units: ['slot', 'paket'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Extra Bed & Sarapan',
        types: [
          {
            name: 'Extra Bed, Floating Breakfast & BBQ',
            brands: ['Standar', 'Honeymoon Decor'],
            sizes: ['Per Orang', 'Per Malam', 'Paket 2 Orang'],
            units: ['paket', 'malam', 'pcs'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Layanan Tamu',
        types: [
          {
            name: 'Airport Transfer, Sewa Motor & Laundry',
            brands: ['Partner Villa'],
            sizes: ['Per Trip', 'Per Hari'],
            units: ['paket', 'hari', 'pcs'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Private Pool Villa & Deluxe Room', 'Transit / Day-Use Room', 'Extra Bed, Floating Breakfast & BBQ', 'Airport Transfer, Sewa Motor & Laundry'],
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
    hierarchicalPresets: [
      {
        categoryName: 'Sewa Garasi Bulanan',
        aliases: ['slot garasi mobil'],
        types: [
          {
            name: 'Slot Mobil Indoor / Kanopi',
            brands: ['Bulanan', 'Tahunan'],
            sizes: ['Indoor Tertutup', 'Kanopi'],
            units: ['bulan', 'slot'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Parkir Harian / Mingguan',
        types: [
          {
            name: 'Titip Mobil / Motor Harian',
            brands: ['Harian', 'Mingguan'],
            sizes: ['Indoor Tertutup', 'Kanopi'],
            units: ['hari', 'paket', 'slot'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Layanan Tambahan',
        types: [
          {
            name: 'Cuci Mobil Bulanan & Cover Mobil',
            brands: ['Standar'],
            sizes: ['Bulanan', 'Per Sesi'],
            units: ['bulan', 'paket', 'sesi'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: ['Slot Mobil Indoor / Kanopi', 'Titip Mobil / Motor Harian', 'Cuci Mobil Bulanan & Cover Mobil'],
      brands: ['Bulanan', 'Harian', 'Mingguan'],
      sizes: ['Indoor Tertutup', 'Kanopi'],
      units: ['bulan', 'hari', 'slot', 'paket'],
    },
  },
  TOKO_BUAH_SAYUR: {
    commonCategories: [
      'Buah Lokal & Musiman',
      'Buah Impor & Premium',
      'Sayuran Hijau & Daun',
      'Umbi, Cabai & Bumbu Dapur',
      'Paket Sayur & Parcel Buah',
    ],
    globalSizes: [
      { label: '250 gram', measurementUnit: 'gram' },
      { label: '500 gram', measurementUnit: 'gram' },
      { label: '1 kg', measurementUnit: 'kg' },
      { label: '1 ikat', measurementUnit: 'pcs' },
      { label: '1 pack', measurementUnit: 'pcs' },
      { label: '1 parcel', measurementUnit: 'pcs' },
    ],
    globalUnits: ['kg', 'ons', 'ikat', 'bungkus', 'buah', 'sisir', 'pack', 'parcel', 'keranjang'],
    hierarchicalPresets: [
      {
        categoryName: 'Buah Lokal & Musiman',
        types: [
          {
            name: 'Buah Segar Timbang (Mangga/Jeruk/Salak/Pepaya)',
            brands: ['Lokal Pilihan', 'Grade A', 'Grade B', 'Organik'],
            sizes: ['250 gram', '500 gram', '1 kg', '1 sisir', '1 buah'],
            units: ['kg', 'ons', 'buah', 'sisir', 'keranjang'],
            allowedMeasurementUnits: ['kg', 'gram', 'pcs'],
          },
          {
            name: 'Buah Potong & Siap Santap',
            brands: ['Segar Harian'],
            sizes: ['Cup 250g', 'Mika 500g', 'Box 1 kg'],
            units: ['cup', 'mika', 'box', 'pack'],
            allowedMeasurementUnits: ['gram', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Buah Impor & Premium',
        types: [
          {
            name: 'Apel, Anggur, Pear & Jeruk Impor',
            brands: ['Fuji Premium', 'Red Globe', 'Autumn Crisp', 'Sunkist', 'Impor Pilihan'],
            sizes: ['250 gram', '500 gram', '1 kg', '1 pack', '1 dus'],
            units: ['kg', 'pack', 'box', 'dus'],
            allowedMeasurementUnits: ['kg', 'gram', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Sayuran Hijau & Daun',
        types: [
          {
            name: 'Sayur Ikat (Bayam/Kangkung/Sawi/Selada)',
            brands: ['Segar Kebun', 'Hidroponik', 'Organik'],
            sizes: ['1 ikat', '250 gram', '500 gram', '1 pack'],
            units: ['ikat', 'kg', 'pack', 'bungkus'],
            allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Umbi, Cabai & Bumbu Dapur',
        types: [
          {
            name: 'Bawang, Cabai, Kentang, Wortel & Tomat',
            brands: ['Lokal Segar', 'Super', 'Curah'],
            sizes: ['1 ons', '250 gram', '500 gram', '1 kg', '1 bungkus'],
            units: ['kg', 'ons', 'bungkus', 'pack'],
            allowedMeasurementUnits: ['kg', 'gram', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Paket Sayur & Parcel Buah',
        types: [
          {
            name: 'Paket Sayur Siap Masak (Sop/Asem/Lodeh)',
            brands: ['Racikan Toko'],
            sizes: ['1 paket', 'Porsi Keluarga'],
            units: ['paket', 'bungkus'],
            allowedMeasurementUnits: ['pcs'],
          },
          {
            name: 'Parcel & Keranjang Buah Hadiah',
            brands: ['Standar', 'Eksklusif', 'Custom'],
            sizes: ['Kecil', 'Sedang', 'Besar'],
            units: ['parcel', 'keranjang', 'box'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Buah Segar Timbang (Mangga/Jeruk/Salak/Pepaya)',
        'Apel, Anggur, Pear & Jeruk Impor',
        'Sayur Ikat (Bayam/Kangkung/Sawi/Selada)',
        'Bawang, Cabai, Kentang, Wortel & Tomat',
        'Paket Sayur Siap Masak (Sop/Asem/Lodeh)',
        'Parcel & Keranjang Buah Hadiah',
      ],
      brands: ['Lokal Pilihan', 'Segar Kebun', 'Hidroponik', 'Organik', 'Grade A', 'Impor Pilihan'],
      sizes: ['250 gram', '500 gram', '1 kg', '1 ikat', '1 pack', 'Sedang', 'Besar'],
      units: ['kg', 'ons', 'ikat', 'bungkus', 'buah', 'sisir', 'pack', 'parcel', 'keranjang'],
    },
  },
  TOKO_DUPA_SEMBAHYANG: {
    commonCategories: [
      'Dupa & Hio Aromaterapi',
      'Canang, Banten & Bunga Sembahyang',
      'Alat & Wadah Persembahyangan',
      'Kain, Lilin, Minyak & Kertas Altar',
      'Paket Hari Raya & Upacara',
    ],
    globalSizes: [
      { label: 'Isi 35 stik', measurementUnit: 'pcs' },
      { label: '500 gram', measurementUnit: 'gram' },
      { label: '800 gram', measurementUnit: 'gram' },
      { label: '1 kg', measurementUnit: 'kg' },
      { label: 'Sedang', measurementUnit: 'pcs' },
      { label: '1 paket', measurementUnit: 'pcs' },
    ],
    globalUnits: ['bungkus', 'ikat', 'pack', 'kg', 'buah', 'kotak', 'set', 'paket', 'bal'],
    hierarchicalPresets: [
      {
        categoryName: 'Dupa & Hio Aromaterapi',
        types: [
          {
            name: 'Dupa Stik Lokal & Herbal (Cendana/Gaharu/Melati)',
            brands: ['Saraswati', 'Maharaja', 'Sri Kresna', 'Layana', 'Pengrajin Lokal'],
            sizes: ['Isi 35 stik', 'Isi 100 stik', '500 gram', '800 gram', '1 kg'],
            units: ['bungkus', 'pack', 'kg', 'ikat', 'bal'],
            allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
          },
          {
            name: 'Dupa Kerucut / Cone & Hio Besar Altar',
            brands: ['Cendana Asli', 'Gaharu Premium', 'Pengrajin Lokal'],
            sizes: ['Isi 30 cone', 'Isi 50 cone', '3 batang besar', '1 kotak'],
            units: ['kotak', 'pack', 'batang', 'set'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Canang, Banten & Bunga Sembahyang',
        types: [
          {
            name: 'Canang Sari, Pejati, Kwangen & Bunga Tabur',
            brands: ['Segar Harian', 'Pesanan Hari Raya'],
            sizes: ['1 bungkus', 'Isi 10 pcs', 'Isi 25 pcs', '1 paket pejati'],
            units: ['bungkus', 'ikat', 'paket', 'pcs'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Alat & Wadah Persembahyangan',
        types: [
          {
            name: 'Bokor, Keben, Sokasi, Sangku & Tempat Dupa',
            brands: ['Anyaman Bambu', 'Kuningan', 'Perak/Alpaka', 'Keramik', 'Fiberglass'],
            sizes: ['Kecil', 'Sedang', 'Besar', 'Jumbo'],
            units: ['buah', 'set', 'pasang'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
      {
        categoryName: 'Kain, Lilin, Minyak & Kertas Altar',
        types: [
          {
            name: 'Kain Poleng / Wastra, Lilin Altar, Minyak Cendana & Kertas Sembahyang',
            brands: ['Tenun Lokal', 'Aromaterapi Asli', 'Tradisional'],
            sizes: ['1 meter', '1 lembar', 'Botol 30ml', '1 pack'],
            units: ['lembar', 'botol', 'pack', 'ikat', 'pasang'],
            allowedMeasurementUnits: ['ml', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Paket Hari Raya & Upacara',
        types: [
          {
            name: 'Paket Purnama, Tilem, Galungan & Sembahyang Lengkap',
            brands: ['Paket Hemat', 'Paket Lengkap'],
            sizes: ['Paket Kecil', 'Paket Standar', 'Paket Keluarga'],
            units: ['paket', 'set'],
            allowedMeasurementUnits: ['pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Dupa Stik Lokal & Herbal (Cendana/Gaharu/Melati)',
        'Dupa Kerucut / Cone & Hio Besar Altar',
        'Canang Sari, Pejati, Kwangen & Bunga Tabur',
        'Bokor, Keben, Sokasi, Sangku & Tempat Dupa',
        'Kain Poleng / Wastra, Lilin Altar, Minyak Cendana & Kertas Sembahyang',
        'Paket Purnama, Tilem, Galungan & Sembahyang Lengkap',
      ],
      brands: ['Pengrajin Lokal', 'Cendana Asli', 'Gaharu Premium', 'Segar Harian', 'Paket Hemat'],
      sizes: ['Isi 35 stik', '500 gram', '1 kg', 'Kecil', 'Sedang', 'Besar', '1 paket'],
      units: ['bungkus', 'ikat', 'pack', 'kg', 'buah', 'kotak', 'set', 'paket', 'bal'],
    },
  },
  TOKO_FROZEN_FOOD: {
    commonCategories: [
      'Nugget & Sosis Pabrikan',
      'Saos, Bumbu & Mayones',
      'Dimsum & Camilan Repack',
      'Daging, Seafood & Bakso Curah',
      'Kentang, Roti & Es Krim Beku',
    ],
    globalSizes: [
      { label: '250 gram', measurementUnit: 'gram' },
      { label: '450 gram', measurementUnit: 'gram' },
      { label: '500 gram', measurementUnit: 'gram' },
      { label: '1 kg', measurementUnit: 'kg' },
      { label: 'Isi 10 pcs', measurementUnit: 'pcs' },
      { label: '1 pouch', measurementUnit: 'pcs' },
    ],
    globalUnits: ['pack', 'pouch', 'bungkus', 'kg', 'gram', 'box', 'dus', 'karton', 'pcs'],
    hierarchicalPresets: [
      {
        categoryName: 'Nugget & Sosis Pabrikan',
        types: [
          {
            name: 'Chicken Nugget, Sosis, Kornet & Karage (Ber-Barcode Pabrik)',
            brands: ['Kanzler', 'Fiesta', 'So Good', 'Champ', 'Belfoods', 'Kimbo'],
            sizes: ['250 gram', '450 gram', '500 gram', '1 kg'],
            units: ['pack', 'bungkus', 'dus', 'karton'],
            allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
          },
        ],
      },
      {
        categoryName: 'Saos, Bumbu & Mayones',
        types: [
          {
            name: 'Saos Sambal, Saos Tomat, Mayones & Bumbu Marinasi (Ber-Barcode)',
            brands: ['ABC', 'Indofood', 'Del Monte', 'Maestro', 'McLewis', 'Kewpie'],
            sizes: ['200 gram', '500 gram', '1 kg', 'Botol 335ml'],
            units: ['pouch', 'botol', 'pack', 'dus'],
            allowedMeasurementUnits: ['gram', 'kg', 'ml'],
          },
        ],
      },
      {
        categoryName: 'Dimsum & Camilan Repack',
        types: [
          {
            name: 'Dimsum Homemade, Siomay, Gyoza, Kebab & Cireng (Repack / Tanpa Barcode)',
            brands: ['Homemade Toko', 'UMKM Lokal', 'Repack Kemasan'],
            sizes: ['Isi 10 pcs', 'Isi 20 pcs', 'Isi 50 pcs', '500 gram', '1 kg'],
            units: ['pack', 'box', 'mika', 'bungkus'],
            allowedMeasurementUnits: ['pcs', 'gram', 'kg'],
          },
        ],
      },
      {
        categoryName: 'Daging, Seafood & Bakso Curah',
        types: [
          {
            name: 'Daging Slice Shortplate, Ayam Fillet, Ikan Dori & Bakso Curah (Timbang / Repack)',
            brands: ['US Beef', 'Australian Beef', 'Lokal Segar', 'Repack Toko'],
            sizes: ['250 gram', '500 gram', '1 kg'],
            units: ['kg', 'pack', 'bungkus', 'ons'],
            allowedMeasurementUnits: ['gram', 'kg'],
          },
        ],
      },
      {
        categoryName: 'Kentang, Roti & Es Krim Beku',
        types: [
          {
            name: 'French Fries Shoestring, Roti Maryam, Tortilla & Es Krim',
            brands: ['Aviko', 'MyDibel', 'Aice', 'Campina', 'Homemade'],
            sizes: ['500 gram', '1 kg', '2 kg', 'Isi 5 pcs'],
            units: ['pack', 'bungkus', 'box', 'pcs'],
            allowedMeasurementUnits: ['gram', 'kg', 'pcs'],
          },
        ],
      },
    ],
    defaultTaxonomy: {
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: [
        'Chicken Nugget, Sosis, Kornet & Karage (Ber-Barcode Pabrik)',
        'Saos Sambal, Saos Tomat, Mayones & Bumbu Marinasi (Ber-Barcode)',
        'Dimsum Homemade, Siomay, Gyoza, Kebab & Cireng (Repack / Tanpa Barcode)',
        'Daging Slice Shortplate, Ayam Fillet, Ikan Dori & Bakso Curah (Timbang / Repack)',
        'French Fries Shoestring, Roti Maryam, Tortilla & Es Krim',
      ],
      brands: ['Kanzler', 'Fiesta', 'Champ', 'ABC', 'Maestro', 'Homemade Toko', 'Repack Toko'],
      sizes: ['250 gram', '450 gram', '500 gram', '1 kg', 'Isi 10 pcs', 'Isi 20 pcs'],
      units: ['pack', 'pouch', 'bungkus', 'kg', 'box', 'dus', 'karton'],
    },
  },
};

export const RETAIL_PRESET_AUTO_HYDRATE_VERTICALS: ReadonlySet<BusinessVertical> = new Set([
  'WARUNG_SEMBAKO',
  'TOKO_RETAIL',
  'TOKO_FASHION',
  'TOKO_BANGUNAN',
  'TOKO_BUAH_SAYUR',
  'TOKO_DUPA_SEMBAHYANG',
  'TOKO_FROZEN_FOOD',
  'PET_SHOP',
  'KEDAI_MAKAN',
  'RESTORAN',
  'BAKERY_CATERING',
  'MANUFAKTUR_KECIL',
  'PETERNAKAN_PERTANIAN',
  'LAUNDRY',
  'CUCI_KENDARAAN',
  'BARBERSHOP',
  'SALON_KECANTIKAN',
  'SPA_WELLNESS',
  'BARBERSHOP_SALON',
  'SEWA_LAPANGAN',
  'BIMBEL_KURSUS_GYM',
  'FREELANCE',
  'KOST_KONTRAKAN',
  'RENTAL_KENDARAAN',
  'HOMESTAY_VILLA',
  'SEWA_GARASI',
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
  const vrItems = taxonomy.variantItems ?? [];
  const szItems = taxonomy.sizeItems ?? [];
  const unItems = taxonomy.unitItems ?? [];

  return {
    ...taxonomy,
    productTypeItems: ptItems,
    brandItems: brItems,
    variantItems: vrItems,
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
    variants:
      vrItems.length > 0
        ? mergeUniqueTaxonomyValues([], vrItems.map((i) => i.name))
        : taxonomy.variants ?? [],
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
  variantItems: TaxonomyVariant[];
  sizeItems: TaxonomySize[];
  unitItems: TaxonomyUnit[];
  seqBase: number;
}): number {
  const { group, matchedCat, productTypeItems, brandItems, variantItems, sizeItems, unitItems } = params;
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
        brandVariants: typeDef.brandVariants ? { ...typeDef.brandVariants } : undefined,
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
      if (typeDef.brandVariants && !existingType.brandVariants) {
        existingType.brandVariants = { ...typeDef.brandVariants };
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

    const baseVariantSet = new Set((typeDef.variants ?? []).map((v) => v.trim().toLowerCase()));
    const brandVariantMap = new Map<string, string[]>();
    if (typeDef.brandVariants) {
      for (const [bName, vList] of Object.entries(typeDef.brandVariants)) {
        for (const vr of vList) {
          const k = vr.trim().toLowerCase();
          if (baseVariantSet.has(k)) continue;
          const list = brandVariantMap.get(k) ?? [];
          if (!list.includes(bName)) list.push(bName);
          brandVariantMap.set(k, list);
        }
      }
    }

    const allVariantNames = mergeUniqueTaxonomyValues(
      typeDef.variants ?? [],
      Object.values(typeDef.brandVariants ?? {}).flatMap((vList) => vList)
    );
    for (const vrName of allVariantNames) {
      const key = vrName.trim().toLowerCase();
      const brandNamesForVariant = brandVariantMap.get(key);
      const existingVr = variantItems.find(
        (v) =>
          v.categoryId === matchedCat.id &&
          v.productTypeId === typeId &&
          v.name.trim().toLowerCase() === key
      );
      if (!existingVr) {
        variantItems.push({
          id: `vr-${typeId}-${seq++}`,
          categoryId: matchedCat.id,
          productTypeId: typeId,
          name: vrName,
          brandNames:
            brandNamesForVariant && brandNamesForVariant.length > 0
              ? brandNamesForVariant
              : undefined,
        });
      } else {
        existingVr.brandNames =
          brandNamesForVariant && brandNamesForVariant.length > 0
            ? brandNamesForVariant
            : undefined;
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
  const variantItems: TaxonomyVariant[] = [];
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
      variantItems,
      sizeItems,
      unitItems,
      seqBase: seq,
    });
  }

  return syncFlatArraysFromItems({
    presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
    productTypes: [...preset.defaultTaxonomy.productTypes],
    brands: [...preset.defaultTaxonomy.brands],
    variants: [...(preset.defaultTaxonomy.variants ?? [])],
    sizes: [...preset.defaultTaxonomy.sizes],
    units: [...preset.defaultTaxonomy.units],
    productTypeItems,
    brandItems,
    variantItems,
    sizeItems,
    unitItems,
  });
}

/**
 * Non-destructively merges hierarchical presets into an existing taxonomy for a given category list,
 * preserving all user-created types, brands, variants, sizes, and units.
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
  const variantItems: TaxonomyVariant[] = (existing.variantItems ?? []).map((i) => ({ ...i }));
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
    productTypeItems.length +
    brandItems.length +
    variantItems.length +
    sizeItems.length +
    unitItems.length +
    100;

  for (const cat of categories) {
    if (typeof cat?.name !== 'string' || !cat.name.trim()) continue;
    const matchedGroup = findMatchingPresetGroup(vertical, cat.name);
    if (!matchedGroup) continue;
    seq = appendPresetGroupRecords({
      group: matchedGroup,
      matchedCat: cat,
      productTypeItems,
      brandItems,
      variantItems,
      sizeItems,
      unitItems,
      seqBase: seq,
    });
  }

  return syncFlatArraysFromItems({
    presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
    productTypes: mergeUniqueTaxonomyValues(existing.productTypes ?? [], preset.defaultTaxonomy.productTypes),
    brands: mergeUniqueTaxonomyValues(existing.brands ?? [], preset.defaultTaxonomy.brands),
    variants: mergeUniqueTaxonomyValues(existing.variants ?? [], preset.defaultTaxonomy.variants ?? []),
    sizes: mergeUniqueTaxonomyValues(existing.sizes ?? [], preset.defaultTaxonomy.sizes),
    units: mergeUniqueTaxonomyValues(existing.units ?? [], preset.defaultTaxonomy.units),
    productTypeItems,
    brandItems,
    variantItems,
    sizeItems,
    unitItems,
  });
}

/**
 * Upgrades an existing or newly loaded retail workspace once (presetVersion < CURRENT_TAXONOMY_PRESET_VERSION)
 * so both legacy and new UMKM accounts get full Indomaret/Alfamart categories & hierarchical specs
 * without overwriting custom items or re-adding items the user deletes later.
 */
export function upgradeWorkspaceRetailPresetsIfNeeded(
  ws: TenantWorkspaceData
): TenantWorkspaceData {
  // Backfill deterministic PLU codes on legacy persisted Toko Buah & Sayur demo workspaces
  // so PLU badges and scale-label barcodes work seamlessly without resetting saved state.
  let baseWs = ws;
  if (
    ws.tenant.vertical === 'TOKO_BUAH_SAYUR' &&
    ws.tenant.accountScope === 'DEMO' &&
    ws.products.some((p) => p.itemType !== 'RAW_MATERIAL' && !p.pluCode)
  ) {
    let pluSeq = 101;
    baseWs = {
      ...ws,
      products: ws.products.map((p) => {
        if (p.itemType === 'RAW_MATERIAL') return p;
        const assignedPlu = p.pluCode?.trim() || String(pluSeq);
        pluSeq += 1;
        return p.pluCode?.trim() ? p : { ...p, pluCode: assignedPlu };
      }),
    };
  }

  const currentVersion = baseWs.taxonomy?.presetVersion ?? 1;
  if (currentVersion >= CURRENT_TAXONOMY_PRESET_VERSION) {
    return baseWs;
  }

  const preset = VERTICAL_TAXONOMY_PRESETS[baseWs.tenant.vertical];
  if (!preset) return baseWs;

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
    ...baseWs,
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
    (ws.taxonomy.variantItems && ws.taxonomy.variantItems.length > 0) ||
    (ws.taxonomy.sizeItems && ws.taxonomy.sizeItems.length > 0) ||
    (ws.taxonomy.unitItems && ws.taxonomy.unitItems.length > 0);

  if (!hasStructured) {
    return syncFlatArraysFromItems({
      ...builtDefault,
      presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
      productTypes: mergeUniqueTaxonomyValues(builtDefault.productTypes, ws.taxonomy.productTypes),
      brands: mergeUniqueTaxonomyValues(builtDefault.brands, ws.taxonomy.brands),
      variants: mergeUniqueTaxonomyValues(builtDefault.variants ?? [], ws.taxonomy.variants ?? []),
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
    variants: ws.taxonomy.variants ?? [],
    sizes: ws.taxonomy.sizes,
    units: ws.taxonomy.units,
    productTypeItems: ws.taxonomy.productTypeItems ?? [],
    brandItems: ws.taxonomy.brandItems ?? [],
    variantItems: ws.taxonomy.variantItems ?? builtDefault.variantItems ?? [],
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

/**
 * Cascading Selector 2B: Varian / Rasa / Seri filtered by Category, Jenis & Merek.
 */
export function getVariantsForSelection(
  taxonomy: CatalogTaxonomy,
  categoryId: string | null | undefined,
  productTypeId: string | null | undefined,
  brandName?: string | null
): TaxonomyVariant[] {
  const items = taxonomy.variantItems ?? [];
  const brandLower = brandName?.trim().toLowerCase() || '';

  const dedupe = (list: TaxonomyVariant[]): TaxonomyVariant[] => {
    const seen = new Set<string>();
    const out: TaxonomyVariant[] = [];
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
      const matchedBrandVariantsEntry =
        brandLower && matchedPt?.brandVariants
          ? Object.entries(matchedPt.brandVariants).find(
              ([bKey]) => bKey.trim().toLowerCase() === brandLower
            )
          : undefined;
      const explicitList = matchedBrandVariantsEntry?.[1];

      let scoped = typeSpecific;
      if (explicitList && explicitList.length > 0) {
        const ordered: TaxonomyVariant[] = [];
        for (const vName of explicitList) {
          const found = typeSpecific.find(
            (i) => i.name.trim().toLowerCase() === vName.trim().toLowerCase()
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

/**
 * Composes automatic product name:
 * - Starts with Merek (Brand) -> Varian -> Ukuran whenever a real Brand is present (e.g. "Kopiko Coffee Candy 5 gram", "Bimoli 2 liter").
 * - Falls back to Jenis (ProductType) -> Varian -> Ukuran for unbranded / Tanpa Merek goods (e.g. "Telur Ayam 1 kg", "Donat & Kue Basah Rp2.000-an").
 */
export function buildSuggestedProductName(parts: {
  productType?: string;
  brand?: string;
  variant?: string;
  sizeLabel?: string;
}): string {
  const cleanBrandRaw = (parts.brand ?? '').trim();
  const cleanBrand =
    cleanBrandRaw && !cleanBrandRaw.toLowerCase().startsWith('tanpa merek')
      ? cleanBrandRaw
      : '';
  const cleanType = (parts.productType ?? '').trim();
  const cleanVariant = (parts.variant ?? '').trim();
  const cleanSize = (parts.sizeLabel ?? '').trim();

  const rawTokens = cleanBrand
    ? [cleanBrand, cleanVariant, cleanSize]
    : [cleanType, cleanVariant, cleanSize];

  const result: string[] = [];
  for (const token of rawTokens.filter(Boolean)) {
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
 * Resolves live product name whenever cascading taxonomy selectors (Jenis, Merek, Varian, Ukuran) change.
 * - While `autoSynced === true`, product name updates automatically from taxonomy choices.
 * - Once the user edits the name manually (`autoSynced === false`), dropdown changes never
 *   overwrite their custom rename unless they explicitly re-sync or clear the name field.
 */
export function resolveAutoFilledProductName(params: {
  currentName: string;
  autoSynced: boolean;
  productType?: string;
  brand?: string;
  variant?: string;
  sizeLabel?: string;
}): {
  nextName: string;
  suggestedName: string;
  wasAutoUpdated: boolean;
} {
  const suggestedName = buildSuggestedProductName({
    productType: params.productType,
    brand: params.brand,
    variant: params.variant,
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
