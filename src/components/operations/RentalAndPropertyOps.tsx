import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  AlertTriangle,
  CalendarClock,
  Download,
  FileText,
  Fuel,
  Plus,
  Printer,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ModalShell, ViewportPortal } from '../ui/ModalShell';
import { FieldCharCounter } from '../ui/FormFieldMeta';
import { UnifiedWaActionButton } from '../whatsapp/UnifiedWaActionButton';
import { formatRupiah } from '../../lib/pos/checkout-service';
import {
  classifyPaymentTiming,
  normalizeOptionalDeposit,
} from '../../lib/verticals/rental-billing-rules';
import {
  addDaysIsoDate,
  addMonthsIsoDate,
  computeDueCountdown,
  formatDateIndo,
  formatDateTimeIndo,
  formatVerticalStatusLabel,
  getTodayIsoDate,
} from '../../lib/date/indonesia-date';
import {
  buildRentalContractPrintHtml,
  calculateCourtBookingAmounts,
  calculateHomestaySettlement,
  calculateRentalSettlement,
  hasCourtSlotConflict,
} from '../../lib/verticals/vertical-operations-engine';
import {
  buildDueReminderWaMessage,
  buildGenericBookingWaMessage,
} from '../../lib/messaging/whatsapp-direct';
import { resolveEffectiveRegionalTax } from '../../lib/tax/regional-tax-indonesia';
import type {
  CourtBooking,
  GarageSlot,
  HomestayBooking,
  RentalContract,
} from '../../types/domain';

function formatHourRange(startHour: number, durationHours: number): string {
  const s = `${String(startHour).padStart(2, '0')}:00`;
  const e = `${String((startHour + durationHours) % 24).padStart(2, '0')}:00`;
  return `${s} - ${e}`;
}

export function RentalKendaraanModule({ section = 'fleet' }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps } = useApp();
  const tenant = activeWorkspace.tenant;
  const ops = activeWorkspace.verticalOps ?? {};
  const vehicles = ops.rentalVehicles ?? [];
  const contracts = ops.rentalContracts ?? [];
  const todayIso = getTodayIsoDate();
  const tomorrowIso = addDaysIsoDate(todayIso, 1);

  const [showNewForm, setShowNewForm] = useState(false);
  const [returnTarget, setReturnTarget] = useState<RentalContract | null>(null);
  const [printContract, setPrintContract] = useState<RentalContract | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredContracts = useMemo(() => {
    if (section === 'history') {
      return contracts.filter((c) => c.status === 'RETURNED');
    }
    if (section === 'returns' || section === 'active') {
      return contracts.filter((c) => c.status !== 'RETURNED');
    }
    return contracts;
  }, [contracts, section]);

  // New contract form state (Deposit is strictly OPTIONAL — defaults blank = Rp0)
  const availableVehicles = vehicles.filter((v) => v.status === 'TERSEDIA');
  const [vehicleId, setVehicleId] = useState(availableVehicles[0]?.id ?? vehicles[0]?.id ?? '');
  const [renterName, setRenterName] = useState('');
  const [renterPhone, setRenterPhone] = useState('');
  const [renterNik, setRenterNik] = useState('');
  const [renterAddress, setRenterAddress] = useState('');
  const [startDateTime, setStartDateTime] = useState(`${todayIso}T09:00`);
  const [plannedReturnDateTime, setPlannedReturnDateTime] = useState(`${tomorrowIso}T09:00`);
  const [daysCount, setDaysCount] = useState('1');
  const [depositAmount, setDepositAmount] = useState('');
  const [fuelStartPct, setFuelStartPct] = useState('100');
  const [kmStart, setKmStart] = useState('25000');
  const [ktpFileName, setKtpFileName] = useState('');
  const [simFileName, setSimFileName] = useState('');
  const [handoverFileName, setHandoverFileName] = useState('');

  // Return calculator state (Optional Late Fee & Fuel Fee toggles at manager's choice)
  const [actualReturnTime, setActualReturnTime] = useState(`${tomorrowIso}T12:00`);
  const [fuelEndPct, setFuelEndPct] = useState('70');
  const [kmEnd, setKmEnd] = useState('25320');
  const [applyOvertimeFee, setApplyOvertimeFee] = useState(false);
  const [applyFuelFee, setApplyFuelFee] = useState(false);

  const handleFilePick = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (name: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (file) {
      setter(`${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`);
    }
  };

  const handleCreateContract = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const chosenVehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];
    if (!chosenVehicle) {
      setFormError('Armada tidak ditemukan.');
      return;
    }
    if (!renterName.trim() || !renterPhone.trim() || !renterNik.trim()) {
      setFormError('Nama penyewa, nomor WhatsApp, dan NIK KTP wajib diisi.');
      return;
    }
    const baseAmount = new Decimal(chosenVehicle.dailyRate)
      .times(Math.max(1, Number(daysCount) || 1))
      .toFixed(4);
    const contractNum = `RNT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(
      contracts.length + 1
    ).padStart(3, '0')}`;

    const newContract: RentalContract = {
      id: `rnt-${Date.now()}`,
      contractNumber: contractNum,
      vehicleId: chosenVehicle.id,
      vehicleName: chosenVehicle.name,
      plateNumber: chosenVehicle.plateNumber,
      renterName: renterName.trim(),
      renterNik: renterNik.trim(),
      renterPhone: renterPhone.trim(),
      renterAddress: renterAddress.trim() || 'Sesuai KTP penyewa',
      startDateTime: startDateTime.replace('T', ' '),
      plannedReturnDateTime: plannedReturnDateTime.replace('T', ' '),
      actualReturnDateTime: null,
      kmStart: Number(kmStart) || chosenVehicle.lastOdometerKm,
      kmEnd: null,
      fuelStartPct: Math.max(0, Math.min(100, Number(fuelStartPct) || 100)),
      fuelEndPct: null,
      fuelPenaltyAmount: '0.0000',
      overtimeHours: 0,
      overtimeChargeAmount: '0.0000',
      baseRentalAmount: baseAmount,
      depositAmount: new Decimal(normalizeOptionalDeposit(depositAmount)).toFixed(4),
      totalFinalAmount: baseAmount,
      kycIdPhotoUrl: ktpFileName || undefined,
      kycSimPhotoUrl: simFileName || undefined,
      handoverPhotoUrl: handoverFileName || undefined,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };

    updateVerticalOps((prev) => ({
      ...prev,
      rentalVehicles: (prev.rentalVehicles ?? []).map((v) =>
        v.id === chosenVehicle.id ? { ...v, status: 'DISEWA' } : v
      ),
      rentalContracts: [newContract, ...(prev.rentalContracts ?? [])],
    }));

    setShowNewForm(false);
    setRenterName('');
    setRenterPhone('');
    setRenterNik('');
    setRenterAddress('');
    setDepositAmount('');
    setKtpFileName('');
    setSimFileName('');
    setHandoverFileName('');
    setPrintContract(newContract);
  };

  const returnCalc = useMemo(() => {
    if (!returnTarget) return null;
    const veh = vehicles.find((v) => v.id === returnTarget.vehicleId);
    const fuelPer10Pct = veh?.vehicleCategory === 'MOTOR' ? '10000' : '25000';
    return calculateRentalSettlement({
      baseRentalAmount: returnTarget.baseRentalAmount,
      overtimeHourlyRate: applyOvertimeFee ? (veh?.overtimeHourlyRate ?? '50000') : '0',
      plannedReturnDateTime: returnTarget.plannedReturnDateTime.replace(' ', 'T'),
      actualReturnDateTime: actualReturnTime,
      fuelStartPct: returnTarget.fuelStartPct,
      fuelEndPct: Math.max(0, Math.min(100, Number(fuelEndPct) || 0)),
      fuelPenaltyPer10Pct: applyFuelFee ? fuelPer10Pct : '0',
      depositAmount: returnTarget.depositAmount,
    });
  }, [actualReturnTime, applyFuelFee, applyOvertimeFee, fuelEndPct, returnTarget, vehicles]);

  const handleCompleteReturn = () => {
    if (!returnTarget || !returnCalc) return;
    updateVerticalOps(
      (prev) => ({
        ...prev,
        rentalVehicles: (prev.rentalVehicles ?? []).map((v) =>
          v.id === returnTarget.vehicleId
            ? { ...v, status: 'TERSEDIA', lastOdometerKm: Number(kmEnd) || v.lastOdometerKm }
            : v
        ),
        rentalContracts: (prev.rentalContracts ?? []).map((c) =>
          c.id === returnTarget.id
            ? {
                ...c,
                actualReturnDateTime: actualReturnTime.replace('T', ' '),
                fuelEndPct: Math.max(0, Math.min(100, Number(fuelEndPct) || 0)),
                kmEnd: Number(kmEnd) || c.kmStart,
                overtimeHours: returnCalc.overtimeHours,
                overtimeChargeAmount: returnCalc.overtimeChargeAmount,
                fuelPenaltyAmount: returnCalc.fuelPenaltyAmount,
                totalFinalAmount: returnCalc.totalFinalAmount,
                status: 'RETURNED',
              }
            : c
        ),
      }),
      {
        grossAmount: returnCalc.totalFinalAmount,
        description: `Penyelesaian Sewa Armada ${returnTarget.contractNumber} (${returnTarget.renterName})`,
      }
    );
    setReturnTarget(null);
  };

  const printableHtml = useMemo(() => {
    if (!printContract) return '';
    return buildRentalContractPrintHtml({
      businessName: tenant.name,
      businessAddress: tenant.address,
      businessPhone: tenant.settings.businessWhatsappNumber || '0812-0000-0000',
      contract: printContract,
    });
  }, [printContract, tenant.address, tenant.name, tenant.settings.businessWhatsappNumber]);

  const handleDownloadContractHtml = () => {
    if (!printContract || !printableHtml) return;
    const blob = new Blob([printableHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Kontrak-${printContract.contractNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* SUB-MENU 1: DAFTAR ARMADA (/operations/fleet) */}
      {section === 'fleet' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-stone-600">
              {vehicles.filter((v) => v.status === 'TERSEDIA').length} unit tersedia dari {vehicles.length} armada.
            </p>
            <button
              type="button"
              onClick={() => {
                const defaultVeh = availableVehicles[0] ?? vehicles[0];
                setVehicleId(defaultVeh?.id ?? '');
                if (defaultVeh) setKmStart(String(defaultVeh.lastOdometerKm));
                setShowNewForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Buat Kontrak Sewa Baru
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {vehicles.map((v) => (
              <div key={v.id} className="rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-stone-900">{v.name}</div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-stone-600">
                      {v.plateNumber} · {v.vehicleCategory === 'MOBIL' ? 'Mobil' : 'Motor'} ({v.year})
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      v.status === 'TERSEDIA'
                        ? 'bg-emerald-50 text-emerald-700'
                        : v.status === 'DISEWA'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {v.status === 'TERSEDIA'
                      ? 'Tersedia'
                      : v.status === 'DISEWA'
                      ? 'Sedang Disewa'
                      : 'Servis'}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-stone-100 pt-3 text-xs">
                  <div>
                    <div className="text-stone-500">Tarif Harian</div>
                    <div className="font-mono font-bold tabular-nums text-stone-900">
                      {formatRupiah(v.dailyRate)}
                    </div>
                  </div>
                  <div>
                    <div className="text-stone-500">Overtime / Jam</div>
                    <div className="font-mono font-semibold tabular-nums text-stone-700">
                      {formatRupiah(v.overtimeHourlyRate)}
                    </div>
                  </div>
                  <div className="col-span-2 text-stone-500">
                    Odometer terakhir:{' '}
                    <span className="font-mono font-medium tabular-nums text-stone-800">
                      {v.lastOdometerKm.toLocaleString('id-ID')} km
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* SUB-MENU 2, 3, 4: SEWA AKTIF / PENGEMBALIAN & DENDA / RIWAYAT */}
      {section !== 'fleet' && (
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
          <h3 className="text-sm font-bold text-stone-900">
            {section === 'history'
              ? `Riwayat Sewa Selesai (${filteredContracts.length})`
              : section === 'returns'
              ? `Pengembalian Unit & Denda Opsional (${filteredContracts.length})`
              : `Daftar Sewa Aktif (${filteredContracts.length})`}
          </h3>
          {section === 'active' && (
            <button
              type="button"
              onClick={() => {
                const defaultVeh = availableVehicles[0] ?? vehicles[0];
                setVehicleId(defaultVeh?.id ?? '');
                if (defaultVeh) setKmStart(String(defaultVeh.lastOdometerKm));
                setShowNewForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Buat Sewa Baru
            </button>
          )}
        </div>
        <div className="divide-y divide-stone-100">
          {filteredContracts.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">
              Tidak ada kontrak peminjaman pada filter status ini.
            </div>
          ) : (
            filteredContracts.map((c) => {
            const kycBadges = [
              c.kycIdPhotoUrl ? { label: 'e-KTP', value: c.kycIdPhotoUrl } : null,
              c.kycSimPhotoUrl ? { label: 'SIM', value: c.kycSimPhotoUrl } : null,
              c.handoverPhotoUrl ? { label: 'Serah Terima', value: c.handoverPhotoUrl } : null,
            ].filter(Boolean) as Array<{ label: string; value: string }>;

            const waMessage = buildGenericBookingWaMessage({
              businessName: tenant.name,
              customerName: c.renterName,
              bookingRef: c.contractNumber,
              summaryLine: `Unit ${c.vehicleName} (${c.plateNumber}), jadwal kembali ${formatDateTimeIndo(c.plannedReturnDateTime)}.`,
              totalAmount: c.totalFinalAmount,
            });
            const returnCountdown =
              c.status !== 'RETURNED' ? computeDueCountdown(c.plannedReturnDateTime) : null;
            return (
              <div
                key={c.id}
                className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-stone-900">
                      {c.contractNumber}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        c.status === 'RETURNED'
                          ? 'bg-emerald-50 text-emerald-700'
                          : c.status === 'OVERDUE'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {c.status === 'RETURNED'
                        ? 'Selesai Kembali'
                        : c.status === 'OVERDUE'
                        ? 'Terlambat Kembali'
                        : 'Sedang Dipinjam'}
                    </span>
                    {returnCountdown && returnCountdown.status !== 'UNKNOWN' && (
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                          returnCountdown.tone === 'rose'
                            ? 'bg-rose-50 text-rose-700'
                            : returnCountdown.tone === 'amber'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-stone-100 text-stone-700'
                        }`}
                      >
                        <CalendarClock className="h-3 w-3" strokeWidth={1.75} />
                        {returnCountdown.label}
                      </span>
                    )}
                    <span className="text-xs text-stone-500">
                      Berkas KTP/SIM: {kycBadges.length} lampiran
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-stone-900">
                    {c.renterName} · {c.vehicleName} ({c.plateNumber})
                  </div>
                  <div className="text-xs text-stone-600">
                    Mulai: <strong>{formatDateTimeIndo(c.startDateTime)}</strong> · Rencana Kembali:{' '}
                    <strong>{formatDateTimeIndo(c.plannedReturnDateTime)}</strong> · BBM Awal:{' '}
                    <span className="font-mono font-semibold tabular-nums">{c.fuelStartPct}%</span> · KM Awal:{' '}
                    <span className="font-mono tabular-nums">{c.kmStart.toLocaleString('id-ID')}</span>
                  </div>
                  {kycBadges.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {kycBadges.map((doc) => (
                        <span
                          key={`${c.id}-${doc.label}`}
                          className="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] text-stone-700"
                        >
                          <ShieldCheck className="h-3 w-3 text-emerald-600" strokeWidth={1.75} />
                          {doc.label}: Terlampir
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="mr-2 text-right">
                    <div className="text-[11px] text-stone-500">Total Tagihan</div>
                    <div className="font-mono text-sm font-bold tabular-nums text-stone-900">
                      {formatRupiah(c.totalFinalAmount)}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`print-rental-contract-${c.id}`}
                    onClick={() => setPrintContract(c)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50"
                  >
                    <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Cetak Kontrak
                  </button>
                  {c.status !== 'RETURNED' && (() => {
                    const timing = classifyPaymentTiming(c.plannedReturnDateTime.slice(0, 10));
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setReturnTarget(c);
                          setApplyOvertimeFee(false);
                          setApplyFuelFee(false);
                          setKmEnd(String(c.kmStart + 180));
                          setFuelEndPct(String(Math.max(20, c.fuelStartPct - 20)));
                          setActualReturnTime(
                            c.plannedReturnDateTime.includes('T')
                              ? c.plannedReturnDateTime.slice(0, 16)
                              : c.plannedReturnDateTime.replace(' ', 'T').slice(0, 16)
                          );
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${timing.buttonClass}`}
                      >
                        <Fuel className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Catat Kembali · {timing.badgeLabel}</span>
                      </button>
                    );
                  })()}
                  <UnifiedWaActionButton
                    customerPhone={c.renterPhone}
                    customerName={c.renterName}
                    message={waMessage}
                    modalTitle={`Kirim Info Sewa - ${c.contractNumber}`}
                    documentType="INVOICE"
                    referenceNo={c.contractNumber}
                    label="WA Penyewa"
                    variant="emerald"
                  />
                </div>
              </div>
            );
          })
          )}
        </div>
      </div>
      )}

      {/* New Rental Contract Form Modal */}
      {showNewForm && (
        <ViewportPortal>
          <div className="ka-backdrop-enter fixed inset-0 z-[90] flex items-center justify-center bg-stone-900/60 backdrop-blur-[2px] p-2.5 sm:p-4 overscroll-contain">
            <form
              onSubmit={handleCreateContract}
              className="ka-modal-enter max-h-[92dvh] sm:max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl sm:rounded-xl border border-stone-200 bg-white p-5 shadow-2xl overscroll-contain"
            >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-bold text-stone-900">
                Buat Kontrak Peminjaman &amp; Upload Syarat KYC
              </h3>
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {formError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </div>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Pilih Armada
                </label>
                <select
                  value={vehicleId}
                  onChange={(e) => {
                    setVehicleId(e.target.value);
                    const found = vehicles.find((v) => v.id === e.target.value);
                    if (found) setKmStart(String(found.lastOdometerKm));
                  }}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.plateNumber}) - {formatRupiah(v.dailyRate)}/hari [{v.status}]
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Nama Lengkap Penyewa
                </label>
                <input
                  type="text"
                  required
                  value={renterName}
                  onChange={(e) => setRenterName(e.target.value)}
                  placeholder="Contoh: Reza Pratama"
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Nomor WhatsApp Penyewa
                </label>
                <input
                  type="text"
                  required
                  value={renterPhone}
                  onChange={(e) => setRenterPhone(e.target.value)}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  NIK KTP Penyewa
                </label>
                <input
                  type="text"
                  required
                  value={renterNik}
                  onChange={(e) => setRenterNik(e.target.value)}
                  placeholder="16 digit NIK"
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Alamat Domisili Penyewa
                </label>
                <input
                  type="text"
                  value={renterAddress}
                  onChange={(e) => setRenterAddress(e.target.value)}
                  placeholder="Alamat sesuai KTP"
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Waktu Mulai Pinjam
                </label>
                <input
                  type="datetime-local"
                  value={startDateTime}
                  onChange={(e) => setStartDateTime(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Rencana Waktu Kembali
                </label>
                <input
                  type="datetime-local"
                  value={plannedReturnDateTime}
                  onChange={(e) => setPlannedReturnDateTime(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Durasi Sewa (Hari)
                </label>
                <input
                  type="number"
                  min="1"
                  value={daysCount}
                  onChange={(e) => setDaysCount(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Uang Jaminan / Deposit (Rp) <span className="font-normal text-stone-400">· Opsional</span>
                </label>
                <input
                  type="number"
                  min="0"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder="Kosongkan jika tanpa deposit (Rp 0)"
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Level Bensin (BBM) Awal (%)
                </label>
                <select
                  value={fuelStartPct}
                  onChange={(e) => setFuelStartPct(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
                >
                  <option value="100">100% (Penuh)</option>
                  <option value="75">75% (3/4 Tangki)</option>
                  <option value="50">50% (1/2 Tangki)</option>
                  <option value="25">25% (1/4 Tangki)</option>
                  <option value="10">10% (Hampir Kosong)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Kilometer (KM) Awal
                </label>
                <input
                  type="number"
                  min="0"
                  value={kmStart}
                  onChange={(e) => setKmStart(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
                />
              </div>

              {/* KYC Upload Section */}
              <div className="sm:col-span-2 rounded-lg border border-stone-200 bg-stone-50 p-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-stone-800">
                  <Upload className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />
                  Upload Bukti Syarat Peminjaman (KTP, SIM, Foto Serah Terima)
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <label className="cursor-pointer rounded-lg border border-dashed border-stone-300 bg-white p-2.5 text-center text-xs hover:border-emerald-500">
                    <span className="block font-semibold text-stone-800">Foto e-KTP</span>
                    <span className="mt-0.5 block truncate text-[11px] text-stone-500">
                      {ktpFileName || 'Pilih file gambar/PDF'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => handleFilePick(e, setKtpFileName)}
                    />
                  </label>
                  <label className="cursor-pointer rounded-lg border border-dashed border-stone-300 bg-white p-2.5 text-center text-xs hover:border-emerald-500">
                    <span className="block font-semibold text-stone-800">Foto SIM A/C</span>
                    <span className="mt-0.5 block truncate text-[11px] text-stone-500">
                      {simFileName || 'Pilih file gambar/PDF'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => handleFilePick(e, setSimFileName)}
                    />
                  </label>
                  <label className="cursor-pointer rounded-lg border border-dashed border-stone-300 bg-white p-2.5 text-center text-xs hover:border-emerald-500">
                    <span className="block font-semibold text-stone-800">Foto Serah Terima</span>
                    <span className="mt-0.5 block truncate text-[11px] text-stone-500">
                      {handoverFileName || 'Pilih foto body/BBM'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleFilePick(e, setHandoverFileName)}
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-stone-200 pt-4">
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Simpan &amp; Terbitkan Kontrak
              </button>
            </div>
          </form>
        </div>
        </ViewportPortal>
      )}

      {/* Return & Overtime / Fuel Calculator Modal */}
      {returnTarget && returnCalc && (
        <ViewportPortal>
          <div className="ka-backdrop-enter fixed inset-0 z-[90] flex items-center justify-center bg-stone-900/60 backdrop-blur-[2px] p-2.5 sm:p-4 overscroll-contain">
            <div className="ka-modal-enter max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto w-full max-w-lg rounded-2xl sm:rounded-xl border border-stone-200 bg-white p-5 shadow-2xl overscroll-contain">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-bold text-stone-900">
                Pengembalian Unit: {returnTarget.contractNumber}
              </h3>
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Waktu Kembali Aktual (Batas: {returnTarget.plannedReturnDateTime})
                </label>
                <input
                  type="datetime-local"
                  value={actualReturnTime}
                  onChange={(e) => setActualReturnTime(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  BBM Saat Kembali % (Awal: {returnTarget.fuelStartPct}%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={fuelEndPct}
                  onChange={(e) => setFuelEndPct(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  KM Akhir (Awal: {returnTarget.kmStart.toLocaleString('id-ID')})
                </label>
                <input
                  type="number"
                  value={kmEnd}
                  onChange={(e) => setKmEnd(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            {/* Opsi Denda Keterlambatan & Bensin — Opsional di Tangan Pengelola */}
            <div className="mt-4 space-y-2 rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-xs">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyOvertimeFee}
                  onChange={(e) => setApplyOvertimeFee(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-stone-300 text-emerald-600"
                />
                <span>
                  <strong className="text-stone-900">Kenakan Denda Keterlambatan / Overtime (Opsional)</strong>
                  <span className="block text-[11px] text-stone-500">
                    Biarkan tidak dicentang jika pengelola membebaskan denda keterlambatan.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyFuelFee}
                  onChange={(e) => setApplyFuelFee(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-stone-300 text-emerald-600"
                />
                <span>
                  <strong className="text-stone-900">Kenakan Biaya Selisih Bensin (Opsional)</strong>
                </span>
              </label>
            </div>

            <div className="mt-3 space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-stone-600">Biaya Sewa Dasar</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatRupiah(returnTarget.baseRentalAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">Denda Overtime ({returnCalc.overtimeHours} jam)</span>
                <span className="font-mono font-semibold tabular-nums text-amber-700">
                  {formatRupiah(returnCalc.overtimeChargeAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">
                  Denda Selisih Bensin (-{returnCalc.fuelShortagePct}%)
                </span>
                <span className="font-mono font-semibold tabular-nums text-amber-700">
                  {formatRupiah(returnCalc.fuelPenaltyAmount)}
                </span>
              </div>
              <div className="flex justify-between border-t border-stone-200 pt-2 text-sm font-bold text-stone-900">
                <span>Total Akhir Tagihan</span>
                <span className="font-mono tabular-nums">{formatRupiah(returnCalc.totalFinalAmount)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Deposit Dikembalikan (Dari {formatRupiah(returnTarget.depositAmount)})</span>
                <span className="font-mono font-bold tabular-nums">
                  {formatRupiah(returnCalc.depositRefundable)}
                </span>
              </div>
              {Number(returnCalc.remainingAfterDeposit) > 0 && (
                <div className="flex justify-between text-red-700">
                  <span>Tambahan Bayar Denda di Luar Deposit</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatRupiah(returnCalc.remainingAfterDeposit)}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReturnTarget(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleCompleteReturn}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Selesaikan Pengembalian &amp; Catat Kas
              </button>
            </div>
          </div>
        </div>
        </ViewportPortal>
      )}

      {/* Instant Printable Rental Contract Modal */}
      {printContract && (
        <ViewportPortal>
          <div
            className="ka-backdrop-enter fixed inset-0 z-[90] flex items-center justify-center bg-stone-900/60 backdrop-blur-[2px] p-2.5 sm:p-4 overscroll-contain"
            role="dialog"
            aria-modal="true"
          >
            <div className="ka-modal-enter flex max-h-[92dvh] sm:max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl sm:rounded-xl border border-stone-200 bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-stone-900">
                  Surat Perjanjian Sewa Kendaraan ({printContract.contractNumber})
                </h3>
                <p className="text-xs text-stone-500">
                  Siap cetak ke PDF atau unduh dokumen resmi untuk ditandatangani penyewa.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const frame = document.getElementById(
                      'rental-contract-iframe'
                    ) as HTMLIFrameElement | null;
                    if (frame?.contentWindow) {
                      frame.contentWindow.print();
                    } else {
                      window.print();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Cetak / Simpan PDF
                </button>
                <button
                  type="button"
                  onClick={handleDownloadContractHtml}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Unduh Dokumen
                </button>
                <button
                  type="button"
                  onClick={() => setPrintContract(null)}
                  className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-600 hover:bg-stone-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-stone-100 p-4">
              <iframe
                id="rental-contract-iframe"
                title="Pratinjau Kontrak Rental"
                srcDoc={printableHtml}
                className="h-[68vh] w-full rounded-lg border border-stone-200 bg-white"
              />
            </div>
          </div>
        </div>
        </ViewportPortal>
      )}
    </div>
  );
}

export function HomestayVillaModule({ section = 'units' }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps, regionalTaxRegistry } = useApp();
  const tenant = activeWorkspace.tenant;
  const ops = activeWorkspace.verticalOps ?? {};
  const units = ops.homestayUnits ?? [];
  const bookings = ops.homestayBookings ?? [];
  const regionalTaxInfo = resolveEffectiveRegionalTax(
    'HOMESTAY_VILLA',
    tenant.settings.regionalTax,
    regionalTaxRegistry
  );
  const hsTodayIso = getTodayIsoDate();

  const [showBookingForm, setShowBookingForm] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [unitId, setUnitId] = useState(units[0]?.id ?? '');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [bookingMode, setBookingMode] = useState<'PER_MALAM' | 'PER_SLOT_JAM'>('PER_MALAM');
  const [checkInDate, setCheckInDate] = useState(hsTodayIso);
  const [checkOutDate, setCheckOutDate] = useState(addDaysIsoDate(hsTodayIso, 2));
  const [durationCount, setDurationCount] = useState('2');
  const [otaChannel, setOtaChannel] = useState<HomestayBooking['otaChannel']>('DIRECT');
  const [otaRatePct, setOtaRatePct] = useState('15');
  const [optionalDeposit, setOptionalDeposit] = useState('');

  const [payBooking, setPayBooking] = useState<HomestayBooking | null>(null);
  const [payDate, setPayDate] = useState(hsTodayIso);
  const [applyLateFee, setApplyLateFee] = useState(false);
  const [lateFeeAmount, setLateFeeAmount] = useState('0');
  const [payError, setPayError] = useState<string | null>(null);

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'CHECK_OUT'),
    [bookings]
  );

  const selectedUnit = units.find((u) => u.id === unitId) ?? units[0];
  const liveCalc = useMemo(() => {
    const rate =
      bookingMode === 'PER_MALAM'
        ? selectedUnit?.nightlyRate ?? '1000000'
        : selectedUnit?.hourlySlotRate ?? '350000';
    return calculateHomestaySettlement({
      ratePerUnit: rate,
      durationCount: Math.max(1, Number(durationCount) || 1),
      otaChannel,
      otaCommissionPctOverride:
        otaChannel === 'DIRECT' ? '0' : String((Number(otaRatePct) || 0) / 100),
      pbjtRate: regionalTaxInfo.applies ? regionalTaxInfo.rateDecimal : '0',
    });
  }, [
    bookingMode,
    durationCount,
    otaChannel,
    otaRatePct,
    regionalTaxInfo.applies,
    regionalTaxInfo.rateDecimal,
    selectedUnit,
  ]);

  const totals = useMemo(() => {
    return bookings.reduce(
      (acc, b) => ({
        gross: acc.gross.plus(new Decimal(b.grossRoomRevenue || '0')),
        ota: acc.ota.plus(new Decimal(b.otaCommissionAmount || '0')),
        pbjt: acc.pbjt.plus(new Decimal(b.pbjtTaxAmount || '0')),
        net: acc.net.plus(new Decimal(b.ownerNetRevenue || '0')),
      }),
      {
        gross: new Decimal(0),
        ota: new Decimal(0),
        pbjt: new Decimal(0),
        net: new Decimal(0),
      }
    );
  }, [bookings]);

  const handleAddBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);
    if (!selectedUnit) {
      setBookingError('Pilih unit kamar atau villa terlebih dahulu.');
      return;
    }
    if (guestName.trim().length < 2) {
      setBookingError('Nama tamu minimal 2 karakter.');
      return;
    }
    const cleanDeposit = normalizeOptionalDeposit(optionalDeposit);
    const newBooking: HomestayBooking = {
      id: `hsb-${Date.now()}`,
      bookingCode: `HS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(
        bookings.length + 1
      ).padStart(3, '0')}`,
      unitId: selectedUnit.id,
      unitName: selectedUnit.name,
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim() || '-',
      bookingMode,
      checkInDate,
      checkOutDate,
      durationCount: Math.max(1, Number(durationCount) || 1),
      otaChannel,
      otaCommissionPct: liveCalc.otaCommissionPct,
      grossRoomRevenue: liveCalc.grossRoomRevenue,
      otaCommissionAmount: liveCalc.otaCommissionAmount,
      pbjtRate: regionalTaxInfo.applies ? regionalTaxInfo.rateDecimal : '0.0000',
      pbjtTaxAmount: liveCalc.pbjtTaxAmount,
      ownerNetRevenue: liveCalc.ownerNetRevenue,
      guestTotalPaid: liveCalc.guestTotalPaid,
      status: 'BOOKED',
      createdAt: new Date().toISOString(),
    };

    updateVerticalOps(
      (prev) => ({
        ...prev,
        homestayBookings: [newBooking, ...(prev.homestayBookings ?? [])],
      }),
      {
        grossAmount: new Decimal(liveCalc.grossRoomRevenue).plus(cleanDeposit).toFixed(4),
        pbjtAmount: liveCalc.pbjtTaxAmount,
        otaCommissionAmount: liveCalc.otaCommissionAmount,
        description: `Booking ${newBooking.bookingCode} ${selectedUnit.name} (${otaChannel})`,
      }
    );
    setShowBookingForm(false);
    setGuestName('');
    setGuestPhone('');
    setOptionalDeposit('');
  };

  const advanceBookingStatus = (booking: HomestayBooking, nextStatus: HomestayBooking['status']) => {
    updateVerticalOps((prev) => ({
      ...prev,
      homestayBookings: (prev.homestayBookings ?? []).map((b) =>
        b.id === booking.id ? { ...b, status: nextStatus } : b
      ),
      homestayUnits: (prev.homestayUnits ?? []).map((u) => {
        if (u.id !== booking.unitId) return u;
        if (nextStatus === 'CHECK_IN') return { ...u, status: 'TERISI' };
        if (nextStatus === 'CLEANING') return { ...u, status: 'CLEANING' };
        if (nextStatus === 'CHECK_OUT') return { ...u, status: 'TERSEDIA' };
        return u;
      }),
    }));
  };

  const openPayModal = (booking: HomestayBooking) => {
    setPayBooking(booking);
    setPayDate(hsTodayIso);
    setApplyLateFee(false);
    setLateFeeAmount('0');
    setPayError(null);
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payBooking) return;
    const fee = applyLateFee ? new Decimal(lateFeeAmount || '0') : new Decimal(0);
    if (fee.lt(0)) {
      setPayError('Nominal denda tidak boleh negatif.');
      return;
    }
    updateVerticalOps(
      (prev) => ({
        ...prev,
        homestayBookings: (prev.homestayBookings ?? []).map((b) =>
          b.id === payBooking.id
            ? {
                ...b,
                guestTotalPaid: new Decimal(b.guestTotalPaid || '0').plus(fee).toFixed(4),
                status: b.status === 'BOOKED' ? 'CHECK_IN' : b.status,
              }
            : b
        ),
      }),
      fee.gt(0)
        ? {
            grossAmount: fee.toFixed(4),
            description: `Biaya keterlambatan / tambahan ${payBooking.bookingCode} (${payBooking.guestName})`,
          }
        : undefined
    );
    setPayBooking(null);
  };

  return (
    <div className="space-y-5">
      {section === 'units' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-stone-900">Daftar Kamar &amp; Villa</h2>
              <p className="text-xs text-stone-500">Status kesiapan kamar dan tarif sewa saat ini.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setBookingError(null);
                setShowBookingForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Tambah Booking Tamu
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {units.map((u) => (
              <div key={u.id} className="rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-stone-900">{u.name}</div>
                    <div className="text-xs text-stone-500">{formatVerticalStatusLabel(u.unitType)}</div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      u.status === 'TERSEDIA'
                        ? 'bg-emerald-50 text-emerald-700'
                        : u.status === 'TERISI'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-sky-50 text-sky-700'
                    }`}
                  >
                    {u.status === 'TERSEDIA'
                      ? 'Siap Huni'
                      : u.status === 'TERISI'
                      ? 'Sedang Menginap'
                      : 'Sedang Dibersihkan'}
                  </span>
                </div>
                <div className="mt-3 flex justify-between border-t border-stone-100 pt-2.5 text-xs">
                  <span className="text-stone-500">Tarif / Malam</span>
                  <span className="font-mono font-bold tabular-nums text-stone-900">
                    {formatRupiah(u.nightlyRate)}
                  </span>
                </div>
                {u.hourlySlotRate && (
                  <div className="mt-1 flex justify-between text-xs">
                    <span className="text-stone-500">Slot Transit / Jam</span>
                    <span className="font-mono font-semibold tabular-nums text-stone-700">
                      {formatRupiah(u.hourlySlotRate)}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {section === 'bookings' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-stone-900">Jadwal Reservasi Tamu ({activeBookings.length})</h2>
              <p className="text-xs text-stone-500">Kelola tamu yang akan datang, sedang menginap, dan proses bersih kamar.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setBookingError(null);
                setShowBookingForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Tambah Booking Tamu
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
            {activeBookings.length === 0 ? (
              <div className="p-8 text-center text-xs text-stone-500">
                Belum ada reservasi tamu yang sedang berjalan.
              </div>
            ) : (
              activeBookings.map((b) => {
                const checkInReadable = formatDateIndo(b.checkInDate);
                const checkOutReadable = formatDateIndo(b.checkOutDate);
                const waMessage = buildGenericBookingWaMessage({
                  businessName: tenant.name,
                  customerName: b.guestName,
                  bookingRef: b.bookingCode,
                  summaryLine: `${b.unitName} (${checkInReadable} s/d ${checkOutReadable}, ${b.durationCount} ${
                    b.bookingMode === 'PER_MALAM' ? 'malam' : 'slot jam'
                  }).`,
                  totalAmount: b.guestTotalPaid,
                });
                return (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-stone-900">{b.bookingCode}</span>
                        <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                          {b.otaChannel === 'DIRECT' ? 'Pesan Langsung' : b.otaChannel}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            b.status === 'CLEANING' ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {formatVerticalStatusLabel(b.status)}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-stone-900">
                        {b.guestName} · {b.unitName}
                      </div>
                      <div className="text-xs text-stone-600">
                        {checkInReadable} s/d {checkOutReadable} ({b.durationCount}{' '}
                        {b.bookingMode === 'PER_MALAM' ? 'malam' : 'slot jam'})
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {b.status === 'BOOKED' && (
                        <button
                          type="button"
                          onClick={() => advanceBookingStatus(b, 'CHECK_IN')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Check-In Tamu
                        </button>
                      )}
                      {b.status === 'CHECK_IN' && (
                        <button
                          type="button"
                          onClick={() => advanceBookingStatus(b, 'CLEANING')}
                          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                        >
                          Check-Out &amp; Bersihkan
                        </button>
                      )}
                      {b.status === 'CLEANING' && (
                        <button
                          type="button"
                          onClick={() => advanceBookingStatus(b, 'CHECK_OUT')}
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          Selesai Bersih
                        </button>
                      )}
                      <UnifiedWaActionButton
                        customerPhone={b.guestPhone}
                        customerName={b.guestName}
                        message={waMessage}
                        modalTitle={`Kirim Info Booking - ${b.bookingCode}`}
                        documentType="ORDER"
                        referenceNo={b.bookingCode}
                        label="WA Tamu"
                        variant="outline"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {section === 'billing' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="text-xs font-medium text-stone-500">Total Sewa Kamar</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-stone-900">
                {formatRupiah(totals.gross)}
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="text-xs font-medium text-stone-500">Potongan Aplikasi</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-700">
                -{formatRupiah(totals.ota)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <div className="text-xs font-semibold text-emerald-800">
                Pajak Daerah ({regionalTaxInfo.applies ? regionalTaxInfo.ratePercentLabel : 'Bebas'})
              </div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-900">
                {formatRupiah(totals.pbjt)}
              </div>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="text-xs font-medium text-stone-500">Bersih Diterima Pemilik</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700">
                {formatRupiah(totals.net)}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
            <div className="border-b border-stone-200 bg-stone-50 px-4 py-3 text-sm font-bold text-stone-900">
              Rincian Tagihan &amp; Pembayaran Tamu ({bookings.length})
            </div>
            {bookings.length === 0 ? (
              <div className="p-8 text-center text-xs text-stone-500">Belum ada data tagihan tamu.</div>
            ) : (
              bookings.map((b) => {
                const timing = classifyPaymentTiming(b.checkInDate, hsTodayIso);
                return (
                  <div key={b.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-stone-900">{b.bookingCode}</span>
                        <span className="text-sm font-semibold text-stone-900">
                          {b.guestName} · {b.unitName}
                        </span>
                        <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${timing.badgeClass}`}>
                          {timing.badgeLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-stone-600">
                        <span>Sewa: <strong className="font-mono">{formatRupiah(b.grossRoomRevenue)}</strong></span>
                        <span>Pajak Daerah: <strong className="font-mono">{formatRupiah(b.pbjtTaxAmount)}</strong></span>
                        <span className="text-emerald-700">Bersih Pemilik: <strong className="font-mono">{formatRupiah(b.ownerNetRevenue)}</strong></span>
                      </div>
                    </div>
                    {b.status !== 'CHECK_OUT' && (
                      <button
                        type="button"
                        onClick={() => openPayModal(b)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${timing.buttonClass}`}
                      >
                        {timing.buttonLabel}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      <ModalShell
        open={showBookingForm}
        onClose={() => {
          setBookingError(null);
          setShowBookingForm(false);
        }}
        headerId="homestay-add-booking-modal"
        title="Catat Booking Homestay / Villa"
        subtitle="Deposit bersifat opsional dan pajak daerah dihitung otomatis."
        maxWidthClass="max-w-lg"
        error={bookingError}
        onDismissError={() => setBookingError(null)}
      >
        <form onSubmit={handleAddBooking} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-stone-700">Unit Kamar / Villa</label>
              <select
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({formatRupiah(u.nightlyRate)}/malam)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Tamu</label>
              <input
                type="text"
                required
                maxLength={80}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
              <FieldCharCounter value={guestName} min={2} max={80} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">No. WhatsApp (Opsional)</label>
              <input
                type="text"
                maxLength={20}
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="0812-xxxx-xxxx"
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
              <FieldCharCounter value={guestPhone} max={20} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Mode Sewa</label>
              <select
                value={bookingMode}
                onChange={(e) => setBookingMode(e.target.value as 'PER_MALAM' | 'PER_SLOT_JAM')}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              >
                <option value="PER_MALAM">Per Malam</option>
                <option value="PER_SLOT_JAM">Per Slot Jam (Transit)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Jumlah {bookingMode === 'PER_MALAM' ? 'Malam' : 'Slot Jam'}
              </label>
              <input
                type="number"
                min="1"
                value={durationCount}
                onChange={(e) => setDurationCount(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Check-In</label>
              <input
                type="date"
                value={checkInDate}
                onChange={(e) => setCheckInDate(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Check-Out</label>
              <input
                type="date"
                value={checkOutDate}
                onChange={(e) => setCheckOutDate(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Sumber Pesanan</label>
              <select
                value={otaChannel}
                onChange={(e) => setOtaChannel(e.target.value as HomestayBooking['otaChannel'])}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              >
                <option value="DIRECT">Pesan Langsung (0% Potongan)</option>
                <option value="TRAVELOKA">Traveloka</option>
                <option value="AIRBNB">Airbnb</option>
                <option value="TIKET_COM">Tiket.com</option>
                <option value="BOOKING_COM">Booking.com</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Deposit (Opsional, Rp)</label>
              <input
                type="number"
                min="0"
                placeholder="Boleh dikosongkan"
                value={optionalDeposit}
                onChange={(e) => setOptionalDeposit(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            {otaChannel !== 'DIRECT' && (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-stone-700">Potongan Aplikasi (%)</label>
                <input
                  type="number"
                  min="0"
                  max="40"
                  value={otaRatePct}
                  onChange={(e) => setOtaRatePct(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
                />
              </div>
            )}
          </div>

          <div className="space-y-1 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-stone-600">Harga Sewa Kamar</span>
              <span className="font-mono font-semibold tabular-nums">{formatRupiah(liveCalc.grossRoomRevenue)}</span>
            </div>
            {otaChannel !== 'DIRECT' && (
              <div className="flex justify-between text-amber-700">
                <span>Potongan Aplikasi ({otaChannel})</span>
                <span className="font-mono font-semibold tabular-nums">-{formatRupiah(liveCalc.otaCommissionAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-emerald-800">
              <span>Pajak Daerah ({regionalTaxInfo.regionName})</span>
              <span className="font-mono font-semibold tabular-nums">+{formatRupiah(liveCalc.pbjtTaxAmount)}</span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-bold text-stone-900">
              <span>Bersih Diterima Pemilik</span>
              <span className="font-mono tabular-nums text-emerald-700">{formatRupiah(liveCalc.ownerNetRevenue)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowBookingForm(false)}
              className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Simpan Booking
            </button>
          </div>
        </form>
      </ModalShell>

      <ModalShell
        open={Boolean(payBooking)}
        onClose={() => {
          setPayError(null);
          setPayBooking(null);
        }}
        headerId="homestay-pay-modal"
        title={`Catat Pembayaran — ${payBooking?.bookingCode ?? ''}`}
        subtitle="Gunakan form ini untuk mencatat pelunasan baik lebih awal maupun lewat waktu. Denda bersifat opsional."
        maxWidthClass="max-w-md"
        error={payError}
        onDismissError={() => setPayError(null)}
      >
        {payBooking && (
          <form onSubmit={handleConfirmPayment} className="space-y-3.5">
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs space-y-1">
              <div className="font-semibold text-stone-900">{payBooking.guestName} · {payBooking.unitName}</div>
              <div className="text-stone-600">Check-In: {formatDateIndo(payBooking.checkInDate)}</div>
              <div className="text-stone-600">Total Tagihan: <strong className="font-mono">{formatRupiah(payBooking.guestTotalPaid)}</strong></div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Tanggal Pembayaran</label>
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
              Tambahkan Denda / Biaya Keterlambatan (Opsional)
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
                onClick={() => setPayBooking(null)}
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

export function SewaLapanganModule({ section = 'courts' }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps, regionalTaxRegistry } = useApp();
  const tenant = activeWorkspace.tenant;
  const ops = activeWorkspace.verticalOps ?? {};
  const courts = ops.sportsCourts ?? [];
  const bookings = ops.courtBookings ?? [];
  const regionalTaxInfo = resolveEffectiveRegionalTax(
    'SEWA_LAPANGAN',
    tenant.settings.regionalTax,
    regionalTaxRegistry
  );
  const todayIso = getTodayIsoDate();

  const [sportFilter, setSportFilter] = useState<'ALL' | 'BADMINTON' | 'FUTSAL' | 'PADEL'>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const [courtId, setCourtId] = useState(courts[0]?.id ?? '');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [bookingDate, setBookingDate] = useState(() => getTodayIsoDate());
  const [startHourNum, setStartHourNum] = useState('19');
  const [durationHours, setDurationHours] = useState('2');
  const [equipmentFee, setEquipmentFee] = useState('');
  const [dpAmount, setDpAmount] = useState('');

  const [settleTarget, setSettleTarget] = useState<CourtBooking | null>(null);
  const [settleDate, setSettleDate] = useState(todayIso);
  const [applyLateFee, setApplyLateFee] = useState(false);
  const [lateFeeAmount, setLateFeeAmount] = useState('0');
  const [settleError, setSettleError] = useState<string | null>(null);

  const filteredBookings = bookings.filter((b) =>
    sportFilter === 'ALL' ? true : b.sportType === sportFilter
  );

  const handleAddBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setConflictMsg(null);
    const chosenCourt = courts.find((c) => c.id === courtId) ?? courts[0];
    if (!chosenCourt) {
      setConflictMsg('Pilih lapangan terlebih dahulu.');
      return;
    }
    if (customerName.trim().length < 2) {
      setConflictMsg('Nama pemesan minimal 2 karakter.');
      return;
    }

    const startH = Math.max(6, Math.min(23, Number(startHourNum) || 19));
    const durH = Math.max(1, Math.min(6, Number(durationHours) || 1));

    if (
      hasCourtSlotConflict(bookings, {
        courtId: chosenCourt.id,
        bookingDate,
        startHour: startH,
        durationHours: durH,
      })
    ) {
      setConflictMsg(
        `Jadwal sudah terisi! ${chosenCourt.name} pada ${formatDateIndo(bookingDate)} jam ${formatHourRange(
          startH,
          durH
        )} sudah dipesan.`
      );
      return;
    }

    const calc = calculateCourtBookingAmounts({
      hourlyRate: chosenCourt.hourlyRate,
      durationHours: durH,
      equipmentFee: String(normalizeOptionalDeposit(equipmentFee)),
      dpAmount: String(normalizeOptionalDeposit(dpAmount)),
    });

    const newBooking: CourtBooking = {
      id: `cb-${Date.now()}`,
      bookingCode: `CRT-${String(bookings.length + 1).padStart(3, '0')}`,
      courtId: chosenCourt.id,
      courtName: chosenCourt.name,
      sportType: chosenCourt.sportType,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || '-',
      bookingDate,
      startHour: startH,
      durationHours: durH,
      equipmentFee: String(normalizeOptionalDeposit(equipmentFee)),
      totalAmount: calc.totalAmount,
      dpAmount: calc.dpAmount,
      remainingAmount: calc.remainingAmount,
      status: Number(calc.remainingAmount) <= 0 ? 'LUNAS' : 'BOOKED_DP',
      createdAt: new Date().toISOString(),
    };

    updateVerticalOps(
      (prev) => ({
        ...prev,
        courtBookings: [newBooking, ...(prev.courtBookings ?? [])],
      }),
      Number(calc.dpAmount) > 0
        ? {
            grossAmount: calc.dpAmount,
            description: `DP Booking ${chosenCourt.name} (${customerName.trim()} · ${bookingDate} ${formatHourRange(
              startH,
              durH
            )})`,
          }
        : undefined
    );
    setShowForm(false);
    setCustomerName('');
    setCustomerPhone('');
    setEquipmentFee('');
    setDpAmount('');
  };

  const openSettleModal = (booking: CourtBooking) => {
    setSettleTarget(booking);
    setSettleDate(todayIso);
    setApplyLateFee(false);
    setLateFeeAmount('0');
    setSettleError(null);
  };

  const handleConfirmSettle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const fee = applyLateFee ? new Decimal(lateFeeAmount || '0') : new Decimal(0);
    if (fee.lt(0)) {
      setSettleError('Nominal tambahan / denda tidak boleh negatif.');
      return;
    }
    const payTotal = new Decimal(settleTarget.remainingAmount || '0').plus(fee);
    updateVerticalOps(
      (prev) => ({
        ...prev,
        courtBookings: (prev.courtBookings ?? []).map((b) =>
          b.id === settleTarget.id
            ? {
                ...b,
                totalAmount: new Decimal(b.totalAmount || '0').plus(fee).toFixed(4),
                dpAmount: new Decimal(b.totalAmount || '0').plus(fee).toFixed(4),
                remainingAmount: '0.0000',
                status: 'LUNAS',
              }
            : b
        ),
      }),
      payTotal.gt(0)
        ? {
            grossAmount: payTotal.toFixed(4),
            description: `Pelunasan Sewa ${settleTarget.courtName} (${settleTarget.customerName})`,
          }
        : undefined
    );
    setSettleTarget(null);
  };

  return (
    <div className="space-y-5">
      {section === 'courts' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-stone-900">Daftar Lapangan &amp; Tarif</h2>
              <p className="text-xs text-stone-500">Lihat jenis lapangan dan tarif sewa per jam.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setConflictMsg(null);
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Booking Slot Lapangan
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {courts.map((c) => (
              <div key={c.id} className="rounded-xl border border-stone-200 bg-white p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  {c.sportType}
                </div>
                <div className="mt-0.5 text-sm font-bold text-stone-900">{c.name}</div>
                <div className="mt-2 font-mono text-sm font-bold tabular-nums text-stone-800">
                  {formatRupiah(c.hourlyRate)}
                  <span className="font-sans text-xs font-normal text-stone-500"> / jam</span>
                </div>
              </div>
            ))}
          </div>

          {regionalTaxInfo.applies && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
              <strong>Pajak Daerah ({regionalTaxInfo.regionName}):</strong>{' '}
              {regionalTaxInfo.taxLabel} ({regionalTaxInfo.ratePercentLabel}).
            </div>
          )}
        </>
      )}

      {section === 'bookings' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'BADMINTON', 'FUTSAL', 'PADEL'] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSportFilter(sp)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    sportFilter === sp
                      ? 'bg-emerald-600 text-white'
                      : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  {sp === 'ALL' ? 'Semua Lapangan' : sp}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setConflictMsg(null);
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Booking Slot Lapangan
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
            {filteredBookings.length === 0 ? (
              <div className="p-8 text-center text-xs text-stone-500">Belum ada jadwal main pada filter ini.</div>
            ) : (
              filteredBookings.map((b) => {
                const slotRange = formatHourRange(b.startHour, b.durationHours);
                const dateReadable = formatDateIndo(b.bookingDate);
                const waMessage = buildGenericBookingWaMessage({
                  businessName: tenant.name,
                  customerName: b.customerName,
                  bookingRef: `${b.courtName} (${dateReadable})`,
                  summaryLine: `Jam main ${slotRange}. Sisa bayar: ${formatRupiah(b.remainingAmount)}.`,
                  totalAmount: b.totalAmount,
                });
                return (
                  <div key={b.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-stone-900">{b.courtName}</span>
                        <span className="text-xs font-semibold text-stone-700">
                          {dateReadable} · <span className="font-mono">{slotRange}</span>
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-stone-600">
                        Pemesan: <strong>{b.customerName}</strong> ({b.customerPhone})
                      </div>
                    </div>
                    <UnifiedWaActionButton
                      customerPhone={b.customerPhone}
                      customerName={b.customerName}
                      message={waMessage}
                      modalTitle={`Kirim Info Jadwal - ${b.courtName}`}
                      documentType="ORDER"
                      referenceNo={b.bookingCode}
                      label="WA Pemesan"
                      variant="outline"
                    />
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {section === 'billing' && (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
          <div className="border-b border-stone-200 bg-stone-50 px-4 py-3 text-sm font-bold text-stone-900">
            Tagihan DP &amp; Pelunasan Lapangan ({bookings.length})
          </div>
          {bookings.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">Belum ada tagihan lapangan.</div>
          ) : (
            bookings.map((b) => {
              const timing = classifyPaymentTiming(b.bookingDate, todayIso);
              const isPaid = b.status === 'LUNAS' || b.status === 'SELESAI';
              return (
                <div key={b.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-stone-900">{b.customerName}</span>
                      <span className="text-xs text-stone-600">
                        {b.courtName} · {formatDateIndo(b.bookingDate)}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          isPaid ? 'bg-emerald-50 text-emerald-700' : timing.badgeClass
                        }`}
                      >
                        {isPaid ? 'Lunas' : timing.badgeLabel}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-stone-600">
                      Total: <span className="font-mono">{formatRupiah(b.totalAmount)}</span> · DP:{' '}
                      <span className="font-mono">{formatRupiah(b.dpAmount)}</span> · Sisa:{' '}
                      <strong className="font-mono text-stone-900">{formatRupiah(b.remainingAmount)}</strong>
                    </div>
                  </div>
                  {!isPaid && (
                    <button
                      type="button"
                      onClick={() => openSettleModal(b)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${timing.buttonClass}`}
                    >
                      {timing.buttonLabel}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      <ModalShell
        open={showForm}
        onClose={() => {
          setConflictMsg(null);
          setShowForm(false);
        }}
        headerId="court-booking-modal"
        title="Booking Slot Lapangan"
        subtitle="Sistem otomatis mengecek bentrok jadwal. DP bersifat opsional."
        maxWidthClass="max-w-lg"
        error={conflictMsg}
        onDismissError={() => setConflictMsg(null)}
      >
        <form onSubmit={handleAddBooking} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-stone-700">Lapangan</label>
              <select
                value={courtId}
                onChange={(e) => setCourtId(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              >
                {courts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.sportType}) - {formatRupiah(c.hourlyRate)}/jam
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Pemesan / Tim</label>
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
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">No. WhatsApp (Opsional)</label>
              <input
                type="text"
                maxLength={20}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
              <FieldCharCounter value={customerPhone} max={20} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Tanggal Main</label>
              <input
                type="date"
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Jam Mulai</label>
                <select
                  value={startHourNum}
                  onChange={(e) => setStartHourNum(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-2.5 py-2 font-mono text-sm"
                >
                  {Array.from({ length: 17 }, (_, i) => i + 7).map((h) => (
                    <option key={h} value={String(h)}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Durasi (Jam)</label>
                <input
                  type="number"
                  min="1"
                  max="6"
                  value={durationHours}
                  onChange={(e) => setDurationHours(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 px-2.5 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Sewa Alat / Kantin (Opsional)</label>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={equipmentFee}
                onChange={(e) => setEquipmentFee(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">DP / Deposit (Opsional)</label>
              <input
                type="number"
                min="0"
                placeholder="Boleh dikosongkan"
                value={dpAmount}
                onChange={(e) => setDpAmount(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Simpan Jadwal Booking
            </button>
          </div>
        </form>
      </ModalShell>

      <ModalShell
        open={Boolean(settleTarget)}
        onClose={() => {
          setSettleError(null);
          setSettleTarget(null);
        }}
        headerId="court-settle-modal"
        title={`Catat Pelunasan — ${settleTarget?.courtName ?? ''}`}
        subtitle="Isian seragam untuk bayar lebih awal maupun sesudah jadwal main. Denda bersifat opsional."
        maxWidthClass="max-w-md"
        error={settleError}
        onDismissError={() => setSettleError(null)}
      >
        {settleTarget && (
          <form onSubmit={handleConfirmSettle} className="space-y-3.5">
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs space-y-1">
              <div className="font-semibold text-stone-900">{settleTarget.customerName}</div>
              <div className="text-stone-600">
                Jadwal: {formatDateIndo(settleTarget.bookingDate)} · {formatHourRange(settleTarget.startHour, settleTarget.durationHours)}
              </div>
              <div className="text-stone-600">
                Sisa Tagihan: <strong className="font-mono text-stone-900">{formatRupiah(settleTarget.remainingAmount)}</strong>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Tanggal Bayar</label>
              <input
                type="date"
                required
                value={settleDate}
                onChange={(e) => setSettleDate(e.target.value)}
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
              Tambahkan Biaya Keterlambatan / Overtime (Opsional)
            </label>
            {applyLateFee && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Nominal Tambahan / Denda (Rp)</label>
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
                onClick={() => setSettleTarget(null)}
                className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Simpan Pelunasan
              </button>
            </div>
          </form>
        )}
      </ModalShell>
    </div>
  );
}

export function SewaGarasiModule({ section = 'slots' }: { section?: string }) {
  const { activeWorkspace, updateVerticalOps, regionalTaxRegistry } = useApp();
  const tenant = activeWorkspace.tenant;
  const ops = activeWorkspace.verticalOps ?? {};
  const slots = ops.garageSlots ?? [];
  const regionalTaxInfo = resolveEffectiveRegionalTax(
    'SEWA_GARASI',
    tenant.settings.regionalTax,
    regionalTaxRegistry
  );
  const todayIso = getTodayIsoDate();

  const [assignSlot, setAssignSlot] = useState<GarageSlot | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [carModel, setCarModel] = useState('');
  const [dueDate, setDueDate] = useState(addMonthsIsoDate(getTodayIsoDate(), 1));
  const [optionalDeposit, setOptionalDeposit] = useState('');

  const [paySlot, setPaySlot] = useState<GarageSlot | null>(null);
  const [payDate, setPayDate] = useState(todayIso);
  const [applyLateFee, setApplyLateFee] = useState(false);
  const [lateFeeAmount, setLateFeeAmount] = useState('0');
  const [payError, setPayError] = useState<string | null>(null);

  const occupiedSlots = useMemo(() => slots.filter((s) => s.status === 'TERISI'), [slots]);

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAssignError(null);
    if (!assignSlot) return;
    if (tenantName.trim().length < 2) {
      setAssignError('Nama penyewa minimal 2 karakter.');
      return;
    }
    if (plateNumber.trim().length < 3) {
      setAssignError('Plat nomor kendaraan wajib diisi.');
      return;
    }
    const cleanDeposit = normalizeOptionalDeposit(optionalDeposit);
    updateVerticalOps(
      (prev) => ({
        ...prev,
        garageSlots: (prev.garageSlots ?? []).map((s) =>
          s.id === assignSlot.id
            ? {
                ...s,
                status: 'TERISI',
                tenantName: tenantName.trim(),
                tenantPhone: tenantPhone.trim(),
                plateNumber: plateNumber.trim().toUpperCase(),
                carModel: carModel.trim(),
                nextDueDate: dueDate,
                paymentStatus: 'LUNAS',
              }
            : s
        ),
      }),
      {
        grossAmount: new Decimal(assignSlot.monthlyRate).plus(cleanDeposit).toFixed(4),
        description: `Sewa Garasi ${assignSlot.slotCode} (${tenantName.trim()} - ${plateNumber.trim().toUpperCase()})`,
      }
    );
    setAssignSlot(null);
    setTenantName('');
    setTenantPhone('');
    setPlateNumber('');
    setCarModel('');
    setOptionalDeposit('');
  };

  const openPayModal = (slot: GarageSlot) => {
    setPaySlot(slot);
    setPayDate(todayIso);
    setApplyLateFee(false);
    setLateFeeAmount('0');
    setPayError(null);
  };

  const handleConfirmPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySlot) return;
    const fee = applyLateFee ? new Decimal(lateFeeAmount || '0') : new Decimal(0);
    if (fee.lt(0)) {
      setPayError('Nominal denda tidak boleh negatif.');
      return;
    }
    const nextMonthDue = addMonthsIsoDate(paySlot.nextDueDate || todayIso, 1);
    const totalPay = new Decimal(paySlot.monthlyRate || '0').plus(fee);
    updateVerticalOps(
      (prev) => ({
        ...prev,
        garageSlots: (prev.garageSlots ?? []).map((s) =>
          s.id === paySlot.id ? { ...s, paymentStatus: 'LUNAS', nextDueDate: nextMonthDue } : s
        ),
      }),
      {
        grossAmount: totalPay.toFixed(4),
        description: `Pembayaran Sewa Garasi ${paySlot.slotCode} (${paySlot.tenantName})`,
      }
    );
    setPaySlot(null);
  };

  const handleReleaseSlot = (slot: GarageSlot) => {
    updateVerticalOps((prev) => ({
      ...prev,
      garageSlots: (prev.garageSlots ?? []).map((s) =>
        s.id === slot.id
          ? {
              ...s,
              status: 'KOSONG',
              tenantName: undefined,
              tenantPhone: undefined,
              plateNumber: undefined,
              carModel: undefined,
              nextDueDate: undefined,
              paymentStatus: undefined,
            }
          : s
      ),
    }));
  };

  return (
    <div className="space-y-4">
      {section === 'slots' && (
        <>
          <div>
            <h2 className="text-base font-bold text-stone-900">Peta Petak Garasi ({slots.length})</h2>
            <p className="text-xs text-stone-500">Lihat petak kosong dan isi penyewa baru.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {slots.map((s) => (
              <div key={s.id} className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-bold text-stone-900">Slot {s.slotCode}</div>
                    <div className="text-xs text-stone-500">{formatVerticalStatusLabel(s.slotType)}</div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      s.status === 'KOSONG'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-stone-100 text-stone-800'
                    }`}
                  >
                    {s.status === 'KOSONG' ? 'Kosong' : 'Terisi'}
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                  <div className="font-mono text-xs font-bold tabular-nums text-stone-900">
                    {formatRupiah(s.monthlyRate)}/bln
                  </div>
                  {s.status === 'KOSONG' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAssignError(null);
                        setAssignSlot(s);
                      }}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Isi Penyewa
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleReleaseSlot(s)}
                      className="rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {section === 'tenants' && (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
          <div className="border-b border-stone-200 bg-stone-50 px-4 py-3 text-sm font-bold text-stone-900">
            Daftar Penyewa &amp; Kendaraan Aktif ({occupiedSlots.length})
          </div>
          {occupiedSlots.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500">Belum ada penyewa garasi aktif.</div>
          ) : (
            occupiedSlots.map((s) => (
              <div key={s.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-bold text-stone-900">
                    Slot {s.slotCode} · {s.tenantName}
                  </div>
                  <div className="text-xs text-stone-600">
                    <span className="font-mono font-semibold">{s.plateNumber}</span> · {s.carModel || '-'} · WA: {s.tenantPhone || '-'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleReleaseSlot(s)}
                  className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
                >
                  Kosongkan Slot
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'billing' && (
        <>
          {regionalTaxInfo.applies && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
              <strong>Pajak Daerah ({regionalTaxInfo.regionName}):</strong>{' '}
              {regionalTaxInfo.taxLabel} ({regionalTaxInfo.ratePercentLabel}).
            </div>
          )}
          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
            <div className="border-b border-stone-200 bg-stone-50 px-4 py-3 text-sm font-bold text-stone-900">
              Tagihan Sewa Bulanan ({occupiedSlots.length})
            </div>
            {occupiedSlots.length === 0 ? (
              <div className="p-8 text-center text-xs text-stone-500">Belum ada tagihan sewa garasi.</div>
            ) : (
              occupiedSlots.map((s) => {
                const dueReadable = s.nextDueDate ? formatDateIndo(s.nextDueDate) : 'Bulan ini';
                const timing = classifyPaymentTiming(s.nextDueDate || todayIso, todayIso);
                const waMessage = s.tenantName
                  ? buildDueReminderWaMessage({
                      businessName: tenant.name,
                      customerName: s.tenantName,
                      itemLabel: `Sewa Garasi Slot ${s.slotCode} (${s.plateNumber ?? ''})`,
                      dueDate: dueReadable,
                      amountDue: s.monthlyRate,
                    })
                  : '';
                return (
                  <div key={s.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-stone-900">Slot {s.slotCode}</span>
                        <span className="text-sm font-bold text-stone-900">{s.tenantName}</span>
                        <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${timing.badgeClass}`}>
                          {timing.badgeLabel}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-stone-600">
                        Jatuh tempo: <strong className="text-stone-900">{dueReadable}</strong> · Tarif:{' '}
                        <span className="font-mono font-semibold">{formatRupiah(s.monthlyRate)}/bln</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openPayModal(s)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${timing.buttonClass}`}
                      >
                        {timing.buttonLabel}
                      </button>
                      {s.tenantName && (
                        <UnifiedWaActionButton
                          customerPhone={s.tenantPhone}
                          customerName={s.tenantName}
                          message={waMessage}
                          modalTitle={`Ingatkan Sewa Garasi - Slot ${s.slotCode}`}
                          documentType="INVOICE"
                          referenceNo={`GRS-${s.slotCode}`}
                          label="WA"
                          variant="outline"
                        />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      <ModalShell
        open={Boolean(assignSlot)}
        onClose={() => {
          setAssignError(null);
          setAssignSlot(null);
        }}
        headerId="garage-assign-modal"
        title={`Isi Penyewa Slot ${assignSlot?.slotCode ?? ''}`}
        subtitle="Deposit bersifat opsional, boleh dikosongkan."
        maxWidthClass="max-w-md"
        error={assignError}
        onDismissError={() => setAssignError(null)}
      >
        <form onSubmit={handleAssignSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Nama Penyewa</label>
            <input
              type="text"
              required
              maxLength={80}
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
            />
            <FieldCharCounter value={tenantName} min={2} max={80} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">No. WhatsApp (Opsional)</label>
            <input
              type="text"
              maxLength={20}
              value={tenantPhone}
              onChange={(e) => setTenantPhone(e.target.value)}
              className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
            />
            <FieldCharCounter value={tenantPhone} max={20} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Plat Nomor</label>
              <input
                type="text"
                required
                maxLength={15}
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                placeholder="B 1234 XYZ"
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm uppercase"
              />
              <FieldCharCounter value={plateNumber} min={3} max={15} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Jenis Mobil (Opsional)</label>
              <input
                type="text"
                maxLength={40}
                value={carModel}
                onChange={(e) => setCarModel(e.target.value)}
                placeholder="Honda Brio"
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Jatuh Tempo Berikutnya</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Deposit (Opsional, Rp)</label>
              <input
                type="number"
                min="0"
                placeholder="Boleh kosong"
                value={optionalDeposit}
                onChange={(e) => setOptionalDeposit(e.target.value)}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssignSlot(null)}
              className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Simpan &amp; Terima Sewa
            </button>
          </div>
        </form>
      </ModalShell>

      <ModalShell
        open={Boolean(paySlot)}
        onClose={() => {
          setPayError(null);
          setPaySlot(null);
        }}
        headerId="garage-pay-modal"
        title={`Catat Pembayaran — Slot ${paySlot?.slotCode ?? ''}`}
        subtitle="Isian seragam untuk bayar lebih awal maupun lewat jatuh tempo. Denda bersifat opsional."
        maxWidthClass="max-w-md"
        error={payError}
        onDismissError={() => setPayError(null)}
      >
        {paySlot && (
          <form onSubmit={handleConfirmPay} className="space-y-3.5">
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs space-y-1">
              <div className="font-semibold text-stone-900">{paySlot.tenantName} ({paySlot.plateNumber})</div>
              <div className="text-stone-600">
                Jatuh tempo saat ini: <strong>{paySlot.nextDueDate ? formatDateIndo(paySlot.nextDueDate) : '-'}</strong>
              </div>
              <div className="text-stone-600">
                Tarif Bulanan: <strong className="font-mono text-stone-900">{formatRupiah(paySlot.monthlyRate)}</strong>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Tanggal Pembayaran</label>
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
                onClick={() => setPaySlot(null)}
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
