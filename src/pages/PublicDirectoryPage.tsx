import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck2,
  Clock,
  ExternalLink,
  Globe,
  MapPin,
  RefreshCw,
  Search,
  Smartphone,
  Store,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { formatRupiah } from '../lib/pos/checkout-service';
import type {
  PublicDirectoryResponse,
  PublicDirectoryStoreItem,
} from '../types/domain';

type DirectoryGroupFilter = 'ALL' | 'KULINER' | 'RETAIL' | 'PET_JASA' | 'RENTAL_PROPERTI';

const GROUP_TABS: Array<{ id: DirectoryGroupFilter; label: string }> = [
  { id: 'ALL', label: 'Semua Usaha' },
  { id: 'PET_JASA', label: 'Pet Shop & Jasa' },
  { id: 'KULINER', label: 'Restoran & Kuliner' },
  { id: 'RETAIL', label: 'Toko & Warung' },
  { id: 'RENTAL_PROPERTI', label: 'Rental, Kost & Lapangan' },
];

export function PublicDirectoryPage() {
  const { navigate, session } = useApp();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [group, setGroup] = useState<DirectoryGroupFilter>('ALL');
  const [city, setCity] = useState('ALL');
  const [onlyBooking, setOnlyBooking] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [stores, setStores] = useState<PublicDirectoryStoreItem[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [primaryDomain, setPrimaryDomain] = useState('kasirakun.id');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const fetchDirectory = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (group !== 'ALL') params.set('group', group);
      if (city !== 'ALL') params.set('city', city);
      if (onlyBooking) params.set('onlyBooking', '1');

      const res = await fetch(`/api/public/direktori?${params.toString()}`);
      const data = (await res.json()) as Partial<PublicDirectoryResponse> & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat direktori toko mitra.');
      }
      setStores(data.stores ?? []);
      setCities(data.availableCities ?? []);
      if (data.platformDomain?.primaryRootDomain) {
        setPrimaryDomain(data.platformDomain.primaryRootDomain);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat daftar toko publik. Coba muat ulang.'
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, group, city, onlyBooking]);

  useEffect(() => {
    void fetchDirectory();
  }, [fetchDirectory]);

  const resetFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setGroup('ALL');
    setCity('ALL');
    setOnlyBooking(false);
  };

  const handleOpenStore = (store: PublicDirectoryStoreItem) => {
    navigate(`/toko/${encodeURIComponent(store.slug)}`);
  };

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-stone-900 antialiased flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-[#FAFAF9]/95 backdrop-blur-sm border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="text-base font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            KasirAkun <span className="text-emerald-700">UMKM</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <span className="text-stone-950 font-semibold whitespace-nowrap shrink-0">
              Jelajah Toko
            </span>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="hover:text-stone-950 whitespace-nowrap shrink-0 transition-colors"
            >
              Untuk Pemilik Usaha
            </button>
            <button
              type="button"
              onClick={() => navigate('/demo')}
              className="hover:text-stone-950 whitespace-nowrap shrink-0 transition-colors"
            >
              Coba Demo
            </button>
            <button
              type="button"
              onClick={() =>
                navigate(
                  session.role !== 'GUEST'
                    ? session.role === 'MASTER_ADMIN'
                      ? '/master'
                      : '/dashboard'
                    : '/login'
                )
              }
              className="hover:text-emerald-700 font-semibold text-stone-800 whitespace-nowrap shrink-0 transition-colors"
            >
              {session.role !== 'GUEST' ? 'Dashboard' : 'Masuk Pemilik'}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton
              variant="primary"
              className="min-h-[38px] px-3.5 py-2 text-xs"
            />
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Compact Asymmetric Search Header */}
        <section className="border-b border-stone-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
              <div className="lg:col-span-7 space-y-2.5">
                <p className="text-xs font-semibold text-emerald-700">
                  Direktori Publik Mitra KasirAkun · Tanpa Perlu Login
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] leading-[1.15] text-stone-900 text-balance">
                  Cari produk toko, menu restoran, pet shop, dan layanan rental langsung dari mitra UMKM.
                </h1>
                <p className="text-sm text-stone-600 max-w-[62ch] leading-relaxed">
                  Pengunjung umum dapat melihat katalog lengkap, cek harga transparan, memesan lewat WhatsApp, atau langsung booking jadwal layanan secara online.
                </p>
              </div>

              <div className="lg:col-span-5">
                <div className="rounded-xl border border-stone-200 bg-[#FAFAF9] p-4 flex items-start gap-3">
                  <Smartphone
                    className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5"
                    strokeWidth={1.75}
                  />
                  <div className="text-xs text-stone-600 space-y-1">
                    <p className="font-bold text-stone-900">
                      Bisa langsung dari browser atau pasang di layar utama HP (PWA)
                    </p>
                    <p className="leading-relaxed">
                      Tidak wajib mencari link manual. Simpan halaman direktori ini ke layar utama HP agar kapan saja bisa mencari toko, menu, atau booking jasa.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Search & Filter Controls */}
            <div className="mt-6 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-6 relative">
                  <Search
                    className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                  />
                  <input
                    type="search"
                    data-testid="directory-search-input"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Cari nama toko, grooming kucing, ayam bakar, sewa mobil, atau kota..."
                    aria-label="Cari toko, produk, atau layanan UMKM"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-lg border border-stone-300 bg-white text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    aria-label="Filter kota"
                    data-testid="directory-city-select"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2.5 rounded-lg border border-stone-300 bg-white text-sm text-stone-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  >
                    <option value="ALL">Semua Kota / Lokasi</option>
                    {cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3 flex items-center">
                  <label className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-stone-300 bg-white flex items-center gap-2.5 text-xs font-semibold text-stone-800 cursor-pointer select-none hover:bg-stone-50">
                    <input
                      type="checkbox"
                      data-testid="directory-booking-only-toggle"
                      checked={onlyBooking}
                      onChange={(e) => setOnlyBooking(e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>Hanya yang bisa Booking</span>
                  </label>
                </div>
              </div>

              {/* Group Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Kategori usaha">
                  {GROUP_TABS.map((tab) => {
                    const active = group === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`directory-group-${tab.id.toLowerCase()}`}
                        onClick={() => setGroup(tab.id)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-stone-900 text-white'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200/80'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-stone-500 font-mono tabular-nums">
                  {loading ? 'Memuat...' : `${stores.length} usaha ditemukan`}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Directory Results Grid */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {errorMsg && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => void fetchDirectory()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-800 hover:bg-rose-50"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Coba Lagi</span>
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((idx) => (
                <div
                  key={idx}
                  className="h-80 rounded-xl border border-stone-200 bg-white p-5 animate-pulse space-y-4"
                >
                  <div className="h-4 w-1/3 rounded bg-stone-200" />
                  <div className="h-6 w-2/3 rounded bg-stone-200" />
                  <div className="space-y-2 pt-3 border-t border-stone-100">
                    <div className="h-3.5 w-full rounded bg-stone-100" />
                    <div className="h-3.5 w-5/6 rounded bg-stone-100" />
                    <div className="h-3.5 w-4/6 rounded bg-stone-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : stores.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-white p-12 text-center space-y-3">
              <Store className="w-9 h-9 text-stone-300 mx-auto" strokeWidth={1.75} />
              <h2 className="text-base font-bold text-stone-900">
                Belum ada toko yang cocok dengan pencarian Anda
              </h2>
              <p className="text-xs text-stone-500 max-w-md mx-auto">
                Coba ganti kata kunci pencarian, pilih kategori lain, atau tampilkan semua lokasi kota.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white"
              >
                Tampilkan Semua Toko
              </button>
            </div>
          ) : (
            <div
              data-testid="directory-store-grid"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
            >
              {stores.map((store) => {
                const initials = store.name
                  .split(/\s+/)
                  .filter((w) => /[a-zA-Z0-9]/.test(w))
                  .slice(0, 2)
                  .map((w) => w.replace(/^[^a-zA-Z0-9]+/, '')[0]?.toUpperCase() || '')
                  .join('');
                return (
                  <article
                    key={store.tenantId}
                    data-testid={`directory-store-card-${store.slug}`}
                    className="rounded-xl border border-stone-200 bg-white flex flex-col justify-between overflow-hidden hover:border-stone-300 transition-colors"
                  >
                    <div className="p-5 space-y-4">
                      {/* Store Header */}
                      <div className="flex items-start gap-3">
                        {store.logoUrl ? (
                          <img
                            src={store.logoUrl}
                            alt={`Logo ${store.name}`}
                            className="w-11 h-11 rounded-lg object-cover border border-stone-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg bg-stone-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                            {initials || 'UM'}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h2 className="text-base font-bold text-stone-900 leading-snug truncate">
                            {store.name}
                          </h2>
                          <p className="mt-0.5 text-xs text-stone-500 flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-emerald-700">
                              {store.verticalLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-stone-400" strokeWidth={1.75} />
                              {store.city}
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* Metadata row (unboxed, clean separators) */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500">
                        {store.openingHoursSummary && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-stone-400" strokeWidth={1.75} />
                            {store.openingHoursSummary}
                          </span>
                        )}
                        {store.bookingEnabled && (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CalendarCheck2 className="w-3 h-3" strokeWidth={1.75} />
                            Booking Online Aktif
                          </span>
                        )}
                        {store.customDomainVerified && store.customDomain && (
                          <span className="inline-flex items-center gap-1 font-mono text-stone-700">
                            <Globe className="w-3 h-3 text-stone-400" strokeWidth={1.75} />
                            {store.customDomain}
                          </span>
                        )}
                      </div>

                      {/* Featured Catalog Items */}
                      <div className="border-t border-stone-100 pt-3.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-stone-500">
                          <span className="font-semibold text-stone-700">
                            Katalog &amp; Layanan Unggulan
                          </span>
                          <span className="font-mono tabular-nums">
                            {store.totalCatalogItems} item
                          </span>
                        </div>
                        {store.featuredItems.length === 0 ? (
                          <p className="text-xs text-stone-500">
                            Lihat detail lengkap produk dan layanan di halaman toko.
                          </p>
                        ) : (
                          <ul className="space-y-1.5">
                            {store.featuredItems.slice(0, 4).map((item) => (
                              <li
                                key={item.id}
                                className="flex items-baseline justify-between gap-2 text-xs"
                              >
                                <span className="text-stone-800 truncate">{item.name}</span>
                                <span className="font-mono font-semibold tabular-nums text-stone-900 shrink-0">
                                  {formatRupiah(item.sellingPrice)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Card Footer Action */}
                    <div className="border-t border-stone-100 bg-stone-50/70 px-5 py-3 flex items-center justify-between gap-3">
                      <span className="text-[11px] font-mono text-stone-500 truncate">
                        {store.customDomainVerified && store.customDomain
                          ? store.customDomain
                          : `/toko/${store.slug}`}
                      </span>
                      <a
                        href={`/toko/${store.slug}`}
                        data-testid={`directory-open-store-${store.slug}`}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          handleOpenStore(store);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
                      >
                        <span>Buka Toko</span>
                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-stone-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-stone-500">
          <p>
            Direktori Publik KasirAkun UMKM · Domain utama aktif:{' '}
            <span className="font-mono font-semibold text-stone-700">{primaryDomain}</span>
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="font-semibold text-stone-700 hover:text-emerald-700 inline-flex items-center gap-1"
            >
              <span>Daftarkan Usaha Anda</span>
              <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
