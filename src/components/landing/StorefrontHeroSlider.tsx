import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Images,
  MapPin,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import type { PublicTenantLandingPayload } from '../../types/domain';
import type { LandingThemeTokens, VerticalLandingProfile } from '../../lib/landing/landing-presets';
import { getBookingCtaLabel, resolveLandingBookingCapability } from '../../lib/landing/booking-engine';

export interface HeroSlideItem {
  url: string;
  caption: string;
  tag?: string;
}

interface StorefrontHeroSliderProps {
  payload: PublicTenantLandingPayload;
  theme: LandingThemeTokens;
  profile: VerticalLandingProfile;
  ownerWaLink: string | null;
  isCompactFrame?: boolean;
  onOpenBooking: () => void;
}

export const StorefrontHeroSlider: React.FC<StorefrontHeroSliderProps> = ({
  payload,
  theme,
  profile,
  ownerWaLink,
  isCompactFrame = false,
  onOpenBooking,
}) => {
  const { landingPage, tenant, boardingRooms, products, specializedAssets, availableRoomsCount } =
    payload;
  const bookingCapability =
    payload.bookingCapability ?? resolveLandingBookingCapability(tenant.vertical);
  const bookingEnabled = payload.bookingEnabled !== false && landingPage.bookingEnabled !== false;

  const slides: HeroSlideItem[] = useMemo(() => {
    const collected: HeroSlideItem[] = [];
    const seen = new Set<string>();
    const addSlide = (url: string | null | undefined, caption: string, tag?: string) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      collected.push({ url, caption, tag });
    };

    if (landingPage.heroImageUrl) {
      addSlide(landingPage.heroImageUrl, landingPage.heroTitle || tenant.name, 'Utama');
    }
    for (const g of landingPage.galleryImagesJson ?? []) {
      addSlide(g.url, g.caption || `Galeri ${tenant.name}`, 'Galeri');
    }
    for (const r of boardingRooms) {
      if (r.imageUrl) {
        addSlide(
          r.imageUrl,
          `Kamar ${r.roomNumber} · ${r.roomType}`,
          r.status === 'AVAILABLE' ? 'Tersedia' : 'Terisi'
        );
      }
    }
    for (const p of products.slice(0, 6)) {
      if (p.imageUrl) {
        addSlide(p.imageUrl, p.name, p.categoryName);
      }
    }
    return collected.slice(0, 10);
  }, [landingPage, tenant.name, boardingRooms, products]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setActiveIndex(0);
  }, [slides.length]);

  useEffect(() => {
    if (slides.length <= 1 || paused) return undefined;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, [slides.length, paused]);

  const currentSlide = slides[activeIndex] ?? null;
  const bookingCtaLabel = getBookingCtaLabel(bookingCapability, tenant.vertical);

  const openHoursSummary = useMemo(() => {
    const openDay = (landingPage.openingHoursJson ?? []).find((h) => !h.isClosed);
    return openDay ? `${openDay.day}: ${openDay.hours}` : null;
  }, [landingPage.openingHoursJson]);

  const metricSummary = useMemo(() => {
    if (tenant.vertical === 'KOST_KONTRAKAN') {
      return `${availableRoomsCount} kamar siap huni dari ${boardingRooms.length} unit`;
    }
    if (specializedAssets.length > 0) {
      const avail = specializedAssets.filter((a) => a.isAvailable).length;
      return `${avail} unit/jadwal aktif siap dibooking`;
    }
    if (products.length > 0) {
      return `${products.length} pilihan menu & produk tersedia`;
    }
    return profile.verticalLabel;
  }, [
    tenant.vertical,
    availableRoomsCount,
    boardingRooms.length,
    specializedAssets,
    products.length,
    profile.verticalLabel,
  ]);

  return (
    <section
      data-testid="storefront-hero-section"
      className={`${isCompactFrame ? 'px-4 py-5' : 'max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-6'}`}
    >
      <div className={`rounded-2xl border ${theme.borderClass} ${theme.surfaceBgClass} shadow-sm overflow-hidden`}>
        <div className={`grid grid-cols-1 ${isCompactFrame ? '' : 'lg:grid-cols-12'}`}>
          {/* Left: Brand Identity & High-Clarity Hero Card */}
          <div className={`${isCompactFrame ? 'p-5' : 'lg:col-span-6 p-6 sm:p-8 lg:p-10'} flex flex-col justify-between gap-6`}>
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${theme.accentSoftBgClass} ${theme.accentTextClass} ${theme.accentBorderClass}`}
                >
                  <Sparkles className="w-3 h-3" strokeWidth={1.75} />
                  <span>{profile.verticalLabel}</span>
                </span>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md ${theme.surfaceSubtleClass} ${theme.bodyTextClass} text-[11px] font-medium`}>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>{metricSummary}</span>
                </span>
              </div>

              <div className="space-y-2.5">
                <h1
                  className={`${
                    isCompactFrame ? 'text-2xl' : 'text-2xl sm:text-3xl lg:text-[2.15rem]'
                  } font-extrabold tracking-[-0.025em] ${theme.headingTextClass} leading-[1.15]`}
                >
                  {landingPage.heroTitle || tenant.name}
                </h1>
                {landingPage.heroSubtitle && (
                  <p className={`text-sm sm:text-[15px] ${theme.bodyTextClass} leading-relaxed max-w-xl`}>
                    {landingPage.heroSubtitle}
                  </p>
                )}
              </div>

              {/* Compact Location & Hours Row */}
              <div className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs ${theme.mutedTextClass} pt-1`}>
                {(landingPage.address || tenant.address) && (
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <MapPin className="w-3.5 h-3.5 opacity-70 shrink-0" strokeWidth={1.75} />
                    <span className="truncate max-w-[260px]">
                      {landingPage.address || tenant.address}
                    </span>
                  </span>
                )}
                {openHoursSummary && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 opacity-70 shrink-0" strokeWidth={1.75} />
                    <span>{openHoursSummary}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Primary CTA Buttons */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {bookingEnabled && bookingCapability !== 'CATALOG_ORDER' && (
                  <button
                    type="button"
                    data-testid="storefront-hero-booking-btn"
                    onClick={onOpenBooking}
                    className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
                  >
                    <CalendarCheck2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>{bookingCtaLabel}</span>
                  </button>
                )}

                {ownerWaLink ? (
                  <a
                    href={ownerWaLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="storefront-hero-wa-btn"
                    className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                      bookingEnabled && bookingCapability !== 'CATALOG_ORDER'
                        ? `${theme.surfaceSubtleClass} ${theme.headingTextClass} border ${theme.borderClass} hover:opacity-90`
                        : `${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass} shadow-sm`
                    }`}
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>
                      {tenant.vertical === 'KOST_KONTRAKAN'
                        ? 'Hubungi Pemilik via WA'
                        : 'Chat WhatsApp'}
                    </span>
                  </a>
                ) : bookingEnabled && bookingCapability === 'CATALOG_ORDER' ? (
                  <button
                    type="button"
                    data-testid="storefront-hero-inquiry-fallback-btn"
                    onClick={onOpenBooking}
                    className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-colors ${theme.accentBgClass} ${theme.accentHoverClass} ${theme.ctaTextClass}`}
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>Kirim Pesan ke Pemilik</span>
                  </button>
                ) : (
                  <a
                    href="#katalog"
                    className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold ${theme.surfaceSubtleClass} ${theme.headingTextClass} border ${theme.borderClass} hover:opacity-90 transition-colors`}
                  >
                    <span>
                      {tenant.vertical === 'KOST_KONTRAKAN'
                        ? 'Lihat Daftar Kamar'
                        : 'Lihat Katalog'}
                    </span>
                  </a>
                )}
              </div>

              {(landingPage.highlightsJson ?? []).length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {landingPage.highlightsJson.slice(0, 4).map((hl, i) => (
                    <span
                      key={i}
                      className={`text-[11px] font-medium ${theme.bodyTextClass} ${theme.surfaceSubtleClass} border ${theme.borderClass} rounded-md px-2.5 py-1`}
                    >
                      {hl}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Interactive Photo Slider / Facility Showcase */}
          <div
            className={`${isCompactFrame ? '' : 'lg:col-span-6'} relative bg-stone-100 min-h-[240px] sm:min-h-[320px] lg:min-h-[370px] flex flex-col`}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            {currentSlide ? (
              <div className="relative flex-1 w-full h-full min-h-[240px] sm:min-h-[320px] overflow-hidden">
                <img
                  key={currentSlide.url}
                  src={currentSlide.url}
                  alt={currentSlide.caption}
                  data-testid="storefront-hero-slide-img"
                  className="w-full h-full object-cover absolute inset-0 transition-opacity duration-300"
                />
                <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-stone-950/75 via-stone-950/30 to-transparent pointer-events-none" />

                {/* Slide Caption & Counter */}
                <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 flex items-end justify-between gap-3 text-white">
                  <div className="min-w-0">
                    {currentSlide.tag && (
                      <span className="inline-block px-2 py-0.5 mb-1 rounded bg-white/20 backdrop-blur-sm text-[10px] font-semibold uppercase tracking-wider">
                        {currentSlide.tag}
                      </span>
                    )}
                    <p className="text-sm font-bold truncate drop-shadow-sm">
                      {currentSlide.caption}
                    </p>
                  </div>
                  {slides.length > 1 && (
                    <span className="shrink-0 px-2 py-0.5 rounded-md bg-stone-950/60 backdrop-blur-sm font-mono text-[11px] font-semibold tabular-nums">
                      {activeIndex + 1} / {slides.length}
                    </span>
                  )}
                </div>

                {/* Prev / Next Controls */}
                {slides.length > 1 && (
                  <>
                    <button
                      type="button"
                      data-testid="storefront-slider-prev"
                      aria-label="Foto sebelumnya"
                      onClick={() =>
                        setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length)
                      }
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-stone-900 shadow-md flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" strokeWidth={2} />
                    </button>
                    <button
                      type="button"
                      data-testid="storefront-slider-next"
                      aria-label="Foto berikutnya"
                      onClick={() => setActiveIndex((prev) => (prev + 1) % slides.length)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-stone-900 shadow-md flex items-center justify-center transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" strokeWidth={2} />
                    </button>
                  </>
                )}
              </div>
            ) : (
              /* Clean architectural hero showcase card when owner hasn't uploaded custom photos yet */
              <div
                className={`flex-1 p-7 sm:p-8 flex flex-col justify-between ${theme.accentBgClass} ${theme.ctaTextClass}`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold opacity-90">
                    <Images className="w-4 h-4" strokeWidth={1.75} />
                    <span>Etalase Resmi {tenant.name}</span>
                  </span>
                </div>
                <div className="space-y-2 py-6">
                  <p className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                    {tenant.name}
                  </p>
                  <p className="text-xs sm:text-sm opacity-85 max-w-md leading-relaxed">
                    {profile.catalogSectionTitle} · Informasi layanan, tarif transparan, dan
                    pemesanan langsung tanpa perantara.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/20 text-xs">
                  <div>
                    <p className="opacity-75 text-[11px]">Status Layanan</p>
                    <p className="font-bold mt-0.5">{metricSummary}</p>
                  </div>
                  <div>
                    <p className="opacity-75 text-[11px]">Booking &amp; Pemesanan</p>
                    <p className="font-bold mt-0.5">
                      {bookingEnabled ? 'Tersinkron Online' : 'Via WhatsApp'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Thumbnail Strip when >= 2 photos */}
            {slides.length > 1 && (
              <div className="px-3 py-2 bg-stone-50 border-t border-stone-200 flex items-center gap-2 overflow-x-auto">
                {slides.map((s, idx) => (
                  <button
                    key={s.url}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Lihat foto ${idx + 1}: ${s.caption}`}
                    className={`relative w-14 h-10 rounded-md overflow-hidden shrink-0 border-2 transition-all ${
                      idx === activeIndex
                        ? 'border-emerald-600 ring-1 ring-emerald-500/40'
                        : 'border-transparent opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img src={s.url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
