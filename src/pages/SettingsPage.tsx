import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { QRCodeSVG } from 'qrcode.react';
import {
  Plus,
  Trash2,
  QrCode,
  ExternalLink,
  SlidersHorizontal,
  Package,
  Building2,
  CheckCircle2,
  MessageCircle,
  Receipt,
  CreditCard,
  ChevronDown,
  Save,
  AlertTriangle,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { TenantSettings } from '../components/TenantSettings';
import { ReceiptDesigner } from '../components/ReceiptDesigner';
import { TenantWaChannelPanel } from '../components/whatsapp/TenantWaChannelPanel';
import { SyncAndAndroidSettingsCard } from '../components/settings/SyncAndAndroidSettingsCard';
import { CashierSecuritySettingsCard } from '../components/settings/CashierSecuritySettingsCard';
import { uploadImageWithS3Fallback } from '../lib/catalog/image-upload';
import { useApp } from '../context/AppContext';
import { FEATURE_MODULES } from '../data/seedData';
import { formatRupiah } from '../lib/pos/checkout-service';
import { evaluateWhatsappSendingPolicy } from '../lib/messaging/whatsapp-policy';
import {
  buildSuggestedProductName,
  getBrandsForSelection,
  getEffectiveTaxonomy,
  getProductTypesForCategory,
  getSizesForSelection,
  getUnitsForSelection,
  getVariantsForSelection,
  resolveAutoFilledProductName,
  shouldKeepNameAutoSyncAfterManualEdit,
} from '../lib/catalog/taxonomy-presets';
import { getHybridPlan } from '../lib/saas/hybrid-pricing';
import { getVisibleHybridPlan } from '../lib/saas/platform-modules';
import type {
  CustomFieldTarget,
  CustomFieldType,
  ItemType,
} from '../types/domain';

import { useUrlSyncedTab } from '../lib/navigation/url-tab-sync';

type CoreSettingsTab = 'PROFILE_RECEIPT' | 'PAYMENTS_WA' | 'PLAN_ADVANCED';
type ProfileSubTab = 'PROFILE' | 'RECEIPT';
type AdvancedSubTab = 'CUSTOM_FIELDS' | 'DYNAMIC_PRODUCTS' | 'QR_TABLES';

const CORE_SETTINGS_TABS: readonly CoreSettingsTab[] = [
  'PROFILE_RECEIPT',
  'PAYMENTS_WA',
  'PLAN_ADVANCED',
];
const SETTINGS_TAB_ALIASES: Record<string, CoreSettingsTab> = {
  payments_wa: 'PAYMENTS_WA',
  wa: 'PAYMENTS_WA',
  whatsapp: 'PAYMENTS_WA',
  plan: 'PLAN_ADVANCED',
  advanced: 'PLAN_ADVANCED',
};
const PROFILE_SUB_TABS: readonly ProfileSubTab[] = ['PROFILE', 'RECEIPT'];
const ADVANCED_SUB_TABS: readonly AdvancedSubTab[] = [
  'CUSTOM_FIELDS',
  'DYNAMIC_PRODUCTS',
  'QR_TABLES',
];

export function SettingsPage() {
  const {
    activeWorkspace,
    session,
    route,
    hasAddOn,
    addCustomField,
    removeCustomField,
    addProduct,
    toggleTenantModule,
    updateTenantRegionalAndWa,
    navigate,
    frozenAddOnCodes,
    isQrisFrozen,
    isWaAutoFrozen,
  } = useApp();

  const [tab, setTab] = useUrlSyncedTab<CoreSettingsTab>({
    allowedTabs: CORE_SETTINGS_TABS,
    defaultTab: 'PROFILE_RECEIPT',
    paramKey: 'tab',
    aliases: SETTINGS_TAB_ALIASES,
  });
  const [profileSubTab, setProfileSubTab] = useUrlSyncedTab<ProfileSubTab>({
    allowedTabs: PROFILE_SUB_TABS,
    defaultTab: 'PROFILE',
    paramKey: 'sub',
  });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedSubTab, setAdvancedSubTab] = useUrlSyncedTab<AdvancedSubTab>({
    allowedTabs: ADVANCED_SUB_TABS,
    defaultTab: 'CUSTOM_FIELDS',
    paramKey: 'adv',
  });
  const [notice, setNotice] = useState<string | null>(null);

  // Quick Owner WhatsApp Number state inside "Pembayaran & WhatsApp"
  const [ownerWaInput, setOwnerWaInput] = useState<string>(
    activeWorkspace.tenant.settings?.businessWhatsappNumber ?? ''
  );
  const [waError, setWaError] = useState<string | null>(null);

  // Static QRIS (QRIS Instan) state
  const [staticQrisMerchantInput, setStaticQrisMerchantInput] = useState<string>(
    activeWorkspace.tenant.settings?.staticQrisMerchantName ?? activeWorkspace.tenant.name
  );
  const [staticQrisUploading, setStaticQrisUploading] = useState(false);

  useEffect(() => {
    setOwnerWaInput(activeWorkspace.tenant.settings?.businessWhatsappNumber ?? '');
    setStaticQrisMerchantInput(
      activeWorkspace.tenant.settings?.staticQrisMerchantName ?? activeWorkspace.tenant.name
    );
    setWaError(null);
  }, [
    activeWorkspace.tenant.id,
    activeWorkspace.tenant.name,
    activeWorkspace.tenant.settings?.businessWhatsappNumber,
    activeWorkspace.tenant.settings?.staticQrisMerchantName,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'payments_wa' || tabParam === 'wa' || tabParam === 'whatsapp' || tabParam === 'payments-wa') {
      setTab('PAYMENTS_WA');
    } else if (tabParam === 'plan' || tabParam === 'advanced' || tabParam === 'plan-advanced') {
      setTab('PLAN_ADVANCED');
    }
  }, [route, setTab]);

  const waPolicy = useMemo(
    () =>
      evaluateWhatsappSendingPolicy({
        businessWhatsappNumber: activeWorkspace.tenant.settings?.businessWhatsappNumber,
        hasFonnte: hasAddOn('ADDON_WA_FONNTE'),
        preferredChannel: activeWorkspace.tenant.settings?.whatsappChannelMode,
      }),
    [
      activeWorkspace.tenant.settings?.businessWhatsappNumber,
      activeWorkspace.tenant.settings?.whatsappChannelMode,
      hasAddOn,
    ]
  );

  const currentPlan = activeWorkspace.tenant.subscriptionPlan ?? 'BASIC';
  const planDef = getVisibleHybridPlan(getHybridPlan(currentPlan), frozenAddOnCodes);

  // Custom Field Builder State
  const [targetEntity, setTargetEntity] = useState<CustomFieldTarget>('products');
  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldType, setFieldType] = useState<CustomFieldType>('TEXT');
  const [fieldOptions, setFieldOptions] = useState('');
  const [isRequired, setIsRequired] = useState(false);

  // Dynamic Product Creation Form State
  const taxonomy = useMemo(
    () => getEffectiveTaxonomy(activeWorkspace),
    [activeWorkspace]
  );
  const [prodCategoryId, setProdCategoryId] = useState<string>(
    activeWorkspace.categories[0]?.id ?? ''
  );
  const [prodType, setProdType] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodVariant, setProdVariant] = useState('');
  const [prodSize, setProdSize] = useState('');
  const [prodUnit, setProdUnit] = useState('pcs');
  const [prodName, setProdName] = useState('');
  const [isProdNameAutoSynced, setIsProdNameAutoSynced] = useState(true);
  const [prodSku, setProdSku] = useState('');
  const [prodBarcode, setProdBarcode] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCost, setProdCost] = useState('');
  const [prodStock, setProdStock] = useState('10');
  const [prodCustomValues, setProdCustomValues] = useState<Record<string, string | boolean>>({});

  const settingsTypeItems = useMemo(
    () => getProductTypesForCategory(taxonomy, prodCategoryId || null),
    [taxonomy, prodCategoryId]
  );
  const settingsSelectedTypeObj = useMemo(
    () =>
      settingsTypeItems.find(
        (t) => t.name.trim().toLowerCase() === prodType.trim().toLowerCase()
      ) ?? null,
    [settingsTypeItems, prodType]
  );
  const settingsBrandItems = useMemo(
    () => getBrandsForSelection(taxonomy, prodCategoryId || null, settingsSelectedTypeObj?.id ?? null),
    [taxonomy, prodCategoryId, settingsSelectedTypeObj]
  );
  const settingsVariantItems = useMemo(
    () =>
      getVariantsForSelection(
        taxonomy,
        prodCategoryId || null,
        settingsSelectedTypeObj?.id ?? null,
        prodBrand || null
      ),
    [taxonomy, prodCategoryId, settingsSelectedTypeObj, prodBrand]
  );
  const settingsVariantOptions = useMemo(() => {
    const base = settingsVariantItems.map((v) => v.name);
    const clean = prodVariant.trim();
    if (clean && !base.some((v) => v.trim().toLowerCase() === clean.toLowerCase())) {
      base.unshift(clean);
    }
    return base;
  }, [settingsVariantItems, prodVariant]);
  const settingsSizeItems = useMemo(
    () =>
      getSizesForSelection(
        taxonomy,
        prodCategoryId || null,
        settingsSelectedTypeObj?.id ?? null,
        prodBrand || null
      ),
    [taxonomy, prodCategoryId, settingsSelectedTypeObj, prodBrand]
  );
  const settingsUnitItems = useMemo(
    () =>
      getUnitsForSelection(
        taxonomy,
        prodCategoryId || null,
        settingsSelectedTypeObj?.id ?? null,
        prodBrand || null
      ),
    [taxonomy, prodCategoryId, settingsSelectedTypeObj, prodBrand]
  );
  const settingsUnitOptions = useMemo(() => {
    const base = settingsUnitItems.map((u) => u.name);
    if (prodUnit && !base.includes(prodUnit)) base.unshift(prodUnit);
    return base.length > 0 ? base : ['pcs'];
  }, [settingsUnitItems, prodUnit]);
  const settingsSuggestedName = useMemo(
    () =>
      buildSuggestedProductName({
        productType: prodType,
        brand: prodBrand,
        variant: prodVariant,
        sizeLabel: prodSize,
      }),
    [prodType, prodBrand, prodVariant, prodSize]
  );

  useEffect(() => {
    if (!isProdNameAutoSynced) return;
    const resolved = resolveAutoFilledProductName({
      currentName: prodName,
      autoSynced: isProdNameAutoSynced,
      productType: prodType,
      brand: prodBrand,
      variant: prodVariant,
      sizeLabel: prodSize,
    });
    if (resolved.wasAutoUpdated) {
      setProdName(resolved.nextName);
    }
  }, [isProdNameAutoSynced, prodType, prodBrand, prodVariant, prodSize, prodName]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 4500);
  };

  const handleSaveOwnerWa = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ownerWaInput.trim();
    const digitsOnly = trimmed.replace(/\D/g, '');
    if (trimmed && digitsOnly.length < 9) {
      setWaError('Masukkan nomor WhatsApp yang valid (minimal 9 digit, contoh: 081234567890).');
      return;
    }
    setWaError(null);
    updateTenantRegionalAndWa({ businessWhatsappNumber: trimmed });
    if (trimmed) {
      flashNotice(
        `Nomor WhatsApp pemilik (${trimmed}) berhasil disimpan. Tombol kirim rekap kasir & rincian transaksi pelanggan sekarang aktif.`
      );
    } else {
      flashNotice(
        'Nomor WhatsApp pemilik dikosongkan. Tombol kirim WhatsApp disembunyikan sementara hingga nomor diisi kembali.'
      );
    }
  };

  const handleCreateCustomField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fieldLabel.trim()) return;
    const key = fieldLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (!key) return;

    addCustomField({
      targetEntity,
      fieldKey: key,
      fieldLabel: fieldLabel.trim(),
      fieldType,
      options:
        fieldType === 'SELECT'
          ? fieldOptions
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
      isRequired,
    });
    setFieldLabel('');
    setFieldOptions('');
    setIsRequired(false);
    flashNotice(`Kolom tambahan "${fieldLabel.trim()}" berhasil ditambahkan.`);
  };

  const productCustomFields = activeWorkspace.customFields.filter(
    (f) => f.targetEntity === 'products'
  );

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim() || !prodPrice) return;
    const defaultItemType: ItemType =
      activeWorkspace.tenant.vertical === 'WARUNG_SEMBAKO'
        ? 'RETAIL_GOODS'
        : activeWorkspace.tenant.vertical === 'FREELANCE'
        ? 'SERVICE_FREELANCE'
        : 'MENU_ITEM';

    const cleanAttrs: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(prodCustomValues)) {
      cleanAttrs[k] = v;
    }

    addProduct({
      categoryId: prodCategoryId || activeWorkspace.categories[0]?.id || null,
      productType: prodType.trim() || undefined,
      brand: prodBrand.trim() || undefined,
      variant: prodVariant.trim() || undefined,
      sizeLabel: prodSize.trim() || undefined,
      sku: prodSku.trim() || `SKU-${Date.now().toString().slice(-4)}`,
      barcodeQr: prodBarcode.trim() || `899${Date.now().toString().slice(-9)}`,
      name: prodName.trim(),
      description: 'Ditambahkan melalui katalog produk dinamis.',
      itemType: defaultItemType,
      unit: prodUnit.trim() || (defaultItemType === 'SERVICE_FREELANCE' ? 'proyek' : 'pcs'),
      sellingPrice: new Decimal(prodPrice || '0').toFixed(4),
      costPriceAvg: new Decimal(prodCost || '0').toFixed(4),
      stockQty: new Decimal(prodStock || '0').toFixed(4),
      minStockAlert: '5.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: cleanAttrs,
    });
    const savedName = prodName.trim();
    setProdName('');
    setIsProdNameAutoSynced(true);
    setProdType('');
    setProdBrand('');
    setProdVariant('');
    setProdSize('');
    setProdSku('');
    setProdBarcode('');
    setProdPrice('');
    setProdCost('');
    setProdCustomValues({});
    flashNotice(`Produk "${savedName}" berhasil disimpan beserta catatan tambahannya.`);
  };

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <AppShell
      title="Pengaturan Usaha"
      subtitle={
        isQrisFrozen
          ? 'Atur profil & struk toko, nomor WhatsApp usaha, cadangan data, serta paket aktif'
          : 'Atur profil & struk toko, nomor WhatsApp usaha, pembayaran non-tunai, serta paket aktif'
      }
    >
      <div className="space-y-6">
        {notice && (
          <div
            role="status"
            data-testid="settings-notice-banner"
            className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-900 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
            <span>{notice}</span>
          </div>
        )}

        {/* 3 Core Intuitive Settings Tabs */}
        <div
          role="tablist"
          aria-label="Kategori Pengaturan Usaha"
          className="inline-flex flex-wrap gap-1.5 p-1 bg-white border border-stone-200 rounded-xl"
        >
          {(
            [
              {
                id: 'PROFILE_RECEIPT',
                testId: 'settings-tab-profile',
                label: 'Profil & Struk Toko',
                icon: Building2,
              },
              {
                id: 'PAYMENTS_WA',
                testId: 'settings-tab-payments-wa',
                label: isQrisFrozen ? 'WhatsApp Usaha' : 'Pembayaran & WhatsApp',
                icon: MessageCircle,
                alertDot: waPolicy.needsOwnerWaReminder,
              },
              {
                id: 'PLAN_ADVANCED',
                testId: 'settings-tab-plan-advanced',
                label: 'Paket & Opsi Lanjutan',
                icon: SlidersHorizontal,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={item.testId}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                  active ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
                {'alertDot' in item && item.alertDot && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                    aria-label="Perlu dilengkapi"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* TAB 1: PROFIL & STRUK TOKO */}
        {tab === 'PROFILE_RECEIPT' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="settings-subtab-profile"
                onClick={() => setProfileSubTab('PROFILE')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  profileSubTab === 'PROFILE'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-white border-stone-200 text-stone-600 hover:text-stone-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Profil Usaha &amp; Domisili Pajak</span>
              </button>
              <button
                type="button"
                data-testid="settings-subtab-receipt"
                onClick={() => setProfileSubTab('RECEIPT')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  profileSubTab === 'RECEIPT'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-white border-stone-200 text-stone-600 hover:text-stone-900'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Desain Struk Thermal</span>
              </button>
            </div>

            {profileSubTab === 'PROFILE' ? (
              <div className="space-y-6">
                <TenantSettings
                  onSaved={(tenantName) =>
                    flashNotice(`Profil usaha & pengaturan dasar untuk ${tenantName} berhasil disimpan.`)
                  }
                />
                <CashierSecuritySettingsCard onSaved={(msg) => flashNotice(msg)} />
              </div>
            ) : (
              <ReceiptDesigner onSaved={(msg) => flashNotice(msg)} />
            )}
          </div>
        )}

        {/* TAB 2: PEMBAYARAN & WHATSAPP */}
        {tab === 'PAYMENTS_WA' && (
          <div className="space-y-6">
            {/* Primary Card: Nomor WhatsApp Pemilik / Usaha */}
            <section
              data-testid="settings-owner-wa-card"
              className="bg-white border border-stone-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                      waPolicy.hasOwnerWa
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-amber-50 border-amber-200 text-amber-700'
                    }`}
                  >
                    <MessageCircle className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-stone-900">
                      Nomor WhatsApp Pemilik / Usaha
                    </h2>
                    <p className="text-xs text-stone-600 leading-relaxed max-w-[65ch]">
                      Isi nomor WhatsApp usaha Anda untuk mengirim rekap Tutup Kasir dan membagikan
                      bukti transaksi PDF ke WhatsApp pelanggan secara gratis.
                    </p>
                  </div>
                </div>
                <span
                  data-testid="settings-owner-wa-status"
                  className={`text-xs font-semibold whitespace-nowrap ${
                    waPolicy.hasOwnerWa ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {waPolicy.hasOwnerWa ? 'Aktif & Siap Kirim' : 'Belum Diisi'}
                </span>
              </div>

              <form onSubmit={handleSaveOwnerWa} className="space-y-3 pt-1">
                <div className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
                  <div className="flex-1">
                    <label htmlFor="settings-owner-wa-input" className="sr-only">
                      Nomor WhatsApp Pemilik Usaha
                    </label>
                    <input
                      id="settings-owner-wa-input"
                      data-testid="settings-owner-wa-input"
                      type="tel"
                      value={ownerWaInput}
                      onChange={(e) => {
                        setOwnerWaInput(e.target.value);
                        if (waError) setWaError(null);
                      }}
                      placeholder="Contoh: 081234567890 atau 6281234567890"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="settings-owner-wa-save-btn"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <Save className="w-4 h-4" strokeWidth={1.75} />
                    <span>Simpan Nomor WA</span>
                  </button>
                </div>

                {waError && (
                  <p className="text-xs text-rose-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{waError}</span>
                  </p>
                )}

                <p className="text-[11px] text-stone-500">
                  Format bebas (08xxx atau 628xxx). Nomor ini digunakan sebagai tujuan rekap
                  harian pemilik sekaligus mengaktifkan tombol kirim nota ke pelanggan setelah
                  transaksi selesai.
                </p>
              </form>
            </section>

            {/* QRIS Instan (QRIS Statis Milik Usaha — Tersedia di Semua Paket) */}
            <section
              data-testid="settings-static-qris-card"
              className="bg-white border border-stone-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                    <QrCode className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-stone-900">
                      QRIS Instan (QRIS Statis Milik Usaha)
                    </h2>
                    <p className="text-xs text-stone-600 leading-relaxed max-w-[65ch]">
                      Unggah gambar QRIS statis toko Anda (BCA, BRI, Mandiri, GoPay Merchant, DANA Bisnis, dll.). Saat QRIS Dinamis tidak aktif, kasir menampilkan QRIS ini di layar lalu memverifikasi uang masuk secara manual.
                    </p>
                  </div>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    activeWorkspace.tenant.settings?.staticQrisImageUrl
                      ? 'text-emerald-700'
                      : 'text-stone-500'
                  }`}
                >
                  {activeWorkspace.tenant.settings?.staticQrisImageUrl
                    ? 'Gambar QRIS Terpasang'
                    : 'Belum Diunggah'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-7 space-y-3">
                  <div>
                    <label
                      htmlFor="settings-static-qris-name"
                      className="block text-xs font-semibold text-stone-700 mb-1"
                    >
                      Nama Merchant pada QRIS
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        id="settings-static-qris-name"
                        type="text"
                        value={staticQrisMerchantInput}
                        onChange={(e) => setStaticQrisMerchantInput(e.target.value)}
                        placeholder="Nama usaha sesuai QRIS Anda"
                        className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-stone-300 rounded-lg bg-white text-stone-900 focus:outline-none focus:border-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateTenantRegionalAndWa({
                            staticQrisMerchantName:
                              staticQrisMerchantInput.trim() || activeWorkspace.tenant.name,
                          });
                          flashNotice('Nama merchant QRIS Instan berhasil disimpan.');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                      >
                        <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Simpan Nama</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg cursor-pointer">
                      <QrCode className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>
                        {staticQrisUploading
                          ? 'Mengompres & Menyimpan...'
                          : activeWorkspace.tenant.settings?.staticQrisImageUrl
                          ? 'Ganti Gambar QRIS Statis'
                          : 'Unggah Gambar QRIS Statis'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={staticQrisUploading}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setStaticQrisUploading(true);
                          try {
                            const res = await uploadImageWithS3Fallback(file, {
                              folder: 'logos',
                              tenantId: activeWorkspace.tenant.id,
                              authToken: session.token ?? undefined,
                            });
                            updateTenantRegionalAndWa({
                              staticQrisImageUrl: res.url,
                              staticQrisMerchantName:
                                staticQrisMerchantInput.trim() || activeWorkspace.tenant.name,
                            });
                            flashNotice(
                              'Gambar QRIS Instan (Statis) berhasil dikompres dan disimpan. Siap dipakai di Kasir!'
                            );
                          } catch (err) {
                            flashNotice(
                              err instanceof Error ? err.message : 'Gagal mengunggah gambar QRIS.'
                            );
                          } finally {
                            setStaticQrisUploading(false);
                          }
                        }}
                      />
                    </label>

                    {activeWorkspace.tenant.settings?.staticQrisImageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          updateTenantRegionalAndWa({ staticQrisImageUrl: '' });
                          flashNotice('Gambar QRIS Instan dihapus.');
                        }}
                        className="px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg"
                      >
                        Hapus Gambar
                      </button>
                    )}
                  </div>
                </div>

                <div className="md:col-span-5 flex justify-center md:justify-end">
                  {activeWorkspace.tenant.settings?.staticQrisImageUrl ? (
                    <img
                      src={activeWorkspace.tenant.settings.staticQrisImageUrl}
                      alt="Pratinjau QRIS Statis Usaha"
                      className="max-h-40 w-auto rounded-xl border border-stone-200 bg-white p-2 object-contain"
                    />
                  ) : (
                    <div className="w-40 h-32 rounded-xl border border-dashed border-stone-300 bg-stone-50 flex flex-col items-center justify-center text-center p-3 text-[11px] text-stone-500">
                      <QrCode className="w-6 h-6 text-stone-400 mb-1" strokeWidth={1.75} />
                      <span>Belum ada gambar QRIS statis</span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* WhatsApp Otomatis Panel (hidden while frozen in Master Admin) */}
            {!isWaAutoFrozen && <TenantWaChannelPanel onNotice={flashNotice} />}

            {/* Non-Cash Payment & QRIS Shortcut (hidden while frozen in Master Admin) */}
            {!isQrisFrozen && (
              <section className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                    <Wallet className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-stone-900">
                        Pembayaran Non-Tunai (QRIS Dinamis · DOKU)
                      </h3>
                      <span
                        className={`text-xs font-semibold ${
                          hasAddOn('ADDON_NON_CASH_PAYMENT') ? 'text-emerald-700' : 'text-stone-500'
                        }`}
                      >
                        {hasAddOn('ADDON_NON_CASH_PAYMENT') ? 'Aktif di Paket Anda' : 'Tersedia mulai BASIC'}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 max-w-[65ch] leading-relaxed">
                      Atur koneksi QRIS Dinamis DOKU, biaya layanan pembayaran, dan Layar Pelanggan di meja kasir.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/settings/payments')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <CreditCard className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Buka Pengaturan Pembayaran</span>
                </button>
              </section>
            )}
          </div>
        )}

        {/* TAB 3: PAKET & OPSI LANJUTAN */}
        {tab === 'PLAN_ADVANCED' && (
          <div className="space-y-6">
            {/* Active Plan Summary Card */}
            <section className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Paket Langganan Aktif
                </p>
                <h2 className="text-base font-bold text-stone-900">
                  {planDef.name} ({formatRupiah(planDef.monthlyPrice)}/bln)
                </h2>
                <p className="text-xs text-stone-600 max-w-[65ch]">{planDef.tagline}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/billing')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <CreditCard className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Ubah Paket &amp; Add-On</span>
              </button>
            </section>

            {/* Modular Switches */}
            <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-stone-900">Modul Aktif Usaha</h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Aktifkan atau nonaktifkan modul tambahan sesuai kebutuhan operasional harian.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {FEATURE_MODULES.map((m) => {
                  const enabled = activeWorkspace.tenant.activeModules.includes(m.code);
                  return (
                    <div
                      key={m.code}
                      className="flex items-center justify-between gap-3 p-3.5 border border-stone-200 rounded-xl bg-stone-50/50"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-stone-900 truncate">{m.name}</p>
                        <p className="text-xs font-mono tabular-nums text-stone-500">
                          {formatRupiah(m.monthlyPrice)}/bln
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={m.isCore}
                        onClick={() => toggleTenantModule(m.code)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          enabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        } disabled:opacity-60`}
                      >
                        {m.isCore ? 'Wajib (Gratis)' : enabled ? 'Aktif' : 'Aktifkan'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Local-First Neon CU-Hour Saving & Android Play Store Readiness */}
            <SyncAndAndroidSettingsCard onNotice={flashNotice} />

            {/* Collapsible Advanced Options (Hidden by default for beginners) */}
            <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <button
                type="button"
                data-testid="settings-advanced-toggle"
                aria-expanded={advancedOpen}
                onClick={() => setAdvancedOpen((prev) => !prev)}
                className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-stone-50 transition-colors"
              >
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    Opsi Lanjutan (Kolom Catatan Tambahan, Produk Dinamis &amp; QR Meja)
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Buka bagian ini jika Anda ingin menambah kolom info khusus pada produk/transaksi
                    atau mencetak kode QR meja pelanggan.
                  </p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-stone-500 shrink-0 transition-transform duration-150 ${
                    advancedOpen ? 'rotate-180' : ''
                  }`}
                  strokeWidth={1.75}
                />
              </button>

              {advancedOpen && (
                <div className="border-t border-stone-200 p-6 space-y-5 bg-stone-50/40">
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'CUSTOM_FIELDS', label: 'Kolom Tambahan', icon: SlidersHorizontal },
                        { id: 'DYNAMIC_PRODUCTS', label: 'Tambah Produk & Info', icon: Package },
                        { id: 'QR_TABLES', label: 'QR Code Meja', icon: QrCode },
                      ] as const
                    ).map((sub) => {
                      const Icon = sub.icon;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setAdvancedSubTab(sub.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            advancedSubTab === sub.id
                              ? 'bg-stone-900 border-stone-900 text-white'
                              : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* ADVANCED 1: DYNAMIC CUSTOM FIELDS */}
                  {advancedSubTab === 'CUSTOM_FIELDS' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      <form
                        onSubmit={handleCreateCustomField}
                        className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-4"
                      >
                        <div>
                          <h3 className="text-sm font-bold text-stone-900">
                            Tambah Kolom Catatan Baru
                          </h3>
                          <p className="text-xs text-stone-500 mt-0.5">
                            Otomatis muncul di formulir produk, pesanan, biaya, atau aset.
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor="cf-target"
                            className="block text-xs font-medium text-stone-700 mb-1"
                          >
                            Bagian Tujuan
                          </label>
                          <select
                            id="cf-target"
                            value={targetEntity}
                            onChange={(e) => setTargetEntity(e.target.value as CustomFieldTarget)}
                            className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
                          >
                            <option value="products">Produk &amp; Menu</option>
                            <option value="orders">Pesanan Kasir</option>
                            <option value="expenses">Biaya Operasional</option>
                            <option value="assets">Aset Tetap</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="cf-label"
                            className="block text-xs font-medium text-stone-700 mb-1"
                          >
                            Nama Kolom
                          </label>
                          <input
                            id="cf-label"
                            type="text"
                            required
                            value={fieldLabel}
                            onChange={(e) => setFieldLabel(e.target.value)}
                            placeholder="Contoh: No. Batch BPOM / Kode Rak"
                            className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="cf-type"
                            className="block text-xs font-medium text-stone-700 mb-1"
                          >
                            Jenis Isian
                          </label>
                          <select
                            id="cf-type"
                            value={fieldType}
                            onChange={(e) => setFieldType(e.target.value as CustomFieldType)}
                            className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
                          >
                            <option value="TEXT">Teks</option>
                            <option value="NUMBER">Angka</option>
                            <option value="DATE">Tanggal</option>
                            <option value="SELECT">Pilihan Daftar</option>
                            <option value="BOOLEAN">Centang Ya/Tidak</option>
                          </select>
                        </div>

                        {fieldType === 'SELECT' && (
                          <div>
                            <label
                              htmlFor="cf-opts"
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Daftar Pilihan (pisahkan dengan koma)
                            </label>
                            <input
                              id="cf-opts"
                              type="text"
                              value={fieldOptions}
                              onChange={(e) => setFieldOptions(e.target.value)}
                              placeholder="S, M, L, XL"
                              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                            />
                          </div>
                        )}

                        <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isRequired}
                            onChange={(e) => setIsRequired(e.target.checked)}
                          />
                          <span>Wajib diisi</span>
                        </label>

                        <button
                          type="submit"
                          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                        >
                          <Plus className="w-4 h-4" strokeWidth={1.75} />
                          <span>Tambahkan Kolom</span>
                        </button>
                      </form>

                      <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl overflow-hidden">
                        <div className="px-5 py-3.5 border-b border-stone-200">
                          <h3 className="text-sm font-semibold text-stone-900">
                            Kolom Tambahan Aktif ({activeWorkspace.customFields.length})
                          </h3>
                        </div>

                        {activeWorkspace.customFields.length === 0 ? (
                          <div className="p-8 text-center text-xs text-stone-500">
                            Belum ada kolom tambahan untuk {activeWorkspace.tenant.name}.
                          </div>
                        ) : (
                          <div className="divide-y divide-stone-100">
                            {activeWorkspace.customFields.map((cf) => (
                              <div
                                key={cf.id}
                                className="px-5 py-3.5 flex items-center justify-between gap-4"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-stone-900">
                                    {cf.fieldLabel}
                                  </p>
                                  <p className="text-xs text-stone-500">
                                    Bagian: <span className="font-mono text-stone-700">{cf.targetEntity}</span>{' '}
                                    · Tipe: {cf.fieldType}
                                    {cf.isRequired ? ' · Wajib' : ''}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeCustomField(cf.id)}
                                  aria-label={`Hapus kolom ${cf.fieldLabel}`}
                                  className="p-2 text-stone-400 hover:text-rose-600 rounded-lg transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ADVANCED 2: PRODUCTS CATALOG WITH DYNAMIC CUSTOM ATTRIBUTES */}
                  {advancedSubTab === 'DYNAMIC_PRODUCTS' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      <form
                        onSubmit={handleCreateProduct}
                        className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-3.5"
                      >
                        <div>
                          <h3 className="text-sm font-bold text-stone-900">Tambah Produk / Menu</h3>
                          <p className="text-xs text-stone-500">
                            Semua kolom tambahan produk otomatis muncul di bawah ini.
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 p-3 bg-stone-50 border border-stone-200 rounded-lg">
                          <div>
                            <label htmlFor="p-cat" className="block text-[11px] font-medium text-stone-600 mb-1">
                              Kategori
                            </label>
                            <select
                              id="p-cat"
                              value={prodCategoryId}
                              onChange={(e) => {
                                const nextCat = e.target.value;
                                setProdCategoryId(nextCat);
                                setProdType('');
                                setProdBrand('');
                                setProdVariant('');
                                setProdSize('');
                                const nextUnits = getUnitsForSelection(taxonomy, nextCat || null, null);
                                if (nextUnits.length > 0) {
                                  setProdUnit(nextUnits[0].name);
                                }
                              }}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                            >
                              <option value="">Umum</option>
                              {activeWorkspace.categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="p-type" className="block text-[11px] font-medium text-stone-600 mb-1">
                              Jenis
                            </label>
                            <select
                              id="p-type"
                              value={prodType}
                              onChange={(e) => {
                                const nextType = e.target.value;
                                setProdType(nextType);
                                const matched = settingsTypeItems.find(
                                  (t) => t.name.trim().toLowerCase() === nextType.trim().toLowerCase()
                                );
                                setProdBrand('');
                                setProdVariant('');
                                const nextSizes = getSizesForSelection(
                                  taxonomy,
                                  prodCategoryId || null,
                                  matched?.id ?? null,
                                  null
                                );
                                if (!nextType) {
                                  setProdSize('');
                                } else if (
                                  matched &&
                                  nextSizes.length > 0 &&
                                  (!prodSize ||
                                    !nextSizes.some(
                                      (s) => s.label.trim().toLowerCase() === prodSize.trim().toLowerCase()
                                    ))
                                ) {
                                  setProdSize(nextSizes[0].label);
                                }
                                const nextUnits = getUnitsForSelection(
                                  taxonomy,
                                  prodCategoryId || null,
                                  matched?.id ?? null,
                                  null
                                );
                                if (matched && nextUnits.length > 0) {
                                  setProdUnit(nextUnits[0].name);
                                }
                              }}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                            >
                              <option value="">-- Pilih Jenis --</option>
                              {settingsTypeItems.map((t) => (
                                <option key={t.id} value={t.name}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="p-brand" className="block text-[11px] font-medium text-stone-600 mb-1">
                              Merek
                            </label>
                            <select
                              id="p-brand"
                              value={prodBrand}
                              onChange={(e) => {
                                const nextBrand = e.target.value;
                                setProdBrand(nextBrand);
                                const nextSizes = getSizesForSelection(
                                  taxonomy,
                                  prodCategoryId || null,
                                  settingsSelectedTypeObj?.id ?? null,
                                  nextBrand || null
                                );
                                if (
                                  nextSizes.length > 0 &&
                                  !nextSizes.some(
                                    (s) => s.label.trim().toLowerCase() === prodSize.trim().toLowerCase()
                                  )
                                ) {
                                  setProdSize(nextSizes[0].label);
                                }
                                const nextUnits = getUnitsForSelection(
                                  taxonomy,
                                  prodCategoryId || null,
                                  settingsSelectedTypeObj?.id ?? null,
                                  nextBrand || null
                                );
                                if (
                                  nextUnits.length > 0 &&
                                  !nextUnits.some(
                                    (u) => u.name.trim().toLowerCase() === prodUnit.trim().toLowerCase()
                                  )
                                ) {
                                  setProdUnit(nextUnits[0].name);
                                }
                              }}
                                className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                              >
                                <option value="">-- Pilih Merek --</option>
                                {settingsBrandItems.map((b) => (
                                  <option key={b.id} value={b.name}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                          </div>
                          <div>
                            <label htmlFor="p-variant" className="block text-[11px] font-medium text-stone-600 mb-1">
                              Varian / Rasa
                            </label>
                            <select
                              id="p-variant"
                              value={prodVariant}
                              onChange={(e) => setProdVariant(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                            >
                              <option value="">-- Pilih / Ketik Varian --</option>
                              {settingsVariantOptions.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="p-variant-custom" className="block text-[11px] font-medium text-stone-600 mb-1">
                              Ketik Varian Baru
                            </label>
                            <input
                              id="p-variant-custom"
                              type="text"
                              value={prodVariant}
                              onChange={(e) => setProdVariant(e.target.value)}
                              placeholder="Mis. Coffee Candy"
                              className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                            />
                          </div>
                          <div>
                            <label htmlFor="p-size" className="block text-[11px] font-medium text-stone-600 mb-1">
                              Ukuran / Berat
                            </label>
                            <select
                              id="p-size"
                              value={prodSize}
                              onChange={(e) => setProdSize(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                            >
                              <option value="">-- Pilih Ukuran --</option>
                              {settingsSizeItems.map((s) => (
                                <option key={s.id} value={s.label}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-2">
                            <label htmlFor="p-unit" className="block text-[11px] font-medium text-stone-600 mb-1">
                              Satuan Jual / Stok
                            </label>
                            <select
                              id="p-unit"
                              value={prodUnit}
                              onChange={(e) => setProdUnit(e.target.value)}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-stone-200 rounded-md"
                            >
                              {settingsUnitOptions.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label
                              htmlFor="p-name"
                              className="block text-xs font-medium text-stone-700"
                            >
                              Nama Produk / Menu
                            </label>
                            {isProdNameAutoSynced && prodName.trim().length > 0 && settingsSuggestedName ? (
                              <span className="text-[11px] font-medium text-emerald-700">
                                Terisi otomatis · bisa diubah
                              </span>
                            ) : !isProdNameAutoSynced &&
                              settingsSuggestedName &&
                              prodName.trim() !== settingsSuggestedName ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setProdName(settingsSuggestedName);
                                  setIsProdNameAutoSynced(true);
                                }}
                                className="text-[11px] font-semibold text-emerald-700 hover:underline"
                              >
                                Ikuti pilihan
                              </button>
                            ) : null}
                          </div>
                          <input
                            id="p-name"
                            type="text"
                            required
                            value={prodName}
                            onChange={(e) => {
                              setProdName(e.target.value);
                              setIsProdNameAutoSynced(
                                shouldKeepNameAutoSyncAfterManualEdit(
                                  e.target.value,
                                  settingsSuggestedName
                                )
                              );
                            }}
                            placeholder={settingsSuggestedName || 'Contoh: Kecap Bango 520ml'}
                            className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="p-sku"
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Kode SKU
                            </label>
                            <input
                              id="p-sku"
                              type="text"
                              value={prodSku}
                              onChange={(e) => setProdSku(e.target.value)}
                              placeholder="SKU-010"
                              className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="p-bc"
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Barcode / QR
                            </label>
                            <input
                              id="p-bc"
                              type="text"
                              value={prodBarcode}
                              onChange={(e) => setProdBarcode(e.target.value)}
                              placeholder="8991234567890"
                              className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label
                              htmlFor="p-price"
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Harga Jual
                            </label>
                            <input
                              id="p-price"
                              type="number"
                              min={0}
                              required
                              value={prodPrice}
                              onChange={(e) => setProdPrice(e.target.value)}
                              placeholder="25000"
                              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="p-cost"
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Modal Awal
                            </label>
                            <input
                              id="p-cost"
                              type="number"
                              min={0}
                              value={prodCost}
                              onChange={(e) => setProdCost(e.target.value)}
                              placeholder="18000"
                              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="p-stock"
                              className="block text-xs font-medium text-stone-700 mb-1"
                            >
                              Stok Awal
                            </label>
                            <input
                              id="p-stock"
                              type="number"
                              min={0}
                              value={prodStock}
                              onChange={(e) => setProdStock(e.target.value)}
                              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                            />
                          </div>
                        </div>

                        {productCustomFields.length > 0 && (
                          <div className="pt-3 border-t border-stone-100 space-y-3">
                            <p className="text-xs font-semibold text-emerald-700">
                              Info Tambahan Produk
                            </p>
                            {productCustomFields.map((cf) => (
                              <div key={cf.id}>
                                <label
                                  htmlFor={`prod-cf-${cf.fieldKey}`}
                                  className="block text-xs font-medium text-stone-700 mb-1"
                                >
                                  {cf.fieldLabel} {cf.isRequired ? '*' : ''}
                                </label>
                                {cf.fieldType === 'SELECT' ? (
                                  <select
                                    id={`prod-cf-${cf.fieldKey}`}
                                    required={cf.isRequired}
                                    value={String(prodCustomValues[cf.fieldKey] ?? '')}
                                    onChange={(e) =>
                                      setProdCustomValues((p) => ({
                                        ...p,
                                        [cf.fieldKey]: e.target.value,
                                      }))
                                    }
                                    className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg bg-white"
                                  >
                                    <option value="">Pilih...</option>
                                    {cf.options.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                ) : cf.fieldType === 'BOOLEAN' ? (
                                  <label className="inline-flex items-center gap-2 text-xs text-stone-700">
                                    <input
                                      id={`prod-cf-${cf.fieldKey}`}
                                      type="checkbox"
                                      checked={Boolean(prodCustomValues[cf.fieldKey])}
                                      onChange={(e) =>
                                        setProdCustomValues((p) => ({
                                          ...p,
                                          [cf.fieldKey]: e.target.checked,
                                        }))
                                      }
                                    />
                                    <span>Aktif / Ya</span>
                                  </label>
                                ) : (
                                  <input
                                    id={`prod-cf-${cf.fieldKey}`}
                                    type={
                                      cf.fieldType === 'NUMBER'
                                        ? 'number'
                                        : cf.fieldType === 'DATE'
                                        ? 'date'
                                        : 'text'
                                    }
                                    required={cf.isRequired}
                                    value={String(prodCustomValues[cf.fieldKey] ?? '')}
                                    onChange={(e) =>
                                      setProdCustomValues((p) => ({
                                        ...p,
                                        [cf.fieldKey]: e.target.value,
                                      }))
                                    }
                                    className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <button
                          type="submit"
                          className="w-full py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                        >
                          Simpan Produk ke Katalog
                        </button>
                      </form>

                      <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl overflow-hidden">
                        <div className="px-5 py-3.5 border-b border-stone-200">
                          <h3 className="text-sm font-semibold text-stone-900">
                            Daftar Produk &amp; Bahan ({activeWorkspace.products.length})
                          </h3>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-sm">
                            <thead>
                              <tr className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
                                <th className="py-3 px-5">Produk &amp; Info Tambahan</th>
                                <th className="py-3 px-4 text-right">Harga Jual</th>
                                <th className="py-3 px-5 text-right">Stok</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100">
                              {activeWorkspace.products.map((p) => {
                                const attrPairs = Object.entries(p.customAttributes || {});
                                return (
                                  <tr key={p.id}>
                                    <td className="py-3 px-5">
                                      <p className="font-medium text-stone-900">{p.name}</p>
                                      <p className="text-xs text-stone-500">
                                        <span className="font-mono">{p.sku}</span> · {p.itemType}
                                        {attrPairs.length > 0 &&
                                          ` · ${attrPairs
                                            .map(([k, v]) => `${k}: ${String(v)}`)
                                            .join(' · ')}`}
                                      </p>
                                    </td>
                                    <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-900 whitespace-nowrap">
                                      {formatRupiah(p.sellingPrice)}
                                    </td>
                                    <td className="py-3 px-5 text-right font-mono tabular-nums text-stone-600 whitespace-nowrap">
                                      {Number(p.stockQty)} {p.unit}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ADVANCED 3: QR TABLE CODES */}
                  {advancedSubTab === 'QR_TABLES' && (
                    <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
                      <div>
                        <h3 className="text-sm font-bold text-stone-900">
                          QR Code Meja Pesan Mandiri ({activeWorkspace.tables.length} Meja)
                        </h3>
                        <p className="text-xs text-stone-500">
                          Cetak dan tempel di setiap meja agar pelanggan bisa memesan dan membayar
                          langsung dari ponsel.
                        </p>
                      </div>

                      {activeWorkspace.tables.length === 0 ? (
                        <p className="text-xs text-stone-500 py-4">
                          Usaha ini belum memiliki daftar meja. Fitur QR Meja tersedia untuk usaha
                          kuliner/restoran.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                          {activeWorkspace.tables.map((t) => {
                            const relPath = `/order/${activeWorkspace.tenant.slug}/${t.qrToken}`;
                            const fullUrl = `${originUrl}${relPath}`;
                            return (
                              <div
                                key={t.id}
                                className="border border-stone-200 rounded-xl p-4 flex flex-col items-center text-center gap-3 bg-stone-50/40"
                              >
                                <div className="bg-white p-3 border border-stone-200 rounded-lg">
                                  <QRCodeSVG value={fullUrl} size={116} level="M" />
                                </div>
                                <div>
                                  <p className="text-sm font-bold text-stone-900">
                                    Meja {t.tableNumber}
                                  </p>
                                  <p className="text-[11px] font-mono text-stone-500">
                                    {t.qrToken}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => navigate(relPath)}
                                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                                >
                                  <QrCode className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>Buka Halaman QR</span>
                                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
