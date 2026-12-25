import React, { useMemo, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import {
  Banknote,
  CheckCircle2,
  ImagePlus,
  Loader2,
  QrCode,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { ModalShell } from '../ui/ModalShell';
import { calculateSplitCashQris, formatRupiah } from '../../lib/pos/checkout-service';
import { uploadImageWithS3Fallback } from '../../lib/catalog/image-upload';
import type { Tenant } from '../../types/domain';

interface SplitCashQrisModalProps {
  open: boolean;
  onClose: () => void;
  tenant: Tenant;
  totalAmount: string;
  token?: string | null;
  onSaveStaticQris: (patch: { staticQrisImageUrl?: string; staticQrisMerchantName?: string }) => void;
  onConfirmSplitPaid: (params: {
    cashAmount: string;
    qrisAmount: string;
    referenceNote: string;
  }) => void;
}

export function SplitCashQrisModal({
  open,
  onClose,
  tenant,
  totalAmount,
  token,
  onSaveStaticQris,
  onConfirmSplitPaid,
}: SplitCashQrisModalProps) {
  const grandDec = useMemo(
    () => new Decimal(totalAmount || '0').toDecimalPlaces(0, Decimal.ROUND_HALF_UP),
    [totalAmount]
  );

  // Suggest sensible default cash portion (rounded half of total to nearest Rp1.000)
  const suggestedHalf = useMemo(() => {
    if (grandDec.lte(2000)) {
      return grandDec.div(2).toDecimalPlaces(0, Decimal.ROUND_FLOOR).toFixed(0);
    }
    const half = grandDec.div(2);
    const rounded = half.div(1000).toDecimalPlaces(0, Decimal.ROUND_FLOOR).times(1000);
    return rounded.gt(0) && rounded.lt(grandDec) ? rounded.toFixed(0) : half.toFixed(0);
  }, [grandDec]);

  const [cashInput, setCashInput] = useState<string>(suggestedHalf);
  const [referenceNote, setReferenceNote] = useState('');
  const [qrisVerifiedChecked, setQrisVerifiedChecked] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const staticQrisImageUrl = tenant.settings?.staticQrisImageUrl || '';
  const merchantLabel = tenant.settings?.staticQrisMerchantName || tenant.name;

  const splitCalc = useMemo(
    () => calculateSplitCashQris(grandDec, cashInput),
    [grandDec, cashInput]
  );

  const quickCashOptions = useMemo(() => {
    const candidates = [
      Number(suggestedHalf),
      10000,
      20000,
      50000,
      100000,
    ].filter((val) => Number.isFinite(val) && val > 0 && new Decimal(val).lt(grandDec));
    return Array.from(new Set(candidates)).sort((a, b) => a - b).slice(0, 4);
  }, [suggestedHalf, grandDec]);

  const handleUploadQris = async (file: File) => {
    setUploading(true);
    setUploadErr(null);
    try {
      const uploaded = await uploadImageWithS3Fallback(file, {
        folder: 'logos',
        tenantId: tenant.id,
        authToken: token ?? undefined,
      });
      onSaveStaticQris({
        staticQrisImageUrl: uploaded.url,
        staticQrisMerchantName: merchantLabel,
      });
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Gagal mengunggah gambar QRIS.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirm = () => {
    if (!splitCalc.isValid || !qrisVerifiedChecked) return;
    const cleanRef =
      referenceNote.trim() || `SPLIT-QRIS-${Date.now().toString(36).toUpperCase()}`;
    onConfirmSplitPaid({
      cashAmount: splitCalc.cashAmount,
      qrisAmount: splitCalc.qrisAmount,
      referenceNote: cleanRef,
    });
    setReferenceNote('');
    setQrisVerifiedChecked(false);
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="split-cash-qris-modal-title"
      testId="split-cash-qris-modal"
      title="Bayar Campur (Tunai + QRIS Instan)"
      subtitle="Masukkan nominal tunai yang diterima di laci, sisa tagihan otomatis diarahkan ke QRIS Instan."
      maxWidthClass="max-w-lg"
    >
      <div className="p-4 sm:p-5 space-y-3">
        {/* Total & Live Split Summary */}
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#141312] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-stone-600 dark:text-stone-400">
            <span>Total Tagihan Struk</span>
            <span
              data-testid="split-grand-total"
              className="font-mono text-base font-bold tabular-nums text-stone-900 dark:text-stone-100"
            >
              {formatRupiah(grandDec)}
            </span>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="split-cash-amount-input"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200"
            >
              <Banknote className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
              <span>Nominal Dibayar Tunai (Masuk Laci Kasir)</span>
            </label>
            <input
              id="split-cash-amount-input"
              data-testid="split-cash-amount-input"
              type="number"
              inputMode="numeric"
              min={1}
              value={cashInput}
              onChange={(e) => setCashInput(e.target.value)}
              placeholder="Contoh: 50000"
              className="w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-300 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
            {quickCashOptions.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
                {quickCashOptions.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    data-testid={`split-quick-cash-${amt}`}
                    onClick={() => setCashInput(String(amt))}
                    className={`py-1.5 px-2 text-xs font-mono font-semibold tabular-nums rounded-lg border whitespace-nowrap ${
                      cashInput === String(amt)
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-[#1C1917] text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-emerald-500'
                    }`}
                  >
                    {formatRupiah(amt)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Calculated Remaining QRIS Portion */}
          <div
            className={`rounded-lg px-3 py-2.5 border flex items-center justify-between gap-3 ${
              splitCalc.isValid
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider">
                {splitCalc.isValid ? 'Sisa Dibayar via QRIS Instan' : 'Periksa Nominal Tunai'}
              </p>
              {!splitCalc.isValid && splitCalc.reason && (
                <p className="text-xs mt-0.5 leading-snug">{splitCalc.reason}</p>
              )}
            </div>
            {splitCalc.isValid && (
              <span
                data-testid="split-qris-amount"
                className="font-mono text-lg sm:text-xl font-bold tabular-nums shrink-0"
              >
                {formatRupiah(splitCalc.qrisAmount)}
              </span>
            )}
          </div>
        </div>

        {/* Static QRIS Preview */}
        {splitCalc.isValid && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] p-3 flex flex-col items-center gap-2">
            {staticQrisImageUrl ? (
              <>
                <img
                  src={staticQrisImageUrl}
                  alt={`QRIS Statis ${merchantLabel}`}
                  className="max-h-36 w-auto rounded-lg border border-stone-200 dark:border-stone-700 bg-white p-1.5 object-contain"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                >
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{uploading ? 'Mengunggah...' : 'Ganti Gambar QRIS Statis'}</span>
                </button>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 text-center">
                <div className="inline-flex flex-col items-center rounded-lg bg-white border border-stone-200 p-2.5">
                  <QRCodeSVG
                    value={`QRIS-STATIS|${tenant.slug}|${merchantLabel}|NOMINAL:${splitCalc.qrisAmount}`}
                    size={104}
                    level="M"
                  />
                  <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-stone-500">
                    <QrCode className="w-3 h-3" strokeWidth={1.75} />
                    <span>Pratinjau QRIS Statis</span>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 border border-emerald-200 dark:border-emerald-800 rounded-lg"
                >
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                  <span>{uploading ? 'Menyimpan...' : 'Unggah QRIS Statis Toko'}</span>
                </button>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadQris(f);
                e.target.value = '';
              }}
            />
            {uploadErr && <p className="text-xs text-rose-600 font-medium">{uploadErr}</p>}
          </div>
        )}

        {/* Cashier Confirmation Checkbox */}
        {splitCalc.isValid && (
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#141312] cursor-pointer">
              <input
                type="checkbox"
                data-testid="split-qris-verify-checkbox"
                checked={qrisVerifiedChecked}
                onChange={(e) => setQrisVerifiedChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
              />
              <span className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                <strong className="text-stone-900 dark:text-stone-100">
                  Uang Tunai {formatRupiah(splitCalc.cashAmount)}
                </strong>{' '}
                sudah diterima di laci dan{' '}
                <strong className="text-emerald-700 dark:text-emerald-400">
                  dana QRIS Instan {formatRupiah(splitCalc.qrisAmount)}
                </strong>{' '}
                sudah masuk ke aplikasi merchant.
              </span>
            </label>

            <div>
              <label
                htmlFor="split-qris-ref-input"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Catatan Bukti QRIS (Opsional)
              </label>
              <input
                id="split-qris-ref-input"
                type="text"
                value={referenceNote}
                onChange={(e) => setReferenceNote(e.target.value)}
                placeholder="Contoh: RRN 4412 / GoPay a.n. Sari"
                className="w-full px-3 py-2 text-xs border border-stone-200 dark:border-stone-700 rounded-lg bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
              <span>
                Jurnal otomatis memisahkan Kas Tunai (1101) dan Bank/QRIS (1102) serta menghitung ulang laci shift.
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-lg"
          >
            Batal
          </button>
          <button
            type="button"
            data-testid="confirm-split-cash-qris-btn"
            disabled={!splitCalc.isValid || !qrisVerifiedChecked}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 dark:disabled:bg-stone-800 disabled:text-stone-500 rounded-lg transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
            <span>Selesaikan Pembayaran Campur</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
