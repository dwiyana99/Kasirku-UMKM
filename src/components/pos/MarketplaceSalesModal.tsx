import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';
import type { Product, SalesChannelType } from '../../types/domain';

interface MarketplaceSalesModalProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  onSubmitOrder: (payload: {
    salesChannel: SalesChannelType;
    customerName: string;
    orderRef: string;
    channelCommissionFee: string;
    items: { productId: string; qty: number }[];
  }) => void;
}

const MARKETPLACE_CHANNELS: { id: SalesChannelType; label: string }[] = [
  { id: 'SHOPEE', label: 'Shopee' },
  { id: 'TOKOPEDIA', label: 'Tokopedia' },
  { id: 'TIKTOK_SHOP', label: 'TikTok Shop' },
  { id: 'GOFOOD_GRABFOOD', label: 'GoFood / GrabFood' },
  { id: 'WHATSAPP_ORDER', label: 'Order WhatsApp' },
];

export function MarketplaceSalesModal({
  open,
  onClose,
  products,
  onSubmitOrder,
}: MarketplaceSalesModalProps) {
  const sellable = useMemo(
    () => products.filter((p) => p.itemType !== 'RAW_MATERIAL' && p.isAvailable),
    [products]
  );

  const [salesChannel, setSalesChannel] = useState<SalesChannelType>('SHOPEE');
  const [orderRef, setOrderRef] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [commissionFee, setCommissionFee] = useState('0');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [selectedQty, setSelectedQty] = useState<string>('1');
  const [lines, setLines] = useState<{ productId: string; qty: number }[]>([]);

  const productMap = useMemo(() => new Map(sellable.map((p) => [p.id, p])), [sellable]);

  const grossTotal = useMemo(() => {
    return lines.reduce((sum, l) => {
      const p = productMap.get(l.productId);
      if (!p) return sum;
      return sum.plus(new Decimal(p.sellingPrice || '0').times(l.qty));
    }, new Decimal(0));
  }, [lines, productMap]);

  const feeDec = useMemo(() => {
    const clean = commissionFee.replace(/[^\d.]/g, '');
    return clean ? new Decimal(clean) : new Decimal(0);
  }, [commissionFee]);

  const netPayout = Decimal.max(0, grossTotal.minus(feeDec));

  const handleAddLine = () => {
    const prodId = selectedProductId || sellable[0]?.id;
    const qty = Math.max(1, parseInt(selectedQty, 10) || 1);
    if (!prodId) return;
    setLines((prev) => {
      const existing = prev.find((l) => l.productId === prodId);
      if (existing) {
        return prev.map((l) => (l.productId === prodId ? { ...l, qty: l.qty + qty } : l));
      }
      return [...prev, { productId: prodId, qty }];
    });
    setSelectedQty('1');
  };

  const handleResetAndClose = () => {
    setOrderRef('');
    setCustomerName('');
    setCommissionFee('0');
    setLines([]);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) return;
    const channelLabel =
      MARKETPLACE_CHANNELS.find((c) => c.id === salesChannel)?.label ?? salesChannel;
    onSubmitOrder({
      salesChannel,
      customerName:
        customerName.trim() || `${channelLabel}${orderRef.trim() ? ` #${orderRef.trim()}` : ''}`,
      orderRef: orderRef.trim() || `${salesChannel}-${Date.now().toString().slice(-5)}`,
      channelCommissionFee: feeDec.toFixed(4),
      items: lines,
    });
    handleResetAndClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={handleResetAndClose}
      headerId="marketplace-sales-modal-title"
      testId="marketplace-sales-modal"
      title="Catat Penjualan Marketplace & Online"
      subtitle="Stok toko langsung terpotong, potongan komisi platform tercatat sebagai beban, dan saldo bersih masuk ke Bank Usaha."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {/* Channel Selector */}
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-stone-800 dark:text-stone-200">
            Pilih Channel Penjualan
          </label>
          <div className="flex flex-wrap gap-1.5">
            {MARKETPLACE_CHANNELS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                data-testid={`mp-channel-${ch.id}`}
                onClick={() => setSalesChannel(ch.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                  salesChannel === ch.id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-50'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>

        {/* Order Ref & Customer */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="mp-order-ref" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              No. Pesanan / Resi (Opsional)
            </label>
            <input
              id="mp-order-ref"
              data-testid="mp-order-ref-input"
              type="text"
              value={orderRef}
              onChange={(e) => setOrderRef(e.target.value)}
              placeholder="Mis. 260512SHP991"
              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="mp-customer-name" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Nama Pembeli / Akun (Opsional)
            </label>
            <input
              id="mp-customer-name"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Mis. Ibu Rani (Shopee)"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg"
            />
          </div>
        </div>

        {/* Product Line Picker */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-stone-800 dark:text-stone-200">
            Barang yang Terjual
          </label>
          <div className="flex gap-2">
            <select
              aria-label="Pilih barang terjual"
              data-testid="mp-product-select"
              value={selectedProductId || sellable[0]?.id || ''}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="flex-1 px-2.5 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg"
            >
              {sellable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatRupiah(p.sellingPrice)})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              aria-label="Jumlah barang"
              value={selectedQty}
              onChange={(e) => setSelectedQty(e.target.value)}
              className="w-16 px-2 py-2 text-xs font-mono tabular-nums text-center bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg"
            />
            <button
              type="button"
              data-testid="mp-add-line-btn"
              onClick={handleAddLine}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Tambah</span>
            </button>
          </div>

          {lines.length > 0 && (
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
              {lines.map((line) => {
                const p = productMap.get(line.productId);
                if (!p) return null;
                const sub = new Decimal(p.sellingPrice || '0').times(line.qty);
                return (
                  <div
                    key={line.productId}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white dark:bg-[#1C1917]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                        {p.name}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-stone-500">
                        {line.qty} {p.unit} × {formatRupiah(p.sellingPrice)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                        {formatRupiah(sub)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) => prev.filter((l) => l.productId !== line.productId))
                        }
                        aria-label={`Hapus ${p.name}`}
                        className="p-1 text-stone-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Platform Commission Fee + Net Payout Preview */}
        <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-3">
          <div>
            <label
              htmlFor="mp-commission-fee"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Potongan Biaya Admin / Komisi Platform (Rp)
            </label>
            <input
              id="mp-commission-fee"
              data-testid="mp-commission-input"
              type="number"
              min={0}
              value={commissionFee}
              onChange={(e) => setCommissionFee(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg"
            />
          </div>

          <div className="space-y-1 text-xs border-t border-stone-200 dark:border-stone-800 pt-2.5">
            <div className="flex justify-between text-stone-600 dark:text-stone-400">
              <span>Nilai Order Kotor</span>
              <span className="font-mono tabular-nums">{formatRupiah(grossTotal)}</span>
            </div>
            <div className="flex justify-between text-rose-600 dark:text-rose-400">
              <span>Potongan Komisi Platform (Akun 6104)</span>
              <span className="font-mono tabular-nums">-{formatRupiah(feeDec)}</span>
            </div>
            <div className="flex justify-between font-bold text-stone-900 dark:text-stone-100 pt-1">
              <span>Dana Bersih Masuk Bank (Akun 1102)</span>
              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatRupiah(netPayout)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleResetAndClose}
            className="px-3.5 py-2 text-xs font-medium text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
          >
            Batal
          </button>
          <button
            type="submit"
            data-testid="mp-submit-btn"
            disabled={lines.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-lg"
          >
            <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Catat Penjualan &amp; Potong Stok</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
