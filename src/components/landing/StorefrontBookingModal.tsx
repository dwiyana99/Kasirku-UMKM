import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  PublicBookingSlotSummary,
  PublicStorefrontBookingRecord,
  PublicTenantLandingPayload,
} from '../../types/domain';
import {
  DEFAULT_BOOKING_TIME_SLOTS,
  DEFAULT_CAKE_FILLING_PRESETS,
  DEFAULT_CAKE_SIZE_PRESETS,
  formatBookingSummaryForWa,
  hasScheduleSlotConflict,
  resolveLandingBookingCapability,
} from '../../lib/landing/booking-engine';
import { normalizeIndonesianWhatsapp } from '../../lib/landing/url-helper';
import { formatRupiah } from '../../lib/pos/checkout-service';

export interface StorefrontBookingPrefill {
  resourceId?: string;
  resourceLabel?: string;
  bookingType?: 'SCHEDULE_BOOKING' | 'CUSTOM_CAKE_ORDER' | 'KOST_INQUIRY';
}

interface StorefrontBookingModalProps {
  open: boolean;
  payload: PublicTenantLandingPayload;
  bookedSlots: PublicBookingSlotSummary[];
  prefill?: StorefrontBookingPrefill | null;
  onClose: () => void;
  onBookingSuccess: (booking: PublicStorefrontBookingRecord, nextSlots: PublicBookingSlotSummary[]) => void;
  onBookedSlotsSync?: (nextSlots: PublicBookingSlotSummary[]) => void;
}

function getTodayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const StorefrontBookingModal: React.FC<StorefrontBookingModalProps> = ({
  open,
  payload,
  bookedSlots,
  prefill,
  onClose,
  onBookingSuccess,
  onBookedSlotsSync,
}) => {
  const { tenant, landingPage, boardingRooms, products, specializedAssets } = payload;
  const capability =
    payload.bookingCapability ?? resolveLandingBookingCapability(tenant.vertical);
  const effectiveType: 'SCHEDULE_BOOKING' | 'CUSTOM_CAKE_ORDER' | 'KOST_INQUIRY' =
    prefill?.bookingType ??
    (capability === 'KOST_INQUIRY'
      ? 'KOST_INQUIRY'
      : capability === 'CUSTOM_CAKE_ORDER'
        ? 'CUSTOM_CAKE_ORDER'
        : 'SCHEDULE_BOOKING');

  const resourceOptions = useMemo(() => {
    if (effectiveType === 'KOST_INQUIRY') {
      return boardingRooms.map((r) => ({
        id: r.id,
        label: `Kamar ${r.roomNumber} (${r.roomType}) · ${formatRupiah(r.monthlyPrice)}/bln`,
        available: r.status === 'AVAILABLE',
      }));
    }
    if (effectiveType === 'CUSTOM_CAKE_ORDER') {
      return products.map((p) => ({
        id: p.id,
        label: `${p.name} (${formatRupiah(p.sellingPrice)})`,
        available: p.isAvailable,
      }));
    }
    if (specializedAssets.length > 0) {
      return specializedAssets.map((a) => ({
        id: a.id,
        label: `${a.title} · ${formatRupiah(a.rateAmount)} ${a.rateLabel}`,
        available: a.isAvailable,
      }));
    }
    return products.map((p) => ({
      id: p.id,
      label: `${p.name} (${formatRupiah(p.sellingPrice)})`,
      available: p.isAvailable,
    }));
  }, [effectiveType, boardingRooms, products, specializedAssets]);

  const [customerName, setCustomerName] = useState('');
  const [customerPhoneWa, setCustomerPhoneWa] = useState('');
  const [resourceId, setResourceId] = useState('');
  const [date, setDate] = useState(getTodayYmd);
  const [timeSlot, setTimeSlot] = useState('10:00');
  const [durationHours, setDurationHours] = useState(1);

  // Custom Cake / Food fields
  const [cakeFilling, setCakeFilling] = useState<string>(DEFAULT_CAKE_FILLING_PRESETS[0]);
  const [customFillingText, setCustomFillingText] = useState('');
  const [cakeSize, setCakeSize] = useState<string>(DEFAULT_CAKE_SIZE_PRESETS[1]);
  const [cakeQty, setCakeQty] = useState(1);
  const [greetingText, setGreetingText] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');

  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<PublicStorefrontBookingRecord | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setConfirmedBooking(null);
    if (prefill?.resourceId) {
      setResourceId(prefill.resourceId);
    } else if (resourceOptions.length > 0) {
      const firstAvail = resourceOptions.find((o) => o.available) ?? resourceOptions[0];
      setResourceId(firstAvail?.id ?? '');
    } else {
      setResourceId('GENERAL');
    }
  }, [open, prefill?.resourceId, resourceOptions]);

  if (!open) return null;

  const selectedOption = resourceOptions.find((o) => o.id === resourceId);
  const resolvedResourceLabel =
    selectedOption?.label ?? prefill?.resourceLabel ?? `Layanan ${tenant.name}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (customerName.trim().length < 2) {
      setErrorMsg('Mohon masukkan nama lengkap Anda.');
      return;
    }
    if (customerPhoneWa.replace(/\D/g, '').length < 9) {
      setErrorMsg('Mohon masukkan nomor WhatsApp aktif Anda (contoh: 081234567890).');
      return;
    }
    if (effectiveType === 'SCHEDULE_BOOKING') {
      const conflict = hasScheduleSlotConflict(bookedSlots, {
        resourceId: resourceId || 'GENERAL',
        date,
        timeSlot,
        durationHours,
      });
      if (conflict) {
        setErrorMsg('Jam yang dipilih sudah terisi. Silakan pilih slot jam lainnya.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const finalFilling =
        cakeFilling === 'CUSTOM' ? customFillingText.trim() || 'Isian Custom' : cakeFilling;
      const body = {
        bookingType: effectiveType,
        customerName: customerName.trim(),
        customerPhoneWa: customerPhoneWa.trim(),
        resourceId: resourceId || 'GENERAL',
        resourceLabel: resolvedResourceLabel,
        date: date || undefined,
        timeSlot: effectiveType === 'KOST_INQUIRY' ? undefined : timeSlot,
        durationHours: effectiveType === 'SCHEDULE_BOOKING' ? durationHours : 1,
        customOptions:
          effectiveType === 'CUSTOM_CAKE_ORDER'
            ? {
                itemName: selectedOption?.label ?? prefill?.resourceLabel ?? 'Kue Custom',
                filling: finalFilling,
                size: cakeSize,
                greetingText: greetingText.trim() || undefined,
                deliveryMode,
                qty: cakeQty,
              }
            : undefined,
        notes: notes.trim() || undefined,
      };

      const res = await fetch(
        `/api/public/toko/${encodeURIComponent(landingPage.slug)}/booking`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        booking?: PublicStorefrontBookingRecord;
        bookedSlots?: PublicBookingSlotSummary[];
        error?: string;
      };
      if (!res.ok || !data.booking) {
        if (Array.isArray(data.bookedSlots)) {
          onBookedSlotsSync?.(data.bookedSlots);
          if (effectiveType === 'SCHEDULE_BOOKING') {
            const nextFree = DEFAULT_BOOKING_TIME_SLOTS.find(
              (s) =>
                !hasScheduleSlotConflict(data.bookedSlots ?? [], {
                  resourceId: resourceId || 'GENERAL',
                  date,
                  timeSlot: s,
                  durationHours: 1,
                })
            );
            if (nextFree) setTimeSlot(nextFree);
          }
        }
        setErrorMsg(data.error || 'Gagal mengirim booking. Silakan periksa isian Anda.');
        return;
      }
      setConfirmedBooking(data.booking);
      onBookingSuccess(data.booking, data.bookedSlots ?? bookedSlots);
    } catch {
      setErrorMsg('Koneksi terputus saat mengirim booking. Coba lagi sebentar.');
    } finally {
      setSubmitting(false);
    }
  };

  const ownerWaClean = landingPage.whatsappNumber
    ? normalizeIndonesianWhatsapp(landingPage.whatsappNumber)
    : '';
  const confirmedWaUrl =
    confirmedBooking && ownerWaClean
      ? `https://wa.me/${ownerWaClean}?text=${encodeURIComponent(
          formatBookingSummaryForWa({
            tenantName: tenant.name,
            bookingCode: confirmedBooking.bookingCode,
            bookingType: confirmedBooking.bookingType,
            customerName: confirmedBooking.customerName,
            customerPhoneWa: confirmedBooking.customerPhoneWa,
            resourceLabel: confirmedBooking.resourceLabel,
            date: confirmedBooking.date,
            timeSlot: confirmedBooking.timeSlot,
            customOptions: confirmedBooking.customOptions,
            notes: confirmedBooking.notes,
          })
        )}`
      : null;

  const modalTitle =
    effectiveType === 'KOST_INQUIRY'
      ? 'Kirim Pesan & Booking Kamar Kost'
      : effectiveType === 'CUSTOM_CAKE_ORDER'
        ? 'Pesan Kue / Makanan Custom'
        : 'Booking Jadwal Tersinkron';

  const modalSubtitle =
    effectiveType === 'KOST_INQUIRY'
      ? 'Cantumkan nama, nomor WA, dan kamar yang diinginkan — langsung masuk ke pemilik kost.'
      : effectiveType === 'CUSTOM_CAKE_ORDER'
        ? 'Pilih jenis kue/makanan, kustom isian, ukuran, dan tanggal ambil sesuai keinginan Anda.'
        : 'Jadwal di bawah tersinkron dengan slot aktif untuk mencegah bentrok jadwal.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      data-testid="storefront-booking-modal"
      className="fixed inset-0 z-50 bg-stone-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] rounded-t-2xl sm:rounded-2xl border border-stone-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200 bg-stone-50 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-900">{modalTitle}</h2>
            <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{modalSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-lg text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {confirmedBooking ? (
            <div
              data-testid="storefront-booking-confirmed"
              className="py-4 text-center space-y-4"
            >
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" strokeWidth={1.75} />
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Permintaan Terkirim ke Pemilik Usaha
                </p>
                <h3 className="text-xl font-extrabold text-stone-900 font-mono">
                  {confirmedBooking.bookingCode}
                </h3>
                <p className="text-xs text-stone-600 max-w-sm mx-auto leading-relaxed">
                  Terima kasih <strong>{confirmedBooking.customerName}</strong>! Data booking Anda
                  sudah masuk ke sistem <strong>{tenant.name}</strong> dan pemilik akan menghubungi
                  WA Anda ({confirmedBooking.customerPhoneWa}).
                </p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-left text-xs space-y-1.5">
                {confirmedBooking.resourceLabel && (
                  <p>
                    <span className="text-stone-500">Pilihan:</span>{' '}
                    <strong className="text-stone-900">{confirmedBooking.resourceLabel}</strong>
                  </p>
                )}
                {confirmedBooking.date && (
                  <p>
                    <span className="text-stone-500">Tanggal:</span>{' '}
                    <strong className="text-stone-900">
                      {confirmedBooking.date}
                      {confirmedBooking.timeSlot ? ` · ${confirmedBooking.timeSlot}` : ''}
                    </strong>
                  </p>
                )}
                {confirmedBooking.customOptions?.filling && (
                  <p>
                    <span className="text-stone-500">Kustom Isian:</span>{' '}
                    <strong className="text-stone-900">
                      {confirmedBooking.customOptions.filling} ({confirmedBooking.customOptions.size})
                    </strong>
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                {confirmedWaUrl && (
                  <a
                    href={confirmedWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                    <span>Konfirmasi via WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {errorMsg && (
                <div
                  data-testid="booking-conflict-alert"
                  role="alert"
                  className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Resource / Room / Cake selector */}
              {resourceOptions.length > 0 && (
                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5">
                    {effectiveType === 'KOST_INQUIRY'
                      ? 'Kamar yang Diinginkan'
                      : effectiveType === 'CUSTOM_CAKE_ORDER'
                        ? 'Pilih Jenis Kue / Makanan'
                        : 'Pilih Unit / Lapangan / Layanan'}
                  </label>
                  <select
                    data-testid="booking-resource-select"
                    value={resourceId}
                    onChange={(e) => setResourceId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {resourceOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                        {!opt.available ? ' (Sedang Terisi)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Custom Cake / Food Builder Options */}
              {effectiveType === 'CUSTOM_CAKE_ORDER' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-3">
                  <p className="font-bold text-stone-900 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" strokeWidth={1.75} />
                    <span>Kustomisasi Isian &amp; Ukuran</span>
                  </p>
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      Pilih Isian / Filling
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[...DEFAULT_CAKE_FILLING_PRESETS, 'CUSTOM'].map((f) => (
                        <button
                          key={f}
                          type="button"
                          data-testid={`cake-filling-${f.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                          onClick={() => setCakeFilling(f)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                            cakeFilling === f
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          {f === 'CUSTOM' ? 'Tulis Isian Sendiri' : f}
                        </button>
                      ))}
                    </div>
                    {cakeFilling === 'CUSTOM' && (
                      <input
                        type="text"
                        value={customFillingText}
                        onChange={(e) => setCustomFillingText(e.target.value)}
                        placeholder="Contoh: Selai blueberry + keju parut"
                        className="mt-2 w-full px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900"
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Ukuran / Porsi
                      </label>
                      <select
                        data-testid="cake-size-select"
                        value={cakeSize}
                        onChange={(e) => setCakeSize(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-900"
                      >
                        {DEFAULT_CAKE_SIZE_PRESETS.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Jumlah</label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={cakeQty}
                        onChange={(e) => setCakeQty(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white font-mono text-stone-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Tulisan Ucapan (Opsional)
                      </label>
                      <input
                        type="text"
                        data-testid="cake-greeting-input"
                        value={greetingText}
                        onChange={(e) => setGreetingText(e.target.value)}
                        placeholder="Selamat Ulang Tahun..."
                        className="w-full px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Metode Pengambilan
                      </label>
                      <select
                        value={deliveryMode}
                        onChange={(e) =>
                          setDeliveryMode(e.target.value as 'PICKUP' | 'DELIVERY')
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-900"
                      >
                        <option value="PICKUP">Ambil di Toko</option>
                        <option value="DELIVERY">Diantar / Kurir</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Date & Synced Time Slot Picker */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5 inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-stone-400" strokeWidth={1.75} />
                    <span>
                      {effectiveType === 'KOST_INQUIRY'
                        ? 'Rencana Survei / Masuk'
                        : effectiveType === 'CUSTOM_CAKE_ORDER'
                          ? 'Tanggal Ambil / Kirim'
                          : 'Tanggal Booking'}
                    </span>
                  </label>
                  <input
                    type="date"
                    data-testid="booking-date-input"
                    value={date}
                    min={getTodayYmd()}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900 font-mono"
                  />
                </div>

                {effectiveType === 'SCHEDULE_BOOKING' && (
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1.5">
                      Durasi (Jam)
                    </label>
                    <select
                      value={durationHours}
                      onChange={(e) => setDurationHours(Number(e.target.value) || 1)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900"
                    >
                      {[1, 2, 3, 4].map((h) => (
                        <option key={h} value={h}>
                          {h} Jam
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {effectiveType === 'CUSTOM_CAKE_ORDER' && (
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1.5">
                      Perkiraan Jam Ambil
                    </label>
                    <input
                      type="time"
                      value={timeSlot}
                      onChange={(e) => setTimeSlot(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900 font-mono"
                    />
                  </div>
                )}
              </div>

              {effectiveType === 'SCHEDULE_BOOKING' && (
                <div>
                  <label className="block font-semibold text-stone-700 mb-1.5 inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-stone-400" strokeWidth={1.75} />
                    <span>Pilih Jam Tersedia (Tersinkron Live)</span>
                  </label>
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
                    {DEFAULT_BOOKING_TIME_SLOTS.map((slot) => {
                      const isBusy = hasScheduleSlotConflict(bookedSlots, {
                        resourceId: resourceId || 'GENERAL',
                        date,
                        timeSlot: slot,
                        durationHours: 1,
                      });
                      const selected = timeSlot === slot && !isBusy;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={isBusy}
                          data-testid={`booking-slot-${slot.replace(':', '')}`}
                          onClick={() => setTimeSlot(slot)}
                          className={`py-2 px-1 rounded-lg border font-mono text-[11px] font-semibold ${
                            isBusy
                              ? 'bg-stone-100 border-stone-200 text-stone-400 line-through cursor-not-allowed'
                              : selected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-stone-200 text-stone-800 hover:border-emerald-500'
                          }`}
                        >
                          {slot}
                          {isBusy ? ' · Isi' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Visitor Contact Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Nama Lengkap *</label>
                  <input
                    type="text"
                    required
                    data-testid="booking-name-input"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Nomor WhatsApp Anda *
                  </label>
                  <input
                    type="tel"
                    required
                    data-testid="booking-wa-input"
                    value={customerPhoneWa}
                    onChange={(e) => setCustomerPhoneWa(e.target.value)}
                    placeholder="081234567890"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white font-mono text-stone-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Catatan Tambahan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    effectiveType === 'KOST_INQUIRY'
                      ? 'Misal: Rencana sewa 6 bulan, ingin cek lokasi sore ini...'
                      : 'Permintaan khusus untuk pemilik usaha...'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                data-testid="booking-submit-btn"
                className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm disabled:opacity-60 transition-colors"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />}
                <span>
                  {submitting
                    ? 'Mengirim Permintaan...'
                    : effectiveType === 'KOST_INQUIRY'
                      ? 'Kirim Pesan Booking Kamar'
                      : effectiveType === 'CUSTOM_CAKE_ORDER'
                        ? 'Kirim Pesanan Kue Custom'
                        : 'Konfirmasi Booking Jadwal'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
