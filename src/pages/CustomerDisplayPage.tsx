/**
 * Mode 1: Customer Facing Display (/customer-display/:branchId)
 * Designed for a secondary tablet/monitor facing the buyer at the cashier counter.
 * Polls GET /api/payments/customer-display/:branchId every 1.5 seconds.
 * Shows 3 clean states: IDLE, WAITING_PAYMENT (Dynamic QRIS / VA), and PAID (emerald animation + Web Audio chime).
 */

import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatRupiah as formatIDR } from '../lib/pos/checkout-service';
import { subscribeRealtimeChannel } from '../lib/realtime/realtime-client';
import type { CustomerDisplaySnapshot } from '../types/domain';

interface CustomerDisplayPageProps {
  branchId: string;
}

function playPaymentSuccessChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.11);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + idx * 0.11 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.11 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.11);
      osc.stop(ctx.currentTime + idx * 0.11 + 0.38);
    });
  } catch {
    // Ignore autoplay restriction errors
  }
}

export const CustomerDisplayPage: React.FC<CustomerDisplayPageProps> = ({ branchId }) => {
  const [snapshot, setSnapshot] = useState<CustomerDisplaySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const lastPaidTxnIdRef = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    const applySnapshot = (nextSnap: CustomerDisplaySnapshot) => {
      if (!alive || !nextSnap) return;
      setSnapshot(nextSnap);
      setError(null);
      if (
        nextSnap.state === 'PAID' &&
        nextSnap.transaction?.id &&
        lastPaidTxnIdRef.current !== nextSnap.transaction.id
      ) {
        lastPaidTxnIdRef.current = nextSnap.transaction.id;
        if (soundEnabled) {
          playPaymentSuccessChime();
        }
      }
    };

    const fetchSnapshot = async () => {
      try {
        const res = await fetch(
          `/api/payments/customer-display/${encodeURIComponent(branchId)}`
        );
        if (!res.ok) throw new Error('Gagal memuat layar pelanggan');
        const data = (await res.json()) as { snapshot: CustomerDisplaySnapshot };
        applySnapshot(data.snapshot);
      } catch (err) {
        if (alive) {
          setError(err instanceof Error ? err.message : 'Koneksi terputus');
        }
      }
    };

    void fetchSnapshot();
    const unsubSse = subscribeRealtimeChannel<{ snapshot?: CustomerDisplaySnapshot }>({
      channel: `display:${branchId}`,
      onEvent: (evt) => {
        if (evt.type === 'CUSTOMER_DISPLAY_UPDATE' && evt.payload?.snapshot) {
          applySnapshot(evt.payload.snapshot);
        }
      },
    });
    // Low-frequency fallback sync every 20s in case of intermediate network drop
    const timer = window.setInterval(fetchSnapshot, 20_000);
    return () => {
      alive = false;
      unsubSse();
      window.clearInterval(timer);
    };
  }, [branchId, soundEnabled]);

  useEffect(() => {
    if (snapshot?.state !== 'WAITING_PAYMENT' || !snapshot.transaction?.expiresAt) {
      setRemainingSec(0);
      return;
    }
    const updateCountdown = () => {
      const exp = new Date(snapshot.transaction!.expiresAt!).getTime();
      const diff = Math.max(0, Math.floor((exp - Date.now()) / 1000));
      setRemainingSec(diff);
    };
    updateCountdown();
    const t = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(t);
  }, [snapshot?.state, snapshot?.transaction?.expiresAt]);

  const mins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const secs = String(remainingSec % 60).padStart(2, '0');
  const txn = snapshot?.transaction ?? null;

  return (
    <div
      data-testid="customer-display-screen"
      className="min-h-screen bg-[#141312] text-stone-100 flex flex-col justify-between p-5 sm:p-8 select-none"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-4 border-b border-stone-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <Store className="w-6 h-6 text-emerald-400" strokeWidth={1.75} />
          </div>
          <div>
            <p className="text-xs uppercase tracking-widest text-emerald-400 font-semibold">
              Layar Pelanggan · KasirAkun UMKM
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-white leading-tight">
              {snapshot?.tenantName || 'KasirAkun UMKM'}{' '}
              <span className="text-stone-400 font-normal text-base">
                · {snapshot?.branchName || 'Kasir Utama'}
              </span>
            </h1>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSoundEnabled((v) => !v)}
          className="inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 hover:bg-stone-800 text-xs font-medium"
        >
          {soundEnabled ? (
            <>
              <Volume2 className="w-4 h-4 text-emerald-400" strokeWidth={1.75} /> Suara Notifikasi Aktif
            </>
          ) : (
            <>
              <VolumeX className="w-4 h-4 text-stone-400" strokeWidth={1.75} /> Suara Dimatikan
            </>
          )}
        </button>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 flex items-center justify-center py-6">
        {error && !snapshot ? (
          <div className="bg-rose-950/60 border border-rose-500/40 rounded-2xl p-8 text-center max-w-md">
            <p className="text-rose-200 font-semibold">{error}</p>
            <p className="text-xs text-rose-300/80 mt-2">
              Mencoba menyambungkan ulang ke mesin kasir secara otomatis...
            </p>
          </div>
        ) : !snapshot || snapshot.state === 'IDLE' ? (
          <div className="text-center max-w-xl space-y-5">
            <div className="w-20 h-20 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 mx-auto flex items-center justify-center">
              <Sparkles className="w-10 h-10 text-emerald-400" strokeWidth={1.75} />
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Selamat Datang di {snapshot?.tenantName || 'Toko Kami'}
            </h2>
            <p className="text-stone-400 text-base sm:text-lg leading-relaxed">
              Layar ini akan otomatis menampilkan rincian pesanan beserta kode{' '}
              <strong className="text-white">QRIS Dinamis</strong> saat kasir memproses pembayaran Anda.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {['QRIS Dinamis', 'GoPay', 'OVO', 'DANA', 'ShopeePay', 'Semua m-Banking'].map((b) => (
                <span
                  key={b}
                  className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs font-semibold text-stone-300"
                >
                  {b}
                </span>
              ))}
            </div>
          </div>
        ) : snapshot.state === 'PAID' && txn ? (
          <div
            data-testid="customer-display-paid"
            className="w-full max-w-2xl bg-emerald-950/50 border-2 border-emerald-500 rounded-2xl p-8 sm:p-12 text-center space-y-5"
          >
            <div className="w-20 h-20 rounded-full bg-emerald-600 mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-12 h-12 text-white" strokeWidth={1.75} />
            </div>
            <div className="space-y-2">
              <p className="text-emerald-300 font-bold tracking-widest uppercase text-sm">
                Verifikasi Otomatis Berhasil
              </p>
              <h2 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight">
                PEMBAYARAN LUNAS
              </h2>
            </div>
            <div className="bg-[#141312]/80 rounded-xl p-5 max-w-md mx-auto border border-emerald-500/30 space-y-1">
              <p className="text-xs text-stone-400">Total Diterima ({txn.channelCode})</p>
              <p className="text-3xl font-extrabold text-emerald-400 font-mono tabular-nums">
                {formatIDR(txn.totalPayable)}
              </p>
              <p className="text-xs text-stone-400 pt-1 font-mono">
                No. Transaksi: {txn.orderNumber || txn.id}
              </p>
            </div>
            <p className="text-emerald-200 text-base">
              Terima kasih telah berbelanja! Struk Anda sedang disiapkan oleh kasir.
            </p>
          </div>
        ) : txn ? (
          <div
            data-testid="customer-display-waiting"
            className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
          >
            {/* Left: Order Summary */}
            <div className="lg:col-span-5 bg-stone-900 border border-stone-800 rounded-2xl p-6 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                      Rincian Pesanan
                    </span>
                    {(snapshot.customerName || txn.customerName) && (
                      <p className="text-xs text-stone-300 mt-0.5">
                        Pelanggan:{' '}
                        <strong className="text-white">
                          {snapshot.customerName || txn.customerName}
                        </strong>
                      </p>
                    )}
                  </div>
                  <span className="text-xs font-mono tabular-nums text-stone-400">
                    {txn.orderNumber || txn.id}
                  </span>
                </div>

                {snapshot.itemsSummary && snapshot.itemsSummary.length > 0 ? (
                  <div
                    data-testid="customer-display-items-list"
                    className="space-y-2.5 max-h-72 overflow-y-auto pr-1"
                  >
                    {snapshot.itemsSummary.map((item, idx) => (
                      <div
                        key={`${item.name}-${idx}`}
                        className="flex items-start justify-between gap-3 text-sm border-b border-stone-800 pb-2.5"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-white leading-snug">
                            <span className="font-mono tabular-nums text-emerald-400 mr-1.5">
                              {item.qty}x
                            </span>
                            {item.name}
                          </p>
                          {item.modifiersSummary && (
                            <p
                              data-testid={`customer-display-item-mod-${idx}`}
                              className="text-xs text-emerald-300/95 mt-0.5 leading-snug"
                            >
                              {item.modifiersSummary}
                            </p>
                          )}
                          {item.notes && (
                            <p className="text-[11px] text-stone-400 italic mt-0.5 leading-snug">
                              Catatan: {item.notes}
                            </p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-stone-100 shrink-0">
                          {formatIDR(item.subtotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-stone-400">
                    Pelanggan:{' '}
                    <strong className="text-white">
                      {txn.customerName || 'Pelanggan Umum'}
                    </strong>
                  </p>
                )}
              </div>

              <div className="pt-4 mt-4 border-t border-stone-800 space-y-2">
                <div className="flex justify-between text-sm text-stone-300">
                  <span>Subtotal Tagihan</span>
                  <span className="font-mono tabular-nums">{formatIDR(txn.baseAmount)}</span>
                </div>
                {Number(snapshot.loyaltyDiscountAmount || 0) > 0 && (
                  <div
                    data-testid="customer-display-loyalty-discount"
                    className="flex justify-between text-sm text-emerald-300"
                  >
                    <span>
                      Tukar Poin Member ({snapshot.loyaltyPointsRedeemed ?? 0} poin)
                    </span>
                    <span className="font-mono tabular-nums">
                      -{formatIDR(snapshot.loyaltyDiscountAmount || '0')}
                    </span>
                  </div>
                )}
                {Number(txn.customerAdminFee) > 0 && (
                  <div className="flex justify-between text-sm text-amber-300">
                    <span>Biaya Layanan Pembayaran</span>
                    <span className="font-mono tabular-nums">{formatIDR(txn.customerAdminFee)}</span>
                  </div>
                )}
                {txn.uniqueCode ? (
                  <div className="flex justify-between text-sm text-sky-300">
                    <span>Kode Unik Verifikasi</span>
                    <span className="font-mono tabular-nums">+{txn.uniqueCode}</span>
                  </div>
                ) : null}
                <div className="flex justify-between items-baseline pt-2 border-t border-stone-800">
                  <span className="text-base font-bold text-white">TOTAL BAYAR</span>
                  <span className="text-3xl font-extrabold text-emerald-400 font-mono tabular-nums">
                    {formatIDR(txn.totalPayable)}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Giant Dynamic QRIS or VA */}
            <div className="lg:col-span-7 bg-white text-stone-900 rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-5 shadow-2xl">
              {txn.paymentCategory === 'VIRTUAL_ACCOUNT' || txn.paymentCategory === 'MANUAL_TRANSFER' ? (
                <>
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-sm">
                    <CreditCard className="w-4 h-4" strokeWidth={1.75} />
                    {txn.paymentCategory === 'VIRTUAL_ACCOUNT'
                      ? `Virtual Account ${txn.channelCode.replace('VA_', '')}`
                      : 'Transfer Bank (Kode Unik)'}
                  </div>
                  <p className="text-slate-600 text-sm">
                    Silakan transfer tepat sesuai nominal ke nomor rekening / Virtual Account berikut:
                  </p>
                  <div className="w-full max-w-md bg-slate-100 border-2 border-slate-300 rounded-2xl p-5">
                    <p className="text-xs uppercase font-semibold text-slate-500 mb-1">
                      Nomor Tujuan
                    </p>
                    <p className="text-3xl sm:text-4xl font-extrabold font-mono tracking-wider text-slate-900 break-all">
                      {txn.vaNumber || '-'}
                    </p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-3">
                    <p className="text-xs text-emerald-700 font-semibold">Nominal Tepat</p>
                    <p className="text-2xl font-extrabold font-mono text-emerald-800">
                      {formatIDR(txn.totalPayable)}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-bold text-sm">
                    <QrCode className="w-4 h-4" />
                    Scan QRIS Dinamis · Validasi Otomatis DOKU
                  </div>
                  <div className="p-5 bg-white border-4 border-slate-900 rounded-3xl shadow-inner">
                    {txn.qrImageUrl ? (
                      <img
                        src={txn.qrImageUrl}
                        alt="QRIS Dinamis"
                        className="w-64 h-64 sm:w-72 sm:h-72 object-contain"
                      />
                    ) : (
                      <QRCodeSVG
                        value={txn.qrString || `QRIS|${txn.orderNumber}|${txn.totalPayable}`}
                        size={268}
                        level="M"
                        includeMargin={false}
                      />
                    )}
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Dapat Dibayar Melalui Semua Aplikasi Pembayaran:
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {['GoPay', 'OVO', 'DANA', 'ShopeePay', 'BCA Mobile', 'Livin Mandiri', 'BRImo', 'BNI Mobile'].map(
                        (wallet) => (
                          <span
                            key={wallet}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700"
                          >
                            {wallet}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center gap-3 text-xs font-semibold text-slate-600 pt-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
                  <Clock className="w-3.5 h-3.5" />
                  Batas Waktu: {mins}:{secs}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Lunas Otomatis Tanpa Tunjukkan Bukti
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 pt-3 flex flex-wrap items-center justify-between text-xs text-slate-500 gap-2">
        <span>Branch Display ID: {branchId}</span>
        <span>Pembayaran terverifikasi otomatis &amp; aman · KasirAkun UMKM</span>
      </footer>
    </div>
  );
};
