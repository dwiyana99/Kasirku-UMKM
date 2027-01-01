import React, { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  CheckCircle2,
  PackagePlus,
  Plus,
  Scale,
  ShieldAlert,
  Sprout,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ModalShell } from '../components/ui/ModalShell';
import { FieldCharCounter } from '../components/ui/FormFieldMeta';
import { useApp } from '../context/AppContext';
import { formatRupiah } from '../lib/pos/checkout-service';
import { formatDateIndo } from '../lib/date/indonesia-date';
import type { AgroBatch, AgroBatchUsage } from '../types/domain';

export type AgroSectionKey = 'batches' | 'usage' | 'harvest';

export function AgroManagementPage({ section = 'batches' }: { section?: AgroSectionKey }) {
  const {
    activeWorkspace,
    createAgroBatch,
    updateAgroMortality,
    addAgroBatchUsage,
    harvestAgroBatch,
  } = useApp();

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [batchModalError, setBatchModalError] = useState<string | null>(null);
  const [usageModalError, setUsageModalError] = useState<string | null>(null);
  const [harvestModalError, setHarvestModalError] = useState<string | null>(null);
  const statusFilter: 'ALL' | 'ACTIVE' | 'HARVESTED' =
    section === 'harvest' ? 'HARVESTED' : 'ACTIVE';

  // Create Batch Modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchName, setBatchName] = useState('');
  const [agroType, setAgroType] = useState<AgroBatch['agroType']>('TERNAK');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [initialQty, setInitialQty] = useState('1000');
  const [batchUnit, setBatchUnit] = useState('Ekor');
  const [batchNotes, setBatchNotes] = useState('');

  // Record Usage Modal
  const [usageBatch, setUsageBatch] = useState<AgroBatch | null>(null);
  const [usageCategory, setUsageCategory] = useState<AgroBatchUsage['usageCategory']>('PAKAN');
  const [usageProductId, setUsageProductId] = useState('');
  const [usageDesc, setUsageDesc] = useState('');
  const [usageQty, setUsageQty] = useState('5');
  const [usageUnit, setUsageUnit] = useState('Karung');
  const [usageUnitCost, setUsageUnitCost] = useState('420000');

  // Harvest Modal
  const [harvestBatch, setHarvestBatch] = useState<AgroBatch | null>(null);
  const [targetProductId, setTargetProductId] = useState('');
  const [netHarvestQty, setNetHarvestQty] = useState('1450');
  const [harvestUnit, setHarvestUnit] = useState('Kg');
  const [harvestDate, setHarvestDate] = useState(new Date().toISOString().slice(0, 10));

  const batches = activeWorkspace.agroBatches ?? [];
  const rawMaterialProducts = useMemo(
    () => activeWorkspace.products.filter((p) => p.productType === 'RAW_MATERIAL'),
    [activeWorkspace.products]
  );
  const finishedProducts = useMemo(
    () => activeWorkspace.products.filter((p) => p.productType !== 'RAW_MATERIAL'),
    [activeWorkspace.products]
  );

  const filteredBatches = useMemo(
    () => batches.filter((b) => b.status === statusFilter),
    [batches, statusFilter]
  );

  const kpi = useMemo(() => {
    const activeBatches = batches.filter((b) => b.status === 'ACTIVE');
    const harvestedBatches = batches.filter((b) => b.status === 'HARVESTED');
    const wipTotal = activeBatches.reduce(
      (sum, b) => sum.plus(new Decimal(b.accumulatedCost || '0')),
      new Decimal(0)
    );
    const totalInitial = batches.reduce(
      (sum, b) => sum.plus(new Decimal(b.initialQty || '0')),
      new Decimal(0)
    );
    const totalMortality = batches.reduce(
      (sum, b) => sum.plus(new Decimal(b.mortalityQty || '0')),
      new Decimal(0)
    );
    const mortalityRatePct = totalInitial.gt(0)
      ? totalMortality.div(totalInitial).times(100).toFixed(1)
      : '0.0';

    return {
      activeCount: activeBatches.length,
      harvestedCount: harvestedBatches.length,
      wipTotal: wipTotal.toFixed(4),
      mortalityRatePct,
    };
  }, [batches]);

  const previewHarvestHpp = useMemo(() => {
    if (!harvestBatch) return null;
    try {
      const qty = new Decimal(netHarvestQty || '0');
      const cost = new Decimal(harvestBatch.accumulatedCost || '0');
      if (qty.lte(0) || cost.lte(0)) return null;
      return cost.div(qty).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(4);
    } catch {
      return null;
    }
  }, [harvestBatch, netHarvestQty]);

  const handleCreateBatch = (e: React.FormEvent) => {
    e.preventDefault();
    setBatchModalError(null);
    if (!batchName.trim() || batchName.trim().length < 2) {
      setBatchModalError('Nama siklus/blok wajib diisi minimal 2 karakter.');
      return;
    }
    let parsedInitialQty: Decimal;
    try {
      parsedInitialQty = new Decimal(initialQty || '0');
    } catch {
      setBatchModalError('Jumlah bibit/populasi awal harus berupa angka valid.');
      return;
    }
    if (!parsedInitialQty.isFinite() || parsedInitialQty.lte(0)) {
      setBatchModalError('Jumlah bibit/populasi awal harus lebih dari 0.');
      return;
    }
    try {
      createAgroBatch({
        name: batchName.trim(),
        agroType,
        startDate,
        initialQty: parsedInitialQty.toFixed(4),
        unit: batchUnit.trim() || 'Ekor',
        notes: batchNotes.trim() || undefined,
      });
      setBatchModalOpen(false);
      setBatchName('');
      setBatchNotes('');
      setFeedback({ type: 'success', text: `Siklus ${batchName.trim()} berhasil dimulai.` });
    } catch (err) {
      setBatchModalError(err instanceof Error ? err.message : 'Gagal membuat siklus baru.');
    }
  };

  const handleRecordUsage = (e: React.FormEvent) => {
    e.preventDefault();
    setUsageModalError(null);
    if (!usageBatch) return;
    let parsedQty: Decimal;
    let parsedUnitCost: Decimal;
    try {
      parsedQty = new Decimal(usageQty || '0');
      parsedUnitCost = new Decimal(usageUnitCost || '0');
    } catch {
      setUsageModalError('Jumlah dan biaya satuan harus berupa angka valid.');
      return;
    }
    if (!parsedQty.isFinite() || parsedQty.lte(0)) {
      setUsageModalError('Jumlah pemakaian harus lebih dari 0.');
      return;
    }
    if (!parsedUnitCost.isFinite() || parsedUnitCost.lt(0)) {
      setUsageModalError('Biaya satuan tidak boleh bernilai negatif.');
      return;
    }
    try {
      addAgroBatchUsage({
        batchId: usageBatch.id,
        usageCategory,
        productId: usageProductId || null,
        description: usageDesc.trim() || `${usageCategory} ${usageBatch.name}`,
        qtyUsed: parsedQty.toFixed(4),
        unit: usageUnit.trim() || 'Kg',
        unitCost: parsedUnitCost.toFixed(4),
      });
      setUsageBatch(null);
      setUsageDesc('');
      setFeedback({
        type: 'success',
        text: 'Biaya pakan/pupuk/upah berhasil dicatat ke modal siklus dan laporan keuangan.',
      });
    } catch (err) {
      setUsageModalError(err instanceof Error ? err.message : 'Gagal mencatat pemakaian bahan.');
    }
  };

  const handleHarvestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setHarvestModalError(null);
    if (!harvestBatch || !targetProductId) {
      setHarvestModalError('Pilih produk hasil panen tujuan di gudang terlebih dahulu.');
      return;
    }
    let parsedHarvestQty: Decimal;
    try {
      parsedHarvestQty = new Decimal(netHarvestQty || '0');
    } catch {
      setHarvestModalError('Berat atau jumlah hasil panen harus berupa angka valid.');
      return;
    }
    if (!parsedHarvestQty.isFinite() || parsedHarvestQty.lte(0)) {
      setHarvestModalError('Berat atau jumlah hasil panen harus lebih dari 0.');
      return;
    }
    try {
      const res = harvestAgroBatch({
        batchId: harvestBatch.id,
        targetProductId,
        netHarvestQty: parsedHarvestQty.toFixed(4),
        unit: harvestUnit.trim() || 'Kg',
        harvestDate,
      });
      setHarvestBatch(null);
      setFeedback({
        type: 'success',
        text: `Panen selesai dicatat! Modal rata-rata ${formatRupiah(res.unitHpp)}/${harvestUnit} dan stok otomatis masuk gudang siap jual.`,
      });
    } catch (err) {
      setHarvestModalError(err instanceof Error ? err.message : 'Gagal mencatat panen.');
    }
  };

  const sectionHeader =
    section === 'usage'
      ? {
          title: 'Catat Pakan, Pupuk & Biaya',
          subtitle: 'Catat pengeluaran bibit, pakan, pupuk, dan upah per kandang atau blok lahan aktif.',
        }
      : section === 'harvest'
      ? {
          title: 'Hasil Panen & Modal per Satuan',
          subtitle: 'Lihat siklus yang sudah selesai dipanen beserta hasil bersih dan modal per kg/ekor.',
        }
      : {
          title: 'Siklus Ternak & Lahan Aktif',
          subtitle: 'Pantau populasi, penyusutan, dan total biaya setiap kandang atau blok tanam.',
        };

  return (
    <AppShell
      title={sectionHeader.title}
      subtitle={sectionHeader.subtitle}
      primaryAction={
        section === 'batches' ? (
          <button
            type="button"
            onClick={() => {
              setBatchModalError(null);
              setBatchModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Mulai Siklus Baru</span>
          </button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {feedback && (
          <div
            className={`p-4 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0" />
              )}
              {feedback.text}
            </span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-semibold underline"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Focused 2-card summary strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {section === 'harvest' ? (
            <>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Siklus Selesai Panen</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {kpi.harvestedCount} Siklus
                </p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Rata-rata Susut / Kematian</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
                  {kpi.mortalityRatePct}%
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Siklus Sedang Berjalan</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
                  {kpi.activeCount} Siklus
                </p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Total Biaya Siklus Berjalan</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {formatRupiah(kpi.wipTotal)}
                </p>
              </div>
            </>
          )}
        </div>

        {/* Batch Cards */}
        {filteredBatches.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <Sprout className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">Belum ada siklus produksi</p>
            <p className="text-xs text-slate-500">
              Mulai siklus ternak (Ayam Broiler/Lele) atau blok tanam (Padi/Cabai) untuk melacak HPP panen otomatis.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredBatches.map((batch) => {
              const liveQty = Decimal.max(
                new Decimal(0),
                new Decimal(batch.initialQty || '0').minus(new Decimal(batch.mortalityQty || '0'))
              );
              const lastHarvest = batch.harvests[0];
              return (
                <div
                  key={batch.id}
                  data-testid={`agro-batch-card-${batch.id}`}
                  className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-5"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs text-stone-500">
                        {batch.agroType === 'TERNAK' ? 'Peternakan' : 'Pertanian'} · Mulai{' '}
                        <strong className="text-stone-700">{formatDateIndo(batch.startDate)}</strong> ·{' '}
                        <span
                          className={`font-semibold ${
                            batch.status === 'ACTIVE' ? 'text-emerald-700' : 'text-stone-700'
                          }`}
                        >
                          {batch.status === 'ACTIVE' ? 'Sedang Berjalan' : 'Sudah Dipanen'}
                        </span>
                      </p>
                      <h3 className="text-lg font-bold text-stone-900">{batch.name}</h3>
                      {batch.notes && <p className="text-xs text-stone-500">{batch.notes}</p>}
                    </div>

                    {batch.status === 'ACTIVE' && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setUsageBatch(batch);
                            const firstRaw = rawMaterialProducts[0];
                            if (firstRaw) {
                              setUsageProductId(firstRaw.id);
                              setUsageDesc(firstRaw.name);
                              setUsageUnit(firstRaw.unit);
                              setUsageUnitCost(
                                new Decimal(firstRaw.costPriceAvg || '0').toDecimalPlaces(0).toString()
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                        >
                          <PackagePlus className="w-3.5 h-3.5" />
                          <span>Catat Pakan / Pupuk / Upah</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setHarvestBatch(batch);
                            setTargetProductId(finishedProducts[0]?.id ?? '');
                            setHarvestUnit(finishedProducts[0]?.unit ?? 'Kg');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                        >
                          <Scale className="w-3.5 h-3.5" />
                          <span>Catat Panen &amp; HPP</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Metrics Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
                    <div>
                      <p className="text-xs text-slate-500">Populasi / Bibit Awal</p>
                      <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {new Decimal(batch.initialQty).toDecimalPlaces(0).toString()} {batch.unit}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Mortalitas / Susut</p>
                      {batch.status === 'ACTIVE' ? (
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <input
                            type="number"
                            min="0"
                            aria-label={`Mortalitas ${batch.name}`}
                            defaultValue={new Decimal(batch.mortalityQty).toDecimalPlaces(0).toString()}
                            onBlur={(e) => {
                              const val = e.target.value;
                              if (val !== '') updateAgroMortality(batch.id, val);
                            }}
                            className="w-20 px-2 py-1 text-xs font-mono border border-stone-200 rounded-md"
                          />
                          <span className="text-xs text-stone-500">{batch.unit}</span>
                        </div>
                      ) : (
                        <p className="text-sm font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                          {new Decimal(batch.mortalityQty).toDecimalPlaces(0).toString()} {batch.unit}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs text-stone-500">Estimasi Hidup / Aktif</p>
                      <p className="text-sm font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                        {liveQty.toDecimalPlaces(0).toString()} {batch.unit}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-stone-500">Total Modal Siklus Berjalan</p>
                      <p className="text-sm font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                        {formatRupiah(batch.accumulatedCost)}
                      </p>
                    </div>
                  </div>

                  {/* Harvest Summary Banner if harvested */}
                  {lastHarvest && (
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-bold text-emerald-900">
                          Hasil Panen Tercatat ({formatDateIndo(lastHarvest.harvestDate)}) → {lastHarvest.targetProductName}
                        </p>
                        <p className="text-emerald-800 mt-0.5 font-mono tabular-nums">
                          Panen Bersih: {new Decimal(lastHarvest.netHarvestQty).toDecimalPlaces(2).toString()}{' '}
                          {lastHarvest.unit} · Total Biaya: {formatRupiah(lastHarvest.totalBatchCost)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-emerald-700">Modal per {lastHarvest.unit}</p>
                        <p className="text-base font-bold font-mono tabular-nums text-emerald-950">
                          {formatRupiah(lastHarvest.unitHppComputed)}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Recent Usages Table */}
                  {batch.usages.length > 0 && (
                    <div className="pt-3 border-t border-stone-100">
                      <p className="text-xs font-semibold text-stone-600 mb-2">
                        Riwayat Pemakaian Pakan / Bibit / Pupuk / Upah ({batch.usages.length})
                      </p>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead>
                            <tr className="text-[11px] text-stone-500 border-b border-stone-100">
                              <th className="py-1.5 pr-3">Tanggal</th>
                              <th className="py-1.5 pr-3">Kategori</th>
                              <th className="py-1.5 pr-3">Keterangan</th>
                              <th className="py-1.5 pr-3 text-right">Qty</th>
                              <th className="py-1.5 text-right">Total Biaya</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100">
                            {batch.usages.slice(0, 6).map((u) => (
                              <tr key={u.id}>
                                <td className="py-2 pr-3 font-medium text-stone-600">
                                  {formatDateIndo(u.usageDate)}
                                </td>
                                <td className="py-2 pr-3 font-medium text-stone-700">
                                  {u.usageCategory === 'TENAGA_KERJA'
                                    ? 'Tenaga Kerja'
                                    : u.usageCategory.charAt(0) + u.usageCategory.slice(1).toLowerCase()}
                                </td>
                                <td className="py-2 pr-3 text-stone-800">{u.description}</td>
                                <td className="py-2 pr-3 text-right font-mono tabular-nums text-stone-700">
                                  {new Decimal(u.qtyUsed).toDecimalPlaces(2).toString()} {u.unit}
                                </td>
                                <td className="py-2 text-right font-mono font-semibold tabular-nums text-stone-900">
                                  {formatRupiah(u.totalCost)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Batch Modal */}
      <ModalShell
        open={batchModalOpen}
        onClose={() => {
          setBatchModalOpen(false);
          setBatchModalError(null);
        }}
        headerId="create-agro-batch-title"
        title="Mulai Siklus Ternak / Blok Tanam Baru"
        subtitle="Semua biaya bibit, pakan, pupuk, obat & tenaga kerja akan terakumulasi per siklus ini."
        error={batchModalError}
        onDismissError={() => setBatchModalError(null)}
      >
        <form onSubmit={handleCreateBatch} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Siklus / Blok</label>
              <input
                type="text"
                required
                maxLength={80}
                placeholder="Contoh: Ayam Broiler Batch #5 / Padi Ciherang Blok C"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <FieldCharCounter value={batchName} min={2} max={80} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Agro</label>
              <select
                value={agroType}
                onChange={(e) => setAgroType(e.target.value as AgroBatch['agroType'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="TERNAK">Peternakan (Ayam/Lele/Sapi/Bebek)</option>
                <option value="TANAMAN">Pertanian (Padi/Cabai/Sayur/Sawit)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Qty Bibit / Hewan Awal</label>
              <input
                type="number"
                min="1"
                required
                value={initialQty}
                onChange={(e) => setInitialQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan</label>
              <input
                type="text"
                required
                placeholder="Ekor / Kg / Batang / Ha"
                value={batchUnit}
                onChange={(e) => setBatchUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Kandang / Lahan</label>
            <input
              type="text"
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setBatchModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Simpan Siklus
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Record Usage Modal */}
      <ModalShell
        open={Boolean(usageBatch)}
        onClose={() => {
          setUsageModalError(null);
          setUsageBatch(null);
        }}
        headerId="agro-usage-modal-title"
        title={`Catat Pemakaian Bahan — ${usageBatch?.name ?? ''}`}
        subtitle="Biaya pakan, bibit, pupuk, obat, atau upah otomatis ditambahkan ke total modal siklus ini."
        error={usageModalError}
        onDismissError={() => setUsageModalError(null)}
      >
        <form onSubmit={handleRecordUsage} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori Biaya</label>
              <select
                value={usageCategory}
                onChange={(e) => setUsageCategory(e.target.value as AgroBatchUsage['usageCategory'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="PAKAN">Pakan Ternak</option>
                <option value="BIBIT">Bibit / DOC / Benih</option>
                <option value="PUPUK">Pupuk Pertanian</option>
                <option value="OBAT">Obat / Vitamin / Pestisida</option>
                <option value="TENAGA_KERJA">Tenaga Kerja / Upah Harian</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ambil dari Gudang (Opsional)
              </label>
              <select
                value={usageProductId}
                onChange={(e) => {
                  setUsageProductId(e.target.value);
                  const found = rawMaterialProducts.find((p) => p.id === e.target.value);
                  if (found) {
                    setUsageDesc(found.name);
                    setUsageUnit(found.unit);
                    setUsageUnitCost(
                      new Decimal(found.costPriceAvg || '0').toDecimalPlaces(0).toString()
                    );
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="">-- Input Manual / Tanpa Potong Stok --</option>
                {rawMaterialProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Stok: {new Decimal(p.stockQty).toDecimalPlaces(1).toString()} {p.unit})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Pemakaian</label>
              <input
                type="text"
                required
                placeholder="Contoh: Pakan Starter BR-1 5 Karung"
                value={usageDesc}
                onChange={(e) => setUsageDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Qty Dipakai</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={usageQty}
                onChange={(e) => setUsageQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan</label>
              <input
                type="text"
                required
                value={usageUnit}
                onChange={(e) => setUsageUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Biaya Satuan (Rp)</label>
              <input
                type="number"
                min="0"
                required
                value={usageUnitCost}
                onChange={(e) => setUsageUnitCost(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setUsageBatch(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Simpan Pemakaian Bahan
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Harvest Modal */}
      <ModalShell
        open={Boolean(harvestBatch)}
        onClose={() => {
          setHarvestModalError(null);
          setHarvestBatch(null);
        }}
        headerId="agro-harvest-modal-title"
        title={`Catat Panen & Hitung Modal Otomatis — ${harvestBatch?.name ?? ''}`}
        subtitle="Modal per satuan dihitung dari total biaya siklus dibagi hasil panen bersih, lalu otomatis masuk stok barang jadi."
        error={harvestModalError}
        onDismissError={() => setHarvestModalError(null)}
      >
        <form onSubmit={handleHarvestSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Produk Hasil Panen Tujuan (Gudang)
              </label>
              <select
                required
                value={targetProductId}
                onChange={(e) => {
                  setTargetProductId(e.target.value);
                  const found = finishedProducts.find((p) => p.id === e.target.value);
                  if (found) setHarvestUnit(found.unit);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="">-- Pilih Produk Hasil Panen --</option>
                {finishedProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Satuan: {p.unit} · Harga Jual: {formatRupiah(p.sellingPrice)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Qty Panen Bersih</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={netHarvestQty}
                onChange={(e) => setNetHarvestQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan Panen</label>
              <input
                type="text"
                required
                value={harvestUnit}
                onChange={(e) => setHarvestUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Panen</label>
              <input
                type="date"
                required
                value={harvestDate}
                onChange={(e) => setHarvestDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {harvestBatch && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">Total Biaya Produksi Batch</p>
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                  {formatRupiah(harvestBatch.accumulatedCost)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Pratinjau HPP per {harvestUnit}</p>
                <p className="text-base font-bold font-mono tabular-nums text-emerald-700">
                  {previewHarvestHpp ? formatRupiah(previewHarvestHpp) : 'Rp0'}
                </p>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setHarvestBatch(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Selesaikan Panen &amp; Masukkan Stok
            </button>
          </div>
        </form>
      </ModalShell>
    </AppShell>
  );
}
