import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Calculator,
  Check,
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
  Share2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import Decimal from 'decimal.js';
import { triggerHaptic } from '../../lib/platform/haptics';
import { useApp } from '../../context/AppContext';
import { useSystemFeedback } from '../../context/SystemFeedbackContext';
import {
  computeLiveShiftReconciliation,
  resolveCashierShiftModeEnabled,
  type LiveShiftReconciliationResult,
} from '../../lib/pos/shift-reconciliation';
import {
  buildDailyClosingSummary,
  buildDailyClosingWaUrl,
  formatDailyClosingWhatsAppMessage,
} from '../../lib/pos/daily-closing-engine';
import { evaluateWhatsappSendingPolicy } from '../../lib/messaging/whatsapp-policy';
import {
  buildDailyClosingPdfDoc,
  downloadDailyClosingPdf,
} from '../../lib/pdf/tier1-report-pdf';
import { deliverPdfDocument, slugifyPdfFilenamePart } from '../../lib/pdf/pdf-share-service';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { isStaffFinancialRestricted } from '../../lib/security/manager-pin-guard';
import { ModalShell } from '../ui/ModalShell';
import { FonnteSendModal } from '../whatsapp/FonnteSendModal';

interface DailyClosingModalProps {
  open: boolean;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

/**
 * Unified Tutup Kasir, Audit Shift & Rekap Tutup Harian 1-Klik ke WA Owner
 * Berlaku untuk semua 25 jenis UMKM. 100% Decimal.js, mendukung Light & Dark Mode penuh.
 */
export function DailyClosingModal({ open, onClose, onNotify }: DailyClosingModalProps) {
  const {
    activeWorkspace,
    closeActiveCashierShift,
    triggerManualBackupNow,
    updateTenantUiPreferences,
    hasAddOn,
    isQrisFrozen,
    navigate,
    session,
  } = useApp();
  const systemFeedback = useSystemFeedback();
  const tenant = activeWorkspace.tenant;
  const savedOwnerWa =
    tenant.settings?.ownerClosingPhoneWa?.trim() ||
    tenant.settings?.businessWhatsappNumber?.trim() ||
    '';

  const openShift = useMemo(
    () => (activeWorkspace.cashierShifts ?? []).find((s) => s.status === 'OPEN') ?? null,
    [activeWorkspace.cashierShifts]
  );
  const shiftModeEnabled = useMemo(() => resolveCashierShiftModeEnabled(tenant), [tenant]);

  const [openingCash, setOpeningCash] = useState<string>('0');
  const [actualCash, setActualCash] = useState<string>('');
  const [ownerWaInput, setOwnerWaInput] = useState<string>(savedOwnerWa);
  const [editingOwnerWa, setEditingOwnerWa] = useState(false);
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
    setOwnerWaInput(savedOwnerWa);
    setEditingOwnerWa(!savedOwnerWa);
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
  }, [open, openShift, savedOwnerWa]);

  const effectiveOwnerWa = savedOwnerWa || ownerWaInput.trim();

  const handleSaveOwnerWa = () => {
    const cleaned = ownerWaInput.trim();
    updateTenantUiPreferences({ ownerClosingPhoneWa: cleaned });
    setEditingOwnerWa(false);
    const msg = cleaned
      ? `Nomor WA Pemilik (${cleaned}) disimpan untuk rekap 1-klik.`
      : 'Nomor WA Pemilik dikosongkan.';
    setCopiedNotice(msg);
    onNotify?.(msg);
    window.setTimeout(() => setCopiedNotice(null), 3500);
  };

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
        businessWhatsappNumber: effectiveOwnerWa,
        hasFonnte: hasAddOn('ADDON_WA_FONNTE'),
        preferredChannel: tenant.settings?.whatsappChannelMode,
      }),
    [effectiveOwnerWa, hasAddOn, tenant.settings?.whatsappChannelMode]
  );

  const dailySummary = useMemo(
    () =>
      buildDailyClosingSummary({
        tenant,
        orders: activeWorkspace.orders,
        expenses: activeWorkspace.expenses,
        shifts: activeWorkspace.cashierShifts ?? [],
        products: activeWorkspace.products,
      }),
    [
      tenant,
      activeWorkspace.orders,
      activeWorkspace.expenses,
      activeWorkspace.cashierShifts,
      activeWorkspace.products,
    ]
  );

  const lowStockCount = dailySummary.lowStockProducts.length;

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

  const staffFinancialRestricted = isStaffFinancialRestricted(session);

  // Combine daily executive summary (Top Products, Est. Gross Profit, Kasbon, Loyalty) with live drawer audit
  const enrichedWhatsappMessage = useMemo(() => {
    const rawDailyText = formatDailyClosingWhatsAppMessage(dailySummary);
    const baseDailyText = staffFinancialRestricted
      ? rawDailyText
          .split('\n')
          .filter((line) => !line.toLowerCase().includes('laba kotor'))
          .join('\n')
      : rawDailyText;
    const drawerVarianceText =
      closing.varianceStatus === 'PAS'
        ? 'PAS (Rp0)'
        : closing.varianceStatus === 'LEBIH'
          ? `LEBIH +${formatRupiah(closing.cashVariance)}`
          : `KURANG ${formatRupiah(closing.cashVariance)}`;
    const drawerSection = [
      '',
      '*Cek Laci Kasir:*',
      `- Modal Awal: ${formatRupiah(closing.openingCash)}`,
      `- Kas Seharusnya: ${formatRupiah(closing.expectedCashInDrawer)}`,
      `- Uang Fisik Dihitung: ${formatRupiah(closing.actualCashCounted)}`,
      `- Selisih Laci: ${drawerVarianceText}`,
    ].join('\n');
    return baseDailyText.replace(
      '\n\nDikirim otomatis dari KasirAkun UMKM.',
      `${drawerSection}\n\nDikirim otomatis dari KasirAkun UMKM.`
    );
  }, [dailySummary, closing, staffFinancialRestricted]);

  const ownerRecapHref = useMemo(() => {
    const baseUrl = buildDailyClosingWaUrl(effectiveOwnerWa, dailySummary);
    const phonePart = baseUrl.split('?')[0];
    return `${phonePart}?text=${encodeURIComponent(enrichedWhatsappMessage)}`;
  }, [effectiveOwnerWa, dailySummary, enrichedWhatsappMessage]);

  const handleConfirmCloseShift = async (alsoBackupToNeon: boolean) => {
    if (!openShift || frozenAfterClose) return;
    if (!systemFeedback.acquireActionLock('daily-close-shift')) return;
    const task = systemFeedback.startTask('Menutup shift & merekonsiliasi kas laci...', [
      { id: 'reconcile', label: 'Hitung Kas', state: 'active' },
      { id: 'close', label: 'Tutup Shift', state: 'pending' },
      ...(alsoBackupToNeon ? [{ id: 'backup', label: 'Backup Server', state: 'pending' as const }] : []),
    ]);
    try {
      const effectiveActual = actualCash.trim() !== '' ? actualCash : expectedRoundedStr;
      const finalRecon = computeLiveShiftReconciliation({
        tenantName: tenant.name,
        shift: openShift,
        orders: activeWorkspace.orders,
        expenses: activeWorkspace.expenses,
        actualCashCounted: effectiveActual,
      });
      task.setStage('close');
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
        task.setStage('backup');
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
      task.succeed({
        title: 'Tutup Kasir Selesai',
        detail: statusMsg,
        proof: {
          id: `shift-close-${Date.now()}`,
          title: 'Bukti Tutup Kasir Harian',
          subtitle: tenant.name,
          referenceCode: `SHIFT-${closing.dateLabel.replace(/\s+/g, '-')}`,
          timestampIso: new Date().toISOString(),
          statusLabel: `Selisih Laci: ${varianceLabel}`,
          amountLabel: 'Uang Tunai Dihitung',
          amountValue: formatRupiah(finalRecon.actualCashCounted),
          stages: [
            { id: 'reconcile', label: 'Hitung Kas', state: 'done' },
            { id: 'close', label: 'Shift Ditutup', state: 'done' },
            { id: 'recap', label: 'Rekap WA Siap', state: 'done' },
          ],
          details: [
            { label: 'Seharusnya di Laci', value: formatRupiah(finalRecon.expectedCashInDrawer), mono: true },
            { label: 'Selisih Laci', value: varianceLabel, mono: true },
            { label: 'Jumlah Transaksi', value: `${closing.orderCount} nota`, mono: true },
          ],
          shareText: enrichedWhatsappMessage,
          whatsappPhone: effectiveOwnerWa || undefined,
        },
      });
    } finally {
      systemFeedback.releaseActionLock('daily-close-shift', 800);
    }
  };

  const handleBackupNowOnly = async () => {
    if (backingUp) return;
    if (!systemFeedback.acquireActionLock('daily-backup-now')) return;
    setBackingUp(true);
    const task = systemFeedback.startTask('Menyimpan cadangan data ke server...', [
      { id: 'pack', label: 'Siapkan Data', state: 'active' },
      { id: 'upload', label: 'Kirim ke Server', state: 'pending' },
      { id: 'verified', label: 'Tersimpan', state: 'pending' },
    ]);
    try {
      task.setStage('upload');
      const backupRes = await triggerManualBackupNow({ refreshMasterCatalog: false });
      const msg = backupRes.ok
        ? 'Backup data hari ini ke server berhasil.'
        : backupRes.error || 'Backup tertunda, akan menyusul otomatis saat online.';
      triggerHaptic(backupRes.ok ? 'success' : 'warning');
      setCopiedNotice(msg);
      onNotify?.(msg);
      if (backupRes.ok) {
        task.succeed({ title: 'Backup Server Berhasil', detail: msg });
      } else {
        task.fail('Backup Server Tertunda', msg);
      }
    } finally {
      setBackingUp(false);
      systemFeedback.releaseActionLock('daily-backup-now', 800);
    }
  };

  const handleCopyRecap = async () => {
    try {
      await navigator.clipboard.writeText(enrichedWhatsappMessage);
      const msg = 'Rekap tutup harian berhasil disalin ke clipboard.';
      setCopiedNotice(msg);
      onNotify?.(msg);
      window.setTimeout(() => setCopiedNotice(null), 4000);
    } catch {
      setCopiedNotice('Salin teks rekap dari kotak pratinjau di bawah.');
    }
  };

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
      shareText: enrichedWhatsappMessage,
      customerWhatsapp: effectiveOwnerWa || undefined,
      mode: 'share_wa',
    });
    setCopiedNotice(res.message);
    onNotify?.(res.message);
    window.setTimeout(() => setCopiedNotice(null), 4500);
  };

  const modalTitle =
    openShift || frozenAfterClose
      ? 'Tutup Kasir & Rekap Harian Owner'
      : shiftModeEnabled
        ? 'Tutup Toko & Rekap Harian Owner'
        : 'Rekap Penjualan & Tutup Harian';

  const modalSubtitle =
    openShift || frozenAfterClose
      ? `Shift ${closing.cashierName ?? session.fullName} (buka ${closing.openedAtLabel ?? '-'}) · ${
          isQrisFrozen
            ? 'Semua penjualan tunai otomatis tercatat.'
            : 'Penjualan Tunai, QRIS, Kasbon & Poin otomatis tersinkron.'
        }`
      : `Ringkasan tutup hari otomatis untuk ${dailySummary.dateLabel}.`;

  const hasLoyaltyDiscountToday = new Decimal(dailySummary.totalLoyaltyDiscount).gt(0);
  const hasKasbonToday = dailySummary.kasbonOrderCount > 0;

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
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownloadPdf}
                data-testid="daily-closing-pdf-btn"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-[#1C1917] hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSharePdfWa()}
                data-testid="daily-closing-share-pdf-wa-btn"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>PDF ke WA</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyRecap()}
                data-testid="daily-closing-copy-btn"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-[#1C1917] hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors"
              >
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Salin</span>
              </button>

              {waPolicy.canSendOwnerRecap && waPolicy.channel === 'FONNTE' ? (
                <button
                  type="button"
                  data-testid="daily-closing-wa-link"
                  onClick={() => setFonnteOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>WA Owner</span>
                </button>
              ) : (
                <a
                  href={ownerRecapHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="daily-closing-wa-link"
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Kirim WA Owner</span>
                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                </a>
              )}
            </div>

            {openShift && !frozenAfterClose ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={backingUp}
                  data-testid="daily-closing-close-shift-btn"
                  onClick={() => void handleConfirmCloseShift(false)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-stone-800 dark:text-stone-100 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tutup Shift</span>
                </button>
                <button
                  type="button"
                  disabled={backingUp}
                  data-testid="daily-closing-close-and-backup-btn"
                  onClick={() => void handleConfirmCloseShift(true)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{backingUp ? 'Membackup...' : 'Tutup & Backup'}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={backingUp}
                data-testid="daily-closing-backup-now-btn"
                onClick={() => void handleBackupNowOnly()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors"
              >
                <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{backingUp ? 'Membackup...' : 'Backup Sekarang'}</span>
              </button>
            )}
          </div>
        }
      >
        <div className="p-5 sm:p-6 space-y-4">
          {copiedNotice && (
            <div
              role="status"
              data-testid="daily-closing-status-notice"
              className="flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
              <span>{copiedNotice}</span>
            </div>
          )}

          {/* Active Shift Info Strip */}
          {closing.mode === 'ACTIVE_SHIFT' && (
            <div
              data-testid="daily-closing-shift-banner"
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-stone-50 dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800 text-xs"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-stone-800 dark:text-stone-100">
                <Clock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                <span>
                  {frozenAfterClose
                    ? `Shift ${closing.cashierName} Sudah Ditutup`
                    : `Shift Aktif: ${closing.cashierName}`}
                </span>
              </span>
              <span className="text-stone-500 dark:text-stone-400">
                Mulai pukul <strong className="text-stone-800 dark:text-stone-200">{closing.openedAtLabel}</strong> · Data tersinkron otomatis
              </span>
            </div>
          )}

          {/* Synced System Sales Breakdown */}
          <div className={`grid grid-cols-2 ${isQrisFrozen ? 'sm:grid-cols-3' : 'sm:grid-cols-4'} gap-2.5`}>
            <div className="bg-white dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg p-3">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Omzet Hari Ini</p>
              <p
                data-testid="closing-total-sales"
                className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-0.5"
              >
                {formatRupiah(closing.totalSales)}
              </p>
              <p className="text-[10px] text-stone-500 dark:text-stone-400">
                {closing.orderCount} transaksi lunas
              </p>
            </div>

            <div className="bg-white dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg p-3">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Tunai Masuk Laci</p>
              <p
                data-testid="closing-cash-sales"
                className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5"
              >
                {formatRupiah(closing.cashSales)}
              </p>
              <p className="text-[10px] text-stone-500 dark:text-stone-400">
                {closing.cashOrderCount}x bayar tunai
              </p>
            </div>

            {!isQrisFrozen && (
              <div className="bg-white dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg p-3">
                <p className="text-[11px] text-stone-500 dark:text-stone-400 inline-flex items-center gap-1">
                  <QrCode className="w-3 h-3 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                  <span>Non-Tunai / QRIS</span>
                </p>
                <p
                  data-testid="closing-qris-sales"
                  className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-0.5"
                >
                  {formatRupiah(closing.qrisSales)}
                </p>
                <p className="text-[10px] text-stone-500 dark:text-stone-400">
                  {closing.qrisOrderCount}x QRIS
                  {new Decimal(closing.otherNonCashSales).gt(0)
                    ? ` (+${formatRupiah(closing.otherNonCashSales)})`
                    : ''}
                </p>
              </div>
            )}

            <div className="bg-white dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg p-3">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Biaya Keluar</p>
              <p
                data-testid="closing-cash-expenses"
                className="text-sm font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-0.5"
              >
                {formatRupiah(closing.cashExpenses)}
              </p>
              <p className="text-[10px] text-stone-500 dark:text-stone-400">Pengeluaran kas tunai</p>
            </div>
          </div>

          {/* Executive Insights Strip: Est. Gross Profit (Owner only), Kasbon, Loyalty Redemption */}
          <div className={`grid grid-cols-1 ${staffFinancialRestricted ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-2.5`}>
            {!staffFinancialRestricted && (
              <div className="bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-lg px-3 py-2.5">
                <p className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                  <span>Est. Laba Kotor Hari Ini</span>
                </p>
                <p
                  data-testid="closing-est-gross-profit"
                  className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5"
                >
                  {formatRupiah(dailySummary.estimatedGrossProfit)}
                </p>
              </div>
            )}
            <div className="bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-lg px-3 py-2.5">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">Kasbon Baru Hari Ini</p>
              <p
                data-testid="closing-kasbon-today"
                className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                  hasKasbonToday
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-stone-700 dark:text-stone-300'
                }`}
              >
                {formatRupiah(dailySummary.kasbonAddedToday)}
              </p>
              <p className="text-[10px] text-stone-500 dark:text-stone-400">
                {dailySummary.kasbonOrderCount} nota belum lunas
              </p>
            </div>
            <div className="bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-lg px-3 py-2.5">
              <p className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                <span>Tukar Poin Member</span>
              </p>
              <p
                data-testid="closing-loyalty-discount"
                className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                  hasLoyaltyDiscountToday
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-700 dark:text-stone-300'
                }`}
              >
                {hasLoyaltyDiscountToday
                  ? `-${formatRupiah(dailySummary.totalLoyaltyDiscount)}`
                  : 'Rp0'}
              </p>
            </div>
          </div>

          {/* Top 5 Produk Terlaris Hari Ini */}
          {dailySummary.topProducts.length > 0 && (
            <div
              data-testid="daily-closing-top-products"
              className="border border-stone-200 dark:border-stone-800 rounded-lg p-3.5 bg-white dark:bg-[#141312]"
            >
              <p className="text-xs font-semibold text-stone-800 dark:text-stone-200 mb-2">
                Produk / Menu Terlaris Hari Ini
              </p>
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {dailySummary.topProducts.map((item, idx) => (
                  <div
                    key={item.productId}
                    className="py-1.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-stone-700 dark:text-stone-300 truncate">
                      <span className="font-mono text-stone-400 dark:text-stone-500 mr-1.5">
                        {idx + 1}.
                      </span>
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums text-stone-900 dark:text-stone-100 shrink-0">
                      <span className="text-stone-500 dark:text-stone-400 mr-2">
                        {item.qtySold}x
                      </span>
                      {formatRupiah(item.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Transparent Drawer Formula */}
          <div className="px-3.5 py-2.5 rounded-lg bg-stone-50 dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800 text-[11px] text-stone-700 dark:text-stone-300 flex flex-wrap items-center justify-between gap-2">
            <span>
              Rumus Laci:{' '}
              <strong className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                {formatRupiah(closing.openingCash)}
              </strong>{' '}
              (Modal) +{' '}
              <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatRupiah(closing.cashSales)}
              </strong>{' '}
              (Tunai) −{' '}
              <strong className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                {formatRupiah(closing.cashExpenses)}
              </strong>{' '}
              (Keluar)
            </span>
            <span className="font-semibold text-stone-900 dark:text-stone-100 font-mono tabular-nums">
              = {formatRupiah(closing.expectedCashInDrawer)}
            </span>
          </div>

          {lowStockCount > 0 && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-stone-50 dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800 text-xs text-stone-700 dark:text-stone-300">
              <span className="inline-flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" strokeWidth={1.75} />
                <span>
                  Ada <strong className="text-stone-900 dark:text-stone-100">{lowStockCount} barang</strong> yang stoknya menipis untuk belanja besok.
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/inventory/restock-monitor');
                }}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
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
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                >
                  Modal Awal Laci (Rp)
                </label>
                {openShift && (
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">Dari Buka Kasir</span>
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
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 dark:disabled:bg-stone-900 disabled:text-stone-600 dark:disabled:text-stone-400"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="closing-actual-cash"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                >
                  Uang Fisik di Laci (Rp)
                </label>
                {!frozenAfterClose && (
                  <button
                    type="button"
                    data-testid="daily-closing-fill-exact-btn"
                    onClick={() => setActualCash(expectedRoundedStr)}
                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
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
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-stone-100 dark:disabled:bg-stone-900"
              />
            </div>
          </div>

          {/* Collapsible Indonesian Rupiah Drawer Denomination Counter */}
          {!frozenAfterClose && (
            <div className="border border-stone-200 dark:border-stone-800 rounded-lg bg-stone-50/70 dark:bg-stone-900/50 overflow-hidden">
              <button
                type="button"
                data-testid="daily-closing-denom-toggle"
                onClick={() => setDenomOpen((v) => !v)}
                className="w-full min-h-[40px] px-3.5 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/70 flex items-center justify-between gap-2 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                  <span>Bantu Hitung Pecahan Uang Laci (Opsional)</span>
                </span>
                {denomOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" strokeWidth={1.75} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" strokeWidth={1.75} />
                )}
              </button>
              {denomOpen && (
                <div className="px-3.5 pb-3 pt-2 border-t border-stone-200 dark:border-stone-800 grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white dark:bg-[#141312]">
                  {[100000, 50000, 20000, 10000, 5000, 2000, 1000].map((denom) => (
                    <label key={denom} className="block space-y-1">
                      <span className="block text-[11px] font-mono text-stone-600 dark:text-stone-400 tabular-nums">
                        Rp{denom.toLocaleString('id-ID')}
                      </span>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder="0 lbr"
                        value={denomCounts[denom] ?? ''}
                        onChange={(e) => handleDenomChange(denom, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-emerald-600"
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
                      className="w-full py-1.5 text-[11px] font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 rounded-md"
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
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                : closing.varianceStatus === 'LEBIH'
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <div className="text-xs">
                <p className="font-semibold font-mono tabular-nums">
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

          {/* Inline Owner WhatsApp Number Quick-Config */}
          <div
            data-testid="daily-closing-owner-wa-box"
            className="p-3.5 rounded-lg bg-stone-50 dark:bg-stone-900/70 border border-stone-200 dark:border-stone-800 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                <span>Nomor WhatsApp Pemilik (Rekap 1-Klik)</span>
              </span>
              {!editingOwnerWa && (
                <button
                  type="button"
                  data-testid="daily-closing-edit-wa-btn"
                  onClick={() => setEditingOwnerWa(true)}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Ubah Nomor
                </button>
              )}
            </div>

            {editingOwnerWa ? (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="tel"
                  data-testid="daily-closing-owner-wa-input"
                  value={ownerWaInput}
                  onChange={(e) => setOwnerWaInput(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="flex-1 min-h-[40px] px-3 py-1.5 text-xs font-mono bg-white dark:bg-[#141312] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  data-testid="daily-closing-save-wa-btn"
                  onClick={handleSaveOwnerWa}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Simpan No. WA</span>
                </button>
              </div>
            ) : effectiveOwnerWa ? (
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Tujuan aktif:{' '}
                <strong className="font-mono text-stone-900 dark:text-stone-100">
                  {effectiveOwnerWa}
                </strong>
              </p>
            ) : (
              <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>Isi nomor WA pemilik agar tombol Kirim WA Owner langsung membuka chat pemilik.</span>
              </div>
            )}
          </div>

          {/* WhatsApp Message Preview */}
          <div>
            <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1">
              Pratinjau Pesan Rekap Tutup Harian (WA)
            </p>
            <pre
              data-testid="daily-closing-wa-preview"
              className="p-3 bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg text-[11px] font-mono text-stone-800 dark:text-stone-200 whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto"
            >
              {enrichedWhatsappMessage}
            </pre>
          </div>
        </div>
      </ModalShell>

      {waPolicy.channel === 'FONNTE' && (
        <FonnteSendModal
          open={fonnteOpen}
          onClose={() => setFonnteOpen(false)}
          title="Kirim Rekap Tutup Kasir ke WA Pemilik (Fonnte)"
          defaultPhone={effectiveOwnerWa}
          defaultMessage={enrichedWhatsappMessage}
          documentType="RECEIPT"
          referenceNo={`CLOSING-${dailySummary.dateYmd}`}
        />
      )}
    </>
  );
}
