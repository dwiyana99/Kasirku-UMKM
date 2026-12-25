import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowRight,
  CheckCircle2,
  MessageCircle,
  PackageSearch,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { LowStockAlertWidget } from '../components/inventory/LowStockAlertWidget';
import { ShoppingNotePanel } from '../components/inventory/ShoppingNotePanel';
import { ModalShell } from '../components/ui/ModalShell';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { WaDocShareModal } from '../components/whatsapp/WaDocShareModal';
import { useApp } from '../context/AppContext';
import { evaluateStockAlerts } from '../lib/inventory/stock-monitoring';
import { formatRupiah } from '../lib/pos/checkout-service';
import { tenantHasAddOn } from '../lib/saas/hybrid-pricing';
import { buildPoPublicDocPayload } from '../lib/whatsapp/doc-payload-builders';
import {
  formatPoSupplierWaMessage,
  type PublicShareDocumentPayload,
} from '../lib/whatsapp/shareable-wa-doc';
import type { PurchaseOrder } from '../types/domain';

interface QuickPoDraftLine {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  currentStock: string;
  orderQty: string;
  unitCost: string;
}

export function RestockMonitorPage() {
  const { activeWorkspace, navigate, createPurchaseOrder } = useApp();
  const [notice, setNotice] = useState<string | null>(null);

  // 1-Click Quick PO Modal state
  const [quickPoOpen, setQuickPoOpen] = useState(false);
  const [quickSupplierId, setQuickSupplierId] = useState('');
  const [quickSupplierName, setQuickSupplierName] = useState('');
  const [quickSupplierPhone, setQuickSupplierPhone] = useState('');
  const [quickPaymentType, setQuickPaymentType] = useState<'TUNAI' | 'TEMPO_HUTANG'>('TEMPO_HUTANG');
  const [quickNotes, setQuickNotes] = useState('');
  const [quickLines, setQuickLines] = useState<QuickPoDraftLine[]>([]);

  // Zero-API WA Share Modal state
  const [waModalState, setWaModalState] = useState<{
    po: PurchaseOrder;
    payload: PublicShareDocumentPayload;
    supplierPhone: string;
  } | null>(null);

  const hasPo = tenantHasAddOn(activeWorkspace.tenant, 'ADDON_PURCHASE_ORDER');
  const evaluation = evaluateStockAlerts(activeWorkspace.products);
  const suppliers = activeWorkspace.suppliers ?? [];
  const branches = activeWorkspace.branches ?? [];

  const openQuickPoModal = () => {
    const lowIds = new Set(evaluation.alerts.map((a) => a.product.id));
    const sourceProducts =
      lowIds.size > 0
        ? activeWorkspace.products.filter((p) => lowIds.has(p.id))
        : activeWorkspace.products.filter((p) => p.itemType !== 'SERVICE_FREELANCE').slice(0, 5);

    const draft: QuickPoDraftLine[] = sourceProducts.map((p) => {
      const cur = new Decimal(p.stockQty || '0');
      const min = new Decimal(p.minStockAlert || '5');
      const recommended = Decimal.max(new Decimal(5), min.times(2).minus(cur)).toDecimalPlaces(0);
      return {
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        unit: p.unit || 'pcs',
        currentStock: cur.toDecimalPlaces(1).toString(),
        orderQty: recommended.toString(),
        unitCost: new Decimal(p.costPriceAvg || '0').toDecimalPlaces(0).toString(),
      };
    });

    setQuickLines(draft);
    const defaultSup = suppliers[0];
    setQuickSupplierId(defaultSup?.id || '');
    setQuickSupplierName(defaultSup?.name || 'Supplier Langganan');
    setQuickSupplierPhone(defaultSup?.phone || '');
    setQuickPaymentType('TEMPO_HUTANG');
    setQuickNotes('Mohon kirim sesuai daftar barang di link PO.');
    setQuickPoOpen(true);
  };

  const quickPoTotal = useMemo(() => {
    return quickLines.reduce((acc, line) => {
      const q = new Decimal(line.orderQty || '0');
      const c = new Decimal(line.unitCost || '0');
      return acc.plus(q.gt(0) && c.gte(0) ? q.times(c) : new Decimal(0));
    }, new Decimal(0));
  }, [quickLines]);

  const handleCreateQuickPoAndShareWa = (e: React.FormEvent) => {
    e.preventDefault();
    const validLines = quickLines.filter((l) => {
      try {
        return new Decimal(l.orderQty || '0').gt(0);
      } catch {
        return false;
      }
    });
    if (validLines.length === 0) return;

    const now = new Date().toISOString();
    const poSeq = (activeWorkspace.purchaseOrders ?? []).length + 1;
    const poNumber = `PO-${now.slice(0, 10).replace(/-/g, '')}-${String(poSeq).padStart(3, '0')}`;
    const supName = quickSupplierName.trim() || 'Supplier Umum';
    const items = validLines.map((l) => {
      const q = new Decimal(l.orderQty || '0');
      const c = new Decimal(l.unitCost || '0');
      return {
        productId: l.productId,
        productName: l.productName,
        productNameSnapshot: l.productName,
        sku: l.sku,
        unit: l.unit,
        unitSnapshot: l.unit,
        orderedQty: q.toFixed(4),
        receivedQty: '0.0000',
        unitCost: c.toFixed(4),
        unitCostEstimate: c.toFixed(4),
        lineTotal: q.times(c).toFixed(4),
      };
    });
    const totalEst = items.reduce(
      (acc, it) => acc.plus(new Decimal(it.lineTotal)),
      new Decimal(0)
    );

    const createdPo = createPurchaseOrder({
      id: `po-quick-${Date.now()}`,
      tenantId: activeWorkspace.tenant.id,
      branchId: branches[0]?.id || null,
      poNumber,
      supplierId: quickSupplierId || null,
      supplierName: supName,
      status: 'ORDERED',
      paymentType: quickPaymentType,
      landedCostShipping: '0.0000',
      paidAmount: '0.0000',
      notes: quickNotes.trim() || undefined,
      createdAt: now,
      createdByName: 'Owner',
      items,
      totalEstimatedCost: totalEst.toFixed(4),
    });

    const payload = buildPoPublicDocPayload({
      po: createdPo,
      tenant: activeWorkspace.tenant,
      branchName: branches[0]?.name,
      supplierPhoneWa: quickSupplierPhone.trim() || undefined,
    });

    setQuickPoOpen(false);
    setNotice(
      `PO ${createdPo.poNumber} berhasil dibuat untuk ${supName} (${validLines.length} item). Siap dikirim ke WhatsApp supplier!`
    );
    setWaModalState({
      po: createdPo,
      payload,
      supplierPhone: quickSupplierPhone.trim(),
    });
  };

  return (
    <AppShell
      title="Monitor Stok & Peringatan Restok"
      subtitle="Pantau barang menipis, buat PO 1-klik langsung ke WhatsApp supplier, dan cetak catatan belanja."
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="restock-quick-po-btn"
            onClick={openQuickPoModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Buat PO 1-Klik &amp; Kirim WA</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/purchasing/restock')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
          >
            <ShoppingCart className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Kulakan Cepat (Tunai)</span>
          </button>
          {hasPo && (
            <button
              type="button"
              onClick={() => navigate('/purchasing/po')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
            >
              <span>Kelola Semua PO</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-6" data-testid="restock-monitor-page">
        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
              {notice}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-emerald-700 hover:underline font-semibold"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Top Summary Strip — Clean Hairline Surface */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-stone-200 border border-stone-200 rounded-xl overflow-hidden">
          <div className="bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Barang Dipantau
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-stone-900">
              {evaluation.totalTrackedCount}
            </p>
            <p className="mt-0.5 text-xs text-stone-500">SKU aktif di gudang</p>
          </div>
          <div className="bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600">
              Stok Habis / Kritis
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-700">
              {evaluation.counts.outOfStock + evaluation.counts.critical}
            </p>
            <p className="mt-0.5 text-xs text-stone-500">Perlu segera dibeli</p>
          </div>
          <div className="bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
              Mendekati Minimum
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700">
              {evaluation.counts.lowWarning}
            </p>
            <p className="mt-0.5 text-xs text-stone-500">Siapkan rencana belanja</p>
          </div>
          <div className="bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Stok Aman
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {Math.max(0, evaluation.totalTrackedCount - evaluation.counts.total)}
            </p>
            <p className="mt-0.5 text-xs text-stone-500">Di atas batas minimum</p>
          </div>
        </div>

        {evaluation.totalTrackedCount === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3">
            <PackageSearch className="w-8 h-8 mx-auto text-stone-400" strokeWidth={1.75} />
            <h2 className="text-base font-bold text-stone-900">Belum Ada Barang Stok yang Dipantau</h2>
            <p className="text-sm text-stone-500 max-w-md mx-auto">
              Tambahkan barang atau bahan baku di Katalog terlebih dahulu agar peringatan stok menipis dan catatan belanja otomatis aktif.
            </p>
            <button
              type="button"
              onClick={() => navigate('/catalog/products')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <span>Buka Katalog Barang</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        ) : (
          <>
            {/* Monitor Stok & Peringatan Restok Widget */}
            <LowStockAlertWidget
              onRestockSuccess={(msg) => setNotice(msg)}
            />

            {/* Daftar Catatan Belanja Kulakan (Siap Cetak) */}
            <ShoppingNotePanel onNotify={(msg) => setNotice(msg)} />
          </>
        )}
      </div>

      {/* 1-Click Quick PO from Low Stock Modal */}
      <ModalShell
        open={quickPoOpen}
        onClose={() => setQuickPoOpen(false)}
        headerId="quick-po-modal-title"
        title="Buat PO 1-Klik dari Stok Menipis"
        subtitle="Otomatis mengisi daftar barang yang perlu dibeli, lalu siapkan link dokumen PDF & Excel untuk dikirim via WhatsApp supplier (Rp0 WA API)."
      >
        <form onSubmit={handleCreateQuickPoAndShareWa} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Pilih Supplier Tersimpan (Opsional)
              </label>
              <SearchableSelect
                value={quickSupplierId}
                onChange={(val) => {
                  setQuickSupplierId(val);
                  const found = suppliers.find((s) => s.id === val);
                  if (found) {
                    setQuickSupplierName(found.name);
                    setQuickSupplierPhone(found.phone || '');
                  }
                }}
                options={suppliers.map((s) => ({
                  value: s.id,
                  label: s.name,
                  sublabel: s.phone,
                }))}
                placeholder="Pilih supplier..."
                searchPlaceholder="Cari supplier..."
                ariaLabel="Pilih supplier untuk PO"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Nama Supplier
              </label>
              <input
                type="text"
                required
                value={quickSupplierName}
                onChange={(e) => setQuickSupplierName(e.target.value)}
                data-testid="quick-po-supplier-name"
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Nomor WhatsApp Supplier
              </label>
              <input
                type="tel"
                value={quickSupplierPhone}
                onChange={(e) => setQuickSupplierPhone(e.target.value)}
                placeholder="081234567890"
                data-testid="quick-po-supplier-phone"
                className="w-full px-3 py-2 text-xs font-mono border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Rencana Pembayaran
              </label>
              <select
                value={quickPaymentType}
                onChange={(e) => setQuickPaymentType(e.target.value as 'TUNAI' | 'TEMPO_HUTANG')}
                className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white"
              >
                <option value="TEMPO_HUTANG">Tempo / Hutang Usaha</option>
                <option value="TUNAI">Tunai / Transfer Langsung</option>
              </select>
            </div>
          </div>

          <div className="border border-stone-200 rounded-lg overflow-hidden">
            <div className="bg-stone-50 px-3 py-2 border-b border-stone-200 flex items-center justify-between text-xs">
              <span className="font-semibold text-stone-800">
                Daftar Barang Dipesan ({quickLines.length} item)
              </span>
              <span className="font-mono font-bold tabular-nums text-emerald-700">
                Estimasi: {formatRupiah(quickPoTotal.toFixed(4))}
              </span>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-stone-100">
              {quickLines.map((line, idx) => (
                <div
                  key={line.productId}
                  className="px-3 py-2.5 grid grid-cols-12 gap-2 items-center text-xs"
                >
                  <div className="col-span-5">
                    <p className="font-semibold text-stone-900 truncate">{line.productName}</p>
                    <p className="text-[11px] text-stone-500">
                      Sisa stok: <span className="font-mono">{line.currentStock}</span> {line.unit}
                    </p>
                  </div>
                  <div className="col-span-3">
                    <label className="block text-[10px] text-stone-500">Qty Pesan</label>
                    <input
                      type="number"
                      min="1"
                      value={line.orderQty}
                      onChange={(e) => {
                        const val = e.target.value;
                        setQuickLines((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, orderQty: val } : item))
                        );
                      }}
                      className="w-full px-2 py-1 text-xs font-mono border border-stone-300 rounded"
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="block text-[10px] text-stone-500">Harga Beli (Rp)</label>
                    <input
                      type="number"
                      min="0"
                      value={line.unitCost}
                      onChange={(e) => {
                        const val = e.target.value;
                        setQuickLines((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, unitCost: val } : item))
                        );
                      }}
                      className="w-full px-2 py-1 text-xs font-mono border border-stone-300 rounded"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setQuickLines((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Hapus ${line.productName}`}
                      className="p-1 text-stone-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Catatan untuk Supplier (Opsional)
            </label>
            <input
              type="text"
              value={quickNotes}
              onChange={(e) => setQuickNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setQuickPoOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              data-testid="quick-po-submit-btn"
              disabled={quickLines.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 rounded-lg"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Terbitkan PO &amp; Siapkan Link WA</span>
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Zero-API WhatsApp Share Modal for Created PO */}
      <WaDocShareModal
        open={Boolean(waModalState)}
        onClose={() => setWaModalState(null)}
        title={`Kirim PO ${waModalState?.po.poNumber ?? ''} ke WhatsApp Supplier`}
        recipientLabel="Nomor WhatsApp Supplier"
        defaultPhoneWa={waModalState?.supplierPhone || ''}
        payload={waModalState?.payload || null}
        buildMessage={(shareUrl) =>
          waModalState
            ? formatPoSupplierWaMessage({
                tenantName: activeWorkspace.tenant.name,
                poNumber: waModalState.po.poNumber,
                supplierName: waModalState.po.supplierName,
                itemCount: waModalState.po.items.length,
                totalAmount: waModalState.po.totalEstimatedCost,
                paymentTypeLabel:
                  waModalState.po.paymentType === 'TEMPO_HUTANG'
                    ? 'Tempo / Hutang Usaha'
                    : 'Tunai / Transfer',
                notes: waModalState.po.notes,
                shareUrl,
              })
            : ''
        }
      />
    </AppShell>
  );
}
