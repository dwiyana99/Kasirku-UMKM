import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Infinity as InfinityIcon,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  isPromotionPermanent,
  type EvaluatedPromoForCart,
} from '../../lib/pos/promo-engine';
import type { Product, PromotionType } from '../../types/domain';

interface PosPromoListModalProps {
  open: boolean;
  onClose: () => void;
  evaluatedPromos: EvaluatedPromoForCart[];
  products: Product[];
  promoSelectionMode: 'AUTO' | 'MANUAL';
  selectedPromoId: string;
  activeAppliedPromoId: string | null;
  onSelectAuto: () => void;
  onSelectNone: () => void;
  onSelectPromo: (promoId: string) => void;
  onNavigateManagePromos: () => void;
}

const TYPE_FILTERS: Array<{ id: 'ALL' | PromotionType; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'BUY_X_GET_Y', label: 'Beli X Gratis Y' },
  { id: 'COMBO', label: 'Paket Bundling' },
  { id: 'PERCENT', label: 'Diskon %' },
  { id: 'FIXED', label: 'Potongan Rp' },
];

export function PosPromoListModal({
  open,
  onClose,
  evaluatedPromos,
  products,
  promoSelectionMode,
  selectedPromoId,
  activeAppliedPromoId,
  onSelectAuto,
  onSelectNone,
  onSelectPromo,
  onNavigateManagePromos,
}: PosPromoListModalProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | PromotionType>('ALL');

  const productNameMap = useMemo(
    () => new Map(products.map((p) => [p.id, p.name])),
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluatedPromos.filter((item) => {
      if (typeFilter !== 'ALL' && item.promo.promoType !== typeFilter) return false;
      if (!q) return true;
      const code = (item.promo.code ?? '').toLowerCase();
      const name = item.promo.name.toLowerCase();
      const badge = item.shortBadge.toLowerCase();
      return code.includes(q) || name.includes(q) || badge.includes(q);
    });
  }, [evaluatedPromos, search, typeFilter]);

  const eligibleCount = useMemo(
    () => evaluatedPromos.filter((p) => p.isEligible).length,
    [evaluatedPromos]
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="pos-promo-list-modal-title"
      title={`Daftar Promo & Diskon Aktif (${evaluatedPromos.length})`}
      subtitle={
        eligibleCount > 0
          ? `${eligibleCount} promo memenuhi syarat untuk keranjang saat ini.`
          : 'Pilih promo aktif atau tambahkan produk sesuai syarat promo.'
      }
      maxWidthClass="max-w-2xl"
    >
      <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto" data-testid="pos-promo-list-modal">
        {/* Quick Mode Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200 dark:border-stone-800">
          <div className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-lg">
            <button
              type="button"
              data-testid="pos-promo-mode-auto"
              onClick={() => {
                onSelectAuto();
                onClose();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                promoSelectionMode === 'AUTO'
                  ? 'bg-white dark:bg-[#1C1917] text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Otomatis (Terbesar)</span>
            </button>
            <button
              type="button"
              data-testid="pos-promo-mode-none"
              onClick={() => {
                onSelectNone();
                onClose();
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                promoSelectionMode === 'MANUAL' && !selectedPromoId
                  ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              Tanpa Promo
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigateManagePromos();
            }}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            Kelola di Menu Promo &rarr;
          </button>
        </div>

        {/* Search & Type Filter */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search
              className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="search"
              data-testid="pos-promo-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode, nama promo, beli 2 gratis 1, atau paket..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {TYPE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  typeFilter === f.id
                    ? 'bg-stone-900 dark:bg-emerald-600 text-white border-stone-900 dark:border-emerald-600'
                    : 'bg-stone-50 dark:bg-[#141312] text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Promo Cards List */}
        {filtered.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-[#141312] space-y-2">
            <Tag className="w-6 h-6 text-stone-400 mx-auto" strokeWidth={1.75} />
            <p className="text-xs font-semibold text-stone-700 dark:text-stone-200">
              {evaluatedPromos.length === 0
                ? 'Belum ada promo aktif hari ini.'
                : 'Tidak ada promo yang cocok dengan pencarian.'}
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Untuk diskon sewaktu-waktu (nego), tutup jendela ini lalu pakai kolom Diskon Langsung Kasir (Rp atau %).
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden bg-white dark:bg-[#1C1917]">
            {filtered.map((item) => {
              const { promo, isEligible, discountAmount, reasonText, typeLabel, shortBadge, periodLabel } = item;
              const isApplied = activeAppliedPromoId === promo.id;
              const permanent = isPromotionPermanent(promo);
              const scopedIds = promo.applicableProductIds?.filter(Boolean) ?? [];
              const scopedNames = scopedIds
                .map((id) => productNameMap.get(id))
                .filter((n): n is string => Boolean(n));

              return (
                <div
                  key={promo.id}
                  data-testid={`pos-promo-item-${promo.code || promo.id}`}
                  className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isApplied ? 'bg-emerald-50/60 dark:bg-emerald-950/25' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-mono font-bold text-stone-900 dark:text-stone-100">
                        {promo.code || 'PROMO'}
                      </span>
                      <span className="px-1.5 py-0.5 font-semibold rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                        {typeLabel}
                      </span>
                      <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {shortBadge}
                      </span>
                    </div>

                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      {promo.name}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                      <span className="inline-flex items-center gap-1">
                        {permanent ? (
                          <InfinityIcon className="w-3 h-3 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                        ) : (
                          <CalendarClock className="w-3 h-3" strokeWidth={1.75} />
                        )}
                        {periodLabel}
                      </span>
                      <span>
                        {scopedIds.length === 0
                          ? 'Semua produk'
                          : scopedNames.length > 0
                          ? scopedNames.slice(0, 3).join(promo.promoType === 'COMBO' ? ' + ' : ', ') +
                            (scopedNames.length > 3 ? ` +${scopedNames.length - 3}` : '')
                          : `${scopedIds.length} produk`}
                      </span>
                    </div>

                    <p
                      className={`text-[11px] font-medium ${
                        isEligible
                          ? 'text-emerald-700 dark:text-emerald-400 font-mono tabular-nums'
                          : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {reasonText}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isEligible && (
                      <span className="text-xs font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        -{formatRupiah(discountAmount)}
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid={`pos-apply-promo-${promo.code || promo.id}`}
                      disabled={!isEligible}
                      onClick={() => {
                        onSelectPromo(promo.id);
                        onClose();
                      }}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        isApplied
                          ? 'bg-emerald-700 text-white'
                          : isEligible
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {isApplied && <Check className="w-3.5 h-3.5" strokeWidth={2} />}
                      <span>{isApplied ? 'Dipakai' : 'Terapkan'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
