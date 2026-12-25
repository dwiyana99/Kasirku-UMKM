import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';

interface EdcTransferPaymentModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'EDC_CARD' | 'BANK_TRANSFER';
  grandTotal: string;
  onConfirm: (payload: { bankName: string; referenceNote: string }) => void;
}

const BANK_PRESETS = ['BCA', 'Mandiri', 'BRI', 'BNI', 'BSI', 'Lainnya'];

export function EdcTransferPaymentModal({
  open,
  onClose,
  mode,
  grandTotal,
  onConfirm,
}: EdcTransferPaymentModalProps) {
  const [bankName, setBankName] = useState('BCA');
  const [refCode, setRefCode] = useState('');
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    if (open) {
      setBankName('BCA');
      setRefCode('');
      setVerified(false);
    }
  }, [open, mode]);

  const isEdc = mode === 'EDC_CARD';

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="edc-transfer-modal-title"
      title={isEdc ? 'Pembayaran Kartu Debit / Kredit (EDC)' : 'Pembayaran Transfer Bank'}
      subtitle={
        isEdc
          ? 'Gesek atau tap kartu pelanggan pada mesin EDC, lalu konfirmasi setelah struk EDC disetujui.'
          : 'Pastikan dana transfer sudah masuk ke rekening usaha sebelum menyelesaikan transaksi.'
      }
      maxWidthClass="max-w-md"
    >
      <div data-testid="edc-transfer-modal" className="p-5 space-y-4">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#141312] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
              {isEdc ? (
                <CreditCard className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              ) : (
                <Building2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                Total Tagihan
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Masuk rekening Bank Usaha (1102)
              </p>
            </div>
          </div>
          <span
            data-testid="edc-transfer-grand-total"
            className="font-mono text-lg font-bold tabular-nums text-stone-900 dark:text-stone-100 shrink-0"
          >
            {formatRupiah(grandTotal)}
          </span>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-stone-800 dark:text-stone-200">
            {isEdc ? 'Bank Mesin EDC' : 'Bank Tujuan Transfer'}
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {BANK_PRESETS.map((bank) => {
              const active = bankName === bank;
              return (
                <button
                  key={bank}
                  type="button"
                  data-testid={`edc-bank-${bank}`}
                  onClick={() => setBankName(bank)}
                  className={`py-2 px-2.5 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-[#1C1917] text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-emerald-500'
                  }`}
                >
                  {bank}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="edc-transfer-ref-input"
            className="block text-xs font-medium text-stone-700 dark:text-stone-300"
          >
            {isEdc
              ? 'Kode Approval / 4 Digit Kartu (Opsional)'
              : 'Nama Pengirim / No. Referensi Transfer (Opsional)'}
          </label>
          <input
            id="edc-transfer-ref-input"
            data-testid="edc-transfer-ref-input"
            type="text"
            value={refCode}
            onChange={(e) => setRefCode(e.target.value)}
            placeholder={isEdc ? 'Contoh: APPR 482910 / **** 4421' : 'Contoh: Transfer a.n. Ibu Ani'}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>

        <label className="flex items-start gap-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1C1917] p-3 cursor-pointer">
          <input
            type="checkbox"
            data-testid="edc-transfer-verify-checkbox"
            checked={verified}
            onChange={(e) => setVerified(e.target.checked)}
            className="mt-0.5 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
          />
          <span className="text-xs text-stone-800 dark:text-stone-200 leading-relaxed">
            {isEdc
              ? `Struk mesin EDC ${bankName} sudah keluar bertuliskan APPROVED sebesar ${formatRupiah(grandTotal)}.`
              : `Dana transfer ${bankName} sebesar ${formatRupiah(grandTotal)} sudah masuk di mutasi rekening toko.`}
          </span>
        </label>

        <div className="flex items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
          <span>Otomatis dipisahkan di rekap Tutup Kasir agar pencocokan struk EDC & mutasi bank lebih cepat.</span>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-stone-700 dark:text-stone-300 bg-white dark:bg-[#1C1917] border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 rounded-lg"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!verified}
            data-testid="confirm-edc-transfer-btn"
            onClick={() => {
              if (!verified) return;
              const note = [bankName, refCode.trim()].filter(Boolean).join(' · ');
              onConfirm({ bankName, referenceNote: note });
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 dark:disabled:bg-stone-700 disabled:text-stone-500 rounded-lg"
          >
            <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
            <span>{isEdc ? 'Selesaikan Bayar EDC' : 'Selesaikan Transfer'}</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
