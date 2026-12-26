import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  CheckCircle2,
  ClipboardList,
  FileDown,
  MessageCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  computeStockForecastReport,
  type ForecastUrgency,
} from '../../lib/inventory/stock-forecasting';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  buildStructuredReportPdfDoc,
  deliverPdfDocument,
  slugifyPdfFilenamePart,
} from '../../lib/pdf/pdf-share-service';

interface ShoppingNotePanelProps {
  compact?: boolean;
  onNotify?: (msg: string) => void;
}

const URGENCY_BADGE: Record<ForecastUrgency, { label: string; className: string }> = {
  URGENT: { label: 'Hampir Habis', className: 'text-rose-700 font-semibold' },
  SOON: { label: 'Perlu Beli', className: 'text-amber-700 font-semibold' },
  HEALTHY: { label: 'Stok Aman', className: 'text-emerald-700 font-medium' },
};

/**
 * Daftar Catatan Belanja Kulakan / Restok.
 * Output cetak dibatasi tegas hanya: Unduh PDF atau Kirim PDF via WhatsApp.
 */
export function ShoppingNotePanel({ compact = false, onNotify }: ShoppingNotePanelProps) {
  const { activeWorkspace } = useApp();
  const [targetCoverDays, setTargetCoverDays] = useState<number>(14);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [qtyOverrides, setQtyOverrides] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const report = useMemo(
    () =>
      computeStockForecastReport({
        products: activeWorkspace.products,
        orders: activeWorkspace.orders,
        inventoryMovements: activeWorkspace.inventoryMovements,
        config: {
          lookbackDays: 30,
          leadTimeDays: 2,
          targetCoverDays,
        },
      }),
    [
      activeWorkspace.inventoryMovements,
      activeWorkspace.orders,
      activeWorkspace.products,
      targetCoverDays,
    ]
  );

  const noteItems = useMemo(() => {
    const actionable = report.recommendations.filter(
      (r) => r.urgency !== 'HEALTHY' || new Decimal(r.recommendedOrderQty).gt(0)
    );
    const list = actionable.length > 0 ? actionable : report.recommendations;
    return compact ? list.slice(0, 6) : list;
  }, [report.recommendations, compact]);

  const isItemSelected = (id: string, defaultSelected: boolean) =>
    checkedIds[id] !== undefined ? checkedIds[id] : defaultSelected;

  const getBuyQty = (id: string, recommendedQty: string, minAlert: string) => {
    if (qtyOverrides[id] !== undefined) return qtyOverrides[id];
    const rec = Math.ceil(Number(recommendedQty) || 0);
    return String(rec > 0 ? rec : Math.max(5, Math.ceil(Number(minAlert) || 5)));
  };

  const selectedLines = useMemo(() => {
    return noteItems
      .map((item) => {
        const defaultSelected =
          item.urgency !== 'HEALTHY' || new Decimal(item.recommendedOrderQty).gt(0);
        const selected = isItemSelected(item.product.id, defaultSelected);
        const qtyStr = getBuyQty(item.product.id, item.recommendedOrderQty, item.minStockAlert);
        const qtyDec = new Decimal(qtyStr || '0');
        const unitCost = new Decimal(item.product.costPriceAvg || '0');
        const estCost = qtyDec.gt(0) ? qtyDec.times(unitCost) : new Decimal(0);
        return { item, selected, qtyStr, estCost };
      })
      .filter((row) => row.selected && new Decimal(row.qtyStr || '0').gt(0));
  }, [noteItems, checkedIds, qtyOverrides]);

  const totalEstimatedBudget = useMemo(
    () => selectedLines.reduce((acc, r) => acc.plus(r.estCost), new Decimal(0)),
    [selectedLines]
  );

  const flash = (msg: string) => {
    setNotice(msg);
    onNotify?.(msg);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const handleDeliverShoppingNote = async (mode: 'download' | 'share_wa') => {
    if (selectedLines.length === 0) return;
    const todayLabel = new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const doc = buildStructuredReportPdfDoc({
      tenantName: activeWorkspace.tenant.name,
      reportTitle: 'Daftar Belanja Kulakan / Restok Barang',
      periodLabel: `${todayLabel} (Target stok ${targetCoverDays} hari)`,
      kpis: [
        { label: 'Jumlah Barang', value: `${selectedLines.length} item` },
        { label: 'Estimasi Modal', value: formatRupiah(totalEstimatedBudget) },
        {
          label: 'Stok Hampir Habis',
          value: `${report.counts.urgent + report.counts.soon} item`,
        },
      ],
      sections: [
        {
          title: 'Rincian Barang Belanja',
          rows: [
            ...selectedLines.map((row, idx) => ({
              label: `${idx + 1}. ${row.item.product.name} (Sisa: ${Number(row.item.currentStock)} ${row.item.product.unit})`,
              value: `Beli ${row.qtyStr} ${row.item.product.unit} · Est. ${formatRupiah(row.estCost)}`,
            })),
            {
              label: 'Total Perkiraan Belanja',
              value: formatRupiah(totalEstimatedBudget),
              bold: true,
              tone: 'positive',
            },
          ],
        },
      ],
    });

    const fileName = `daftar-kulakan-${slugifyPdfFilenamePart(activeWorkspace.tenant.name)}.pdf`;
    const shareText = [
      `Daftar Kulakan / Restok - ${activeWorkspace.tenant.name} (${todayLabel})`,
      ...selectedLines.map(
        (row, idx) =>
          `${idx + 1}. ${row.item.product.name}: ${row.qtyStr} ${row.item.product.unit} (${formatRupiah(row.estCost)})`
      ),
      `Total Estimasi: ${formatRupiah(totalEstimatedBudget)}`,
    ].join('\n');

    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Daftar Kulakan ${activeWorkspace.tenant.name}`,
      shareText,
      mode,
    });
    flash(res.message);
  };

  return (
    <section
      data-testid="shopping-note-panel"
      aria-label="Daftar Belanja Kulakan"
      className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-stone-100">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
            <h2 className="text-base font-semibold text-stone-900">
              Daftar Belanja Kulakan &amp; Restok
            </h2>
          </div>
          <p className="text-xs text-stone-500">
            Pilih barang yang akan dibeli, lalu unduh PDF atau kirim langsung via WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Target Stok Hari"
            value={targetCoverDays}
            onChange={(e) => setTargetCoverDays(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white text-stone-700"
          >
            <option value={7}>Target 7 Hari</option>
            <option value={14}>Target 14 Hari</option>
            <option value={30}>Target 30 Hari</option>
          </select>
          <button
            type="button"
            disabled={selectedLines.length === 0}
            onClick={() => void handleDeliverShoppingNote('download')}
            data-testid="shopping-note-pdf-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-100 border border-stone-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5 text-rose-600" strokeWidth={1.75} />
            <span>Unduh PDF ({selectedLines.length})</span>
          </button>
          <button
            type="button"
            disabled={selectedLines.length === 0}
            onClick={() => void handleDeliverShoppingNote('share_wa')}
            data-testid="shopping-note-wa-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Kirim PDF via WA</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      )}

      {/* Simple Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="border border-stone-200 rounded-lg p-3.5">
          <p className="text-[11px] text-stone-500">Barang Dipilih</p>
          <p className="text-lg font-bold font-mono tabular-nums text-stone-900 mt-0.5">
            {selectedLines.length} item
          </p>
        </div>
        <div className="border border-stone-200 rounded-lg p-3.5">
          <p className="text-[11px] text-stone-500">Perkiraan Modal Belanja</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
            {formatRupiah(totalEstimatedBudget)}
          </p>
        </div>
        <div className="border border-stone-200 rounded-lg p-3.5">
          <p className="text-[11px] text-stone-500">Stok Hampir Habis</p>
          <p className="text-lg font-bold font-mono tabular-nums text-rose-700 mt-0.5">
            {report.counts.urgent + report.counts.soon} item
          </p>
        </div>
      </div>

      {/* Checklist Table */}
      {noteItems.length === 0 ? (
        <div className="py-8 text-center text-xs text-stone-500 border border-dashed border-stone-200 rounded-lg">
          Belum ada data barang. Tambahkan barang di menu Daftar Barang terlebih dahulu.
        </div>
      ) : (
        <div className="border border-stone-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
              <tr>
                <th className="py-2.5 px-3 w-10 text-center">Beli</th>
                <th className="py-2.5 px-3">Nama Barang</th>
                <th className="py-2.5 px-3 text-right">Sisa Stok</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right w-32">Jumlah Beli</th>
                <th className="py-2.5 px-3 text-right">Estimasi Modal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {noteItems.map((item) => {
                const defaultSelected =
                  item.urgency !== 'HEALTHY' || new Decimal(item.recommendedOrderQty).gt(0);
                const checked = isItemSelected(item.product.id, defaultSelected);
                const qtyStr = getBuyQty(
                  item.product.id,
                  item.recommendedOrderQty,
                  item.minStockAlert
                );
                const estCost = new Decimal(qtyStr || '0').times(
                  new Decimal(item.product.costPriceAvg || '0')
                );

                return (
                  <tr key={item.product.id} className={checked ? 'bg-white' : 'bg-stone-50/50 opacity-65'}>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${item.product.name}`}
                        checked={checked}
                        onChange={(e) =>
                          setCheckedIds((prev) => ({
                            ...prev,
                            [item.product.id]: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 rounded accent-emerald-600"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-stone-900">{item.product.name}</p>
                      <p className="text-[11px] text-stone-500">
                        Modal rata-rata {formatRupiah(item.product.costPriceAvg)}/{item.product.unit}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-700">
                      {Number(item.currentStock).toLocaleString('id-ID')} {item.product.unit}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`whitespace-nowrap ${URGENCY_BADGE[item.urgency].className}`}>
                        {URGENCY_BADGE[item.urgency].label}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={qtyStr}
                          aria-label={`Jumlah beli ${item.product.name}`}
                          onChange={(e) =>
                            setQtyOverrides((prev) => ({
                              ...prev,
                              [item.product.id]: e.target.value,
                            }))
                          }
                          className="w-16 px-2 py-1 text-right font-mono tabular-nums border border-stone-200 rounded bg-white"
                        />
                        <span className="text-[11px] text-stone-500">{item.product.unit}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-stone-900">
                      {formatRupiah(estCost)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
