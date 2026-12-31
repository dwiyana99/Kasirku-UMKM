/**
 * KasirAkun UMKM — Reusable Public UMKM Storefront Renderer (Brand Mode)
 * Shared by `/toko/:slug` and the Live Preview inside User & Master Admin Editors.
 *
 * Design Constitution:
 * - 4 curated Anti-AI-Slop WCAG AA themes (no purple-blue gradients, no pure #000000, no emoji bullets)
 * - Asymmetric 2-column split hero, generous whitespace, crisp 1px borders
 * - `tabular-nums` on every Rupiah price, stock count, and room counter
 * - Automatically adapts layout, catalog cards, and WhatsApp CTAs across ALL 22 UMKM verticals
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  CalendarCheck2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Instagram,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  getVerticalLandingProfile,
  LANDING_THEME_PRESETS,
} from '../../lib/landing/landing-presets';
import { resolveLandingBookingCapability } from '../../lib/landing/booking-engine';
import {
  buildWhatsappDirectUrl,
  sanitizeExternalUrl,
} from '../../lib/landing/url-helper';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  buildStorefrontWhatsAppOrderUrl,
  computeStorefrontCartSummary,
  resolveStorefrontLineKey,
  upsertStorefrontCartLine,
  type StorefrontCartLine,
  type StorefrontFulfillmentMode,
} from '../../lib/storefront/wa-order-cart';
import { StorefrontHeroSlider } from './StorefrontHeroSlider';
import { StorefrontBookingModal, type StorefrontBookingPrefill } from './StorefrontBookingModal';
import { StorefrontOptionPickerModal } from './StorefrontOptionPickerModal';
import { PWAInstallButton } from '../PWAInstallButton';
import type {
  PublicBookingSlotSummary,
  PublicLandingCatalogItem,
  PublicTenantLandingPayload,
} from '../../types/domain';

interface PublicStorefrontViewProps {
  payload: PublicTenantLandingPayload;
  compactMobilePreview?: boolean;
  embeddedPreview?: boolean;
}

export function PublicStorefrontView({
  payload,
  compactMobilePreview = false,
  embeddedPreview = false,
}: PublicStorefrontViewProps) {
  const { tenant, landingPage, categories, products, boardingRooms, availableRoomsCount, specializedAssets } =
    payload;
  const isCompactFrame = compactMobilePreview || embeddedPreview;

  const theme = LANDING_THEME_PRESETS[landingPage.themePreset] ?? LANDING_THEME_PRESETS.WARM_EMERALD;
  const profile = getVerticalLandingProfile(tenant.vertical);
  const vis = landingPage.sectionsVisibilityJson ?? {
    hero: true,
    catalog: true,
    highlights: true,
    about: true,
    location: true,
    contact: true,
  };

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [logoImgError, setLogoImgError] = useState(false);

  // Synced Storefront Booking / Custom Cake / Kost Inquiry State
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingPrefill, setBookingPrefill] = useState<StorefrontBookingPrefill | null>(null);
  const [liveBookedSlots, setLiveBookedSlots] = useState<PublicBookingSlotSummary[]>(
    payload.bookedSlots ?? []
  );
  useEffect(() => {
    setLiveBookedSlots(payload.bookedSlots ?? []);
  }, [payload.bookedSlots]);

  const bookingCapability =
    payload.bookingCapability ?? resolveLandingBookingCapability(tenant.vertical);
  const canUseStorefrontBooking =
    !isCompactFrame &&
    payload.bookingEnabled !== false &&
    landingPage.bookingEnabled !== false;

  const openBookingModal = (prefill?: StorefrontBookingPrefill | null) => {
    setBookingPrefill(prefill ?? null);
    setBookingModalOpen(true);
  };

  // Live Storefront Stock State (synced from payload + updated instantly on 201/409 reserve-order)
  const [liveStockMap, setLiveStockMap] = useState<
    Record<string, { stockQty: number; isAvailable: boolean }>
  >({});
  useEffect(() => {
    const initial: Record<string, { stockQty: number; isAvailable: boolean }> = {};
    for (const p of products) {
      initial[p.id] = {
        stockQty: Math.max(0, Number(p.stockQty || 0)),
        isAvailable: p.isAvailable,
      };
    }
    setLiveStockMap(initial);
  }, [products]);

  // Online WhatsApp Order Cart State
  const [cartLines, setCartLines] = useState<StorefrontCartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [pickingOptionsItem, setPickingOptionsItem] = useState<PublicLandingCatalogItem | null>(
    null
  );
  const [buyerName, setBuyerName] = useState('');
  const [fulfillmentMode, setFulfillmentMode] = useState<StorefrontFulfillmentMode>('PICKUP');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [reservingOrder, setReservingOrder] = useState(false);
  const [reserveOrderError, setReserveOrderError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderRef: string;
    waUrl: string;
    totalQty: number;
    subtotal: string;
  } | null>(null);

  const applyUpdatedStocks = (updatedStocks: Record<string, number>) => {
    if (!updatedStocks || Object.keys(updatedStocks).length === 0) return;
    setLiveStockMap((prev) => {
      const next = { ...prev };
      for (const [pid, rawQty] of Object.entries(updatedStocks)) {
        const cleanQty = Math.max(0, Math.floor(Number(rawQty) || 0));
        next[pid] = { stockQty: cleanQty, isAvailable: cleanQty > 0 };
      }
      return next;
    });
    // Prune or cap cart lines whose remaining stock dropped below requested qty
    setCartLines((prev) => {
      const remainingByPid = new Map<string, number>();
      for (const [pid, rawQty] of Object.entries(updatedStocks)) {
        remainingByPid.set(pid, Math.max(0, Math.floor(Number(rawQty) || 0)));
      }
      const nextLines: StorefrontCartLine[] = [];
      for (const line of prev) {
        if (!remainingByPid.has(line.productId)) {
          nextLines.push(line);
          continue;
        }
        const rem = remainingByPid.get(line.productId) ?? 0;
        if (rem <= 0) continue;
        const take = Math.min(line.qty, rem);
        if (take > 0) {
          nextLines.push({ ...line, qty: take });
          remainingByPid.set(line.productId, rem - take);
        }
      }
      return nextLines;
    });
  };

  const cartSummary = useMemo(() => computeStorefrontCartSummary(cartLines), [cartLines]);
  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of cartLines) {
      map.set(l.productId, (map.get(l.productId) ?? 0) + l.qty);
    }
    return map;
  }, [cartLines]);

  const canUseOnlineWaCart =
    !compactMobilePreview &&
    !embeddedPreview &&
    Boolean(landingPage.whatsappNumber?.trim()) &&
    profile.catalogMode !== 'KOST_ROOMS' &&
    profile.catalogMode !== 'ASSET_BOOKING';

  const handleReserveOrderAndPrepareWa = async () => {
    if (cartLines.length === 0 || reservingOrder) return;
    setReserveOrderError(null);
    setReservingOrder(true);
    try {
      const qtyByProduct = new Map<string, number>();
      for (const line of cartLines) {
        qtyByProduct.set(line.productId, (qtyByProduct.get(line.productId) ?? 0) + line.qty);
      }
      const itemsPayload = Array.from(qtyByProduct.entries()).map(([productId, qty]) => ({
        productId,
        qty,
      }));

      const res = await fetch(
        `/api/public/toko/${encodeURIComponent(landingPage.slug)}/reserve-order`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: itemsPayload,
            customerName: buyerName.trim() || undefined,
            fulfillmentMode,
            deliveryAddress: fulfillmentMode === 'DELIVERY' ? deliveryAddress.trim() || undefined : undefined,
            notes: orderNotes.trim() || undefined,
          }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        orderRef?: string;
        updatedStocks?: Record<string, number>;
        error?: string;
      };

      if (data.updatedStocks) {
        applyUpdatedStocks(data.updatedStocks);
      }

      if (!res.ok || !data.ok) {
        setReserveOrderError(
          data.error || 'Maaf, stok produk di keranjang baru saja habis dibeli pelanggan lain.'
        );
        return;
      }

      const orderRef = data.orderRef || 'ORD';
      const combinedNotes = [
        `Kode Pesanan: ${orderRef}`,
        orderNotes.trim(),
      ]
        .filter(Boolean)
        .join(' · ');

      const finalWaUrl =
        buildStorefrontWhatsAppOrderUrl(landingPage.whatsappNumber, {
          businessName: landingPage.heroTitle || tenant.name,
          lines: cartLines,
          customerName: buyerName,
          fulfillmentMode,
          deliveryAddress,
          notes: combinedNotes,
        }) || '';

      setConfirmedOrder({
        orderRef,
        waUrl: finalWaUrl,
        totalQty: cartSummary.totalQty,
        subtotal: cartSummary.subtotal,
      });
      setCartLines([]);
    } catch {
      setReserveOrderError('Koneksi terputus saat mengunci stok. Silakan coba lagi.');
    } finally {
      setReservingOrder(false);
    }
  };

  const safeLogoUrl = !logoImgError
    ? sanitizeExternalUrl(landingPage.logoUrl || tenant.logoUrl, { allowDataImage: true })
    : null;
  const safeMapsUrl = sanitizeExternalUrl(landingPage.googleMapsUrl, { allowDataImage: false });

  const waPrimaryUrl = buildWhatsappDirectUrl(
    landingPage.whatsappNumber,
    profile.waPrimaryGreeting(landingPage.heroTitle || tenant.name)
  );

  const sortedBoardingRooms = useMemo(() => {
    const rank = (status: string) =>
      status === 'AVAILABLE' ? 0 : status === 'OCCUPIED' ? 1 : 2;
    return [...boardingRooms].sort((a, b) => rank(a.status) - rank(b.status));
  }, [boardingRooms]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((item) => {
      if (selectedCategory !== 'ALL' && item.categoryName !== selectedCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, selectedCategory, searchQuery]);

  const tenantInitials = (landingPage.heroTitle || tenant.name || 'UM')
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w))
    .slice(0, 2)
    .map((w) => w.replace(/^[^a-zA-Z0-9]+/, '')[0]?.toUpperCase() || '')
    .join('');

  const socialEntries = useMemo(() => {
    const links = landingPage.socialLinksJson ?? {};
    const out: Array<{ label: string; url: string }> = [];
    const ig = sanitizeExternalUrl(links.instagram, { allowDataImage: false });
    const tt = sanitizeExternalUrl(links.tiktok, { allowDataImage: false });
    const fb = sanitizeExternalUrl(links.facebook, { allowDataImage: false });
    const web = sanitizeExternalUrl(links.website, { allowDataImage: false });
    if (ig) out.push({ label: 'Instagram', url: ig });
    if (tt) out.push({ label: 'TikTok', url: tt });
    if (fb) out.push({ label: 'Facebook', url: fb });
    if (web) out.push({ label: 'Website', url: web });
    return out;
  }, [landingPage.socialLinksJson]);

  const containerPad = isCompactFrame ? 'px-4' : 'px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto';
  const showKostRooms = profile.catalogMode === 'KOST_ROOMS';
  const showSpecializedAssets =
    profile.catalogMode === 'ASSET_BOOKING' && specializedAssets.length > 0;

  return (
    <div
      className={`min-h-full ${theme.pageBgClass} ${theme.bodyTextClass} font-sans antialiased selection:bg-emerald-100 selection:text-emerald-950`}
    >
      {/* Preview Draft Notice Bar */}
      {payload.isPreview && !landingPage.isPublished && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-semibold text-amber-900">
          Mode Pratinjau (Draft) · Halaman ini belum dipublikasikan ke pengunjung umum.
        </div>
      )}

      {/* Top Brand Header */}
      <header className={`${theme.surfaceBgClass} border-b ${theme.borderClass} sticky top-0 z-20`}>
        <div className={`${containerPad} h-16 flex items-center justify-between gap-4`}>
          <div className="flex items-center gap-3 min-w-0">
            {safeLogoUrl ? (
              <img
                src={safeLogoUrl}
                alt={`Logo ${landingPage.heroTitle}`}
                onError={() => setLogoImgError(true)}
                className={`w-9 h-9 rounded-lg object-cover border ${theme.borderClass} shrink-0`}
              />
            ) : (
              <div
                className={`w-9 h-9 rounded-lg ${theme.accentBgClass} ${theme.ctaTextClass} flex items-center justify-center text-xs font-bold tracking-tight shrink-0`}
              >
                {tenantInitials || <Store className="w-4 h-4" strokeWidth={1.75} />}
              </div>
            )}
            <div className="min-w-0">
              <p className={`text-sm font-bold ${theme.headingTextClass} truncate leading-tight`}>
                {landingPage.heroTitle || tenant.name}
              </p>
              <p className={`text-[11px] ${theme.mutedTextClass} truncate`}>
                {profile.verticalLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isCompactFrame && (
              <nav className="hidden md:flex items-center gap-5 mr-2 text-xs font-semibold">
                <a href="/jelajah" className={`${theme.mutedTextClass} hover:underline`}>
                  Jelajah Toko
                </a>
                {vis.catalog && (
                  <a href="#katalog" className={`${theme.mutedTextClass} hover:underline`}>
                    Katalog
                  </a>
                )}
                {vis.about && (
                  <a href="#tentang" className={`${theme.mutedTextClass} hover:underline`}>
                    Tentang
                  </a>
                )}
                {vis.location && (
                  <a href="#lokasi" className={`${theme.mutedTextClass} hover:underline`}>
                    Lokasi
                  </a>
                )}
              </nav>
            )}
            {!isCompactFrame && (
              <div className="hidden sm:block">
                <PWAInstallButton variant="subtle" className="min-h-[36px] px-3 py-1.5 text-xs" />
              </div>
            )}
            {canUseStorefrontBooking && tenant.vertical === 'PET_SHOP' && (
              <button
                type="button"
                data-testid="petshop-storefront-book-btn"
                onClick={() => openBookingModal(null)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border ${theme.borderClass} ${theme.surfaceBgClass} ${theme.headingTextClass} hover:bg-stone-100`}
              >
                <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>Booking Jadwal</span>
              </button>
            )}
            {waPrimaryUrl ? (
              <a
                href={waPrimaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
              >
                <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Hubungi WA</span>
              </a>
            ) : canUseStorefrontBooking ? (
              <button
                type="button"
                onClick={() => openBookingModal(null)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
              >
                <CalendarCheck2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{showKostRooms ? 'Kirim Pesan' : 'Booking'}</span>
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* 1. Professional Hero Card & Multi-Photo Interactive Slider */}
      {vis.hero && (
        <StorefrontHeroSlider
          payload={payload}
          theme={theme}
          profile={profile}
          ownerWaLink={waPrimaryUrl}
          isCompactFrame={isCompactFrame}
          onOpenBooking={() => openBookingModal(null)}
        />
      )}

      {/* 2. Catalog / Menu / Rooms / Fleet Section (Adapted Across All 22 Verticals) */}
      {vis.catalog && (
        <section id="katalog" className={`${compactMobilePreview ? 'py-8' : 'py-14'} border-b ${theme.borderClass}`}>
          <div className={`${containerPad} space-y-6`}>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <h2
                  className={`${
                    compactMobilePreview ? 'text-xl' : 'text-2xl sm:text-3xl'
                  } font-bold tracking-[-0.02em] ${theme.headingTextClass}`}
                >
                  {profile.catalogSectionTitle}
                </h2>
                <p className={`text-sm ${theme.mutedTextClass} max-w-[60ch]`}>
                  {profile.catalogSectionSubtitle}
                </p>
              </div>

              {!showKostRooms && !showSpecializedAssets && products.length > 4 && (
                <div className="relative w-full sm:w-64">
                  <Search
                    className={`w-4 h-4 ${theme.mutedTextClass} absolute left-3 top-1/2 -translate-y-1/2`}
                    strokeWidth={1.75}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari produk atau layanan..."
                    aria-label="Cari produk atau layanan"
                    className={`w-full pl-9 pr-3 py-2 rounded-lg border ${theme.borderClass} ${theme.surfaceBgClass} text-xs ${theme.headingTextClass} focus:outline-none focus:ring-2 focus:ring-emerald-600/30`}
                  />
                </div>
              )}
            </div>

            {/* KOST & KONTRAKAN: Real-Time Room Cards */}
            {showKostRooms ? (
              boardingRooms.length === 0 ? (
                <div className={`rounded-xl border ${theme.borderClass} ${theme.surfaceBgClass} p-8 text-center space-y-2`}>
                  <BedDouble className={`w-7 h-7 mx-auto ${theme.mutedTextClass}`} strokeWidth={1.75} />
                  <p className={`text-sm font-semibold ${theme.headingTextClass}`}>
                    Daftar kamar sedang diperbarui
                  </p>
                  <p className={`text-xs ${theme.mutedTextClass}`}>
                    Silakan hubungi pengelola via WhatsApp untuk info ketersediaan kamar terbaru.
                  </p>
                </div>
              ) : (
                <div
                  className={`grid grid-cols-1 ${
                    compactMobilePreview ? '' : embeddedPreview ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
                  } gap-4`}
                >
                  {sortedBoardingRooms.map((room) => {
                    const isAvail = room.status === 'AVAILABLE';
                    const roomLabel = `Kamar ${room.roomNumber} (${room.roomType})`;
                    const roomWa = buildWhatsappDirectUrl(
                      landingPage.whatsappNumber,
                      profile.waItemMessage(
                        landingPage.heroTitle || tenant.name,
                        roomLabel,
                        `${formatRupiah(room.monthlyPrice)}/bln`
                      )
                    );
                    const safeRoomImg = sanitizeExternalUrl(room.imageUrl, {
                      allowDataImage: true,
                    });
                    return (
                      <article
                        key={room.id}
                        className={`rounded-xl border ${theme.borderClass} ${theme.surfaceBgClass} overflow-hidden flex flex-col justify-between`}
                      >
                        <div>
                          {safeRoomImg && (
                            <div
                              className={`aspect-[16/10] ${theme.surfaceSubtleClass} border-b ${theme.borderClass} overflow-hidden`}
                            >
                              <img
                                src={safeRoomImg}
                                alt={roomLabel}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          )}
                          <div className="p-5 space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className={`text-xs font-mono font-semibold ${theme.mutedTextClass}`}>
                                  Unit {room.roomNumber}
                                </p>
                                <h3 className={`text-base font-bold ${theme.headingTextClass}`}>
                                  {room.roomType}
                                </h3>
                              </div>
                              <span
                                className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border ${
                                  isAvail
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-stone-100 text-stone-600 border-stone-200'
                                }`}
                              >
                                {isAvail ? 'Kosong' : room.status === 'OCCUPIED' ? 'Terisi' : 'Perbaikan'}
                              </span>
                            </div>

                            {room.facilities && (
                              <p className={`text-xs ${theme.mutedTextClass} leading-relaxed`}>
                                {room.facilities}
                              </p>
                            )}

                            <div className={`pt-3 border-t ${theme.borderClass}`}>
                              <p className={`text-lg font-bold font-mono tabular-nums ${theme.headingTextClass}`}>
                                {formatRupiah(room.monthlyPrice)}
                                <span className={`text-xs font-sans font-normal ${theme.mutedTextClass}`}>
                                  {' '}
                                  / bulan
                                </span>
                              </p>
                              {room.annualPrice && Number(room.annualPrice) > 0 && (
                                <p className={`text-xs font-mono tabular-nums ${theme.mutedTextClass} mt-0.5`}>
                                  Tahunan: {formatRupiah(room.annualPrice)}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="px-5 pb-5 flex flex-col gap-2">
                          {roomWa ? (
                            <>
                              <a
                                href={roomWa}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors ${
                                  isAvail
                                    ? `${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`
                                    : `border ${theme.borderClass} ${theme.mutedTextClass}`
                                }`}
                              >
                                <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>
                                  {isAvail ? `Hubungi Pemilik via WA` : 'Tanya Daftar Tunggu (WA)'}
                                </span>
                              </a>
                              {canUseStorefrontBooking && (
                                <button
                                  type="button"
                                  data-testid={`kost-room-inquiry-btn-${room.id}`}
                                  onClick={() =>
                                    openBookingModal({
                                      bookingType: 'KOST_INQUIRY',
                                      resourceId: room.id,
                                      resourceLabel: roomLabel,
                                    })
                                  }
                                  className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] py-2 px-3 rounded-lg text-xs font-semibold border ${theme.borderClass} ${theme.surfaceSubtleClass} ${theme.headingTextClass} hover:opacity-90 transition-opacity`}
                                >
                                  <CalendarCheck2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>Kirim Pesan Booking Kamar</span>
                                </button>
                              )}
                            </>
                          ) : canUseStorefrontBooking ? (
                            <button
                              type="button"
                              data-testid={`kost-room-inquiry-btn-${room.id}`}
                              onClick={() =>
                                openBookingModal({
                                  bookingType: 'KOST_INQUIRY',
                                  resourceId: room.id,
                                  resourceLabel: roomLabel,
                                })
                              }
                              className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors ${
                                isAvail
                                  ? `${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`
                                  : `border ${theme.borderClass} ${theme.headingTextClass}`
                              }`}
                            >
                              <CalendarCheck2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>
                                {isAvail
                                  ? `Kirim Pesan Booking Kamar ${room.roomNumber}`
                                  : 'Kirim Pesan Daftar Tunggu'}
                              </span>
                            </button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            ) : showSpecializedAssets ? (
              /* RENTAL / LAPANGAN / HOMESTAY / GARASI: Real-Time Asset Booking Cards */
              <div
                className={`grid grid-cols-1 ${
                  compactMobilePreview ? '' : 'sm:grid-cols-2 lg:grid-cols-3'
                } gap-4`}
              >
                {specializedAssets.map((asset) => {
                  const assetWa = buildWhatsappDirectUrl(
                    landingPage.whatsappNumber,
                    profile.waItemMessage(
                      landingPage.heroTitle || tenant.name,
                      asset.title,
                      `${formatRupiah(asset.rateAmount)} ${asset.rateLabel}`
                    )
                  );
                  const safeAssetImg = sanitizeExternalUrl(asset.imageUrl, {
                    allowDataImage: true,
                  });
                  return (
                    <article
                      key={asset.id}
                      className={`rounded-xl border ${theme.borderClass} ${theme.surfaceBgClass} overflow-hidden flex flex-col justify-between`}
                    >
                      <div>
                        {safeAssetImg && (
                          <div
                            className={`aspect-[16/10] ${theme.surfaceSubtleClass} border-b ${theme.borderClass} overflow-hidden`}
                          >
                            <img
                              src={safeAssetImg}
                              alt={asset.title}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          </div>
                        )}
                        <div className="p-5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className={`text-base font-bold ${theme.headingTextClass}`}>
                                {asset.title}
                              </h3>
                              <p className={`text-xs ${theme.mutedTextClass}`}>{asset.subtitle}</p>
                            </div>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${
                                asset.isAvailable
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-stone-100 text-stone-600 border-stone-200'
                              }`}
                            >
                              {asset.statusLabel}
                            </span>
                          </div>
                          <p className={`text-lg font-bold font-mono tabular-nums ${theme.headingTextClass} pt-2 border-t ${theme.borderClass}`}>
                            {formatRupiah(asset.rateAmount)}
                            <span className={`text-xs font-sans font-normal ${theme.mutedTextClass}`}>
                              {' '}
                              {asset.rateLabel}
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="px-5 pb-5 flex flex-col gap-2">
                        {canUseStorefrontBooking && (
                          <button
                            type="button"
                            data-testid={`asset-booking-btn-${asset.id}`}
                            onClick={() =>
                              openBookingModal({
                                bookingType: 'SCHEDULE_BOOKING',
                                resourceId: asset.id,
                                resourceLabel: asset.title,
                              })
                            }
                            className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
                          >
                            <CalendarClock className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Booking Jadwal Online</span>
                          </button>
                        )}
                        {assetWa && (
                          <a
                            href={assetWa}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                              canUseStorefrontBooking
                                ? `border ${theme.borderClass} ${theme.surfaceSubtleClass} ${theme.headingTextClass}`
                                : `${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`
                            }`}
                          >
                            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>{canUseStorefrontBooking ? 'Tanya via WhatsApp' : profile.itemActionLabel}</span>
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              /* RETAIL, CULINARY, AGRO, SERVICES, PRE-ORDER: Filterable Product/Service Grid */
              <div className="space-y-5">
                {categories.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('ALL')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 ${
                        selectedCategory === 'ALL'
                          ? `${theme.accentBgClass} border-transparent ${theme.ctaTextClass}`
                          : `${theme.surfaceBgClass} ${theme.borderClass} ${theme.mutedTextClass}`
                      }`}
                    >
                      Semua ({products.length})
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 ${
                          selectedCategory === cat
                            ? `${theme.accentBgClass} border-transparent ${theme.ctaTextClass}`
                            : `${theme.surfaceBgClass} ${theme.borderClass} ${theme.mutedTextClass}`
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}

                {filteredProducts.length === 0 ? (
                  <div className={`rounded-xl border ${theme.borderClass} ${theme.surfaceBgClass} p-8 text-center space-y-2`}>
                    <Package className={`w-7 h-7 mx-auto ${theme.mutedTextClass}`} strokeWidth={1.75} />
                    <p className={`text-sm font-semibold ${theme.headingTextClass}`}>
                      Belum ada produk atau layanan yang cocok
                    </p>
                    <p className={`text-xs ${theme.mutedTextClass}`}>
                      Hubungi kami langsung lewat WhatsApp untuk menanyakan ketersediaan terbaru.
                    </p>
                  </div>
                ) : (
                  <div
                    className={`grid grid-cols-1 ${
                      compactMobilePreview ? '' : embeddedPreview ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
                    } gap-4`}
                  >
                    {filteredProducts.map((item) => {
                      const itemWa = buildWhatsappDirectUrl(
                        landingPage.whatsappNumber,
                        profile.waItemMessage(
                          landingPage.heroTitle || tenant.name,
                          item.name,
                          `${formatRupiah(item.sellingPrice)}/${item.unit}`
                        )
                      );
                      const liveStock = liveStockMap[item.id];
                      const stockNum = liveStock
                        ? liveStock.stockQty
                        : Math.max(0, Number(item.stockQty || 0));
                      const effectiveAvailable = liveStock ? liveStock.isAvailable : item.isAvailable;
                      const isTrackedStock = Boolean(item.trackStock);
                      const isOutOfStock = !effectiveAvailable || (isTrackedStock && stockNum <= 0);
                      const showStockMeta =
                        isTrackedStock ||
                        profile.catalogMode === 'RETAIL_WHOLESALE' ||
                        profile.catalogMode === 'AGRO_HARVEST';

                      return (
                        <article
                          key={item.id}
                          data-testid={`storefront-product-card-${item.id}`}
                          className={`rounded-xl border ${theme.borderClass} ${theme.surfaceBgClass} overflow-hidden flex flex-col justify-between ${
                            isOutOfStock ? 'opacity-80' : ''
                          }`}
                        >
                          <div>
                            {item.imageUrl && (
                              <div className={`aspect-[16/10] ${theme.surfaceSubtleClass} border-b ${theme.borderClass} overflow-hidden relative`}>
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className={`w-full h-full object-cover ${
                                    isOutOfStock ? 'grayscale-[40%] opacity-70' : ''
                                  }`}
                                  loading="lazy"
                                />
                              </div>
                            )}
                            <div className="p-4 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`text-[11px] font-semibold ${theme.mutedTextClass} truncate`}>
                                  {item.categoryName}
                                </span>
                                {isOutOfStock ? (
                                  <span
                                    data-testid={`storefront-oos-badge-${item.id}`}
                                    className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700 shrink-0"
                                  >
                                    Stok Habis
                                  </span>
                                ) : isTrackedStock && stockNum <= 3 ? (
                                  <span
                                    data-testid={`storefront-low-stock-badge-${item.id}`}
                                    className="inline-flex items-center text-[10px] font-bold font-mono tabular-nums px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 shrink-0"
                                  >
                                    Sisa {stockNum}
                                  </span>
                                ) : item.wholesaleBadge ? (
                                  <span
                                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${theme.accentBorderClass} ${theme.accentSoftBgClass} ${theme.accentTextClass} shrink-0`}
                                  >
                                    <Tag className="w-2.5 h-2.5" strokeWidth={1.75} />
                                    {item.wholesaleBadge}
                                  </span>
                                ) : null}
                              </div>
                              <h3 className={`text-sm font-bold ${theme.headingTextClass} leading-snug`}>
                                {item.name}
                                {item.sizeLabel ? ` · ${item.sizeLabel}` : ''}
                              </h3>
                              {item.description && (
                                <p className={`text-xs ${theme.mutedTextClass} line-clamp-2 leading-relaxed`}>
                                  {item.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className={`px-4 pb-4 pt-3 border-t ${theme.borderClass} space-y-2.5`}>
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <p className={`text-base font-bold font-mono tabular-nums ${theme.headingTextClass}`}>
                                  {formatRupiah(item.sellingPrice)}
                                </p>
                                <p className={`text-[11px] ${theme.mutedTextClass} font-mono tabular-nums`}>
                                  per {item.unit}
                                  {isOutOfStock
                                    ? ' · Stok 0'
                                    : showStockMeta && stockNum > 0
                                      ? ` · Stok ${stockNum}`
                                      : ''}
                                </p>
                              </div>
                              {isOutOfStock ? (
                                <button
                                  type="button"
                                  disabled
                                  data-testid={`storefront-oos-btn-${item.id}`}
                                  className="inline-flex items-center justify-center min-h-[38px] px-3 py-2 rounded-lg text-xs font-semibold bg-stone-100 text-stone-400 border border-stone-200 cursor-not-allowed shrink-0"
                                >
                                  Stok Habis
                                </button>
                              ) : canUseOnlineWaCart ? (() => {
                                const qtyInCart = cartQtyMap.get(item.id) ?? 0;
                                const canIncrementMore = !isTrackedStock || qtyInCart < stockNum;
                                const hasOptions = Boolean(
                                  (item.variants?.length ?? 0) > 0 ||
                                    (item.modifierGroups?.length ?? 0) > 0
                                );
                                const cartPayload = {
                                  productId: item.id,
                                  name: item.name,
                                  unit: item.unit,
                                  unitPrice: item.sellingPrice,
                                };

                                if (hasOptions) {
                                  return (
                                    <button
                                      type="button"
                                      data-testid={`storefront-add-cart-${item.id}`}
                                      disabled={!canIncrementMore}
                                      onClick={() => setPickingOptionsItem(item)}
                                      className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass} disabled:opacity-50 shrink-0`}
                                    >
                                      <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                                      <span>
                                        {qtyInCart > 0 ? `Pilih Lagi (${qtyInCart})` : 'Pilih Opsi'}
                                      </span>
                                    </button>
                                  );
                                }

                                return qtyInCart > 0 ? (
                                  <div
                                    data-testid={`storefront-qty-stepper-${item.id}`}
                                    className={`inline-flex items-center gap-1 rounded-lg border ${theme.accentBorderClass} ${theme.accentSoftBgClass} p-0.5 shrink-0`}
                                  >
                                    <button
                                      type="button"
                                      aria-label={`Kurangi ${item.name}`}
                                      onClick={() =>
                                        setCartLines((prev) =>
                                          upsertStorefrontCartLine(prev, cartPayload, -1)
                                        )
                                      }
                                      className={`w-8 h-8 rounded-md flex items-center justify-center ${theme.accentTextClass} hover:bg-white/70 transition-colors`}
                                    >
                                      <Minus className="w-3.5 h-3.5" strokeWidth={2} />
                                    </button>
                                    <span
                                      className={`min-w-[24px] text-center text-xs font-mono font-bold tabular-nums ${theme.headingTextClass}`}
                                    >
                                      {qtyInCart}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`Tambah ${item.name}`}
                                      disabled={!canIncrementMore}
                                      onClick={() => {
                                        if (!canIncrementMore) return;
                                        setCartLines((prev) =>
                                          upsertStorefrontCartLine(prev, cartPayload, 1)
                                        );
                                      }}
                                      className={`w-8 h-8 rounded-md flex items-center justify-center ${theme.accentBgClass} ${theme.ctaTextClass} disabled:opacity-40 disabled:cursor-not-allowed transition-colors`}
                                    >
                                      <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    data-testid={`storefront-add-cart-${item.id}`}
                                    onClick={() =>
                                      setCartLines((prev) =>
                                        upsertStorefrontCartLine(prev, cartPayload, 1)
                                      )
                                    }
                                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass} shrink-0`}
                                  >
                                    <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                                    <span>Pesan</span>
                                  </button>
                                );
                              })() : itemWa ? (
                                <a
                                  href={itemWa}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass} shrink-0`}
                                >
                                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>{profile.itemActionLabel}</span>
                                </a>
                              ) : null}
                            </div>

                            {/* Custom Cake / Food Builder CTA */}
                            {canUseStorefrontBooking && bookingCapability === 'CUSTOM_CAKE_ORDER' && (
                              <button
                                type="button"
                                data-testid={`bakery-custom-order-btn-${item.id}`}
                                onClick={() =>
                                  openBookingModal({
                                    bookingType: 'CUSTOM_CAKE_ORDER',
                                    resourceId: item.id,
                                    resourceLabel: item.name,
                                  })
                                }
                                className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-2 rounded-lg border ${theme.accentBorderClass} ${theme.accentSoftBgClass} ${theme.accentTextClass} text-xs font-semibold hover:opacity-90 transition-opacity`}
                              >
                                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Pesan &amp; Kustom Isian</span>
                              </button>
                            )}

                            {/* Synced Schedule Booking CTA for Service Verticals */}
                            {canUseStorefrontBooking && bookingCapability === 'SCHEDULE_BOOKING' && (
                              <button
                                type="button"
                                data-testid={`service-booking-btn-${item.id}`}
                                onClick={() =>
                                  openBookingModal({
                                    bookingType: 'SCHEDULE_BOOKING',
                                    resourceId: item.id,
                                    resourceLabel: item.name,
                                  })
                                }
                                className={`w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-2 rounded-lg border ${theme.accentBorderClass} ${theme.accentSoftBgClass} ${theme.accentTextClass} text-xs font-semibold hover:opacity-90 transition-opacity`}
                              >
                                <CalendarClock className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Booking Jadwal Layanan</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 3. Highlights & About Section (Varied 2-Column Editorial Rhythm) */}
      {(vis.highlights || vis.about) && (
        <section
          id="tentang"
          className={`${isCompactFrame ? 'py-8' : 'py-14'} ${theme.surfaceBgClass} border-b ${theme.borderClass}`}
        >
          <div
            className={`${containerPad} grid grid-cols-1 ${
              isCompactFrame ? '' : 'lg:grid-cols-12'
            } gap-8 ${isCompactFrame ? '' : 'lg:gap-12'} items-start`}
          >
            {vis.about && (
              <div className={`${isCompactFrame ? '' : vis.highlights ? 'lg:col-span-6' : 'lg:col-span-12'} space-y-3`}>
                <p className={`text-xs font-semibold uppercase tracking-[0.12em] ${theme.accentTextClass}`}>
                  Tentang Usaha
                </p>
                <h2 className={`text-2xl font-bold tracking-[-0.02em] ${theme.headingTextClass}`}>
                  Mengenal {landingPage.heroTitle || tenant.name}
                </h2>
                <p className={`text-sm leading-relaxed max-w-[65ch] whitespace-pre-line ${theme.bodyTextClass}`}>
                  {landingPage.aboutText || profile.defaultSubtitle}
                </p>
              </div>
            )}

            {vis.highlights && (landingPage.highlightsJson?.length ?? 0) > 0 && (
              <div className={`${isCompactFrame ? '' : vis.about ? 'lg:col-span-6' : 'lg:col-span-12'} space-y-4`}>
                <h3 className={`text-lg font-bold ${theme.headingTextClass}`}>
                  {profile.highlightsTitle}
                </h3>
                <ul className={`divide-y ${theme.borderClass} border-t border-b ${theme.borderClass}`}>
                  {landingPage.highlightsJson.map((point, idx) => (
                    <li key={`${idx}-${point.slice(0, 12)}`} className="py-3.5 flex items-start gap-3">
                      <span
                        className={`w-5 h-5 rounded-md ${theme.accentSoftBgClass} ${theme.accentTextClass} flex items-center justify-center shrink-0 mt-0.5`}
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2} />
                      </span>
                      <span className={`text-sm leading-relaxed ${theme.bodyTextClass}`}>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. Location, Opening Hours & Contact Section */}
      {(vis.location || vis.contact) && (
        <section id="lokasi" className={`${isCompactFrame ? 'py-8' : 'py-14'}`}>
          <div
            className={`${containerPad} grid grid-cols-1 ${
              isCompactFrame ? '' : 'md:grid-cols-12'
            } gap-6`}
          >
            {vis.location && (
              <div
                className={`${isCompactFrame ? '' : 'md:col-span-7'} rounded-xl border ${theme.borderClass} ${theme.surfaceBgClass} p-6 space-y-4`}
              >
                <div className="flex items-center gap-2">
                  <MapPin className={`w-4 h-4 ${theme.accentTextClass}`} strokeWidth={1.75} />
                  <h2 className={`text-base font-bold ${theme.headingTextClass}`}>
                    Lokasi & Jam Operasional
                  </h2>
                </div>

                {landingPage.address && (
                  <p className={`text-sm leading-relaxed ${theme.bodyTextClass}`}>
                    {landingPage.address}
                  </p>
                )}

                {safeMapsUrl && (
                  <div>
                    <a
                      href={safeMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border ${theme.borderClass} text-xs font-semibold ${theme.headingTextClass} hover:opacity-85 transition-opacity`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Buka Petunjuk Arah di Google Maps</span>
                    </a>
                  </div>
                )}

                {(landingPage.openingHoursJson?.length ?? 0) > 0 && (
                  <div className={`pt-4 border-t ${theme.borderClass} space-y-2`}>
                    <p className={`flex items-center gap-1.5 text-xs font-semibold ${theme.mutedTextClass}`}>
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Jam Buka</span>
                    </p>
                    <dl className="space-y-1.5">
                      {landingPage.openingHoursJson.map((row, idx) => (
                        <div
                          key={`${row.day}-${idx}`}
                          className="flex items-center justify-between gap-4 text-xs"
                        >
                          <dt className={`font-medium ${theme.bodyTextClass}`}>{row.day}</dt>
                          <dd className={`font-mono tabular-nums ${row.isClosed ? 'text-rose-700' : theme.headingTextClass}`}>
                            {row.isClosed ? 'Tutup' : row.hours}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </div>
            )}

            {vis.contact && (
              <div
                className={`${isCompactFrame ? '' : 'md:col-span-5'} rounded-xl border ${theme.borderClass} ${theme.surfaceBgClass} p-6 flex flex-col justify-between gap-5`}
              >
                <div className="space-y-3">
                  <h2 className={`text-base font-bold ${theme.headingTextClass}`}>
                    Kontak & Pemesanan Langsung
                  </h2>
                  <p className={`text-xs leading-relaxed ${theme.mutedTextClass}`}>
                    Ada pertanyaan mengenai harga, ketersediaan, atau pesanan khusus? Kirim pesan WhatsApp langsung ke pengelola.
                  </p>
                  {waPrimaryUrl ? (
                    <a
                      href={waPrimaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-sm font-semibold transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
                    >
                      <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                      <span>{profile.primaryCtaLabel}</span>
                    </a>
                  ) : null}
                  {canUseStorefrontBooking && (
                    <button
                      type="button"
                      onClick={() => openBookingModal(null)}
                      className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-lg text-sm font-semibold transition-colors ${
                        waPrimaryUrl
                          ? `border ${theme.borderClass} ${theme.surfaceSubtleClass} ${theme.headingTextClass} hover:opacity-90`
                          : `${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`
                      }`}
                    >
                      <CalendarCheck2 className="w-4 h-4" strokeWidth={1.75} />
                      <span>
                        {showKostRooms
                          ? 'Kirim Pesan Booking ke Pemilik'
                          : bookingCapability === 'CUSTOM_CAKE_ORDER'
                            ? 'Buat Pesanan Kue Custom'
                            : 'Booking Jadwal Online'}
                      </span>
                    </button>
                  )}
                </div>

                {socialEntries.length > 0 && (
                  <div className={`pt-4 border-t ${theme.borderClass} space-y-2`}>
                    <p className={`text-xs font-semibold ${theme.mutedTextClass}`}>Kanal Resmi</p>
                    <div className="flex flex-wrap gap-2">
                      {socialEntries.map((soc) => (
                        <a
                          key={soc.label}
                          href={soc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${theme.borderClass} text-xs font-medium ${theme.headingTextClass} hover:opacity-80`}
                        >
                          {soc.label === 'Instagram' ? (
                            <Instagram className="w-3.5 h-3.5" strokeWidth={1.75} />
                          ) : soc.label === 'Website' ? (
                            <Globe className="w-3.5 h-3.5" strokeWidth={1.75} />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          )}
                          <span>{soc.label}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Quiet, Dignified Footer */}
      <footer
        className={`border-t ${theme.borderClass} ${theme.surfaceBgClass} py-6 ${
          canUseOnlineWaCart && cartSummary.totalQty > 0 ? 'pb-24' : ''
        }`}
      >
        <div className={`${containerPad} flex flex-col sm:flex-row items-center justify-between gap-2 text-xs ${theme.mutedTextClass}`}>
          <p className="font-medium">
            {landingPage.heroTitle || tenant.name}
          </p>
          <p>Dikelola dengan KasirAkun UMKM</p>
        </div>
      </footer>

      {/* Compact Floating WhatsApp Order Cart Bar */}
      {canUseOnlineWaCart && cartSummary.totalQty > 0 && (
        <div
          data-testid="storefront-floating-cart-bar"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-lg"
        >
          <button
            type="button"
            data-testid="storefront-open-cart-btn"
            onClick={() => {
              setReserveOrderError(null);
              setConfirmedOrder(null);
              setCartOpen(true);
            }}
            className={`w-full min-h-[54px] px-4 py-3 rounded-xl shadow-lg flex items-center justify-between gap-3 transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div className="text-left min-w-0">
                <p className="text-xs font-bold leading-tight">
                  {cartSummary.totalQty} item di keranjang
                </p>
                <p className="text-[11px] opacity-90 truncate">
                  Klik untuk kirim pesanan ke WhatsApp
                </p>
              </div>
            </div>
            <span className="font-mono font-bold tabular-nums text-sm shrink-0">
              {formatRupiah(cartSummary.subtotal)}
            </span>
          </button>
        </div>
      )}

      {/* WhatsApp Order Checkout Modal */}
      {canUseOnlineWaCart && cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/50 flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang Pesan via WhatsApp"
          data-testid="storefront-wa-checkout-modal"
        >
          <div className="bg-white border border-stone-200 rounded-t-2xl sm:rounded-xl w-full max-w-md max-h-[88vh] flex flex-col overflow-hidden shadow-xl text-stone-900">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Ringkasan Pesanan · {landingPage.heroTitle || tenant.name}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Pesan langsung ke WhatsApp toko tanpa potongan komisi
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  setReserveOrderError(null);
                  setConfirmedOrder(null);
                }}
                aria-label="Tutup keranjang"
                data-testid="storefront-close-cart-btn"
                className="p-2 text-stone-400 hover:text-stone-900 rounded-lg"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {confirmedOrder ? (
              <div
                data-testid="storefront-order-confirmed"
                className="p-5 space-y-4 overflow-y-auto flex-1 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" strokeWidth={1.75} />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-bold text-stone-900">Stok Berhasil Dikunci</h4>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Stok pesanan Anda sudah diamankan di sistem toko. Lanjutkan kirim rincian ke WhatsApp pemilik agar segera diproses.
                  </p>
                </div>
                <div className="rounded-lg bg-stone-50 border border-stone-200 p-3 text-xs space-y-1.5 text-left">
                  <div className="flex items-center justify-between">
                    <span className="text-stone-500">Kode Pesanan</span>
                    <span className="font-mono font-bold text-stone-900">{confirmedOrder.orderRef}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-stone-500">Total ({confirmedOrder.totalQty} item)</span>
                    <span className="font-mono font-bold tabular-nums text-emerald-700">
                      {formatRupiah(confirmedOrder.subtotal)}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 pt-1">
                  {confirmedOrder.waUrl && (
                    <a
                      href={confirmedOrder.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="storefront-send-wa-order-link"
                      className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
                    >
                      <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                      <span>Lanjut Kirim ke WhatsApp</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedOrder(null);
                      setCartOpen(false);
                    }}
                    className="w-full min-h-[42px] px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="p-5 space-y-4 overflow-y-auto flex-1">
                  {reserveOrderError && (
                    <div
                      data-testid="storefront-stock-conflict-alert"
                      role="alert"
                      className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                      <span>{reserveOrderError}</span>
                    </div>
                  )}

                  {/* Cart items list */}
                  {cartLines.length === 0 ? (
                    <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-600">
                      Keranjang kosong karena stok item sudah habis. Silakan pilih produk lain yang masih tersedia.
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-100 border border-stone-200 rounded-lg overflow-hidden">
                      {cartLines.map((line) => {
                        const key = resolveStorefrontLineKey(line);
                        const prodMeta = products.find((p) => p.id === line.productId);
                        const liveStock = liveStockMap[line.productId];
                        const maxStock = liveStock
                          ? liveStock.stockQty
                          : Math.max(0, Number(prodMeta?.stockQty || 0));
                        const totalQtyForProd = cartQtyMap.get(line.productId) ?? line.qty;
                        const canAddMore = !prodMeta?.trackStock || totalQtyForProd < maxStock;
                        const optionSummary = [line.variantLabel, line.modifierSummary]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                        <div
                          key={key}
                          className="px-3 py-2.5 flex items-center justify-between gap-2 bg-white"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-stone-900 truncate">{line.name}</p>
                            {optionSummary && (
                              <p className="text-[11px] text-emerald-700 font-medium leading-snug mt-0.5">
                                {optionSummary}
                              </p>
                            )}
                            {line.itemNotes && (
                              <p className="text-[11px] text-stone-500 italic leading-snug">
                                Catatan: {line.itemNotes}
                              </p>
                            )}
                            <p className="text-[11px] font-mono tabular-nums text-stone-500 mt-0.5">
                              {formatRupiah(line.unitPrice)} / {line.unit}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              aria-label={`Kurangi ${line.name}`}
                              onClick={() =>
                                setCartLines((prev) => upsertStorefrontCartLine(prev, line, -1))
                              }
                              className="w-7 h-7 rounded border border-stone-200 flex items-center justify-center text-stone-700 hover:bg-stone-100"
                            >
                              {line.qty === 1 ? (
                                <Trash2 className="w-3.5 h-3.5 text-rose-600" strokeWidth={1.75} />
                              ) : (
                                <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                              )}
                            </button>
                            <span className="min-w-[20px] text-center text-xs font-mono font-bold tabular-nums">
                              {line.qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${line.name}`}
                              disabled={!canAddMore}
                              onClick={() => {
                                if (!canAddMore) return;
                                setCartLines((prev) => upsertStorefrontCartLine(prev, line, 1));
                              }}
                              className="w-7 h-7 rounded bg-emerald-600 text-white flex items-center justify-center hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Buyer Details */}
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="storefront-buyer-name"
                        className="block text-xs font-semibold text-stone-700 mb-1"
                      >
                        Nama Pemesan
                      </label>
                      <input
                        id="storefront-buyer-name"
                        type="text"
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder="Contoh: Ibu Rina"
                        className="w-full min-h-[42px] px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setFulfillmentMode('PICKUP')}
                        className={`min-h-[38px] text-xs font-semibold rounded-md transition-colors ${
                          fulfillmentMode === 'PICKUP'
                            ? 'bg-white text-stone-900 shadow-xs'
                            : 'text-stone-600'
                        }`}
                      >
                        Ambil di Toko
                      </button>
                      <button
                        type="button"
                        onClick={() => setFulfillmentMode('DELIVERY')}
                        className={`min-h-[38px] text-xs font-semibold rounded-md transition-colors ${
                          fulfillmentMode === 'DELIVERY'
                            ? 'bg-white text-stone-900 shadow-xs'
                            : 'text-stone-600'
                        }`}
                      >
                        Minta Diantar
                      </button>
                    </div>

                    {fulfillmentMode === 'DELIVERY' && (
                      <div>
                        <label
                          htmlFor="storefront-delivery-address"
                          className="block text-xs font-semibold text-stone-700 mb-1"
                        >
                          Alamat Pengantaran
                        </label>
                        <input
                          id="storefront-delivery-address"
                          type="text"
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Nama jalan, nomor rumah, patokan..."
                          className="w-full min-h-[42px] px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="storefront-order-notes"
                        className="block text-xs font-semibold text-stone-700 mb-1"
                      >
                        Catatan Pesanan (opsional)
                      </label>
                      <input
                        id="storefront-order-notes"
                        type="text"
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Contoh: Sambal dipisah, kurang es, ambil jam 12.00"
                        className="w-full min-h-[42px] px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  <div className="rounded-lg bg-stone-50 border border-stone-200 px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-stone-600">
                      Total Estimasi ({cartSummary.totalQty} item)
                    </span>
                    <span className="font-mono font-bold tabular-nums text-base text-emerald-700">
                      {formatRupiah(cartSummary.subtotal)}
                    </span>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-stone-200 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCartLines([]);
                      setReserveOrderError(null);
                      setCartOpen(false);
                    }}
                    className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-stone-600 bg-stone-100 hover:bg-stone-200 rounded-lg"
                  >
                    Kosongkan
                  </button>
                  <button
                    type="button"
                    disabled={reservingOrder || cartLines.length === 0}
                    data-testid="storefront-reserve-order-btn"
                    onClick={() => void handleReserveOrderAndPrepareWa()}
                    className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
                  >
                    {reservingOrder ? (
                      <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                    ) : (
                      <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                    )}
                    <span>
                      {reservingOrder ? 'Mengunci Stok...' : 'Kunci Stok & Pesan via WhatsApp'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Product Variant & F&B Modifier Option Picker Modal */}
      {canUseOnlineWaCart && (
        <StorefrontOptionPickerModal
          item={pickingOptionsItem}
          accentBgClass={theme.accentBgClass}
          accentHoverClass={theme.accentHoverClass}
          ctaTextClass={theme.ctaTextClass}
          onClose={() => setPickingOptionsItem(null)}
          onConfirm={(line, qty) => {
            setCartLines((prev) => upsertStorefrontCartLine(prev, line, qty));
          }}
        />
      )}

      {/* Synced Storefront Booking / Custom Cake / Kost Inquiry Modal */}
      {canUseStorefrontBooking && (
        <StorefrontBookingModal
          open={bookingModalOpen}
          payload={payload}
          bookedSlots={liveBookedSlots}
          prefill={bookingPrefill}
          onClose={() => setBookingModalOpen(false)}
          onBookingSuccess={(_booking, nextSlots) => {
            setLiveBookedSlots(nextSlots);
          }}
          onBookedSlotsSync={(nextSlots) => {
            setLiveBookedSlots(nextSlots);
          }}
        />
      )}
    </div>
  );
}
