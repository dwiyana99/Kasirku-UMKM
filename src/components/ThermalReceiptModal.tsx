import React, { useState } from 'react';
import Decimal from 'decimal.js';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, Bluetooth, Check, MessageCircle, FileDown, Share2, ChefHat, Receipt } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Order, Tenant } from '../types/domain';
import { formatRupiah } from '../lib/pos/checkout-service';
import { formatModifierSummary } from '../lib/pos/modifier-engine';
import { isFoodAndBeverageVertical } from '../lib/pos/kitchen-checker';
import {
  getBluetoothPrinterStatus,
  printKitchenCheckerViaBluetooth,
  printOrderViaBluetooth,
} from '../lib/pos/bluetooth-escpos';
import {
  getDividerBorderClass,
  getEffectiveReceiptDesign,
} from '../lib/pos/receipt-design';
import {
  buildCustomerReceiptWaMessage,
  evaluateWhatsappSendingPolicy,
  formatPaymentMethodIndonesian,
} from '../lib/messaging/whatsapp-policy';
import {
  buildTransactionReceiptPdfDoc,
  deliverPdfDocument,
  slugifyPdfFilenamePart,
} from '../lib/pdf/pdf-share-service';
import { ModalShell } from './ui/ModalShell';
import { FonnteSendModal } from './whatsapp/FonnteSendModal';

interface ThermalReceiptModalProps {
  order: Order;
  tenant: Tenant;
  onClose: () => void;
  onPrinted?: () => void;
  initialMode?: 'RECEIPT' | 'CHECKER';
}

export function ThermalReceiptModal({
  order,
  tenant,
  onClose,
  onPrinted,
  initialMode = 'RECEIPT',
}: ThermalReceiptModalProps) {
  const { hasAddOn, session } = useApp();
  const canUseThermalPrint = hasAddOn('ADDON_THERMAL_RECEIPT');
  const isFnb = isFoodAndBeverageVertical(tenant.vertical);
  const [ticketMode, setTicketMode] = useState<'RECEIPT' | 'CHECKER'>(
    initialMode === 'CHECKER' && isFnb ? 'CHECKER' : 'RECEIPT'
  );
  const waPolicy = evaluateWhatsappSendingPolicy({
    businessWhatsappNumber: tenant.settings.businessWhatsappNumber,
    hasFonnte: hasAddOn('ADDON_WA_FONNTE'),
    preferredChannel: tenant.settings.whatsappChannelMode,
  });
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>(
    tenant.settings.thermalPaperWidth || '80mm'
  );
  const [btStatus, setBtStatus] = useState<string | null>(null);
  const [btBusy, setBtBusy] = useState(false);
  const [btDeviceName, setBtDeviceName] = useState<string | null>(
    () => getBluetoothPrinterStatus().deviceName
  );
  const [customerWaPhone, setCustomerWaPhone] = useState<string>(order.customerPhoneWa ?? '');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [fonnteOpen, setFonnteOpen] = useState(false);

  const waReceiptMessage = buildCustomerReceiptWaMessage({ tenant, order });

  const handleDeliverReceiptPdf = async (mode: 'download' | 'share_wa') => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      const doc = buildTransactionReceiptPdfDoc({
        tenant,
        order,
        cashierName: session.fullName,
        footerNote: tenant.receiptFooter,
      });
      const fileName = `Bukti-${slugifyPdfFilenamePart(order.orderNumber || order.id)}.pdf`;
      const result = await deliverPdfDocument({
        doc,
        fileName,
        title: `Bukti Transaksi ${order.orderNumber}`,
        shareText: waReceiptMessage,
        customerWhatsapp: customerWaPhone.trim() || order.customerPhoneWa || undefined,
        mode,
      });
      setBtStatus(result.message);
    } catch {
      setBtStatus('Gagal membuat file PDF bukti transaksi. Silakan coba lagi.');
    } finally {
      setPdfBusy(false);
    }
  };

  const design = getEffectiveReceiptDesign(tenant);
  const dividerClass = getDividerBorderClass(design.dividerStyle);
  const logoSizeClass =
    design.logoSize === 'sm'
      ? 'w-10 h-10'
      : design.logoSize === 'lg'
      ? 'w-16 h-16'
      : 'w-12 h-12';

  const handleBrowserPrint = () => {
    window.print();
    onPrinted?.();
  };

  const handleBluetoothEscPos = async () => {
    if (btBusy) return;
    setBtBusy(true);
    setBtStatus(
      ticketMode === 'CHECKER'
        ? 'Mengirim Checker Dapur ke printer thermal Bluetooth...'
        : 'Menghubungkan & mengirim struk ke printer thermal Bluetooth...'
    );
    try {
      const res =
        ticketMode === 'CHECKER'
          ? await printKitchenCheckerViaBluetooth(order, tenant, paperWidth)
          : await printOrderViaBluetooth(order, tenant, paperWidth);
      setBtDeviceName(getBluetoothPrinterStatus().deviceName);
      setBtStatus(res.message);
      if (res.ok) {
        onPrinted?.();
      }
    } finally {
      setBtBusy(false);
    }
  };

  const hasDiscount = new Decimal(order.discountAmount).gt(0);
  const hasService = new Decimal(order.serviceCharge).gt(0);
  const hasTax = new Decimal(order.taxAmount).gt(0);

  return (
    <ModalShell
      open={true}
      onClose={onClose}
      closeOnEscape={true}
      headerId="thermal-receipt-modal-header"
      testId="thermal-receipt-modal"
      title="Bukti Transaksi & Struk"
      subtitle="Unduh PDF, bagikan PDF ke WhatsApp pelanggan, atau cetak ke printer struk"
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {ticketMode === 'RECEIPT' && (
            <>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleDeliverReceiptPdf('download')}
                data-testid="receipt-download-pdf-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <FileDown className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleDeliverReceiptPdf('share_wa')}
                data-testid="receipt-share-pdf-wa-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <Share2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Bagikan PDF ke WA</span>
              </button>
              {waPolicy.canSendCustomerMessage && waPolicy.channel === 'FONNTE' && (
                <button
                  type="button"
                  onClick={() => setFonnteOpen(true)}
                  data-testid="receipt-send-whatsapp-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Kirim WA Otomatis</span>
                </button>
              )}
            </>
          )}
          {canUseThermalPrint && (
            <>
              <button
                type="button"
                disabled={btBusy}
                data-testid="receipt-bluetooth-print-btn"
                onClick={() => void handleBluetoothEscPos()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-800 dark:text-stone-100 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <Bluetooth className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
                <span>
                  {btBusy
                    ? 'Mengirim...'
                    : btDeviceName
                    ? `Cetak BT (${btDeviceName})`
                    : 'Cetak Bluetooth'}
                </span>
              </button>
              <button
                type="button"
                data-testid="receipt-browser-print-btn"
                onClick={handleBrowserPrint}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>
                  {ticketMode === 'CHECKER'
                    ? `Cetak Checker (${paperWidth})`
                    : `Cetak (${paperWidth})`}
                </span>
              </button>
            </>
          )}
          <button
            type="button"
            data-testid="receipt-skip-print-btn"
            onClick={onClose}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>Tutup</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4 p-5">
        {isFnb && (
          <div
            role="tablist"
            aria-label="Jenis cetak nota"
            className="w-full grid grid-cols-2 gap-1 p-1 bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={ticketMode === 'RECEIPT'}
              data-testid="receipt-mode-customer-tab"
              onClick={() => setTicketMode('RECEIPT')}
              className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-md transition-colors ${
                ticketMode === 'RECEIPT'
                  ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Struk Pelanggan</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ticketMode === 'CHECKER'}
              data-testid="receipt-mode-checker-tab"
              onClick={() => setTicketMode('CHECKER')}
              className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-md transition-colors ${
                ticketMode === 'CHECKER'
                  ? 'bg-white dark:bg-[#1C1917] text-emerald-800 dark:text-emerald-300 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              <ChefHat className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Checker Dapur / Barista</span>
            </button>
          </div>
        )}

        {ticketMode === 'RECEIPT' && (
          <div className="w-full flex flex-wrap items-center justify-between gap-2 bg-stone-50 dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg px-3 py-2">
            <label htmlFor="receipt-customer-wa-input" className="text-[11px] font-medium text-stone-600 dark:text-stone-400">
              No. WA Pelanggan (opsional untuk kirim PDF):
            </label>
            <input
              id="receipt-customer-wa-input"
              type="tel"
              value={customerWaPhone}
              onChange={(e) => setCustomerWaPhone(e.target.value)}
              placeholder="08xxxxxxxxxx"
              className="w-40 px-2.5 py-1 text-xs font-mono bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-emerald-600"
            />
          </div>
        )}

        {/* Paper Width Segmented Control */}
        {canUseThermalPrint && (
          <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-stone-800 rounded-lg">
            {(['58mm', '80mm'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperWidth(w)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  paperWidth === w
                    ? 'bg-white dark:bg-[#1C1917] text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                Kertas {w}
              </button>
            ))}
          </div>
        )}

        {ticketMode === 'CHECKER' ? (
          /* Printable Kitchen / Barista Checker Slip (STRICTLY NO PRICES) */
          <div
            id="thermal-receipt-printable"
            data-testid="kitchen-checker-printable"
            className={`bg-white border-2 border-dashed border-stone-400 p-5 font-mono text-xs text-stone-900 tabular-nums transition-all ${
              paperWidth === '58mm' ? 'w-[252px]' : 'w-[332px]'
            }`}
          >
            <div className="text-center pb-3 border-b-2 border-stone-900 space-y-1">
              <p className="text-[11px] font-bold tracking-widest uppercase text-stone-700">
                CHECKER DAPUR / BARISTA
              </p>
              <p className="text-base font-extrabold tracking-tight text-stone-950">
                {order.tableNumber ? `MEJA ${order.tableNumber}` : 'BUNGKUS / TAKEAWAY'}
              </p>
              <p className="text-[11px] text-stone-600">
                {order.orderNumber} ·{' '}
                {new Date(order.createdAt).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </div>

            <div className="py-2 border-b border-dashed border-stone-300 text-[11px] flex justify-between">
              <span>Tamu: {order.customerName || 'Umum'}</span>
              <span>{order.orderSource === 'QR_SELF_ORDER' ? 'QR Meja' : 'Kasir'}</span>
            </div>

            <div className="py-3 space-y-3 border-b-2 border-stone-900">
              {order.items.map((item) => (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-start gap-2">
                    <span className="font-extrabold text-sm text-stone-950 shrink-0">
                      {Number(item.qty)}×
                    </span>
                    <span className="font-bold text-sm text-stone-950 leading-snug">
                      {item.itemNameSnapshot}
                    </span>
                  </div>
                  {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                    <p className="pl-6 text-[11px] font-semibold text-stone-800">
                      • {formatModifierSummary(item.selectedModifiers)}
                    </p>
                  )}
                  {item.notes && item.notes.trim() && (
                    <p className="ml-6 px-2 py-1 text-[11px] font-bold bg-stone-100 border border-stone-300 rounded">
                      CATATAN: {item.notes.trim()}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-2.5 flex items-center justify-between text-xs font-bold">
              <span>TOTAL PORSI</span>
              <span>
                {order.items.reduce((sum, it) => sum + Number(it.qty || 0), 0)} item
              </span>
            </div>
            <p className="pt-2 text-center text-[10px] text-stone-500">
              Tanpa Harga · Khusus Dapur &amp; Barista
            </p>
          </div>
        ) : (
        /* Printable Thermal Receipt Surface */
        <div
          id="thermal-receipt-printable"
          className={`bg-white border border-stone-200 p-5 font-mono text-xs text-stone-900 tabular-nums transition-all ${
            paperWidth === '58mm' ? 'w-[252px]' : 'w-[332px]'
          }`}
        >
          <div
            className={`space-y-1 pb-3 ${dividerClass} ${
              design.headerAlignment === 'left' ? 'text-left' : 'text-center'
            }`}
          >
            {design.brandingBannerUrl && (
              <img
                src={design.brandingBannerUrl}
                alt="Banner Struk"
                className="w-full max-h-16 object-contain mb-2 rounded"
              />
            )}
            {design.showLogo && tenant.logoUrl && (
              <img
                src={tenant.logoUrl}
                alt={`Logo ${tenant.name}`}
                referrerPolicy="no-referrer"
                className={`${logoSizeClass} ${
                  design.headerAlignment === 'left' ? '' : 'mx-auto'
                } mb-1.5 rounded-lg object-cover border border-slate-200`}
              />
            )}
            <p className="font-bold text-sm tracking-tight">{tenant.name.toUpperCase()}</p>
            {design.headerTagline.trim() && (
              <p className="text-[11px] text-slate-700 italic">{design.headerTagline.trim()}</p>
            )}
            {design.showAddress && (
              <p className="text-[11px] text-slate-600 leading-snug">{tenant.address}</p>
            )}
            {design.showNpwp && tenant.npwp16 && (
              <p className="text-[10px] text-slate-500">NPWP: {tenant.npwp16}</p>
            )}
          </div>

          <div className={`py-2.5 space-y-1 ${dividerClass} text-[11px]`}>
            <div className="flex justify-between">
              <span>No</span>
              <span>{order.orderNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>Waktu</span>
              <span>{new Date(order.createdAt).toLocaleString('id-ID')}</span>
            </div>
            {design.showCustomerInfo && (
              <>
                <div className="flex justify-between">
                  <span>Pelanggan</span>
                  <span>{order.customerName}</span>
                </div>
                {order.tableNumber && (
                  <div className="flex justify-between">
                    <span>Meja</span>
                    <span>Meja {order.tableNumber}</span>
                  </div>
                )}
                {order.stylistName && (
                  <div className="flex justify-between">
                    <span>Kapster/Stylist</span>
                    <span>{order.stylistName}</span>
                  </div>
                )}
              </>
            )}
          </div>

          <div className={`py-2.5 space-y-2 ${dividerClass}`}>
            {order.items.map((item) => {
              const lineTotal = new Decimal(item.qty).times(new Decimal(item.unitPrice));
              return (
                <div key={item.id} className="space-y-0.5">
                  <p className="font-medium text-slate-900">{item.itemNameSnapshot}</p>
                  {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                    <p className="text-[10px] text-slate-600">
                      {formatModifierSummary(item.selectedModifiers)}
                    </p>
                  )}
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>
                      {Number(item.qty)} x {formatRupiah(item.unitPrice)}
                    </span>
                    <span className="text-slate-900">{formatRupiah(lineTotal)}</span>
                  </div>
                  {design.showItemNotes && item.notes && (
                    <p className="text-[10px] text-slate-500 italic">Catatan: {item.notes}</p>
                  )}
                </div>
              );
            })}
          </div>

          <div className={`py-2.5 space-y-1 ${dividerClass} text-[11px]`}>
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatRupiah(order.subtotal)}</span>
            </div>
            {design.showDiscountLine && hasDiscount && (
              <div className="flex justify-between">
                <span>Diskon</span>
                <span>-{formatRupiah(order.discountAmount)}</span>
              </div>
            )}
            {order.loyaltyDiscountAmount && new Decimal(order.loyaltyDiscountAmount).gt(0) && (
              <div data-testid="receipt-loyalty-discount" className="flex justify-between">
                <span>Tukar Poin ({order.loyaltyPointsRedeemed ?? 0} pt)</span>
                <span>-{formatRupiah(order.loyaltyDiscountAmount)}</span>
              </div>
            )}
            {design.showServiceChargeLine && hasService && (
              <div className="flex justify-between">
                <span>Service Charge</span>
                <span>{formatRupiah(order.serviceCharge)}</span>
              </div>
            )}
            {design.showTaxLine && hasTax && order.taxType === 'PPN_11_12' && (
              <>
                {design.showDppDetailLine && (
                  <div className="flex justify-between text-stone-500">
                    <span>DPP Nilai Lain (11/12)</span>
                    <span>{formatRupiah(order.dppNilaiLain)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>PPN 12% × DPP</span>
                  <span>{formatRupiah(order.taxAmount)}</span>
                </div>
              </>
            )}
            {design.showTaxLine && hasTax && order.taxType === 'PB1_RESTO_10' && (
              <div className="flex justify-between">
                <span>PB1 Restoran (10%)</span>
                <span>{formatRupiah(order.taxAmount)}</span>
              </div>
            )}
            {design.showTaxLine && hasTax && order.taxType === 'PPN_12' && (
              <div className="flex justify-between">
                <span>PPN 12%</span>
                <span>{formatRupiah(order.taxAmount)}</span>
              </div>
            )}
          </div>

          <div className={`py-2.5 space-y-1 ${dividerClass}`}>
            <div className="flex justify-between font-bold text-sm">
              <span>TOTAL</span>
              <span>{formatRupiah(order.grandTotal)}</span>
            </div>
            {(order.loyaltyPointsEarned ?? 0) > 0 && (
              <div
                data-testid="receipt-loyalty-earned"
                className="flex justify-between text-[11px] font-semibold text-emerald-700"
              >
                <span>Bonus Poin Member</span>
                <span>+{order.loyaltyPointsEarned} poin</span>
              </div>
            )}
            {order.payment && (
              <>
                <div className="flex justify-between items-baseline gap-2 text-[11px] text-stone-600">
                  <span>
                    Metode:{' '}
                    {order.payment.paymentMethod === 'SPLIT_CASH_QRIS'
                      ? 'Bayar Campur'
                      : formatPaymentMethodIndonesian(order.payment.paymentMethod)}
                  </span>
                  <span className="shrink-0">Lunas</span>
                </div>
                {order.payment.paymentMethod === 'SPLIT_CASH_QRIS' &&
                  order.payment.cashPortion &&
                  order.payment.nonCashPortion && (
                    <div
                      data-testid="receipt-split-breakdown"
                      className="pt-1 space-y-0.5 text-[11px] text-stone-700"
                    >
                      <div className="flex justify-between">
                        <span>- Tunai</span>
                        <span>{formatRupiah(order.payment.cashPortion)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>- QRIS Instan</span>
                        <span>{formatRupiah(order.payment.nonCashPortion)}</span>
                      </div>
                    </div>
                  )}
              </>
            )}
          </div>

          {design.showFeedbackQr && design.feedbackQrUrl.trim() && (
            <div className={`py-3 flex flex-col items-center gap-1.5 ${dividerClass}`}>
              <p className="text-[10px] font-medium text-stone-700 text-center">
                {design.feedbackQrLabel || 'Scan untuk beri ulasan'}
              </p>
              <div className="p-1.5 bg-white border border-stone-200 rounded">
                <QRCodeSVG value={design.feedbackQrUrl.trim()} size={88} level="M" />
              </div>
            </div>
          )}

          {design.showFooter && tenant.receiptFooter && (
            <p className="pt-3 text-center text-[11px] text-stone-600 leading-relaxed">
              {tenant.receiptFooter}
            </p>
          )}
          {design.showWhatsappFooter !== false &&
            (design.whatsappFooterNote?.trim() || tenant.settings?.businessWhatsappNumber?.trim()) && (
              <div
                data-testid="receipt-wa-footer"
                className="pt-1.5 text-center text-[10px] text-stone-600 space-y-0.5"
              >
                {design.whatsappFooterNote?.trim() && <p>{design.whatsappFooterNote.trim()}</p>}
                {tenant.settings?.businessWhatsappNumber?.trim() && (
                  <p className="font-semibold">
                    WA Toko: {tenant.settings.businessWhatsappNumber.trim()}
                  </p>
                )}
              </div>
            )}
          {design.showPoweredBy && (
            <p className="pt-2 text-center text-[10px] text-stone-400">KasirAkun UMKM</p>
          )}
        </div>
        )}

        {btStatus && (
          <div
            data-testid="receipt-bt-status"
            className="w-full bg-white dark:bg-[#141312] border border-stone-200 dark:border-stone-800 rounded-lg p-3 text-xs text-stone-700 dark:text-stone-300 flex items-start gap-2"
          >
            <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.75} />
            <span>{btStatus}</span>
          </div>
        )}
      </div>

      {waPolicy.channel === 'FONNTE' && (
        <FonnteSendModal
          open={fonnteOpen}
          onClose={() => setFonnteOpen(false)}
          title={`Kirim Struk ${order.orderNumber} via WhatsApp`}
          defaultPhone={order.customerPhoneWa ?? ''}
          defaultMessage={waReceiptMessage}
          documentType="RECEIPT"
          referenceNo={order.orderNumber}
        />
      )}
    </ModalShell>
  );
}
