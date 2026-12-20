import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  GitBranch,
  Globe,
  MessageCircle,
  Minus,
  PackageCheck,
  Plus,
  Printer,
  QrCode,
  ShieldCheck,
  Tag,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  resolveWaFonnteMonthlyPrice,
  WA_FONNTE_QUOTA_TIERS,
} from '../../lib/saas/hybrid-pricing';
import {
  ADDON_CATEGORY_TABS,
  chunkItemsIntoSlides,
  filterAddOnsByCategory,
  type AddOnIconKey,
  type AddOnUiCategory,
} from '../../lib/saas/addon-catalog-ui';
import { useSwipeGesture } from '../../lib/ui/useSwipeGesture';
import { useApp } from '../../context/AppContext';
import type {
  AddOnModuleCode,
  SubscriptionPlanCode,
  WaFonnteQuotaTier,
} from '../../types/domain';

const ADDON_ICON_MAP: Record<
  AddOnIconKey,
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  qris: QrCode,
  printer: Printer,
  calculator: Calculator,
  po: FileText,
  inventory: PackageCheck,
  promo: Tag,
  resto: UtensilsCrossed,
  wa: MessageCircle,
  accounting: BookOpen,
  tax: ShieldCheck,
  branch: GitBranch,
  staff: Users,
  landing: Globe,
};

export interface AddOnCatalogSliderProps {
  mode: 'showcase' | 'select';
  testIdPrefix?: string;
  planCode?: SubscriptionPlanCode;
  includedAddOns?: AddOnModuleCode[];
  selectedAddOns?: AddOnModuleCode[];
  onToggleAddOn?: (code: AddOnModuleCode) => void;
  excludeCodes?: AddOnModuleCode[];
  waFonnteQuotaTier?: WaFonnteQuotaTier;
  onChangeWaTier?: (tier: WaFonnteQuotaTier) => void;
  extraBranchQty?: number;
  onChangeExtraBranchQty?: (qty: number) => void;
  extraStaffQty?: number;
  onChangeExtraStaffQty?: (qty: number) => void;
  maxColsDesktop?: 2 | 3;
}

export function AddOnCatalogSlider({
  mode,
  testIdPrefix = 'addon',
  planCode,
  includedAddOns = [],
  selectedAddOns = [],
  onToggleAddOn,
  excludeCodes = [],
  waFonnteQuotaTier = '1000',
  onChangeWaTier,
  extraBranchQty = 1,
  onChangeExtraBranchQty,
  extraStaffQty = 1,
  onChangeExtraStaffQty,
  maxColsDesktop = 2,
}: AddOnCatalogSliderProps) {
  const { frozenAddOnCodes } = useApp();
  const [category, setCategory] = useState<AddOnUiCategory>('ALL');
  const [slideIndex, setSlideIndex] = useState(0);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const effectiveExcluded = useMemo(
    () => Array.from(new Set([...excludeCodes, ...frozenAddOnCodes])),
    [excludeCodes, frozenAddOnCodes]
  );

  const filteredItems = useMemo(
    () => filterAddOnsByCategory(category, { excludeCodes: effectiveExcluded }),
    [category, effectiveExcluded]
  );

  const cardsPerSlide =
    viewportWidth >= 1024 ? maxColsDesktop : viewportWidth >= 640 ? 2 : 1;

  const slides = useMemo(
    () => chunkItemsIntoSlides(filteredItems, cardsPerSlide),
    [filteredItems, cardsPerSlide]
  );

  const safeSlideIndex = Math.min(Math.max(0, slideIndex), Math.max(0, slides.length - 1));

  const swipe = useSwipeGesture({
    currentIndex: safeSlideIndex,
    itemCount: slides.length,
    onStep: (dir) =>
      setSlideIndex((prev) =>
        Math.min(Math.max(0, slides.length - 1), Math.max(0, prev + dir))
      ),
    ignoreInteractiveElements: false,
  });

  const gridColsClass =
    maxColsDesktop === 3
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-1 sm:grid-cols-2';

  return (
    <div data-testid={`${testIdPrefix}-addon-slider`} className="space-y-3.5">
      {/* Category Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Kategori Add-On">
          {ADDON_CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`${testIdPrefix}-addon-cat-${tab.id}`}
                onClick={() => {
                  setCategory(tab.id);
                  setSlideIndex(0);
                }}
                className={`ka-press px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                  active
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="text-[11px] font-mono text-stone-500 tabular-nums">
          {filteredItems.length} modul
        </span>
      </div>

      {/* Slidable Add-On Deck */}
      <div className="rounded-2xl border border-stone-200 bg-stone-50/70 overflow-hidden">
        <div className="px-4 py-2.5 bg-white border-b border-stone-200 flex items-center justify-between gap-3">
          <span className="text-[11px] text-stone-500">
            Geser kartu ke samping atau pakai panah untuk melihat modul
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono font-semibold text-stone-500 tabular-nums">
              {String(safeSlideIndex + 1).padStart(2, '0')} /{' '}
              {String(Math.max(1, slides.length)).padStart(2, '0')}
            </span>
            <button
              type="button"
              aria-label="Slide add-on sebelumnya"
              data-testid={`${testIdPrefix}-addon-prev-btn`}
              disabled={safeSlideIndex <= 0}
              onClick={() => setSlideIndex((p) => Math.max(0, p - 1))}
              className="ka-press w-7 h-7 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 disabled:opacity-40 flex items-center justify-center text-stone-700"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Slide add-on berikutnya"
              data-testid={`${testIdPrefix}-addon-next-btn`}
              disabled={safeSlideIndex >= slides.length - 1}
              onClick={() => setSlideIndex((p) => Math.min(slides.length - 1, p + 1))}
              className="ka-press w-7 h-7 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 disabled:opacity-40 flex items-center justify-center text-stone-700"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          {...swipe.bind}
          className={`overflow-hidden touch-pan-y select-none ${
            swipe.isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div
            className={`flex will-change-transform ${
              swipe.isDragging ? 'transition-none' : 'ka-slide-track'
            }`}
            style={{
              transform: `translate3d(calc(-${safeSlideIndex * 100}% + ${swipe.dragOffsetPx}px), 0, 0)`,
            }}
          >
            {slides.map((slideCards, sIdx) => (
              <div
                key={`${category}-${cardsPerSlide}-${sIdx}`}
                className={`w-full shrink-0 p-3.5 grid ${gridColsClass} gap-3.5`}
              >
                {slideCards.map((addon, cardIdx) => {
                  const Icon = ADDON_ICON_MAP[addon.meta.iconKey];
                  const included =
                    mode === 'select' && includedAddOns.includes(addon.code);
                  const checked =
                    mode === 'select' &&
                    (included || selectedAddOns.includes(addon.code));
                  const isWaFonnte = addon.code === 'ADDON_WA_FONNTE';
                  const displayedPrice =
                    isWaFonnte && mode === 'select'
                      ? resolveWaFonnteMonthlyPrice(waFonnteQuotaTier)
                      : addon.monthlyPrice;

                  const includedInLabel =
                    addon.includedInPlans.length > 0
                      ? `Gratis di ${addon.includedInPlans[0]}${
                          addon.includedInPlans.length > 1 ? '+' : ''
                        }`
                      : 'Opsional semua paket';

                  return (
                    <div
                      key={addon.code}
                      data-testid={`${testIdPrefix}-addon-${addon.code}`}
                      style={{ '--stagger': cardIdx } as React.CSSProperties}
                      onClick={(e) => {
                        if (mode !== 'select' || included || swipe.shouldSuppressClick()) return;
                        if ((e.target as HTMLElement).closest('button, input, label')) return;
                        onToggleAddOn?.(addon.code);
                      }}
                      className={`ka-stagger rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                        mode === 'select' && !included ? 'cursor-pointer ka-card-interactive' : ''
                      } ${
                        included
                          ? 'bg-emerald-50/75 border-emerald-300'
                          : checked
                            ? 'bg-white border-stone-900 ring-1 ring-stone-900/15 shadow-xs'
                            : 'bg-white border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <div className="space-y-2.5">
                        {/* Top Header: Icon + Name + Price */}
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                                included || checked
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-stone-50 text-stone-700 border-stone-200'
                              }`}
                            >
                              <Icon className="w-4 h-4" strokeWidth={1.75} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-stone-500">
                                {addon.meta.categoryLabel}
                              </p>
                              <h4 className="text-xs sm:text-sm font-bold text-stone-900 leading-snug">
                                {addon.shortLabel}
                              </h4>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p
                              className={`text-xs font-mono font-bold tabular-nums whitespace-nowrap ${
                                included ? 'text-emerald-700' : 'text-stone-900'
                              }`}
                            >
                              {included
                                ? 'Gratis'
                                : `+${formatRupiah(displayedPrice)}`}
                            </p>
                            {!included && (
                              <p className="text-[10px] text-stone-400 font-mono">
                                /bulan
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Clear Owner Benefit + Description */}
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-stone-800 leading-snug">
                            {addon.meta.benefitHeadline}
                          </p>
                          <p className="text-[11px] text-stone-500 leading-relaxed line-clamp-2">
                            {addon.description}
                          </p>
                        </div>
                      </div>

                      {/* Inline Option Controls (WA Tier / Branch Qty / Staff Qty) */}
                      {mode === 'select' && isWaFonnte && checked && !included && onChangeWaTier && (
                        <div className="pt-2.5 border-t border-stone-200 space-y-1.5">
                          <p className="text-[11px] font-medium text-stone-600">
                            Pilih Kuota Pesan/Bulan
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(['1000', '10000'] as WaFonnteQuotaTier[]).map((tier) => {
                              const tierMeta = WA_FONNTE_QUOTA_TIERS[tier];
                              const activeTier = waFonnteQuotaTier === tier;
                              return (
                                <button
                                  key={tier}
                                  type="button"
                                  data-testid={`${testIdPrefix}-wa-tier-${tier}`}
                                  onClick={() => {
                                    if (swipe.shouldSuppressClick()) return;
                                    onChangeWaTier(tier);
                                  }}
                                  className={`ka-press px-2.5 py-1.5 rounded-lg border text-left text-[11px] ${
                                    activeTier
                                      ? 'bg-emerald-700 text-white border-emerald-700'
                                      : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                                  }`}
                                >
                                  <span className="font-semibold block">
                                    {tier === '1000' ? '1.000 pesan' : '10.000 pesan'}
                                  </span>
                                  <span
                                    className={`font-mono text-[10px] ${
                                      activeTier ? 'text-emerald-100' : 'text-stone-500'
                                    }`}
                                  >
                                    {formatRupiah(tierMeta.monthlyPrice)}/bln
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {mode === 'select' &&
                        addon.code === 'ADDON_EXTRA_BRANCH' &&
                        checked &&
                        !included &&
                        onChangeExtraBranchQty && (
                          <div className="pt-2.5 border-t border-stone-200 flex items-center justify-between text-xs">
                            <span className="text-stone-600">Jumlah Cabang Ekstra</span>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label="Kurangi cabang ekstra"
                                onClick={() => onChangeExtraBranchQty(Math.max(1, extraBranchQty - 1))}
                                className="ka-press w-6 h-6 flex items-center justify-center rounded border border-stone-300 bg-white"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-6 text-center font-mono font-bold tabular-nums">
                                {extraBranchQty}
                              </span>
                              <button
                                type="button"
                                aria-label="Tambah cabang ekstra"
                                onClick={() => onChangeExtraBranchQty(Math.min(20, extraBranchQty + 1))}
                                className="ka-press w-6 h-6 flex items-center justify-center rounded border border-stone-300 bg-white"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )}

                      {mode === 'select' &&
                        addon.code === 'ADDON_EXTRA_STAFF' &&
                        checked &&
                        !included &&
                        onChangeExtraStaffQty && (
                          <div className="pt-2.5 border-t border-stone-200 flex items-center justify-between text-xs">
                            <span className="text-stone-600">Jumlah Slot Staf</span>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label="Kurangi slot staf"
                                onClick={() => onChangeExtraStaffQty(Math.max(1, extraStaffQty - 1))}
                                className="ka-press w-6 h-6 flex items-center justify-center rounded border border-stone-300 bg-white"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-6 text-center font-mono font-bold tabular-nums">
                                {extraStaffQty}
                              </span>
                              <button
                                type="button"
                                aria-label="Tambah slot staf"
                                onClick={() => onChangeExtraStaffQty(Math.min(50, extraStaffQty + 1))}
                                className="ka-press w-6 h-6 flex items-center justify-center rounded border border-stone-300 bg-white"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )}

                      {/* Footer Row */}
                      {mode === 'showcase' ? (
                        <div className="pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-stone-500 truncate">{addon.meta.suitableFor}</span>
                          <span className="font-semibold text-emerald-700 shrink-0">
                            {addon.includedInPlans.length > 0
                              ? `Gratis di ${addon.includedInPlans[0]}+`
                              : 'Semua Paket'}
                          </span>
                        </div>
                      ) : (
                        <div className="pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-stone-500 truncate">
                            {included
                              ? `Termasuk ${planCode ?? ''}`
                              : addon.badgeLabel || includedInLabel}
                          </span>
                          <button
                            type="button"
                            disabled={included}
                            onClick={() => {
                              if (swipe.shouldSuppressClick() || included) return;
                              onToggleAddOn?.(addon.code);
                            }}
                            className={`ka-press inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
                              included
                                ? 'bg-emerald-100/70 text-emerald-800 border-emerald-200 cursor-default'
                                : checked
                                  ? 'bg-stone-900 text-white border-stone-900'
                                  : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                            }`}
                          >
                            {included ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Sudah Termasuk</span>
                              </>
                            ) : checked ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Aktif</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3 h-3" />
                                <span>Tambahkan</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Progress Dots */}
        {slides.length > 1 && (
          <div className="px-4 py-2.5 bg-white border-t border-stone-200 flex items-center justify-between gap-3">
            <span className="text-[11px] text-stone-500">
              {mode === 'select' && selectedAddOns.length > 0
                ? `${selectedAddOns.length} add-on dipilih`
                : 'Usap atau tekan titik untuk pindah halaman'}
            </span>
            <div className="flex items-center gap-1.5">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Slide add-on ${idx + 1}`}
                  onClick={() => setSlideIndex(idx)}
                  className={`ka-press h-2 rounded-full transition-all ${
                    idx === safeSlideIndex
                      ? 'w-5 bg-emerald-600'
                      : 'w-2 bg-stone-300 hover:bg-stone-400'
                  }`}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
