import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudUpload,
  Copy,
  ExternalLink,
  FileDown,
  Lock,
  MessageCircle,
  Package,
  QrCode,
  Settings,
  Share2,
  Wallet,
} from 'lucide-react';
import Decimal from 'decimal.js';
import { triggerHaptic } from '../../lib/platform/haptics';
import { useApp } from '../../context/AppContext';
import {
  computeLiveShiftReconciliation,
  resolveCashierShiftModeEnabled,
  type LiveShiftReconciliationResult,
} from '../../lib/pos/shift-reconciliation';
import {
  buildOwnerRecapWaUrl,
  evaluateWhatsappSendingPolicy,
} from '../../lib/messaging/whatsapp-policy';
import {
  buildDailyClosingPdfDoc,
  downloadDailyClosingPdf,
} from '../../lib/pdf/tier1-report-pdf';
import { deliverPdfDocument, slugifyPdfFilenamePart } from '../../lib/pdf/pdf-share-service';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { ModalShell } from '../ui/ModalShell';
import { FonnteSendModal } from '../whatsapp/FonnteSendModal';

interface DailyClosingModalProps {
  open: boolean;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

/**
 * Unified Tutup Kasir, Cek Selisih Shift & Rekap Harian (100% Zero AI Token, Decimal.js)
 * Automatically syncs Penjualan Tunai, QRIS Dinamis (DOKU), Non-Tunai lain & Biaya Keluar.
 */
export function DailyClosingModal({ open, onClose, onNotify }: DailyClosingModalProps) {
  const {
    activeWorkspace,
    closeActiveCashierShift,
    triggerManualBackupNow,
    hasAddOn,
    isQrisFrozen,
    navigate,
    session,
  } = useApp();
  const tenant = activeWorkspace.tenant;
  const savedOwnerWa = tenant.settings?.businessWhatsappNumber?.trim() || '';
  const openShift = useMemo(
    () => (activeWorkspace.cashierShifts ?? []).find((s) => s.status === 'OPEN') ?? null,
    [activeWorkspace.cashierShifts]
  );
  const shiftModeEnabled = useMemo(() => resolveCashierShiftModeEnabled(tenant), [tenant]);

  const [openingCash, setOpeningCash] = useState<string>('0');
  const [actualCash, setActualCash] = useState<string>('');
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [fonnteOpen, setFonnteOpen] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [denomOpen, setDenomOpen] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, string>>({
    100000: '',
    50000: '',
    20000: '',
    10000: '',
    5000: '',
    2000: '',
    1000: '',
  });
  const [frozenAfterClose, setFrozenAfterClose] = useState<{
    recon: LiveShiftReconciliationResult;
    statusMsg: string;
  } | null>(null);

  const prevOpenRef = React.useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setFrozenAfterClose(null);
    setCopiedNotice(null);
    setActualCash('');
    setDenomOpen(false);
    setDenomCounts({
      100000: '',
      50000: '',
      20000: '',
      10000: '',
      5000: '',
      2000: '',
      1000: '',
    });
    if (openShift) {
      setOpeningCash(
        new Decimal(openShift.openingCash || '0').toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString()
      );
    } else {
      setOpeningCash('0');
    }
  }, [open, openShift]);

  const handleDenomChange = (denom: number, rawQty: string) => {
    const cleanQty = rawQty.replace(/\D/g, '');
    const next = { ...denomCounts, [denom]: cleanQty };
    setDenomCounts(next);
    let total = new Decimal(0);
    for (const [k, v] of Object.entries(next)) {
      const qty = parseInt(v || '0', 10);
      if (qty > 0) {
        total = total.plus(new Decimal(k).times(qty));
      }
    }
    setActualCash(total.toFixed(0));
  };

  const waPolicy = useMemo(
    () =>
      evaluateWhatsappSendingPolicy({
        businessWhatsappNumber: savedOwnerWa,
        hasFonnte: hasAddOn('ADDON_WA_FONNTE'),
        preferredChannel: tenant.settings?.whatsappChannelMode,
      }),
    [savedOwnerWa, hasAddOn, tenant.settings?.whatsappChannelMode]
  );

  const lowStockCount = useMemo(() => {
    return activeWorkspace.products.filter(
      (p) =>
        p.itemType !== 'SERVICE_FREELANCE' &&
        new Decimal(p.stockQty || '0').lte(new Decimal(p.minStockAlert || '5'))
    ).length;
  }, [activeWorkspace.products]);

  const liveRecon = useMemo(
    () =>
      computeLiveShiftReconciliation({
        tenantName: tenant.name,
        shift: openShift,
        orders: activeWorkspace.orders,
        expenses: activeWorkspace.expenses,
        fallbackOpeningCash: openingCash,
        actualCashCounted: actualCash.trim() !== '' ? actualCash : null,
      }),
    [
      tenant.name,
      openShift,
      activeWorkspace.orders,
      activeWorkspace.expenses,
      openingCash,
      actualCash,
    ]
  );

  const closing = frozenAfterClose ? frozenAfterClose.recon : liveRecon;
  const expectedRoundedStr = new Decimal(closing.expectedCashInDrawer)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toString();

  const handleConfirmCloseShift = async (alsoBackupToNeon: boolean) => {
    if (!openShift || frozenAfterClose) return;
    const effectiveActual = actualCash.trim() !== '' ? actualCash : expectedRoundedStr;
    const finalRecon = computeLiveShiftReconciliation({
      tenantName: tenant.name,
      shift: openShift,
      orders: activeWorkspace.orders,
      expenses: activeWorkspace.expenses,
      actualCashCounted: effectiveActual,
    });
    const res = closeActiveCashierShift(
      new Decimal(finalRecon.actualCashCounted).toFixed(4)
    );
    const varianceDec = new Decimal(res.variance || '0');
    const varianceLabel = varianceDec.eq(0)
      ? 'PAS'
      : varianceDec.gt(0)
      ? `LEBIH ${formatRupiah(varianceDec.toFixed(4))}`
      : `KURANG ${formatRupiah(varianceDec.abs().toFixed(4))}`;

    let statusMsg = `Shift ditutup · Selisih laci: ${varianceLabel}.`;
    if (alsoBackupToNeon) {
      setBackingUp(true);
      try {
        const backupRes = await triggerManualBackupNow({ refreshMasterCatalog: false });
        statusMsg = backupRes.ok
          ? `Shift ditutup (${varianceLabel}) & backup server selesai.`
          : `Shift ditutup (${varianceLabel}). Backup menyusul saat online.`;
      } finally {
        setBackingUp(false);
      }
    }
    triggerHaptic('success');
    setFrozenAfterClose({ recon: finalRecon, statusMsg });
    setCopiedNotice(statusMsg);
    onNotify?.(statusMsg);
  };

  const handleBackupNowOnly = async () => {
    if (backingUp) return;
    setBackingUp(true);
    try {
      const backupRes = await triggerManualBackupNow({ refreshMasterCatalog: false });
      const msg = backupRes.ok
        ? 'Backup data hari ini ke server berhasil.'
        : backupRes.error || 'Backup tertunda, akan menyusul otomatis saat online.';
      triggerHaptic(backupRes.ok ? 'success' : 'warning');
      setCopiedNotice(msg);
      onNotify?.(msg);
    } finally {
      setBackingUp(false);
    }
  };

  const handleCopyRecap = async () => {
    try {
      await navigator.clipboard.writeText(closing.whatsappMessage);
      const msg = 'Rekap kasir berhasil disalin ke clipboard.';
      setCopiedNotice(msg);
      onNotify?.(msg);
      window.setTimeout(() => setCopiedNotice(null), 4000);
    } catch {
      setCopiedNotice('Salin teks rekap dari kotak pratinjau di bawah.');
    }
  };

  const ownerRecapLink = useMemo(
    () =>
      buildOwnerRecapWaUrl({
        businessWhatsappNumber: savedOwnerWa,
        message: closing.whatsappMessage,
      }),
    [savedOwnerWa, closing.whatsappMessage]
  );

  const buildDailyClosingInput = () => {
    const mappedStatus: 'MATCH' | 'SURPLUS' | 'SHORTAGE' =
      closing.varianceStatus === 'PAS'
        ? 'MATCH'
        : closing.varianceStatus === 'LEBIH'
        ? 'SURPLUS'
        : 'SHORTAGE';

    return {
      tenantName: tenant.name,
      dateLabel: closing.dateLabel,
      orderCount: closing.orderCount,
      totalSales: closing.totalSales,
      cashSales: closing.cashSales,
      nonCashSales: closing.totalNonCashSales,
      cashExpenses: closing.cashExpenses,
      openingCash: closing.openingCash,
      expectedCashInDrawer: closing.expectedCashInDrawer,
      actualCashCounted: closing.actualCashCounted,
      cashVariance: closing.cashVariance,
      varianceStatus: mappedStatus,
      lowStockCount,
      cashierName: closing.cashierName || session.fullName,
    };
  };

  const handleDownloadPdf = () => {
    const fileName = downloadDailyClosingPdf(buildDailyClosingInput());
    const msg = `Arsip PDF rekap kasir berhasil diunduh (${fileName}).`;
    setCopiedNotice(msg);
    onNotify?.(msg);
    window.setTimeout(() => setCopiedNotice(null), 4000);
  };

  const handleSharePdfWa = async () => {
    const doc = buildDailyClosingPdfDoc(buildDailyClosingInput());
    const fileName = `Rekap-Tutup-Kasir-${slugifyPdfFilenamePart(tenant.name)}-${new Date().toISOString().slice(0, 10)}.pdf`;
    const res = await deliverPdfDocument({
      doc,
      fileName,
      title: `Rekap Tutup Kasir ${tenant.name}`,
      shareText: closing.whatsappMessage,
      customerWhatsapp: savedOwnerWa || undefined,
      mode: 'share_wa',
    });
    setCopiedNotice(res.message);
    onNotify?.(res.message);
    window.setTimeout(() => setCopiedNotice(null), 4500);
  };

  const modalTitle =
    openShift || frozenAfterClose
      ? 'Tutup Kasir & Cek Selisih Shift'
      : shiftModeEnabled
      ? 'Tutup Toko & Rekap Kasir Hari Ini'
      : 'Rekap Penjualan Hari Ini';

  const modalSubtitle =
    openShift || frozenAfterClose
      ? `Shift ${closing.cashierName ?? session.fullName} (buka ${closing.openedAtLabel ?? '-'}) · ${
          isQrisFrozen
            ? 'Semua penjualan tunai otomatis tercatat di sini.'
            : 'Penjualan Tunai & Non-Tunai otomatis tersinkron.'
        }`
      : `Ringkasan transaksi sistem untuk ${closing.dateLabel}.`;

  return (
    <>
      <ModalShell
        open={open}
        onClose={onClose}
        closeOnEscape={true}
        headerId="daily-closing-modal-header"
        testId="daily-closing-modal"
        title={modalTitle}
        subtitle={modalSubtitle}
        maxWidthClass="max-w-xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                data-testid="daily-closing-pdf-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-700 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg"
              >
                <FileDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Unduh PDF</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSharePdfWa()}
                data-testid="daily-closing-share-pdf-wa-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
              >
                <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Bagikan PDF ke WA</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyRecap()}
                data-testid="daily-closing-copy-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-700 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg"
              >
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Salin Rekap</span>
              </button>

              {waPolicy.canSendOwnerRecap && waPolicy.channel === 'FONNTE' && (
                <button
                  type="button"
                  data-testid="daily-closing-wa-link"
                  onClick={() => setFonnteOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>WA Pemilik Otomatis</span>
                </button>
              )}

              {waPolicy.canSendOwnerRecap &&
                waPolicy.channel === 'WA_ME_DIRECT' &&
                ownerRecapLink.ok &&
                ownerRecapLink.url && (
                  <a
                    href={ownerRecapLink.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="daily-closing-wa-link"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                  >
                    <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Kirim WA Pemilik</span>
                    <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                  </a>
                )}
            </div>

            {openShift && !frozenAfterClose ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={backingUp}
                  data-testid="daily-closing-close-shift-btn"
                  onClick={() => void handleConfirmCloseShift(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tutup Shift</span>
                </button>
                <button
                  type="button"
                  disabled={backingUp}
                  data-testid="daily-closing-close-and-backup-btn"
                  onClick={() => void handleConfirmCloseShift(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{backingUp ? 'Membackup...' : 'Tutup Shift & Backup'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={backingUp}
                data-testid="daily-closing-backup-now-btn"
                onClick={() => void handleBackupNowOnly()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{backingUp ? 'Membackup...' : 'Backup Sekarang'}</span>
              </button>
            )}
          </div>
        }
      >
        <div className="p-6 space-y-4">
          {copiedNotice && (
            <div
              role="status"
              data-testid="daily-closing-status-notice"
              className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <span>{copiedNotice}</span>
            </div>
          )}

          {/* Active Shift Info Strip */}
          {closing.mode === 'ACTIVE_SHIFT' && (
            <div
              data-testid="daily-closing-shift-banner"
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <Clock className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>
                  {frozenAfterClose
                    ? `Shift ${closing.cashierName} Sudah Ditutup`
                    : `Shift Aktif: ${closing.cashierName}`}
                </span>
              </span>
              <span className="text-slate-500">
                Mulai pukul <strong className="text-slate-800">{closing.openedAtLabel}</strong> · Data transaksi tersinkron otomatis
              </span>
            </div>
          )}

          {/* Synced System Sales Breakdown */}
          <div className={`grid grid-cols-2 ${isQrisFrozen ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-2.5`}>
            <div className="border border-stone-200 rounded-lg p-3">
              <p className="text-[11px] text-stone-500">Total Sistem</p>
              <p
                data-testid="closing-total-sales"
                className="text-sm font-bold font-mono tabular-nums text-stone-900 mt-0.5"
              >
                {formatRupiah(closing.totalSales)}
              </p>
              <p className="text-[10px] text-stone-500">{closing.orderCount} transaksi lunas</p>
            </div>

            <div className="border border-stone-200 rounded-lg p-3">
              <p className="text-[11px] text-stone-500">Tunai Masuk Laci</p>
              <p
                data-testid="closing-cash-sales"
                className="text-sm font-bold font-mono tabular-nums text-emerald-700 mt-0.5"
              >
                {formatRupiah(closing.cashSales)}
              </p>
              <p className="text-[10px] text-stone-500">{closing.cashOrderCount}x bayar tunai</p>
            </div>

            {!isQrisFrozen && (
              <div className="border border-stone-200 rounded-lg p-3">
                <p className="text-[11px] text-stone-500 inline-flex items-center gap-1">
                  <QrCode className="w-3 h-3 text-emerald-700" strokeWidth={1.75} />
                  <span>Non-Tunai / QRIS</span>
                </p>
                <p
                  data-testid="closing-qris-sales"
                  className="text-sm font-bold font-mono tabular-nums text-stone-900 mt-0.5"
                >
                  {formatRupiah(closing.qrisSales)}
                </p>
                <p className="text-[10px] text-stone-500">
                  {closing.qrisOrderCount}x transaksi QRIS
                  {new Decimal(closing.otherNonCashSales).gt(0)
                    ? ` (+${formatRupiah(closing.otherNonCashSales)} lain)`
                    : ''}
                </p>
              </div>
            )}

            <div className="border border-stone-200 rounded-lg p-3">
              <p className="text-[11px] text-stone-500">Biaya Keluar</p>
              <p
                data-testid="closing-cash-expenses"
                className="text-sm font-bold font-mono tabular-nums text-rose-700 mt-0.5"
              >
                {formatRupiah(closing.cashExpenses)}
              </p>
              <p className="text-[10px] text-stone-500">Pengeluaran kas tunai</p>
            </div>
          </div>

          {/* Transparent Drawer Formula */}
          <div className="px-3.5 py-2.5 rounded-lg bg-stone-50 border border-stone-200 text-[11px] text-stone-700 flex flex-wrap items-center justify-between gap-2">
            <span>
              Rumus Laci:{' '}
              <strong className="font-mono tabular-nums">{formatRupiah(closing.openingCash)}</strong>{' '}
              (Modal) +{' '}
              <strong className="font-mono tabular-nums text-emerald-700">
                {formatRupiah(closing.cashSales)}
              </strong>{' '}
              (Tunai) −{' '}
              <strong className="font-mono tabular-nums text-rose-700">
                {formatRupiah(closing.cashExpenses)}
              </strong>{' '}
              (Keluar)
            </span>
            <span className="font-semibold text-stone-900 font-mono tabular-nums">
              = {formatRupiah(closing.expectedCashInDrawer)}
            </span>
          </div>

          {lowStockCount > 0 && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-700">
              <span className="inline-flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-600 shrink-0" strokeWidth={1.75} />
                <span>
                  Ada <strong className="text-stone-900">{lowStockCount} barang</strong> yang stoknya menipis untuk belanja besok.
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/inventory/restock-monitor');
                }}
                className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
              >
                Lihat Daftar
              </button>
            </div>
          )}

          {/* Drawer Reconciliation Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="closing-opening-cash"
                  className="block text-xs font-medium text-stone-700"
                >
                  Modal Awal Laci (Rp)
                </label>
                {openShift && (
                  <span className="text-[11px] text-stone-500">Dari Buka Kasir</span>
                )}
              </div>
              <input
                id="closing-opening-cash"
                data-testid="daily-closing-opening-cash"
                type="number"
                min="0"
                step="1000"
                disabled={Boolean(openShift) || Boolean(frozenAfterClose)}
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 disabled:text-stone-600"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="closing-actual-cash"
                  className="block text-xs font-medium text-stone-700"
                >
                  Uang Fisik di Laci (Rp)
                </label>
                {!frozenAfterClose && (
                  <button
                    type="button"
                    data-testid="daily-closing-fill-exact-btn"
                    onClick={() => setActualCash(expectedRoundedStr)}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    Isi Pas
                  </button>
                )}
              </div>
              <input
                id="closing-actual-cash"
                data-testid="daily-closing-actual-cash"
                type="number"
                min="0"
                step="1000"
                disabled={Boolean(frozenAfterClose)}
                value={actualCash}
                placeholder={expectedRoundedStr}
                onChange={(e) => setActualCash(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100"
              />
            </div>
          </div>

          {/* Collapsible Indonesian Rupiah Drawer Denomination Counter */}
          {!frozenAfterClose && (
            <div className="border border-stone-200 rounded-lg bg-stone-50/70 overflow-hidden">
              <button
                type="button"
                data-testid="daily-closing-denom-toggle"
                onClick={() => setDenomOpen((v) => !v)}
                className="w-full px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 flex items-center justify-between gap-2 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                  <span>Bantu Hitung Pecahan Uang Laci (Opsional)</span>
                </span>
                {denomOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                )}
              </button>
              {denomOpen && (
                <div className="px-3.5 pb-3 pt-2 border-t border-stone-200 grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white">
                  {[100000, 50000, 20000, 10000, 5000, 2000, 1000].map((denom) => (
                    <label key={denom} className="block space-y-1">
                      <span className="block text-[11px] font-mono text-stone-600 tabular-nums">
                        Rp{denom.toLocaleString('id-ID')}
                      </span>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder="0 lbr"
                        value={denomCounts[denom] ?? ''}
                        onChange={(e) => handleDenomChange(denom, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-stone-200 rounded-md focus:outline-none focus:border-emerald-600"
                      />
                    </label>
                  ))}
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => {
                        setDenomCounts({
                          100000: '',
                          50000: '',
                          20000: '',
                          10000: '',
                          5000: '',
                          2000: '',
                          1000: '',
                        });
                        setActualCash('');
                      }}
                      className="w-full py-1.5 text-[11px] font-semibold text-stone-600 hover:text-stone-900 border border-stone-200 hover:bg-stone-50 rounded-md"
                    >
                      Reset Hitungan
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Expected vs Variance Banner */}
          <div
            data-testid="daily-closing-variance-banner"
            className={`p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
              closing.varianceStatus === 'PAS'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : closing.varianceStatus === 'LEBIH'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <div className="text-xs">
                <p className="font-semibold">
                  Kas seharusnya di laci: {formatRupiah(closing.expectedCashInDrawer)}
                </p>
                <p className="opacity-90">
                  {closing.varianceStatus === 'PAS'
                    ? 'PAS: Uang fisik cocok 100% dengan catatan sistem.'
                    : closing.varianceStatus === 'LEBIH'
                    ? `LEBIH +${formatRupiah(closing.cashVariance)} dibanding catatan sistem.`
                    : `KURANG ${formatRupiah(closing.cashVariance)} dibanding catatan sistem.${
                        openShift ? ' (Selisih otomatis tercatat saat Tutup Shift)' : ''
                      }`}
                </p>
              </div>
            </div>
          </div>

          {/* Owner WhatsApp Policy Status */}
          {waPolicy.canSendOwnerRecap ? (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-stone-50 border border-stone-200 text-xs">
              <span className="text-stone-600">
                Tujuan WA Pemilik:{' '}
                <strong className="font-mono text-stone-900">{savedOwnerWa}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/settings/custom-fields?tab=payments_wa');
                }}
                className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
              >
                Ubah Nomor
              </button>
            </div>
          ) : (
            <div
              data-testid="daily-closing-wa-missing-notice"
              className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs text-amber-950">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <p className="font-semibold">Nomor WhatsApp Pemilik belum diisi</p>
                  <p className="text-[11px] text-amber-900/90 mt-0.5 leading-relaxed">
                    Tambahkan nomor WhatsApp pemilik di Pengaturan untuk mengaktifkan tombol kirim rekap ke WhatsApp.
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="daily-closing-goto-settings-wa"
                onClick={() => {
                  onClose();
                  navigate('/settings/custom-fields?tab=payments_wa');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg whitespace-nowrap shrink-0"
              >
                <Settings className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Isi di Pengaturan</span>
              </button>
            </div>
          )}

          {/* WhatsApp Message Preview */}
          <div>
            <p className="text-[11px] font-medium text-stone-500 mb-1">Pratinjau Ringkasan Rekap</p>
            <pre className="p-3 bg-stone-50 border border-stone-200 rounded-lg text-[11px] font-mono text-stone-800 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
              {closing.whatsappMessage}
            </pre>
          </div>
        </div>
      </ModalShell>

      {waPolicy.channel === 'FONNTE' && (
        <FonnteSendModal
          open={fonnteOpen}
          onClose={() => setFonnteOpen(false)}
          title="Kirim Rekap Tutup Kasir ke WA Pemilik (Fonnte)"
          defaultPhone={savedOwnerWa}
          defaultMessage={closing.whatsappMessage}
          documentType="RECEIPT"
          referenceNo={`CLOSING-${closing.dateLabel}`}
        />
      )}
    </>
  );
}
