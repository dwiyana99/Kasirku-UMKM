import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  QrCode,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { ModalShell } from '../ui/ModalShell';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { uploadImageWithS3Fallback } from '../../lib/catalog/image-upload';
import type { Tenant } from '../../types/domain';

interface StaticQrisManualModalProps {
  open: boolean;
  onClose: () => void;
  tenant: Tenant;
  totalAmount: string;
  token?: string | null;
  onSaveStaticQris: (patch: { staticQrisImageUrl?: string; staticQrisMerchantName?: string }) => void;
  onConfirmManualVerified: (referenceNote: string) => void;
}

export function StaticQrisManualModal({
  open,
  onClose,
  tenant,
  totalAmount,
  token,
  onSaveStaticQris,
  onConfirmManualVerified,
}: StaticQrisManualModalProps) {
  const [referenceNote, setReferenceNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const staticQrisImageUrl = tenant.settings?.staticQrisImageUrl || '';
  const merchantLabel = tenant.settings?.staticQrisMerchantName || tenant.name;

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
    const cleanRef = referenceNote.trim() || `QRIS-STATIS-${Date.now().toString(36).toUpperCase()}`;
    onConfirmManualVerified(cleanRef);
    setReferenceNote('');
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="static-qris-manual-modal-title"
      testId="static-qris-manual-modal"
      title="Pembayaran QRIS Instan (Verifikasi Manual Kasir)"
      subtitle="Pelanggan scan QRIS statis milik usaha Anda, lalu kasir memastikan uang masuk sebelum menyelesaikan transaksi."
    >
      <div className="p-5 sm:p-6 space-y-4">
        {/* Big exact payable amount */}
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
            Total yang Harus Dibayar Pelanggan
          </p>
          <p
            data-testid="static-qris-total"
            className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-emerald-900"
          >
            {formatRupiah(totalAmount)}
          </p>
          <p className="mt-1 text-xs text-emerald-800/80">
            Atas nama: <span className="font-semibold">{merchantLabel}</span>
          </p>
        </div>

        {/* Static QRIS Image or quick upload */}
        <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 flex flex-col items-center gap-3">
          {staticQrisImageUrl ? (
            <>
              <img
                src={staticQrisImageUrl}
                alt={`QRIS Statis ${merchantLabel}`}
                className="max-h-64 w-auto rounded-lg border border-stone-200 bg-white p-2 object-contain"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900"
              >
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{uploading ? 'Mengunggah...' : 'Ganti Gambar QRIS Statis'}</span>
              </button>
            </>
          ) : (
            <div className="text-center space-y-3 py-1">
              <div className="inline-flex flex-col items-center justify-center rounded-xl bg-white border border-stone-200 p-4">
                <QRCodeSVG
                  value={`QRIS-STATIS|${tenant.slug}|${merchantLabel}|NOMINAL:${totalAmount}`}
                  size={156}
                  level="M"
                />
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500">
                  <QrCode className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Pratinjau QRIS Statis (Belum Diunggah)</span>
                </span>
              </div>
              <p className="text-xs text-stone-600 max-w-sm mx-auto leading-relaxed">
                Unggah foto atau gambar QRIS statis resmi milik toko Anda (dari BCA, BRI, Mandiri, GoPay Merchant, DANA Bisnis, dll.) agar langsung tampil di sini.
              </p>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-300 rounded-lg"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                )}
                <span>{uploading ? 'Mengompres & Menyimpan...' : 'Unggah Gambar QRIS Statis'}</span>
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

          {uploadErr && <p className="text-xs text-rose-700 font-medium">{uploadErr}</p>}
        </div>

        {/* Manual cashier checklist */}
        <div className="rounded-xl border border-stone-200 bg-white p-3.5 space-y-2 text-xs text-stone-700">
          <p className="font-bold text-stone-900 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
            <span>Langkah Verifikasi Kasir</span>
          </p>
          <ol className="list-decimal list-inside space-y-1 text-stone-600">
            <li>Minta pelanggan memindai QRIS dan memasukkan nominal tepat {formatRupiah(totalAmount)}.</li>
            <li>Pastikan notifikasi uang masuk sudah muncul di HP atau aplikasi merchant QRIS Anda.</li>
            <li>Klik tombol konfirmasi di bawah untuk menyelesaikan transaksi dan mencatat pembukuan.</li>
          </ol>
        </div>

        <div>
          <label
            htmlFor="static-qris-ref-input"
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            Catatan / 4 Digit Terakhir Bukti Bayar (Opsional)
          </label>
          <input
            id="static-qris-ref-input"
            type="text"
            value={referenceNote}
            onChange={(e) => setReferenceNote(e.target.value)}
            placeholder="Contoh: RRN 8821 / BCA Mobile a.n. Budi"
            className="w-full px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white text-stone-900 focus:outline-none focus:border-emerald-600"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-stone-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
          >
            Batal
          </button>
          <button
            type="button"
            data-testid="confirm-static-qris-paid-btn"
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
            <span>Konfirmasi Uang Masuk &amp; Selesaikan Transaksi</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
