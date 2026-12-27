import React, { useMemo, useState } from 'react';
import { Award, Clock, MessageCircle, Sparkles, Tag, Users } from 'lucide-react';
import {
  computeCrmRetention,
  type CustomerRetentionSegment,
} from '../../lib/crm/crm-retention-engine';
import { formatRupiah } from '../../lib/pos/checkout-service';
import type { CrmCustomer, Order, Promotion } from '../../types/domain';

interface CrmRetentionPanelProps {
  businessName: string;
  customers: CrmCustomer[];
  orders: Order[];
  promotions?: Promotion[];
}

const SEGMENT_FILTERS: Array<{ id: 'PRIORITY' | 'DORMANT' | 'VIP' | 'ALL'; label: string }> = [
  { id: 'PRIORITY', label: 'Perlu Disapa & VIP' },
  { id: 'DORMANT', label: 'Lama Tidak Mampir (30+ Hari)' },
  { id: 'VIP', label: 'Pelanggan Setia (VIP)' },
  { id: 'ALL', label: 'Semua Kontak' },
];

const SEGMENT_META: Record<
  CustomerRetentionSegment,
  { label: string; badgeClass: string }
> = {
  DORMANT: {
    label: 'Lama Tidak Mampir',
    badgeClass:
      'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  VIP: {
    label: 'Pelanggan Setia',
    badgeClass:
      'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  ACTIVE: {
    label: 'Aktif Baru-Baru Ini',
    badgeClass:
      'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700',
  },
  NEW_CONTACT: {
    label: 'Kontak Baru',
    badgeClass:
      'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700',
  },
};

export function CrmRetentionPanel({
  businessName,
  customers,
  orders,
  promotions = [],
}: CrmRetentionPanelProps) {
  const activePromos = useMemo(() => promotions.filter((p) => p.isActive), [promotions]);
  const [selectedPromoId, setSelectedPromoId] = useState<string>(
    activePromos[0]?.id ?? 'NONE'
  );
  const [segmentFilter, setSegmentFilter] = useState<'PRIORITY' | 'DORMANT' | 'VIP' | 'ALL'>(
    'PRIORITY'
  );

  const selectedPromoLabel = useMemo(() => {
    if (selectedPromoId === 'NONE') return null;
    const found = activePromos.find((p) => p.id === selectedPromoId);
    if (!found) return null;
    return found.code ? `${found.name} (Kode: ${found.code})` : found.name;
  }, [activePromos, selectedPromoId]);

  const retention = useMemo(
    () =>
      computeCrmRetention({
        customers,
        orders,
        businessName,
        promoOfferLabel: selectedPromoLabel,
        dormantDaysThreshold: 30,
      }),
    [customers, orders, businessName, selectedPromoLabel]
  );

  const visibleCandidates = useMemo(() => {
    const filtered = retention.candidates.filter((c) => {
      if (segmentFilter === 'DORMANT') return c.segment === 'DORMANT';
      if (segmentFilter === 'VIP') return c.segment === 'VIP';
      if (segmentFilter === 'PRIORITY') {
        return c.segment === 'DORMANT' || c.segment === 'VIP';
      }
      return true;
    });
    return filtered.slice(0, 8);
  }, [retention.candidates, segmentFilter]);

  if (customers.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="crm-retention-panel"
      className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Sapa Pelanggan &amp; Follow-Up WhatsApp
            </h3>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 max-w-[65ch] leading-relaxed">
            Ajak kembali pelanggan yang sudah lama tidak berkunjung atau beri apresiasi pelanggan setia lewat 1 klik WhatsApp.
          </p>
        </div>

        {/* Optional Active Promo Attachment */}
        {activePromos.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <Tag className="w-3.5 h-3.5 text-stone-400 shrink-0" strokeWidth={1.75} />
            <select
              aria-label="Sematkan promo aktif pada pesan follow-up WhatsApp"
              data-testid="crm-retention-promo-select"
              value={selectedPromoId}
              onChange={(e) => setSelectedPromoId(e.target.value)}
              className="min-h-[38px] max-w-[260px] px-2.5 py-1.5 text-xs font-medium bg-stone-50 dark:bg-stone-950 text-stone-800 dark:text-stone-200 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="NONE">Tanpa sisipan promo</option>
              {activePromos.map((p) => (
                <option key={p.id} value={p.id}>
                  Sisipkan: {p.name}
                  {p.code ? ` (${p.code})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Compact Metrics + Filter Strip */}
      <div className="px-5 py-3 bg-stone-50/70 dark:bg-stone-950/50 border-b border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-stone-700 dark:text-stone-300">
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
            <strong className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
              {retention.dormantCount}
            </strong>
            <span>lama tidak mampir</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-stone-700 dark:text-stone-300">
            <Award className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
            <strong className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
              {retention.vipCount}
            </strong>
            <span>pelanggan setia</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-stone-500 dark:text-stone-400">
            <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
            <strong className="font-mono tabular-nums text-stone-800 dark:text-stone-200">
              {retention.reachableFollowUpCount}
            </strong>
            <span>siap disapa via WA</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {SEGMENT_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSegmentFilter(f.id)}
              className={`px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                segmentFilter === f.id
                  ? 'bg-stone-900 dark:bg-emerald-600 text-white border-transparent'
                  : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Candidate Action Rows */}
      {visibleCandidates.length === 0 ? (
        <div className="px-5 py-6 text-center space-y-1">
          <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
            Tidak ada pelanggan pada kategori filter ini
          </p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Pilih filter <strong className="font-semibold">Semua Kontak</strong> untuk menyapa pelanggan lain secara langsung.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-stone-200 dark:divide-stone-800">
          {visibleCandidates.map((item) => {
            const meta = SEGMENT_META[item.segment];
            return (
              <div
                key={item.customerId}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {item.customerName}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                    Total belanja {formatRupiah(item.lifetimeSpend)}
                    {item.orderCount > 0 ? ` · ${item.orderCount} nota` : ''}
                    {item.daysSinceLastOrder !== null
                      ? ` · Terakhir ${item.daysSinceLastOrder === 0 ? 'hari ini' : `${item.daysSinceLastOrder} hari lalu`}`
                      : ' · Belum ada transaksi tercatat'}
                  </p>
                </div>

                {item.waFollowUpUrl ? (
                  <a
                    href={item.waFollowUpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`crm-retention-wa-${item.customerId}`}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Sapa via WhatsApp</span>
                  </a>
                ) : (
                  <span className="text-[11px] text-stone-400 dark:text-stone-500 italic shrink-0">
                    Nomor WA belum diisi
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
