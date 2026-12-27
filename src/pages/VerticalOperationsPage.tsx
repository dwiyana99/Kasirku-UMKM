import React, { useMemo, useState } from 'react';
import { ArrowRight, ClipboardList, MessageCircle, ShoppingBag } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getVerticalMeta } from '../lib/verticals/vertical-registry';
import { evaluateWhatsappSendingPolicy } from '../lib/messaging/whatsapp-policy';
import { canAccessRouteWithStaffPermissions } from '../lib/rbac/staff-rbac';
import { OwnerWaReminderModal } from '../components/whatsapp/OwnerWaReminderModal';
import {
  HomestayVillaModule,
  RentalKendaraanModule,
  SewaGarasiModule,
  SewaLapanganModule,
} from '../components/operations/RentalAndPropertyOps';
import {
  BimbelKursusGymModule,
  GeneralVerticalOpsModule,
  LaundryOpsModule,
  ManufakturKecilModule,
} from '../components/operations/ServicesAndProductionOps';

import { getVerticalOperationsSubMenus } from '../lib/navigation/sidebar-config';

export function VerticalOperationsPage({ section }: { section?: string }) {
  const { activeWorkspace, navigate, hasAddOn, session } = useApp();
  const tenant = activeWorkspace.tenant;
  const meta = getVerticalMeta(tenant.vertical);
  const [waReminderModalOpen, setWaReminderModalOpen] = useState(false);

  const subMenus = useMemo(
    () => getVerticalOperationsSubMenus(tenant.vertical)?.children ?? [],
    [tenant.vertical]
  );
  const activeSubPath = section ? `/operations/${section}` : subMenus[0]?.path;
  const activeSectionKey =
    section || (subMenus[0]?.path ? subMenus[0].path.replace('/operations/', '') : undefined);
  const activeSubLabel =
    subMenus.find((s) => s.path === activeSubPath)?.label ??
    meta.dedicatedMenuLabel ??
    `Operasional ${meta.shortLabel}`;

  const waPolicy = useMemo(
    () =>
      evaluateWhatsappSendingPolicy({
        businessWhatsappNumber: tenant.settings?.businessWhatsappNumber,
        hasFonnte: hasAddOn('ADDON_WA_FONNTE'),
        preferredChannel: tenant.settings?.whatsappChannelMode,
      }),
    [tenant.settings?.businessWhatsappNumber, tenant.settings?.whatsappChannelMode, hasAddOn]
  );

  const canOpenSettings = canAccessRouteWithStaffPermissions('/settings/custom-fields', session);

  const renderVerticalBody = () => {
    switch (tenant.vertical) {
      case 'RENTAL_KENDARAAN':
        return <RentalKendaraanModule section={activeSectionKey} />;
      case 'HOMESTAY_VILLA':
        return <HomestayVillaModule section={activeSectionKey} />;
      case 'SEWA_LAPANGAN':
        return <SewaLapanganModule section={activeSectionKey} />;
      case 'SEWA_GARASI':
        return <SewaGarasiModule section={activeSectionKey} />;
      case 'LAUNDRY':
        return <LaundryOpsModule section={activeSectionKey} />;
      case 'BIMBEL_KURSUS_GYM':
        return <BimbelKursusGymModule section={activeSectionKey} />;
      case 'MANUFAKTUR_KECIL':
        return <ManufakturKecilModule section={activeSectionKey} />;
      default:
        return <GeneralVerticalOpsModule section={activeSectionKey} />;
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header — Focused on the Active Sub-Menu */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-stone-900 dark:text-stone-100">
            <ClipboardList className="h-5 w-5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
            <h1 className="text-xl font-bold tracking-[-0.02em] sm:text-2xl">
              {activeSubLabel}
            </h1>
          </div>
          <p className="mt-1 max-w-[65ch] text-xs text-stone-500 dark:text-stone-400">
            {meta.label} · Kelola operasional harian {meta.shortLabel.toLowerCase()} secara langsung.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {waPolicy.canShowSendButtons && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
              <MessageCircle className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              <span>
                {waPolicy.channel === 'FONNTE'
                  ? 'WhatsApp Otomatis Aktif'
                  : `WA Pemilik (${tenant.settings.businessWhatsappNumber})`}
              </span>
            </span>
          )}
          {meta.supportsPos && (
            <button
              type="button"
              data-testid="operations-open-pos-btn"
              onClick={() => navigate('/pos')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1C1917] px-3.5 py-2 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} />
              <span>{meta.primarySalesLabel || 'Buka Kasir Utama'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Owner WA Reminder Banner (Shown ONLY when Owner WA is unset & Fonnte is inactive) */}
      {waPolicy.needsOwnerWaReminder && (
        <section
          data-testid="operations-owner-wa-reminder"
          aria-label="Pengingat Nomor WhatsApp Pemilik"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <MessageCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-800"
              strokeWidth={1.75}
            />
            <div className="text-xs leading-relaxed text-stone-700">
              <p className="font-semibold text-stone-900">
                Nomor WhatsApp Pemilik Belum Diisi
              </p>
              <p className="mt-0.5 max-w-[65ch]">
                Tombol kirim pengingat atau rincian pesanan ke WhatsApp pelanggan disembunyikan sementara sampai Anda menambahkan nomor WA pemilik di Pengaturan.
              </p>
            </div>
          </div>
          {canOpenSettings && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="operations-wa-quick-modal-btn"
                onClick={() => setWaReminderModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <span>Isi Nomor WA Sekarang</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/settings/custom-fields?tab=payments_wa')}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
              >
                <span>Pengaturan</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </section>
      )}

      {/* Active Vertical Dedicated Module */}
      {renderVerticalBody()}

      <OwnerWaReminderModal
        open={waReminderModalOpen}
        onClose={() => setWaReminderModalOpen(false)}
        contextLabel={`Kirim pengingat dan info ${meta.shortLabel} ke pelanggan`}
      />
    </div>
  );
}
