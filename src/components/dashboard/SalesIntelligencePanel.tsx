import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  Flame,
  Package,
  ShoppingBag,
  Store,
} from 'lucide-react';
import {
  computeSalesIntelligence,
} from '../../lib/analytics/sales-intelligence-engine';
import { formatRupiah } from '../../lib/pos/checkout-service';
import type { Category, Order, Product } from '../../types/domain';

interface SalesIntelligencePanelProps {
  orders: Order[];
  products: Product[];
  categories: Category[];
  onOpenMarketplaceModal: () => void;
  onNavigate: (path: string) => void;
}

type IntelTab = 'PEAK_CHANNEL' | 'PRODUCTS' | 'FORECAST';

export function SalesIntelligencePanel({
  orders,
  products,
  categories,
  onOpenMarketplaceModal,
  onNavigate,
}: SalesIntelligencePanelProps) {
  const [activeTab, setActiveTab] = useState<IntelTab>('PEAK_CHANNEL');

  const intel = useMemo(
    () => computeSalesIntelligence({ orders, products, lookbackDays: 30 }),
    [orders, products]
  );

  const maxHourRevenue = useMemo(
    () =>
      Math.max(
        1,
        ...intel.hourlyTraffic.map((b) => Number(b.revenue || '0'))
      ),
    [intel.hourlyTraffic]
  );

  return (
    <section
      data-testid="sales-intelligence-panel"
      aria-label="Analitik Penjualan dan Prediksi Stok"
      className="bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
    >
      {/* Header + Segmented Tabs */}
      <div className="p-4 sm:px-5 border-b border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Analitik Penjualan &amp; Prediksi Stok (30 Hari)
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Jam paling ramai, performa produk cepat vs lambat laku, channel online, dan perkiraan habis stok.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'PEAK_CHANNEL', label: 'Jam Ramai & Channel' },
              { id: 'PRODUCTS', label: 'Top 10 & Lambat Laku' },
              {
                id: 'FORECAST',
                label: `Prediksi Habis (${intel.stockForecasts.length})`,
              },
            ] as { id: IntelTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`sales-intel-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-stone-900 dark:bg-emerald-600 text-white border-stone-900 dark:border-emerald-600'
                  : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Jam Ramai (06:00-23:00) & Channel Breakdown */}
      {activeTab === 'PEAK_CHANNEL' && (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  Pola Jam Ramai Pembeli (06:00 - 23:00)
                </h3>
              </div>
              {intel.peakHour ? (
                <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  Puncak: {intel.peakHour.label} ({intel.peakHour.orderCount} nota)
                </span>
              ) : (
                <span className="text-xs text-stone-500">Belum ada transaksi</span>
              )}
            </div>

            <div className="grid grid-cols-9 sm:grid-cols-18 gap-1.5 items-end h-36 pt-4 px-2 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 rounded-xl">
              {intel.hourlyTraffic.map((b) => {
                const rev = Number(b.revenue || '0');
                const pct = rev > 0 ? Math.max(10, Math.round((rev / maxHourRevenue) * 100)) : 4;
                const isPeak = intel.peakHour?.hour === b.hour && rev > 0;
                return (
                  <div
                    key={b.hour}
                    title={`${b.label}: ${b.orderCount} transaksi · ${formatRupiah(b.revenue)}`}
                    className="flex flex-col items-center justify-end h-full gap-1"
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t ${
                          isPeak
                            ? 'bg-emerald-600'
                            : rev > 0
                            ? 'bg-emerald-600/45 dark:bg-emerald-500/45'
                            : 'bg-stone-200 dark:bg-stone-800'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                      {String(b.hour).padStart(2, '0')}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Gunakan jam paling ramai untuk mengatur jadwal kasir dan persiapan stok agar antrean tetap lancar.
            </p>
          </div>

          <div className="lg:col-span-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                  <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Omzet per Channel Penjualan
                  </h3>
                </div>
                <button
                  type="button"
                  data-testid="open-marketplace-modal-btn"
                  onClick={onOpenMarketplaceModal}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 rounded-lg whitespace-nowrap"
                >
                  <ShoppingBag className="w-3 h-3" strokeWidth={1.75} />
                  <span>Catat Marketplace</span>
                </button>
              </div>

              {intel.channelBreakdown.length === 0 ? (
                <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                  Belum ada penjualan tercatat. Transaksi kasir dan order Shopee/Tokopedia/WhatsApp akan terpisah otomatis di sini.
                </div>
              ) : (
                <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden divide-y divide-stone-100 dark:divide-stone-800">
                  {intel.channelBreakdown.map((ch) => (
                    <div
                      key={ch.channel}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-[#1C1917]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                          {ch.label}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                          {ch.orderCount} nota ({ch.sharePct}%)
                          {Number(ch.commissionFee) > 0
                            ? ` · Potongan ${formatRupiah(ch.commissionFee)}`
                            : ''}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          {formatRupiah(ch.grossSales)}
                        </p>
                        {Number(ch.commissionFee) > 0 && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                            Bersih {formatRupiah(ch.netSales)}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Top 10 Cepat Laku vs Barang Lambat Laku */}
      {activeTab === 'PRODUCTS' && (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                Top 10 Barang Cepat Laku &amp; Untung Terbesar
              </h3>
            </div>
            {intel.topProducts.length === 0 ? (
              <p className="text-xs text-stone-500 py-4">Belum ada data penjualan 30 hari terakhir.</p>
            ) : (
              <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 text-stone-500">
                    <tr>
                      <th className="py-2 px-3">Barang</th>
                      <th className="py-2 px-3 text-right">Terjual</th>
                      <th className="py-2 px-3 text-right">Laba Kotor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {intel.topProducts.map((item) => (
                      <tr key={item.productId} className="bg-white dark:bg-[#1C1917]">
                        <td className="py-2 px-3">
                          <p className="font-medium text-stone-900 dark:text-stone-100 truncate max-w-[180px]">
                            {item.name}
                          </p>
                          <p className="text-[11px] font-mono text-stone-500">{item.sku}</p>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                          {Number(item.qtySold).toLocaleString('id-ID')} {item.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatRupiah(item.grossProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Package className="w-4 h-4 text-amber-600" strokeWidth={1.75} />
              <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                Barang Lambat Laku (Modal Tertahan di Rak)
              </h3>
            </div>
            {intel.slowMovers.length === 0 ? (
              <p className="text-xs text-stone-500 py-4">
                Semua barang ritel yang memiliki stok bergerak aktif terjual.
              </p>
            ) : (
              <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 text-stone-500">
                    <tr>
                      <th className="py-2 px-3">Barang</th>
                      <th className="py-2 px-3 text-right">Stok Rak</th>
                      <th className="py-2 px-3 text-right">Nilai Modal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {intel.slowMovers.map((item) => (
                      <tr key={item.productId} className="bg-white dark:bg-[#1C1917]">
                        <td className="py-2 px-3">
                          <p className="font-medium text-stone-900 dark:text-stone-100 truncate max-w-[180px]">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {Number(item.qtySold30d) === 0
                              ? 'Belum terjual 30 hari'
                              : `Terjual ${Number(item.qtySold30d)} ${item.unit} / 30 hari`}
                          </p>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {Number(item.stockQty).toLocaleString('id-ID')} {item.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-stone-800 dark:text-stone-200">
                          {formatRupiah(item.tiedCapital)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Prediksi Habis Stok (<= 14 Hari) */}
      {activeTab === 'FORECAST' && (
        <div className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                Prediksi Barang Akan Habis dalam 14 Hari
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/inventory/restock-monitor')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              <span>Buka Daftar Belanja / Restock</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {intel.stockForecasts.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-1">
              <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                Stok aman untuk 14 hari ke depan
              </p>
              <p className="text-xs text-stone-500">
                Berdasarkan rata-rata penjualan harian 30 hari terakhir, belum ada barang yang kritis habis.
              </p>
            </div>
          ) : (
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 text-stone-500">
                  <tr>
                    <th className="py-2.5 px-3">Barang</th>
                    <th className="py-2.5 px-3 text-right">Stok Kini</th>
                    <th className="py-2.5 px-3 text-right">Rata-rata / Hari</th>
                    <th className="py-2.5 px-3 text-right">Perkiraan Habis</th>
                    <th className="py-2.5 px-3 text-right">Saran Kulakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {intel.stockForecasts.map((f) => (
                    <tr key={f.productId} className="bg-white dark:bg-[#1C1917]">
                      <td className="py-2.5 px-3 font-medium text-stone-900 dark:text-stone-100">
                        {f.name}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                        {Number(f.stockQty).toLocaleString('id-ID')} {f.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-600 dark:text-stone-400">
                        {f.avgDailySold} {f.unit}/hari
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        <span
                          className={
                            f.daysOfCover <= 3
                              ? 'text-rose-600 inline-flex items-center gap-1'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {f.daysOfCover <= 3 && (
                            <AlertTriangle className="w-3 h-3" strokeWidth={1.75} />
                          )}
                          {f.daysOfCover} hari lagi
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        +{f.recommendedReorderQty} {f.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
