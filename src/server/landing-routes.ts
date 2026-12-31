/**
 * KasirAkun UMKM — Express API Routes & Subdomain-Ready Middleware
 * for Add-On Landing Page Usaha per UMKM (+Rp25.000/bln) & Master Admin Free Customization.
 *
 * Security Guarantees:
 * - Zero sensitive leaks on public `/api/public/toko/:slug` (no NPWP, NITKU, HPP/costPriceAvg, passwords, or internal tokens).
 * - Strict BOLA verification via `assertTenantAccess(session, tenantId, rec.scope)` on every user endpoint.
 * - Strict `session.role === 'MASTER_ADMIN'` enforcement (403 Forbidden otherwise) on every Master Admin endpoint.
 * - Full Zod schema validation + external URL XSS sanitization (`javascript:` blocked).
 * - Immutable `AuditLog` recording (`ADMIN_UPDATE_LANDING_PAGE` / `ADMIN_COMPLETE_LANDING_ASSISTANCE`).
 */

import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import {
  assertTenantAccess,
  type PartitionedTenantDatabase,
  type SignedSessionPayload,
} from '../lib/db/tenant-db.ts';
import { tenantHasAddOn } from '../lib/saas/hybrid-pricing.ts';
import {
  buildDefaultTenantLandingPage,
  getVerticalLandingProfile,
} from '../lib/landing/landing-presets.ts';
import {
  buildCustomDomainDnsInstructions,
  buildTenantLandingUrl,
  isValidIndonesianWhatsapp,
  landingAssistanceAdminPatchSchema,
  landingAssistanceCreateSchema,
  normalizeCustomDomain,
  normalizeIndonesianWhatsapp,
  platformDomainConfigSchema,
  publicStorefrontBookingSchema,
  resolveEffectiveTenantUrl,
  resolveLandingUrlConfig,
  resolveSubdomainRoutingDecision,
  sanitizeExternalUrl,
  tenantLandingPageUpdateSchema,
  validateCustomDomain,
  validateLandingSlug,
} from '../lib/landing/url-helper.ts';
import {
  buildPetShopBookingResources,
  extractPublicBusySlots,
  hasScheduleSlotConflict,
  resolveLandingBookingCapability,
} from '../lib/landing/booking-engine.ts';
import {
  DEFAULT_MAX_STOREFRONT_BOOKINGS,
  UPSTASH_BOOKING_TTL_SECONDS,
  mergeStorefrontBookingLists,
} from '../lib/landing/booking-sync-merge.ts';
import {
  acquireScheduleSlotLocks,
  hydrateStorefrontStockOverrides,
  releaseScheduleSlotLocks,
  reserveStorefrontStockAtomic,
  syncAuthoritativeStocksToStorefrontCache,
} from './atomic-storefront-locks.ts';
import { isUpstashRealtimeConfigured, publishRealtimeEvent } from './realtime-bus.ts';
export { createSubdomainRewriteMiddleware as createLandingSubdomainMiddleware } from '../middleware.ts';
import type {
  AuditLog,
  BusinessVertical,
  LandingPageAssistanceRequest,
  PlatformDomainConfig,
  Product,
  PublicDirectoryFeaturedItem,
  PublicDirectoryStoreItem,
  PublicLandingAssetItem,
  PublicLandingCatalogItem,
  PublicLandingRoomItem,
  PublicStorefrontBookingRecord,
  PublicTenantLandingPayload,
  TenantLandingPageConfig,
  TenantWorkspaceData,
} from '../types/domain.ts';

function shouldTrackStorefrontStock(p: Product, stockOverride?: number): boolean {
  if (p.itemType === 'RETAIL_GOODS') return true;
  if (p.itemType === 'SERVICE_FREELANCE' || p.itemType === 'RAW_MATERIAL') return false;
  // MENU_ITEM tracks finite stock only when workspace explicitly holds stock > 0 or Upstash counter exists
  return Number(p.stockQty) > 0 || stockOverride !== undefined;
}

export async function syncWorkspaceStocksForBackup(
  workspace: TenantWorkspaceData,
): Promise<void> {
  const tenantId = workspace?.tenant?.id;
  if (!tenantId || !Array.isArray(workspace.products) || workspace.products.length === 0) return;
  await syncAuthoritativeStocksToStorefrontCache(
    tenantId,
    workspace.products.map((p) => ({
      id: p.id,
      stockQty: p.stockQty,
      trackStock: shouldTrackStorefrontStock(p),
    })),
  );
}

const publicStorefrontReserveOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1).max(120),
        qty: z.number().int().min(1).max(999),
      }),
    )
    .min(1, 'Keranjang pesanan tidak boleh kosong.')
    .max(50),
  customerName: z.string().trim().max(120).optional(),
  customerPhoneWa: z.string().trim().max(32).optional(),
  fulfillmentMode: z.enum(['PICKUP', 'DELIVERY']).optional(),
  deliveryAddress: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(400).optional(),
});

export interface LandingRoutesDeps {
  tenantDb: PartitionedTenantDatabase;
  extractSessionFromRequest: (req: express.Request) => SignedSessionPayload | null;
  DATA_ROOT: string;
  loadJsonFile: <T>(filePath: string, fallback: T) => T;
  saveJsonFile: (filePath: string, data: unknown) => void;
}

/**
 * Module-level hook registered by `mountLandingPageRoutes` so `server.ts` backup endpoints
 * (`PUT /api/db/workspace/:tenantId` and `POST /api/db/workspace/:tenantId/delta`) can
 * automatically merge pending Upstash/local storefront bookings into `workspace.publicBookings`
 * right before committing the single Neon PostgreSQL backup write (0 extra Neon wakeups).
 */
let activePublicBookingCollector:
  | ((
      tenantId: string,
      workspaceBookings?: PublicStorefrontBookingRecord[],
    ) => Promise<PublicStorefrontBookingRecord[]>)
  | null = null;

export async function collectMergedPublicBookingsForBackup(
  tenantId: string,
  workspaceBookings?: PublicStorefrontBookingRecord[],
): Promise<PublicStorefrontBookingRecord[]> {
  if (activePublicBookingCollector) {
    return activePublicBookingCollector(tenantId, workspaceBookings);
  }
  return mergeStorefrontBookingLists({
    tenantId,
    lists: [workspaceBookings],
  });
}



function buildSpecializedPublicAssets(workspace: TenantWorkspaceData): PublicLandingAssetItem[] {
  const ops = workspace.verticalOps;
  if (!ops) return [];
  const items: PublicLandingAssetItem[] = [];

  if (ops.rentalVehicles && ops.rentalVehicles.length > 0) {
    for (const v of ops.rentalVehicles) {
      items.push({
        id: v.id,
        title: v.name,
        subtitle: `${v.vehicleCategory === 'MOBIL' ? 'Mobil' : 'Motor'} · Tahun ${v.year}`,
        rateLabel: '/ hari',
        rateAmount: v.dailyRate,
        statusLabel: v.status === 'TERSEDIA' ? 'Tersedia' : v.status === 'DISEWA' ? 'Sedang Disewa' : 'Perawatan',
        isAvailable: v.status === 'TERSEDIA',
      });
    }
  }

  if (ops.sportsCourts && ops.sportsCourts.length > 0) {
    for (const c of ops.sportsCourts) {
      items.push({
        id: c.id,
        title: c.name,
        subtitle: `Lapangan ${c.sportType}`,
        rateLabel: '/ jam',
        rateAmount: c.hourlyRate,
        statusLabel: c.isActive ? 'Bisa Booking' : 'Tutup Sementara',
        isAvailable: c.isActive,
      });
    }
  }

  if (ops.homestayUnits && ops.homestayUnits.length > 0) {
    for (const u of ops.homestayUnits) {
      const unitLabel =
        u.unitType === 'VILLA'
          ? 'Villa Privat'
          : u.unitType === 'CABIN'
            ? 'Cabin'
            : 'Kamar Homestay';
      items.push({
        id: u.id,
        title: u.name,
        subtitle: `${unitLabel} · Bisa per malam atau per slot jam`,
        rateLabel: '/ malam',
        rateAmount: u.nightlyRate,
        statusLabel: u.status === 'TERSEDIA' ? 'Tersedia' : u.status === 'TERISI' ? 'Terisi' : 'Pembersihan',
        isAvailable: u.status === 'TERSEDIA',
      });
    }
  }

  if (ops.garageSlots && ops.garageSlots.length > 0) {
    for (const g of ops.garageSlots) {
      const slotTypeLabel =
        g.slotType === 'TERTUTUP_INDOOR'
          ? 'Garasi Tertutup (Indoor)'
          : g.slotType === 'KANOPI'
            ? 'Slot Parkir Kanopi'
            : 'Slot Parkir Outdoor';
      items.push({
        id: g.id,
        title: `Slot Garasi ${g.slotCode}`,
        subtitle: slotTypeLabel,
        rateLabel: '/ bulan',
        rateAmount: g.monthlyRate,
        statusLabel: g.status === 'KOSONG' ? 'Slot Kosong' : 'Terisi',
        isAvailable: g.status === 'KOSONG',
      });
    }
  }

  if (workspace.tenant.vertical === 'PET_SHOP') {
    const categoryMap = new Map((workspace.categories ?? []).map((c) => [c.id, c.name]));
    const petResources = buildPetShopBookingResources(
      (workspace.products ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        categoryName: p.categoryId ? categoryMap.get(p.categoryId) : '',
        itemType: p.itemType,
        sellingPrice: p.sellingPrice,
        unit: p.unit,
        isActive: p.isAvailable,
      }))
    );
    for (const resItem of petResources) {
      items.push({
        id: resItem.id,
        title: resItem.label,
        subtitle: resItem.subtitle,
        rateLabel: resItem.rateLabel,
        rateAmount: resItem.rateAmount,
        statusLabel: 'Bisa Booking',
        isAvailable: true,
      });
    }
  }

  return items;
}

function resolveDirectoryGroup(vertical: BusinessVertical): PublicDirectoryStoreItem['directoryGroup'] {
  if (
    vertical === 'RESTORAN' ||
    vertical === 'KEDAI_MAKAN' ||
    vertical === 'BAKERY_CATERING'
  ) {
    return 'KULINER';
  }
  if (
    vertical === 'RENTAL_KENDARAAN' ||
    vertical === 'HOMESTAY_VILLA' ||
    vertical === 'KOST_KONTRAKAN' ||
    vertical === 'SEWA_LAPANGAN' ||
    vertical === 'SEWA_GARASI'
  ) {
    return 'RENTAL_PROPERTI';
  }
  if (
    vertical === 'PET_SHOP' ||
    vertical === 'BARBERSHOP' ||
    vertical === 'SALON_KECANTIKAN' ||
    vertical === 'SPA_WELLNESS' ||
    vertical === 'BARBERSHOP_SALON' ||
    vertical === 'LAUNDRY' ||
    vertical === 'CUCI_KENDARAAN' ||
    vertical === 'BIMBEL_KURSUS_GYM' ||
    vertical === 'FREELANCE'
  ) {
    return 'PET_JASA';
  }
  return 'RETAIL';
}

const KNOWN_INDONESIAN_CITIES = [
  'Jakarta Selatan',
  'Jakarta Pusat',
  'Jakarta Barat',
  'Jakarta Timur',
  'Jakarta Utara',
  'Jakarta',
  'Bandung',
  'Surabaya',
  'Yogyakarta',
  'Sleman',
  'Denpasar',
  'Badung',
  'Bali',
  'Semarang',
  'Medan',
  'Tangerang Selatan',
  'Tangerang',
  'Bekasi',
  'Depok',
  'Bogor',
  'Malang',
  'Solo',
  'Surakarta',
  'Makassar',
  'Palembang',
  'Balikpapan',
  'Pontianak',
  'Batam',
];

function extractCityFromAddress(address?: string | null): string {
  const raw = String(address || '').trim();
  if (!raw) return 'Indonesia';
  const lower = raw.toLowerCase();
  for (const city of KNOWN_INDONESIAN_CITIES) {
    if (lower.includes(city.toLowerCase())) {
      return city;
    }
  }
  const commaParts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (commaParts.length >= 2) {
    return commaParts[commaParts.length - 1].replace(/\d{5}/g, '').trim() || 'Indonesia';
  }
  return 'Indonesia';
}

function buildPublicLandingPayload(params: {
  workspace: TenantWorkspaceData;
  landingPage: TenantLandingPageConfig;
  isPreview: boolean;
  publicBookings?: PublicStorefrontBookingRecord[];
  stockOverrides?: Record<string, number>;
  platformDomain?: PlatformDomainConfig;
}): PublicTenantLandingPayload {
  const {
    workspace,
    landingPage,
    isPreview,
    publicBookings = [],
    stockOverrides = {},
    platformDomain,
  } = params;
  const categoryMap = new Map<string, string>();
  for (const cat of workspace.categories ?? []) {
    categoryMap.set(cat.id, cat.name);
  }

  const priceTiersByProduct = new Map<string, string>();
  for (const tier of workspace.priceTiers ?? []) {
    if (!priceTiersByProduct.has(tier.productId)) {
      priceTiersByProduct.set(
        tier.productId,
        tier.label || `Grosir min ${Number(tier.minQty)} unit`
      );
    }
  }

  // Strictly project ONLY public storefront fields (NEVER expose costPriceAvg / HPP, supplierName, purchaseReceiptNumber, or recipe ingredients)
  const products: PublicLandingCatalogItem[] = (workspace.products ?? [])
    .filter((p) => p.showOnLanding !== false && p.itemType !== 'RAW_MATERIAL')
    .map((p) => {
      const publicVariants =
        p.variantMatrix && p.variantMatrix.length > 0
          ? p.variantMatrix.map((v) => ({
              id: v.id,
              name: v.name,
              sellingPrice: v.sellingPrice || p.sellingPrice,
              stockQty: v.stockQty || '0.0000',
            }))
          : undefined;

      const publicModifiers =
        p.modifierGroups && p.modifierGroups.length > 0
          ? p.modifierGroups
              .map((g) => ({
                id: g.id,
                name: g.name,
                selectionType: g.selectionType,
                required: g.required,
                maxSelect: g.maxSelect,
                options: (g.options ?? [])
                  .filter((opt) => opt.isAvailable !== false)
                  .map((opt) => ({
                    id: opt.id,
                    label: opt.label,
                    priceDelta: opt.priceDelta || '0.0000',
                    isDefault: opt.isDefault,
                  })),
              }))
              .filter((g) => g.options.length > 0)
          : undefined;

      const overrideQty = stockOverrides[p.id];
      const trackStock = shouldTrackStorefrontStock(p, overrideQty);
      const effectiveStockNum =
        overrideQty !== undefined
          ? Math.max(0, overrideQty)
          : Math.max(0, Number(p.stockQty) || 0);
      const effectiveStockQty =
        overrideQty !== undefined ? effectiveStockNum.toFixed(4) : p.stockQty;
      const effectiveAvailable = trackStock
        ? p.isAvailable && effectiveStockNum > 0
        : p.isAvailable;

      return {
        id: p.id,
        name: p.name,
        description: p.description || '',
        categoryName: (p.categoryId && categoryMap.get(p.categoryId)) || 'Produk & Layanan',
        imageUrl: sanitizeExternalUrl(p.imageUrl, { allowDataImage: true }),
        unit: p.unit || 'pcs',
        sellingPrice: p.sellingPrice,
        stockQty: effectiveStockQty,
        isAvailable: effectiveAvailable,
        trackStock,
        wholesaleBadge: priceTiersByProduct.get(p.id) ?? null,
        brand: p.brand ?? null,
        sizeLabel: p.sizeLabel ?? null,
        variants: publicVariants,
        modifierGroups:
          publicModifiers && publicModifiers.length > 0 ? publicModifiers : undefined,
      };
    });

  const categories = Array.from(new Set(products.map((p) => p.categoryName)));

  const boardingRooms: PublicLandingRoomItem[] = (workspace.boardingRooms ?? [])
    .filter((r) => r.showOnLanding !== false)
    .map((r) => ({
      id: r.id,
      roomNumber: r.roomNumber,
      roomType: r.roomType,
      monthlyPrice: r.monthlyPrice ?? r.monthlyRate ?? '0.0000',
      annualPrice: r.annualPrice ?? r.yearlyRate ?? null,
      status: r.status,
      facilities: r.facilities ?? null,
      imageUrl: sanitizeExternalUrl(r.imageUrl, { allowDataImage: true }),
    }));

  const availableRoomsCount = boardingRooms.filter((r) => r.status === 'AVAILABLE').length;
  const specializedAssets = buildSpecializedPublicAssets(workspace);
  const bookingCapability = resolveLandingBookingCapability(workspace.tenant.vertical);
  const bookingEnabled = landingPage.bookingEnabled !== false;
  const bookedSlots = extractPublicBusySlots(workspace, publicBookings);

  return {
    isPreview,
    tenant: {
      id: workspace.tenant.id,
      name: workspace.tenant.name,
      vertical: workspace.tenant.vertical,
      address: workspace.tenant.address || '',
      logoUrl: sanitizeExternalUrl(workspace.tenant.logoUrl, { allowDataImage: true }),
    },
    landingPage,
    categories,
    products,
    boardingRooms,
    availableRoomsCount,
    specializedAssets,
    bookingCapability,
    bookingEnabled,
    bookedSlots,
    platformDomain,
  };
}

function appendAuditLogToWorkspace(
  tenantDb: PartitionedTenantDatabase,
  scope: 'DEMO' | 'REAL' | 'SIMULATION',
  ownerAccountId: string,
  workspace: TenantWorkspaceData,
  log: Omit<AuditLog, 'id' | 'createdAt'>
): void {
  const entry: AuditLog = {
    ...log,
    id: `aud-lp-${crypto.randomUUID().slice(0, 8)}`,
    createdAt: new Date().toISOString(),
  };
  workspace.auditLogs = [entry, ...(workspace.auditLogs ?? [])].slice(0, 500);
  tenantDb.saveWorkspace(scope, ownerAccountId, workspace);
}

export interface LandingRoutesHandle {
  getPlatformDomainConfig: () => PlatformDomainConfig;
  resolveCustomDomainSlug: (hostname: string) => string | null;
}

const FEATURED_DIRECTORY_DEMO_VERTICALS = new Set<BusinessVertical>([
  'PET_SHOP',
  'RESTORAN',
  'WARUNG_SEMBAKO',
  'RENTAL_KENDARAAN',
  'HOMESTAY_VILLA',
  'BARBERSHOP',
  'BAKERY_CATERING',
  'KOST_KONTRAKAN',
  'SEWA_LAPANGAN',
  'LAUNDRY',
]);

export function mountLandingPageRoutes(
  app: express.Express,
  deps: LandingRoutesDeps
): LandingRoutesHandle {
  const LANDING_PAGES_PATH = path.join(deps.DATA_ROOT, '_tenant_landing_pages.json');
  const LANDING_ASSISTANCE_PATH = path.join(deps.DATA_ROOT, '_landing_assistance_requests.json');
  const PUBLIC_BOOKINGS_PATH = path.join(deps.DATA_ROOT, '_public_storefront_bookings.json');
  const PLATFORM_DOMAIN_PATH = path.join(deps.DATA_ROOT, '_platform_domain_config.json');

  const envUrlCfg = resolveLandingUrlConfig();
  const defaultPlatformDomain: PlatformDomainConfig = {
    primaryRootDomain: envUrlCfg.rootDomain || 'kasirakun.id',
    urlMode: envUrlCfg.mode,
    cnameTarget: normalizeCustomDomain(process.env.CNAME_TARGET) || 'cname.kasirakun.id',
    enableCustomDomains: true,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system-default',
  };

  let platformDomainConfig: PlatformDomainConfig = {
    ...defaultPlatformDomain,
    ...deps.loadJsonFile<Partial<PlatformDomainConfig>>(PLATFORM_DOMAIN_PATH, {}),
  };

  let landingPages: TenantLandingPageConfig[] = deps.loadJsonFile<TenantLandingPageConfig[]>(
    LANDING_PAGES_PATH,
    []
  );
  let assistanceRequests: LandingPageAssistanceRequest[] = deps.loadJsonFile<
    LandingPageAssistanceRequest[]
  >(LANDING_ASSISTANCE_PATH, []);
  let publicBookings: PublicStorefrontBookingRecord[] = deps.loadJsonFile<
    PublicStorefrontBookingRecord[]
  >(PUBLIC_BOOKINGS_PATH, []);

  const persistPages = () => deps.saveJsonFile(LANDING_PAGES_PATH, landingPages);
  const persistRequests = () => deps.saveJsonFile(LANDING_ASSISTANCE_PATH, assistanceRequests);
  const persistBookings = () => deps.saveJsonFile(PUBLIC_BOOKINGS_PATH, publicBookings);
  const persistPlatformDomain = () =>
    deps.saveJsonFile(PLATFORM_DOMAIN_PATH, platformDomainConfig);

  function resolveCustomDomainSlug(hostname: string): string | null {
    if (!platformDomainConfig.enableCustomDomains) return null;
    const clean = normalizeCustomDomain(hostname);
    if (!clean) return null;
    const matched = landingPages.find(
      (lp) =>
        lp.isPublished &&
        lp.customDomain &&
        lp.customDomainStatus === 'VERIFIED' &&
        normalizeCustomDomain(lp.customDomain) === clean
    );
    return matched ? matched.slug : null;
  }

  function bootstrapFeaturedDirectoryDemoPages(): void {
    const allWorkspaces = deps.tenantDb.listAllWorkspaces();
    let mutated = false;
    for (const ws of allWorkspaces) {
      if (ws.tenant.accountScope !== 'DEMO') continue;
      if (!FEATURED_DIRECTORY_DEMO_VERTICALS.has(ws.tenant.vertical)) continue;

      if (!tenantHasAddOn(ws.tenant, 'ADDON_LANDING_PAGE')) {
        const rec = deps.tenantDb.findWorkspaceByTenantId(ws.tenant.id);
        if (rec) {
          rec.workspace.tenant.activeAddOns = Array.from(
            new Set([...(rec.workspace.tenant.activeAddOns ?? []), 'ADDON_LANDING_PAGE' as const])
          );
          deps.tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, rec.workspace);
        }
      }

      const existing = landingPages.find((lp) => lp.tenantId === ws.tenant.id);
      if (!existing) {
        const built = buildDefaultTenantLandingPage(ws.tenant);
        built.isPublished = true;
        built.showInPublicDirectory = true;
        built.bookingEnabled = true;
        built.customDomainStatus = 'UNCONFIGURED';
        landingPages.push(built);
        mutated = true;
      }
    }
    if (mutated) {
      persistPages();
    }
  }

  bootstrapFeaturedDirectoryDemoPages();

  // Per-IP rate limiter for public booking submissions (25 requests / 5 minutes)
  const bookingRateMap = new Map<string, { count: number; resetAt: number }>();
  function checkPublicBookingRateLimit(ipKey: string, limit = 25): boolean {
    const now = Date.now();
    const cur = bookingRateMap.get(ipKey);
    if (!cur || now > cur.resetAt) {
      bookingRateMap.set(ipKey, { count: 1, resetAt: now + 5 * 60_000 });
      return true;
    }
    if (cur.count >= limit) return false;
    cur.count += 1;
    return true;
  }

  // Option 2 Upstash Redis Locker for public bookings (60-day TTL, max 300 items, ZERO Neon DB wakeups)
  function getUpstashCredentials(): { url: string; token: string } | null {
    const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
    const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
    if (!url || !token || !url.startsWith('https://')) return null;
    return { url, token };
  }

  async function mirrorPublicBookingsToUpstash(
    tenantId: string,
    mergedItems?: PublicStorefrontBookingRecord[],
  ): Promise<boolean> {
    const cfg = getUpstashCredentials();
    if (!cfg) return false;
    const tenantItems = (
      mergedItems ?? publicBookings.filter((b) => b.tenantId === tenantId)
    ).slice(0, DEFAULT_MAX_STOREFRONT_BOOKINGS);
    try {
      const resp = await fetch(`${cfg.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          [
            'SET',
            `ka:pubbookings:${tenantId}`,
            JSON.stringify(tenantItems),
            'EX',
            UPSTASH_BOOKING_TTL_SECONDS,
          ],
        ]),
        signal: AbortSignal.timeout(4000),
      });
      return resp.ok;
    } catch {
      // non-fatal best-effort mirror
      return false;
    }
  }

  async function hydrateTenantBookingsFromUpstash(
    tenantId: string,
    workspaceBookings?: PublicStorefrontBookingRecord[],
  ): Promise<PublicStorefrontBookingRecord[]> {
    const localList = publicBookings.filter((b) => b.tenantId === tenantId);
    const cfg = getUpstashCredentials();
    let upstashList: PublicStorefrontBookingRecord[] = [];
    if (cfg) {
      try {
        const resp = await fetch(
          `${cfg.url}/get/${encodeURIComponent(`ka:pubbookings:${tenantId}`)}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${cfg.token}` },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (resp.ok) {
          const json = (await resp.json().catch(() => null)) as { result?: string | null } | null;
          if (json?.result && typeof json.result === 'string') {
            const parsed = JSON.parse(json.result);
            if (Array.isArray(parsed)) {
              upstashList = parsed as PublicStorefrontBookingRecord[];
            }
          }
        }
      } catch {
        // non-fatal fallback to local + workspace backup bookings
      }
    }
    return mergeStorefrontBookingLists({
      tenantId,
      lists: [workspaceBookings, upstashList, localList],
      maxItems: DEFAULT_MAX_STOREFRONT_BOOKINGS,
    });
  }

  // Register collector so Neon scheduled/manual backup merges Upstash bookings in the same single write
  activePublicBookingCollector = async (tenantId, workspaceBookings) => {
    const merged = await hydrateTenantBookingsFromUpstash(tenantId, workspaceBookings);
    if (merged.length > 0) {
      // Keep server memory & Upstash in sync with any confirmed/historical records from Neon workspace
      const otherTenants = publicBookings.filter((b) => b.tenantId !== tenantId);
      publicBookings = [...merged, ...otherTenants].slice(0, 3000);
      persistBookings();
      void mirrorPublicBookingsToUpstash(tenantId, merged);
    }
    return merged;
  };

  function ensureUniqueSlug(desiredSlug: string, excludeTenantId?: string): string {
    let candidate = desiredSlug;
    let suffix = 2;
    while (
      landingPages.some(
        (lp) => lp.slug.toLowerCase() === candidate.toLowerCase() && lp.tenantId !== excludeTenantId
      )
    ) {
      candidate = `${desiredSlug.slice(0, 44)}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  function getOrCreateTenantLandingPage(workspace: TenantWorkspaceData): TenantLandingPageConfig {
    const existing = landingPages.find((lp) => lp.tenantId === workspace.tenant.id);
    if (existing) return existing;
    const built = buildDefaultTenantLandingPage(workspace.tenant);
    built.slug = ensureUniqueSlug(built.slug, workspace.tenant.id);
    landingPages.push(built);
    persistPages();
    return built;
  }

  function applyLandingUpdateToTenant(params: {
    rec: NonNullable<ReturnType<PartitionedTenantDatabase['findWorkspaceByTenantId']>>;
    input: ReturnType<typeof tenantLandingPageUpdateSchema.parse>;
    adminActorEmail?: string | null;
  }): { ok: true; landingPage: TenantLandingPageConfig } | { ok: false; status: number; error: string } {
    const { rec, input, adminActorEmail } = params;
    const normalizedSlug = input.slug.trim().toLowerCase();
    const conflict = landingPages.find(
      (lp) => lp.slug.toLowerCase() === normalizedSlug && lp.tenantId !== rec.workspace.tenant.id
    );
    if (conflict) {
      return {
        ok: false,
        status: 409,
        error: `Slug "${normalizedSlug}" sudah digunakan usaha lain. Silakan pilih slug lain.`,
      };
    }

    const current = getOrCreateTenantLandingPage(rec.workspace);
    const nowIso = new Date().toISOString();

    const normalizedCustomDomain = input.customDomain ? normalizeCustomDomain(input.customDomain) : null;
    if (normalizedCustomDomain) {
      const domainCheck = validateCustomDomain(
        normalizedCustomDomain,
        platformDomainConfig.primaryRootDomain
      );
      if (!domainCheck.valid) {
        return {
          ok: false,
          status: 400,
          error: domainCheck.reason || 'Format custom domain tidak valid.',
        };
      }
      const domainConflict = landingPages.find(
        (lp) =>
          lp.tenantId !== rec.workspace.tenant.id &&
          lp.customDomain &&
          normalizeCustomDomain(lp.customDomain) === normalizedCustomDomain
      );
      if (domainConflict) {
        return {
          ok: false,
          status: 409,
          error: `Custom domain "${normalizedCustomDomain}" sudah terdaftar pada usaha lain.`,
        };
      }
    }

    const prevDomain = normalizeCustomDomain(current.customDomain);
    const domainChanged = (normalizedCustomDomain || '') !== prevDomain;
    const nextDnsToken = normalizedCustomDomain
      ? !domainChanged && current.customDomainDnsToken
        ? current.customDomainDnsToken
        : `kasirakun-verify=${crypto.randomBytes(6).toString('hex')}`
      : null;
    const nextDomainStatus = !normalizedCustomDomain
      ? 'UNCONFIGURED'
      : domainChanged
        ? 'PENDING_DNS'
        : current.customDomainStatus || 'PENDING_DNS';

    const updated: TenantLandingPageConfig = {
      ...current,
      slug: normalizedSlug,
      customDomain: normalizedCustomDomain,
      customDomainStatus: nextDomainStatus,
      customDomainDnsToken: nextDnsToken,
      customDomainVerifiedAt:
        nextDomainStatus === 'VERIFIED' ? current.customDomainVerifiedAt ?? nowIso : null,
      showInPublicDirectory:
        input.showInPublicDirectory !== undefined
          ? input.showInPublicDirectory
          : current.showInPublicDirectory ?? true,
      isPublished: input.isPublished,
      themePreset: input.themePreset,
      logoUrl: sanitizeExternalUrl(input.logoUrl, { allowDataImage: true }),
      heroTitle: input.heroTitle,
      heroSubtitle: input.heroSubtitle ?? null,
      heroImageUrl: sanitizeExternalUrl(input.heroImageUrl, { allowDataImage: true }),
      galleryImagesJson:
        input.galleryImagesJson !== undefined
          ? input.galleryImagesJson
              .map((g) => ({
                url: sanitizeExternalUrl(g.url, { allowDataImage: true }) || '',
                caption: g.caption?.trim() || undefined,
              }))
              .filter((g) => Boolean(g.url))
          : current.galleryImagesJson ?? [],
      bookingEnabled:
        typeof input.bookingEnabled === 'boolean'
          ? input.bookingEnabled
          : current.bookingEnabled ?? true,
      aboutText: input.aboutText ?? null,
      whatsappNumber: input.whatsappNumber ? normalizeIndonesianWhatsapp(input.whatsappNumber) : null,
      address: input.address ?? null,
      googleMapsUrl: sanitizeExternalUrl(input.googleMapsUrl, { allowDataImage: false }),
      openingHoursJson: input.openingHoursJson,
      socialLinksJson: {
        instagram: sanitizeExternalUrl(input.socialLinksJson.instagram, { allowDataImage: false }) ?? undefined,
        tiktok: sanitizeExternalUrl(input.socialLinksJson.tiktok, { allowDataImage: false }) ?? undefined,
        facebook: sanitizeExternalUrl(input.socialLinksJson.facebook, { allowDataImage: false }) ?? undefined,
        website: sanitizeExternalUrl(input.socialLinksJson.website, { allowDataImage: false }) ?? undefined,
      },
      highlightsJson: input.highlightsJson,
      sectionsVisibilityJson: input.sectionsVisibilityJson,
      seoTitle: input.seoTitle ?? null,
      seoDescription: input.seoDescription ?? null,
      updatedByAdminId: adminActorEmail ? adminActorEmail : current.updatedByAdminId ?? null,
      lastCustomizedAt: adminActorEmail ? nowIso : current.lastCustomizedAt ?? null,
      updatedAt: nowIso,
    };

    const idx = landingPages.findIndex((lp) => lp.tenantId === rec.workspace.tenant.id);
    if (idx >= 0) {
      landingPages[idx] = updated;
    } else {
      landingPages.push(updated);
    }
    persistPages();

    // Persist catalog showOnLanding flags & images on Product & BoardingRoom atomically if provided
    let workspaceMutated = false;
    if ((input.productVisibilityMap || input.productImageMap) && rec.workspace.products) {
      rec.workspace.products = rec.workspace.products.map((prod) => {
        let nextProd = prod;
        if (
          input.productVisibilityMap &&
          Object.prototype.hasOwnProperty.call(input.productVisibilityMap, prod.id)
        ) {
          workspaceMutated = true;
          nextProd = { ...nextProd, showOnLanding: Boolean(input.productVisibilityMap[prod.id]) };
        }
        if (
          input.productImageMap &&
          Object.prototype.hasOwnProperty.call(input.productImageMap, prod.id)
        ) {
          workspaceMutated = true;
          nextProd = {
            ...nextProd,
            imageUrl:
              sanitizeExternalUrl(input.productImageMap[prod.id], { allowDataImage: true }) ??
              undefined,
          };
        }
        return nextProd;
      });
    }
    if ((input.roomVisibilityMap || input.roomImageMap) && rec.workspace.boardingRooms) {
      rec.workspace.boardingRooms = rec.workspace.boardingRooms.map((room) => {
        let nextRoom = room;
        if (
          input.roomVisibilityMap &&
          Object.prototype.hasOwnProperty.call(input.roomVisibilityMap, room.id)
        ) {
          workspaceMutated = true;
          nextRoom = { ...nextRoom, showOnLanding: Boolean(input.roomVisibilityMap[room.id]) };
        }
        if (
          input.roomImageMap &&
          Object.prototype.hasOwnProperty.call(input.roomImageMap, room.id)
        ) {
          workspaceMutated = true;
          nextRoom = {
            ...nextRoom,
            imageUrl: sanitizeExternalUrl(input.roomImageMap[room.id], { allowDataImage: true }),
          };
        }
        return nextRoom;
      });
    }
    if (workspaceMutated) {
      deps.tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, rec.workspace);
    }

    return { ok: true, landingPage: updated };
  }

  // =========================================================================
  // 0. PUBLIC DIRECTORY / MARKETPLACE & HOST RESOLVER (NO AUTH, ZERO PII)
  // =========================================================================
  app.get('/api/public/resolve-host', (req, res) => {
    const forwardedHost = req.headers['x-forwarded-host'];
    const rawHost =
      (typeof req.query.host === 'string' && req.query.host.trim()) ||
      (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ||
      req.headers.host ||
      '';
    const decision = resolveSubdomainRoutingDecision({
      hostHeader: rawHost,
      pathname: '/',
      method: 'GET',
      envOverride: {
        mode: platformDomainConfig.urlMode,
        rootDomain: platformDomainConfig.primaryRootDomain,
      },
      resolveCustomDomainSlug,
    });
    if (decision.action === 'REWRITE') {
      return res.status(200).json({
        matched: true,
        slug: decision.tenantSlug,
        routingMode: decision.routingMode || 'SUBDOMAIN',
        platformDomain: platformDomainConfig,
      });
    }
    return res.status(200).json({
      matched: false,
      slug: null,
      routingMode: 'NONE',
      platformDomain: platformDomainConfig,
    });
  });

  app.get('/api/public/direktori', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const groupFilter = String(req.query.group || 'ALL').trim().toUpperCase();
    const verticalFilter = String(req.query.vertical || 'ALL').trim().toUpperCase();
    const cityFilter = String(req.query.city || 'ALL').trim().toLowerCase();
    const onlyBooking = req.query.onlyBooking === '1' || req.query.onlyBooking === 'true';
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const allWorkspaces = deps.tenantDb.listAllWorkspaces();
    const allStores: PublicDirectoryStoreItem[] = [];

    for (const ws of allWorkspaces) {
      if (!tenantHasAddOn(ws.tenant, 'ADDON_LANDING_PAGE')) continue;
      const lp = landingPages.find((item) => item.tenantId === ws.tenant.id);
      if (!lp || !lp.isPublished || lp.showInPublicDirectory === false) continue;

      const categoryMap = new Map<string, string>();
      for (const c of ws.categories ?? []) {
        categoryMap.set(c.id, c.name);
      }

      const publicProducts = (ws.products ?? []).filter(
        (p) => p.showOnLanding !== false && p.itemType !== 'RAW_MATERIAL'
      );
      const specializedAssets = buildSpecializedPublicAssets(ws);
      const publicRooms = (ws.boardingRooms ?? []).filter((r) => r.showOnLanding !== false);

      const featuredItems: PublicDirectoryFeaturedItem[] = [];
      for (const p of publicProducts.slice(0, 4)) {
        featuredItems.push({
          id: p.id,
          name: p.name,
          categoryName: (p.categoryId && categoryMap.get(p.categoryId)) || 'Produk',
          sellingPrice: p.sellingPrice,
          unit: p.unit || 'pcs',
          imageUrl: sanitizeExternalUrl(p.imageUrl, { allowDataImage: true }),
          isAvailable: p.isAvailable,
        });
      }
      if (featuredItems.length < 4 && specializedAssets.length > 0) {
        for (const a of specializedAssets) {
          if (featuredItems.length >= 4) break;
          if (featuredItems.some((f) => f.id === a.id || f.name === a.title)) continue;
          featuredItems.push({
            id: a.id,
            name: a.title,
            categoryName: a.subtitle,
            sellingPrice: a.rateAmount,
            unit: a.rateLabel.replace(/^\/\s*/, ''),
            imageUrl: a.imageUrl ?? null,
            isAvailable: a.isAvailable,
          });
        }
      }
      if (featuredItems.length < 4 && publicRooms.length > 0) {
        for (const r of publicRooms) {
          if (featuredItems.length >= 4) break;
          featuredItems.push({
            id: r.id,
            name: `Kamar ${r.roomNumber} (${r.roomType})`,
            categoryName: 'Kamar Kost',
            sellingPrice: r.monthlyPrice ?? r.monthlyRate ?? '0.0000',
            unit: 'bulan',
            imageUrl: sanitizeExternalUrl(r.imageUrl, { allowDataImage: true }),
            isAvailable: r.status === 'AVAILABLE',
          });
        }
      }

      const fullAddress = lp.address || ws.tenant.address || '';
      const city = extractCityFromAddress(fullAddress);
      const openingFirst = (lp.openingHoursJson ?? []).find((o) => !o.isClosed);
      const bookingCapability = resolveLandingBookingCapability(ws.tenant.vertical);
      const isCustomVerified = Boolean(
        platformDomainConfig.enableCustomDomains &&
          lp.customDomain &&
          lp.customDomainStatus === 'VERIFIED'
      );

      const storeItem: PublicDirectoryStoreItem = {
        tenantId: ws.tenant.id,
        slug: lp.slug,
        name: ws.tenant.name,
        vertical: ws.tenant.vertical,
        verticalLabel: getVerticalLandingProfile(ws.tenant.vertical).verticalLabel,
        directoryGroup: resolveDirectoryGroup(ws.tenant.vertical),
        city,
        address: fullAddress,
        heroTitle: lp.heroTitle,
        heroSubtitle: lp.heroSubtitle ?? null,
        logoUrl: sanitizeExternalUrl(lp.logoUrl || ws.tenant.logoUrl, { allowDataImage: true }),
        heroImageUrl: sanitizeExternalUrl(lp.heroImageUrl, { allowDataImage: true }),
        customDomain: lp.customDomain ?? null,
        customDomainVerified: isCustomVerified,
        publicUrl: resolveEffectiveTenantUrl({
          slug: lp.slug,
          customDomain: lp.customDomain,
          customDomainStatus: lp.customDomainStatus,
          platformDomain: platformDomainConfig,
          origin,
        }),
        bookingEnabled: lp.bookingEnabled !== false && bookingCapability !== 'CATALOG_ORDER',
        bookingCapability,
        openingHoursSummary: openingFirst ? `${openingFirst.day} · ${openingFirst.hours}` : null,
        totalCatalogItems:
          publicProducts.length +
          publicRooms.length +
          (ws.tenant.vertical === 'PET_SHOP' ? 0 : specializedAssets.length),
        featuredItems,
        highlights: (lp.highlightsJson ?? []).slice(0, 3),
        isDemoShowcase: ws.tenant.accountScope === 'DEMO',
      };

      allStores.push(storeItem);
    }

    const availableCities = Array.from(new Set(allStores.map((s) => s.city))).sort((a, b) =>
      a.localeCompare(b, 'id')
    );

    const filtered = allStores.filter((s) => {
      if (groupFilter !== 'ALL' && s.directoryGroup !== groupFilter) return false;
      if (verticalFilter !== 'ALL' && s.vertical !== verticalFilter) return false;
      if (cityFilter !== 'all' && s.city.toLowerCase() !== cityFilter) return false;
      if (onlyBooking && !s.bookingEnabled) return false;
      if (q) {
        const hay = [
          s.name,
          s.verticalLabel,
          s.city,
          s.address,
          s.heroTitle,
          s.heroSubtitle || '',
          ...s.featuredItems.map((f) => `${f.name} ${f.categoryName}`),
          ...s.highlights,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Prioritize real published UMKM first, then Pet Shop / Kuliner / Rental showcases
    filtered.sort((a, b) => {
      if (Boolean(a.isDemoShowcase) !== Boolean(b.isDemoShowcase)) {
        return a.isDemoShowcase ? 1 : -1;
      }
      if (a.vertical === 'PET_SHOP' && b.vertical !== 'PET_SHOP') return -1;
      if (b.vertical === 'PET_SHOP' && a.vertical !== 'PET_SHOP') return 1;
      return a.name.localeCompare(b.name, 'id');
    });

    return res.status(200).json({
      stores: filtered,
      totalStores: filtered.length,
      availableCities,
      platformDomain: platformDomainConfig,
    });
  });

  // =========================================================================
  // 1. PUBLIC STOREFRONT DATA ENDPOINT (GET /api/public/toko/:slug)
  // =========================================================================
  app.get('/api/public/toko/:slug', async (req, res) => {
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    const isPreviewRequested = req.query.preview === '1' || req.query.preview === 'true';

    let pageConfig = landingPages.find((lp) => lp.slug.toLowerCase() === rawSlug);
    let rec = pageConfig ? deps.tenantDb.findWorkspaceByTenantId(pageConfig.tenantId) : null;

    // Fallback: check if a tenant with this slug exists and has active add-on (only for preview)
    if (!rec) {
      const wsBySlug = deps.tenantDb.findWorkspaceBySlug(rawSlug);
      if (wsBySlug) {
        rec = deps.tenantDb.findWorkspaceByTenantId(wsBySlug.tenant.id);
        if (rec) {
          pageConfig = getOrCreateTenantLandingPage(rec.workspace);
        }
      }
    }

    if (!rec || !pageConfig) {
      return res.status(404).json({
        code: 'LANDING_NOT_FOUND',
        error: 'Halaman usaha tidak ditemukan atau alamat tautan belum aktif.',
      });
    }

    const hasAddon = tenantHasAddOn(rec.workspace.tenant, 'ADDON_LANDING_PAGE');
    const session = deps.extractSessionFromRequest(req);
    const canPreview =
      isPreviewRequested &&
      Boolean(session && assertTenantAccess(session, rec.workspace.tenant.id, rec.scope));

    if (!hasAddon && !canPreview) {
      return res.status(404).json({
        code: 'LANDING_ADDON_INACTIVE',
        error: 'Halaman publik usaha ini sedang tidak aktif.',
      });
    }

    if (!pageConfig.isPublished && !canPreview) {
      return res.status(404).json({
        code: 'LANDING_UNPUBLISHED',
        error: 'Halaman usaha ini masih dalam tahap penyusunan (draft) oleh pemiliknya.',
      });
    }

    const candidateProductIds = (rec.workspace.products ?? [])
      .filter((p) => p.showOnLanding !== false && p.itemType !== 'RAW_MATERIAL')
      .map((p) => p.id);
    const [tenantBookings, stockOverrides] = await Promise.all([
      hydrateTenantBookingsFromUpstash(
        rec.workspace.tenant.id,
        rec.workspace.publicBookings,
      ),
      hydrateStorefrontStockOverrides(rec.workspace.tenant.id, candidateProductIds),
    ]);
    const payload = buildPublicLandingPayload({
      workspace: rec.workspace,
      landingPage: pageConfig,
      isPreview: canPreview && !pageConfig.isPublished,
      publicBookings: tenantBookings,
      stockOverrides,
      platformDomain: platformDomainConfig,
    });

    return res.status(200).json(payload);
  });

  // 1b. PUBLIC STOREFRONT BOOKING / CUSTOM CAKE ORDER / KOST INQUIRY SUBMISSION
  // Option 2 Hybrid: Stored in Upstash Redis Locker (30d TTL, ZERO Neon DB wakeup) +
  // Pushed immediately in real-time via Ably Push to online owner devices +
  // Automatically merged into Neon PostgreSQL on scheduled/manual Backup DB.
  app.post('/api/public/toko/:slug/booking', async (req, res) => {
    const ipKey = `pubbook:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    if (!checkPublicBookingRateLimit(ipKey, 25)) {
      return res.status(429).json({
        error: 'Terlalu banyak permintaan booking dari perangkat ini. Silakan tunggu sebentar.',
      });
    }

    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    let pageConfig = landingPages.find((lp) => lp.slug.toLowerCase() === rawSlug);
    let rec = pageConfig ? deps.tenantDb.findWorkspaceByTenantId(pageConfig.tenantId) : null;
    if (!rec) {
      const wsBySlug = deps.tenantDb.findWorkspaceBySlug(rawSlug);
      if (wsBySlug) {
        rec = deps.tenantDb.findWorkspaceByTenantId(wsBySlug.tenant.id);
        if (rec) pageConfig = getOrCreateTenantLandingPage(rec.workspace);
      }
    }
    if (!rec || !pageConfig) {
      return res.status(404).json({ error: 'Halaman usaha tidak ditemukan.' });
    }
    if (pageConfig.bookingEnabled === false) {
      return res.status(400).json({ error: 'Booking online sedang dinonaktifkan oleh pemilik usaha.' });
    }

    const parsed = publicStorefrontBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data booking tidak valid.',
      });
    }

    const input = parsed.data;
    const tenantId = rec.workspace.tenant.id;
    const nowIso = new Date().toISOString();
    const bookingCode = `BK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const bookingId = `pbook-${crypto.randomUUID().slice(0, 10)}`;

    // 0. Atomic anti-race schedule slot lock (Upstash SET NX EX / local atomic lock, ZERO Neon wakeup).
    // Even if 2 customers click at the exact same millisecond, ONLY 1 acquires the lock.
    const requiresAtomicSlotLock =
      input.bookingType === 'SCHEDULE_BOOKING' && Boolean(input.date);
    let slotLockAcquired = false;

    if (requiresAtomicSlotLock && input.date) {
      const lockRes = await acquireScheduleSlotLocks({
        tenantId,
        resourceId: input.resourceId || 'GENERAL',
        date: input.date,
        timeSlot: input.timeSlot,
        durationHours: input.durationHours,
        holderId: bookingId,
      });
      if (!lockRes.ok) {
        const latestBookings = await hydrateTenantBookingsFromUpstash(
          tenantId,
          rec.workspace.publicBookings,
        );
        const latestBusySlots = extractPublicBusySlots(rec.workspace, latestBookings);
        return res.status(409).json({
          code: 'SLOT_ALREADY_TAKEN',
          error:
            'Maaf, jadwal pada tanggal & jam tersebut baru saja diambil pelanggan lain. Silakan pilih jam lain.',
          bookedSlots: latestBusySlots,
        });
      }
      slotLockAcquired = true;
    }

    try {
      const tenantBookings = await hydrateTenantBookingsFromUpstash(
        tenantId,
        rec.workspace.publicBookings,
      );
      const existingBusySlots = extractPublicBusySlots(rec.workspace, tenantBookings);

      if (
        input.bookingType === 'SCHEDULE_BOOKING' &&
        input.date &&
        hasScheduleSlotConflict(existingBusySlots, {
          resourceId: input.resourceId,
          date: input.date,
          timeSlot: input.timeSlot,
          durationHours: input.durationHours,
        })
      ) {
        if (slotLockAcquired) {
          await releaseScheduleSlotLocks({
            tenantId,
            resourceId: input.resourceId || 'GENERAL',
            date: input.date,
            timeSlot: input.timeSlot,
            durationHours: input.durationHours,
          });
          slotLockAcquired = false;
        }
        return res.status(409).json({
          code: 'SLOT_ALREADY_TAKEN',
          error:
            'Maaf, jadwal pada tanggal & jam tersebut baru saja terisi. Silakan pilih jam lain.',
          bookedSlots: existingBusySlots,
        });
      }

      const record: PublicStorefrontBookingRecord = {
        id: bookingId,
        bookingCode,
        tenantId,
        tenantSlug: pageConfig.slug,
        vertical: rec.workspace.tenant.vertical,
        bookingType: input.bookingType,
        customerName: input.customerName,
        customerPhoneWa: normalizeIndonesianWhatsapp(input.customerPhoneWa),
        resourceId: input.resourceId ?? null,
        resourceLabel: input.resourceLabel ?? null,
        date: input.date ?? null,
        timeSlot: input.timeSlot ?? null,
        durationHours: input.durationHours ?? 1,
        customOptions: input.customOptions ?? null,
        notes: input.notes ?? null,
        status: 'NEW',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextTenantBookings = mergeStorefrontBookingLists({
        tenantId,
        lists: [[record], tenantBookings],
        maxItems: DEFAULT_MAX_STOREFRONT_BOOKINGS,
      });
      const otherTenants = publicBookings.filter((b) => b.tenantId !== tenantId);
      publicBookings = [...nextTenantBookings, ...otherTenants].slice(0, 3000);
      persistBookings();

      // Update local in-memory workspace cache WITHOUT waking Neon PostgreSQL
      rec.workspace.publicBookings = nextTenantBookings;
      deps.tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, rec.workspace);

      // 1. Persist to Upstash Redis locker (60d TTL, max 300 items, ZERO Neon DB wakeup)
      const upstashSynced = await mirrorPublicBookingsToUpstash(tenantId, nextTenantBookings);

      // 2. Push real-time notification via Ably (server-critical: fires even on 1-device solo mode)
      publishRealtimeEvent(`tenant:${tenantId}`, 'STOREFRONT_BOOKING_UPDATE', {
        action: 'CREATED',
        tenantId,
        booking: record,
      });

      const updatedBusySlots = extractPublicBusySlots(rec.workspace, nextTenantBookings);
      return res.status(201).json({
        ok: true,
        booking: record,
        bookedSlots: updatedBusySlots,
        storage: upstashSynced ? 'upstash_and_ably' : 'local_and_ably',
      });
    } catch (err) {
      if (slotLockAcquired && input.date) {
        await releaseScheduleSlotLocks({
          tenantId,
          resourceId: input.resourceId || 'GENERAL',
          date: input.date,
          timeSlot: input.timeSlot,
          durationHours: input.durationHours,
        });
      }
      throw err;
    }
  });

  // 1b-2. PUBLIC STOREFRONT ATOMIC STOCK RESERVATION (POST /api/public/toko/:slug/reserve-order)
  // Prevents overselling when 2 customers try to buy the last 1 unit at the exact same millisecond.
  // Uses atomic Upstash DECRBY (+ INCRBY rollback on < 0), 0 Neon wakeups, and broadcasts live stock via Ably.
  app.post('/api/public/toko/:slug/reserve-order', async (req, res) => {
    const ipKey = `puborder:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    if (!checkPublicBookingRateLimit(ipKey, 30)) {
      return res.status(429).json({
        error: 'Terlalu banyak permintaan pesanan dari perangkat ini. Silakan tunggu sebentar.',
      });
    }

    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    let pageConfig = landingPages.find((lp) => lp.slug.toLowerCase() === rawSlug);
    let rec = pageConfig ? deps.tenantDb.findWorkspaceByTenantId(pageConfig.tenantId) : null;
    if (!rec) {
      const wsBySlug = deps.tenantDb.findWorkspaceBySlug(rawSlug);
      if (wsBySlug) {
        rec = deps.tenantDb.findWorkspaceByTenantId(wsBySlug.tenant.id);
        if (rec) pageConfig = getOrCreateTenantLandingPage(rec.workspace);
      }
    }
    if (!rec || !pageConfig) {
      return res.status(404).json({ error: 'Halaman usaha tidak ditemukan.' });
    }

    const parsed = publicStorefrontReserveOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Data pesanan tidak valid.',
      });
    }

    const tenantId = rec.workspace.tenant.id;
    const productMap = new Map<string, Product>();
    for (const p of rec.workspace.products ?? []) {
      productMap.set(p.id, p);
    }

    const requestedIds = Array.from(new Set(parsed.data.items.map((i) => i.productId)));
    const existingOverrides = await hydrateStorefrontStockOverrides(tenantId, requestedIds);

    const trackedLines: Array<{
      productId: string;
      productName: string;
      qty: number;
      currentWorkspaceStock: number;
    }> = [];

    for (const item of parsed.data.items) {
      const prod = productMap.get(item.productId);
      if (!prod || prod.showOnLanding === false || prod.itemType === 'RAW_MATERIAL') {
        return res.status(404).json({
          code: 'PRODUCT_NOT_FOUND',
          error: 'Salah satu produk di keranjang sudah tidak tersedia di katalog toko.',
        });
      }
      const overrideQty = existingOverrides[prod.id];
      const isTracked = shouldTrackStorefrontStock(prod, overrideQty);
      if (!isTracked) {
        if (!prod.isAvailable) {
          return res.status(409).json({
            code: 'STOCK_EXHAUSTED',
            error: `Maaf, "${prod.name}" sedang tidak tersedia saat ini.`,
            failedProductId: prod.id,
            failedProductName: prod.name,
            remainingQty: 0,
            updatedStocks: { [prod.id]: 0 },
          });
        }
        continue;
      }
      trackedLines.push({
        productId: prod.id,
        productName: prod.name,
        qty: item.qty,
        currentWorkspaceStock: Math.max(0, Math.floor(Number(prod.stockQty) || 0)),
      });
    }

    const orderRef = `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    if (trackedLines.length === 0) {
      return res.status(201).json({
        ok: true,
        orderRef,
        updatedStocks: {},
        storage: 'non_tracked_menu',
      });
    }

    const reserveRes = await reserveStorefrontStockAtomic({
      tenantId,
      lines: trackedLines,
    });

    if (!reserveRes.ok) {
      // Sync any zeroed stocks to in-memory workspace cache so immediate reloads reflect Out of Stock
      let mutated = false;
      rec.workspace.products = (rec.workspace.products ?? []).map((p) => {
        if (reserveRes.updatedStocks[p.id] !== undefined) {
          const nextQty = Math.max(0, reserveRes.updatedStocks[p.id]);
          mutated = true;
          return {
            ...p,
            stockQty: nextQty.toFixed(4),
            isAvailable: nextQty > 0 ? p.isAvailable : false,
          };
        }
        return p;
      });
      if (mutated) {
        deps.tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, rec.workspace);
      }

      const rem = reserveRes.remainingQty ?? 0;
      const msg =
        rem <= 0
          ? `Maaf, stok "${reserveRes.failedProductName}" baru saja habis dibeli pelanggan lain.`
          : `Maaf, stok "${reserveRes.failedProductName}" hanya tersisa ${rem} unit saat ini.`;

      return res.status(409).json({
        code: 'STOCK_EXHAUSTED',
        error: msg,
        failedProductId: reserveRes.failedProductId,
        failedProductName: reserveRes.failedProductName,
        remainingQty: rem,
        updatedStocks: reserveRes.updatedStocks,
      });
    }

    // Apply reserved stock decrements to in-memory workspace cache (0 Neon wakeups;
    // automatically persisted into Neon on next scheduled/manual Backup DB)
    rec.workspace.products = (rec.workspace.products ?? []).map((p) => {
      if (reserveRes.updatedStocks[p.id] !== undefined) {
        const nextQty = Math.max(0, reserveRes.updatedStocks[p.id]);
        return {
          ...p,
          stockQty: nextQty.toFixed(4),
          isAvailable: nextQty > 0,
        };
      }
      return p;
    });
    deps.tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, rec.workspace);

    // Push live stock update via Ably to owner & staff devices
    publishRealtimeEvent(`tenant:${tenantId}`, 'STOREFRONT_STOCK_UPDATE', {
      tenantId,
      orderRef,
      updatedStocks: reserveRes.updatedStocks,
      customerName: parsed.data.customerName || 'Pelanggan Toko Online',
    });

    return res.status(201).json({
      ok: true,
      orderRef,
      updatedStocks: reserveRes.updatedStocks,
      storage: reserveRes.mode === 'upstash' ? 'upstash_and_ably' : 'local_and_ably',
    });
  });

  // 1c. OWNER BOOKING INBOX (AUTH + BOLA ENFORCED, ZERO NEON WAKEUP)
  app.get('/api/landing-page/bookings', async (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    const tenantId = String(req.query.tenantId || session.allowedTenantIds?.[0] || '').trim();
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });
    if (!assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk UMKM ini.' });
    }
    const items = await hydrateTenantBookingsFromUpstash(tenantId, rec.workspace.publicBookings);
    return res.status(200).json({
      ok: true,
      bookings: items,
      items,
      upstashEnabled: isUpstashRealtimeConfigured(),
    });
  });

  app.patch('/api/landing-page/bookings/:id', async (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    const id = String(req.params.id || '').trim();
    const status = req.body?.status;
    if (status !== 'NEW' && status !== 'CONFIRMED' && status !== 'CANCELLED') {
      return res.status(400).json({ error: 'Status booking tidak valid.' });
    }

    const reqTenantId = String(
      req.body?.tenantId || req.query.tenantId || session.allowedTenantIds?.[0] || '',
    ).trim();

    let existing = publicBookings.find((b) => b.id === id);
    let rec = existing ? deps.tenantDb.findWorkspaceByTenantId(existing.tenantId) : null;

    // Serverless cold-start hydration from Upstash + workspace backup if not in local RAM yet
    if (!existing && reqTenantId) {
      rec = deps.tenantDb.findWorkspaceByTenantId(reqTenantId);
      if (rec && assertTenantAccess(session, reqTenantId, rec.scope)) {
        const hydrated = await hydrateTenantBookingsFromUpstash(
          reqTenantId,
          rec.workspace.publicBookings,
        );
        existing = hydrated.find((b) => b.id === id);
      }
    }

    if (!existing) return res.status(404).json({ error: 'Data booking tidak ditemukan.' });
    if (!rec) rec = deps.tenantDb.findWorkspaceByTenantId(existing.tenantId);
    if (!rec || !assertTenantAccess(session, existing.tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }

    if (existing.bookingType === 'SCHEDULE_BOOKING' && existing.date) {
      if (status === 'CANCELLED' && existing.status !== 'CANCELLED') {
        await releaseScheduleSlotLocks({
          tenantId: existing.tenantId,
          resourceId: existing.resourceId || 'GENERAL',
          date: existing.date,
          timeSlot: existing.timeSlot,
          durationHours: existing.durationHours,
        });
      } else if (status !== 'CANCELLED' && existing.status === 'CANCELLED') {
        const reLock = await acquireScheduleSlotLocks({
          tenantId: existing.tenantId,
          resourceId: existing.resourceId || 'GENERAL',
          date: existing.date,
          timeSlot: existing.timeSlot,
          durationHours: existing.durationHours,
          holderId: existing.id,
        });
        if (!reLock.ok) {
          return res.status(409).json({
            code: 'SLOT_ALREADY_TAKEN',
            error:
              'Slot jadwal ini sudah diambil pelanggan lain sehingga booking tidak dapat diaktifkan kembali.',
          });
        }
      }
    }

    const updated: PublicStorefrontBookingRecord = {
      ...existing,
      status,
      updatedAt: new Date().toISOString(),
    };
    const currentTenantList = await hydrateTenantBookingsFromUpstash(
      existing.tenantId,
      rec.workspace.publicBookings,
    );
    const nextTenantBookings = mergeStorefrontBookingLists({
      tenantId: existing.tenantId,
      lists: [[updated], currentTenantList],
      maxItems: DEFAULT_MAX_STOREFRONT_BOOKINGS,
    });
    const otherTenants = publicBookings.filter((b) => b.tenantId !== existing.tenantId);
    publicBookings = [...nextTenantBookings, ...otherTenants].slice(0, 3000);
    persistBookings();

    // Update local workspace snapshot (persists to Neon on next scheduled/manual backup)
    rec.workspace.publicBookings = nextTenantBookings;
    deps.tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, rec.workspace);

    await mirrorPublicBookingsToUpstash(existing.tenantId, nextTenantBookings);

    // Broadcast status update via Ably to other owner/staff devices
    publishRealtimeEvent(`tenant:${existing.tenantId}`, 'STOREFRONT_BOOKING_UPDATE', {
      action: 'STATUS_UPDATED',
      tenantId: existing.tenantId,
      booking: updated,
    });

    return res.status(200).json({ ok: true, booking: updated });
  });

  // =========================================================================
  // 2. USER SELF-SERVICE EDITOR ENDPOINTS (AUTH + BOLA ENFORCED)
  // =========================================================================
  app.get('/api/landing-page/check-slug', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });

    const rawSlug = String(req.query.slug || '');
    const tenantId = String(req.query.tenantId || '').trim();
    if (tenantId) {
      const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
      if (!rec || !assertTenantAccess(session, tenantId, rec.scope)) {
        return res.status(403).json({ error: 'Akses ditolak untuk UMKM ini.' });
      }
    }
    const validation = validateLandingSlug(rawSlug);
    if (!validation.valid) {
      return res.status(200).json({
        available: false,
        normalized: validation.normalized,
        reason: validation.reason,
      });
    }

    const conflict = landingPages.find(
      (lp) => lp.slug.toLowerCase() === validation.normalized && lp.tenantId !== tenantId
    );
    if (conflict) {
      return res.status(200).json({
        available: false,
        normalized: validation.normalized,
        reason: `Slug "${validation.normalized}" sudah digunakan oleh usaha lain.`,
      });
    }

    return res.status(200).json({
      available: true,
      normalized: validation.normalized,
      publicUrl: buildTenantLandingUrl(validation.normalized, {
        origin: `${req.protocol}://${req.get('host') || 'localhost:3000'}`,
      }),
    });
  });

  app.get('/api/landing-page/me', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });

    const tenantId = String(req.query.tenantId || session.allowedTenantIds?.[0] || '');
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });
    if (!assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk UMKM ini.' });
    }

    const landingPage = getOrCreateTenantLandingPage(rec.workspace);
    const hasAddon = tenantHasAddOn(rec.workspace.tenant, 'ADDON_LANDING_PAGE');
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const catalogItems = (rec.workspace.products ?? [])
      .filter((p) => p.itemType !== 'RAW_MATERIAL')
      .map((p) => ({
        id: p.id,
        name: p.name,
        sellingPrice: p.sellingPrice,
        unit: p.unit,
        stockQty: p.stockQty,
        imageUrl: sanitizeExternalUrl(p.imageUrl, { allowDataImage: true }),
        showOnLanding: p.showOnLanding !== false,
      }));

    const rooms = (rec.workspace.boardingRooms ?? []).map((r) => ({
      id: r.id,
      roomNumber: r.roomNumber,
      roomType: r.roomType,
      monthlyPrice: r.monthlyPrice ?? r.monthlyRate ?? '0.0000',
      status: r.status,
      imageUrl: sanitizeExternalUrl(r.imageUrl, { allowDataImage: true }),
      showOnLanding: r.showOnLanding !== false,
    }));

    const specializedAssetsCount = buildSpecializedPublicAssets(rec.workspace).length;

    return res.status(200).json({
      hasAddon,
      landingPage,
      publicUrl: resolveEffectiveTenantUrl({
        slug: landingPage.slug,
        customDomain: landingPage.customDomain,
        customDomainStatus: landingPage.customDomainStatus,
        platformDomain: platformDomainConfig,
        origin,
      }),
      urlMode: platformDomainConfig.urlMode,
      rootDomain: platformDomainConfig.primaryRootDomain,
      platformDomain: platformDomainConfig,
      dnsInstructions: landingPage.customDomain
        ? buildCustomDomainDnsInstructions({
            customDomain: landingPage.customDomain,
            cnameTarget: platformDomainConfig.cnameTarget,
            dnsToken: landingPage.customDomainDnsToken,
          })
        : null,
      tenantSummary: {
        id: rec.workspace.tenant.id,
        name: rec.workspace.tenant.name,
        vertical: rec.workspace.tenant.vertical,
        verticalLabel: getVerticalLandingProfile(rec.workspace.tenant.vertical).verticalLabel,
      },
      catalogItems,
      rooms,
      specializedAssetsCount,
      previewPayload: buildPublicLandingPayload({
        workspace: rec.workspace,
        landingPage,
        isPreview: true,
        platformDomain: platformDomainConfig,
      }),
    });
  });

  app.put('/api/landing-page/me', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });

    const parsed = tenantLandingPageUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Data konfigurasi Landing Page tidak valid.';
      return res.status(400).json({
        error: firstIssue,
        details: parsed.error.flatten(),
      });
    }

    const { tenantId } = parsed.data;
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });
    if (!assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk mengubah Landing Page UMKM ini.' });
    }

    if (!tenantHasAddOn(rec.workspace.tenant, 'ADDON_LANDING_PAGE') && session.role !== 'MASTER_ADMIN') {
      return res.status(403).json({
        code: 'LANDING_ADDON_REQUIRED',
        error: 'Add-On Landing Page Usaha (+Rp25.000/bulan) belum aktif. Silakan aktifkan terlebih dahulu.',
      });
    }

    const result = applyLandingUpdateToTenant({
      rec,
      input: parsed.data,
      adminActorEmail: session.role === 'MASTER_ADMIN' ? session.email : null,
    });

    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    return res.status(200).json({
      ok: true,
      landingPage: result.landingPage,
      publicUrl: resolveEffectiveTenantUrl({
        slug: result.landingPage.slug,
        customDomain: result.landingPage.customDomain,
        customDomainStatus: result.landingPage.customDomainStatus,
        platformDomain: platformDomainConfig,
        origin,
      }),
      platformDomain: platformDomainConfig,
      dnsInstructions: result.landingPage.customDomain
        ? buildCustomDomainDnsInstructions({
            customDomain: result.landingPage.customDomain,
            cnameTarget: platformDomainConfig.cnameTarget,
            dnsToken: result.landingPage.customDomainDnsToken,
          })
        : null,
      previewPayload: buildPublicLandingPayload({
        workspace: rec.workspace,
        landingPage: result.landingPage,
        isPreview: !result.landingPage.isPublished,
        platformDomain: platformDomainConfig,
      }),
    });
  });

  async function inspectCustomDomainDns(
    domain: string,
    expectedTarget: string,
    expectedTxtToken?: string | null
  ): Promise<{
    verified: boolean;
    cnameRecords: string[];
    txtRecords: string[];
    message: string;
  }> {
    const cleanDomain = normalizeCustomDomain(domain);
    const cleanTarget = normalizeCustomDomain(expectedTarget);
    let cnameRecords: string[] = [];
    let txtRecords: string[] = [];

    const withTimeout = <T,>(p: Promise<T>, ms = 2500): Promise<T> =>
      Promise.race([
        p,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error('DNS_TIMEOUT')), ms)),
      ]);

    try {
      cnameRecords = await withTimeout(dns.resolveCname(cleanDomain));
    } catch {
      try {
        cnameRecords = await withTimeout(dns.resolveCname(`www.${cleanDomain}`));
      } catch {
        cnameRecords = [];
      }
    }

    try {
      const txtChunks = await withTimeout(dns.resolveTxt(`_kasirakun-verify.${cleanDomain}`));
      txtRecords = txtChunks.map((chunks) => chunks.join(''));
    } catch {
      txtRecords = [];
    }

    const cnameMatched = cnameRecords.some(
      (r) => normalizeCustomDomain(r) === cleanTarget
    );
    const txtMatched = Boolean(
      expectedTxtToken && txtRecords.some((r) => r.trim() === expectedTxtToken.trim())
    );

    if (cnameMatched || txtMatched) {
      return {
        verified: true,
        cnameRecords,
        txtRecords,
        message: `DNS terverifikasi (${cnameMatched ? 'CNAME cocok' : 'TXT verifikasi cocok'}). Custom domain aktif.`,
      };
    }

    return {
      verified: false,
      cnameRecords,
      txtRecords,
      message: `Belum mendeteksi CNAME ke ${cleanTarget} atau TXT ${expectedTxtToken || ''}. Pastikan record DNS sudah disimpan dan tunggu propagasi 5-30 menit, atau Master Admin dapat memverifikasi manual jika memakai reverse proxy/Cloudflare.`,
    };
  }

  app.post('/api/landing-page/verify-domain', async (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });

    const tenantId = String(req.body?.tenantId || session.allowedTenantIds?.[0] || '').trim();
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });
    if (!assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk UMKM ini.' });
    }

    const lp = getOrCreateTenantLandingPage(rec.workspace);
    if (!lp.customDomain) {
      return res.status(400).json({ error: 'Custom domain belum diisi. Simpan nama domain terlebih dahulu.' });
    }

    const check = await inspectCustomDomainDns(
      lp.customDomain,
      platformDomainConfig.cnameTarget,
      lp.customDomainDnsToken
    );

    const nowIso = new Date().toISOString();
    const updated: TenantLandingPageConfig = {
      ...lp,
      customDomainStatus: check.verified ? 'VERIFIED' : 'PENDING_DNS',
      customDomainVerifiedAt: check.verified ? nowIso : null,
      updatedAt: nowIso,
    };
    const idx = landingPages.findIndex((item) => item.tenantId === tenantId);
    if (idx >= 0) landingPages[idx] = updated;
    persistPages();

    return res.status(200).json({
      ok: true,
      verified: check.verified,
      message: check.message,
      cnameRecords: check.cnameRecords,
      txtRecords: check.txtRecords,
      landingPage: updated,
    });
  });

  app.post('/api/landing-page/activate', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });

    const tenantId = String(req.body?.tenantId || session.allowedTenantIds?.[0] || '');
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });
    if (!assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak untuk UMKM ini.' });
    }

    if (rec.scope === 'REAL' && session.role !== 'MASTER_ADMIN') {
      return res.status(402).json({
        code: 'PAYMENT_REQUIRED',
        error:
          'Aktivasi Add-On Landing Page (+Rp25.000/bulan) untuk akun aktif dilakukan melalui menu Paket & Langganan (QRIS Dinamis DOKU).',
      });
    }

    const currentAddOns = rec.workspace.tenant.activeAddOns ?? [];
    if (!currentAddOns.includes('ADDON_LANDING_PAGE')) {
      rec.workspace.tenant.activeAddOns = [...currentAddOns, 'ADDON_LANDING_PAGE'];
      deps.tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, rec.workspace);
    }

    const owner = deps.tenantDb.findCustomerById(rec.ownerAccountId);
    if (owner && !(owner.activeAddOns ?? []).includes('ADDON_LANDING_PAGE')) {
      deps.tenantDb.upsertCustomer({
        ...owner,
        activeAddOns: [...(owner.activeAddOns ?? []), 'ADDON_LANDING_PAGE'],
      });
    }

    const landingPage = getOrCreateTenantLandingPage(rec.workspace);
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    return res.status(200).json({
      ok: true,
      hasAddon: true,
      landingPage,
      publicUrl: buildTenantLandingUrl(landingPage.slug, { origin }),
    });
  });

  // =========================================================================
  // 3. USER FREE MASTER ADMIN ASSISTANCE TICKETS
  // =========================================================================
  app.get('/api/landing-page/assistance', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });

    const tenantId = String(req.query.tenantId || session.allowedTenantIds?.[0] || '');
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });
    if (!assertTenantAccess(session, tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }

    const list = assistanceRequests
      .filter((r) => r.tenantId === tenantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return res.status(200).json({ requests: list });
  });

  app.post('/api/landing-page/assistance', (req, res) => {
    const session = deps.extractSessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });

    const parsed = landingAssistanceCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Formulir bantuan kustomisasi belum lengkap.';
      return res.status(400).json({
        error: firstIssue,
        details: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    const rec = deps.tenantDb.findWorkspaceByTenantId(input.tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });
    if (!assertTenantAccess(session, input.tenantId, rec.scope)) {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }

    const hasActiveAddon = tenantHasAddOn(rec.workspace.tenant, 'ADDON_LANDING_PAGE');
    if (!hasActiveAddon) {
      return res.status(403).json({
        error: 'Syarat 1 belum terpenuhi: Add-On Landing Page Usaha (+Rp25.000/bulan) wajib aktif terlebih dahulu.',
      });
    }

    const hasValidWhatsapp = isValidIndonesianWhatsapp(input.contactWhatsapp);
    const hasHeroBanner = Boolean(sanitizeExternalUrl(input.heroBannerUrl, { allowDataImage: true }));
    const activeCatalogCount =
      (rec.workspace.products ?? []).filter((p) => p.itemType !== 'RAW_MATERIAL').length +
      (rec.workspace.boardingRooms ?? []).length +
      buildSpecializedPublicAssets(rec.workspace).length;
    const hasCatalogOrFeaturedNotes =
      activeCatalogCount >= 3 || Boolean(input.featuredItemsNotes && input.featuredItemsNotes.trim().length >= 10);

    if (!hasValidWhatsapp || !hasHeroBanner || !hasCatalogOrFeaturedNotes || !input.agreedToTerms) {
      return res.status(400).json({
        error:
          'Seluruh 5 syarat wajib bantuan kustomisasi gratis belum terpenuhi. Pastikan minimal 3 produk/layanan/kamar telah diisi atau tulis catatan produk unggulan.',
      });
    }

    const landingPage = getOrCreateTenantLandingPage(rec.workspace);
    const owner = deps.tenantDb.findCustomerById(rec.ownerAccountId);
    const nowIso = new Date().toISOString();

    const record: LandingPageAssistanceRequest = {
      id: `lpa-${crypto.randomUUID().slice(0, 10)}`,
      tenantId: rec.workspace.tenant.id,
      tenantName: rec.workspace.tenant.name,
      tenantVertical: rec.workspace.tenant.vertical,
      tenantSlug: landingPage.slug,
      ownerName: owner?.fullName ?? session.email,
      requestedByUserId: session.ownerAccountId,
      contactWhatsapp: normalizeIndonesianWhatsapp(input.contactWhatsapp),
      logoAssetUrl: sanitizeExternalUrl(input.logoAssetUrl, { allowDataImage: true }),
      heroBannerUrl: sanitizeExternalUrl(input.heroBannerUrl, { allowDataImage: true }),
      galleryAssetUrls: (input.galleryAssetUrls ?? [])
        .map((u) => sanitizeExternalUrl(u, { allowDataImage: true }))
        .filter((u): u is string => Boolean(u)),
      preferredTheme: input.preferredTheme ?? landingPage.themePreset,
      featuredItemsNotes: input.featuredItemsNotes ?? null,
      customBrief: input.customBrief,
      requirementsChecklistJson: {
        hasActiveAddon,
        hasValidWhatsapp,
        hasHeroBanner,
        hasCatalogOrFeaturedNotes,
        agreedToTerms: true,
      },
      agreedToTerms: true,
      freeRevisionQuotaUsed: 0,
      status: 'PENDING',
      adminNotes: null,
      handledByAdminId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    assistanceRequests = [record, ...assistanceRequests];
    persistRequests();

    return res.status(201).json({ ok: true, request: record });
  });

  // =========================================================================
  // 4. MASTER ADMIN FULL CONTROL ROUTES (STRICT MASTER_ADMIN ROLE CHECK)
  // =========================================================================
  function requireMasterAdmin(req: express.Request, res: express.Response): SignedSessionPayload | null {
    const session = deps.extractSessionFromRequest(req);
    if (!session) {
      res.status(401).json({ error: 'Sesi tidak ditemukan. Login sebagai Master Admin.' });
      return null;
    }
    if (session.role !== 'MASTER_ADMIN') {
      res.status(403).json({ error: 'Akses ditolak. Hanya Master Admin yang berwenang.' });
      return null;
    }
    return session;
  }

  app.get('/api/master-admin/domain-settings', (req, res) => {
    if (!requireMasterAdmin(req, res)) return;
    const allWorkspaces = deps.tenantDb.listAllWorkspaces();
    const customDomainCount = landingPages.filter((lp) => Boolean(lp.customDomain)).length;
    const verifiedCustomDomainCount = landingPages.filter(
      (lp) => Boolean(lp.customDomain) && lp.customDomainStatus === 'VERIFIED'
    ).length;
    return res.status(200).json({
      platformDomain: platformDomainConfig,
      stats: {
        totalStores: allWorkspaces.length,
        publishedStores: landingPages.filter((lp) => lp.isPublished).length,
        customDomainCount,
        verifiedCustomDomainCount,
      },
    });
  });

  app.put('/api/master-admin/domain-settings', (req, res) => {
    const adminSession = requireMasterAdmin(req, res);
    if (!adminSession) return;

    const parsed = platformDomainConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Konfigurasi domain utama tidak valid.',
      });
    }

    const prevDomain = platformDomainConfig.primaryRootDomain;
    platformDomainConfig = {
      ...parsed.data,
      updatedAt: new Date().toISOString(),
      updatedBy: adminSession.email,
    };
    persistPlatformDomain();

    return res.status(200).json({
      ok: true,
      platformDomain: platformDomainConfig,
      domainMigrated: prevDomain !== platformDomainConfig.primaryRootDomain,
      previousRootDomain: prevDomain,
      autoUpdatedStoresCount: landingPages.length,
      customDomainStoresCount: landingPages.filter((lp) => Boolean(lp.customDomain)).length,
    });
  });

  app.post('/api/master-admin/tenants/:tenantId/custom-domain/verify', async (req, res) => {
    const adminSession = requireMasterAdmin(req, res);
    if (!adminSession) return;

    const tenantId = String(req.params.tenantId || '').trim();
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });

    const lp = getOrCreateTenantLandingPage(rec.workspace);
    const action = String(req.body?.action || 'CHECK_DNS').toUpperCase();
    const incomingDomainRaw =
      req.body?.customDomain !== undefined ? String(req.body.customDomain || '') : lp.customDomain || '';
    const cleanDomain = normalizeCustomDomain(incomingDomainRaw);
    const nowIso = new Date().toISOString();

    if (action === 'REMOVE' || !cleanDomain) {
      const updated: TenantLandingPageConfig = {
        ...lp,
        customDomain: null,
        customDomainStatus: 'UNCONFIGURED',
        customDomainVerifiedAt: null,
        customDomainDnsToken: null,
        updatedByAdminId: adminSession.email,
        updatedAt: nowIso,
      };
      const idx = landingPages.findIndex((item) => item.tenantId === tenantId);
      if (idx >= 0) landingPages[idx] = updated;
      else landingPages.push(updated);
      persistPages();
      return res.status(200).json({
        ok: true,
        verified: false,
        message: 'Custom domain dihapus. Toko otomatis kembali menggunakan alamat domain utama sistem.',
        landingPage: updated,
      });
    }

    const validation = validateCustomDomain(cleanDomain, platformDomainConfig.primaryRootDomain);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.reason || 'Custom domain tidak valid.' });
    }

    const conflict = landingPages.find(
      (item) =>
        item.tenantId !== tenantId &&
        item.customDomain &&
        normalizeCustomDomain(item.customDomain) === cleanDomain
    );
    if (conflict) {
      return res.status(409).json({
        error: `Domain "${cleanDomain}" sudah dipakai oleh usaha lain.`,
      });
    }

    const dnsToken =
      lp.customDomain && normalizeCustomDomain(lp.customDomain) === cleanDomain && lp.customDomainDnsToken
        ? lp.customDomainDnsToken
        : `kasirakun-verify=${crypto.randomBytes(6).toString('hex')}`;

    let verified = false;
    let message = '';
    let cnameRecords: string[] = [];
    let txtRecords: string[] = [];

    if (action === 'FORCE_VERIFY') {
      verified = true;
      message = `Custom domain "${cleanDomain}" diaktifkan dan diverifikasi oleh Master Admin.`;
    } else if (action === 'SET_PENDING') {
      verified = false;
      message = `Custom domain "${cleanDomain}" disimpan (Menunggu pointing DNS ke ${platformDomainConfig.cnameTarget}).`;
    } else {
      const check = await inspectCustomDomainDns(
        cleanDomain,
        platformDomainConfig.cnameTarget,
        dnsToken
      );
      verified = check.verified;
      message = check.message;
      cnameRecords = check.cnameRecords;
      txtRecords = check.txtRecords;
    }

    const updated: TenantLandingPageConfig = {
      ...lp,
      customDomain: cleanDomain,
      customDomainStatus: verified ? 'VERIFIED' : 'PENDING_DNS',
      customDomainVerifiedAt: verified ? nowIso : null,
      customDomainDnsToken: dnsToken,
      updatedByAdminId: adminSession.email,
      updatedAt: nowIso,
    };
    const idx = landingPages.findIndex((item) => item.tenantId === tenantId);
    if (idx >= 0) landingPages[idx] = updated;
    else landingPages.push(updated);
    persistPages();

    appendAuditLogToWorkspace(deps.tenantDb, rec.scope, rec.ownerAccountId, rec.workspace, {
      tenantId,
      actorName: 'Master Admin KasirAkun',
      actorEmail: adminSession.email,
      actionType: 'ADMIN_UPDATE_LANDING_PAGE',
      referenceId: updated.id,
      amount: '0.0000',
      reason: `Master Admin mengatur custom domain "${cleanDomain}" (${updated.customDomainStatus}).`,
    });

    return res.status(200).json({
      ok: true,
      verified,
      message,
      cnameRecords,
      txtRecords,
      landingPage: updated,
      dnsInstructions: buildCustomDomainDnsInstructions({
        customDomain: cleanDomain,
        cnameTarget: platformDomainConfig.cnameTarget,
        dnsToken,
      }),
    });
  });

  app.get('/api/master-admin/landing-pages', (req, res) => {
    if (!requireMasterAdmin(req, res)) return;

    const allWorkspaces = deps.tenantDb.listAllWorkspaces();
    const allCustomers = deps.tenantDb.listCustomers();
    const customerMap = new Map(allCustomers.map((c) => [c.id, c]));
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const rows = allWorkspaces.map((ws) => {
      const lp = landingPages.find((item) => item.tenantId === ws.tenant.id) ?? buildDefaultTenantLandingPage(ws.tenant);
      const hasAddon = tenantHasAddOn(ws.tenant, 'ADDON_LANDING_PAGE');
      const owner = ws.tenant.ownerAccountId ? customerMap.get(ws.tenant.ownerAccountId) : undefined;
      const pendingTickets = assistanceRequests.filter(
        (r) => r.tenantId === ws.tenant.id && (r.status === 'PENDING' || r.status === 'IN_PROGRESS')
      ).length;

      return {
        tenantId: ws.tenant.id,
        tenantName: ws.tenant.name,
        vertical: ws.tenant.vertical,
        verticalLabel: getVerticalLandingProfile(ws.tenant.vertical).verticalLabel,
        accountScope: ws.tenant.accountScope ?? 'DEMO',
        ownerName: owner?.fullName ?? 'Pemilik UMKM',
        ownerEmail: owner?.email ?? '-',
        ownerPhone: owner?.phone ?? lp.whatsappNumber ?? '',
        hasAddon,
        slug: lp.slug,
        customDomain: lp.customDomain ?? null,
        customDomainStatus: lp.customDomainStatus ?? (lp.customDomain ? 'PENDING_DNS' : 'UNCONFIGURED'),
        customDomainDnsToken: lp.customDomainDnsToken ?? null,
        showInPublicDirectory: lp.showInPublicDirectory !== false,
        publicUrl: resolveEffectiveTenantUrl({
          slug: lp.slug,
          customDomain: lp.customDomain,
          customDomainStatus: lp.customDomainStatus,
          platformDomain: platformDomainConfig,
          origin,
        }),
        fallbackSystemUrl: buildTenantLandingUrl(lp.slug, {
          origin,
          mode: platformDomainConfig.urlMode,
          rootDomain: platformDomainConfig.primaryRootDomain,
        }),
        isPublished: lp.isPublished,
        themePreset: lp.themePreset,
        updatedByAdminId: lp.updatedByAdminId ?? null,
        lastCustomizedAt: lp.lastCustomizedAt ?? null,
        updatedAt: lp.updatedAt,
        pendingTickets,
      };
    });

    const pendingAssistanceCount = assistanceRequests.filter((r) => r.status === 'PENDING').length;

    return res.status(200).json({
      items: rows,
      pendingAssistanceCount,
      platformDomain: platformDomainConfig,
    });
  });

  app.get('/api/master-admin/tenants/:tenantId/landing-page', (req, res) => {
    if (!requireMasterAdmin(req, res)) return;

    const tenantId = String(req.params.tenantId || '');
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });

    const landingPage = getOrCreateTenantLandingPage(rec.workspace);
    const hasAddon = tenantHasAddOn(rec.workspace.tenant, 'ADDON_LANDING_PAGE');
    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const catalogItems = (rec.workspace.products ?? [])
      .filter((p) => p.itemType !== 'RAW_MATERIAL')
      .map((p) => ({
        id: p.id,
        name: p.name,
        sellingPrice: p.sellingPrice,
        unit: p.unit,
        stockQty: p.stockQty,
        showOnLanding: p.showOnLanding !== false,
      }));

    const rooms = (rec.workspace.boardingRooms ?? []).map((r) => ({
      id: r.id,
      roomNumber: r.roomNumber,
      roomType: r.roomType,
      monthlyPrice: r.monthlyPrice ?? r.monthlyRate ?? '0.0000',
      status: r.status,
      showOnLanding: r.showOnLanding !== false,
    }));

    return res.status(200).json({
      hasAddon,
      landingPage,
      publicUrl: buildTenantLandingUrl(landingPage.slug, { origin }),
      tenantSummary: {
        id: rec.workspace.tenant.id,
        name: rec.workspace.tenant.name,
        vertical: rec.workspace.tenant.vertical,
        verticalLabel: getVerticalLandingProfile(rec.workspace.tenant.vertical).verticalLabel,
        accountScope: rec.scope,
      },
      catalogItems,
      rooms,
      previewPayload: buildPublicLandingPayload({
        workspace: rec.workspace,
        landingPage,
        isPreview: true,
      }),
    });
  });

  app.put('/api/master-admin/tenants/:tenantId/landing-page', (req, res) => {
    const adminSession = requireMasterAdmin(req, res);
    if (!adminSession) return;

    const tenantId = String(req.params.tenantId || '');
    const rec = deps.tenantDb.findWorkspaceByTenantId(tenantId);
    if (!rec) return res.status(404).json({ error: 'Workspace UMKM tidak ditemukan.' });

    const parsed = tenantLandingPageUpdateSchema.safeParse({
      ...req.body,
      tenantId,
    });
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Payload konfigurasi Landing Page tidak valid.';
      return res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
    }

    // If Master Admin explicitly opts to activate Add-On while helping the tenant
    if (req.body?.activateAddonIfMissing === true && !tenantHasAddOn(rec.workspace.tenant, 'ADDON_LANDING_PAGE')) {
      const nextAddOns = Array.from(
        new Set([...(rec.workspace.tenant.activeAddOns ?? []), 'ADDON_LANDING_PAGE' as const])
      );
      rec.workspace.tenant.activeAddOns = nextAddOns;
      deps.tenantDb.saveWorkspace(rec.scope, rec.ownerAccountId, rec.workspace);
      const owner = deps.tenantDb.findCustomerById(rec.ownerAccountId);
      if (owner) {
        deps.tenantDb.upsertCustomer({
          ...owner,
          activeAddOns: Array.from(new Set([...(owner.activeAddOns ?? []), 'ADDON_LANDING_PAGE' as const])),
        });
      }
    }

    const result = applyLandingUpdateToTenant({
      rec,
      input: parsed.data,
      adminActorEmail: adminSession.email,
    });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    appendAuditLogToWorkspace(deps.tenantDb, rec.scope, rec.ownerAccountId, rec.workspace, {
      tenantId,
      actorName: 'Master Admin KasirAkun',
      actorEmail: adminSession.email,
      actionType: 'ADMIN_UPDATE_LANDING_PAGE',
      referenceId: result.landingPage.id,
      amount: '0.0000',
      reason: `Master Admin memperbarui & kustomisasi Landing Page (${result.landingPage.slug}, status: ${
        result.landingPage.isPublished ? 'TERBIT' : 'DRAFT'
      }).`,
    });

    const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    return res.status(200).json({
      ok: true,
      landingPage: result.landingPage,
      publicUrl: buildTenantLandingUrl(result.landingPage.slug, { origin }),
      previewPayload: buildPublicLandingPayload({
        workspace: rec.workspace,
        landingPage: result.landingPage,
        isPreview: !result.landingPage.isPublished,
      }),
    });
  });

  app.get('/api/master-admin/landing-assistance', (req, res) => {
    if (!requireMasterAdmin(req, res)) return;

    const statusFilter = String(req.query.status || '').toUpperCase();
    const enriched = assistanceRequests
      .map((reqItem) => {
        const lp = landingPages.find((p) => p.tenantId === reqItem.tenantId);
        return {
          ...reqItem,
          tenantSlug: lp?.slug ?? reqItem.tenantSlug ?? '',
          isPublished: lp?.isPublished ?? false,
        };
      })
      .filter((item) => !statusFilter || statusFilter === 'ALL' || item.status === statusFilter)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const pendingCount = assistanceRequests.filter((r) => r.status === 'PENDING').length;

    return res.status(200).json({
      requests: enriched,
      pendingCount,
    });
  });

  app.patch('/api/master-admin/landing-assistance/:id', (req, res) => {
    const adminSession = requireMasterAdmin(req, res);
    if (!adminSession) return;

    const ticketId = String(req.params.id || '');
    const idx = assistanceRequests.findIndex((r) => r.id === ticketId);
    if (idx < 0) {
      return res.status(404).json({ error: 'Tiket bantuan kustomisasi tidak ditemukan.' });
    }

    const parsed = landingAssistanceAdminPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Payload update tiket tidak valid.',
      });
    }

    const prev = assistanceRequests[idx];
    const nowIso = new Date().toISOString();
    const updated: LandingPageAssistanceRequest = {
      ...prev,
      status: parsed.data.status ?? prev.status,
      adminNotes:
        parsed.data.adminNotes !== undefined ? parsed.data.adminNotes : prev.adminNotes ?? null,
      freeRevisionQuotaUsed:
        parsed.data.freeRevisionQuotaUsed !== undefined
          ? parsed.data.freeRevisionQuotaUsed
          : prev.freeRevisionQuotaUsed,
      handledByAdminId: adminSession.email,
      updatedAt: nowIso,
    };

    assistanceRequests[idx] = updated;
    persistRequests();

    const rec = deps.tenantDb.findWorkspaceByTenantId(updated.tenantId);
    if (rec) {
      appendAuditLogToWorkspace(deps.tenantDb, rec.scope, rec.ownerAccountId, rec.workspace, {
        tenantId: updated.tenantId,
        actorName: 'Master Admin KasirAkun',
        actorEmail: adminSession.email,
        actionType: 'ADMIN_COMPLETE_LANDING_ASSISTANCE',
        referenceId: updated.id,
        amount: '0.0000',
        reason: `Master Admin memperbarui status tiket bantuan Landing Page menjadi ${updated.status} (revisi terpakai: ${updated.freeRevisionQuotaUsed}/2).`,
      });
    }

    return res.status(200).json({ ok: true, request: updated });
  });

  return {
    getPlatformDomainConfig: () => platformDomainConfig,
    resolveCustomDomainSlug,
  };
}
