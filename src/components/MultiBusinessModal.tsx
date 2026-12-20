import React, { useState } from 'react';
import { Building2, GitBranch, Loader2, Plus, ShieldAlert } from 'lucide-react';
import { ModalShell } from './ui/ModalShell';
import { useApp } from '../context/AppContext';
import { ACTIVE_VERTICAL_DEFINITIONS } from '../lib/verticals/vertical-registry';
import type { BusinessVertical } from '../types/domain';

interface MultiBusinessModalProps {
  open: boolean;
  onClose: () => void;
}

export function MultiBusinessModal({ open, onClose }: MultiBusinessModalProps) {
  const { createAdditionalBusiness, navigate } = useApp();

  const [businessName, setBusinessName] = useState('');
  const [vertical, setVertical] = useState<BusinessVertical>('WARUNG_SEMBAKO');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [initialCapital, setInitialCapital] = useState('0');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (businessName.trim().length < 2) {
      setError('Nama usaha baru minimal 2 karakter.');
      return;
    }
    setSubmitting(true);
    const res = await createAdditionalBusiness({
      businessName: businessName.trim(),
      vertical,
      address: address.trim() || undefined,
      phone: phone.trim() || undefined,
      initialCapital: initialCapital.trim() || '0',
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Gagal menambahkan usaha baru.');
      return;
    }
    setBusinessName('');
    setAddress('');
    setPhone('');
    setInitialCapital('0');
    onClose();
    navigate('/dashboard');
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      headerId="multi-business-modal-title"
      title="Tambah Usaha Baru Dalam 1 Akun"
      subtitle="Cocok jika Anda memiliki 2 warung sembako berbeda pembukuan atau mengelola jenis UMKM yang berbeda."
      testId="multi-business-modal"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
        {/* Difference guide: Separate Business vs Connected Branch */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
            <p className="font-bold text-emerald-950 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Usaha Terpisah (Baru di sini)</span>
            </p>
            <p className="text-[11px] text-emerald-900/90 leading-relaxed">
              Katalog, kasir, stok, laporan untung-rugi, dan pajak berdiri sendiri. Pindah cepat lewat dropdown Usaha Aktif.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
            <p className="font-bold text-stone-900 flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-stone-600" strokeWidth={1.75} />
              <span>Cabang Terhubung (/branches)</span>
            </p>
            <p className="text-[11px] text-stone-600 leading-relaxed">
              Untuk 1 merek toko dengan beberapa cabang yang stoknya bisa ditransfer &amp; laporannya digabung jadi satu.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="extra-biz-name" className="block text-xs font-semibold text-stone-700 mb-1">
            Nama Usaha Baru *
          </label>
          <input
            id="extra-biz-name"
            data-testid="multi-biz-name-input"
            type="text"
            required
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Misal: Warung Sembako Berkah 2 / Kedai Kopi Samping"
            className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
          />
        </div>

        <div>
          <label htmlFor="extra-biz-vertical" className="block text-xs font-semibold text-stone-700 mb-1">
            Bidang Usaha UMKM *
          </label>
          <select
            id="extra-biz-vertical"
            data-testid="multi-biz-vertical-select"
            value={vertical}
            onChange={(e) => setVertical(e.target.value as BusinessVertical)}
            className="w-full px-3 py-2 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
          >
            {ACTIVE_VERTICAL_DEFINITIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="extra-biz-capital" className="block text-xs font-semibold text-stone-700 mb-1">
              Modal Awal Kas (Opsional)
            </label>
            <input
              id="extra-biz-capital"
              type="number"
              min={0}
              value={initialCapital}
              onChange={(e) => setInitialCapital(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label htmlFor="extra-biz-phone" className="block text-xs font-semibold text-stone-700 mb-1">
              No. WA Usaha (Opsional)
            </label>
            <input
              id="extra-biz-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0812-xxxx-xxxx"
              className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="extra-biz-address" className="block text-xs font-semibold text-stone-700 mb-1">
            Alamat Usaha (Opsional)
          </label>
          <input
            id="extra-biz-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Jl. Raya Pasar Minggu No. 12"
            className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-600"
          />
        </div>

        <div className="pt-3 border-t border-stone-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            data-testid="multi-biz-submit-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Menyiapkan Usaha...</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Buat &amp; Masuk Usaha Baru</span>
              </>
            )}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
