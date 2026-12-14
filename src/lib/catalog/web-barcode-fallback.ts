/**
 * Zero-AI Multi-Source Barcode Web Fallback Engine (`0 AI Tokens`)
 *
 * Resolution cascade when a scanned numeric barcode (6-14 digits) is not yet in store
 * inventory or the central Master Catalog database:
 *   1. Open*Facts public JSON APIs in parallel:
 *      - Open Food Facts (food, beverages, snacks, cooking ingredients)
 *      - Open Beauty Facts (soap, shampoo, toothpaste, skincare, baby care)
 *      - Open Products Facts (household, cleaning, stationery, general retail)
 *      - Open Pet Food Facts (pet food & pet care)
 *   2. UPCitemdb public trial API (gracefully skipped if rate-limited)
 *   3. Public Web / Google Search HTML parser (0 AI tokens):
 *      - Attempts Google Search HTML first, plus DuckDuckGo HTML & Barcode-List lookup
 *      - Deterministically extracts clean Indonesian product name, brand, quantity & hints
 *        from titles/snippets, filtering generic "not found" / placeholder pages.
 *
 * Security:
 * - Strictly validates numeric EAN/UPC (`/^\d{6,14}$/`) before building fixed allowlisted HTTPS URLs.
 * - No user-supplied URLs (prevents SSRF).
 * - Decodes HTML entities into plain text only (never rendered as raw HTML).
 */

export type RemoteBarcodeLookupSource =
  | 'OPEN_FOOD_FACTS'
  | 'OPEN_BEAUTY_FACTS'
  | 'OPEN_PRODUCTS_FACTS'
  | 'OPEN_PET_FOOD_FACTS'
  | 'UPC_ITEM_DB'
  | 'GOOGLE_WEB_SEARCH'
  | 'NONE';

export interface RemoteBarcodeProductPayload {
  code: string;
  productName: string;
  brands: string;
  quantity: string;
  categoriesTags: string[];
  snippetHint?: string;
}

export interface RemoteBarcodeLookupResult {
  found: boolean;
  barcode: string;
  source: RemoteBarcodeLookupSource;
  product?: RemoteBarcodeProductPayload;
}

export interface WebSearchSnippet {
  title: string;
  snippet: string;
  origin: 'GOOGLE' | 'DUCKDUCKGO' | 'BARCODE_LIST';
}

const REQUEST_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
};

const API_JSON_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'KasirAkunUMKM/1.0 (https://kasirakun.id)',
};

export function decodeHtmlEntities(raw: string): string {
  if (!raw) return '';
  const named: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
    '&bull;': '•',
    '&ndash;': '-',
    '&mdash;': '-',
    '&times;': 'x',
  };
  let text = raw.replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp|bull|ndash|mdash|times);/gi, (m) => {
    return named[m.toLowerCase()] ?? m;
  });
  // Double-encoded entities like &amp;amp;
  text = text.replace(/&amp;/gi, '&');
  text = text.replace(/&#(\d+);/g, (_m, dec) => {
    const code = Number(dec);
    return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
  });
  text = text.replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
  });
  return text.replace(/\s+/g, ' ').trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '));
}

export function extractWebSearchCandidatesFromDdgHtml(html: string): WebSearchSnippet[] {
  if (!html || /anomaly\.js|challenge|bot-check/i.test(html)) return [];
  const results: WebSearchSnippet[] = [];
  const blockMatches = html.matchAll(
    /<div[^>]+class="[^"]*result__body[^"]*"[^>]*>([\s\S]*?)<\/div>\s*(?:<\/div>|<div[^>]+class="[^"]*clear)/gi,
  );

  for (const block of blockMatches) {
    const inner = block[1] || '';
    const titleMatch = inner.match(/class="result__a"[^>]*>([\s\S]*?)<\/a>/i);
    if (!titleMatch) continue;
    const title = stripTags(titleMatch[1]);
    if (!title) continue;
    const snipMatch = inner.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i);
    const snippet = snipMatch ? stripTags(snipMatch[1]) : '';
    results.push({ title, snippet, origin: 'DUCKDUCKGO' });
    if (results.length >= 8) break;
  }

  if (results.length === 0) {
    const titleMatches = html.matchAll(/class="result__a"[^>]*>([\s\S]*?)<\/a>/gi);
    const snippetMatches = Array.from(
      html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi),
    );
    let idx = 0;
    for (const tm of titleMatches) {
      const title = stripTags(tm[1]);
      if (title) {
        const snippet = snippetMatches[idx] ? stripTags(snippetMatches[idx][1]) : '';
        results.push({ title, snippet, origin: 'DUCKDUCKGO' });
      }
      idx += 1;
      if (results.length >= 8) break;
    }
  }

  return results;
}

export function extractWebSearchCandidatesFromGoogleHtml(html: string): WebSearchSnippet[] {
  if (
    !html ||
    html.includes('enablejs') ||
    html.includes('unusual traffic') ||
    html.includes('Please click here if you are not redirected')
  ) {
    return [];
  }

  const results: WebSearchSnippet[] = [];
  const h3Matches = html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi);
  for (const m of h3Matches) {
    const title = stripTags(m[1]);
    if (!title || title.length < 4) continue;
    // Grab small text window after <h3> for snippet hints
    const startIdx = (m.index ?? 0) + m[0].length;
    const windowHtml = html.slice(startIdx, startIdx + 900);
    const snippet = stripTags(windowHtml).slice(0, 260);
    results.push({ title, snippet, origin: 'GOOGLE' });
    if (results.length >= 8) break;
  }
  return results;
}

export function extractWebSearchCandidatesFromBarcodeListHtml(
  html: string,
  barcode: string,
): WebSearchSnippet[] {
  if (!html) return [];
  const descMatch = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
  );
  if (!descMatch) return [];
  const content = decodeHtmlEntities(descMatch[1]);
  const cleaned = content
    .replace(new RegExp(`Barcode\\s*:?\\s*${barcode}\\s*[-–:]?`, 'i'), '')
    .replace(/This code meet the following products?\s*:?/i, '')
    .trim();
  if (!cleaned || /not found|no products|unknown/i.test(cleaned)) {
    return [];
  }
  return [{ title: cleaned, snippet: '', origin: 'BARCODE_LIST' }];
}

const NOISE_TITLE_RE =
  /^(?:ean|upc|gtin|barcode)\s*\d+\s*[-–|]?\s*(?:ean|upc|gtin|barcode|search|lookup|check|not found)?$/i;

const GENERIC_SITE_ONLY_RE =
  /^(?:ean lookup|buycott|upcitemdb|barcodelookup|barcode-list|digit-eyes|open food facts|tokopedia|shopee|blibli|lazada|google search)$/i;

const STORE_SUFFIX_PATTERNS: RegExp[] = [
  /\s*[-–|•]\s*(?:shopee(?:\s+indonesia)?|tokopedia|blibli(?:\.com)?|lazada(?:\s+indonesia|\s+singapore)?|bukalapak|jd\.id|alfagift|klikindomaret|astro|sayurbox|buycott|ean lookup|upcitemdb|barcodelookup|digit-eyes|indotrading|ub baitul makmur|redmed pharmacy online|denusa store).*$/i,
  /\s+by\s+[a-z0-9\s.&'-]+\s*\|\s*lazada.*$/i,
];

const KNOWN_ID_BRANDS = [
  'Frisian Flag',
  'Susu Bendera',
  'Tolak Angin',
  'Indomie',
  'Mie Sedaap',
  'Pop Mie',
  'Kapal Api',
  'Good Day',
  'Torabika',
  'Nescafe',
  'Nescafé',
  'Indocafe',
  'Luwak White Koffie',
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
  'ABC',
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
  'Bodrex',
  'Bodrexin',
  'Promag',
  'Antangin',
  'Betadine',
  'FreshCare',
  'Pepsodent',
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
  'Garnier',
  'Wardah',
  'Shinzui',
  "Shinzu'i",
  'Cussons',
  'My Baby',
  'Zwitsal',
  'Sleek Baby',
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
  'HIT',
  'Whiskas',
  'Royal Canin',
  'Pedigree',
  'Joyko',
  'Kenko',
  'Faber-Castell',
  'Snowman',
  'Staedtler',
  'Standard',
  'PaperOne',
  'Sinar Dunia',
  'SiDU',
  'Paperline',
  'Kiky',
  'Daimaru',
  'UHU',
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
  'Cricket',
  'Tokai',
  'Philips',
  'Hot in Cream',
  'Insto',
  'Cap Lang',
  'Mixagrip',
  'Paramex',
  'Oskadon',
  'Sariwangi',
  'Kara',
  'Segitiga Biru',
  'Ladaku',
  'Sajiku',
  'Paseo',
];

function cleanCandidateTitle(rawTitle: string, barcode: string): string {
  let s = decodeHtmlEntities(rawTitle);
  // Strip known web wrapper prefixes
  s = s.replace(/^digit-eyes\s+upc\s+data\s*:\s*/i, '');
  s = s.replace(/^(?:jual|beli|buy|harga|promo|murah|ready|original|new)\s+/i, '');
  s = s.replace(/^(?:mega swalayan|indomaret|alfamart|klikindomaret)\s*[-–:]\s*/i, '');

  for (const pat of STORE_SUFFIX_PATTERNS) {
    s = s.replace(pat, '').trim();
  }

  // Strip the barcode number itself if attached with separator or parentheses
  if (barcode) {
    const esc = barcode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s
      .replace(new RegExp(`\\(\\s*${esc}\\s*\\)`, 'g'), ' ')
      .replace(new RegExp(`[•|–\\-:]?\\s*\\b${esc}\\b\\s*[•|–\\-:]?`, 'g'), ' ');
  }

  // Strip wholesale pack multipliers at tail like "X 48", "1 box @20", etc. while keeping size
  s = s
    .replace(/\s+x\s*\d+\s*$/i, '')
    .replace(/\s+by\s+[a-z0-9\s.&'-]+$/i, '')
    .replace(/^[-–|•:\s]+|[-–|•:\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return s;
}

function extractQuantityFromText(text: string): string {
  if (!text) return '';
  const match = text.match(
    /(\d+(?:[.,]\d+)?)\s*(ml|liter|lt|l|gram|gr|g|kg|oz|mg|kaplet|kapsul|tablet|sachet|pcs|lembar|strip)\b/i,
  );
  if (!match) return '';
  const num = match[1].replace(',', '.');
  const rawU = match[2].toLowerCase();
  if (rawU === 'g' || rawU === 'gr' || rawU === 'gram') return `${num} gram`;
  if (rawU === 'l' || rawU === 'lt' || rawU === 'liter') return `${num} liter`;
  if (rawU === 'ml') return `${num} ml`;
  if (rawU === 'kg') return `${num} kg`;
  return `${num} ${rawU}`;
}

function extractBrandFromText(title: string, snippet: string): string {
  const combined = `${title} ${snippet}`;
  // 1. Check explicit metadata field in Indonesian retail snippets ("Merek: FRISIAN FLAG")
  const explicitMatch = snippet.match(/(?:Merek|Brand|Merk)\s*:\s*([^,\n|•]+)/i);
  if (explicitMatch) {
    const b = explicitMatch[1].split(/\s+[-–—]\s+/)[0].trim();
    if (b && b.length <= 40 && !/tidak ada|none|null|umum/i.test(b)) {
      return b;
    }
  }
  // 2. Match known Indonesian retail brands
  const lowerCombined = combined.toLowerCase();
  for (const brand of KNOWN_ID_BRANDS) {
    const escaped = brand.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lowerCombined)) {
      return brand;
    }
  }
  return '';
}

function scoreSnippetQuality(title: string, snippet: string, barcode: string): number {
  const cleaned = cleanCandidateTitle(title, barcode);
  if (!cleaned || cleaned.length < 4) return -100;
  if (NOISE_TITLE_RE.test(cleaned) || GENERIC_SITE_ONLY_RE.test(cleaned)) return -100;
  if (/not found|no match|tidak ditemukan|error 404|captcha|verify you are/i.test(cleaned)) {
    return -100;
  }

  let score = 0;
  if (snippet.includes(barcode) || title.includes(barcode)) score += 30;
  if (extractBrandFromText(cleaned, snippet)) score += 25;
  if (extractQuantityFromText(`${cleaned} ${snippet}`)) score += 20;
  if (/merek:|sku:|kategori:|harga:|rupiah|rp\s*\d/i.test(snippet)) score += 15;
  if (/\b(?:susu|kopi|teh|mie|sambal|kecap|sabun|shampo|deterjen|tablet|kaplet|obat|biskuit|permen|air mineral|minyak|gula|tepung|snack|kacang)\b/i.test(cleaned)) {
    score += 15;
  }
  // Prefer crisp product names over super long SEO articles
  if (cleaned.length >= 6 && cleaned.length <= 75) score += 10;
  if (cleaned.length > 110) score -= 15;
  // Penalize non-Latin/garbled fallback if cleaner Latin title exists
  if (/[^\x00-\x7F\u00C0-\u024F]/.test(cleaned)) score -= 25;
  return score;
}

export function parseWebSnippetsToProduct(
  barcode: string,
  snippets: WebSearchSnippet[],
): RemoteBarcodeProductPayload | null {
  if (!snippets.length) return null;

  let best: { snippetObj: WebSearchSnippet; cleanedTitle: string; score: number } | null = null;
  for (const s of snippets) {
    const cleanedTitle = cleanCandidateTitle(s.title, barcode);
    const score = scoreSnippetQuality(s.title, s.snippet, barcode);
    if (score < 10) continue;
    if (!best || score > best.score) {
      best = { snippetObj: s, cleanedTitle, score };
    }
  }

  if (!best) return null;

  const { cleanedTitle, snippetObj } = best;
  const brand = extractBrandFromText(cleanedTitle, snippetObj.snippet);
  const quantity =
    extractQuantityFromText(cleanedTitle) || extractQuantityFromText(snippetObj.snippet);

  return {
    code: barcode,
    productName: cleanedTitle,
    brands: brand,
    quantity,
    categoriesTags: [],
    snippetHint: snippetObj.snippet.slice(0, 200),
  };
}

async function queryOpenFactsInstance(
  baseUrl: string,
  source: Exclude<
    RemoteBarcodeLookupSource,
    'UPC_ITEM_DB' | 'GOOGLE_WEB_SEARCH' | 'NONE'
  >,
  barcode: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<RemoteBarcodeLookupResult | null> {
  try {
    const apiUrl = `${baseUrl}/api/v2/product/${encodeURIComponent(
      barcode,
    )}.json?fields=code,product_name,product_name_id,brands,quantity,categories_tags`;
    const resp = await fetchImpl(apiUrl, {
      method: 'GET',
      headers: API_JSON_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      status?: number;
      product?: {
        code?: string;
        product_name?: string;
        product_name_id?: string;
        brands?: string;
        quantity?: string;
        categories_tags?: string[];
      };
    };
    const productName = String(
      json?.product?.product_name_id || json?.product?.product_name || '',
    ).trim();
    if (json?.status !== 1 || !productName) return null;
    return {
      found: true,
      barcode,
      source,
      product: {
        code: String(json.product?.code || barcode),
        productName,
        brands: String(json.product?.brands || '').trim(),
        quantity: String(json.product?.quantity || '').trim(),
        categoriesTags: Array.isArray(json.product?.categories_tags)
          ? json.product!.categories_tags.slice(0, 12).map(String)
          : [],
      },
    };
  } catch {
    return null;
  }
}

async function queryUpcItemDbTrial(
  barcode: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<RemoteBarcodeLookupResult | null> {
  try {
    const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`;
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: API_JSON_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      items?: Array<{
        title?: string;
        brand?: string;
        size?: string;
        weight?: string;
        category?: string;
      }>;
    };
    const item = Array.isArray(json?.items) ? json.items[0] : undefined;
    const title = String(item?.title || '').trim();
    if (!title) return null;
    const qty = String(item?.size || item?.weight || extractQuantityFromText(title) || '').trim();
    return {
      found: true,
      barcode,
      source: 'UPC_ITEM_DB',
      product: {
        code: barcode,
        productName: cleanCandidateTitle(title, barcode) || title,
        brands: String(item?.brand || '').trim(),
        quantity: qty,
        categoriesTags: item?.category ? [String(item.category)] : [],
      },
    };
  } catch {
    return null;
  }
}

async function queryPublicWebSearch(
  barcode: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<RemoteBarcodeLookupResult | null> {
  const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(`"${barcode}"`)}&hl=id&gl=id`;
  const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(barcode)}`;

  const [googleRes, ddgRes] = await Promise.all([
    fetchImpl(googleUrl, {
      method: 'GET',
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(() => null),
    fetchImpl(ddgUrl, {
      method: 'GET',
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(() => null),
  ]);

  const candidates: WebSearchSnippet[] = [];

  if (googleRes && googleRes.ok) {
    try {
      const html = await googleRes.text();
      candidates.push(...extractWebSearchCandidatesFromGoogleHtml(html));
    } catch {
      // ignore read failure
    }
  }

  if (ddgRes && ddgRes.ok) {
    try {
      const html = await ddgRes.text();
      candidates.push(...extractWebSearchCandidatesFromDdgHtml(html));
    } catch {
      // ignore read failure
    }
  }

  // Last zero-AI fallback: Barcode-List HTML index if Google & DDG both returned nothing
  if (candidates.length === 0) {
    try {
      const blUrl = `https://barcode-list.com/barcode/EN/barcode-${encodeURIComponent(barcode)}/Search.htm`;
      const blRes = await fetchImpl(blUrl, {
        method: 'GET',
        headers: REQUEST_HEADERS,
        signal: AbortSignal.timeout(Math.min(timeoutMs, 3000)),
      });
      if (blRes.ok) {
        const html = await blRes.text();
        candidates.push(...extractWebSearchCandidatesFromBarcodeListHtml(html, barcode));
      }
    } catch {
      // ignore
    }
  }

  const parsed = parseWebSnippetsToProduct(barcode, candidates);
  if (!parsed) return null;

  return {
    found: true,
    barcode,
    source: 'GOOGLE_WEB_SEARCH',
    product: parsed,
  };
}

export async function resolveBarcodeFromWebFallback(
  rawBarcode: string,
  opts?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<RemoteBarcodeLookupResult> {
  const barcode = String(rawBarcode || '').trim();
  if (!/^\d{6,14}$/.test(barcode)) {
    return { found: false, barcode, source: 'NONE' };
  }

  const fetchImpl = opts?.fetchImpl ?? fetch;
  const timeoutMs = opts?.timeoutMs ?? 3500;

  // Step 1: Query all 4 Open*Facts registries in parallel (Food, Beauty, Products, PetFood)
  const openFactsResults = await Promise.all([
    queryOpenFactsInstance(
      'https://world.openfoodfacts.org',
      'OPEN_FOOD_FACTS',
      barcode,
      fetchImpl,
      timeoutMs,
    ),
    queryOpenFactsInstance(
      'https://world.openbeautyfacts.org',
      'OPEN_BEAUTY_FACTS',
      barcode,
      fetchImpl,
      timeoutMs,
    ),
    queryOpenFactsInstance(
      'https://world.openproductsfacts.org',
      'OPEN_PRODUCTS_FACTS',
      barcode,
      fetchImpl,
      timeoutMs,
    ),
    queryOpenFactsInstance(
      'https://world.openpetfoodfacts.org',
      'OPEN_PET_FOOD_FACTS',
      barcode,
      fetchImpl,
      timeoutMs,
    ),
  ]);

  const firstOpenFactsHit = openFactsResults.find((r) => Boolean(r?.found));
  if (firstOpenFactsHit) {
    return firstOpenFactsHit;
  }

  // Step 2: Free UPCitemdb Trial API
  const upcHit = await queryUpcItemDbTrial(barcode, fetchImpl, Math.min(timeoutMs, 2800));
  if (upcHit) {
    return upcHit;
  }

  // Step 3: Zero-AI Google / DuckDuckGo Web Search fallback
  const webHit = await queryPublicWebSearch(barcode, fetchImpl, Math.max(timeoutMs, 4000));
  if (webHit) {
    return webHit;
  }

  return { found: false, barcode, source: 'NONE' };
}
