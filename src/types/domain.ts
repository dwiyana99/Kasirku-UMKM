/**
 * KasirAkun UMKM — Strict Domain Types (All-in-One 6 Verticals, Multi-Branch, Hybrid Plans & Demo Control)
 * All monetary, stock, and tax figures are represented as exact decimal strings (matching PostgreSQL NUMERIC(19,4))
 * and computed strictly via Decimal.js (zero floating-point money).
 */

export type BusinessVertical =
  | 'WARUNG_SEMBAKO'
  | 'TOKO_RETAIL'
  | 'TOKO_FASHION'
  | 'TOKO_BANGUNAN'
  | 'TOKO_BUAH_SAYUR'
  | 'TOKO_DUPA_SEMBAHYANG'
  | 'TOKO_FROZEN_FOOD'
  | 'MANUFAKTUR_KECIL'
  | 'BARBERSHOP'
  | 'SALON_KECANTIKAN'
  | 'SPA_WELLNESS'
  | 'BARBERSHOP_SALON'
  | 'KEDAI_MAKAN'
  | 'RESTORAN'
  | 'BAKERY_CATERING'
  | 'LAUNDRY'
  | 'CUCI_KENDARAAN'
  | 'RENTAL_KENDARAAN'
  | 'SEWA_LAPANGAN'
  | 'PET_SHOP'
  | 'BIMBEL_KURSUS_GYM'
  | 'HOMESTAY_VILLA'
  | 'SEWA_GARASI'
  | 'FREELANCE'
  | 'KOST_KONTRAKAN'
  | 'PETERNAKAN_PERTANIAN';

export type TaxEntityType = 'WP_OP' | 'PT_PERORANGAN' | 'CV_FIRMA' | 'PT_BIASA';
export type MemberRole = 'OWNER' | 'MANAGER' | 'CASHIER' | 'KITCHEN' | 'ACCOUNTANT';
export type AccountCategory = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
export type BalanceSide = 'DEBIT' | 'CREDIT';

export type ItemType = 'RETAIL_GOODS' | 'RAW_MATERIAL' | 'MENU_ITEM' | 'SERVICE_FREELANCE';
export type CustomFieldTarget = 'products' | 'orders' | 'expenses' | 'assets';
export type CustomFieldType = 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';

export type OrderSource = 'POS_CASHIER' | 'QR_SELF_ORDER' | 'FREELANCE_INVOICE';
export type OrderMode = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
export type TaxType =
  | 'NONE'
  | 'PPN_11_12'
  | 'PPN_12'
  | 'PB1_RESTO_10'
  | 'PBJT_HOTEL_10'
  | 'PBJT_SPA_HIBURAN'
  | 'PBJT_PARKIR';
export type PaymentStatus = 'UNPAID' | 'PENDING_QRIS' | 'PAID' | 'VOID';
export type KitchenStatus = 'PENDING' | 'COOKING' | 'READY' | 'SERVED';
export type PaymentMethod =
  | 'CASH'
  | 'QRIS_STATIC'
  | 'SPLIT_CASH_QRIS'
  | 'QRIS_DYNAMIC'
  | 'EDC_CARD'
  | 'EWALLET_GOPAY'
  | 'EWALLET_DANA'
  | 'EWALLET_OVO'
  | 'EWALLET_SHOPEEPAY'
  | 'VIRTUAL_ACCOUNT'
  | 'BANK_TRANSFER'
  | 'PAY_LATER';
export type SalesChannelType =
  | 'POS_STORE'
  | 'QR_SELF_ORDER'
  | 'SHOPEE'
  | 'TOKOPEDIA'
  | 'TIKTOK_SHOP'
  | 'GOFOOD_GRABFOOD'
  | 'WHATSAPP_ORDER';
export type WithholdingTaxType = 'NONE' | 'PPH_21_TER' | 'PPH_23_2PCT' | 'PPH_4_2_SEWA_10PCT';

export type ActiveSubscriptionPlanCode = 'BASIC' | 'PRO';
/** Legacy codes 'LITE' and 'EXPERT' remain accepted for backward compatibility and normalize to 'BASIC' / 'PRO'. */
export type SubscriptionPlanCode = 'LITE' | 'BASIC' | 'PRO' | 'EXPERT';

export type AddOnModuleCode =
  | 'ADDON_NON_CASH_PAYMENT'
  | 'ADDON_THERMAL_RECEIPT'
  | 'ADDON_PRICING_SIMULATOR'
  | 'ADDON_PURCHASE_ORDER'
  | 'ADDON_INVENTORY_PRO'
  | 'ADDON_RESTO_QR_KDS'
  | 'ADDON_PROMO_CRM'
  | 'ADDON_ACCOUNTING_PRO'
  | 'ADDON_TAX_CORETAX'
  | 'ADDON_EXTRA_WAREHOUSE'
  | 'ADDON_EXTRA_BRANCH'
  | 'ADDON_EXTRA_STAFF'
  | 'ADDON_WA_FONNTE'
  | 'ADDON_LANDING_PAGE';

export type PostgresProviderCode = 'CURRENT_LOCAL_FIRESTORE' | 'SUPABASE_POSTGRES' | 'NEON_POSTGRES';
export type StorageProviderCode =
  | 'CURRENT_LOCAL_FIRESTORE'
  | 'NEON_OBJECT_STORAGE'
  | 'SUPABASE_STORAGE'
  | 'CLOUDFLARE_R2';

export interface InfraMigrationConfig {
  activeDbProvider: PostgresProviderCode;
  activeStorageProvider: StorageProviderCode;
  targetDbProvider: 'SUPABASE_POSTGRES' | 'NEON_POSTGRES';
  targetStorageProvider: 'NEON_OBJECT_STORAGE' | 'SUPABASE_STORAGE' | 'CLOUDFLARE_R2';
  pgHostPreview: string;
  pgDatabaseName: string;
  pgSslRequired: boolean;
  pgPoolerEnabled: boolean;
  storageBucketName: string;
  storageEndpointPreview: string;
  storagePublicBaseUrl: string;
  maintenanceModeZeroDowntime: boolean;
  lastTestedAt?: string;
  lastTestOk?: boolean;
  lastCutoverAt?: string;
  lastAutoSyncAt?: string;
  autoSyncStatus?: 'WAITING_SERVER_ENV' | 'SYNCED_READY';
  cutoverStage: 'IDLE' | 'PREFLIGHT_VERIFIED' | 'DUAL_WRITE_READY' | 'CUTOVER_ACTIVE';
  updatedAt: string;
}

export interface FeatureModule {
  code: 'POS_BASIC' | 'QR_TABLE_KITCHEN' | 'ACCOUNTING_FULL' | 'TAX_CORETAX' | 'MULTI_BRANCH';
  name: string;
  description: string;
  monthlyPrice: string; // NUMERIC(19, 4)
  isCore: boolean;
}

export type AccountScope = 'DEMO' | 'REAL' | 'SIMULATION';

export interface ReceiptDesignConfig {
  showLogo: boolean;
  logoSize: 'sm' | 'md' | 'lg';
  brandingBannerUrl?: string;
  headerAlignment: 'center' | 'left';
  headerTagline: string;
  showAddress: boolean;
  showNpwp: boolean;
  showCustomerInfo: boolean;
  showCashierInfo: boolean;
  showItemNotes: boolean;
  showDiscountLine: boolean;
  showServiceChargeLine: boolean;
  showTaxLine: boolean;
  showDppDetailLine: boolean;
  dividerStyle: 'dashed' | 'dotted' | 'solid' | 'double';
  showFeedbackQr: boolean;
  feedbackQrUrl: string;
  feedbackQrLabel: string;
  showFooter: boolean;
  showWhatsappFooter?: boolean;
  whatsappFooterNote?: string;
  showPoweredBy: boolean;
}

export type WhatsappChannelPreference = 'WA_ME_DIRECT' | 'FONNTE_MASTER' | 'FONNTE_OWN';
export type WaFonnteQuotaTier = '1000' | '10000';

export interface WaFonnteMessageLogEntry {
  id: string;
  tenantId: string;
  tenantName: string;
  targetPhone: string;
  gatewayMode: 'FONNTE_MASTER' | 'FONNTE_OWN';
  dispatchMode: 'LIVE_FONNTE' | 'SANDBOX_SIMULATED' | 'QUOTA_BLOCKED' | 'FAILED';
  documentType?: string;
  documentRef?: string | null;
  providerMessageId?: string | null;
  messagePreview: string;
  detail: string;
  monthlyUsedAfter: number;
  monthlyLimitSnapshot: number;
  createdAt: string;
}

export interface WaFonnteQuotaRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  ownerEmail: string;
  currentLimit: number;
  requestedLimit: number;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface MasterFonnteGatewayPublicConfig {
  masterTokenConfigured: boolean;
  masterTokenSource: 'ENV' | 'VAULT' | 'NONE';
  masterMaskedToken: string | null;
  allowTenantMasterRelay: boolean;
  dailyQuotaPerTenant: number;
  masterSenderFooter: string;
  updatedAt: string;
  todayUsageByTenant?: Record<string, number>;
  totalRelayedToday?: number;
  monthlyUsageByTenant?: Record<string, number>;
  tenantMonthlyQuotas?: Record<
    string,
    {
      tier: WaFonnteQuotaTier | 'CUSTOM';
      monthlyLimit: number;
      updatedAt: string;
      updatedBy?: string;
    }
  >;
  quotaRequests?: WaFonnteQuotaRequest[];
  pendingQuotaRequestsCount?: number;
}

export interface TenantFonntePublicConfig {
  tenantId: string;
  channelMode: WhatsappChannelPreference;
  hasAddOn: boolean;
  hasOwnToken: boolean;
  ownMaskedToken: string | null;
  ownSenderLabel: string;
  masterRelayAllowed: boolean;
  masterTokenConfigured: boolean;
  masterDailyQuota: number;
  masterUsedToday: number;
  masterSenderFooter: string;
  quotaTier?: WaFonnteQuotaTier | 'CUSTOM';
  monthlyQuota?: number;
  monthlyUsed?: number;
  lowQuotaWarning?: boolean;
  quotaExhausted?: boolean;
  pendingQuotaRequest?: WaFonnteQuotaRequest | null;
}

export type SyncScheduleMode = 'REALTIME' | 'DAILY_SCHEDULED';
export type BackupTimezoneId = 'Asia/Makassar' | 'Asia/Jakarta' | 'Asia/Jayapura';

export interface WorkspaceSyncPolicy {
  mode: SyncScheduleMode;
  dailyBackupHour: number; // 0..23, default 0 (00:00 WITA / jam 12 malam WITA)
  dailyBackupMinute: number; // 0..59, default 0
  timezone?: BackupTimezoneId; // default 'Asia/Makassar' (WITA / UTC+8)
  syncMasterCatalogOnLogin: boolean;
  lastAutoBackupAt?: string | null;
  lastMasterCatalogRevision?: string | null;
  lastMasterCatalogSyncAt?: string | null;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  vertical: BusinessVertical;
  taxEntity: TaxEntityType;
  isPkp: boolean;
  npwp16: string;
  nitku22: string;
  address: string;
  logoUrl?: string;
  receiptFooter: string;
  cumulativeTurnoverPriorMonths: string; // Prior YTD turnover in current tax year (NUMERIC)
  serviceChargeRate: string; // e.g., '0.05' for 5% on restaurants, '0' otherwise
  activeModules: FeatureModule['code'][];
  billingCycle?: BillingCycle;
  subscriptionPlan?: SubscriptionPlanCode;
  activeAddOns?: AddOnModuleCode[];
  extraWarehouseCount?: number;
  extraBranchCount?: number;
  extraStaffCount?: number;
  accountScope?: AccountScope; // 'DEMO' vs 'REAL' database isolation scope
  ownerAccountId?: string; // Strict per-user ownership ID
  workspaceVersion?: number; // Optimistic Concurrency Control monotonic version (ACID Isolation)
  settings: {
    autoPrintQrOrders: boolean;
    thermalPaperWidth: '58mm' | '80mm';
    qrisMdrRate: string; // Default '0.007' (0.7% standard QRIS MDR)
    /** Static merchant QRIS image (base64/URL) for QRIS Instan manual verification when Dynamic QRIS is inactive */
    staticQrisImageUrl?: string;
    staticQrisMerchantName?: string;
    receiptDesign?: ReceiptDesignConfig;
    fonnteSenderLabel?: string;
    fonnteAutoSendReceipt?: boolean;
    businessWhatsappNumber?: string; // User's own WhatsApp number for free wa.me direct sending (Basic+)
    whatsappChannelMode?: WhatsappChannelPreference; // User-selected channel: wa.me (free) vs Fonnte Master relay vs Own Fonnte (requires ADDON_WA_FONNTE)
    waFonnteQuotaTier?: WaFonnteQuotaTier; // '1000' (Rp35rb/bln) or '10000' (Rp70rb/bln)
    waFonnteMonthlyLimit?: number; // Active monthly WA Fonnte quota (1000, 10000, or custom Master Admin override)
    regionalTax?: TenantRegionalTaxSettings;
    manualMonthlyTurnoverAdjustments?: Record<string, string>; // Optional off-app monthly omzet adjustments keyed by YYYY-MM
    enableCashierShiftMode?: boolean; // Optional override: true = tampilkan Buka/Tutup Shift Kasir di POS, false = sembunyikan (hitung manual)
    syncPolicy?: WorkspaceSyncPolicy;
    nightModeDefault?: boolean; // Optional default Dark/Night mode for Cashier & KDS
    quickLockPinHash?: string | null; // Optional hashed 4-6 digit PIN for fast shift lock/unlock
    dailyRevenueTarget?: string; // Optional NUMERIC(19,4) daily sales goal for Owner Dashboard
    monthlyRevenueTarget?: string; // Optional NUMERIC(19,4) monthly sales goal for Owner Dashboard
    quickOnboardingDismissed?: boolean; // Dismisses the 3-step quick start card on Dashboard
    loyaltyProgram?: LoyaltyProgramConfig; // Member point earning & POS redemption settings
    ownerClosingPhoneWa?: string; // Owner WhatsApp number for 1-click daily closing recap
    ownerAuthorizationPinHash?: string | null; // Optional hashed 4-6 digit Owner/Manager PIN for sensitive cashier actions
    requireManagerPinForSensitiveActions?: boolean; // Require Manager PIN before manual cashier discount, refund/return, void, or selling price edits
    bypassManagerPinForOwnerLogin?: boolean; // Optional: skip Manager PIN prompt when logged in directly as Owner (CUSTOMER/MASTER_ADMIN), while keeping PIN mandatory for STAFF
  };
  createdAt: string;
}

// =========================================================================
// MULTI-BRANCH, WAREHOUSE, STOCK TRANSFER, SUPPLIER PO & BLIND OPNAME
// =========================================================================

export type BranchType = 'OUTLET' | 'CENTRAL_WAREHOUSE';

export interface Branch {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  branchType: BranchType;
  address: string;
  phone: string;
  nitku22: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface BranchStock {
  id: string;
  tenantId: string;
  branchId: string;
  productId: string;
  stockQty: string; // NUMERIC(19,4)
  minStockAlert: string; // NUMERIC(19,4)
  sellingPriceOverride?: string | null; // NUMERIC(19,4)
  movingAvgCost: string; // NUMERIC(19,4)
  updatedAt: string;
}

export type StockTransferStatus = 'REQUESTED' | 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';

export interface StockTransferItem {
  id: string;
  productId: string;
  productNameSnapshot: string;
  productName?: string;
  unitSnapshot?: string;
  unit?: string;
  requestedQty: string; // NUMERIC(19,4)
  shippedQty: string; // NUMERIC(19,4)
  receivedQty: string; // NUMERIC(19,4)
  damagedQty: string; // NUMERIC(19,4)
  unitCostAtShip: string; // NUMERIC(19,4)
  unitCostSnapshot?: string;
}

export interface StockTransfer {
  id: string;
  tenantId: string;
  transferNumber: string;
  sourceBranchId: string;
  sourceBranchName?: string;
  destinationBranchId: string;
  destinationBranchName?: string;
  status: StockTransferStatus;
  notes?: string;
  requestedBy: string;
  shippedAt?: string | null;
  receivedAt?: string | null;
  items: StockTransferItem[];
  createdAt: string;
}

export interface Supplier {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  address: string;
  paymentTermDays?: number;
  defaultTermDays?: number;
  notes?: string;
  isActive?: boolean;
  createdAt: string;
}

export interface SupplierDebtPayment {
  id: string;
  paidAt: string;
  amount: string; // NUMERIC(19,4)
  paymentAccountCode: '1101' | '1102';
  notes?: string;
}

export type StockOpnameSessionStatus = 'DRAFT' | 'IN_PROGRESS' | 'APPROVED' | 'CANCELLED';

export interface StockOpnameItem {
  id: string;
  productId: string;
  productNameSnapshot: string;
  productName?: string;
  skuSnapshot?: string;
  sku?: string;
  barcodeSnapshot?: string;
  unitSnapshot?: string;
  unit?: string;
  systemQtySnapshot: string; // NUMERIC(19,4)
  physicalQty: string; // NUMERIC(19,4)
  varianceQty: string; // NUMERIC(19,4)
  unitCostSnapshot: string; // NUMERIC(19,4)
  varianceValue: string; // NUMERIC(19,4)
  reasonCode?: StockAdjustmentReasonCode;
}

export interface StockOpnameSession {
  id: string;
  tenantId: string;
  branchId: string;
  branchName?: string;
  sessionNumber: string;
  status: StockOpnameSessionStatus;
  isBlindCount: boolean;
  totalVarianceValue: string; // NUMERIC(19,4)
  notes?: string;
  createdBy: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  items: StockOpnameItem[];
  createdAt: string;
}

// =========================================================================
// KOST & KONTRAKAN (BOARDING HOUSE)
// =========================================================================

export type BoardingRoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';

export type BoardingAddOnDurationMode = 'FOLLOW_RENT' | 'ONE_MONTH' | 'CUSTOM';

export interface BoardingFacilityAddOn {
  id: string;
  name: string;
  monthlyFee: string; // NUMERIC(19,4) per bulan
  durationMode?: BoardingAddOnDurationMode; // FOLLOW_RENT (default) | ONE_MONTH | CUSTOM
  durationMonths?: number; // Dipakai saat durationMode === 'CUSTOM' (1..24)
}

export interface BoardingRoom {
  id: string;
  tenantId: string;
  branchId?: string | null;
  roomNumber: string;
  roomType: string;
  monthlyPrice?: string; // NUMERIC(19,4)
  monthlyRate?: string; // Alias NUMERIC(19,4)
  annualPrice?: string; // NUMERIC(19,4)
  yearlyRate?: string; // Alias NUMERIC(19,4)
  status: BoardingRoomStatus;
  showOnLanding?: boolean;
  imageUrl?: string | null;
  facilities?: string;
  includedFacilities?: string[]; // Fasilitas standar yang sudah termasuk (include) harga sewa kamar
  notes?: string;
  createdAt?: string;
}

export type BoardingBillingCycle = 'BULANAN' | 'TAHUNAN';

export interface BoardingTenant {
  id: string;
  tenantId: string;
  roomId: string | null;
  fullName: string;
  nikKtp: string;
  phoneWa: string;
  emergencyContact: string;
  checkInDate: string; // YYYY-MM-DD
  billingCycle?: BoardingBillingCycle; // BULANAN (default) | TAHUNAN
  nextDueDate?: string; // YYYY-MM-DD — jatuh tempo pembayaran berikutnya
  depositAmount: string; // NUMERIC(19,4) -> Liability account 2106!
  includedFacilities?: string[]; // Fasilitas include yang disepakati saat Check-In
  facilityAddOns?: BoardingFacilityAddOn[]; // Tambahan fasilitas berbayar saat Check-In / Perpanjangan
  isActive: boolean;
  createdAt?: string;
}

export interface BoardingInvoice {
  id: string;
  tenantId: string;
  branchId?: string | null;
  roomId: string;
  boardingTenantId: string;
  periodMonth: string; // YYYY-MM atau TAHUNAN-2026-2027 atau 3BLN-2026-02
  billingCycle?: BoardingBillingCycle;
  monthsCount?: number; // Jumlah bulan sewa yang dibayar/diperpanjang (1..24)
  dueDate?: string; // YYYY-MM-DD — tanggal jatuh tempo tagihan
  rentAmount: string; // NUMERIC(19,4)
  utilityFee: string; // Total biaya add-on fasilitas (backward-compatible NUMERIC(19,4))
  facilityAddOns?: BoardingFacilityAddOn[]; // Rincian add-on fasilitas pada tagihan/perpanjangan ini
  lateFee: string; // Total denda telat NUMERIC(19,4)
  lateFeePerDay?: string; // Tarif denda per hari keterlambatan (opsional) NUMERIC(19,4)
  daysOverdue?: number; // Jumlah hari keterlambatan saat denda dihitung
  regionalTaxAmount?: string; // PBJT / Pajak Daerah (misal Kost >10 kamar) — dipisah ke Liabilitas 2103
  regionalTaxLabel?: string; // Label Pajak Daerah aktif (misal PBJT Kos >10 Kamar 10%)
  totalAmount: string; // NUMERIC(19,4)
  pph42Amount: string; // 10% PPh Final Sewa Bangunan Pasal 4(2)
  paymentStatus: 'UNPAID' | 'PAID' | 'OVERDUE';
  paidAt?: string | null;
  createdAt: string;
}

// =========================================================================
// PETERNAKAN & PERTANIAN (AGRO BATCH WIP & HARVEST HPP)
// =========================================================================

export type AgroBatchKind = 'TERNAK' | 'TANAMAN';
export type AgroBatchStatus = 'ACTIVE' | 'HARVESTED';

export interface AgroBatchUsage {
  id: string;
  agroBatchId: string;
  productId?: string | null; // Optional link to warehouse raw material
  usageCategory: 'BIBIT' | 'PAKAN' | 'PUPUK' | 'OBAT' | 'TENAGA_KERJA';
  description: string;
  qtyUsed: string; // NUMERIC(19,4)
  unit: string;
  unitCost: string; // NUMERIC(19,4)
  totalCost: string; // NUMERIC(19,4)
  usageDate: string; // YYYY-MM-DD
  createdAt: string;
}

export interface AgroHarvest {
  id: string;
  agroBatchId: string;
  targetProductId: string;
  targetProductName: string;
  harvestDate: string; // YYYY-MM-DD
  netHarvestQty: string; // NUMERIC(19,4)
  unit: string; // Kg / Ekor / Ton
  totalBatchCost: string; // NUMERIC(19,4)
  unitHppComputed: string; // NUMERIC(19,4) = totalBatchCost / netHarvestQty
  createdAt: string;
}

export interface AgroBatch {
  id: string;
  tenantId: string;
  branchId?: string | null;
  name: string;
  batchKind?: AgroBatchKind;
  agroType?: AgroBatchKind;
  startDate: string; // YYYY-MM-DD
  initialQty: string; // NUMERIC(19,4)
  mortalityQty: string; // NUMERIC(19,4)
  unit: string; // Ekor / Bibit / Hektar
  status: AgroBatchStatus;
  accumulatedCost: string; // NUMERIC(19,4)
  notes?: string;
  usages: AgroBatchUsage[];
  harvests: AgroHarvest[];
  createdAt: string;
}

// =========================================================================
// CASHIER SHIFT, ANTI-FRAUD AUDIT LOG, PROMO, WHOLESALE TIERS & CRM
// =========================================================================

export interface CashierShift {
  id: string;
  tenantId: string;
  branchId?: string | null;
  cashierName: string;
  cashierEmail: string;
  openingCash: string; // NUMERIC(19,4)
  expectedCash: string; // NUMERIC(19,4)
  nonCashTotal?: string; // NUMERIC(19,4)
  actualClosingCash?: string | null; // NUMERIC(19,4)
  cashVariance?: string; // actualClosingCash - expectedCash
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  closedAt?: string | null;
}

export type SensitiveAuditAction =
  | 'VOID_ORDER'
  | 'REFUND'
  | 'MANUAL_DISCOUNT'
  | 'PRICE_OVERRIDE'
  | 'SHIFT_VARIANCE'
  | 'ADMIN_UPDATE_LANDING_PAGE'
  | 'ADMIN_COMPLETE_LANDING_ASSISTANCE';

export interface AuditLog {
  id: string;
  tenantId: string;
  branchId?: string | null;
  actorName: string;
  actorEmail: string;
  actionType: SensitiveAuditAction;
  referenceId?: string | null;
  amount: string; // NUMERIC(19,4)
  reason: string;
  createdAt: string;
}

export type PromotionType = 'PERCENT' | 'FIXED' | 'BUY_X_GET_Y' | 'COMBO';

export interface Promotion {
  id: string;
  tenantId: string;
  code?: string;
  name: string;
  promoType: PromotionType;
  discountValue: string; // % or Rp NUMERIC(19,4)
  minPurchase: string; // NUMERIC(19,4)
  buyQty?: number;
  getQty?: number;
  /** Kosong/undefined = berlaku untuk semua barang/layanan; berisi ID produk = khusus barang tertentu */
  applicableProductIds?: string[];
  /** Jika true, promo berlaku selamanya tanpa batas tanggal mulai/berakhir */
  isPermanent?: boolean;
  /** Khusus promoType === 'COMBO' (Paket Bundling): harga paket bundling dalam Rp NUMERIC(19,4) */
  bundlePrice?: string;
  /** Catatan singkat syarat promo untuk kasir (opsional) */
  description?: string;
  /** Tanggal mulai promo (YYYY-MM-DD, inklusif) */
  startDate?: string;
  /** Tanggal berakhir promo (YYYY-MM-DD, inklusif; otomatis nonaktif setelah lewat) */
  endDate?: string;
  /** Jika true, otomatis terpasang di Kasir POS saat produk promo masuk keranjang pada periode aktif */
  autoApply?: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface PriceTier {
  id: string;
  tenantId: string;
  productId: string;
  minQty: string; // NUMERIC(19,4)
  tierPrice: string; // NUMERIC(19,4)
  label: string; // e.g., "Grosir >= 10 pcs" or "Harga 1 Dus (24 pcs)"
}

export interface KasbonPaymentRecord {
  id: string;
  receiptNumber: string;
  amount: string; // NUMERIC(19,4)
  remainingAfter: string; // NUMERIC(19,4)
  paymentAccountCode: '1101' | '1102';
  paymentLabel: string;
  notes?: string;
  paidAt: string;
  actorName: string;
}

export interface LoyaltyProgramConfig {
  enabled: boolean;
  /** Rupiah spent per 1 point earned (default '10000' -> Rp10.000 = 1 poin) */
  earnPerRupiah: string;
  /** Discount value in Rupiah per 1 redeemed point (default '100' -> 1 poin = Rp100) */
  pointValueRupiah: string;
  /** Minimum point balance required to redeem at POS (default 10) */
  minRedeemPoints: number;
  /** Max percentage of subtotal coverable by loyalty points (default 50%) */
  maxRedeemPercent: number;
}

export interface LoyaltyLedgerEntry {
  id: string;
  type: 'EARN' | 'REDEEM' | 'ADJUST';
  pointsDelta: number; // positive for EARN, negative for REDEEM
  balanceAfter: number;
  discountValue?: string; // NUMERIC(19,4) when type === 'REDEEM'
  orderNumber?: string;
  note: string;
  createdAt: string;
}

export interface CustomerCrm {
  id: string;
  tenantId: string;
  name: string;
  phoneWa: string;
  email?: string;
  totalSpent?: string; // NUMERIC(19,4)
  totalSpend?: string; // Alias NUMERIC(19,4)
  loyaltyPoints: number;
  loyaltyHistory?: LoyaltyLedgerEntry[];
  receivableBalance?: string; // Buku Piutang Warung Sembako NUMERIC(19,4)
  kasbonPayments?: KasbonPaymentRecord[];
  notes?: string;
  createdAt: string;
}

export type CrmCustomer = CustomerCrm;

// =========================================================================
// MASTER ADMIN DEMO CONTROL & APPOINTMENT REQUESTS
// =========================================================================

export type GlobalDemoMode = 'PUBLIC_INSTANT' | 'APPOINTMENT_APPROVAL';
export type DemoRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface SystemDemoConfig {
  globalDemoMode: GlobalDemoMode;
  demoMode?: GlobalDemoMode;
  requireRegistrationForDemo?: boolean;
  demoVisibility: Record<BusinessVertical, boolean>;
  visibleDemoVerticals?: BusinessVertical[];
  defaultDemoDurationDays: number;
  defaultDurationDays?: number;
  customEnabledPlan: SubscriptionPlanCode;
  allowedDemoPlan?: SubscriptionPlanCode;
  customEnabledAddOns: AddOnModuleCode[];
  adminWhatsapp?: string;
  adminContactName?: string;
  updatedAt: string;
}

export interface DemoAppointmentRequest {
  id: string;
  fullName: string;
  businessName: string;
  phoneWa?: string;
  whatsappNumber?: string;
  email: string;
  vertical: BusinessVertical;
  branchCount: number;
  requestedModules?: string[];
  preferredDate?: string;
  preferredSchedule?: string;
  notes: string;
  status: DemoRequestStatus;
  approvedAccountId?: string | null;
  approvedTenantId?: string | null;
  approvedEmail?: string | null;
  approvedPassword?: string | null;
  demoExpiresAt?: string | null;
  magicAccessToken?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

// =========================================================================
// EXISTING CORE MODELS (BACKWARD-COMPATIBLE)
// =========================================================================

export interface CustomFieldDefinition {
  id: string;
  tenantId: string;
  targetEntity: CustomFieldTarget;
  fieldKey: string;
  fieldLabel: string;
  fieldType: CustomFieldType;
  options: string[];
  isRequired: boolean;
}

export interface Category {
  id: string;
  tenantId: string;
  name: string;
  sortOrder: number;
}

export interface ProductModifierOption {
  id: string;
  label: string;
  priceDelta: string; // NUMERIC(19,4)
  isDefault?: boolean;
  isAvailable?: boolean;
  /** Optional raw material / stock product ID deducted automatically when this option is ordered */
  ingredientProductId?: string | null;
  /** Optional quantity of ingredientProductId deducted per 1 ordered menu item (NUMERIC 19,4) */
  ingredientQty?: string | null;
}

export interface ProductModifierGroup {
  id: string;
  name: string;
  selectionType: 'SINGLE' | 'MULTIPLE';
  required: boolean;
  maxSelect?: number;
  options: ProductModifierOption[];
}

export interface SelectedOrderModifier {
  groupId: string;
  groupName: string;
  optionId: string;
  optionLabel: string;
  priceDelta: string; // NUMERIC(19,4)
  ingredientProductId?: string | null;
  ingredientQty?: string | null;
}

export interface Product {
  id: string;
  tenantId: string;
  categoryId: string | null;
  sku: string;
  barcodeQr: string;
  /** Optional 1-5 digit PLU code for weighing scales (e.g. 101 -> EAN-13 scale barcode 2000101WWWWW C) */
  pluCode?: string;
  name: string;
  description: string;
  imageUrl?: string;
  productType?: string; // Jenis barang (e.g., Minyak Goreng, Gula Pasir, Permen & Es Krim)
  brand?: string; // Merek (e.g., Bimoli, Gulaku, Kopiko)
  variant?: string; // Varian / rasa / seri (e.g., Coffee Candy, Original, Cappuccino)
  sizeLabel?: string; // Ukuran / kemasan (e.g., 2 L, 1 kg, 5 gram)
  purchaseReceiptImageUrl?: string; // Foto nota bukti pembelian awal (cross-check & pajak)
  purchaseReceiptNumber?: string;
  supplierName?: string;
  itemType: ItemType;
  unit: string;
  secondaryUnit?: string; // Satuan bertingkat e.g. 'dus' / 'sak'
  secondaryUnitRatio?: string; // e.g. '24' (1 dus = 24 pcs)
  secondaryUnitSellingPrice?: string; // NUMERIC(19,4) harga jual per satuan besar (opsional, default sellingPrice * ratio)
  sellingPrice: string; // NUMERIC(19,4)
  costPriceAvg: string; // NUMERIC(19,4)
  stockQty: string; // NUMERIC(19,4) — total stok (warehouseQty + shelfQty)
  warehouseQty?: string; // NUMERIC(19,4) — sisa stok di gudang penyimpanan
  shelfQty?: string; // NUMERIC(19,4) — sisa stok di rak pajangan toko
  minStockAlert: string; // NUMERIC(19,4)
  isLuxuryGoods: boolean;
  isTaxExempt: boolean; // e.g., staple foods PP 49/2022
  isAvailable: boolean;
  showOnLanding?: boolean;
  expiryDate?: string; // Optional YYYY-MM-DD expiration date for perishable / FMCG stock tracking
  /** Optional multi-attribute variant matrix (e.g. Ukuran S/M/L x Warna Hitam/Putih) with per-variant SKU & stock */
  variantMatrix?: Array<{
    id: string;
    name: string;
    attributes: Record<string, string>;
    sku: string;
    barcodeQr?: string;
    sellingPrice?: string;
    costPriceAvg?: string;
    stockQty: string;
  }>;
  /** Optional F&B customization modifier groups (Ukuran Cup, Suhu, Level Es, Level Gula, Level Pedas, Topping/Add-on) */
  modifierGroups?: ProductModifierGroup[];
  recipeTemplateId?: string | null;
  customAttributes: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface ProductRecipe {
  id: string;
  tenantId: string;
  menuProductId: string;
  ingredientProductId: string;
  quantityRequired: string; // NUMERIC(19,4)
}

export interface RecipeTemplateIngredient {
  ingredientProductId: string;
  quantityRequired: string; // NUMERIC(19,4)
}

export interface RecipeTemplate {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  yieldPortions: number; // default 1 porsi
  ingredients: RecipeTemplateIngredient[];
  createdAt: string;
}

export type StockAdjustmentReasonCode =
  | 'BREAKAGE'
  | 'LOSS'
  | 'EXPIRED'
  | 'SHRINKAGE'
  | 'INTERNAL_USE'
  | 'OPNAME_SURPLUS'
  | 'CORRECTION';

export interface InventoryMovement {
  id: string;
  tenantId: string;
  branchId?: string | null;
  productId: string;
  movementType:
    | 'IN_PURCHASE'
    | 'OUT_SALE'
    | 'OUT_RECIPE'
    | 'OPNAME_ADJ'
    | 'TRANSFER_OUT'
    | 'TRANSFER_IN'
    | 'AGRO_USAGE'
    | 'AGRO_HARVEST'
    | 'RETURN_IN';
  qtyChange: string;
  unitCost: string;
  referenceId: string | null;
  reasonCode?: StockAdjustmentReasonCode;
  notes?: string;
  receiptImageUrl?: string; // Bukti foto nota pembelian untuk cross-check & pelaporan pajak
  receiptNumber?: string;
  supplierName?: string;
  actorName?: string;
  variantId?: string;
  variantName?: string;
  createdAt: string;
}

export interface RestaurantTable {
  id: string;
  tenantId: string;
  branchId?: string | null;
  tableNumber: string;
  qrToken: string;
  isActive: boolean;
  mergedWithTableId?: string | null;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  itemNameSnapshot: string;
  qty: string;
  unitPrice: string;
  unitCogs: string;
  variantId?: string;
  variantName?: string;
  selectedModifiers?: SelectedOrderModifier[];
  notes?: string;
}

export interface Payment {
  id: string;
  tenantId: string;
  orderId: string;
  paymentMethod: PaymentMethod;
  amountPaid: string;
  cashPortion?: string; // NUMERIC(19,4) — used by SPLIT_CASH_QRIS
  nonCashPortion?: string; // NUMERIC(19,4) — used by SPLIT_CASH_QRIS
  mdrFee: string;
  gatewayRefId: string | null;
  paymentNote?: string; // Optional bank / EDC approval code / card last-4 note
  paidAt: string | null;
}

export interface Order {
  id: string;
  tenantId: string;
  branchId?: string | null;
  parentOrderId?: string | null; // For Split Bill tracking
  orderNumber: string;
  orderSource: OrderSource;
  salesChannel?: SalesChannelType;
  channelCommissionFee?: string; // NUMERIC(19,4) marketplace / platform commission deducted
  orderMode?: OrderMode; // DINE_IN, TAKEAWAY, DELIVERY
  tableId: string | null;
  tableNumber?: string;
  customerName: string;
  customerPhoneWa?: string;
  customerId?: string | null;
  promoCodeApplied?: string | null;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountAmount?: string; // NUMERIC(19,4)
  subtotal: string;
  discountAmount: string;
  serviceCharge: string;
  taxType: TaxType;
  dppNilaiLain: string; // Explicit 11/12 DPP for PMK 131/2024 compliance
  taxAmount: string;
  grandTotal: string;
  totalCogs: string;
  paymentStatus: PaymentStatus;
  kitchenStatus: KitchenStatus;
  isOpenBill?: boolean;
  isReceiptPrinted: boolean;
  cashierEmail?: string;
  stylistName?: string;
  stylistCommissionRate?: string;
  stylistCommissionAmount?: string;
  items: OrderItem[];
  payment?: Payment;
  customAttributes: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface OperationalExpense {
  id: string;
  tenantId: string;
  branchId?: string | null;
  expenseAccountId: string;
  expenseAccountCode?: string;
  paymentAccountId: string;
  paymentAccountCode?: string;
  expenseDate: string;
  description: string;
  amount: string;
  withholdingTaxType: WithholdingTaxType;
  withholdingTaxAmount: string;
  receiptImageUrl?: string;
  customAttributes: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface FixedAsset {
  id: string;
  tenantId: string;
  assetCode: string;
  name: string;
  acquisitionDate: string;
  acquisitionCost: string;
  salvageValue: string;
  usefulLifeMonths: number;
  depreciationMethod: 'STRAIGHT_LINE';
  accumulatedDepreciation: string;
  assetAccountId: string;
  accumDeprAccountId: string;
  deprExpenseAccountId: string;
  status: 'ACTIVE' | 'FULLY_DEPRECIATED' | 'DISPOSED';
}

export interface Account {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  category: AccountCategory;
  normalBalance: BalanceSide;
  isSystemLocked: boolean;
}

export interface JournalLine {
  id: string;
  journalEntryId: string;
  accountId: string;
  accountCodeSnapshot: string;
  accountNameSnapshot: string;
  debit: string;
  credit: string;
  memo?: string;
}

export interface JournalEntry {
  id: string;
  tenantId: string;
  branchId?: string | null;
  entryNumber: string;
  entryDate: string;
  sourceModule:
    | 'POS'
    | 'QR_ORDER'
    | 'EXPENSE'
    | 'INVENTORY'
    | 'DEPRECIATION'
    | 'REVERSAL'
    | 'OPENING'
    | 'STOCK_TRANSFER'
    | 'PURCHASE'
    | 'OPNAME'
    | 'SHIFT'
    | 'KOST'
    | 'AGRO'
    | 'SALES_RETURN';
  sourceId: string | null;
  description: string;
  status: 'POSTED' | 'REVERSED';
  reversedEntryId: string | null;
  lines: JournalLine[];
  createdAt: string;
}

export interface TaxonomyProductType {
  id: string;
  categoryId: string;
  name: string;
  allowedMeasurementUnits?: string[];
  brandPacks?: Record<string, { sizes?: string[]; units?: string[] }>;
  brandVariants?: Record<string, string[]>;
}

export interface TaxonomyBrand {
  id: string;
  categoryId: string;
  productTypeId: string | null;
  name: string;
}

export interface TaxonomyVariant {
  id: string;
  categoryId: string | null;
  productTypeId: string | null;
  name: string;
  brandNames?: string[];
}

export interface TaxonomySize {
  id: string;
  categoryId: string | null;
  productTypeId: string | null;
  label: string;
  measurementUnit?: string;
  brandNames?: string[];
}

export interface TaxonomyUnit {
  id: string;
  categoryId: string | null;
  productTypeId: string | null;
  name: string;
  brandNames?: string[];
}

export interface CatalogTaxonomy {
  presetVersion?: number;
  productTypes: string[];
  brands: string[];
  variants?: string[];
  sizes: string[];
  units: string[];
  productTypeItems?: TaxonomyProductType[];
  brandItems?: TaxonomyBrand[];
  variantItems?: TaxonomyVariant[];
  sizeItems?: TaxonomySize[];
  unitItems?: TaxonomyUnit[];
}

export type PurchaseOrderStatus = 'DRAFT' | 'SENT' | 'ORDERED' | 'PARTIAL' | 'RECEIVED' | 'CANCELLED';

export interface PurchaseOrderItem {
  id?: string;
  productId: string;
  productNameSnapshot?: string;
  productName?: string;
  skuSnapshot?: string;
  sku?: string;
  unitSnapshot?: string;
  unit?: string;
  orderedQty: string; // NUMERIC(19,4)
  receivedQty?: string; // NUMERIC(19,4)
  unitCostEstimate?: string; // NUMERIC(19,4)
  unitCost?: string; // Alias NUMERIC(19,4)
  lineTotal: string; // NUMERIC(19,4)
  dailyVelocitySnapshot?: string;
  daysOfCoverSnapshot?: string;
}

export interface PurchaseOrder {
  id: string;
  tenantId: string;
  branchId?: string | null;
  supplierId?: string | null;
  poNumber: string;
  supplierName: string;
  supplierPhone?: string;
  orderDate?: string; // YYYY-MM-DD
  expectedDeliveryDate?: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD for TEMPO_HUTANG
  paymentType?: 'TUNAI' | 'TEMPO_HUTANG';
  landedCostShipping?: string; // NUMERIC(19,4) ongkir menambah HPP
  amountPaid?: string; // NUMERIC(19,4)
  paidAmount?: string; // Alias NUMERIC(19,4)
  debtPayments?: SupplierDebtPayment[];
  status: PurchaseOrderStatus;
  totalEstimatedCost: string; // NUMERIC(19,4)
  notes?: string;
  receiptImageUrl?: string;
  items: PurchaseOrderItem[];
  receivedAt?: string | null;
  createdByName?: string;
  createdAt: string;
}

export type StaffPermission =
  | 'POS_CASHIER'
  | 'INVENTORY_RESTOCK'
  | 'INVENTORY_OPNAME'
  | 'CATALOG_MANAGE'
  | 'EXPENSE_INPUT'
  | 'ACCOUNTING_TAX'
  | 'TABLES_KITCHEN';

export interface StaffAccount {
  id: string;
  tenantId: string;
  branchId?: string | null;
  fullName: string;
  username?: string;
  email: string;
  password: string;
  /** Server-side scrypt password hash; plaintext `password` is masked to '••••••••' once stored */
  passwordHash?: string;
  phone?: string;
  roleTitle: string;
  permissions: StaffPermission[];
  isActive: boolean;
  /** Auto-logout timeout in minutes when idle (0 or undefined = disabled by default for staff) */
  idleTimeoutMinutes?: number;
  createdAt: string;
}

export type ActivityActionType =
  | 'AUTH_LOGIN'
  | 'POS_SALE'
  | 'RESTOCK_PURCHASE'
  | 'PURCHASE_ORDER'
  | 'STOCK_OPNAME'
  | 'STOCK_TRANSFER'
  | 'CATALOG_CHANGE'
  | 'EXPENSE_RECORD'
  | 'ACCOUNTING_ACTION'
  | 'STAFF_MANAGE'
  | 'SETTINGS_UPDATE'
  | 'SHIFT_CLOSE'
  | 'KOST_BILLING'
  | 'AGRO_HARVEST'
  | 'SALES_RETURN'
  | 'VOID_ORDER'
  | 'CONTRACT_GENERATED'
  | 'HR_ATTENDANCE'
  | 'HR_PAYROLL';

export interface ActivityLogEntry {
  id: string;
  tenantId: string;
  branchId?: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: 'OWNER' | 'STAFF' | 'MASTER_ADMIN';
  actionType: ActivityActionType;
  summary: string;
  createdAt: string;
}

export interface TenantWorkspaceData {
  tenant: Tenant;
  accounts: Account[];
  categories: Category[];
  taxonomy?: CatalogTaxonomy;
  products: Product[];
  recipes: ProductRecipe[];
  recipeTemplates?: RecipeTemplate[];
  inventoryMovements: InventoryMovement[];
  purchaseOrders?: PurchaseOrder[];
  tables: RestaurantTable[];
  orders: Order[];
  expenses: OperationalExpense[];
  fixedAssets: FixedAsset[];
  customFields: CustomFieldDefinition[];
  journalEntries: JournalEntry[];
  staffAccounts?: StaffAccount[];
  activityLogs?: ActivityLogEntry[];
  // Multi-Branch, Warehouse, Suppliers & Blind Opname
  branches?: Branch[];
  branchStocks?: BranchStock[];
  stockTransfers?: StockTransfer[];
  suppliers?: Supplier[];
  opnameSessions?: StockOpnameSession[];
  stockOpnameSessions?: StockOpnameSession[];
  // Kost & Kontrakan
  boardingRooms?: BoardingRoom[];
  boardingTenants?: BoardingTenant[];
  boardingInvoices?: BoardingInvoice[];
  // Peternakan & Pertanian
  agroBatches?: AgroBatch[];
  agroUsages?: AgroBatchUsage[];
  agroHarvests?: AgroHarvest[];
  // Shifts, Audit Log, Promos, Price Tiers & CRM
  cashierShifts?: CashierShift[];
  auditLogs?: AuditLog[];
  promotions?: Promotion[];
  priceTiers?: PriceTier[];
  crmCustomers?: CustomerCrm[];
  // Specialized UMKM Vertical Operational Modules (Laundry, Rental, Courts, Homestay, Bimbel, PetShop, Manufaktur, Bakery PO, etc.)
  verticalOps?: VerticalOperationsState;
  // Sales Returns & Digital Contract Generator
  salesReturns?: SalesReturnRecord[];
  contractTemplates?: DigitalContractTemplate[];
  digitalContracts?: DigitalContractRecord[];
  // Employee Attendance (Face Recognition / Fingerprint) & Payroll / BPJS
  hrSettings?: HrWorkspaceSettings;
  staffBiometrics?: StaffBiometricProfile[];
  staffAttendances?: StaffAttendanceRecord[];
  staffCompensations?: StaffCompensationProfile[];
  payrollSlips?: PayrollSlip[];
  // Recurring Monthly Expenses & Accounting Period Locks
  recurringExpenses?: RecurringExpenseTemplate[];
  closedAccountingPeriods?: ClosedAccountingPeriod[];
  // Public Storefront Bookings synced from Upstash Redis into Neon on scheduled/manual backup
  publicBookings?: PublicStorefrontBookingRecord[];
}

export interface RecurringExpenseTemplate {
  id: string;
  tenantId: string;
  name: string;
  expenseAccountId: string;
  paymentAccountId: string;
  amount: string; // NUMERIC(19,4)
  dueDayOfMonth: number; // 1..28
  lastPaidMonth?: string | null; // YYYY-MM
  isActive: boolean;
  notes?: string;
  createdAt: string;
}

export interface ClosedAccountingPeriod {
  monthKey: string; // YYYY-MM
  closedAt: string;
  closedBy: string;
  netProfitSnapshot: string;
  totalRevenueSnapshot: string;
  notes?: string;
}

export type CustomerAccountStatus =
  | 'ACTIVE'
  | 'TRIAL'
  | 'SUSPENDED'
  | 'DEACTIVATED'
  | 'PENDING_PAYMENT';
export type BillingCycle = 'MONTHLY' | 'ANNUAL' | 'LIFETIME';

export interface SubscriptionInvoice {
  id: string;
  invoiceNumber: string;
  customerEmail: string;
  billingCycle: BillingCycle;
  selectedModules: FeatureModule['code'][];
  planCode?: SubscriptionPlanCode;
  selectedAddOns?: AddOnModuleCode[];
  waFonnteQuotaTier?: WaFonnteQuotaTier;
  subtotalAmount: string; // NUMERIC(19,4)
  dppNilaiLain: string; // PMK 131/2024 11/12
  ppnAmount: string; // 12% x DPP Nilai Lain = 11% effective
  grandTotal: string;
  paymentMethod: PaymentMethod;
  paymentStatus: 'PENDING_PAYMENT' | 'VERIFIED_PAID';
  gatewayProvider?: 'DOKU' | 'SIMULATOR';
  dokuEnvironment?: 'SANDBOX' | 'PRODUCTION';
  dokuCheckoutUrl?: string | null;
  qrString?: string | null;
  tenantId?: string | null;
  planAppliedAt?: string | null;
  gatewayRefId: string | null;
  paidAt: string | null;
  createdAt: string;
}

export type AccountOrigin = 'SYSTEM_BUILT_IN' | 'USER_REGISTERED' | 'ADMIN_CREATED';

export interface ManagedCustomerAccount {
  id: string;
  fullName: string;
  username?: string;
  email: string;
  passwordDemo: string;
  passwordHash?: string;
  allowGoogleLogin?: boolean;
  allowPasswordLogin?: boolean;
  allowPasskeyLogin?: boolean;
  phone: string;
  role: MemberRole;
  status: CustomerAccountStatus;
  billingCycle: BillingCycle;
  subscriptionPlan?: SubscriptionPlanCode;
  activeModules: FeatureModule['code'][];
  activeAddOns?: AddOnModuleCode[];
  monthlyRecurringRevenue: string; // NUMERIC(19,4)
  maxTenantsAllowed: number;
  tenantIds: string[];
  primaryTenantId: string;
  accountScope?: AccountScope;
  accountOrigin?: AccountOrigin;
  isDemoAccount?: boolean;
  demoVertical?: BusinessVertical;
  demoExpiresAt?: string | null;
  demoAuthMethod?: 'PASSWORD' | 'GOOGLE';
  demoStyle?: 'PRESET_DATA' | 'CUSTOM_BLANK';
  onboardingCompleted: boolean;
  lastInvoiceNumber: string;
  lastPaidAt: string;
  validUntil: string;
  adminNotes: string;
  /** Auto-logout timeout in minutes when idle (0 or undefined = disabled by default for UMKM owner) */
  idleTimeoutMinutes?: number;
  createdAt: string;
}

export interface MasterAdminAccountSummary {
  id: string;
  username?: string;
  email: string;
  fullName: string;
  phone: string;
  status: 'ACTIVE' | 'SUSPENDED';
  allowGoogleLogin: boolean;
  allowPasswordLogin: boolean;
  allowPasskeyLogin?: boolean;
  isPrimaryOwner: boolean;
  accountOrigin?: AccountOrigin;
  hasPassword: boolean;
  notes: string;
  /** Auto-logout timeout in minutes when idle (defaults to 30 minutes for Master Admin) */
  idleTimeoutMinutes?: number;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppSession {
  role: 'GUEST' | 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';
  accountScope?: AccountScope;
  username?: string;
  email: string;
  fullName: string;
  phone?: string;
  customerId?: string;
  firebaseUid?: string;
  authProvider?:
    | 'FIREBASE_GOOGLE'
    | 'FIREBASE_EMAIL'
    | 'SAAS_ACCOUNT'
    | 'BETTER_AUTH_GOOGLE'
    | 'BETTER_AUTH_EMAIL';
  staffId?: string;
  staffTenantId?: string;
  staffRoleTitle?: string;
  staffPermissions?: StaffPermission[];
  impersonatingCustomerId?: string;
  impersonatingCustomerName?: string;
  /** Active idle auto-logout timeout in minutes (0 = disabled; 30 default for Master Admin) */
  idleTimeoutMinutes?: number;
  sessionId?: string;
  realtimeUserChannel?: string;
  token?: string;
}

// =========================================================================
// MULTI-PROVIDER PAYMENT GATEWAY (DOKU QRIS DINAMIS, SIMULATOR, MANUAL),
// CUSTOMER DISPLAY, ASSISTANCE REQUESTS, SETTLEMENTS & CUSTOM WA TEMPLATES
// =========================================================================

export type PaymentGatewayProvider =
  | 'SIMULATOR'
  | 'DOKU'
  | 'MIDTRANS'
  | 'DUITKU'
  | 'TRIPAY'
  | 'MANUAL_ONLY';

export type GatewayEnvironment = 'SANDBOX' | 'PRODUCTION';
export type FeeBearer = 'MERCHANT' | 'CUSTOMER';

export interface EnabledPaymentChannels {
  cash: boolean;
  qris_dynamic: boolean;
  ewallet_gopay: boolean;
  ewallet_shopeepay: boolean;
  ewallet_dana: boolean;
  ewallet_ovo: boolean;
  va_bca: boolean;
  va_mandiri: boolean;
  va_bri: boolean;
  va_bni: boolean;
  va_bsi: boolean;
  va_permata: boolean;
  manual_transfer: boolean;
}

export interface ManualBankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  isActive: boolean;
}

export type PaymentSetupStatus =
  | 'SIMULATOR_MODE'
  | 'MANUAL_ONLY'
  | 'ASSISTANCE_REQUESTED'
  | 'ASSISTANCE_IN_PROGRESS'
  | 'ACTIVE';

export interface TenantPaymentConfig {
  id: string;
  tenantId: string;
  provider: PaymentGatewayProvider;
  environment: GatewayEnvironment;
  merchantCode?: string | null;
  // Server-side encrypted blobs (never returned raw to frontend)
  encryptedServerKey?: string | null;
  encryptedClientKey?: string | null;
  encryptedPrivateKey?: string | null;
  // Masked previews safe for UI rendering (e.g., "Mid-server-****9a2b")
  maskedServerKey?: string | null;
  maskedClientKey?: string | null;
  maskedPrivateKey?: string | null;
  hasServerKey?: boolean;
  hasClientKey?: boolean;
  hasPrivateKey?: boolean;
  feeBearer: FeeBearer;
  qrisMdrPercent: string; // Decimal(5,4) e.g. '0.0070'
  vaFlatFee: string; // Decimal(19,4) e.g. '4250.0000'
  ewalletFeePercent: string; // Decimal(5,4) e.g. '0.0200'
  enabledChannels: EnabledPaymentChannels;
  manualBankAccounts: ManualBankAccount[];
  setupStatus: PaymentSetupStatus;
  lastTestedAt?: string | null;
  configuredByAdminId?: string | null;
  updatedAt: string;
}

export type PaymentCheckoutMode = 'COUNTER_SCREEN' | 'MOBILE_SELF_ORDER';
export type PaymentCategory =
  | 'CASH'
  | 'QRIS_DYNAMIC'
  | 'EWALLET_DIRECT'
  | 'VIRTUAL_ACCOUNT'
  | 'MANUAL_TRANSFER';

export type PaymentTxnStatus =
  | 'PENDING'
  | 'WAITING_MANUAL_VERIFY'
  | 'PAID'
  | 'EXPIRED'
  | 'FAILED'
  | 'SETTLED';

export interface PaymentTransaction {
  id: string;
  tenantId: string;
  branchId?: string | null;
  orderId?: string | null;
  boardingInvoiceId?: string | null;
  orderNumber?: string;
  customerName?: string;
  tableNumber?: string;
  provider: PaymentGatewayProvider;
  checkoutMode: PaymentCheckoutMode;
  paymentCategory: PaymentCategory;
  channelCode: string; // QRIS | GOPAY | SHOPEEPAY | DANA | OVO | VA_BCA | VA_BRI | VA_MANDIRI | VA_BNI | VA_BSI | VA_PERMATA | MANUAL_BANK
  baseAmount: string; // Decimal(19,4)
  uniqueCode?: number | null;
  customerAdminFee: string; // Decimal(19,4)
  gatewayMdrFee: string; // Decimal(19,4)
  totalPayable: string; // Decimal(19,4)
  netSettlementAmount: string; // Decimal(19,4)
  gatewayRefId?: string | null;
  qrString?: string | null;
  qrImageUrl?: string | null;
  vaNumber?: string | null;
  deeplinkUrl?: string | null;
  ovoPhoneNumber?: string | null;
  manualProofUrl?: string | null;
  status: PaymentTxnStatus;
  expiresAt?: string | null;
  paidAt?: string | null;
  rawWebhookPayload?: Record<string, unknown> | null;
  createdAt: string;
}

export interface CustomerDisplaySnapshot {
  branchId: string;
  tenantId: string;
  tenantName: string;
  branchName: string;
  state: 'IDLE' | 'WAITING_PAYMENT' | 'PAID';
  transaction?: PaymentTransaction | null;
  customerName?: string | null;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountAmount?: string;
  itemsSummary?: Array<{
    name: string;
    qty: number;
    subtotal: string;
    modifiersSummary?: string;
    notes?: string;
  }>;
  updatedAt: string;
}

export type BusinessLegalityType = 'PERORANGAN_KTP' | 'PT_PERORANGAN' | 'CV_PT';
export type PaymentAssistStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';

export interface PaymentSetupAssistanceRequest {
  id: string;
  tenantId: string;
  tenantName?: string;
  tenantVertical?: BusinessVertical;
  ownerName?: string;
  requestedByUserId: string;
  preferredProvider: PaymentGatewayProvider;
  hasExistingAccount: boolean;
  settlementBankName: string;
  settlementAccountHolder: string;
  whatsappNumber: string;
  businessLegality: BusinessLegalityType;
  notes?: string | null;
  status: PaymentAssistStatus;
  adminNotes?: string | null;
  handledByAdminId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementBatch {
  id: string;
  tenantId: string;
  provider: PaymentGatewayProvider;
  settlementDate: string;
  totalGross: string; // Decimal(19,4)
  totalGatewayFee: string; // Decimal(19,4)
  totalNetReceived: string; // Decimal(19,4)
  destinationBankAccountId: string;
  journalEntryId?: string | null;
  notes?: string | null;
  createdAt: string;
}

export type WaTemplateCategory = 'PAYMENT_ASSIST' | 'DEMO' | 'GENERAL';

export interface WaMessageTemplate {
  id: string;
  code: string;
  title: string;
  category: WaTemplateCategory;
  bodyTemplate: string;
  isActive: boolean;
  updatedByAdminId?: string | null;
  updatedAt: string;
}

// =========================================================================
// INDONESIAN REGIONAL TAX (UU HKPD / PBJT PER KABUPATEN/KOTA)
// =========================================================================

export type RegionalPbjtCategory =
  | 'NONE'
  | 'FOOD_BEVERAGE'
  | 'HOSPITALITY'
  | 'ENTERTAINMENT_SPA'
  | 'PARKING'
  | 'SPORTS';

export interface RegionalTaxRule {
  regionCode: string;
  province: string;
  cityName: string;
  pbjtFoodBeverageRate: string; // Decimal e.g. '0.10'
  pbjtHospitalityRate: string; // Decimal e.g. '0.10'
  pbjtEntertainmentSpaRate: string; // Decimal e.g. '0.10' to '0.40'
  pbjtParkingRate: string; // Decimal e.g. '0.10'
  pbjtSportsRate: string; // Decimal e.g. '0.00'
  umkmExemptMonthlyThreshold: string; // NUMERIC(19,4) monthly turnover exemption for local PBJT
  perdaReference: string;
  notes: string;
  isActive: boolean;
  updatedAt: string;
}

export interface TenantRegionalTaxSettings {
  regionCode: string;
  province: string;
  cityName: string;
  applyRegionalTax: boolean; // False = UMKM exempt / ignored per regional threshold or user preference
  customRateOverride?: string | null; // Optional Decimal override e.g. '0.10'
  customTaxName?: string | null; // Optional label pajak/retribusi daerah tambahan sesuai Perda setempat
  lastSyncedAt?: string;
}

// =========================================================================
// SPECIALIZED VERTICAL OPERATIONS (14 NEW UMKM MODULES)
// =========================================================================

export interface ManufacturingWorkOrder {
  id: string;
  code: string;
  productName: string;
  customerOrBatch: string;
  targetQty: number;
  unit: string;
  rawMaterialsUsed: Array<{ name: string; qty: number; unit: string; unitCost: string }>;
  laborCost: string; // NUMERIC(19,4)
  overheadCost: string; // NUMERIC(19,4)
  totalHpp: string; // NUMERIC(19,4)
  hppPerUnit: string; // NUMERIC(19,4)
  sellingPricePerUnit: string; // NUMERIC(19,4)
  status: 'PLANNING' | 'CUTTING_PROCESS' | 'FINISHING_QC' | 'COMPLETED';
  dueDate: string;
  createdAt: string;
}

export type LaundryOrderStatus = 'DITERIMA' | 'DICUCI' | 'SETRIKA' | 'SIAP_AMBIL' | 'SELESAI';

export interface LaundryOrder {
  id: string;
  ticketNumber: string;
  customerName: string;
  customerPhone: string;
  serviceType: 'KILOAN' | 'SATUAN' | 'EXPRESS';
  itemSummary: string;
  weightKg: string; // NUMERIC(10,2)
  pieceCount: number;
  parfum: string;
  rackLocation: string;
  totalAmount: string; // NUMERIC(19,4)
  paidAmount: string; // NUMERIC(19,4)
  paymentStatus: 'UNPAID' | 'DP' | 'PAID';
  status: LaundryOrderStatus;
  estimatedReadyAt: string;
  notes?: string;
  createdAt: string;
}

export interface VehicleWashOrder {
  id: string;
  queueNumber: string;
  plateNumber: string;
  vehicleType: 'MOTOR' | 'MOBIL_KECIL' | 'MOBIL_BESAR_SUV';
  customerName: string;
  customerPhone: string;
  serviceName: string;
  washerName: string;
  washerCommissionRate: string; // Decimal e.g. '0.20'
  washerCommissionAmount: string; // NUMERIC(19,4)
  price: string; // NUMERIC(19,4)
  status: 'ANTRI' | 'DICUCI' | 'FINISHING' | 'SELESAI';
  paymentStatus: 'UNPAID' | 'PAID';
  createdAt: string;
}

export interface BakeryPreOrder {
  id: string;
  poCode: string;
  customerName: string;
  customerPhone: string;
  orderCategory: 'BAKERY_CAKE' | 'CATERING_BOX' | 'HAMPERS';
  itemDescription: string;
  qty: number;
  unit: string;
  deliveryDate: string;
  deliveryTime: string;
  greetingCardNote?: string;
  totalAmount: string; // NUMERIC(19,4)
  dpAmount: string; // NUMERIC(19,4)
  remainingAmount: string; // NUMERIC(19,4)
  status: 'PO_MASUK' | 'PRODUKSI' | 'SIAP_KIRIM' | 'SELESAI';
  createdAt: string;
}

export interface RentalVehicle {
  id: string;
  name: string;
  vehicleCategory: 'MOBIL' | 'MOTOR';
  plateNumber: string;
  year: number;
  dailyRate: string; // NUMERIC(19,4)
  overtimeHourlyRate: string; // NUMERIC(19,4)
  lastOdometerKm: number;
  status: 'TERSEDIA' | 'DISEWA' | 'SERVIS';
}

export interface RentalContract {
  id: string;
  contractNumber: string;
  vehicleId: string;
  vehicleName: string;
  plateNumber: string;
  renterName: string;
  renterNik: string;
  renterPhone: string;
  renterAddress: string;
  startDateTime: string;
  plannedReturnDateTime: string;
  actualReturnDateTime?: string | null;
  kmStart: number;
  kmEnd?: number | null;
  fuelStartPct: number; // 0..100
  fuelEndPct?: number | null;
  fuelPenaltyAmount: string; // NUMERIC(19,4)
  overtimeHours: number;
  overtimeChargeAmount: string; // NUMERIC(19,4)
  baseRentalAmount: string; // NUMERIC(19,4)
  depositAmount: string; // NUMERIC(19,4)
  totalFinalAmount: string; // NUMERIC(19,4)
  kycIdPhotoUrl?: string; // DataURL / URL KTP
  kycSimPhotoUrl?: string; // DataURL / URL SIM
  handoverPhotoUrl?: string; // DataURL / URL serah terima
  status: 'BOOKED' | 'ACTIVE' | 'OVERDUE' | 'RETURNED';
  notes?: string;
  createdAt: string;
}

export interface SportsCourt {
  id: string;
  name: string;
  sportType: 'BADMINTON' | 'FUTSAL' | 'PADEL';
  hourlyRate: string; // NUMERIC(19,4)
  isActive: boolean;
}

export interface CourtBooking {
  id: string;
  bookingCode: string;
  courtId: string;
  courtName: string;
  sportType: 'BADMINTON' | 'FUTSAL' | 'PADEL';
  customerName: string;
  customerPhone: string;
  bookingDate: string; // YYYY-MM-DD
  startHour: number; // e.g. 18
  durationHours: number; // e.g. 2
  rentalEquipmentNote?: string;
  equipmentFee: string; // NUMERIC(19,4)
  totalAmount: string; // NUMERIC(19,4)
  dpAmount: string; // NUMERIC(19,4)
  remainingAmount: string; // NUMERIC(19,4)
  status: 'BOOKED_DP' | 'LUNAS' | 'SELESAI' | 'BATAL';
  createdAt: string;
}

export interface PetServiceOrder {
  id: string;
  ticketCode: string;
  petName: string;
  petSpecies: 'KUCING' | 'ANJING' | 'KELINCI' | 'LAINNYA';
  breed: string;
  ownerName: string;
  ownerPhone: string;
  serviceKind: 'GROOMING' | 'TREATMENT' | 'PENITIPAN_HOTEL';
  packageName: string;
  cageNumber?: string;
  checkInDate: string;
  checkOutDate?: string;
  scheduledTime?: string; // HH:MM slot synced with DEFAULT_BOOKING_TIME_SLOTS
  durationHours?: number; // Default 1 hour for grooming/treatment
  resourceId?: string; // Synced with storefront booking resourceId
  bookingCode?: string; // Linked code if originating from public storefront booking
  nights: number;
  vaccineNote?: string;
  feedingNote?: string;
  treatmentNote?: string;
  totalAmount: string; // NUMERIC(19,4)
  status: 'TERDAFTAR' | 'PROSES' | 'SIAP_JEMPUT' | 'SELESAI';
  paymentStatus: 'UNPAID' | 'PAID';
  createdAt: string;
}

export interface AcademyMember {
  id: string;
  memberCode: string;
  fullName: string;
  parentOrContactName?: string;
  phone: string;
  programName: string; // e.g. "Bimbel SMA IPA", "Daycare Full-Day", "Gym All-Access"
  monthlyFee: string; // NUMERIC(19,4)
  dueDayOfMonth: number;
  status: 'AKTIF' | 'CUTI' | 'NONAKTIF';
  joinedAt: string;
}

export interface AcademyBillingRecord {
  id: string;
  memberId: string;
  memberName: string;
  phone: string;
  programName: string;
  periodLabel: string; // e.g. "2026-11"
  amount: string; // NUMERIC(19,4)
  dueDate: string;
  status: 'UNPAID' | 'OVERDUE' | 'PAID';
  paidAt?: string | null;
}

export interface AcademyAttendanceRecord {
  id: string;
  memberId: string;
  memberName: string;
  programName: string;
  sessionDate: string;
  status: 'HADIR' | 'IZIN' | 'ALPHA';
  tutorName: string;
}

export interface TutorHonorSession {
  id: string;
  tutorName: string;
  subjectOrClass: string;
  sessionDate: string;
  sessionCount: number;
  ratePerSession: string; // NUMERIC(19,4)
  totalHonor: string; // NUMERIC(19,4)
  status: 'UNPAID' | 'PAID';
}

export interface HomestayUnit {
  id: string;
  name: string;
  unitType: 'VILLA' | 'KAMAR_HOMESTAY' | 'CABIN';
  nightlyRate: string; // NUMERIC(19,4)
  hourlySlotRate: string; // NUMERIC(19,4)
  status: 'TERSEDIA' | 'TERISI' | 'CLEANING';
}

export type OtaChannel = 'DIRECT' | 'TRAVELOKA' | 'AIRBNB' | 'TIKET_COM' | 'BOOKING_COM';

export interface HomestayBooking {
  id: string;
  bookingCode: string;
  unitId: string;
  unitName: string;
  guestName: string;
  guestPhone: string;
  bookingMode: 'PER_MALAM' | 'PER_SLOT_JAM';
  checkInDate: string;
  checkOutDate: string;
  durationCount: number; // nights or hours
  otaChannel: OtaChannel;
  otaCommissionPct: string; // Decimal e.g. '0.15'
  grossRoomRevenue: string; // NUMERIC(19,4)
  otaCommissionAmount: string; // NUMERIC(19,4)
  pbjtRate: string; // Decimal e.g. '0.10'
  pbjtTaxAmount: string; // NUMERIC(19,4) — strictly separated from owner net revenue!
  ownerNetRevenue: string; // NUMERIC(19,4)
  guestTotalPaid: string; // NUMERIC(19,4)
  status: 'BOOKED' | 'CHECK_IN' | 'CHECK_OUT' | 'CLEANING';
  createdAt: string;
}

export interface GarageSlot {
  id: string;
  slotCode: string;
  slotType: 'TERTUTUP_INDOOR' | 'KANOPI' | 'OUTDOOR';
  monthlyRate: string; // NUMERIC(19,4)
  dailyRate: string; // NUMERIC(19,4)
  status: 'KOSONG' | 'TERISI';
  tenantName?: string;
  tenantPhone?: string;
  plateNumber?: string;
  carModel?: string;
  nextDueDate?: string;
  paymentStatus?: 'LUNAS' | 'JATUH_TEMPO';
}

export interface BeautySpaAppointment {
  id: string;
  bookingCode: string;
  customerName: string;
  customerPhone: string;
  treatmentName: string;
  staffName: string; // Kapster / Stylist / Terapis
  roomOrChair: string;
  durationMinutes: number;
  scheduleTime: string;
  price: string; // NUMERIC(19,4)
  staffCommissionRate: string; // Decimal
  staffCommissionAmount: string; // NUMERIC(19,4)
  status: 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI';
  paymentStatus: 'UNPAID' | 'PAID';
}

export interface BuildingDeliveryOrder {
  id: string;
  doNumber: string;
  customerOrContractor: string;
  customerPhone: string;
  projectAddress: string;
  itemsSummary: string;
  driverName: string;
  truckPlate: string;
  totalValue: string; // NUMERIC(19,4)
  paymentTerm: 'TUNAI' | 'TEMPO_PROYEK';
  status: 'MUAT_BARANG' | 'DIKIRIM' | 'DITERIMA_PROYEK';
  createdAt: string;
}

export interface VerticalOperationsState {
  manufacturingOrders?: ManufacturingWorkOrder[];
  laundryOrders?: LaundryOrder[];
  vehicleWashOrders?: VehicleWashOrder[];
  bakeryPreOrders?: BakeryPreOrder[];
  rentalVehicles?: RentalVehicle[];
  rentalContracts?: RentalContract[];
  sportsCourts?: SportsCourt[];
  courtBookings?: CourtBooking[];
  petAppointments?: PetServiceOrder[];
  academyMembers?: AcademyMember[];
  academyInvoices?: AcademyBillingRecord[];
  academyAttendances?: AcademyAttendanceRecord[];
  tutorSessions?: TutorHonorSession[];
  homestayUnits?: HomestayUnit[];
  homestayBookings?: HomestayBooking[];
  garageSlots?: GarageSlot[];
  beautyAppointments?: BeautySpaAppointment[];
  buildingDeliveries?: BuildingDeliveryOrder[];
}

// =========================================================================
// SALES RETURN MODULE (RETUR PENJUALAN + AUTO STOCK & DOUBLE-ENTRY REVERSAL)
// =========================================================================

export type SalesReturnReason =
  | 'BARANG_RUSAK'
  | 'SALAH_BARANG_UKURAN'
  | 'KADALUARSA'
  | 'PELANGGAN_BATAL'
  | 'LAINNYA';

export interface SalesReturnItem {
  productId: string;
  itemNameSnapshot: string;
  qtyReturned: string; // NUMERIC(19,4)
  unitPrice: string; // NUMERIC(19,4)
  unitCogs: string; // NUMERIC(19,4)
  lineRefundSubtotal: string; // NUMERIC(19,4)
  lineCogsRestored: string; // NUMERIC(19,4)
  restockToWarehouse: boolean;
}

export interface SalesReturnRecord {
  id: string;
  tenantId: string;
  branchId?: string | null;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  reason: SalesReturnReason;
  notes?: string;
  refundAccountCode: '1101' | '1102'; // 1101 Kas Tunai, 1102 Bank/Transfer
  subtotalRefund: string; // NUMERIC(19,4)
  taxReversed: string; // NUMERIC(19,4)
  totalRefundAmount: string; // NUMERIC(19,4)
  totalCogsRestored: string; // NUMERIC(19,4)
  journalEntryId: string;
  items: SalesReturnItem[];
  processedByName: string;
  createdAt: string;
}

// =========================================================================
// DIGITAL CONTRACT GENERATOR (RENTAL, JASA, PROPERTI & LAYANAN RUTIN)
// =========================================================================

export type ContractCategory =
  | 'RENTAL_KENDARAAN'
  | 'JASA_PROYEK'
  | 'SEWA_PROPERTI'
  | 'LAYANAN_RUTIN';

export interface DigitalContractTemplate {
  id: string;
  code: string;
  name: string;
  category: ContractCategory;
  scope: 'GLOBAL_MASTER' | 'TENANT_CUSTOM';
  applicableVerticals: BusinessVertical[];
  headerTitle: string;
  bodyTemplate: string; // Uses {{placeholders}}
  footerTerms: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface DigitalContractRecord {
  id: string;
  tenantId: string;
  contractNumber: string;
  templateId: string;
  templateName: string;
  category: ContractCategory;
  customerName: string;
  customerPhone: string;
  customerIdNumber?: string;
  objectSummary: string;
  contractValue: string; // NUMERIC(19,4)
  depositValue: string; // NUMERIC(19,4)
  startDate: string;
  endDate: string;
  renderedText: string;
  status: 'DRAFT' | 'SENT_WA' | 'SIGNED';
  createdAt: string;
}

// =========================================================================
// ADD-ON LANDING PAGE USAHA PER UMKM (+Rp25.000/BLN) & BANTUAN MASTER ADMIN
// =========================================================================

export type LandingThemePreset =
  | 'WARM_EMERALD'
  | 'TERRACOTTA_CRAFT'
  | 'SLATE_NAVY'
  | 'ORGANIC_SAGE';

export type LandingAssistanceStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'NEEDS_INFO';

export interface LandingPageOpeningHour {
  day: string;
  hours: string;
  isClosed?: boolean;
}

export interface LandingPageSocialLinks {
  instagram?: string;
  tiktok?: string;
  facebook?: string;
  website?: string;
}

export interface LandingPageSectionsVisibility {
  hero: boolean;
  catalog: boolean;
  highlights: boolean;
  about: boolean;
  location: boolean;
  contact: boolean;
}

export interface LandingPageRequirementsChecklist {
  hasActiveAddon: boolean;
  hasValidWhatsapp: boolean;
  hasHeroBanner: boolean;
  hasCatalogOrFeaturedNotes: boolean;
  agreedToTerms: boolean;
}

export interface LandingGalleryPhoto {
  url: string;
  caption?: string;
}

export type PublicBookingCapability =
  | 'KOST_INQUIRY'
  | 'CUSTOM_CAKE_ORDER'
  | 'SCHEDULE_BOOKING'
  | 'CATALOG_ORDER';

export interface PublicBookingSlotSummary {
  resourceId: string;
  resourceLabel: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:MM or FULL_DAY
  status: 'BOOKED' | 'PENDING';
}

export interface PublicStorefrontBookingRecord {
  id: string;
  bookingCode: string;
  tenantId: string;
  tenantSlug: string;
  vertical: BusinessVertical;
  bookingType: 'SCHEDULE_BOOKING' | 'CUSTOM_CAKE_ORDER' | 'KOST_INQUIRY';
  customerName: string;
  customerPhoneWa: string;
  resourceId?: string | null;
  resourceLabel?: string | null;
  date?: string | null; // YYYY-MM-DD
  timeSlot?: string | null; // HH:MM
  durationHours?: number | null;
  customOptions?: {
    itemName?: string;
    filling?: string;
    size?: string;
    greetingText?: string;
    deliveryMode?: 'PICKUP' | 'DELIVERY';
    qty?: number;
  } | null;
  notes?: string | null;
  status: 'NEW' | 'CONFIRMED' | 'CANCELLED';
  createdAt: string;
  updatedAt?: string;
}

export type CustomDomainStatus = 'UNCONFIGURED' | 'PENDING_DNS' | 'VERIFIED' | 'ERROR';

export interface PlatformDomainConfig {
  primaryRootDomain: string;
  urlMode: 'SUBPATH' | 'SUBDOMAIN';
  cnameTarget: string;
  enableCustomDomains: boolean;
  updatedAt: string;
  updatedBy?: string | null;
}

export interface TenantLandingPageConfig {
  id: string;
  tenantId: string;
  slug: string;
  customDomain?: string | null;
  customDomainStatus?: CustomDomainStatus;
  customDomainVerifiedAt?: string | null;
  customDomainDnsToken?: string | null;
  showInPublicDirectory?: boolean;
  isPublished: boolean;
  themePreset: LandingThemePreset;
  logoUrl?: string | null;
  heroTitle: string;
  heroSubtitle?: string | null;
  heroImageUrl?: string | null;
  galleryImagesJson?: LandingGalleryPhoto[];
  bookingEnabled?: boolean;
  aboutText?: string | null;
  whatsappNumber?: string | null;
  address?: string | null;
  googleMapsUrl?: string | null;
  openingHoursJson: LandingPageOpeningHour[];
  socialLinksJson: LandingPageSocialLinks;
  highlightsJson: string[];
  sectionsVisibilityJson: LandingPageSectionsVisibility;
  seoTitle?: string | null;
  seoDescription?: string | null;
  updatedByAdminId?: string | null;
  lastCustomizedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LandingPageAssistanceRequest {
  id: string;
  tenantId: string;
  tenantName?: string;
  tenantVertical?: BusinessVertical;
  tenantSlug?: string;
  ownerName?: string;
  requestedByUserId: string;
  contactWhatsapp: string;
  logoAssetUrl?: string | null;
  heroBannerUrl?: string | null;
  galleryAssetUrls: string[];
  preferredTheme?: LandingThemePreset | null;
  featuredItemsNotes?: string | null;
  customBrief: string;
  requirementsChecklistJson: LandingPageRequirementsChecklist;
  agreedToTerms: boolean;
  freeRevisionQuotaUsed: number;
  status: LandingAssistanceStatus;
  adminNotes?: string | null;
  handledByAdminId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicLandingVariantItem {
  id: string;
  name: string;
  sellingPrice: string; // NUMERIC(19,4)
  stockQty: string; // NUMERIC(19,4)
}

export interface PublicLandingModifierOption {
  id: string;
  label: string;
  priceDelta: string; // NUMERIC(19,4)
  isDefault?: boolean;
}

export interface PublicLandingModifierGroup {
  id: string;
  name: string;
  selectionType: 'SINGLE' | 'MULTIPLE';
  required: boolean;
  maxSelect?: number;
  options: PublicLandingModifierOption[];
}

export interface PublicLandingCatalogItem {
  id: string;
  name: string;
  description: string;
  categoryName: string;
  imageUrl?: string | null;
  unit: string;
  sellingPrice: string; // NUMERIC(19,4)
  stockQty: string; // NUMERIC(19,4)
  isAvailable: boolean;
  trackStock?: boolean;
  wholesaleBadge?: string | null;
  brand?: string | null;
  sizeLabel?: string | null;
  variants?: PublicLandingVariantItem[];
  modifierGroups?: PublicLandingModifierGroup[];
}

export interface PublicLandingRoomItem {
  id: string;
  roomNumber: string;
  roomType: string;
  monthlyPrice: string; // NUMERIC(19,4)
  annualPrice?: string | null;
  status: BoardingRoomStatus;
  facilities?: string | null;
  imageUrl?: string | null;
}

export interface PublicLandingAssetItem {
  id: string;
  title: string;
  subtitle: string;
  rateLabel: string;
  rateAmount: string; // NUMERIC(19,4)
  statusLabel: string;
  isAvailable: boolean;
  imageUrl?: string | null;
}

export interface PublicTenantLandingPayload {
  isPreview: boolean;
  tenant: {
    id: string;
    name: string;
    vertical: BusinessVertical;
    address: string;
    logoUrl?: string | null;
  };
  landingPage: TenantLandingPageConfig;
  categories: string[];
  products: PublicLandingCatalogItem[];
  boardingRooms: PublicLandingRoomItem[];
  availableRoomsCount: number;
  specializedAssets: PublicLandingAssetItem[];
  bookingCapability?: PublicBookingCapability;
  bookingEnabled?: boolean;
  bookedSlots?: PublicBookingSlotSummary[];
  platformDomain?: PlatformDomainConfig;
}

export interface PublicDirectoryFeaturedItem {
  id: string;
  name: string;
  categoryName: string;
  sellingPrice: string; // NUMERIC(19,4)
  unit: string;
  imageUrl?: string | null;
  isAvailable: boolean;
}

export interface PublicDirectoryStoreItem {
  tenantId: string;
  slug: string;
  name: string;
  vertical: BusinessVertical;
  verticalLabel: string;
  directoryGroup: 'KULINER' | 'RETAIL' | 'PET_JASA' | 'RENTAL_PROPERTI';
  city: string;
  address: string;
  heroTitle: string;
  heroSubtitle?: string | null;
  logoUrl?: string | null;
  heroImageUrl?: string | null;
  customDomain?: string | null;
  customDomainVerified: boolean;
  publicUrl: string;
  bookingEnabled: boolean;
  bookingCapability: PublicBookingCapability;
  openingHoursSummary?: string | null;
  totalCatalogItems: number;
  featuredItems: PublicDirectoryFeaturedItem[];
  highlights: string[];
  isDemoShowcase?: boolean;
}

export interface PublicDirectoryResponse {
  stores: PublicDirectoryStoreItem[];
  totalStores: number;
  availableCities: string[];
  platformDomain: PlatformDomainConfig;
}

// ============================================================================
// HR: ABSENSI PEGAWAI (FACE RECOGNITION / SIDIK JARI), LEMBUR, BPJS & KITIR GAJI
// ============================================================================

export type AttendanceVerificationMethod =
  | 'FACE_RECOGNITION'
  | 'FINGERPRINT_LOGIN'
  | 'FINGERPRINT_APP'
  | 'APP_MANUAL';

export type AttendanceStatus =
  | 'HADIR'
  | 'TERLAMBAT'
  | 'LEMBUR'
  | 'IZIN'
  | 'SAKIT'
  | 'ALPA';

export type BpjsRegistrationStatus = 'BELUM_TERDAFTAR' | 'TERDAFTAR_AKTIF';

export type SalaryBasis = 'MONTHLY' | 'DAILY';

export interface HrWorkspaceSettings {
  workStartTime: string; // HH:mm e.g. '08:00'
  workEndTime: string; // HH:mm e.g. '17:00'
  lateToleranceMinutes: number; // default 15
  preferredAttendanceMethod: 'AUTO' | 'FACE_RECOGNITION' | 'FINGERPRINT';
  allowAppFallbackWhenNoHardware: boolean;
  autoCheckInOnFingerprintLogin: boolean;
  faceMatchThresholdPct: number; // default 78
}

export interface StaffBiometricProfile {
  staffId: string;
  tenantId: string;
  faceEnrolled: boolean;
  /** Compact 64-dim normalized grayscale+gradient facial vector for on-device cosine similarity */
  faceDescriptor?: number[];
  /** Compressed thumbnail preview (< 40KB JPEG data URL) */
  faceThumbnailUrl?: string | null;
  faceEnrolledAt?: string | null;
  fingerprintEnrolled: boolean;
  fingerprintCredentialId?: string | null;
  fingerprintDeviceLabel?: string | null;
  fingerprintEnrolledAt?: string | null;
  autoCheckInOnFingerprintLogin: boolean;
  updatedAt: string;
}

export interface StaffAttendanceRecord {
  id: string;
  tenantId: string;
  staffId: string;
  staffName: string;
  roleTitle: string;
  workDate: string; // YYYY-MM-DD
  checkInAt?: string | null;
  checkOutAt?: string | null;
  checkInMethod?: AttendanceVerificationMethod | null;
  checkOutMethod?: AttendanceVerificationMethod | null;
  faceMatchScorePct?: number | null;
  checkInPhotoUrl?: string | null;
  checkOutPhotoUrl?: string | null;
  status: AttendanceStatus;
  lateMinutes: number;
  workMinutes: number;
  overtimeMinutes: number;
  overtimeApproved: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StaffCompensationProfile {
  id: string;
  tenantId: string;
  staffId: string;
  salaryBasis: SalaryBasis;
  baseSalary: string; // NUMERIC(19,4)
  mealAllowance: string; // NUMERIC(19,4)
  transportAllowance: string; // NUMERIC(19,4)
  positionAllowance: string; // NUMERIC(19,4)
  overtimeHourlyRate: string; // NUMERIC(19,4)
  latePenaltyPerIncident: string; // NUMERIC(19,4)
  absentPenaltyPerDay: string; // NUMERIC(19,4)
  otherDeductionLabel?: string;
  otherDeductionDefault: string; // NUMERIC(19,4)
  // BPJS Kesehatan (Perpres 64/2020) — deduction ONLY legal if status === 'TERDAFTAR_AKTIF'
  bpjsKesehatanStatus: BpjsRegistrationStatus;
  bpjsKesehatanNumber?: string;
  bpjsKesehatanEmployeePct: string; // default '1.0000'
  bpjsKesehatanEmployerPct: string; // default '4.0000'
  // BPJS Ketenagakerjaan (PP 44/45/46 Tahun 2015) — deduction ONLY legal if status === 'TERDAFTAR_AKTIF'
  bpjsKetenagakerjaanStatus: BpjsRegistrationStatus;
  bpjsKetenagakerjaanNumber?: string;
  bpjsJhtEmployeePct: string; // default '2.0000'
  bpjsJhtEmployerPct: string; // default '3.7000'
  bpjsJpEnrolled: boolean;
  bpjsJpEmployeePct: string; // default '1.0000'
  bpjsJpEmployerPct: string; // default '2.0000'
  bpjsJkkEmployerPct: string; // default '0.2400'
  bpjsJkmEmployerPct: string; // default '0.3000'
  pph21MonthlyAmount: string; // NUMERIC(19,4)
  bankAccountName?: string;
  bankAccountNumber?: string;
  updatedAt: string;
}

export interface PayrollSlip {
  id: string;
  tenantId: string;
  slipNumber: string;
  periodMonth: string; // YYYY-MM
  staffId: string;
  staffName: string;
  roleTitle: string;
  daysPresent: number;
  daysLate: number;
  daysAbsent: number;
  daysLeaveOrSick: number;
  totalOvertimeHours: string; // Decimal string e.g. '4.50'
  // Earnings (NUMERIC(19,4))
  baseSalary: string;
  mealAllowance: string;
  transportAllowance: string;
  positionAllowance: string;
  overtimePay: string;
  bonusAmount: string;
  grossEarnings: string;
  // Legal BPJS & Deductions (NUMERIC(19,4))
  bpjsKesehatanStatus: BpjsRegistrationStatus;
  bpjsKesehatanNumber?: string;
  bpjsKesehatanEmployee: string;
  bpjsKesehatanEmployer: string;
  bpjsKetenagakerjaanStatus: BpjsRegistrationStatus;
  bpjsKetenagakerjaanNumber?: string;
  bpjsJhtEmployee: string;
  bpjsJpEmployee: string;
  bpjsKetenagakerjaanEmployer: string;
  lateDeduction: string;
  absentDeduction: string;
  cashAdvanceDeduction: string;
  otherDeductionLabel?: string;
  otherDeduction: string;
  pph21Deduction: string;
  totalDeductions: string;
  netTakeHomePay: string;
  totalEmployerObligations: string;
  status: 'DRAFT' | 'APPROVED' | 'PAID';
  paymentMethod?: 'CASH' | 'BANK_TRANSFER';
  paidAt?: string | null;
  journalEntryId?: string | null;
  notes?: string;
  createdAt: string;
}





