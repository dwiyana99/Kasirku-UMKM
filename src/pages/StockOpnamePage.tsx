import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileDown,
  FileSpreadsheet,
  MessageCircle,
  Search,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useApp } from '../context/AppContext';
import { downloadExcelWorkbook } from '../lib/export/excel-spreadsheet';
import {
  buildStructuredReportPdfDoc,
  deliverPdfDocument,
  slugifyPdfFilenamePart,
} from '../lib/pdf/pdf-share-service';
import { formatRupiah } from '../lib/pos/checkout-service';
import type { StockOpnameSession } from '../types/domain';

export function StockOpnamePage() {
  const {
    activeWorkspace,
    createBlindOpnameSession,
    updateOpnamePhysicalQty,
    approveOpnameSessionById,
  } = useApp();

  const branches = activeWorkspace.branches ?? [];
  const opnameSessions: StockOpnameSession[] =
    activeWorkspace.opnameSessions ?? activeWorkspace.stockOpnameSessions ?? [];

  const [selectedBranchId, setSelectedBranchId] = useState<string>(branches[0]?.id ?? '');
  const [blindMode, setBlindMode] = useState<boolean>(true);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [scanInput, setScanInput] = useState('');
  const [searchItem, setSearchItem] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const activeSession: StockOpnameSession | null = useMemo(() => {
    if (activeSessionId) {
      return opnameSessions.find((s) => s.id === activeSessionId) ?? opnameSessions[0] ?? null;
    }
    return (
      opnameSessions.find((s) => s.status === 'DRAFT' || s.status === 'IN_PROGRESS') ??
      opnameSessions[0] ??
      null
    );
  }, [activeSessionId, opnameSessions]);

  const filteredItems = useMemo(() => {
    if (!activeSession) return [];
    const q = searchItem.trim().toLowerCase();
    if (!q) return activeSession.items;
    return activeSession.items.filter(
      (it) =>
        (it.productName || it.productNameSnapshot || '').toLowerCase().includes(q) ||
        (it.sku || it.skuSnapshot || '').toLowerCase().includes(q)
    );
  }, [activeSession, searchItem]);

  const sessionMetrics = useMemo(() => {
    if (!activeSession) {
      return { matched: 0, shortage: 0, surplus: 0, netValue: '0' };
    }
    let matched = 0;
    let shortage = 0;
    let surplus = 0;
    let netVal = new Decimal(0);
    for (const item of activeSession.items) {
      const diff = new Decimal(item.varianceQty || '0');
      if (diff.eq(0)) matched += 1;
      else if (diff.lt(0)) shortage += 1;
      else surplus += 1;
      netVal = netVal.plus(new Decimal(item.varianceValue || '0'));
    }
    return { matched, shortage, surplus, netValue: netVal.toFixed(4) };
  }, [activeSession]);

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4500);
  };

  const handleStartSession = () => {
    const branchId = selectedBranchId || branches[0]?.id || 'branch-main';
    try {
      const created = createBlindOpnameSession(branchId, blindMode);
      setActiveSessionId(created.id);
      notify(
        'success',
        `Sesi ${created.sessionNumber} siap dihitung (${blindMode ? 'Mode Blind Count' : 'Mode Terbuka'}).`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat sesi stok opname.');
    }
  };

  const handleScanBarcode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || activeSession.status === 'APPROVED') return;
    const code = scanInput.trim().toLowerCase();
    if (!code) return;

    const matchedProd = activeWorkspace.products.find(
      (p) => p.barcodeQr.toLowerCase() === code || p.sku.toLowerCase() === code
    );
    const targetItem = activeSession.items.find(
      (it) =>
        (it.sku || it.skuSnapshot || '').toLowerCase() === code ||
        (matchedProd && it.productId === matchedProd.id)
    );
    if (!targetItem) {
      notify('error', `Kode "${scanInput.trim()}" tidak ditemukan di daftar opname.`);
      return;
    }
    const nextQty = new Decimal(targetItem.physicalQty || '0').plus(1).toFixed(4);
    updateOpnamePhysicalQty(activeSession.id, targetItem.productId, nextQty);
    setScanInput('');
    notify(
      'success',
      `${targetItem.productName || targetItem.productNameSnapshot} (+1) -> ${Number(nextQty)} ${targetItem.unit || targetItem.unitSnapshot || 'pcs'}.`
    );
  };

  const handleExportExcel = () => {
    if (!activeSession) return;
    downloadExcelWorkbook(`laporan-stok-opname-${activeSession.sessionNumber}.xls`, [
      {
        name: 'Stok Opname',
        headers: [
          'No. Sesi',
          'Cabang',
          'Nama Barang',
          'SKU',
          'Satuan',
          'Stok Sistem',
          'Hitungan Fisik',
          'Selisih Jumlah',
          'Nilai Selisih (Rp)',
        ],
        rows: activeSession.items.map((it) => [
          activeSession.sessionNumber,
          activeSession.branchName || 'Toko Utama',
          it.productName || it.productNameSnapshot || 'Produk',
          it.sku || it.skuSnapshot || '-',
          it.unit || it.unitSnapshot || 'pcs',
          Number(new Decimal(it.systemQtySnapshot || '0').toFixed(2)),
          Number(new Decimal(it.physicalQty || '0').toFixed(2)),
          Number(new Decimal(it.varianceQty || '0').toFixed(2)),
          Number(new Decimal(it.varianceValue || '0').toFixed(0)),
        ]),
      },
    ]);
    notify('success', `Excel Laporan Stok Opname ${activeSession.sessionNumber} diunduh.`);
  };

  const handleExportPdfOrWa = async (mode: 'download' | 'share_wa') => {
    if (!activeSession) return;
    const isBlindDraft = activeSession.isBlindCount && activeSession.status !== 'APPROVED';
    const doc = buildStructuredReportPdfDoc({
      tenantName: activeWorkspace.tenant.name,
      reportTitle: `Laporan Stok Opname · ${activeSession.sessionNumber}`,
      periodLabel: `${activeSession.branchName || 'Toko Utama'} · ${(activeSession.approvedAt || activeSession.createdAt).slice(0, 10)} (${activeSession.status === 'APPROVED' ? 'Disetujui' : 'Draft'})`,
      kpis: [
        { label: 'Total Barang', value: `${activeSession.items.length} item` },
        { label: 'Sesuai', value: isBlindDraft ? '-' : `${sessionMetrics.matched} item` },
        {
          label: 'Selisih Kurang / Lebih',
          value: isBlindDraft ? '-' : `${sessionMetrics.shortage} / ${sessionMetrics.surplus}`,
        },
        {
          label: 'Nilai Selisih',
          value: isBlindDraft ? '-' : formatRupiah(sessionMetrics.netValue),
        },
      ],
      sections: [
        {
          title: 'Rincian Hitungan Fisik & Selisih',
          rows: activeSession.items.map((it) => {
            const vQty = new Decimal(it.varianceQty || '0');
            const pName = it.productName || it.productNameSnapshot || 'Produk';
            const pSku = it.sku || it.skuSnapshot || '-';
            const pUnit = it.unit || it.unitSnapshot || 'pcs';
            return {
              label: `${pName} (${pSku})`,
              value: isBlindDraft
                ? `Fisik: ${Number(it.physicalQty)} ${pUnit}`
                : `Sistem ${Number(it.systemQtySnapshot)} · Fisik ${Number(it.physicalQty)} · Selisih ${vQty.gt(0) ? '+' : ''}${Number(vQty)} ${pUnit} (${formatRupiah(it.varianceValue)})`,
              tone: isBlindDraft
                ? 'neutral'
                : vQty.lt(0)
                ? 'negative'
                : vQty.gt(0)
                ? 'positive'
                : 'neutral',
            };
          }),
        },
      ],
    });

    const fileName = `laporan-stok-opname-${slugifyPdfFilenamePart(activeSession.sessionNumber)}.pdf`;
    const shareText = `Laporan Stok Opname ${activeSession.sessionNumber} (${activeWorkspace.tenant.name})\nCabang: ${activeSession.branchName}\nTotal Item: ${activeSession.items.length} | Nilai Selisih: ${isBlindDraft ? 'Menunggu Persetujuan' : formatRupiah(sessionMetrics.netValue)}.`;

    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Laporan Stok Opname ${activeSession.sessionNumber}`,
      shareText,
      mode,
    });
    notify('success', res.message);
  };

  return (
    <AppShell
      title="Stok Opname"
      subtitle="Hitung fisik stok barang secara berkala, cek selisih, dan cetak laporan opname."
      primaryAction={
        <button
          type="button"
          data-testid="start-blind-opname-btn"
          onClick={handleStartSession}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
        >
          <ClipboardCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Mulai Sesi Opname</span>
        </button>
      }
    >
      <div className="space-y-5" data-testid="dedicated-stock-opname-page">
        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Controls Bar: Branch, Mode & Session Selector */}
        <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            {branches.length > 0 && (
              <div>
                <label
                  htmlFor="opname-branch-select"
                  className="block text-[11px] font-semibold text-stone-600 mb-1"
                >
                  Lokasi / Cabang
                </label>
                <select
                  id="opname-branch-select"
                  value={selectedBranchId || branches[0]?.id || ''}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-stone-200 rounded-lg bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {opnameSessions.length > 1 && (
              <div>
                <label
                  htmlFor="opname-session-select"
                  className="block text-[11px] font-semibold text-stone-600 mb-1"
                >
                  Riwayat Sesi
                </label>
                <select
                  id="opname-session-select"
                  value={activeSession?.id ?? ''}
                  onChange={(e) => setActiveSessionId(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono border border-stone-200 rounded-lg bg-white"
                >
                  {opnameSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.sessionNumber} ({s.status === 'APPROVED' ? 'Selesai' : 'Draft'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 py-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={blindMode}
                onChange={(e) => setBlindMode(e.target.checked)}
                className="rounded border-stone-300 accent-emerald-600"
              />
              <span>Sembunyikan stok sistem saat hitung (Blind Count)</span>
            </label>
          </div>

          {activeSession && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="opname-export-excel-btn"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>Excel</span>
              </button>
              <button
                type="button"
                data-testid="opname-export-pdf-btn"
                onClick={() => void handleExportPdfOrWa('download')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
              >
                <FileDown className="w-3.5 h-3.5 text-rose-600" strokeWidth={1.75} />
                <span>PDF</span>
              </button>
              <button
                type="button"
                data-testid="opname-share-wa-btn"
                onClick={() => void handleExportPdfOrWa('share_wa')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Kirim PDF via WA</span>
              </button>
            </div>
          )}
        </div>

        {/* Active Session Table */}
        {activeSession ? (
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-stone-900">
                  {activeSession.sessionNumber} · {activeSession.branchName || 'Toko Utama'}
                </p>
                <p className="text-xs text-stone-500 mt-0.5 flex flex-wrap items-center gap-2">
                  <span>
                    Status:{' '}
                    <strong>
                      {activeSession.status !== 'APPROVED' ? 'Sedang Dihitung' : 'Disetujui'}
                    </strong>
                  </span>
                  <span>·</span>
                  {activeSession.isBlindCount ? (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                      <EyeOff className="w-3 h-3" strokeWidth={1.75} /> Blind Count
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-stone-600">
                      <Eye className="w-3 h-3" strokeWidth={1.75} /> Mode Terbuka
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchItem}
                    onChange={(e) => setSearchItem(e.target.value)}
                    placeholder="Cari barang..."
                    aria-label="Cari barang di opname"
                    className="pl-8 pr-3 py-1.5 text-xs border border-stone-200 rounded-lg w-40 sm:w-48"
                  />
                </div>

                {activeSession.status !== 'APPROVED' && (
                  <>
                    <form onSubmit={handleScanBarcode} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="Scan Barcode / SKU (+1)"
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                        className="px-3 py-1.5 text-xs font-mono border border-stone-200 rounded-lg w-44"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 rounded-lg"
                      >
                        +1
                      </button>
                    </form>

                    <button
                      type="button"
                      data-testid="approve-opname-btn"
                      onClick={() => {
                        approveOpnameSessionById(activeSession.id);
                        notify(
                          'success',
                          `Sesi ${activeSession.sessionNumber} disetujui. Stok fisik dan jurnal selisih otomatis diperbarui.`
                        );
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                    >
                      Setujui &amp; Sesuaikan Stok
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500">
                    <th className="px-4 py-3">Nama Barang &amp; SKU</th>
                    <th className="px-4 py-3 text-right">Stok Sistem</th>
                    <th className="px-4 py-3 text-right">Hitungan Fisik</th>
                    <th className="px-4 py-3 text-right">Selisih Jumlah</th>
                    <th className="px-4 py-3 text-right">Nilai Selisih (Modal)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredItems.map((item) => {
                    const hideSystem =
                      activeSession.isBlindCount && activeSession.status !== 'APPROVED';
                    const varQty = new Decimal(item.varianceQty || '0');
                    const pName = item.productName || item.productNameSnapshot || 'Produk';
                    const pSku = item.sku || item.skuSnapshot || '-';
                    const pUnit = item.unit || item.unitSnapshot || 'pcs';
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-stone-900">{pName}</p>
                          <p className="text-[11px] font-mono text-stone-500">
                            {pSku} · {pUnit}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-600">
                          {hideSystem ? (
                            <span className="text-stone-400 italic">Disembunyikan</span>
                          ) : (
                            `${Number(new Decimal(item.systemQtySnapshot).toFixed(2)).toLocaleString('id-ID')} ${pUnit}`
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {activeSession.status !== 'APPROVED' ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                aria-label={`Hitungan fisik ${pName}`}
                                value={new Decimal(item.physicalQty).toDecimalPlaces(2).toString()}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  if (!raw) {
                                    updateOpnamePhysicalQty(activeSession.id, item.productId, '0');
                                    return;
                                  }
                                  try {
                                    const parsed = new Decimal(raw);
                                    const safe = !parsed.isFinite() || parsed.lt(0) ? '0' : parsed.toString();
                                    updateOpnamePhysicalQty(activeSession.id, item.productId, safe);
                                  } catch {
                                    updateOpnamePhysicalQty(activeSession.id, item.productId, '0');
                                  }
                                }}
                                className="w-24 px-2 py-1 text-right font-mono tabular-nums text-xs border border-stone-300 rounded-md"
                              />
                              <span className="text-[11px] text-stone-500">{pUnit}</span>
                            </div>
                          ) : (
                            <span className="font-mono font-semibold tabular-nums text-stone-900">
                              {Number(new Decimal(item.physicalQty).toFixed(2)).toLocaleString('id-ID')}{' '}
                              {pUnit}
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                            hideSystem
                              ? 'text-stone-400'
                              : varQty.lt(0)
                              ? 'text-rose-700'
                              : varQty.gt(0)
                              ? 'text-emerald-700'
                              : 'text-stone-500'
                          }`}
                        >
                          {hideSystem
                            ? '-'
                            : `${varQty.gt(0) ? '+' : ''}${Number(varQty.toFixed(2)).toLocaleString('id-ID')} ${pUnit}`}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-800">
                          {hideSystem ? '-' : formatRupiah(item.varianceValue)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-3">
            <ClipboardCheck className="w-8 h-8 text-stone-400 mx-auto" strokeWidth={1.75} />
            <p className="text-sm font-semibold text-stone-900">Belum ada sesi Stok Opname</p>
            <p className="text-xs text-stone-500 max-w-md mx-auto">
              Gunakan menu ini untuk mencocokkan stok fisik dengan stok sistem, bukan menambah/mengurangi langsung di tabel Daftar Barang.
            </p>
            <button
              type="button"
              onClick={handleStartSession}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <ClipboardCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Mulai Sesi Opname Pertama</span>
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
