import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Plus,
  Truck,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ModalShell } from '../ui/ModalShell';
import { FieldCharCounter } from '../ui/FormFieldMeta';
import { UnifiedWaActionButton } from '../whatsapp/UnifiedWaActionButton';
import { formatRupiah } from '../../lib/pos/checkout-service';
import { classifyPaymentTiming } from '../../lib/verticals/rental-billing-rules';
import {
  addDaysIsoDate,
  computeDueCountdown,
  formatDateIndo,
  formatMonthIndo,
  formatVerticalStatusLabel,
  getTodayIsoDate,
} from '../../lib/date/indonesia-date';
import {
  calculateManufacturingHpp,
  calculateTutorHonorSummary,
} from '../../lib/verticals/vertical-operations-engine';
import {
  buildPetShopBookingResources,
  DEFAULT_BOOKING_TIME_SLOTS,
  extractPublicBusySlots,
  hasScheduleSlotConflict,
} from '../../lib/landing/booking-engine';
import {
  buildDueReminderWaMessage,
  buildGenericBookingWaMessage,
  buildLaundryReadyWaMessage,
} from '../../lib/messaging/whatsapp-direct';
import { resolveEffectiveRegionalTax } from '../../lib/tax/regional-tax-indonesia';
import type {
  BakeryPreOrder,
  BeautySpaAppointment,
  BuildingDeliveryOrder,
  LaundryOrder,
  ManufacturingWorkOrder,
  PetServiceOrder,
  PublicStorefrontBookingRecord,
  TutorHonorSession,
  VehicleWashOrder,
} from '../../types/domain';

function aggregateStaffCommissions(
  items: Array<{ staffName: string; commissionAmount: string }>
): Array<{ staffName: string; jobCount: number; totalCommission: string }> {
  const map = new Map<string, { staffName: string; jobCount: number; total: Decimal }>();
  for (const item of items) {
    const cur = map.get(item.staffName) ?? {
      staffName: item.staffName,
      jobCount: 0,
      total: new Decimal(0),
    };
    cur.jobCount += 1;
    cur.total = cur.total.plus(new Decimal(item.commissionAmount || '0'));
    map.set(item.staffName, cur);
  }
  return Array.from(map.values()).map((r) => ({
    staffName: r.staffName,
    jobCount: r.jobCount,
    totalCommission: r.total.toFixed(4),
  }));
}

export function LaundryOpsModule({ section = 'active' }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps } = useApp();
  const tenant = activeWorkspace.tenant;
  const orders = activeWorkspace.verticalOps?.laundryOrders ?? [];

  const [showAdd, setShowAdd] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [serviceType, setServiceType] = useState<LaundryOrder['serviceType']>('KILOAN');
  const [weightKg, setWeightKg] = useState('4');
  const [pricePerUnit, setPricePerUnit] = useState('8000');
  const [parfum, setParfum] = useState('Sakura Fresh');
  const [rackLocation, setRackLocation] = useState('RAK-A3');

  const filteredOrders = useMemo(() => {
    if (section === 'ready') return orders.filter((o) => o.status === 'SIAP_AMBIL');
    if (section === 'history') return orders.filter((o) => o.status === 'SELESAI');
    return orders.filter((o) => o.status !== 'SIAP_AMBIL' && o.status !== 'SELESAI');
  }, [orders, section]);

  const STATUS_FLOW: LaundryOrder['status'][] = [
    'DITERIMA',
    'DICUCI',
    'SETRIKA',
    'SIAP_AMBIL',
    'SELESAI',
  ];

  const handleAddOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (customerName.trim().length < 2) {
      setFormError('Nama pelanggan minimal 2 karakter.');
      return;
    }
    const qty = Math.max(0.5, Number(weightKg) || 1);
    const total = new Decimal(qty).times(new Decimal(pricePerUnit || '8000')).toFixed(4);
    const newOrder: LaundryOrder = {
      id: `lnd-${Date.now()}`,
      ticketNumber: `LND-${String(orders.length + 1).padStart(3, '0')}`,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || '-',
      serviceType,
      itemSummary:
        serviceType === 'KILOAN'
          ? `Cuci Komplit Kiloan (${qty.toFixed(1)} Kg)`
          : `${serviceType === 'EXPRESS' ? 'Cuci Express' : 'Cuci Satuan'} (${Math.round(qty)} pcs)`,
      weightKg: serviceType === 'KILOAN' ? qty.toFixed(2) : '0.00',
      pieceCount: serviceType === 'KILOAN' ? Math.max(1, Math.round(qty * 4)) : Math.max(1, Math.round(qty)),
      parfum: parfum.trim() || 'Reguler',
      rackLocation: rackLocation.trim() || 'RAK-A1',
      totalAmount: total,
      paidAmount: '0.0000',
      paymentStatus: 'UNPAID',
      estimatedReadyAt: 'Besok 17:00',
      status: 'DITERIMA',
      createdAt: new Date().toISOString(),
    };
    updateVerticalOps((prev) => ({
      ...prev,
      laundryOrders: [newOrder, ...(prev.laundryOrders ?? [])],
    }));
    setShowAdd(false);
    setCustomerName('');
    setCustomerPhone('');
  };

  const advanceStatus = (order: LaundryOrder) => {
    const idx = STATUS_FLOW.indexOf(order.status);
    const nextStatus = STATUS_FLOW[Math.min(STATUS_FLOW.length - 1, idx + 1)];
    const markPaidNow = nextStatus === 'SELESAI' && order.paymentStatus !== 'PAID';
    const remaining = new Decimal(order.totalAmount || '0').minus(new Decimal(order.paidAmount || '0'));
    updateVerticalOps(
      (prev) => ({
        ...prev,
        laundryOrders: (prev.laundryOrders ?? []).map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: nextStatus,
                paymentStatus: markPaidNow ? 'PAID' : o.paymentStatus,
                paidAmount: markPaidNow ? o.totalAmount : o.paidAmount,
              }
            : o
        ),
      }),
      markPaidNow && remaining.gt(0)
        ? {
            grossAmount: remaining.toFixed(4),
            description: `Pelunasan Laundry ${order.ticketNumber} (${order.customerName})`,
          }
        : undefined
    );
  };

  const sectionHeading =
    section === 'ready'
      ? `Cucian Siap Diambil (${filteredOrders.length})`
      : section === 'history'
      ? `Riwayat Cucian Selesai (${filteredOrders.length})`
      : `Antrean Cucian Diproses (${filteredOrders.length})`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-stone-900">{sectionHeading}</h2>
          <p className="text-xs text-stone-500">
            {section === 'ready'
              ? 'Daftar cucian yang sudah rapi di rak dan siap diambil pelanggan.'
              : section === 'history'
              ? 'Arsip cucian yang sudah diambil dan lunas.'
              : 'Kelola cucian yang sedang dicuci atau disetrika.'}
          </p>
        </div>
        {section === 'active' && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setShowAdd(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Terima Cucian Baru
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
        {filteredOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            Belum ada cucian di daftar ini.
          </div>
        ) : (
          filteredOrders.map((order) => {
            const isPaid = order.paymentStatus === 'PAID';
            const waMessage = buildLaundryReadyWaMessage({
              businessName: tenant.name,
              customerName: order.customerName,
              ticketNumber: order.ticketNumber,
              rackCode: order.rackLocation,
              totalAmount: order.totalAmount,
              isPaid,
            });
            return (
              <div
                key={order.id}
                className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-stone-900">{order.ticketNumber}</span>
                    <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                      {order.serviceType === 'KILOAN'
                        ? 'Kiloan'
                        : order.serviceType === 'EXPRESS'
                        ? 'Express'
                        : 'Satuan'}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        order.status === 'SIAP_AMBIL' || order.status === 'SELESAI'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {formatVerticalStatusLabel(order.status)}
                    </span>
                    <span className="text-xs text-stone-500">
                      Rak: <strong className="font-mono text-stone-800">{order.rackLocation}</strong>
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-stone-900">
                    {order.customerName} ({order.customerPhone})
                  </div>
                  <div className="text-xs text-stone-600">
                    {order.itemSummary} ·{' '}
                    {Number(order.weightKg) > 0 ? `${order.weightKg} Kg` : `${order.pieceCount} pcs`} · Parfum:{' '}
                    {order.parfum || 'Reguler'} ·{' '}
                    <strong className={isPaid ? 'text-emerald-700' : 'text-amber-700'}>
                      {isPaid ? 'Lunas' : order.paymentStatus === 'DP' ? 'DP Masuk' : 'Bayar saat ambil'}
                    </strong>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="mr-2 text-right font-mono text-sm font-bold tabular-nums text-stone-900">
                    {formatRupiah(order.totalAmount)}
                  </div>
                  {order.status !== 'SELESAI' && (
                    <button
                      type="button"
                      onClick={() => advanceStatus(order)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      {order.status === 'SIAP_AMBIL' ? 'Diambil & Lunas' : 'Lanjut Tahap'}
                    </button>
                  )}
                  <UnifiedWaActionButton
                    customerPhone={order.customerPhone}
                    customerName={order.customerName}
                    message={waMessage}
                    modalTitle={`Kirim Info Cucian - ${order.ticketNumber}`}
                    documentType="ORDER"
                    referenceNo={order.ticketNumber}
                    label="Kirim WA"
                    variant="emerald"
                    testId={`laundry-wa-link-${order.id}`}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      <ModalShell
        open={showAdd}
        onClose={() => {
          setFormError(null);
          setShowAdd(false);
        }}
        headerId="laundry-add-modal"
        title="Terima Nota Cucian Baru"
        maxWidthClass="max-w-md"
        error={formError}
        onDismissError={() => setFormError(null)}
      >
        <form onSubmit={handleAddOrder} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Pelanggan</label>
              <input
                type="text"
                required
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
              <FieldCharCounter value={customerName} min={2} max={80} />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-stone-700">No. WhatsApp (Opsional)</label>
              <input
                type="text"
                maxLength={20}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="0812-xxxx-xxxx"
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
              <FieldCharCounter value={customerPhone} max={20} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Jenis Layanan</label>
              <select
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value as LaundryOrder['serviceType'])}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              >
                <option value="KILOAN">Cuci Kiloan</option>
                <option value="SATUAN">Cuci Satuan</option>
                <option value="EXPRESS">Express Kilat</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                {serviceType === 'KILOAN' ? 'Berat (Kg)' : 'Jumlah Item'}
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Tarif per Kg/Item (Rp)</label>
              <input
                type="number"
                value={pricePerUnit}
                onChange={(e) => setPricePerUnit(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Kode Rak</label>
              <input
                type="text"
                maxLength={20}
                value={rackLocation}
                onChange={(e) => setRackLocation(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-stone-700">Pilihan Parfum</label>
              <input
                type="text"
                maxLength={40}
                value={parfum}
                onChange={(e) => setParfum(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Simpan Nota
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}

export function BimbelKursusGymModule({ section = 'billing' }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps } = useApp();
  const tenant = activeWorkspace.tenant;
  const ops = activeWorkspace.verticalOps ?? {};
  const members = ops.academyMembers ?? [];
  const invoices = ops.academyInvoices ?? [];
  const attendances = ops.academyAttendances ?? [];
  const tutorSessions = ops.tutorSessions ?? [];
  const todayIso = getTodayIsoDate();

  const [tutorName, setTutorName] = useState('Kak Nadia (Tutor Matematika)');
  const [classLabel, setClassLabel] = useState('Kelas Intensif SMA');
  const [ratePerSession, setRatePerSession] = useState('125000');

  // Unified Catat Bayar modal for SPP / Iuran
  const [payBill, setPayBill] = useState<(typeof invoices)[number] | null>(null);
  const [payDate, setPayDate] = useState(todayIso);
  const [applyLateFee, setApplyLateFee] = useState(false);
  const [lateFeeAmount, setLateFeeAmount] = useState('0');
  const [payError, setPayError] = useState<string | null>(null);

  const honorSummary = useMemo(() => calculateTutorHonorSummary(tutorSessions), [tutorSessions]);

  const openPayModal = (bill: (typeof invoices)[number]) => {
    setPayBill(bill);
    setPayDate(todayIso);
    setApplyLateFee(false);
    setLateFeeAmount('0');
    setPayError(null);
  };

  const handleConfirmPayBilling = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payBill) return;
    const fee = applyLateFee ? new Decimal(lateFeeAmount || '0') : new Decimal(0);
    if (fee.lt(0)) {
      setPayError('Nominal denda tidak boleh negatif.');
      return;
    }
    const totalPay = new Decimal(payBill.amount || '0').plus(fee);
    updateVerticalOps(
      (prev) => ({
        ...prev,
        academyInvoices: (prev.academyInvoices ?? []).map((b) =>
          b.id === payBill.id
            ? {
                ...b,
                amount: totalPay.toFixed(4),
                status: 'PAID',
                paidAt: `${payDate}T00:00:00.000Z`,
              }
            : b
        ),
      }),
      {
        grossAmount: totalPay.toFixed(4),
        description: `Pembayaran SPP / Iuran (${payBill.memberName})`,
      }
    );
    setPayBill(null);
  };

  const handleMarkAttendance = (
    memberId: string,
    memberName: string,
    status: 'HADIR' | 'IZIN' | 'ALPHA'
  ) => {
    const today = new Date().toISOString().slice(0, 10);
    updateVerticalOps((prev) => ({
      ...prev,
      academyAttendances: [
        {
          id: `att-${Date.now()}`,
          memberId,
          memberName,
          programName: members.find((m) => m.id === memberId)?.programName ?? 'Kelas Utama',
          sessionDate: today,
          status,
          tutorName: tutorName.trim() || 'Instruktur Utama',
        },
        ...(prev.academyAttendances ?? []),
      ],
    }));
  };

  const handleAddTutorSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tutorName.trim()) return;
    const rate = new Decimal(ratePerSession || '100000');
    const newSession: TutorHonorSession = {
      id: `ths-${Date.now()}`,
      tutorName: tutorName.trim(),
      subjectOrClass: classLabel.trim() || 'Kelas Reguler',
      sessionDate: new Date().toISOString().slice(0, 10),
      sessionCount: 1,
      ratePerSession: rate.toFixed(4),
      totalHonor: rate.toFixed(4),
      status: 'UNPAID',
    };
    updateVerticalOps((prev) => ({
      ...prev,
      tutorSessions: [newSession, ...(prev.tutorSessions ?? [])],
    }));
  };

  return (
    <div className="space-y-4">
      {section === 'billing' && (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
          <div className="border-b border-stone-200 bg-stone-50 px-4 py-3 text-sm font-bold text-stone-900">
            Tagihan SPP &amp; Iuran Peserta ({invoices.length})
          </div>
          {invoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">Belum ada tagihan SPP / Iuran.</div>
          ) : (
            invoices.map((b) => {
              const dueReadable = formatDateIndo(b.dueDate);
              const timing = classifyPaymentTiming(b.dueDate, todayIso);
              const periodReadable = formatMonthIndo(b.periodLabel);
              const waMessage = buildDueReminderWaMessage({
                businessName: tenant.name,
                customerName: b.memberName,
                itemLabel: `${b.programName} (${periodReadable})`,
                dueDate: dueReadable,
                amountDue: b.amount,
              });
              return (
                <div
                  key={b.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-stone-900">{b.memberName}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          b.status === 'PAID' ? 'bg-emerald-50 text-emerald-700' : timing.badgeClass
                        }`}
                      >
                        {b.status === 'PAID' ? 'Lunas' : timing.badgeLabel}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-stone-600">
                      {b.programName} · Periode {periodReadable} · Jatuh tempo:{' '}
                      <strong className="text-stone-900">{dueReadable}</strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold tabular-nums text-stone-900">
                      {formatRupiah(b.amount)}
                    </span>
                    {b.status !== 'PAID' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openPayModal(b)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${timing.buttonClass}`}
                        >
                          {timing.buttonLabel}
                        </button>
                        <UnifiedWaActionButton
                          customerPhone={b.phone}
                          customerName={b.memberName}
                          message={waMessage}
                          modalTitle={`Ingatkan Tagihan SPP - ${b.memberName}`}
                          documentType="INVOICE"
                          referenceNo={b.id}
                          label="WA"
                          variant="outline"
                        />
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {section === 'attendance' && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
            <div className="border-b border-stone-200 bg-stone-50 px-4 py-3 text-xs font-bold text-stone-700">
              Catat Absensi Hari Ini ({formatDateIndo(getTodayIsoDate())})
            </div>
            <div className="divide-y divide-stone-100">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="text-sm font-bold text-stone-900">{m.fullName}</div>
                    <div className="text-xs text-stone-500">
                      {m.programName} · {m.memberCode}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {(['HADIR', 'IZIN', 'ALPHA'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleMarkAttendance(m.id, m.fullName, st)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          st === 'HADIR'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : st === 'IZIN'
                            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        {st === 'HADIR' ? 'Hadir' : st === 'IZIN' ? 'Izin' : 'Alpha'}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          {attendances.length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="text-xs font-bold text-stone-700">Riwayat Absensi Terbaru</div>
              <div className="mt-2 space-y-1.5 text-xs">
                {attendances.slice(0, 8).map((a) => (
                  <div key={a.id} className="flex justify-between text-stone-700">
                    <span>
                      {formatDateIndo(a.sessionDate)} · <strong>{a.memberName}</strong> ({a.programName})
                    </span>
                    <span className="font-semibold text-emerald-700">
                      {formatVerticalStatusLabel(a.status)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {section === 'honor' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddTutorSession}
            className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-4"
          >
            <input
              type="text"
              maxLength={60}
              value={tutorName}
              onChange={(e) => setTutorName(e.target.value)}
              placeholder="Nama Tutor / Instruktur"
              className="rounded-lg border border-stone-200 px-3 py-2 text-xs"
            />
            <input
              type="text"
              maxLength={60}
              value={classLabel}
              onChange={(e) => setClassLabel(e.target.value)}
              placeholder="Nama Kelas / Sesi"
              className="rounded-lg border border-stone-200 px-3 py-2 text-xs"
            />
            <input
              type="number"
              value={ratePerSession}
              onChange={(e) => setRatePerSession(e.target.value)}
              placeholder="Honor / Sesi (Rp)"
              className="rounded-lg border border-stone-200 px-3 py-2 font-mono text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              + Catat Sesi Mengajar
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2">
            {honorSummary.byTutor.map((h) => {
              const totalHonor = new Decimal(h.unpaidHonor).plus(new Decimal(h.paidHonor)).toFixed(4);
              return (
                <div key={h.tutorName} className="rounded-xl border border-stone-200 bg-white p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                    <Users className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
                    {h.tutorName}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-stone-500">Total Sesi</div>
                      <div className="font-mono font-bold tabular-nums">{h.sessionCount}</div>
                    </div>
                    <div>
                      <div className="text-stone-500">Total Honor</div>
                      <div className="font-mono font-bold tabular-nums text-stone-900">
                        {formatRupiah(totalHonor)}
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-500">Belum Dibayar</div>
                      <div className="font-mono font-bold tabular-nums text-amber-700">
                        {formatRupiah(h.unpaidHonor)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ModalShell
        open={Boolean(payBill)}
        onClose={() => {
          setPayError(null);
          setPayBill(null);
        }}
        headerId="academy-pay-modal"
        title={`Catat Pembayaran SPP — ${payBill?.memberName ?? ''}`}
        subtitle="Isian seragam untuk bayar lebih awal maupun lewat jatuh tempo. Denda bersifat opsional."
        maxWidthClass="max-w-md"
        error={payError}
        onDismissError={() => setPayError(null)}
      >
        {payBill && (
          <form onSubmit={handleConfirmPayBilling} className="space-y-3.5">
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs space-y-1">
              <div className="font-semibold text-stone-900">
                {payBill.programName} · {formatMonthIndo(payBill.periodLabel)}
              </div>
              <div className="text-stone-600">
                Jatuh Tempo: <strong>{formatDateIndo(payBill.dueDate)}</strong>
              </div>
              <div className="text-stone-600">
                Tagihan Pokok: <strong className="font-mono text-stone-900">{formatRupiah(payBill.amount)}</strong>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Tanggal Bayar</label>
              <input
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={applyLateFee}
                onChange={(e) => setApplyLateFee(e.target.checked)}
                className="rounded border-stone-300 text-emerald-600"
              />
              Tambahkan Denda Keterlambatan (Opsional)
            </label>
            {applyLateFee && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Nominal Denda (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={lateFeeAmount}
                  onChange={(e) => setLateFeeAmount(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayBill(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Simpan Pembayaran
              </button>
            </div>
          </form>
        )}
      </ModalShell>
    </div>
  );
}

export function ManufakturKecilModule({ section = 'work-orders' }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps } = useApp();
  const orders = activeWorkspace.verticalOps?.manufacturingOrders ?? [];
  const [showAdd, setShowAdd] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [productName, setProductName] = useState('');
  const [customerOrBatch, setCustomerOrBatch] = useState('Batch Produksi Reguler');
  const [qty, setQty] = useState('20');
  const [materialCost, setMaterialCost] = useState('1200000');
  const [laborCost, setLaborCost] = useState('600000');
  const [overheadCost, setOverheadCost] = useState('200000');

  const filteredSpk = useMemo(() => {
    if (section === 'history') return orders.filter((o) => o.status === 'COMPLETED');
    return orders.filter((o) => o.status !== 'COMPLETED');
  }, [orders, section]);

  const liveHpp = useMemo(
    () =>
      calculateManufacturingHpp({
        targetQty: Math.max(1, Number(qty) || 1),
        rawMaterials: [{ name: 'Bahan Baku', qty: 1, unit: 'paket', unitCost: materialCost || '0' }],
        laborCost: laborCost || '0',
        overheadCost: overheadCost || '0',
      }),
    [laborCost, materialCost, overheadCost, qty]
  );

  const handleAddSpk = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (productName.trim().length < 2) {
      setFormError('Nama produk jadi minimal 2 karakter.');
      return;
    }
    const newSpk: ManufacturingWorkOrder = {
      id: `spk-${Date.now()}`,
      code: `SPK-${String(orders.length + 1).padStart(3, '0')}`,
      productName: productName.trim(),
      customerOrBatch: customerOrBatch.trim() || 'Stok Toko',
      targetQty: Math.max(1, Number(qty) || 1),
      unit: 'pcs',
      rawMaterialsUsed: [
        {
          name: 'Total Bahan Baku (Kain / Kayu / Aksesoris)',
          qty: 1,
          unit: 'batch',
          unitCost: new Decimal(materialCost || '0').toFixed(4),
        },
      ],
      laborCost: new Decimal(laborCost || '0').toFixed(4),
      overheadCost: new Decimal(overheadCost || '0').toFixed(4),
      totalHpp: liveHpp.totalHpp,
      hppPerUnit: liveHpp.hppPerUnit,
      sellingPricePerUnit: liveHpp.recommendedSellingPrice35Pct,
      status: 'CUTTING_PROCESS',
      dueDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    };
    updateVerticalOps((prev) => ({
      ...prev,
      manufacturingOrders: [newSpk, ...(prev.manufacturingOrders ?? [])],
    }));
    setShowAdd(false);
    setProductName('');
  };

  const advanceSpk = (spk: ManufacturingWorkOrder) => {
    const order: ManufacturingWorkOrder['status'][] = [
      'PLANNING',
      'CUTTING_PROCESS',
      'FINISHING_QC',
      'COMPLETED',
    ];
    const next = order[Math.min(order.length - 1, order.indexOf(spk.status) + 1)];
    updateVerticalOps((prev) => ({
      ...prev,
      manufacturingOrders: (prev.manufacturingOrders ?? []).map((w) =>
        w.id === spk.id ? { ...w, status: next } : w
      ),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-stone-900">
            {section === 'history'
              ? `Riwayat Produksi Selesai (${filteredSpk.length})`
              : `Perintah Kerja Produksi Aktif (${filteredSpk.length})`}
          </h2>
          <p className="text-xs text-stone-500">
            {section === 'history'
              ? 'Daftar produksi yang sudah rampung beserta modal per satuan.'
              : 'Pantau pengerjaan produksi dan hitung modal per unit otomatis.'}
          </p>
        </div>
        {section !== 'history' && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setShowAdd(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Buat Perintah Kerja
          </button>
        )}
      </div>

      <div className="space-y-3">
        {filteredSpk.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-8 text-center text-xs text-stone-500">
            Belum ada data produksi di bagian ini.
          </div>
        ) : (
          filteredSpk.map((spk) => (
            <div key={spk.id} className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-stone-900">{spk.code}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        spk.status === 'COMPLETED'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {spk.status === 'COMPLETED'
                        ? 'Selesai Produksi'
                        : formatVerticalStatusLabel(spk.status)}
                    </span>
                    <span className="text-xs text-stone-600">
                      Target selesai: <strong>{formatDateIndo(spk.dueDate)}</strong>
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-stone-900">
                    {spk.productName} ({spk.targetQty} {spk.unit})
                  </div>
                  <div className="mt-0.5 text-xs text-stone-500">{spk.customerOrBatch}</div>
                  <div className="mt-1 text-xs text-stone-600">
                    Total Biaya:{' '}
                    <strong className="font-mono tabular-nums">{formatRupiah(spk.totalHpp)}</strong> · Modal /{' '}
                    {spk.unit}:{' '}
                    <strong className="font-mono tabular-nums text-emerald-700">
                      {formatRupiah(spk.hppPerUnit)}
                    </strong>
                  </div>
                </div>
                {spk.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    onClick={() => advanceSpk(spk)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Lanjut Tahap
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <ModalShell
        open={showAdd}
        onClose={() => {
          setFormError(null);
          setShowAdd(false);
        }}
        headerId="manufaktur-add-modal"
        title="Buat Perintah Kerja Produksi"
        maxWidthClass="max-w-md"
        error={formError}
        onDismissError={() => setFormError(null)}
      >
        <form onSubmit={handleAddSpk} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Produk Jadi</label>
            <input
              type="text"
              required
              maxLength={80}
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="Contoh: Kemeja Linen / Meja Jati"
              className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
            />
            <FieldCharCounter value={productName} min={2} max={80} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Pemesan / Batch</label>
            <input
              type="text"
              maxLength={60}
              value={customerOrBatch}
              onChange={(e) => setCustomerOrBatch(e.target.value)}
              className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Target Jumlah (pcs)</label>
              <input
                type="number"
                min="1"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Biaya Bahan Baku (Rp)</label>
              <input
                type="number"
                value={materialCost}
                onChange={(e) => setMaterialCost(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Upah Jahit/Tukang (Rp)</label>
              <input
                type="number"
                value={laborCost}
                onChange={(e) => setLaborCost(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Biaya Listrik/Tambahan (Rp)</label>
              <input
                type="number"
                value={overheadCost}
                onChange={(e) => setOverheadCost(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-emerald-800">Total Modal Produksi</span>
              <strong className="font-mono tabular-nums text-emerald-900">
                {formatRupiah(liveHpp.totalHpp)}
              </strong>
            </div>
            <div className="mt-1 flex justify-between font-bold text-emerald-900">
              <span>Modal per Satuan</span>
              <span className="font-mono tabular-nums">{formatRupiah(liveHpp.hppPerUnit)}</span>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Simpan Produksi
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}

export function GeneralVerticalOpsModule({ section }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps, regionalTaxRegistry } = useApp();
  const tenant = activeWorkspace.tenant;
  const vertical = tenant.vertical;
  const ops = activeWorkspace.verticalOps ?? {};
  const regionalTaxInfo = resolveEffectiveRegionalTax(
    vertical,
    tenant.settings.regionalTax,
    regionalTaxRegistry
  );

  // Shared quick-add modal state for all 5 general operational verticals
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [fName, setFName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fPrimary, setFPrimary] = useState('');
  const [fSecondary, setFSecondary] = useState('');
  const [fDate, setFDate] = useState(addDaysIsoDate(getTodayIsoDate(), 1));
  const [fTime, setFTime] = useState('10:00');
  const [fAmount, setFAmount] = useState('50000');
  const [fDp, setFDp] = useState('0');
  const [fStaff, setFStaff] = useState('');

  const resetQuickForm = (defaultAmount = '50000') => {
    setFName('');
    setFPhone('');
    setFPrimary('');
    setFSecondary('');
    setFDate(addDaysIsoDate(getTodayIsoDate(), 1));
    setFTime('10:00');
    setFAmount(defaultAmount);
    setFDp('0');
    setFStaff('');
  };

  // CUCI_KENDARAAN
  if (vertical === 'CUCI_KENDARAAN') {
    const orders = ops.vehicleWashOrders ?? [];
    const commissionSummary = aggregateStaffCommissions(
      orders.map((o) => ({ staffName: o.washerName, commissionAmount: o.washerCommissionAmount }))
    );

    const advanceWash = (o: VehicleWashOrder) => {
      const flow: VehicleWashOrder['status'][] = ['ANTRI', 'DICUCI', 'FINISHING', 'SELESAI'];
      const next = flow[Math.min(flow.length - 1, flow.indexOf(o.status) + 1)];
      updateVerticalOps(
        (prev) => ({
          ...prev,
          vehicleWashOrders: (prev.vehicleWashOrders ?? []).map((x) =>
            x.id === o.id
              ? { ...x, status: next, paymentStatus: next === 'SELESAI' ? 'PAID' : x.paymentStatus }
              : x
          ),
        }),
        next === 'SELESAI'
          ? { grossAmount: o.price, description: `Cuci ${o.plateNumber} (${o.serviceName})` }
          : undefined
      );
    };

    const handleAddWash = (e: React.FormEvent) => {
      e.preventDefault();
      if (!fPrimary.trim() || !fName.trim()) return;
      const priceDec = new Decimal(fAmount || '50000');
      const newOrder: VehicleWashOrder = {
        id: `wsh-${Date.now()}`,
        queueNumber: `CW-${String(orders.length + 1).padStart(3, '0')}`,
        plateNumber: fPrimary.trim().toUpperCase(),
        vehicleType: fSecondary === 'MOTOR' ? 'MOTOR' : 'MOBIL_KECIL',
        customerName: fName.trim(),
        customerPhone: fPhone.trim() || '0812-0000-0000',
        serviceName: fSecondary === 'MOTOR' ? 'Cuci Motor Salju' : 'Cuci Mobil Komplit + Vakum',
        washerName: fStaff.trim() || 'Petugas Utama',
        washerCommissionRate: '0.20',
        washerCommissionAmount: priceDec.times('0.2').toFixed(4),
        price: priceDec.toFixed(4),
        status: 'ANTRI',
        paymentStatus: 'UNPAID',
        createdAt: new Date().toISOString(),
      };
      updateVerticalOps((prev) => ({
        ...prev,
        vehicleWashOrders: [newOrder, ...(prev.vehicleWashOrders ?? [])],
      }));
      setShowQuickAdd(false);
    };

    const washSection = section === 'commission' || section === 'history' ? section : 'queue';
    const washList =
      washSection === 'history'
        ? orders.filter((o) => o.status === 'SELESAI')
        : orders.filter((o) => o.status !== 'SELESAI');

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              {washSection === 'commission'
                ? 'Rekap Komisi Petugas Cuci'
                : washSection === 'history'
                ? `Riwayat Cuci Selesai (${washList.length})`
                : `Antrean Cuci Aktif (${washList.length})`}
            </h2>
            <p className="text-xs text-stone-500">
              {washSection === 'commission'
                ? 'Ringkasan komisi tiap petugas berdasarkan kendaraan yang ditangani.'
                : washSection === 'history'
                ? 'Daftar kendaraan yang sudah selesai dicuci dan lunas.'
                : 'Catat kendaraan masuk dan perbarui tahap pencucian.'}
            </p>
          </div>
          {washSection === 'queue' && (
            <button
              type="button"
              data-testid="ops-add-wash-btn"
              onClick={() => {
                resetQuickForm('55000');
                setFSecondary('MOBIL_KECIL');
                setShowQuickAdd(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              <span>Catat Antrean Cuci</span>
            </button>
          )}
        </div>

        {washSection === 'commission' ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {commissionSummary.length === 0 ? (
              <div className="col-span-full rounded-xl border border-stone-200 bg-white p-8 text-center text-xs text-stone-500">
                Belum ada catatan komisi petugas cuci.
              </div>
            ) : (
              commissionSummary.map((c) => (
                <div key={c.staffName} className="rounded-xl border border-stone-200 bg-white p-4">
                  <div className="text-xs text-stone-500">Komisi Petugas Cuci</div>
                  <div className="mt-0.5 text-sm font-bold text-stone-900">{c.staffName}</div>
                  <div className="mt-1 font-mono text-sm font-bold tabular-nums text-emerald-700">
                    {formatRupiah(c.totalCommission)} ({c.jobCount} kendaraan)
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
          {washList.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">Belum ada data antrean di bagian ini.</div>
          ) : (
          washList.map((o) => {
            const waMessage = buildGenericBookingWaMessage({
              businessName: tenant.name,
              customerName: o.customerName,
              bookingRef: o.plateNumber,
              summaryLine: `Kendaraan ${o.plateNumber} (${o.serviceName}) sudah bersih dan siap diambil.`,
              totalAmount: o.price,
            });
            return (
              <div key={o.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-stone-900">{o.plateNumber}</span>
                    <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                      {formatVerticalStatusLabel(o.vehicleType)}
                    </span>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {formatVerticalStatusLabel(o.status)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-stone-600">
                    {o.customerName} · {o.serviceName} · Petugas: <strong>{o.washerName}</strong>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold tabular-nums">{formatRupiah(o.price)}</span>
                  {o.status !== 'SELESAI' && (
                    <button
                      type="button"
                      onClick={() => advanceWash(o)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Lanjut Status
                    </button>
                  )}
                  <UnifiedWaActionButton
                    customerPhone={o.customerPhone}
                    customerName={o.customerName}
                    message={waMessage}
                    modalTitle={`Kirim Info Selesai - ${o.plateNumber}`}
                    documentType="ORDER"
                    referenceNo={o.plateNumber}
                    label="WA Selesai"
                    variant="emerald"
                  />
                </div>
              </div>
            );
          })
          )}
        </div>
        )}

        <ModalShell
          open={showQuickAdd}
          onClose={() => setShowQuickAdd(false)}
          headerId="ops-modal-wash-title"
          title="Catat Antrean Cuci Kendaraan"
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleAddWash} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Plat Nomor</label>
                <input
                  type="text"
                  required
                  value={fPrimary}
                  onChange={(e) => setFPrimary(e.target.value)}
                  placeholder="B 1234 XYZ"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Jenis</label>
                <select
                  value={fSecondary}
                  onChange={(e) => setFSecondary(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="MOBIL_REGULER">Mobil</option>
                  <option value="MOTOR">Motor</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Pelanggan</label>
                <input
                  type="text"
                  required
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">No. WhatsApp</label>
                <input
                  type="text"
                  value={fPhone}
                  onChange={(e) => setFPhone(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Petugas Cuci</label>
                <input
                  type="text"
                  value={fStaff}
                  onChange={(e) => setFStaff(e.target.value)}
                  placeholder="Nama petugas"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Tarif Cuci (Rp)</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={fAmount}
                  onChange={(e) => setFAmount(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowQuickAdd(false)} className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700">
                Batal
              </button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                Simpan Antrean
              </button>
            </div>
          </form>
        </ModalShell>
      </div>
    );
  }

  // BAKERY_CATERING
  if (vertical === 'BAKERY_CATERING') {
    const orders = ops.bakeryPreOrders ?? [];
    const advanceBakery = (o: BakeryPreOrder) => {
      const flow: BakeryPreOrder['status'][] = ['PO_MASUK', 'PRODUKSI', 'SIAP_KIRIM', 'SELESAI'];
      const next = flow[Math.min(flow.length - 1, flow.indexOf(o.status) + 1)];
      const remaining = o.remainingAmount;
      updateVerticalOps(
        (prev) => ({
          ...prev,
          bakeryPreOrders: (prev.bakeryPreOrders ?? []).map((x) =>
            x.id === o.id
              ? {
                  ...x,
                  status: next,
                  remainingAmount: next === 'SELESAI' ? '0.0000' : x.remainingAmount,
                }
              : x
          ),
        }),
        next === 'SELESAI' && Number(remaining) > 0
          ? { grossAmount: remaining, description: `Pelunasan Pre-Order ${o.poCode} (${o.customerName})` }
          : undefined
      );
    };

    const handleAddBakeryPo = (e: React.FormEvent) => {
      e.preventDefault();
      if (!fName.trim() || !fPrimary.trim()) return;
      const total = new Decimal(fAmount || '0');
      const dp = Decimal.min(total, new Decimal(fDp || '0'));
      const rem = Decimal.max(0, total.minus(dp));
      const newPo: BakeryPreOrder = {
        id: `bpo-${Date.now()}`,
        poCode: `PO-${String(orders.length + 1).padStart(3, '0')}`,
        customerName: fName.trim(),
        customerPhone: fPhone.trim() || '0812-0000-0000',
        orderCategory: 'CATERING_BOX',
        itemDescription: fPrimary.trim(),
        qty: Math.max(1, Number(fSecondary) || 1),
        unit: 'box',
        deliveryDate: fDate,
        deliveryTime: fTime,
        totalAmount: total.toFixed(4),
        dpAmount: dp.toFixed(4),
        remainingAmount: rem.toFixed(4),
        status: 'PO_MASUK',
        createdAt: new Date().toISOString(),
      };
      updateVerticalOps(
        (prev) => ({
          ...prev,
          bakeryPreOrders: [newPo, ...(prev.bakeryPreOrders ?? [])],
        }),
        dp.gt(0)
          ? { grossAmount: dp.toFixed(4), description: `DP Pre-Order ${newPo.poCode} (${newPo.customerName})` }
          : undefined
      );
      setShowQuickAdd(false);
    };

    const bakerySection =
      section === 'production' || section === 'history' ? section : 'orders';
    const bakeryList =
      bakerySection === 'history'
        ? orders.filter((o) => o.status === 'SELESAI')
        : bakerySection === 'production'
        ? orders.filter((o) => o.status === 'PRODUKSI' || o.status === 'SIAP_KIRIM')
        : orders.filter((o) => o.status === 'PO_MASUK');

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              {bakerySection === 'production'
                ? `Dapur & Siap Kirim (${bakeryList.length})`
                : bakerySection === 'history'
                ? `Riwayat Pesanan Selesai (${bakeryList.length})`
                : `Pesanan Masuk & DP (${bakeryList.length})`}
            </h2>
            <p className="text-xs text-stone-500">
              {bakerySection === 'production'
                ? 'Pantau pesanan yang sedang dimasak atau siap dikirim ke pemesan.'
                : bakerySection === 'history'
                ? 'Daftar pesanan kue dan catering yang sudah selesai dan lunas.'
                : 'Catat pesanan baru beserta uang muka (opsional) dan jadwal kirim.'}
            </p>
          </div>
          {bakerySection === 'orders' && (
            <button
              type="button"
              data-testid="ops-add-bakery-btn"
              onClick={() => {
                resetQuickForm('450000');
                setFSecondary('20');
                setFDp('0');
                setShowQuickAdd(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              <span>Catat Pesanan Baru</span>
            </button>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
          {bakeryList.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">Belum ada pesanan di bagian ini.</div>
          ) : (
          bakeryList.map((o) => {
            const deliveryReadable = formatDateIndo(o.deliveryDate);
            const countdown = o.status !== 'SELESAI' ? computeDueCountdown(o.deliveryDate) : null;
            const waMessage = buildGenericBookingWaMessage({
              businessName: tenant.name,
              customerName: o.customerName,
              bookingRef: o.poCode,
              summaryLine: `${o.itemDescription} (${o.qty} ${o.unit}) · Jadwal kirim ${deliveryReadable} jam ${o.deliveryTime}.`,
              totalAmount: o.totalAmount,
            });
            return (
              <div key={o.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-stone-900">{o.poCode}</span>
                    <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                      {formatVerticalStatusLabel(o.orderCategory)}
                    </span>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {formatVerticalStatusLabel(o.status)}
                    </span>
                    {countdown && countdown.status !== 'UNKNOWN' && (
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                          countdown.tone === 'rose'
                            ? 'bg-rose-50 text-rose-700'
                            : countdown.tone === 'amber'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-stone-100 text-stone-700'
                        }`}
                      >
                        <CalendarClock className="h-3 w-3" strokeWidth={1.75} />
                        {countdown.label}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-bold text-stone-900">
                    {o.customerName} · {o.itemDescription} ({o.qty} {o.unit})
                  </div>
                  <div className="text-xs text-stone-600">
                    Kirim: <strong>{deliveryReadable}, {o.deliveryTime}</strong> · DP:{' '}
                    <span className="font-mono tabular-nums">{formatRupiah(o.dpAmount)}</span> · Sisa:{' '}
                    <strong className="font-mono tabular-nums text-amber-700">
                      {formatRupiah(o.remainingAmount)}
                    </strong>
                  </div>
                  {o.greetingCardNote && (
                    <div className="mt-1 text-xs italic text-stone-500">
                      Kartu ucapan: &ldquo;{o.greetingCardNote}&rdquo;
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {o.status !== 'SELESAI' && (
                    <button
                      type="button"
                      onClick={() => advanceBakery(o)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Lanjut Tahap
                    </button>
                  )}
                  <UnifiedWaActionButton
                    customerPhone={o.customerPhone}
                    customerName={o.customerName}
                    message={waMessage}
                    modalTitle={`Kirim Info Pre-Order - ${o.poCode}`}
                    documentType="ORDER"
                    referenceNo={o.poCode}
                    label="WA Pemesan"
                    variant="emerald"
                  />
                </div>
              </div>
            );
          })
          )}
        </div>

        <ModalShell
          open={showQuickAdd}
          onClose={() => setShowQuickAdd(false)}
          headerId="ops-modal-bakery-title"
          title="Catat Pre-Order Bakery / Catering"
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleAddBakeryPo} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Pemesan</label>
                <input type="text" required value={fName} onChange={(e) => setFName(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">No. WhatsApp</label>
                <input type="text" value={fPhone} onChange={(e) => setFPhone(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-semibold text-stone-700">Menu / Pesanan</label>
                <input type="text" required value={fPrimary} onChange={(e) => setFPrimary(e.target.value)} placeholder="Nasi Box Ayam Bakar" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Qty</label>
                <input type="number" min="1" value={fSecondary} onChange={(e) => setFSecondary(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Tanggal Kirim</label>
                <input type="date" required value={fDate} onChange={(e) => setFDate(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Jam Kirim</label>
                <input type="time" value={fTime} onChange={(e) => setFTime(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Total Pesanan (Rp)</label>
                <input type="number" min="0" required value={fAmount} onChange={(e) => setFAmount(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">DP Masuk (Rp)</label>
                <input type="number" min="0" value={fDp} onChange={(e) => setFDp(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm tabular-nums" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowQuickAdd(false)} className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700">Batal</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Simpan Pre-Order</button>
            </div>
          </form>
        </ModalShell>
      </div>
    );
  }

  // PET_SHOP
  if (vertical === 'PET_SHOP') {
    return <PetShopOpsPanel section={section} />;
  }

  // TOKO_BANGUNAN
  if (vertical === 'TOKO_BANGUNAN') {
    const deliveries = ops.buildingDeliveries ?? [];
    const advanceDelivery = (d: BuildingDeliveryOrder) => {
      const flow: BuildingDeliveryOrder['status'][] = ['MUAT_BARANG', 'DIKIRIM', 'DITERIMA_PROYEK'];
      const next = flow[Math.min(flow.length - 1, flow.indexOf(d.status) + 1)];
      updateVerticalOps((prev) => ({
        ...prev,
        buildingDeliveries: (prev.buildingDeliveries ?? []).map((x) =>
          x.id === d.id ? { ...x, status: next } : x
        ),
      }));
    };

    const handleAddDelivery = (e: React.FormEvent) => {
      e.preventDefault();
      if (!fName.trim() || !fPrimary.trim()) return;
      const newDo: BuildingDeliveryOrder = {
        id: `bdo-${Date.now()}`,
        doNumber: `SJ-${String(deliveries.length + 1).padStart(3, '0')}`,
        customerOrContractor: fName.trim(),
        customerPhone: '0812-0000-0000',
        projectAddress: fSecondary.trim() || 'Lokasi proyek pelanggan',
        itemsSummary: fPrimary.trim(),
        driverName: fStaff.trim() || 'Sopir Armada',
        truckPlate: fPhone.trim().toUpperCase() || 'B 9012 TB',
        totalValue: new Decimal(fAmount || '0').toFixed(4),
        paymentTerm: 'TEMPO_PROYEK',
        status: 'MUAT_BARANG',
        createdAt: new Date().toISOString(),
      };
      updateVerticalOps((prev) => ({
        ...prev,
        buildingDeliveries: [newDo, ...(prev.buildingDeliveries ?? [])],
      }));
      setShowQuickAdd(false);
    };

    const deliverySection = section === 'history' ? 'history' : 'deliveries';
    const deliveryList =
      deliverySection === 'history'
        ? deliveries.filter((d) => d.status === 'DITERIMA_PROYEK')
        : deliveries.filter((d) => d.status !== 'DITERIMA_PROYEK');

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              {deliverySection === 'history'
                ? `Riwayat Pengiriman Diterima (${deliveryList.length})`
                : `Surat Jalan Aktif (${deliveryList.length})`}
            </h2>
            <p className="text-xs text-stone-500">
              {deliverySection === 'history'
                ? 'Arsip surat jalan material yang sudah tiba di lokasi proyek.'
                : 'Buat surat jalan pengiriman material dan pantau status armada.'}
            </p>
          </div>
          {deliverySection === 'deliveries' && (
            <button
              type="button"
              data-testid="ops-add-delivery-btn"
              onClick={() => {
                resetQuickForm('2500000');
                setShowQuickAdd(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              <span>Buat Surat Jalan</span>
            </button>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
          {deliveryList.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">Belum ada surat jalan di bagian ini.</div>
          ) : (
          deliveryList.map((d) => (
            <div key={d.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Truck className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
                  <span className="font-mono text-xs font-bold text-stone-900">{d.doNumber}</span>
                  <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                    {d.paymentTerm === 'TEMPO_PROYEK' ? 'Tempo Proyek' : 'Tunai'}
                  </span>
                  <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    {formatVerticalStatusLabel(d.status)}
                  </span>
                </div>
                <div className="mt-1 text-sm font-bold text-stone-900">{d.customerOrContractor}</div>
                <div className="text-xs text-stone-600">
                  Lokasi: {d.projectAddress} · Sopir: {d.driverName} ({d.truckPlate})
                </div>
                <div className="mt-0.5 text-xs text-stone-500">Material: {d.itemsSummary}</div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-bold tabular-nums">{formatRupiah(d.totalValue)}</span>
                {d.status !== 'DITERIMA_PROYEK' && (
                  <button
                    type="button"
                    onClick={() => advanceDelivery(d)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Update Pengiriman
                  </button>
                )}
              </div>
            </div>
          ))
          )}
        </div>

        <ModalShell
          open={showQuickAdd}
          onClose={() => setShowQuickAdd(false)}
          headerId="ops-modal-building-title"
          title="Buat Surat Jalan Material"
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleAddDelivery} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Pemborong / Proyek</label>
              <input type="text" required value={fName} onChange={(e) => setFName(e.target.value)} placeholder="CV Karya Mandiri" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Alamat Pengiriman</label>
              <input type="text" value={fSecondary} onChange={(e) => setFSecondary(e.target.value)} placeholder="Jl. Merdeka No. 12" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Ringkasan Material</label>
              <input type="text" required value={fPrimary} onChange={(e) => setFPrimary(e.target.value)} placeholder="50 sak semen + 1 truk pasir" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Sopir</label>
                <input type="text" value={fStaff} onChange={(e) => setFStaff(e.target.value)} placeholder="Pak Budi" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Plat Truk</label>
                <input type="text" value={fPhone} onChange={(e) => setFPhone(e.target.value)} placeholder="B 9012 TB" className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm uppercase" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Nilai (Rp)</label>
                <input type="number" min="0" value={fAmount} onChange={(e) => setFAmount(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm tabular-nums" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowQuickAdd(false)} className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700">Batal</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Simpan Surat Jalan</button>
            </div>
          </form>
        </ModalShell>
      </div>
    );
  }

  // BARBERSHOP / SALON_KECANTIKAN / SPA_WELLNESS / BARBERSHOP_SALON
  const appointments = ops.beautyAppointments ?? [];
  const staffSummary = aggregateStaffCommissions(
    appointments.map((a) => ({ staffName: a.staffName, commissionAmount: a.staffCommissionAmount }))
  );

  const staffRoleLabel =
    vertical === 'SPA_WELLNESS'
      ? 'Terapis'
      : vertical === 'SALON_KECANTIKAN'
      ? 'Stylist'
      : 'Kapster';

  const advanceAppointment = (a: BeautySpaAppointment) => {
    const flow: BeautySpaAppointment['status'][] = ['TERJADWAL', 'BERLANGSUNG', 'SELESAI'];
    const next = flow[Math.min(flow.length - 1, flow.indexOf(a.status) + 1)];
    updateVerticalOps(
      (prev) => ({
        ...prev,
        beautyAppointments: (prev.beautyAppointments ?? []).map((x) =>
          x.id === a.id
            ? { ...x, status: next, paymentStatus: next === 'SELESAI' ? 'PAID' : x.paymentStatus }
            : x
        ),
      }),
      next === 'SELESAI'
        ? { grossAmount: a.price, description: `Layanan ${a.treatmentName} (${a.customerName})` }
        : undefined
    );
  };

  const handleAddAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fName.trim() || !fPrimary.trim()) return;
    const priceDec = new Decimal(fAmount || '75000');
    const newAppt: BeautySpaAppointment = {
      id: `apt-${Date.now()}`,
      bookingCode: `BK-${String(appointments.length + 1).padStart(3, '0')}`,
      customerName: fName.trim(),
      customerPhone: fPhone.trim() || '0812-0000-0000',
      treatmentName: fPrimary.trim(),
      staffName: fStaff.trim() || `${staffRoleLabel} Utama`,
      roomOrChair: 'Kursi 1',
      staffCommissionRate: '0.25',
      staffCommissionAmount: priceDec.times('0.25').toFixed(4),
      scheduleTime: fTime,
      durationMinutes: Math.max(15, Number(fSecondary) || 45),
      price: priceDec.toFixed(4),
      status: 'TERJADWAL',
      paymentStatus: 'UNPAID',
    };
    updateVerticalOps((prev) => ({
      ...prev,
      beautyAppointments: [newAppt, ...(prev.beautyAppointments ?? [])],
    }));
    setShowQuickAdd(false);
  };

  const beautySection = section === 'commission' || section === 'history' ? section : 'queue';
  const beautyList =
    beautySection === 'history'
      ? appointments.filter((a) => a.status === 'SELESAI')
      : appointments.filter((a) => a.status !== 'SELESAI');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-stone-900">
            {beautySection === 'commission'
              ? `Rekap Komisi ${staffRoleLabel}`
              : beautySection === 'history'
              ? `Riwayat Layanan Selesai (${beautyList.length})`
              : `Jadwal & Antrean Aktif (${beautyList.length})`}
          </h2>
          <p className="text-xs text-stone-500">
            {beautySection === 'commission'
              ? `Ringkasan komisi tiap ${staffRoleLabel.toLowerCase()} dari layanan yang ditangani.`
              : beautySection === 'history'
              ? 'Arsip layanan pelanggan yang sudah selesai dan lunas.'
              : 'Catat jadwal pelanggan dan ubah status saat layanan dimulai.'}
          </p>
        </div>
        {beautySection === 'queue' && (
          <button
            type="button"
            data-testid="ops-add-appointment-btn"
            onClick={() => {
              resetQuickForm('85000');
              setFSecondary('45');
              setShowQuickAdd(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>Buat Jadwal / Antrean</span>
          </button>
        )}
      </div>

      {vertical === 'SPA_WELLNESS' && regionalTaxInfo.applies && beautySection === 'queue' && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
          <strong>Pajak Daerah ({regionalTaxInfo.regionName}):</strong>{' '}
          {regionalTaxInfo.taxLabel} ({regionalTaxInfo.ratePercentLabel}).
        </div>
      )}

      {beautySection === 'commission' ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {staffSummary.length === 0 ? (
            <div className="col-span-full rounded-xl border border-stone-200 bg-white p-8 text-center text-xs text-stone-500">
              Belum ada rekap komisi {staffRoleLabel.toLowerCase()}.
            </div>
          ) : (
            staffSummary.map((s) => (
              <div key={s.staffName} className="rounded-xl border border-stone-200 bg-white p-4">
                <div className="text-xs text-stone-500">Komisi {staffRoleLabel}</div>
                <div className="mt-0.5 text-sm font-bold text-stone-900">{s.staffName}</div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-emerald-700">
                  {formatRupiah(s.totalCommission)} ({s.jobCount} layanan)
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
        {beautyList.length === 0 ? (
          <div className="p-6 text-center text-sm text-stone-500">
            <ClipboardCheck className="mx-auto mb-2 h-6 w-6 text-stone-400" strokeWidth={1.75} />
            Belum ada data di bagian ini.
          </div>
        ) : (
          beautyList.map((a) => {
            const waMessage = buildGenericBookingWaMessage({
              businessName: tenant.name,
              customerName: a.customerName,
              bookingRef: a.treatmentName,
              summaryLine: `Jadwal perawatan pukul ${a.scheduleTime} (${a.durationMinutes} menit) bersama ${a.staffName}.`,
              totalAmount: a.price,
            });
            return (
              <div key={a.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-stone-900">{a.scheduleTime}</span>
                    <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                      {a.durationMinutes} menit
                    </span>
                    {a.roomOrChair && (
                      <span className="text-xs text-stone-500">{a.roomOrChair}</span>
                    )}
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {formatVerticalStatusLabel(a.status)}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-stone-900">
                    {a.customerName} · {a.treatmentName}
                  </div>
                  <div className="text-xs text-stone-600">
                    {staffRoleLabel}: <strong>{a.staffName}</strong> · Komisi:{' '}
                    <span className="font-mono tabular-nums">{formatRupiah(a.staffCommissionAmount)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold tabular-nums">{formatRupiah(a.price)}</span>
                  {a.status !== 'SELESAI' && (
                    <button
                      type="button"
                      onClick={() => advanceAppointment(a)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      {a.status === 'TERJADWAL' ? 'Mulai Layanan' : 'Selesai & Catat Kas'}
                    </button>
                  )}
                  <UnifiedWaActionButton
                    customerPhone={a.customerPhone}
                    customerName={a.customerName}
                    message={waMessage}
                    modalTitle={`Kirim Info Jadwal - ${a.customerName}`}
                    documentType="ORDER"
                    referenceNo={a.id}
                    label="WA"
                    variant="outline"
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
      )}

      <ModalShell
        open={showQuickAdd}
        onClose={() => setShowQuickAdd(false)}
        headerId="ops-modal-beauty-title"
        title={`Buat Jadwal / Antrean ${staffRoleLabel}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAddAppointment} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Pelanggan</label>
              <input type="text" required value={fName} onChange={(e) => setFName(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">No. WhatsApp</label>
              <input type="text" value={fPhone} onChange={(e) => setFPhone(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Jenis Layanan / Treatment</label>
            <input type="text" required value={fPrimary} onChange={(e) => setFPrimary(e.target.value)} placeholder="Potong Rambut + Cuci / Body Massage" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Jam</label>
              <input type="time" value={fTime} onChange={(e) => setFTime(e.target.value)} className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Durasi (mnt)</label>
              <input type="number" min="15" value={fSecondary} onChange={(e) => setFSecondary(e.target.value)} className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Tarif (Rp)</label>
              <input type="number" min="0" value={fAmount} onChange={(e) => setFAmount(e.target.value)} className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono text-sm tabular-nums" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Nama {staffRoleLabel}</label>
            <input type="text" value={fStaff} onChange={(e) => setFStaff(e.target.value)} placeholder={`Nama ${staffRoleLabel.toLowerCase()}`} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowQuickAdd(false)} className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700">Batal</button>
            <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Simpan Jadwal</button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}

function PetShopOpsPanel({ section }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps } = useApp();
  const tenant = activeWorkspace.tenant;
  const petOrders = activeWorkspace.verticalOps?.petAppointments ?? [];
  const publicBookings = activeWorkspace.publicBookings ?? [];

  const petSection: 'grooming' | 'treatment' | 'boarding' | 'schedule' | 'history' =
    section === 'treatment' ||
    section === 'boarding' ||
    section === 'schedule' ||
    section === 'history'
      ? section
      : 'grooming';

  const petResources = useMemo(
    () =>
      buildPetShopBookingResources(
        (activeWorkspace.products ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          categoryName:
            (activeWorkspace.categories ?? []).find((c) => c.id === p.categoryId)?.name || '',
          itemType: p.itemType,
          sellingPrice: p.sellingPrice,
          unit: p.unit,
          isActive: p.isAvailable,
        }))
      ),
    [activeWorkspace.products, activeWorkspace.categories]
  );

  // Reuse the EXACT shared scheduling engine (`extractPublicBusySlots` + `hasScheduleSlotConflict`)
  const syncedBusySlots = useMemo(
    () => extractPublicBusySlots(activeWorkspace, publicBookings),
    [activeWorkspace, publicBookings]
  );

  const [scheduleDate, setScheduleDate] = useState(getTodayIsoDate());
  const [selectedScheduleResourceId, setSelectedScheduleResourceId] = useState<string>(
    () => petResources[0]?.id || 'GROOMING'
  );
  const [showModal, setShowModal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [serviceKind, setServiceKind] = useState<PetServiceOrder['serviceKind']>('GROOMING');
  const [resourceId, setResourceId] = useState<string>('');
  const [packageName, setPackageName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [petName, setPetName] = useState('');
  const [petSpecies, setPetSpecies] = useState<PetServiceOrder['petSpecies']>('KUCING');
  const [breed, setBreed] = useState('');
  const [checkInDate, setCheckInDate] = useState(getTodayIsoDate());
  const [scheduledTime, setScheduledTime] = useState('10:00');
  const [durationHours, setDurationHours] = useState(1);
  const [nights, setNights] = useState(2);
  const [cageNumber, setCageNumber] = useState('Room AC-01');
  const [unitRate, setUnitRate] = useState('95000');
  const [vaccineNote, setVaccineNote] = useState('');
  const [feedingNote, setFeedingNote] = useState('');
  const [treatmentNote, setTreatmentNote] = useState('');
  const [linkedBookingCode, setLinkedBookingCode] = useState('');

  const resourcesForKind = useMemo(() => {
    const matched = petResources.filter((r) => r.serviceKind === serviceKind);
    return matched.length > 0 ? matched : petResources;
  }, [petResources, serviceKind]);

  const openNewModal = (opts?: {
    kind?: PetServiceOrder['serviceKind'];
    presetDate?: string;
    presetTime?: string;
    presetResourceId?: string;
    fromPublicBooking?: PublicStorefrontBookingRecord;
  }) => {
    const nextKind: PetServiceOrder['serviceKind'] =
      opts?.kind ??
      (petSection === 'boarding'
        ? 'PENITIPAN_HOTEL'
        : petSection === 'treatment'
          ? 'TREATMENT'
          : 'GROOMING');
    const matchedRes =
      petResources.find((r) => r.id === opts?.presetResourceId) ??
      petResources.find((r) => r.serviceKind === nextKind) ??
      petResources[0];

    setFormError(null);
    setServiceKind(matchedRes?.serviceKind ?? nextKind);
    setResourceId(matchedRes?.id ?? nextKind);
    setPackageName(
      opts?.fromPublicBooking?.resourceLabel || matchedRes?.label || 'Grooming Sehat Lengkap'
    );
    setUnitRate(
      matchedRes ? String(Math.round(Number(matchedRes.rateAmount) || 95000)) : '95000'
    );
    setOwnerName(opts?.fromPublicBooking?.customerName || '');
    setOwnerPhone(opts?.fromPublicBooking?.customerPhoneWa || '');
    setPetName('');
    setPetSpecies('KUCING');
    setBreed('');
    setCheckInDate(opts?.fromPublicBooking?.date || opts?.presetDate || getTodayIsoDate());
    setScheduledTime(opts?.fromPublicBooking?.timeSlot || opts?.presetTime || '10:00');
    setDurationHours(opts?.fromPublicBooking?.durationHours || 1);
    setNights(2);
    setCageNumber('Room AC-01');
    setVaccineNote('');
    setFeedingNote('');
    setTreatmentNote(opts?.fromPublicBooking?.notes || '');
    setLinkedBookingCode(opts?.fromPublicBooking?.bookingCode || '');
    setShowModal(true);
  };

  const handleSelectKind = (nextKind: PetServiceOrder['serviceKind']) => {
    setServiceKind(nextKind);
    const matched = petResources.find((r) => r.serviceKind === nextKind) ?? petResources[0];
    if (matched) {
      setResourceId(matched.id);
      setPackageName(matched.label);
      setUnitRate(String(Math.round(Number(matched.rateAmount) || 95000)));
    }
    setFormError(null);
  };

  const handleSelectResource = (nextResId: string) => {
    setResourceId(nextResId);
    const matched = petResources.find((r) => r.id === nextResId);
    if (matched) {
      setServiceKind(matched.serviceKind);
      setPackageName(matched.label);
      setUnitRate(String(Math.round(Number(matched.rateAmount) || 95000)));
    }
    setFormError(null);
  };

  const advancePet = (o: PetServiceOrder) => {
    const flow: PetServiceOrder['status'][] = ['TERDAFTAR', 'PROSES', 'SIAP_JEMPUT', 'SELESAI'];
    const next = flow[Math.min(flow.length - 1, flow.indexOf(o.status) + 1)];
    updateVerticalOps(
      (prev) => ({
        ...prev,
        petAppointments: (prev.petAppointments ?? []).map((x) =>
          x.id === o.id
            ? { ...x, status: next, paymentStatus: next === 'SELESAI' ? 'PAID' : x.paymentStatus }
            : x
        ),
      }),
      next === 'SELESAI'
        ? {
            grossAmount: o.totalAmount,
            description: `Layanan ${o.serviceKind} Anabul ${o.petName} (${o.packageName})`,
          }
        : undefined
    );
  };

  const handleAddPet = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!ownerName.trim() || !petName.trim()) {
      setFormError('Nama pemilik dan nama anabul wajib diisi.');
      return;
    }

    const effectiveResourceId =
      serviceKind === 'PENITIPAN_HOTEL'
        ? resourceId || (cageNumber.trim() ? `KANDANG:${cageNumber.trim()}` : 'PENITIPAN_HOTEL')
        : resourceId || serviceKind;

    // Validate against the EXACT same synced schedule conflict engine (skip if converting an already-booked public code)
    if (serviceKind !== 'PENITIPAN_HOTEL' && !linkedBookingCode) {
      const conflict = hasScheduleSlotConflict(syncedBusySlots, {
        resourceId: effectiveResourceId,
        date: checkInDate,
        timeSlot: scheduledTime,
        durationHours,
      });
      if (conflict) {
        setFormError(
          `Slot jam ${scheduledTime} pada ${formatDateIndo(checkInDate)} sudah terisi. Pilih slot jam lainnya.`
        );
        return;
      }
    }

    const safeRate = new Decimal(Math.max(0, Number(unitRate) || 0));
    const safeNights = serviceKind === 'PENITIPAN_HOTEL' ? Math.max(1, Math.floor(nights || 1)) : 0;
    const computedTotal =
      serviceKind === 'PENITIPAN_HOTEL'
        ? safeRate.times(safeNights).toFixed(4)
        : safeRate.toFixed(4);

    const newPet: PetServiceOrder = {
      id: `pet-${Date.now()}`,
      ticketCode: `PET-${String(petOrders.length + 1).padStart(3, '0')}`,
      ownerName: ownerName.trim(),
      ownerPhone: ownerPhone.trim() || '0812-0000-0000',
      petName: petName.trim(),
      petSpecies,
      breed: breed.trim() || 'Domestik',
      serviceKind,
      packageName: packageName.trim() || 'Layanan Perawatan Hewan',
      cageNumber: serviceKind === 'PENITIPAN_HOTEL' ? cageNumber.trim() || 'Room AC-01' : undefined,
      checkInDate,
      checkOutDate:
        serviceKind === 'PENITIPAN_HOTEL' ? addDaysIsoDate(checkInDate, safeNights) : undefined,
      scheduledTime: serviceKind === 'PENITIPAN_HOTEL' ? undefined : scheduledTime,
      durationHours: serviceKind === 'PENITIPAN_HOTEL' ? undefined : durationHours,
      resourceId: effectiveResourceId,
      bookingCode: linkedBookingCode || undefined,
      nights: safeNights,
      vaccineNote: vaccineNote.trim() || undefined,
      feedingNote: feedingNote.trim() || undefined,
      treatmentNote: treatmentNote.trim() || undefined,
      totalAmount: computedTotal,
      status: 'TERDAFTAR',
      paymentStatus: 'UNPAID',
      createdAt: new Date().toISOString(),
    };

    updateVerticalOps((prev) => ({
      ...prev,
      petAppointments: [newPet, ...(prev.petAppointments ?? [])],
    }));
    setShowModal(false);
  };

  const petList = useMemo(() => {
    if (petSection === 'history') return petOrders.filter((p) => p.status === 'SELESAI');
    if (petSection === 'boarding') {
      return petOrders.filter((p) => p.serviceKind === 'PENITIPAN_HOTEL' && p.status !== 'SELESAI');
    }
    if (petSection === 'treatment') {
      return petOrders.filter((p) => p.serviceKind === 'TREATMENT' && p.status !== 'SELESAI');
    }
    return petOrders.filter((p) => p.serviceKind === 'GROOMING' && p.status !== 'SELESAI');
  }, [petOrders, petSection]);

  const activeOnlineBookings = useMemo(
    () =>
      publicBookings.filter(
        (b) =>
          b.status !== 'CANCELLED' &&
          !petOrders.some((o) => o.bookingCode && o.bookingCode === b.bookingCode)
      ),
    [publicBookings, petOrders]
  );

  const serviceKindLabel = (kind: PetServiceOrder['serviceKind']) =>
    kind === 'PENITIPAN_HOTEL'
      ? 'Penitipan / Pet Hotel'
      : kind === 'TREATMENT'
        ? 'Treatment & Terapi'
        : 'Grooming';

  const sectionHeader =
    petSection === 'treatment'
      ? {
          title: `Antrean Treatment & Terapi Hewan (${petList.length})`,
          subtitle:
            'Catat terapi anti jamur, kutu, spa medicated, perawatan telinga & kuku dengan jadwal tersinkron.',
          cta: 'Catat Treatment',
        }
      : petSection === 'boarding'
        ? {
            title: `Penitipan Hewan / Pet Hotel (${petList.length})`,
            subtitle:
              'Pantau anabul yang menginap, nomor kamar/kandang, jadwal check-out, serta catatan vaksin dan pakan.',
            cta: 'Catat Penitipan',
          }
        : petSection === 'schedule'
          ? {
              title: 'Jadwal Booking Hewan Tersinkron',
              subtitle:
                'Menggunakan pengaturan jadwal yang sama dengan etalase publik (/toko) untuk mencegah bentrok slot.',
              cta: 'Tambah Booking Baru',
            }
          : petSection === 'history'
            ? {
                title: `Arsip Layanan Hewan Selesai (${petList.length})`,
                subtitle: 'Riwayat grooming, treatment, dan penitipan yang telah selesai dan terjurnal.',
                cta: '',
              }
            : {
                title: `Antrean Grooming Hewan (${petList.length})`,
                subtitle:
                  'Kelola antrean grooming harian anabul, slot jam pengerjaan, dan kirim kabar WA saat siap jemput.',
                cta: 'Catat Grooming',
              };

  const activeScheduleResId =
    petResources.find((r) => r.id === selectedScheduleResourceId)?.id ??
    petResources[0]?.id ??
    'GROOMING';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-stone-900">{sectionHeader.title}</h2>
          <p className="text-xs text-stone-500">{sectionHeader.subtitle}</p>
        </div>
        {petSection !== 'history' && (
          <button
            type="button"
            data-testid="ops-add-pet-btn"
            onClick={() => openNewModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>{sectionHeader.cta}</span>
          </button>
        )}
      </div>

      {petSection === 'schedule' ? (
        <div className="space-y-4">
          {/* Controls bar for synced schedule grid */}
          <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Pilih Tanggal Jadwal
                </label>
                <input
                  type="date"
                  data-testid="pet-schedule-date-input"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm text-stone-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Layanan / Paket (Tersinkron Etalase Publik)
                </label>
                <select
                  data-testid="pet-schedule-resource-select"
                  value={activeScheduleResId}
                  onChange={(e) => setSelectedScheduleResourceId(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                >
                  {petResources.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label} ({formatRupiah(r.rateAmount)} {r.rateLabel})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-stone-700 inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} />
                  <span>Slot Jam {formatDateIndo(scheduleDate)}</span>
                </span>
                <span className="text-stone-500">
                  Klik slot kosong untuk langsung membuat booking
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
                {DEFAULT_BOOKING_TIME_SLOTS.map((slot) => {
                  const isBusy = hasScheduleSlotConflict(syncedBusySlots, {
                    resourceId: activeScheduleResId,
                    date: scheduleDate,
                    timeSlot: slot,
                    durationHours: 1,
                  });
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={isBusy}
                      data-testid={`pet-ops-slot-${slot.replace(':', '')}`}
                      onClick={() =>
                        openNewModal({
                          presetDate: scheduleDate,
                          presetTime: slot,
                          presetResourceId: activeScheduleResId,
                        })
                      }
                      className={`rounded-lg border px-2.5 py-2.5 text-left transition-colors ${
                        isBusy
                          ? 'border-stone-200 bg-stone-100 text-stone-400 cursor-not-allowed'
                          : 'border-stone-200 bg-white text-stone-800 hover:border-emerald-500 hover:bg-emerald-50/40'
                      }`}
                    >
                      <p className="font-mono text-xs font-bold tabular-nums">{slot}</p>
                      <p className="mt-0.5 text-[11px] font-medium">
                        {isBusy ? 'Terisi' : 'Tersedia'}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Incoming online bookings from /toko/:slug */}
          <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
            <div className="border-b border-stone-200 bg-stone-50 px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-stone-900">
                  Booking Masuk dari Etalase Publik ({activeOnlineBookings.length})
                </h3>
                <p className="text-[11px] text-stone-500">
                  Booking pelanggan dari link toko online otomatis mengunci slot yang sama.
                </p>
              </div>
            </div>
            {activeOnlineBookings.length === 0 ? (
              <div className="p-6 text-center text-xs text-stone-500">
                Belum ada booking online baru yang menunggu dimasukkan ke antrean.
              </div>
            ) : (
              <div className="divide-y divide-stone-100">
                {activeOnlineBookings.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-emerald-700">
                          {b.bookingCode}
                        </span>
                        <span className="font-semibold text-stone-900">{b.customerName}</span>
                        <span className="text-stone-500 font-mono">{b.customerPhoneWa}</span>
                      </div>
                      <p className="mt-1 text-xs text-stone-600">
                        {b.resourceLabel || 'Layanan Pet Care'} · {b.date || '-'}{' '}
                        {b.timeSlot ? `pukul ${b.timeSlot}` : ''}
                      </p>
                      {b.notes && <p className="mt-0.5 text-xs text-stone-500">Catatan: {b.notes}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => openNewModal({ fromPublicBooking: b })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Masukkan ke Antrean</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
          {petList.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-xs text-stone-500">Belum ada antrean di bagian ini.</p>
              {petSection !== 'history' && (
                <button
                  type="button"
                  onClick={() => openNewModal()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{sectionHeader.cta}</span>
                </button>
              )}
            </div>
          ) : (
            petList.map((p) => {
              const waMessage = buildGenericBookingWaMessage({
                businessName: tenant.name,
                customerName: p.ownerName,
                bookingRef: `${p.petName} (${serviceKindLabel(p.serviceKind)})`,
                summaryLine:
                  p.serviceKind === 'PENITIPAN_HOTEL'
                    ? `Update anabul ${p.petName} di ${p.cageNumber || 'Pet Hotel'}: kondisi sehat, makan lahap, jadwal check-out ${p.checkOutDate || '-'}.`
                    : `Anabul ${p.petName} (${p.packageName}) sudah rapi dan siap dijemput.`,
                totalAmount: p.totalAmount,
              });
              return (
                <div
                  key={p.id}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-sm font-bold text-stone-900">
                        {p.petName} ({p.petSpecies} · {p.breed})
                      </span>
                      <span className="font-mono text-[11px] text-stone-500">{p.ticketCode}</span>
                      <span className="text-stone-400">·</span>
                      <span className="font-semibold text-stone-700">
                        {p.serviceKind === 'PENITIPAN_HOTEL'
                          ? `Pet Hotel (${p.cageNumber || 'Kandang'}, ${p.nights} malam)`
                          : `${serviceKindLabel(p.serviceKind)}${p.scheduledTime ? ` · ${p.scheduledTime}` : ''}`}
                      </span>
                      <span className="text-stone-400">·</span>
                      <span className="font-semibold text-emerald-700">
                        {formatVerticalStatusLabel(p.status)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-stone-600">
                      Pemilik: <strong>{p.ownerName}</strong> ({p.ownerPhone}) · Paket:{' '}
                      {p.packageName}
                    </div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      Tanggal: {formatDateIndo(p.checkInDate)}
                      {p.checkOutDate ? ` s.d. ${formatDateIndo(p.checkOutDate)}` : ''}
                      {p.bookingCode ? ` · Ref Online: ${p.bookingCode}` : ''}
                    </div>
                    {(p.treatmentNote || p.vaccineNote || p.feedingNote) && (
                      <div className="mt-0.5 text-xs text-stone-500">
                        {[p.treatmentNote, p.vaccineNote, p.feedingNote]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold tabular-nums text-stone-900">
                      {formatRupiah(p.totalAmount)}
                    </span>
                    {p.status !== 'SELESAI' && (
                      <button
                        type="button"
                        onClick={() => advancePet(p)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Update Status
                      </button>
                    )}
                    <UnifiedWaActionButton
                      customerPhone={p.ownerPhone}
                      customerName={p.ownerName}
                      message={waMessage}
                      modalTitle={`Kirim Kabar Anabul - ${p.petName}`}
                      documentType="ORDER"
                      referenceNo={p.id}
                      label="WA Pemilik"
                      variant="emerald"
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        headerId="ops-modal-pet-title"
        title="Catat Grooming, Treatment & Penitipan Hewan"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleAddPet} className="space-y-3 text-xs">
          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{formError}</span>
            </div>
          )}

          {/* Service Kind Selector */}
          <div>
            <label className="mb-1 block font-semibold text-stone-700">Jenis Layanan Hewan</label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'GROOMING', label: 'Grooming' },
                  { id: 'TREATMENT', label: 'Treatment & Terapi' },
                  { id: 'PENITIPAN_HOTEL', label: 'Penitipan / Hotel' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`pet-kind-${opt.id.toLowerCase()}`}
                  onClick={() => handleSelectKind(opt.id)}
                  className={`rounded-lg border px-2.5 py-2 font-semibold transition-colors ${
                    serviceKind === opt.id
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Package selector linked to workspace products */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-stone-700">Paket Layanan</label>
              <select
                value={resourceId}
                onChange={(e) => handleSelectResource(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900"
              >
                {resourcesForKind.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({formatRupiah(r.rateAmount)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-700">
                {serviceKind === 'PENITIPAN_HOTEL' ? 'Tarif per Malam (Rp)' : 'Biaya Layanan (Rp)'}
              </label>
              <input
                type="number"
                min="0"
                required
                value={unitRate}
                onChange={(e) => setUnitRate(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-stone-700">Nama Pemilik *</label>
              <input
                type="text"
                required
                data-testid="pet-owner-name-input"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Contoh: Ibu Rina"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-700">No. WhatsApp</label>
              <input
                type="text"
                data-testid="pet-owner-phone-input"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                placeholder="081234567890"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block font-semibold text-stone-700">Nama Anabul *</label>
              <input
                type="text"
                required
                data-testid="pet-name-input"
                value={petName}
                onChange={(e) => setPetName(e.target.value)}
                placeholder="Mochi"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-700">Jenis Hewan</label>
              <select
                value={petSpecies}
                onChange={(e) => setPetSpecies(e.target.value as PetServiceOrder['petSpecies'])}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs"
              >
                <option value="KUCING">Kucing</option>
                <option value="ANJING">Anjing</option>
                <option value="KELINCI">Kelinci</option>
                <option value="LAINNYA">Lainnya</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-700">Ras</label>
              <input
                type="text"
                value={breed}
                onChange={(e) => setBreed(e.target.value)}
                placeholder="Persia / Poodle"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* Schedule fields synced with existing booking-engine */}
          {serviceKind === 'PENITIPAN_HOTEL' ? (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-semibold text-stone-700">Check-In</label>
                <input
                  type="date"
                  required
                  value={checkInDate}
                  onChange={(e) => setCheckInDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-stone-700">Lama (Malam)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={nights}
                  onChange={(e) => setNights(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-stone-700">Kandang / Room</label>
                <input
                  type="text"
                  value={cageNumber}
                  onChange={(e) => setCageNumber(e.target.value)}
                  placeholder="Room VIP-02"
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-stone-700">Tanggal Jadwal</label>
                  <input
                    type="date"
                    required
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-stone-700">Durasi (Jam)</label>
                  <select
                    value={durationHours}
                    onChange={(e) => setDurationHours(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs"
                  >
                    {[1, 2, 3].map((h) => (
                      <option key={h} value={h}>
                        {h} Jam
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-stone-700">
                  Pilih Slot Jam (Tersinkron dengan Etalase Publik)
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {DEFAULT_BOOKING_TIME_SLOTS.map((slot) => {
                    const isBusy =
                      !linkedBookingCode &&
                      hasScheduleSlotConflict(syncedBusySlots, {
                        resourceId: resourceId || serviceKind,
                        date: checkInDate,
                        timeSlot: slot,
                        durationHours: 1,
                      });
                    const selected = scheduledTime === slot && !isBusy;
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={isBusy}
                        onClick={() => setScheduledTime(slot)}
                        className={`rounded-lg border py-1.5 font-mono text-[11px] font-semibold ${
                          isBusy
                            ? 'border-stone-200 bg-stone-100 text-stone-400 line-through cursor-not-allowed'
                            : selected
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-stone-200 bg-white text-stone-800 hover:border-emerald-500'
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-stone-700">Catatan Vaksin</label>
              <input
                type="text"
                value={vaccineNote}
                onChange={(e) => setVaccineNote(e.target.value)}
                placeholder="Vaksin F4 / Rabies aktif"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-700">
                {serviceKind === 'PENITIPAN_HOTEL' ? 'Catatan Pakan / Makan' : 'Catatan Treatment / Kondisi Kulit'}
              </label>
              <input
                type="text"
                value={serviceKind === 'PENITIPAN_HOTEL' ? feedingNote : treatmentNote}
                onChange={(e) =>
                  serviceKind === 'PENITIPAN_HOTEL'
                    ? setFeedingNote(e.target.value)
                    : setTreatmentNote(e.target.value)
                }
                placeholder={
                  serviceKind === 'PENITIPAN_HOTEL'
                    ? 'Makan 2x sehari 40gr'
                    : 'Jamur area telinga / sensitif blower'
                }
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
            <span className="text-stone-600">Estimasi Total Tagihan</span>
            <span className="font-mono text-sm font-bold tabular-nums text-stone-900">
              {formatRupiah(
                serviceKind === 'PENITIPAN_HOTEL'
                  ? new Decimal(Math.max(0, Number(unitRate) || 0))
                      .times(Math.max(1, nights))
                      .toFixed(4)
                  : new Decimal(Math.max(0, Number(unitRate) || 0)).toFixed(4)
              )}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
            >
              Batal
            </button>
            <button
              type="submit"
              data-testid="pet-submit-btn"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Simpan Jadwal & Layanan
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}

