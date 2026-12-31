import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Decimal from 'decimal.js';
import type {
  AccountScope,
  ActivityActionType,
  ActivityLogEntry,
  AddOnModuleCode,
  AgroBatch,
  AgroBatchUsage,
  AppSession,
  AttendanceStatus,
  AttendanceVerificationMethod,
  AuditLog,
  BoardingFacilityAddOn,
  BoardingInvoice,
  BoardingRoom,
  BoardingTenant,
  Branch,
  BusinessVertical,
  CashierShift,
  CatalogTaxonomy,
  Category,
  ClosedAccountingPeriod,
  CrmCustomer,
  CustomFieldDefinition,
  DemoAppointmentRequest,
  DigitalContractRecord,
  DigitalContractTemplate,
  FeatureModule,
  FixedAsset,
  HrWorkspaceSettings,
  InventoryMovement,
  KitchenStatus,
  ManagedCustomerAccount,
  OperationalExpense,
  Order,
  OrderMode,
  PaymentMethod,
  PaymentStatus,
  PayrollSlip,
  PriceTier,
  Product,
  ProductRecipe,
  Promotion,
  PurchaseOrder,
  PurchaseOrderStatus,
  ReceiptDesignConfig,
  RecipeTemplate,
  RecipeTemplateIngredient,
  RecurringExpenseTemplate,
  RegionalTaxRule,
  RestaurantTable,
  SalesChannelType,
  SalesReturnReason,
  SalesReturnRecord,
  StaffAccount,
  StaffAttendanceRecord,
  StaffBiometricProfile,
  StaffCompensationProfile,
  StaffPermission,
  StockAdjustmentReasonCode,
  StockOpnameSession,
  StockTransfer,
  SubscriptionPlanCode,
  Supplier,
  SystemDemoConfig,
  TaxonomyBrand,
  TaxonomyProductType,
  TaxonomySize,
  TaxonomyUnit,
  Tenant,
  TenantRegionalTaxSettings,
  TenantWorkspaceData,
  VerticalOperationsState,
  WhatsappChannelPreference,
  WithholdingTaxType,
  WorkspaceSyncPolicy,
} from '../types/domain';
import {
  buildPayrollJournalEntry,
  calculateMonthlyPayrollSlip,
  computeCheckInMetrics,
  computeCheckOutMetrics,
  createDefaultStaffCompensation,
  DEFAULT_HR_SETTINGS,
  formatLocalDateYmd,
} from '../lib/hr/payroll-attendance-engine';
import {
  createInitialCustomers,
  createInitialWorkspaces,
  DEFAULT_SYSTEM_DEMO_CONFIG,
  INITIAL_DEMO_APPOINTMENTS,
} from '../data/seedData';
import { validateStrongPassword } from '../lib/auth/password-policy';
import {
  buildJournalEntry,
  createExpenseJournalEntry,
  createMonthlyDepreciationBatch,
  createReversingJournalEntry,
  createSaleJournalEntries,
} from '../lib/accounting/journal-engine';
import { processOrderCheckout, type CartLineInput } from '../lib/pos/checkout-service';
import {
  applyCustomerLoyaltyMutation,
  calculateEarnedLoyaltyPoints,
} from '../lib/crm/loyalty-engine';
import type { LoyaltyProgramConfig } from '../types/domain';
import {
  applyStockDeltaToSplit,
  resolveProductStockSplit,
  transferWarehouseAndShelf,
} from '../lib/inventory/warehouse-fmi-engine';
import {
  buildSalesReturnExecution,
  type ReturnLineRequest,
} from '../lib/pos/sales-return-engine';
import { computeLiveShiftReconciliation } from '../lib/pos/shift-reconciliation';
import { DEFAULT_GLOBAL_CONTRACT_TEMPLATES } from '../lib/contracts/digital-contract-engine';
import {
  enqueueOfflineTransaction,
  publishOfflineSyncStatus,
  removeOfflineTransactionsForTenant,
} from '../lib/offline/offline-queue';
import {
  completeBackupLogEntry,
  startBackupLogEntry,
  type BackupTriggerKind,
} from '../lib/offline/backup-history-log';
import {
  createIndexedDbOfflineTxRepository,
  deletePendingWorkspaceSnapshot,
  listOfflineTransactionRecords,
  listPendingMediaUploads,
  listPendingWorkspaceSnapshots,
  mergeServerWorkspacesWithPendingSnapshots,
  requestPersistentBrowserStorage,
  saveOfflineTransactionRecord,
  savePendingWorkspaceSnapshot,
} from '../lib/offline/offline-store';
import {
  flushPendingMediaUploads,
  replaceWorkspaceMediaUrls,
} from '../lib/offline/media-sync-queue';
import {
  buildIndexedDbOfflineTransaction,
  syncPendingOfflineTransactions,
} from '../lib/offline/offline-sync-engine';
import {
  computeTenantBackupJitterSeconds,
  normalizeWorkspaceSyncPolicy,
  resolveBackupSlotBoundsMs,
  shouldRunDailyBackupNow,
} from '../lib/offline/daily-backup-scheduler';
import {
  buildWorkspaceDeltaPayload,
  encodeSyncBodyMaybeGzip,
} from '../lib/offline/workspace-delta-sync';
import {
  fetchDailyRealtimeCatchup,
  flushRealtimeOutbox,
  getPendingRealtimeOutboxCount,
  publishRealtimeClientEvent,
  sendRealtimePresenceHeartbeat,
  subscribeRealtimeChannel,
  subscribeRealtimeOutbox,
  type ClientRealtimeEvent,
} from '../lib/realtime/realtime-client';
import {
  applyWorkspaceLiveDelta,
  extractStockUpdatesFromProducts,
  getOrCreateLocalDeviceId,
  type SseConnectionState,
  type WorkspaceLiveDeltaPayload,
} from '../lib/realtime/live-delta-engine';
import { mergeStorefrontBookingLists } from '../lib/landing/booking-sync-merge';
import {
  flushPendingMasterContributions,
  listPendingMasterContributions,
  syncLocalMasterCatalogBundleIfNeeded,
} from '../lib/offline/local-master-catalog';
import {
  clearNativeBiometricUnlock,
  unlockNativeBiometricSession,
} from '../lib/platform/native-biometric';
import { isNativeCapacitorPlatform } from '../lib/platform/mobile-fetch-bridge';
import { ACTIVE_SYNC_MODE_STORAGE_KEY } from '../lib/catalog/barcode-catalog-lookup';
import { calculateWithholdingTax } from '../lib/tax/indonesia-tax-engine';
import {
  evaluateMonthlyClosingReadiness,
  isDateInLockedPeriod,
} from '../lib/accounting/period-lock-engine';
import {
  DEFAULT_INDONESIA_REGIONAL_TAXES,
  mergeLatestRegionalTaxRegistry,
  resolveEffectiveRegionalTax,
} from '../lib/tax/regional-tax-indonesia';
import {
  applyMasterCustomerUpdate,
  deactivateCustomerAccount,
  provisionOnboardedCustomer,
  reactivateCustomerAccount,
  type MasterCustomerSettingsPatch,
  type ProvisionOnboardedCustomerInput,
} from '../lib/saas/onboarding-service';
import {
  calculateBomUnitCost,
  calculateRestockMovingAverage,
  canAccessModule,
  createInventoryPurchaseJournalEntry,
  createStockOpnameJournalEntry,
} from '../lib/saas/subscription-lifecycle';
import {
  deriveLegacyModulesFromHybrid,
  enforceWorkspacePlanEntitlements,
  tenantHasAddOn,
} from '../lib/saas/hybrid-pricing';
import {
  DEFAULT_FROZEN_ADDON_CODES,
  isQrisDokuFrozen,
  isWhatsAppAutoFrozen,
  normalizeFrozenAddOnCodes,
} from '../lib/saas/platform-modules';
import {
  calculateBoardingInvoice,
  createBoardingDepositJournal,
  createBoardingRentPaymentJournal,
  recordAgroBatchUsage,
  recordAgroHarvest,
} from '../lib/verticals/kost-agro-engine';
import {
  computeFacilityAddOnsTotal,
  computePrepaidDueDate,
  computePrepaidRentAmount,
} from '../lib/verticals/kost-facilities';
import {
  approveStockOpnameSession,
  ensureBranchStocksForTenant,
  receivePurchaseOrderWithLandedCost,
  receiveStockTransfer,
  recordSupplierDebtPayment,
  shipStockTransfer,
} from '../lib/inventory/multi-branch-engine';
import { closeCashierShift } from '../lib/pos/advanced-pos-engine';
import {
  calculateRecipeFormulationMetrics,
  deriveRecipeTemplatesFromWorkspace,
  getVisibleWorkspacesForSession,
} from '../lib/catalog/recipe-bom-utils';
import {
  computeBulkAdjustmentPreview,
  createBulkStockOpnameJournalEntry,
  type BulkAdjustmentLineInput,
} from '../lib/inventory/stock-monitoring';
import {
  CURRENT_TAXONOMY_PRESET_VERSION,
  findMatchingPresetGroup,
  getEffectiveTaxonomy,
  inferMeasurementUnit,
  mergePresetTaxonomyWithExisting,
  mergeUniqueTaxonomyValues,
  syncFlatArraysFromItems,
  upgradeWorkspaceRetailPresetsIfNeeded,
} from '../lib/catalog/taxonomy-presets';
import { getDefaultHomeRouteForSession } from '../lib/rbac/staff-rbac';
import {
  authClient,
  exchangeBetterAuthSession,
} from '../lib/auth-client';
import { authenticateWithPasskey } from '../lib/auth/passkey-client';
import type { PasskeyLoginTab } from '../lib/auth/passkey-service';
import { computePartialPoReceivePlan } from '../lib/accounting/reconciliation-and-branch-pnl';

export interface AutoPrintNotification {
  id: string;
  order: Order;
  tenantName: string;
  receivedAt: string;
}

export interface MasterTenantSettingsPatch {
  taxEntity?: Tenant['taxEntity'];
  isPkp?: boolean;
  serviceChargeRate?: string;
  thermalPaperWidth?: '58mm' | '80mm';
  autoPrintQrOrders?: boolean;
  qrisMdrRate?: string;
  syncPolicy?: Partial<WorkspaceSyncPolicy>;
  nightModeDefault?: boolean;
  enableCashierShiftMode?: boolean;
  quickLockPinHash?: string | null;
}

interface AppContextValue {
  route: string;
  navigate: (path: string, options?: { replace?: boolean }) => void;
  workspaces: TenantWorkspaceData[];
  visibleWorkspaces: TenantWorkspaceData[];
  activeTenantId: string;
  activeWorkspace: TenantWorkspaceData;
  switchTenant: (tenantId: string) => void;
  findWorkspaceBySlug: (slug: string) => TenantWorkspaceData | undefined;
  autoPrintQueue: AutoPrintNotification[];
  dismissAutoPrint: (id: string) => void;
  markReceiptPrinted: (tenantId: string, orderId: string) => void;
  // Core POS & QR actions
  completePosCheckout: (params: {
    cart: CartLineInput[];
    paymentMethod: PaymentMethod;
    customerName: string;
    customerId?: string;
    customerPhoneWa?: string;
    tableId?: string | null;
    tableNumber?: string;
    discountAmount?: string;
    gatewayRefId?: string | null;
    stylistName?: string;
    stylistCommissionRate?: string;
    customAttributes?: Record<string, string | number | boolean>;
    splitPayment?: {
      cashAmount: string;
      qrisAmount?: string;
    };
    paymentNote?: string;
    salesChannel?: SalesChannelType;
    channelCommissionFee?: string;
    loyaltyPointsRedeemed?: number;
    loyaltyDiscountAmount?: string;
  }) => Order;
  quickAdjustProductStock: (params: {
    productId: string;
    delta: number;
    reason?: string;
  }) => { ok: boolean; newStock?: string; error?: string };
  saveRecurringExpense: (tpl: Omit<RecurringExpenseTemplate, 'id' | 'tenantId' | 'createdAt'> & { id?: string }) => void;
  deleteRecurringExpense: (id: string) => void;
  payRecurringExpenseNow: (id: string, monthKey?: string) => { ok: boolean; error?: string };
  lockAccountingPeriod: (monthKey: string, notes?: string) => { ok: boolean; error?: string };
  unlockAccountingPeriod: (monthKey: string) => void;
  createPendingQrOrder: (params: {
    tenantId: string;
    tableId: string;
    tableNumber: string;
    customerName: string;
    cart: CartLineInput[];
  }) => Order;
  finalizeQrOrderViaWebhook: (params: {
    tenantId: string;
    orderId: string;
    gatewayRefId: string;
    mdrFee: string;
    paidAt: string;
  }) => Order | null;
  updateKitchenStatus: (tenantId: string, orderId: string, status: KitchenStatus) => void;
  // Accounting & Assets
  recordOperationalExpense: (params: {
    expenseAccountId: string;
    paymentAccountId: string;
    expenseDate: string;
    description: string;
    amount: string;
    withholdingTaxType: WithholdingTaxType;
    customAttributes?: Record<string, string | number | boolean>;
  }) => OperationalExpense;
  updateOperationalExpense: (
    expenseId: string,
    patch: Partial<Pick<OperationalExpense, 'description' | 'expenseDate' | 'customAttributes'>>
  ) => void;
  voidOperationalExpense: (expenseId: string, reason: string) => void;
  runMonthlyDepreciation: () => { count: number; totalDepreciation: string };
  reverseJournal: (journalEntryId: string, reason: string) => void;
  // Settings, Custom Fields, Categories, Products, Inventory, BOM Recipes & QR Tables
  addCustomField: (field: Omit<CustomFieldDefinition, 'id' | 'tenantId'>) => void;
  removeCustomField: (fieldId: string) => void;
  addCategory: (name: string) => Category;
  updateCategory: (categoryId: string, name: string) => void;
  deleteCategory: (categoryId: string) => void;
  addTaxonomyValue: (kind: 'productTypes' | 'brands' | 'sizes' | 'units', value: string) => void;
  removeTaxonomyValue: (kind: 'productTypes' | 'brands' | 'sizes' | 'units', value: string) => void;
  // Structured Hierarchical Taxonomy CRUD (Kategori -> Jenis -> Merek / Ukuran / Satuan)
  addProductTypeItem: (input: { categoryId: string; name: string }) => TaxonomyProductType | null;
  updateProductTypeItem: (id: string, patch: { categoryId: string; name: string }) => void;
  deleteProductTypeItem: (id: string) => void;
  addBrandItem: (input: { categoryId: string; productTypeId: string | null; name: string }) => TaxonomyBrand | null;
  updateBrandItem: (id: string, patch: { categoryId: string; productTypeId: string | null; name: string }) => void;
  deleteBrandItem: (id: string) => void;
  addSizeItem: (input: {
    categoryId: string | null;
    productTypeId: string | null;
    label: string;
    measurementUnit?: string;
  }) => TaxonomySize | null;
  updateSizeItem: (
    id: string,
    patch: { categoryId: string | null; productTypeId: string | null; label: string; measurementUnit?: string }
  ) => void;
  deleteSizeItem: (id: string) => void;
  addUnitItem: (input: { categoryId: string | null; productTypeId: string | null; name: string }) => TaxonomyUnit | null;
  updateUnitItem: (id: string, patch: { categoryId: string | null; productTypeId: string | null; name: string }) => void;
  deleteUnitItem: (id: string) => void;
  applyCommonCategoryPresets: (categoryNames: string[]) => number;
  // Purchase Order (PO) Management & Conversion to Stock
  createPurchaseOrder: (po: PurchaseOrder) => PurchaseOrder;
  updatePurchaseOrderStatus: (poId: string, status: PurchaseOrderStatus) => void;
  receivePurchaseOrderToStock: (params: {
    poId: string;
    paymentAccountCode: '1101' | '1102' | '2101';
    receiptNumber?: string;
    receiptImageUrl?: string;
    notes?: string;
    sellingPriceOverrides?: Record<string, string>;
  }) => { itemCount: number; totalPurchaseValue: string; updatedPriceCount: number };
  updateReceiptDesign: (design: ReceiptDesignConfig) => void;
  addProduct: (product: Omit<Product, 'id' | 'tenantId' | 'createdAt'>) => Product;
  updateProduct: (
    productId: string,
    patch: Partial<Omit<Product, 'id' | 'tenantId' | 'createdAt'>>
  ) => void;
  deleteProduct: (productId: string) => void;
  restockInventoryItem: (params: {
    productId: string;
    addedQty: string;
    unitPurchaseCost: string;
    paymentAccountCode: '1101' | '1102' | '2101';
    notes?: string;
    receiptImageUrl?: string;
    receiptNumber?: string;
    supplierName?: string;
    newSellingPrice?: string;
    newSecondaryUnitSellingPrice?: string;
  }) => {
    newQty: string;
    newAvgCost: string;
    totalPurchaseValue: string;
    updatedSellingPrice?: string;
    updatedSecondarySellingPrice?: string;
  };
  adjustInventoryStock: (params: {
    productId: string;
    actualStockQty: string;
    reasonCode?: StockAdjustmentReasonCode;
    notes?: string;
  }) => void;
  bulkAdjustInventoryStock: (params: {
    entries: BulkAdjustmentLineInput[];
    batchNotes?: string;
  }) => {
    adjustedCount: number;
    netValuationDelta: string;
    journalEntryNumber: string | null;
  };
  // Staff RBAC & Activity Audit Log (Owner / User Utama)
  addStaffAccount: (input: {
    fullName: string;
    email: string;
    username?: string;
    password: string;
    phone?: string;
    roleTitle: string;
    permissions: StaffPermission[];
    idleTimeoutMinutes?: number;
  }) => { ok: boolean; error?: string; staff?: StaffAccount };
  updateStaffAccount: (
    staffId: string,
    patch: Partial<
      Pick<
        StaffAccount,
        'fullName' | 'username' | 'phone' | 'password' | 'roleTitle' | 'permissions' | 'isActive' | 'idleTimeoutMinutes'
      >
    >
  ) => void;
  updateTenantStaffIdleTimeout: (tenantId: string, staffId: string, idleTimeoutMinutes: number) => void;
  deleteStaffAccount: (staffId: string) => void;
  // HR: Attendance (Face Recognition / Device Fingerprint), Overtime, BPJS & Payroll Slips
  updateHrSettings: (patch: Partial<HrWorkspaceSettings>) => void;
  saveStaffBiometricProfile: (
    staffId: string,
    patch: Partial<Omit<StaffBiometricProfile, 'staffId' | 'tenantId' | 'updatedAt'>>
  ) => StaffBiometricProfile;
  recordStaffAttendanceCheckIn: (input: {
    staffId: string;
    method: AttendanceVerificationMethod;
    faceMatchScorePct?: number | null;
    photoUrl?: string | null;
    notes?: string;
    workDate?: string;
    timestampIso?: string;
  }) => { ok: boolean; error?: string; record?: StaffAttendanceRecord };
  recordStaffAttendanceCheckOut: (input: {
    staffId: string;
    method: AttendanceVerificationMethod;
    faceMatchScorePct?: number | null;
    photoUrl?: string | null;
    notes?: string;
    workDate?: string;
    timestampIso?: string;
  }) => { ok: boolean; error?: string; record?: StaffAttendanceRecord };
  upsertManualStaffAttendance: (input: {
    staffId: string;
    workDate: string;
    status: AttendanceStatus;
    overtimeMinutes?: number;
    overtimeApproved?: boolean;
    lateMinutes?: number;
    notes?: string;
  }) => { ok: boolean; error?: string; record?: StaffAttendanceRecord };
  saveStaffCompensationProfile: (
    staffId: string,
    patch: Partial<Omit<StaffCompensationProfile, 'id' | 'tenantId' | 'staffId' | 'updatedAt'>>
  ) => StaffCompensationProfile;
  generateOrUpdatePayrollSlip: (input: {
    staffId: string;
    periodMonth: string;
    bonusAmount?: string;
    cashAdvanceDeduction?: string;
    extraOtherDeduction?: string;
    extraOtherDeductionLabel?: string;
    notes?: string;
  }) => { ok: boolean; error?: string; slip?: PayrollSlip };
  approveAndPayPayrollSlip: (input: {
    slipId: string;
    paymentMethod: 'CASH' | 'BANK_TRANSFER';
    recordToAccounting?: boolean;
  }) => { ok: boolean; error?: string; slip?: PayrollSlip };
  saveProductRecipes: (
    menuProductId: string,
    items: Array<{ ingredientProductId: string; quantityRequired: string }>
  ) => { unitCost: string };
  saveRecipeTemplate: (input: {
    id?: string;
    name: string;
    description: string;
    yieldPortions?: number;
    ingredients: RecipeTemplateIngredient[];
  }) => { template: RecipeTemplate; unitCost: string };
  deleteRecipeTemplate: (templateId: string) => void;
  addTable: (tableNumber: string) => RestaurantTable;
  updateTable: (
    tableId: string,
    patch: Partial<Pick<RestaurantTable, 'tableNumber' | 'isActive'>>
  ) => void;
  deleteTable: (tableId: string) => void;
  addFixedAsset: (asset: Omit<FixedAsset, 'id' | 'tenantId' | 'accumulatedDepreciation' | 'status' | 'assetAccountId' | 'accumDeprAccountId' | 'deprExpenseAccountId'>) => void;
  updateTenantProfile: (
    patch: Partial<
      Pick<
        Tenant,
        | 'name'
        | 'taxEntity'
        | 'isPkp'
        | 'npwp16'
        | 'nitku22'
        | 'address'
        | 'logoUrl'
        | 'receiptFooter'
        | 'serviceChargeRate'
      >
    > & { settings?: Partial<Tenant['settings']> }
  ) => void;
  toggleTenantModule: (code: Tenant['activeModules'][number]) => void;
  hasModule: (code: FeatureModule['code']) => boolean;
  frozenAddOnCodes: AddOnModuleCode[];
  isModuleFrozen: (code: AddOnModuleCode) => boolean;
  isQrisFrozen: boolean;
  isWaAutoFrozen: boolean;
  updatePlatformModules: (
    frozenCodes: AddOnModuleCode[],
    note?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  syncStatus: 'local' | 'saving' | 'synced';
  // Master Admin, Customer Auth & Onboarding
  customers: ManagedCustomerAccount[];
  session: AppSession;
  activeCustomer: ManagedCustomerAccount | null;
  oauthPendingUser: { email: string; fullName: string; image?: string | null } | null;
  betterAuthError: string | null;
  hydrateFromBetterAuthSession: (handoffCode?: string) => Promise<{
    ok: boolean;
    needsOnboarding?: boolean;
    needsDemoSetup?: boolean;
    trialExpired?: boolean;
    expiresAt?: string;
    defaultRoute?: string;
    error?: string;
  }>;
  refreshMasterBootstrap: () => Promise<void>;
  loginAsMaster: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  loginAsCustomer: (
    email: string,
    password: string,
    captcha?: {
      captchaChallengeToken?: string;
      captchaAnswer?: string;
      turnstileToken?: string;
      humanTicket?: string;
      forceTakeover?: boolean;
    }
  ) => Promise<{
    ok: boolean;
    error?: string;
    role?: 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';
    customer?: ManagedCustomerAccount;
    defaultRoute?: string;
    trialExpired?: boolean;
    expiresAt?: string;
    nextChallenge?: { challengeToken: string; svgDataUrl: string; expiresAt: string };
    sessionConflict?: {
      conflictToken: string;
      activeDevice: { deviceLabel: string; loggedInAt: string; lastSeenAt: string };
      incomingDeviceLabel?: string;
    };
  }>;
  loginWithPasskey: (params?: {
    targetTab?: PasskeyLoginTab;
    identifier?: string;
  }) => Promise<{ ok: boolean; error?: string; defaultRoute?: string }>;
  loginWithNativeBiometric: () => Promise<{ ok: boolean; error?: string; defaultRoute?: string }>;
  completeServerAuthPayload: (
    payload: {
      role?: string;
      email?: string;
      fullName?: string;
      tenantId?: string;
      staffId?: string;
      staffRoleTitle?: string;
      staffPermissions?: StaffPermission[];
      customer?: ManagedCustomerAccount;
      staff?: StaffAccount;
      ownerAccount?: ManagedCustomerAccount | null;
      workspaces?: TenantWorkspaceData[];
      customers?: ManagedCustomerAccount[];
      token?: string;
      sessionId?: string;
      realtimeUserChannel?: string;
      defaultRoute?: string;
      idleTimeoutMinutes?: number;
      handoffCompleted?: boolean;
    },
    options?: { suppressAppHandoffPrompt?: boolean },
  ) => { ok: boolean; defaultRoute?: string; error?: string };
  impersonateCustomer: (customerId: string) => void;
  exitImpersonation: () => void;
  updateOwnAccountProfile: (patch: {
    fullName?: string;
    phone?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => { ok: boolean; error?: string };
  updateOwnIdleTimeout: (
    idleTimeoutMinutes: number
  ) => Promise<{ ok: boolean; idleTimeoutMinutes?: number; error?: string }>;
  logoutSession: (redirectTo?: string | null) => Promise<void>;
  completeCustomerOnboarding: (input: ProvisionOnboardedCustomerInput) => Promise<{
    customer: ManagedCustomerAccount;
    workspace: TenantWorkspaceData;
  }>;
  updateManagedCustomer: (
    customerId: string,
    customerPatch: MasterCustomerSettingsPatch,
    tenantPatch?: MasterTenantSettingsPatch
  ) => void;
  deactivateManagedCustomer: (customerId: string, reason?: string) => void;
  reactivateManagedCustomer: (
    customerId: string,
    modulesToRestore?: FeatureModule['code'][]
  ) => void;
  // =========================================================================
  // ALL-IN-ONE UPGRADE: Multi-Branch, Demo Control, Hybrid Plan, Kost, Agro, POS Pro
  // =========================================================================
  activeBranchId: string; // 'ALL' for consolidated or specific Branch['id']
  setActiveBranchId: (branchId: string) => void;
  hasAddOn: (code: AddOnModuleCode) => boolean;
  switchHybridPlan: (
    planCode: SubscriptionPlanCode,
    addOns?: AddOnModuleCode[],
    opts?: { waFonnteQuotaTier?: '1000' | '10000' }
  ) => void;
  activateAddOn: (code: AddOnModuleCode) => void;
  deactivateAddOn: (code: AddOnModuleCode) => void;
  // Demo Control & Appointments
  systemDemoConfig: SystemDemoConfig;
  demoRequests: DemoAppointmentRequest[];
  updateDemoConfig: (next: Omit<SystemDemoConfig, 'updatedAt'>) => Promise<{ ok: boolean; error?: string }>;
  submitDemoRequest: (input: {
    fullName: string;
    businessName: string;
    vertical: BusinessVertical;
    whatsappNumber: string;
    email: string;
    branchCount: number;
    preferredSchedule: string;
    notes?: string;
  }) => Promise<{ ok: boolean; request?: DemoAppointmentRequest; error?: string }>;
  approveDemoRequest: (
    requestId: string,
    opts?: { durationDays?: number; allowedPlan?: SubscriptionPlanCode }
  ) => Promise<{ ok: boolean; request?: DemoAppointmentRequest; error?: string }>;
  rejectDemoRequest: (requestId: string) => Promise<{ ok: boolean; error?: string }>;
  registerDemoTrialUser: (input: {
    fullName: string;
    username?: string;
    email: string;
    whatsappNumber: string;
    password: string;
    source?: 'mobile_apk' | 'web';
  }) => Promise<{
    ok: boolean;
    trialAuthToken?: string;
    trialExpired?: boolean;
    expiresAt?: string;
    code?: string;
    resumed?: boolean;
    registrant?: {
      id: string;
      fullName: string;
      username?: string;
      email: string;
      phone: string;
      demoExpiresAt: string;
      durationDays: number;
      demoAuthMethod?: 'PASSWORD' | 'GOOGLE';
      demoStyle?: 'PRESET_DATA' | 'CUSTOM_BLANK';
    };
    error?: string;
  }>;
  registerDemoTrialGoogle: (opts?: {
    handoffCode?: string;
    source?: 'mobile_apk' | 'web';
  }) => Promise<{
    ok: boolean;
    masterBypass?: boolean;
    trialAuthToken?: string;
    trialExpired?: boolean;
    expiresAt?: string;
    code?: string;
    resumed?: boolean;
    registrant?: {
      id: string;
      fullName: string;
      username?: string;
      email: string;
      phone: string;
      demoExpiresAt: string;
      durationDays: number;
      demoAuthMethod?: 'PASSWORD' | 'GOOGLE';
      demoStyle?: 'PRESET_DATA' | 'CUSTOM_BLANK';
    };
    error?: string;
  }>;
  enterInstantDemo: (
    vertical: BusinessVertical,
    options?: {
      selectedPlan?: SubscriptionPlanCode;
      selectedAddOns?: AddOnModuleCode[];
      waFonnteQuotaTier?: '1000' | '10000';
      registrantEmail?: string;
      trialAuthToken?: string;
      demoStyle?: 'PRESET_DATA' | 'CUSTOM_BLANK';
      customBusinessName?: string;
      initialCapital?: string;
      source?: 'mobile_apk' | 'web';
    }
  ) => Promise<{
    ok: boolean;
    error?: string;
    requiresRegistration?: boolean;
    trialExpired?: boolean;
    expiresAt?: string;
  }>;
  impersonateDemoAccount: (customerId: string) => Promise<{ ok: boolean; error?: string }>;
  enterMagicDemo: (magicToken: string) => Promise<{ ok: boolean; error?: string }>;
  // Kost & Kontrakan
  addBoardingRoom: (input: {
    roomNumber: string;
    roomType: string;
    monthlyRate: string;
    yearlyRate?: string;
    includedFacilities?: string[];
    notes?: string;
  }) => BoardingRoom;
  updateBoardingRoomStatus: (roomId: string, status: BoardingRoom['status']) => void;
  checkInBoardingTenant: (input: {
    roomId: string;
    fullName: string;
    nikKtp: string;
    phoneWa: string;
    emergencyContact: string;
    checkInDate: string;
    billingCycle?: 'BULANAN' | 'TAHUNAN';
    monthsPaid?: number; // Bayar di muka berapa bulan (1..24)
    collectOpeningRentNow?: boolean; // Langsung buat kuitansi & jurnal sewa awal lunas
    openingRentAmount?: string; // Opsional override total sewa awal
    nextDueDate?: string;
    depositAmount: string;
    paymentAccountCode: '1101' | '1102';
    includedFacilities?: string[];
    facilityAddOns?: BoardingFacilityAddOn[];
  }) => BoardingTenant;
  checkOutBoardingTenant: (tenantId: string) => void;
  createBoardingInvoice: (input: {
    roomId: string;
    boardingTenantId: string;
    periodMonth: string;
    billingCycle?: 'BULANAN' | 'TAHUNAN';
    monthsCount?: number;
    dueDate?: string;
    rentAmount: string;
    utilityFee: string;
    facilityAddOns?: BoardingFacilityAddOn[];
    persistAddOnsToTenant?: boolean;
    lateFee: string;
    lateFeePerDay?: string;
    daysOverdue?: number;
  }) => BoardingInvoice;
  payBoardingInvoice: (
    invoiceId: string,
    paymentAccountCode: '1101' | '1102',
    options?: { lateFeeOverride?: string; paidAt?: string }
  ) => void;
  // Peternakan & Pertanian
  createAgroBatch: (input: {
    name: string;
    agroType: AgroBatch['agroType'];
    startDate: string;
    initialQty: string;
    unit: string;
    notes?: string;
  }) => AgroBatch;
  updateAgroMortality: (batchId: string, mortalityQty: string) => void;
  addAgroBatchUsage: (input: {
    batchId: string;
    usageCategory: AgroBatchUsage['usageCategory'];
    productId?: string | null;
    description: string;
    qtyUsed: string;
    unit: string;
    unitCost: string;
  }) => void;
  harvestAgroBatch: (input: {
    batchId: string;
    targetProductId: string;
    netHarvestQty: string;
    unit: string;
    harvestDate?: string;
  }) => { unitHpp: string };
  // Multi-Branch, 3-Step Stock Transfer, Supplier PO & Blind Opname
  addBranch: (input: {
    code: string;
    name: string;
    branchType: Branch['branchType'];
    address: string;
    phone: string;
    nitku22?: string;
  }) => Branch;
  createStockTransfer: (input: {
    sourceBranchId: string;
    destinationBranchId: string;
    items: Array<{ productId: string; requestedQty: string }>;
    notes?: string;
  }) => StockTransfer;
  shipStockTransferById: (transferId: string) => void;
  receiveStockTransferById: (
    transferId: string,
    receivedQuantities: Record<string, { receivedQty: string; damagedQty?: string }>
  ) => void;
  addSupplier: (input: {
    name: string;
    phone: string;
    address: string;
    defaultTermDays: number;
    notes?: string;
  }) => Supplier;
  receivePoWithLandedCost: (input: {
    poId: string;
    branchId: string;
    landedCostShipping: string;
    paymentType: 'TUNAI' | 'TEMPO_HUTANG';
    paymentAccountCode: '1101' | '1102';
  }) => void;
  receivePurchaseOrderPartial: (input: {
    poId: string;
    branchId?: string;
    items: Array<{
      productId: string;
      receiveNowQty: string;
      unitCostOverride?: string;
    }>;
    landedCostShipping?: string;
    paymentType: 'TUNAI' | 'TEMPO_HUTANG';
    paymentAccountCode: '1101' | '1102';
    receiptNumber?: string;
    notes?: string;
  }) => {
    nextStatus: 'ORDERED' | 'PARTIAL' | 'RECEIVED';
    batchTotal: string;
    receivedItemCount: number;
  };
  paySupplierDebt: (
    poId: string,
    payAmount: string,
    paymentAccountCode: '1101' | '1102',
    notes?: string
  ) => void;
  createBlindOpnameSession: (branchId: string, isBlindCount: boolean) => StockOpnameSession;
  updateOpnamePhysicalQty: (sessionId: string, productId: string, physicalQty: string) => void;
  approveOpnameSessionById: (sessionId: string) => void;
  transferProductShelfWarehouse: (input: {
    productId: string;
    qty: string;
    direction: 'TO_SHELF' | 'TO_WAREHOUSE';
    notes?: string;
  }) => { warehouseQty: string; shelfQty: string; totalQty: string };
  // Advanced POS: Shift, Open/Split Bill, Move/Merge Table, Void Audit, Promo, PriceTier, CRM
  openCashierShift: (openingCash: string) => CashierShift;
  closeActiveCashierShift: (actualClosingCash: string) => {
    variance: string;
    closedShift: CashierShift;
  };
  holdOpenBill: (input: {
    cart: CartLineInput[];
    customerName: string;
    customerPhoneWa?: string;
    tableId?: string | null;
    tableNumber?: string;
    orderMode?: OrderMode;
    discountAmount?: string;
  }) => Order;
  settleOpenBill: (orderId: string, paymentMethod: PaymentMethod) => Order | null;
  splitOpenBill: (
    orderId: string,
    mode: 'EQUAL' | 'BY_ITEMS',
    splitValue: number | string[]
  ) => Order[];
  moveOrMergeTable: (
    orderId: string,
    targetTableId: string,
    targetTableNumber: string,
    mergeWithOrderId?: string
  ) => void;
  voidOrderWithAudit: (orderId: string, reason: string) => void;
  addPromotion: (input: Omit<Promotion, 'id' | 'tenantId' | 'createdAt'>) => Promotion;
  updatePromotion: (
    promoId: string,
    patch: Partial<Omit<Promotion, 'id' | 'tenantId' | 'createdAt'>>
  ) => void;
  deletePromotion: (promoId: string) => void;
  togglePromotion: (promoId: string) => void;
  addPriceTier: (input: Omit<PriceTier, 'id' | 'tenantId'>) => PriceTier;
  deletePriceTier: (tierId: string) => void;
  replaceProductPriceTiers: (
    productId: string,
    tiers: Array<{ label: string; minQty: string; tierPrice: string }>
  ) => void;
  addCrmCustomer: (input: Omit<CrmCustomer, 'id' | 'tenantId' | 'createdAt'>) => CrmCustomer;
  recordCrmReceivablePayment: (
    customerId: string,
    payAmount: string,
    paymentAccountCode: '1101' | '1102',
    notes?: string
  ) => {
    receiptNumber: string;
    paidAmount: string;
    remainingAfter: string;
  } | null;
  // Indonesia Regional Tax (PBJT / UU HKPD) & 22-Vertical Operations Engine
  regionalTaxRegistry: RegionalTaxRule[];
  updateRegionalTaxRule: (rule: RegionalTaxRule) => void;
  syncLatestRegionalTaxes: () => {
    addedCount: number;
    updatedCount: number;
    syncedTenants: number;
  };
  updateTenantRegionalAndWa: (patch: {
    regionalTax?: TenantRegionalTaxSettings;
    businessWhatsappNumber?: string;
    whatsappChannelMode?: WhatsappChannelPreference;
    manualMonthlyTurnoverAdjustments?: Record<string, string>;
    staticQrisImageUrl?: string;
    staticQrisMerchantName?: string;
  }) => void;
  updateVerticalOps: (
    updater: (prev: VerticalOperationsState) => VerticalOperationsState,
    revenuePosting?: {
      grossAmount: string;
      pbjtAmount?: string;
      otaCommissionAmount?: string;
      description: string;
      paymentAccountCode?: '1101' | '1102';
    }
  ) => void;
  // Sales Returns (Retur Penjualan + Auto Stock & Reversal Journal)
  processSalesReturn: (input: {
    orderId: string;
    lines: ReturnLineRequest[];
    reason: SalesReturnReason;
    notes?: string;
    refundAccountCode: '1101' | '1102';
  }) => { ok: boolean; error?: string; record?: SalesReturnRecord };
  // Digital Contract Generator (Global Master + Custom Tenant Templates & Records)
  globalContractTemplates: DigitalContractTemplate[];
  updateGlobalContractTemplate: (template: DigitalContractTemplate) => void;
  deleteGlobalContractTemplate: (templateId: string) => void;
  saveTenantContractTemplate: (template: DigitalContractTemplate) => void;
  deleteTenantContractTemplate: (templateId: string) => void;
  createDigitalContract: (
    contract: Omit<DigitalContractRecord, 'id' | 'tenantId' | 'createdAt'>
  ) => DigitalContractRecord;
  updateDigitalContractStatus: (
    contractId: string,
    status: DigitalContractRecord['status']
  ) => void;
  // Local-First Neon CU-Hour Saving & Daily Backup Scheduler
  updateWorkspaceSyncPolicy: (patch: Partial<WorkspaceSyncPolicy>) => void;
  updateTenantUiPreferences: (patch: {
    nightModeDefault?: boolean;
    quickLockPinHash?: string | null;
    enableCashierShiftMode?: boolean;
    loyaltyProgram?: LoyaltyProgramConfig;
    ownerClosingPhoneWa?: string;
    ownerAuthorizationPinHash?: string | null;
    requireManagerPinForSensitiveActions?: boolean;
    bypassManagerPinForOwnerLogin?: boolean;
  }) => void;
  recordSecurityAuditLog: (actionType: ActivityActionType, summary: string) => void;
  triggerManualBackupNow: (options?: { refreshMasterCatalog?: boolean }) => Promise<{
    ok: boolean;
    syncedOrders: number;
    syncedSnapshots: number;
    syncedMasterItems: number;
    masterBundleTotal: number;
    syncedAt: string;
    error?: string | null;
  }>;
  syncMasterCatalogLocalNow: () => Promise<{
    ok: boolean;
    upToDate: boolean;
    totalItems: number;
    revision: string | null;
  }>;
  restoreWorkspaceFromBackup: (workspace: TenantWorkspaceData) => Promise<{
    ok: boolean;
    syncedToServer: boolean;
    error?: string;
  }>;
  sseConnected: boolean;
  sseStatus: SseConnectionState;
  sseAblyEnabled: boolean;
  sseUpstashEnabled: boolean;
  ablySleepingSolo: boolean;
  activeDeviceCount: number;
  minDevicesToActivateAbly: number;
  lastLiveEventAt: string | null;
  localDeviceId: string;
  pendingRealtimeOutboxCount: number;
  refreshLiveCatchupNow: () => Promise<{ ok: boolean; appliedCount: number; flushedCount?: number }>;
  hydrateLiveKitchenTickets: (tenantId: string) => Promise<void>;
  trialStatus: {
    isRealTrial: boolean;
    isExpired: boolean;
    daysRemaining: number;
    expiresAt: string | null;
  };
  startBlankSevenDayTrial: (input: {
    fullName: string;
    businessName: string;
    email: string;
    whatsappNumber: string;
    password: string;
    vertical: BusinessVertical;
    initialCapital?: string;
    selectedPlan?: SubscriptionPlanCode;
    selectedAddOns?: AddOnModuleCode[];
  }) => Promise<{ ok: boolean; error?: string }>;
  createAdditionalBusiness: (input: {
    businessName: string;
    vertical: BusinessVertical;
    address?: string;
    phone?: string;
    initialCapital?: string;
  }) => Promise<{ ok: boolean; tenantId?: string; error?: string }>;
}

const AppContext = createContext<AppContextValue | null>(null);

const STORAGE_KEY = 'kasirakun_umkm_workspaces_v2';
const CUSTOMERS_STORAGE_KEY = 'kasirakun_umkm_customers_v2';
const SESSION_STORAGE_KEY = 'kasirakun_umkm_session_v2';
const ACTIVE_TENANT_STORAGE_KEY = 'kasirakun_umkm_active_tenant_v2';

// Offline-resumable persistence keys for logged-in UMKM Owners & Staff (never used for MASTER_ADMIN)
const OFFLINE_WORKSPACES_LS_KEY = 'kasirakun_offline_workspaces_v1';
const OFFLINE_CUSTOMERS_LS_KEY = 'kasirakun_offline_customers_v1';
const OFFLINE_SESSION_LS_KEY = 'kasirakun_offline_session_v1';
const OFFLINE_ACTIVE_TENANT_LS_KEY = 'kasirakun_offline_active_tenant_v1';

const GUEST_SESSION: AppSession = {
  role: 'GUEST',
  email: '',
  fullName: 'Tamu Demo',
};

export const AUTH_SYNC_CHANNEL_NAME = 'kasirakun_auth_sync_v1';

export function getAuthenticatedHomeRoute(session: AppSession): string {
  if (session.role === 'MASTER_ADMIN') return '/master';
  if (session.role === 'CUSTOMER') return '/dashboard';
  if (session.role === 'STAFF') return getDefaultHomeRouteForSession(session);
  return '/';
}

function clearOfflineLocalPersistence(): void {
  try {
    window.localStorage.removeItem(OFFLINE_WORKSPACES_LS_KEY);
    window.localStorage.removeItem(OFFLINE_CUSTOMERS_LS_KEY);
    window.localStorage.removeItem(OFFLINE_SESSION_LS_KEY);
    window.localStorage.removeItem(OFFLINE_ACTIVE_TENANT_LS_KEY);
  } catch {
    // ignore storage errors
  }
}

function normalizeAndUpgradeWorkspaces(list: TenantWorkspaceData[]): TenantWorkspaceData[] {
  return list.map(upgradeWorkspaceRetailPresetsIfNeeded);
}

function loadInitialWorkspaces(): TenantWorkspaceData[] {
  try {
    const raw =
      window.sessionStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem(OFFLINE_WORKSPACES_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TenantWorkspaceData[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeAndUpgradeWorkspaces(parsed);
      }
    }
  } catch {
    // fallback to clean seed
  }
  return normalizeAndUpgradeWorkspaces(createInitialWorkspaces());
}

function loadInitialCustomers(): ManagedCustomerAccount[] {
  try {
    const raw =
      window.sessionStorage.getItem(CUSTOMERS_STORAGE_KEY) ||
      window.localStorage.getItem(OFFLINE_CUSTOMERS_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ManagedCustomerAccount[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback to seed
  }
  return createInitialCustomers();
}

function loadInitialSession(): AppSession {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppSession;
      if (parsed && parsed.role) return parsed;
    }
    // Restore logged-in UMKM Owner/Staff session across PWA/browser restarts (supports offline mode after first login)
    const offlineRaw = window.localStorage.getItem(OFFLINE_SESSION_LS_KEY);
    if (offlineRaw) {
      const parsed = JSON.parse(offlineRaw) as AppSession;
      if (parsed && (parsed.role === 'CUSTOMER' || parsed.role === 'STAFF')) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return GUEST_SESSION;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');
  const [workspaces, setWorkspaces] = useState<TenantWorkspaceData[]>(loadInitialWorkspaces);
  const [customers, setCustomers] = useState<ManagedCustomerAccount[]>(loadInitialCustomers);
  const [session, setSession] = useState<AppSession>(loadInitialSession);
  const [activeTenantId, setActiveTenantId] = useState<string>(() => {
    try {
      const savedId =
        window.sessionStorage.getItem(ACTIVE_TENANT_STORAGE_KEY) ||
        window.localStorage.getItem(OFFLINE_ACTIVE_TENANT_LS_KEY);
      const initial = loadInitialWorkspaces();
      if (savedId && initial.some((w) => w.tenant.id === savedId)) {
        return savedId;
      }
      return initial[0]?.tenant.id ?? 'tenant-resto-pak-budi';
    } catch {
      return loadInitialWorkspaces()[0]?.tenant.id ?? 'tenant-resto-pak-budi';
    }
  });
  const [oauthPendingUser, setOauthPendingUser] = useState<{
    email: string;
    fullName: string;
    image?: string | null;
  } | null>(null);
  const [betterAuthError, setBetterAuthError] = useState<string | null>(null);
  const justLoggedOutRef = useRef(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'saving' | 'synced'>('local');
  const [autoPrintQueue, setAutoPrintQueue] = useState<AutoPrintNotification[]>([]);
  const [regionalTaxRegistry, setRegionalTaxRegistry] = useState<RegionalTaxRule[]>(() => {
    try {
      const raw = window.localStorage.getItem('kasirakun_regional_tax_registry_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as RegionalTaxRule[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return mergeLatestRegionalTaxRegistry(parsed);
        }
      }
    } catch {
      // fallback to built-in 38+ Indonesian regions
    }
    return DEFAULT_INDONESIA_REGIONAL_TAXES;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'kasirakun_regional_tax_registry_v1',
        JSON.stringify(regionalTaxRegistry)
      );
    } catch {
      // ignore storage quota errors
    }
  }, [regionalTaxRegistry]);

  const [globalContractTemplates, setGlobalContractTemplates] = useState<DigitalContractTemplate[]>(() => {
    try {
      const raw = window.localStorage.getItem('kasirakun_global_contract_templates_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as DigitalContractTemplate[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback to defaults
    }
    return DEFAULT_GLOBAL_CONTRACT_TEMPLATES;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'kasirakun_global_contract_templates_v1',
        JSON.stringify(globalContractTemplates)
      );
    } catch {
      // ignore storage quota errors
    }
  }, [globalContractTemplates]);

  // Browser history sync
  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path: string, options?: { replace?: boolean }) => {
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (path !== currentFull) {
      if (options?.replace) {
        window.history.replaceState({}, '', path);
      } else {
        window.history.pushState({}, '', path);
      }
    }
    const cleanPathname = path.split('?')[0] || '/';
    setRoute(cleanPathname);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  // Persist workspaces, managed customers, and active session for reload & offline PWA resilience
  useEffect(() => {
    try {
      const serialized = JSON.stringify(workspaces);
      window.sessionStorage.setItem(STORAGE_KEY, serialized);
      if (session.role === 'CUSTOMER' || session.role === 'STAFF') {
        window.localStorage.setItem(OFFLINE_WORKSPACES_LS_KEY, serialized);
      }
    } catch {
      // ignore quota errors
    }
  }, [workspaces, session.role]);

  useEffect(() => {
    try {
      const serialized = JSON.stringify(customers);
      window.sessionStorage.setItem(CUSTOMERS_STORAGE_KEY, serialized);
      if (session.role === 'CUSTOMER' || session.role === 'STAFF') {
        window.localStorage.setItem(OFFLINE_CUSTOMERS_LS_KEY, serialized);
      }
    } catch {
      // ignore quota errors
    }
  }, [customers, session.role]);

  useEffect(() => {
    try {
      const serialized = JSON.stringify(session);
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
      if (session.role === 'CUSTOMER' || session.role === 'STAFF') {
        window.localStorage.setItem(OFFLINE_SESSION_LS_KEY, serialized);
      } else {
        // MASTER_ADMIN and GUEST never persist into offline localStorage
        clearOfflineLocalPersistence();
      }
    } catch {
      // ignore quota errors
    }
  }, [session]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, activeTenantId);
      if (session.role === 'CUSTOMER' || session.role === 'STAFF') {
        window.localStorage.setItem(OFFLINE_ACTIVE_TENANT_LS_KEY, activeTenantId);
      }
    } catch {
      // ignore quota errors
    }
  }, [activeTenantId, session.role]);

  // Track latest confirmed server workspaceVersion & last server-acknowledged snapshot per tenant
  // (enables compact Delta + Gzip sync so Vercel's 4.5 MB payload ceiling is never hit)
  const latestVersionByTenantRef = useRef<Map<string, number>>(new Map());
  const lastSyncedWorkspaceByTenantRef = useRef<Map<string, TenantWorkspaceData>>(new Map());
  const syncQueueByTenantRef = useRef<Map<string, Promise<boolean>>>(new Map());

  const rememberServerWorkspaces = useCallback((list: TenantWorkspaceData[]) => {
    for (const ws of list) {
      if (!ws?.tenant?.id) continue;
      lastSyncedWorkspaceByTenantRef.current.set(ws.tenant.id, ws);
      const ver = ws.tenant.workspaceVersion;
      if (typeof ver === 'number' && Number.isFinite(ver) && ver > 0) {
        const current = latestVersionByTenantRef.current.get(ws.tenant.id) ?? 0;
        if (ver > current) {
          latestVersionByTenantRef.current.set(ws.tenant.id, ver);
        }
      }
    }
  }, []);

  useEffect(() => {
    for (const ws of workspaces) {
      const ver = ws.tenant.workspaceVersion;
      if (typeof ver === 'number' && Number.isFinite(ver) && ver > 0) {
        const current = latestVersionByTenantRef.current.get(ws.tenant.id) ?? 0;
        if (ver > current) {
          latestVersionByTenantRef.current.set(ws.tenant.id, ver);
        }
      }
    }
  }, [workspaces]);

  // Persist workspace changes to backend ACID API using Delta + Gzip compression
  // (with Idempotency-Key, Optimistic Concurrency Control & IndexedDB offline/local-first gating)
  const syncWorkspaceToServer = useCallback(
    async (
      token: string | undefined,
      ws: TenantWorkspaceData,
      options?: {
        forceImmediate?: boolean;
        preferLocalOnConflict?: boolean;
        forceFullSnapshot?: boolean;
        backupStampIso?: string | null;
      }
    ) => {
      const tenantId = ws.tenant.id;
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      const syncMode = normalizeWorkspaceSyncPolicy(ws.tenant.settings?.syncPolicy).mode;
      const deferForDailyBackup = syncMode === 'DAILY_SCHEDULED' && !options?.forceImmediate;

      if (offline || !token || deferForDailyBackup) {
        if (offline || deferForDailyBackup) {
          await savePendingWorkspaceSnapshot(tenantId, ws, { incrementTxCount: true });
        }
        setSyncStatus('local');
        return false;
      }

      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `ws-${tenantId}-${crypto.randomUUID()}`
          : `ws-${tenantId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

      const syncTransportMode = isNativeCapacitorPlatform() ? 'base64_envelope' : 'binary';

      const sendCompressedFullPut = async (
        payloadWs: TenantWorkspaceData,
        expectedVer: number | null,
        idemKey: string,
        disableCompression = false
      ): Promise<Response> => {
        const encoded = await encodeSyncBodyMaybeGzip(
          {
            workspace: payloadWs,
            expectedVersion: typeof expectedVer === 'number' && expectedVer > 0 ? expectedVer : undefined,
            idempotencyKey: idemKey,
          },
          { transportMode: syncTransportMode, disableCompression }
        );
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': idemKey,
        };
        if (encoded.isGzip) {
          headers['Content-Encoding'] = 'gzip';
        }
        if (typeof expectedVer === 'number' && expectedVer > 0) {
          headers['x-workspace-version'] = String(expectedVer);
        }
        const resp = await fetch(`/api/db/workspace/${encodeURIComponent(tenantId)}`, {
          method: 'PUT',
          headers,
          body: encoded.body as BodyInit,
        });
        if (resp.status === 400 && (encoded.isGzip || encoded.isBase64Envelope) && !disableCompression) {
          return sendCompressedFullPut(payloadWs, expectedVer, `${idemKey}-plain`, true);
        }
        return resp;
      };

      const prevQueue = syncQueueByTenantRef.current.get(tenantId) ?? Promise.resolve(true);
      const task = prevQueue
        .catch(() => false)
        .then(async () => {
          setSyncStatus('saving');
          const knownVersion =
            latestVersionByTenantRef.current.get(tenantId) ??
            (typeof ws.tenant.workspaceVersion === 'number' ? ws.tenant.workspaceVersion : null);
          try {
            let res: Response;
            const baseSnapshot = !options?.forceFullSnapshot
              ? lastSyncedWorkspaceByTenantRef.current.get(tenantId)
              : undefined;

            if (baseSnapshot) {
              const delta = buildWorkspaceDeltaPayload(baseSnapshot, ws, {
                backupStampIso: options?.backupStampIso ?? null,
              });
              const encodedDelta = await encodeSyncBodyMaybeGzip(
                {
                  delta,
                  expectedVersion:
                    typeof knownVersion === 'number' && knownVersion > 0 ? knownVersion : undefined,
                  idempotencyKey,
                },
                { transportMode: syncTransportMode }
              );
              const deltaHeaders: Record<string, string> = {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
                'Idempotency-Key': idempotencyKey,
              };
              if (encodedDelta.isGzip) {
                deltaHeaders['Content-Encoding'] = 'gzip';
              }
              if (typeof knownVersion === 'number' && knownVersion > 0) {
                deltaHeaders['x-workspace-version'] = String(knownVersion);
              }
              res = await fetch(`/api/db/workspace/${encodeURIComponent(tenantId)}/delta`, {
                method: 'POST',
                headers: deltaHeaders,
                body: encodedDelta.body as BodyInit,
              });
              if (res.status === 400 && (encodedDelta.isGzip || encodedDelta.isBase64Envelope)) {
                const plainHeaders: Record<string, string> = {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                  'Idempotency-Key': `${idempotencyKey}-plain`,
                };
                if (typeof knownVersion === 'number' && knownVersion > 0) {
                  plainHeaders['x-workspace-version'] = String(knownVersion);
                }
                res = await fetch(`/api/db/workspace/${encodeURIComponent(tenantId)}/delta`, {
                  method: 'POST',
                  headers: plainHeaders,
                  body: JSON.stringify({
                    delta,
                    expectedVersion:
                      typeof knownVersion === 'number' && knownVersion > 0 ? knownVersion : undefined,
                    idempotencyKey: `${idempotencyKey}-plain`,
                  }),
                });
              }
              // Fallback cleanly to compressed full snapshot if server has no base snapshot yet
              if (res.status === 404) {
                res = await sendCompressedFullPut(ws, knownVersion, `${idempotencyKey}-full`);
              }
            } else {
              res = await sendCompressedFullPut(ws, knownVersion, idempotencyKey);
            }

            if (res.ok) {
              const data = (await res.json().catch(() => ({}))) as {
                workspaceVersion?: number;
                workspace?: TenantWorkspaceData;
              };
              const committedVersion =
                typeof data.workspaceVersion === 'number'
                  ? data.workspaceVersion
                  : data.workspace?.tenant?.workspaceVersion;
              const committedWs: TenantWorkspaceData =
                typeof committedVersion === 'number' && Number.isFinite(committedVersion)
                  ? {
                      ...ws,
                      tenant: { ...ws.tenant, workspaceVersion: committedVersion },
                    }
                  : ws;
              if (typeof committedVersion === 'number' && Number.isFinite(committedVersion)) {
                latestVersionByTenantRef.current.set(tenantId, committedVersion);
                setWorkspaces((prev) =>
                  prev.map((item) =>
                    item.tenant.id === tenantId
                      ? {
                          ...item,
                          tenant: { ...item.tenant, workspaceVersion: committedVersion },
                        }
                      : item,
                  ),
                );
              }
              lastSyncedWorkspaceByTenantRef.current.set(tenantId, committedWs);
              await deletePendingWorkspaceSnapshot(tenantId);
              removeOfflineTransactionsForTenant(tenantId);
              setSyncStatus('synced');
              return true;
            }
            if (res.status === 409) {
              const conflictBody = (await res.json().catch(() => ({}))) as {
                code?: string;
                currentVersion?: number;
                latestWorkspace?: TenantWorkspaceData | null;
              };
              if (
                conflictBody.code === 'VERSION_CONFLICT' &&
                conflictBody.latestWorkspace?.tenant?.id === tenantId
              ) {
                const serverWs = conflictBody.latestWorkspace;
                const serverVer =
                  typeof conflictBody.currentVersion === 'number'
                    ? conflictBody.currentVersion
                    : serverWs.tenant.workspaceVersion ?? 0;
                if (serverVer > 0) {
                  latestVersionByTenantRef.current.set(tenantId, serverVer);
                }
                lastSyncedWorkspaceByTenantRef.current.set(tenantId, serverWs);
                if (options?.preferLocalOnConflict && serverVer > 0) {
                  const retryIdemp = `${idempotencyKey}-r1`;
                  const retryWs: TenantWorkspaceData = {
                    ...ws,
                    tenant: { ...ws.tenant, workspaceVersion: serverVer },
                  };
                  const retryRes = await sendCompressedFullPut(retryWs, serverVer, retryIdemp);
                  if (retryRes.ok) {
                    const retryData = (await retryRes.json().catch(() => ({}))) as {
                      workspaceVersion?: number;
                      workspace?: TenantWorkspaceData;
                    };
                    const retryVer =
                      typeof retryData.workspaceVersion === 'number'
                        ? retryData.workspaceVersion
                        : retryData.workspace?.tenant?.workspaceVersion;
                    if (typeof retryVer === 'number' && Number.isFinite(retryVer)) {
                      latestVersionByTenantRef.current.set(tenantId, retryVer);
                      lastSyncedWorkspaceByTenantRef.current.set(tenantId, {
                        ...retryWs,
                        tenant: { ...retryWs.tenant, workspaceVersion: retryVer },
                      });
                    } else {
                      lastSyncedWorkspaceByTenantRef.current.set(tenantId, retryWs);
                    }
                    await deletePendingWorkspaceSnapshot(tenantId);
                    removeOfflineTransactionsForTenant(tenantId);
                    setSyncStatus('synced');
                    return true;
                  }
                }
                setWorkspaces((prev) =>
                  prev.map((item) => (item.tenant.id === tenantId ? serverWs : item)),
                );
                setSyncStatus('synced');
                return false;
              }
            }
            await savePendingWorkspaceSnapshot(tenantId, ws, {
              lastSyncError: `Server menolak sinkronisasi (HTTP ${res.status})`,
            });
            setSyncStatus('local');
            return false;
          } catch {
            await savePendingWorkspaceSnapshot(tenantId, ws, {
              lastSyncError: 'Koneksi terputus saat menyimpan ke server',
            });
            setSyncStatus('local');
            return false;
          }
        });

      syncQueueByTenantRef.current.set(tenantId, task);
      return task;
    },
    []
  );

  // Replay all pending IndexedDB offline transactions & workspace snapshots to server
  // Consolidates Neon DB writes into 1 single atomic delta/snapshot commit per tenant.
  const replayPendingOfflineSnapshots = useCallback(
    async (options?: {
      forceIgnoreBackoff?: boolean;
      skipMasterCatalogPull?: boolean;
      trigger?: BackupTriggerKind;
    }): Promise<{ syncedTenantIds: string[] }> => {
      const trigger: BackupTriggerKind = options?.trigger ?? 'SCHEDULED';
      const activeWsForLog =
        workspaces.find((w) => w.tenant.id === activeTenantId) ?? workspaces[0];
      const logTenantId = activeWsForLog?.tenant.id ?? activeTenantId ?? 'default';

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (trigger === 'MANUAL') {
          const offlineEntry = startBackupLogEntry({
            tenantId: logTenantId,
            trigger,
            itemCount: 0,
            note: 'Perangkat sedang offline',
          });
          completeBackupLogEntry({
            tenantId: logTenantId,
            entryId: offlineEntry.id,
            status: 'FAILED',
            errorMessage: 'Tidak ada koneksi internet saat backup manual dijalankan.',
          });
        }
        return { syncedTenantIds: [] };
      }
      if (!session.token || session.role === 'GUEST') return { syncedTenantIds: [] };

      const [pendingTxRecords, pendingSnapshots, pendingContribs] = await Promise.all([
        listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED'] }),
        listPendingWorkspaceSnapshots(),
        listPendingMasterContributions(),
      ]);
      if (
        pendingTxRecords.length === 0 &&
        pendingSnapshots.length === 0 &&
        pendingContribs.length === 0
      ) {
        if (trigger === 'MANUAL' && activeWsForLog) {
          const manualEntry = startBackupLogEntry({
            tenantId: logTenantId,
            trigger: 'MANUAL',
            itemCount: 1,
            note: 'Sinkronisasi manual snapshot terbaru',
          });
          publishOfflineSyncStatus({
            state: 'SYNCING',
            pendingCount: 1,
            syncedCount: 0,
            lastError: null,
          });
          const backupStampIso = new Date().toISOString();
          const wsWithStamp: TenantWorkspaceData = {
            ...activeWsForLog,
            tenant: {
              ...activeWsForLog.tenant,
              settings: {
                ...activeWsForLog.tenant.settings,
                syncPolicy: {
                  ...normalizeWorkspaceSyncPolicy(activeWsForLog.tenant.settings?.syncPolicy),
                  lastAutoBackupAt: backupStampIso,
                },
              },
            },
          };
          const ok = await syncWorkspaceToServer(session.token, wsWithStamp, {
            forceImmediate: true,
            preferLocalOnConflict: true,
            backupStampIso,
          });
          if (ok) {
            setWorkspaces((prev) =>
              prev.map((w) =>
                w.tenant.id === activeWsForLog.tenant.id
                  ? {
                      ...w,
                      tenant: {
                        ...w.tenant,
                        settings: {
                          ...w.tenant.settings,
                          syncPolicy: {
                            ...normalizeWorkspaceSyncPolicy(w.tenant.settings?.syncPolicy),
                            lastAutoBackupAt: backupStampIso,
                          },
                        },
                      },
                    }
                  : w
              )
            );
            completeBackupLogEntry({
              tenantId: logTenantId,
              entryId: manualEntry.id,
              status: 'SUCCESS',
              itemCount: 1,
              note: 'Semua data usaha tersimpan di cloud',
            });
            publishOfflineSyncStatus({
              state: 'SYNCED',
              pendingCount: 0,
              syncedCount: 1,
              lastError: null,
            });
            window.setTimeout(() => {
              publishOfflineSyncStatus({
                state: 'IDLE',
                syncedCount: 0,
                pendingCount: 0,
                lastError: null,
              });
            }, 5000);
            return { syncedTenantIds: [activeWsForLog.tenant.id] };
          }
          completeBackupLogEntry({
            tenantId: logTenantId,
            entryId: manualEntry.id,
            status: 'FAILED',
            errorMessage: 'Gagal menghubungi server database saat backup manual.',
          });
          publishOfflineSyncStatus({
            state: 'ERROR',
            pendingCount: 0,
            syncedCount: 0,
            lastError: 'Gagal menghubungi server database saat backup manual.',
          });
        }
        return { syncedTenantIds: [] };
      }

      const snapshotTenantIds = new Set(pendingSnapshots.map((s) => s.workspace.tenant.id));
      const syncedTenantIds: string[] = [];

      const totalPending = Math.max(
        pendingTxRecords.length,
        pendingSnapshots.length,
        pendingContribs.length
      );
      const activeLogEntry = startBackupLogEntry({
        tenantId: logTenantId,
        trigger,
        itemCount: totalPending,
        note:
          trigger === 'LOGIN_CATCHUP'
            ? 'Backup susulan otomatis dari data hari sebelumnya'
            : undefined,
      });
      publishOfflineSyncStatus({
        state: 'SYNCING',
        pendingCount: totalPending,
        syncedCount: 0,
        lastError: null,
      });

      const token = session.token;
      let txSyncedCount = 0;
      let txLastError: string | null = null;

      // 1. Drain per-transaction IndexedDB store idempotently via /api/pos/offline-sync.
      // When a tenant also has a pending snapshot in step 3, deferPostgresWrite=true avoids
      // double-writing Neon because step 3 commits the consolidated state + lastAutoBackupAt in 1 write.
      if (pendingTxRecords.length > 0) {
        const repo = createIndexedDbOfflineTxRepository();
        const txResult = await syncPendingOfflineTransactions({
          repository: repo,
          forceIgnoreBackoff: options?.forceIgnoreBackoff ?? false,
          transport: {
            checkServerStable: async () => {
              try {
                const pingRes = await fetch('/api/ping', {
                  method: 'GET',
                  cache: 'no-store',
                });
                return pingRes.ok;
              } catch {
                return false;
              }
            },
            pushBatch: async (tenantId, batch) => {
              const res = await fetch('/api/pos/offline-sync', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  tenantId,
                  deferPostgresWrite: snapshotTenantIds.has(tenantId),
                  transactions: batch.map((item) => ({
                    clientTxId: item.clientTxId,
                    source: item.source,
                    order: item.order,
                    inventoryMovements: item.inventoryMovements,
                    journalEntries: item.journalEntries,
                  })),
                }),
              });
              const data = (await res.json().catch(() => ({}))) as {
                ok?: boolean;
                workspaceVersion?: number;
                syncedIds?: string[];
                duplicateIds?: string[];
                failedItems?: Array<{ clientTxId: string; error: string }>;
                error?: string;
              };
              if (!res.ok) {
                return {
                  ok: false,
                  syncedIds: [],
                  duplicateIds: [],
                  error: data.error || `Server menolak sinkronisasi (HTTP ${res.status})`,
                };
              }
              if (
                typeof data.workspaceVersion === 'number' &&
                Number.isFinite(data.workspaceVersion) &&
                data.workspaceVersion > 0
              ) {
                latestVersionByTenantRef.current.set(tenantId, data.workspaceVersion);
              }
              return {
                ok: Boolean(data.ok),
                syncedIds: data.syncedIds ?? [],
                duplicateIds: data.duplicateIds ?? [],
                failedItems: data.failedItems ?? [],
                error: data.error,
              };
            },
          },
        });

        txSyncedCount = txResult.syncedCount + txResult.duplicateCount;
        txLastError = txResult.lastError;
        if (!txResult.serverStable) {
          completeBackupLogEntry({
            tenantId: logTenantId,
            entryId: activeLogEntry.id,
            status: 'FAILED',
            errorMessage: txResult.lastError || 'Koneksi server belum stabil saat backup.',
          });
          publishOfflineSyncStatus({
            state: 'ERROR',
            pendingCount: totalPending,
            syncedCount: 0,
            lastError: txResult.lastError,
          });
          return { syncedTenantIds };
        }
      }

      // 2. Flush queued Master Catalog barcode contributions in 1 batch
      const contribRes = await flushPendingMasterContributions(token);

      // 2b. Pull latest Master Catalog updates if enabled (ETag 304 / ?sinceRevision= cached)
      const currentPolicyWs =
        workspaces.find((w) => w.tenant.id === activeTenantId) ?? workspaces[0];
      const currentSyncPolicy = normalizeWorkspaceSyncPolicy(
        currentPolicyWs?.tenant.settings?.syncPolicy
      );
      if (
        !options?.skipMasterCatalogPull &&
        currentSyncPolicy.syncMasterCatalogOnLogin !== false
      ) {
        await syncLocalMasterCatalogBundleIfNeeded({ authToken: token }).catch(() => null);
      }

      // 3. Drain local-first media queue to Object Storage (0 Neon DB queries) then sync workspace delta
      let snapSyncedCount = 0;
      let snapLastError: string | null = null;
      const backupStampIso = new Date().toISOString();
      for (const snap of pendingSnapshots) {
        const mediaFlush = await flushPendingMediaUploads({
          tenantId: snap.workspace.tenant.id,
          authToken: token,
        }).catch(() => ({
          uploadedCount: 0,
          failedCount: 0,
          skippedUnconfigured: false,
          replacements: new Map<string, string>(),
        }));
        const swappedMedia = replaceWorkspaceMediaUrls(snap.workspace, mediaFlush.replacements);
        const workspaceForSync = swappedMedia.workspace;

        const latestKnownVer =
          latestVersionByTenantRef.current.get(workspaceForSync.tenant.id) ??
          workspaceForSync.tenant.workspaceVersion;
        const wsWithBackupStamp: TenantWorkspaceData = {
          ...workspaceForSync,
          tenant: {
            ...workspaceForSync.tenant,
            ...(typeof latestKnownVer === 'number' && latestKnownVer > 0
              ? { workspaceVersion: latestKnownVer }
              : {}),
            settings: {
              ...workspaceForSync.tenant.settings,
              syncPolicy: {
                ...normalizeWorkspaceSyncPolicy(workspaceForSync.tenant.settings?.syncPolicy),
                lastAutoBackupAt: backupStampIso,
              },
            },
          },
        };
        const ok = await syncWorkspaceToServer(token, wsWithBackupStamp, {
          forceImmediate: true,
          preferLocalOnConflict: true,
          backupStampIso,
        });
        if (ok) {
          snapSyncedCount += 1;
          syncedTenantIds.push(workspaceForSync.tenant.id);
          setWorkspaces((prev) =>
            prev.map((w) => {
              if (w.tenant.id !== workspaceForSync.tenant.id) return w;
              const updatedMediaWs = replaceWorkspaceMediaUrls(w, mediaFlush.replacements).workspace;
              return {
                ...updatedMediaWs,
                tenant: {
                  ...updatedMediaWs.tenant,
                  settings: {
                    ...updatedMediaWs.tenant.settings,
                    syncPolicy: {
                      ...normalizeWorkspaceSyncPolicy(updatedMediaWs.tenant.settings?.syncPolicy),
                      lastAutoBackupAt: backupStampIso,
                    },
                  },
                },
              };
            })
          );
        } else {
          snapLastError = `Sebagian data lokal (${snap.workspace.tenant.name}) belum tersinkron. Klik coba lagi.`;
        }
      }

      // Also request durable browser/PWA storage so IndexedDB is protected from OS eviction
      void requestPersistentBrowserStorage();

      const remainingTxs = await listOfflineTransactionRecords({
        statuses: ['PENDING', 'FAILED'],
      });
      const remainingSnaps = await listPendingWorkspaceSnapshots();
      const remainingContrib = await listPendingMasterContributions();
      const remainingMedia = await listPendingMediaUploads();
      const remainingCount = Math.max(
        remainingTxs.length,
        remainingSnaps.length,
        remainingContrib.length,
        remainingMedia.length
      );
      const totalSynced = Math.max(
        txSyncedCount,
        snapSyncedCount,
        contribRes.flushedCount
      );

      if (remainingCount === 0 && totalSynced > 0) {
        completeBackupLogEntry({
          tenantId: logTenantId,
          entryId: activeLogEntry.id,
          status: 'SUCCESS',
          itemCount: totalSynced,
          note:
            trigger === 'LOGIN_CATCHUP'
              ? `${totalSynced} data hari sebelumnya berhasil dibackup`
              : `${totalSynced} data berhasil dibackup ke cloud`,
        });
        publishOfflineSyncStatus({
          state: 'SYNCED',
          pendingCount: 0,
          syncedCount: totalSynced,
          lastError: null,
        });
        window.setTimeout(() => {
          publishOfflineSyncStatus({
            state: 'IDLE',
            syncedCount: 0,
            pendingCount: 0,
            lastError: null,
          });
        }, 6500);
      } else if (remainingCount > 0) {
        const failMsg =
          txLastError || snapLastError || 'Gagal menyinkronkan data offline ke server.';
        completeBackupLogEntry({
          tenantId: logTenantId,
          entryId: activeLogEntry.id,
          status: 'FAILED',
          itemCount: totalSynced,
          errorMessage: failMsg,
        });
        publishOfflineSyncStatus({
          state: 'ERROR',
          pendingCount: remainingCount,
          syncedCount: totalSynced,
          lastError: failMsg,
        });
      } else {
        completeBackupLogEntry({
          tenantId: logTenantId,
          entryId: activeLogEntry.id,
          status: 'SUCCESS',
          itemCount: totalSynced,
          note: 'Tidak ada perubahan baru yang perlu dikirim',
        });
        publishOfflineSyncStatus({
          state: 'IDLE',
          pendingCount: 0,
          syncedCount: 0,
          lastError: null,
        });
      }
      return { syncedTenantIds };
    },
    [activeTenantId, session.role, session.token, syncWorkspaceToServer, workspaces]
  );

  // Also check pending master contributions inside replay guard
  const masterBundleFetchedForTokenRef = useRef<string | null>(null);
  const masterBundleInFlightTokenRef = useRef<string | null>(null);
  const [onlineRetryTick, setOnlineRetryTick] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setOnlineRetryTick((t) => t + 1);
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  useEffect(() => {
    if (!session.token || session.role === 'GUEST') {
      masterBundleFetchedForTokenRef.current = null;
      masterBundleInFlightTokenRef.current = null;
      return;
    }
    const currentWs = workspaces.find((w) => w.tenant.id === activeTenantId) ?? workspaces[0];
    const policy = normalizeWorkspaceSyncPolicy(currentWs?.tenant.settings?.syncPolicy);
    if (!policy.syncMasterCatalogOnLogin) return;
    if (masterBundleFetchedForTokenRef.current === session.token) return;
    if (masterBundleInFlightTokenRef.current === session.token) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const activeToken = session.token;
    masterBundleInFlightTokenRef.current = activeToken;
    void syncLocalMasterCatalogBundleIfNeeded({ authToken: activeToken })
      .then((res) => {
        if (res.ok) {
          masterBundleFetchedForTokenRef.current = activeToken;
        }
        if (res.ok && res.revision && !res.upToDate && currentWs) {
          setWorkspaces((prev) =>
            prev.map((w) =>
              w.tenant.id === currentWs.tenant.id
                ? {
                    ...w,
                    tenant: {
                      ...w.tenant,
                      settings: {
                        ...w.tenant.settings,
                        syncPolicy: {
                          ...normalizeWorkspaceSyncPolicy(w.tenant.settings?.syncPolicy),
                          lastMasterCatalogRevision: res.revision,
                          lastMasterCatalogSyncAt: new Date().toISOString(),
                        },
                      },
                    },
                  }
                : w
            )
          );
        }
      })
      .finally(() => {
        if (masterBundleInFlightTokenRef.current === activeToken) {
          masterBundleInFlightTokenRef.current = null;
        }
      });
  }, [activeTenantId, onlineRetryTick, session.role, session.token, workspaces]);

  const activeSyncPolicyForEffect = useMemo(() => {
    const ws = workspaces.find((w) => w.tenant.id === activeTenantId) ?? workspaces[0];
    return normalizeWorkspaceSyncPolicy(ws?.tenant.settings?.syncPolicy);
  }, [activeTenantId, workspaces]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(ACTIVE_SYNC_MODE_STORAGE_KEY, activeSyncPolicyForEffect.mode);
    } catch {
      // ignore storage errors
    }
  }, [activeSyncPolicyForEffect.mode]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const isDailyMode = activeSyncPolicyForEffect.mode === 'DAILY_SCHEDULED';

    const handleManualSync = () => {
      void replayPendingOfflineSnapshots({ forceIgnoreBackoff: true, trigger: 'MANUAL' });
    };
    window.addEventListener('kasirakun-trigger-offline-sync', handleManualSync);

    if (isDailyMode) {
      // Local-First Daily Backup Mode (Web, PWA, Android APK/AAB):
      // ZERO network traffic until the local clock confirms backup is due or a missed backup needs catch-up.
      // Evaluates on mount, Android foreground/resume, reconnect, and 60s local clock tick so Android Doze
      // never causes missed overnight backups.
      let dailyCheckInFlight = false;
      const checkDailyBackupIfDue = async () => {
        if (dailyCheckInFlight || !navigator.onLine) return;
        dailyCheckInFlight = true;
        try {
          const [txs, snaps, contribs] = await Promise.all([
            listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED'] }),
            listPendingWorkspaceSnapshots(),
            listPendingMasterContributions(),
          ]);
          const hasPending = txs.length > 0 || snaps.length > 0 || contribs.length > 0;
          if (!hasPending) return;

          const pendingDates: number[] = [];
          for (const tx of txs) {
            const ms = Date.parse(tx.createdAt);
            if (Number.isFinite(ms)) pendingDates.push(ms);
          }
          for (const sn of snaps) {
            const ms = Date.parse(sn.savedAt);
            if (Number.isFinite(ms)) pendingDates.push(ms);
          }
          for (const ct of contribs) {
            const ms = Date.parse(ct.queuedAt);
            if (Number.isFinite(ms)) pendingDates.push(ms);
          }
          const oldestPendingAt =
            pendingDates.length > 0 ? new Date(Math.min(...pendingDates)).toISOString() : null;

          const nowDate = new Date();
          if (
            shouldRunDailyBackupNow({
              policy: activeSyncPolicyForEffect,
              now: nowDate,
              hasPendingChanges: hasPending,
              jitterSeconds: computeTenantBackupJitterSeconds(activeTenantId),
              oldestPendingAt,
            })
          ) {
            // Distinguish scheduled nightly run vs next-day login catch-up (>20m past scheduled slot)
            const { mostRecentSlotMs } = resolveBackupSlotBoundsMs(activeSyncPolicyForEffect, nowDate);
            const isCatchUp = nowDate.getTime() - mostRecentSlotMs > 20 * 60_000;
            await replayPendingOfflineSnapshots({
              forceIgnoreBackoff: true,
              trigger: isCatchUp ? 'LOGIN_CATCHUP' : 'SCHEDULED',
            });
          }
        } finally {
          dailyCheckInFlight = false;
        }
      };

      // Check immediately on mount / wake (local clock only — 0 network calls unless due)
      void checkDailyBackupIfDue();

      // Register PWA Background Sync tag when supported so missed midnight backups
      // can also be nudged as soon as connectivity returns in the background.
      if (
        typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator &&
        navigator.serviceWorker?.ready
      ) {
        void navigator.serviceWorker.ready
          .then((reg) => {
            const syncMgr = (reg as unknown as { sync?: { register?: (tag: string) => Promise<void> } }).sync;
            return syncMgr?.register?.('kasirakun-daily-backup');
          })
          .catch(() => {
            // Background Sync API not supported in this browser; fallback listeners handle catch-up
          });
      }

      const handleDailyOnline = () => {
        void checkDailyBackupIfDue();
      };
      const handleDailyVisibility = () => {
        if (document.visibilityState === 'visible') {
          void checkDailyBackupIfDue();
        }
      };
      const handleDailyFocus = () => {
        void checkDailyBackupIfDue();
      };
      window.addEventListener('online', handleDailyOnline);
      window.addEventListener('focus', handleDailyFocus);
      document.addEventListener('visibilitychange', handleDailyVisibility);

      // Native Capacitor Android/iOS resume hook (fires reliably after Doze / backgrounding)
      let capAppListenerHandle: { remove?: () => Promise<void> | void } | null = null;
      const capAppPlugin = (
        window as unknown as {
          Capacitor?: {
            Plugins?: {
              App?: {
                addListener?: (
                  eventName: string,
                  cb: (state: { isActive?: boolean }) => void
                ) => Promise<{ remove?: () => Promise<void> | void }> | { remove?: () => void };
              };
            };
          };
        }
      ).Capacitor?.Plugins?.App;
      if (capAppPlugin?.addListener) {
        try {
          const maybeHandle = capAppPlugin.addListener('appStateChange', (state) => {
            if (state?.isActive) {
              void checkDailyBackupIfDue();
            }
          });
          if (maybeHandle && typeof (maybeHandle as Promise<unknown>).then === 'function') {
            void (maybeHandle as Promise<{ remove?: () => Promise<void> | void }>).then((h) => {
              capAppListenerHandle = h;
            });
          } else {
            capAppListenerHandle = maybeHandle as { remove?: () => void };
          }
        } catch {
          // ignore if plugin unavailable
        }
      }

      const dailyIntervalId = window.setInterval(() => {
        void checkDailyBackupIfDue();
      }, 60_000);

      return () => {
        window.removeEventListener('kasirakun-trigger-offline-sync', handleManualSync);
        window.removeEventListener('online', handleDailyOnline);
        window.removeEventListener('focus', handleDailyFocus);
        document.removeEventListener('visibilitychange', handleDailyVisibility);
        window.clearInterval(dailyIntervalId);
        try {
          void capAppListenerHandle?.remove?.();
        } catch {
          // ignore
        }
      };
    }

    const handleAutoSync = () => {
      void replayPendingOfflineSnapshots({ forceIgnoreBackoff: false });
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void replayPendingOfflineSnapshots({ forceIgnoreBackoff: false });
      }
    };

    if (navigator.onLine) {
      void replayPendingOfflineSnapshots({ forceIgnoreBackoff: false });
    }

    window.addEventListener('online', handleAutoSync);
    document.addEventListener('visibilitychange', handleVisibility);

    // Real-time mode: periodic stability retry every 15s when online with pending IndexedDB queue
    const intervalId = window.setInterval(() => {
      if (navigator.onLine) {
        void replayPendingOfflineSnapshots({ forceIgnoreBackoff: false });
      }
    }, 15_000);

    return () => {
      window.removeEventListener('online', handleAutoSync);
      window.removeEventListener('kasirakun-trigger-offline-sync', handleManualSync);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [activeSyncPolicyForEffect, activeTenantId, replayPendingOfflineSnapshots]);

  const syncCustomerToServer = useCallback(
    async (token: string | undefined, cust: ManagedCustomerAccount) => {
      if (!token) return;
      try {
        await fetch(`/api/db/customers/${encodeURIComponent(cust.id)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ customer: cust }),
        });
      } catch {
        // non-blocking
      }
    },
    []
  );

  const [activeBranchId, setActiveBranchId] = useState<string>('ALL');
  const [systemDemoConfig, setSystemDemoConfig] = useState<SystemDemoConfig>(DEFAULT_SYSTEM_DEMO_CONFIG);
  const [demoRequests, setDemoRequests] = useState<DemoAppointmentRequest[]>(INITIAL_DEMO_APPOINTMENTS);
  const [frozenAddOnCodes, setFrozenAddOnCodes] = useState<AddOnModuleCode[]>([
    ...DEFAULT_FROZEN_ADDON_CODES,
  ]);

  // Load public demo configuration & global frozen module visibility from backend on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [demoRes, modRes] = await Promise.all([
          fetch('/api/demo-config').catch(() => null),
          fetch('/api/platform/modules').catch(() => null),
        ]);
        if (demoRes?.ok && !cancelled) {
          const data = (await demoRes.json()) as { config?: SystemDemoConfig };
          if (data.config && !cancelled) {
            setSystemDemoConfig(data.config);
          }
        }
        if (modRes?.ok && !cancelled) {
          const modData = (await modRes.json()) as { frozenAddOnCodes?: unknown };
          if (Array.isArray(modData.frozenAddOnCodes) && !cancelled) {
            setFrozenAddOnCodes(normalizeFrozenAddOnCodes(modData.frozenAddOnCodes, false));
          }
        }
      } catch {
        // fallback to defaults
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load demo appointment requests when authenticated as MASTER_ADMIN
  useEffect(() => {
    if (session.role !== 'MASTER_ADMIN' || !session.token) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/demo-requests', {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { requests?: DemoAppointmentRequest[] };
        if (Array.isArray(data.requests) && !cancelled) {
          setDemoRequests(data.requests);
        }
      } catch {
        // keep defaults
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session.role, session.token]);

  const refreshMasterBootstrap = useCallback(async () => {
    if (!session.token || session.role !== 'MASTER_ADMIN') return;
    try {
      const res = await fetch('/api/db/bootstrap', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        customers?: ManagedCustomerAccount[];
        workspaces?: TenantWorkspaceData[];
      };
      if (Array.isArray(data.customers)) {
        setCustomers(data.customers);
      }
      if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
        const upgraded = normalizeAndUpgradeWorkspaces(data.workspaces);
        rememberServerWorkspaces(upgraded);
        setWorkspaces(upgraded);
        setActiveTenantId((prevId) =>
          upgraded.some((w) => w.tenant.id === prevId)
            ? prevId
            : upgraded[0].tenant.id
        );
      }
    } catch {
      // ignore transient errors
    }
  }, [session.role, session.token]);

  const hydrateFromBetterAuthSession = useCallback(async (handoffCode?: string): Promise<{
    ok: boolean;
    needsOnboarding?: boolean;
    needsDemoSetup?: boolean;
    trialExpired?: boolean;
    expiresAt?: string;
    defaultRoute?: string;
    error?: string;
  }> => {
    setBetterAuthError(null);
    const exchanged = await exchangeBetterAuthSession(handoffCode);
    if (!exchanged.authenticated) {
      if (exchanged.error) {
        setBetterAuthError(exchanged.error);
      }
      return {
        ok: false,
        trialExpired: exchanged.trialExpired,
        expiresAt: exchanged.expiresAt,
        error: exchanged.error,
      };
    }

    if (exchanged.needsOnboarding) {
      setOauthPendingUser({
        email: exchanged.profile.email,
        fullName: exchanged.profile.fullName,
        image: exchanged.profile.image,
      });
      return {
        ok: true,
        needsOnboarding: true,
        defaultRoute: '/onboarding?mode=real&source=oauth',
      };
    }

    setOauthPendingUser(null);
    justLoggedOutRef.current = false;

    if (exchanged.role === 'MASTER_ADMIN') {
      const custs = exchanged.customers as ManagedCustomerAccount[];
      const wss = exchanged.workspaces as TenantWorkspaceData[];
      if (Array.isArray(custs)) setCustomers(custs);
      if (Array.isArray(wss) && wss.length > 0) {
        const upgraded = normalizeAndUpgradeWorkspaces(wss);
        rememberServerWorkspaces(upgraded);
        setWorkspaces(upgraded);
        setActiveTenantId(upgraded[0].tenant.id);
      }
      setSession({
        role: 'MASTER_ADMIN',
        accountScope: 'REAL',
        username: exchanged.username,
        email: exchanged.email,
        fullName: exchanged.fullName,
        phone: exchanged.phone,
        idleTimeoutMinutes: exchanged.idleTimeoutMinutes ?? 30,
        token: exchanged.token,
        authProvider: exchanged.authProvider ?? 'BETTER_AUTH_EMAIL',
      });
      setSyncStatus('synced');
      return { ok: true, defaultRoute: '/master' };
    }

    if (exchanged.role === 'CUSTOMER') {
      const cust = exchanged.customer as ManagedCustomerAccount;
      const wss = exchanged.workspaces as TenantWorkspaceData[];
      setCustomers([cust]);
      if (Array.isArray(wss) && wss.length > 0) {
        const upgraded = normalizeAndUpgradeWorkspaces(wss);
        rememberServerWorkspaces(upgraded);
        setWorkspaces(upgraded);
        setActiveTenantId(cust.primaryTenantId || upgraded[0].tenant.id);
      }
      setSession({
        role: 'CUSTOMER',
        accountScope: exchanged.accountScope,
        username: cust.username,
        email: cust.email,
        fullName: cust.fullName,
        phone: cust.phone,
        customerId: cust.id,
        idleTimeoutMinutes: exchanged.idleTimeoutMinutes ?? cust.idleTimeoutMinutes ?? 0,
        token: exchanged.token,
        authProvider: exchanged.authProvider ?? 'BETTER_AUTH_EMAIL',
      });
      setSyncStatus('synced');
      if (exchanged.needsDemoSetup) {
        return { ok: true, needsDemoSetup: true, defaultRoute: '/demo' };
      }
      return { ok: true, defaultRoute: '/dashboard' };
    }

    if (exchanged.role === 'STAFF') {
      const staff = exchanged.staff as StaffAccount;
      const ownerAccount = exchanged.ownerAccount as ManagedCustomerAccount | null;
      const wss = exchanged.workspaces as TenantWorkspaceData[];
      if (Array.isArray(wss) && wss.length > 0) {
        const staffWs = upgradeWorkspaceRetailPresetsIfNeeded(wss[0]);
        rememberServerWorkspaces([staffWs]);
        setCustomers(ownerAccount ? [ownerAccount] : []);
        setWorkspaces([staffWs]);
        setActiveTenantId(staffWs.tenant.id);
        const nextSession: AppSession = {
          role: 'STAFF',
          accountScope: exchanged.accountScope,
          username: staff.username,
          email: staff.email,
          fullName: staff.fullName,
          phone: staff.phone,
          staffId: staff.id,
          staffTenantId: staffWs.tenant.id,
          staffRoleTitle: staff.roleTitle,
          staffPermissions: staff.permissions,
          idleTimeoutMinutes: exchanged.idleTimeoutMinutes ?? staff.idleTimeoutMinutes ?? 0,
          token: exchanged.token,
          authProvider: exchanged.authProvider ?? 'BETTER_AUTH_EMAIL',
        };
        setSession(nextSession);
        setSyncStatus('synced');
        return { ok: true, defaultRoute: getDefaultHomeRouteForSession(nextSession) };
      }
    }

    return { ok: false };
  }, []);

  // Clear justLoggedOut guard once user actively authenticates again
  useEffect(() => {
    if (session.role !== 'GUEST') {
      justLoggedOutRef.current = false;
    }
  }, [session.role]);

  // ONLY exchange a Better Auth cookie session automatically when explicitly returning from a Google OAuth redirect (?oauth_callback=1).
  // Never auto-revive stale Better Auth cookies on normal /login, /, or post-logout reloads (prevents simulation logout jumping back into Master Admin).
  useEffect(() => {
    if (session.role !== 'GUEST' || justLoggedOutRef.current) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('oauth_callback') !== '1') return;

    let cancelled = false;
    void hydrateFromBetterAuthSession().then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        // Strip oauth_callback=1 so the login form renders cleanly without re-triggering
        window.history.replaceState({}, '', '/login');
        if (!res.error) {
          setBetterAuthError('Sesi Google tidak ditemukan atau sudah berakhir. Silakan coba masuk lagi.');
        }
        return;
      }
      if (res.needsOnboarding) {
        navigate('/onboarding?mode=real&source=oauth', { replace: true });
      } else if (res.defaultRoute) {
        navigate(res.defaultRoute, { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [session.role, hydrateFromBetterAuthSession, navigate]);

  // Hydrate authenticated session from real backend partitioned database on page load/reload
  useEffect(() => {
    if (session.role === 'GUEST' || !session.token) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/db/bootstrap', {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          idleTimeoutMinutes?: number;
          customers?: ManagedCustomerAccount[];
          workspaces?: TenantWorkspaceData[];
        };
        if (cancelled) return;
        if (typeof data.idleTimeoutMinutes === 'number') {
          setSession((prev) =>
            prev.idleTimeoutMinutes === data.idleTimeoutMinutes
              ? prev
              : { ...prev, idleTimeoutMinutes: data.idleTimeoutMinutes }
          );
        }
        if (Array.isArray(data.customers) && data.customers.length > 0) {
          setCustomers(data.customers);
        }
        if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
          const upgradedServerWorkspaces = normalizeAndUpgradeWorkspaces(data.workspaces);
          rememberServerWorkspaces(upgradedServerWorkspaces);
          const [pendingSnapshots, pendingTxs, pendingContribs] = await Promise.all([
            listPendingWorkspaceSnapshots(),
            listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED'] }),
            listPendingMasterContributions(),
          ]);
          const mergedWorkspaces = normalizeAndUpgradeWorkspaces(
            mergeServerWorkspacesWithPendingSnapshots(data.workspaces, pendingSnapshots)
          );
          if (cancelled) return;
          setWorkspaces(mergedWorkspaces);
          setActiveTenantId((prevId) =>
            mergedWorkspaces.some((w) => w.tenant.id === prevId)
              ? prevId
              : mergedWorkspaces[0].tenant.id
          );
          const hasAnyPending =
            pendingSnapshots.length > 0 || pendingTxs.length > 0 || pendingContribs.length > 0;
          const allPendingTimestamps: number[] = [];
          for (const s of pendingSnapshots) {
            const ms = Date.parse(s.savedAt);
            if (Number.isFinite(ms)) allPendingTimestamps.push(ms);
          }
          for (const tx of pendingTxs) {
            const ms = Date.parse(tx.createdAt);
            if (Number.isFinite(ms)) allPendingTimestamps.push(ms);
          }
          for (const ct of pendingContribs) {
            const ms = Date.parse(ct.queuedAt);
            if (Number.isFinite(ms)) allPendingTimestamps.push(ms);
          }
          const oldestPendingAt =
            allPendingTimestamps.length > 0
              ? new Date(Math.min(...allPendingTimestamps)).toISOString()
              : null;
          const shouldAutoReplay =
            hasAnyPending &&
            mergedWorkspaces.some((ws) => {
              const policy = normalizeWorkspaceSyncPolicy(ws.tenant.settings?.syncPolicy);
              return (
                policy.mode === 'REALTIME' ||
                shouldRunDailyBackupNow({
                  policy,
                  now: new Date(),
                  hasPendingChanges: hasAnyPending,
                  oldestPendingAt,
                })
              );
            });
          if (hasAnyPending && navigator.onLine && shouldAutoReplay) {
            // Missed 00:00 WITA backup while offline -> immediately catch up on login!
            void replayPendingOfflineSnapshots({ forceIgnoreBackoff: true });
          } else if (hasAnyPending) {
            setSyncStatus('local');
          } else {
            setSyncStatus('synced');
          }
        }
      } catch {
        // Offline reload: hydrate any locally saved IndexedDB workspace snapshots so sales survive browser refresh
        const pendingSnapshots = await listPendingWorkspaceSnapshots();
        if (!cancelled && pendingSnapshots.length > 0) {
          setWorkspaces((prev) => mergeServerWorkspacesWithPendingSnapshots(prev, pendingSnapshots));
          setSyncStatus('local');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session.role, session.token]);

  const localDeviceId = useMemo(() => getOrCreateLocalDeviceId(), []);
  const [sseConnected, setSseConnected] = useState(false);
  const [sseStatus, setSseStatus] = useState<SseConnectionState>('DISCONNECTED');
  const [sseAblyEnabled, setSseAblyEnabled] = useState(false);
  const [sseUpstashEnabled, setSseUpstashEnabled] = useState(false);
  const [ablySleepingSolo, setAblySleepingSolo] = useState(false);
  const [activeDeviceCount, setActiveDeviceCount] = useState(1);
  const [minDevicesToActivateAbly, setMinDevicesToActivateAbly] = useState(2);
  const [ablySseUrl, setAblySseUrl] = useState<string | null>(null);
  const [lastLiveEventAt, setLastLiveEventAt] = useState<string | null>(null);
  const [pendingRealtimeOutboxCount, setPendingRealtimeOutboxCount] = useState<number>(() =>
    getPendingRealtimeOutboxCount(),
  );
  const lastCatchupSeqRef = useRef<Map<string, number>>(new Map());
  const prevAblyActiveRef = useRef(false);
  const sseConnectedRef = useRef(false);
  sseConnectedRef.current = sseConnected;

  const applyIncomingRealtimeEvent = useCallback(
    (targetTenantId: string, evt: ClientRealtimeEvent<Record<string, unknown>>): boolean => {
      const payload = evt.payload ?? {};
      const evtTenantId =
        typeof payload.tenantId === 'string' && payload.tenantId
          ? payload.tenantId
          : targetTenantId;
      if (evtTenantId !== targetTenantId) return false;

      if (typeof evt.seq === 'number' && evt.seq > 0) {
        const prevSeq = lastCatchupSeqRef.current.get(targetTenantId) ?? 0;
        if (evt.seq > prevSeq) {
          lastCatchupSeqRef.current.set(targetTenantId, evt.seq);
        }
      }

      if (evt.type === 'WORKSPACE_LIVE_DELTA') {
        const delta = payload as unknown as WorkspaceLiveDeltaPayload;
        if (delta.originDeviceId && delta.originDeviceId === localDeviceId) {
          return false;
        }
        let applied = false;
        setWorkspaces((prev) =>
          prev.map((w) => {
            if (w.tenant.id !== targetTenantId) return w;
            const res = applyWorkspaceLiveDelta(w, delta, localDeviceId);
            if (!res.changed) return w;
            applied = true;
            return res.workspace;
          }),
        );
        if (applied) {
          setLastLiveEventAt(evt.emittedAt || new Date().toISOString());
        }
        return applied;
      }

      if (evt.type === 'KITCHEN_TICKET_UPDATE') {
        const orderId = typeof payload.orderId === 'string' ? payload.orderId : '';
        const nextKitchenStatus = payload.kitchenStatus as KitchenStatus | undefined;
        const nextPaymentStatus = payload.paymentStatus as PaymentStatus | undefined;
        if (!orderId) return false;

        let applied = false;
        setWorkspaces((prev) =>
          prev.map((w) => {
            if (w.tenant.id !== targetTenantId) return w;
            let changed = false;
            const nextOrders = w.orders.map((o) => {
              if (o.id !== orderId) return o;
              const updatedKitchen = nextKitchenStatus ?? o.kitchenStatus;
              const updatedPay = nextPaymentStatus ?? o.paymentStatus;
              if (updatedKitchen === o.kitchenStatus && updatedPay === o.paymentStatus) {
                return o;
              }
              changed = true;
              return {
                ...o,
                kitchenStatus: updatedKitchen,
                paymentStatus: updatedPay,
              };
            });
            if (changed) applied = true;
            return changed ? { ...w, orders: nextOrders } : w;
          }),
        );
        if (applied) {
          setLastLiveEventAt(evt.emittedAt || new Date().toISOString());
        }
        return applied;
      }

      if (evt.type === 'ORDER_PAYMENT_UPDATE') {
        const originDev =
          typeof payload.originDeviceId === 'string' ? payload.originDeviceId : '';
        if (originDev && originDev === localDeviceId) {
          return false;
        }
        const incomingOrder =
          payload.order && typeof payload.order === 'object'
            ? (payload.order as Order)
            : null;
        const orderId =
          (typeof payload.orderId === 'string' && payload.orderId) || incomingOrder?.id || '';
        const nextKitchenStatus = payload.kitchenStatus as KitchenStatus | undefined;
        const nextPaymentStatus = payload.paymentStatus as PaymentStatus | undefined;
        if (!orderId && !incomingOrder) return false;

        const printCandidate: {
          value: { order: Order; tenantName: string; paidAt: string } | null;
        } = { value: null };
        const persistOfflineCandidate: {
          value: { tenantId: string; order: Order } | null;
        } = { value: null };
        let applied = false;

        setWorkspaces((prev) =>
          prev.map((w) => {
            if (w.tenant.id !== targetTenantId) return w;
            const existingIdx = w.orders.findIndex((o) => o.id === orderId);
            const isDailySaverOrOffline =
              (typeof navigator !== 'undefined' && !navigator.onLine) ||
              normalizeWorkspaceSyncPolicy(w.tenant.settings?.syncPolicy).mode ===
                'DAILY_SCHEDULED';
            // Only buffer server-originated QR orders locally; peer-device orders are already queued on origin device
            const isServerOriginated = !originDev;

            if (existingIdx === -1 && incomingOrder) {
              applied = true;
              if (
                isServerOriginated &&
                incomingOrder.paymentStatus === 'PAID' &&
                isDailySaverOrOffline
              ) {
                persistOfflineCandidate.value = {
                  tenantId: w.tenant.id,
                  order: incomingOrder,
                };
              }
              if (
                incomingOrder.orderSource === 'QR_SELF_ORDER' &&
                incomingOrder.paymentStatus === 'PAID' &&
                w.tenant.settings.autoPrintQrOrders
              ) {
                printCandidate.value = {
                  order: incomingOrder,
                  tenantName: w.tenant.name,
                  paidAt: incomingOrder.payment?.paidAt || new Date().toISOString(),
                };
              }
              return {
                ...w,
                orders: [incomingOrder, ...w.orders],
              };
            }
            if (existingIdx === -1) return w;

            const current = w.orders[existingIdx];
            const updatedKitchen =
              nextKitchenStatus ?? incomingOrder?.kitchenStatus ?? current.kitchenStatus;
            const updatedPay =
              nextPaymentStatus ?? incomingOrder?.paymentStatus ?? current.paymentStatus;
            if (
              updatedKitchen === current.kitchenStatus &&
              updatedPay === current.paymentStatus
            ) {
              return w;
            }
            applied = true;
            const mergedOrder: Order = {
              ...current,
              ...(incomingOrder ?? {}),
              kitchenStatus: updatedKitchen,
              paymentStatus: updatedPay,
            };
            if (
              isServerOriginated &&
              current.paymentStatus !== 'PAID' &&
              mergedOrder.paymentStatus === 'PAID' &&
              isDailySaverOrOffline
            ) {
              persistOfflineCandidate.value = {
                tenantId: w.tenant.id,
                order: mergedOrder,
              };
            }
            if (
              mergedOrder.orderSource === 'QR_SELF_ORDER' &&
              current.paymentStatus !== 'PAID' &&
              mergedOrder.paymentStatus === 'PAID' &&
              w.tenant.settings.autoPrintQrOrders
            ) {
              printCandidate.value = {
                order: mergedOrder,
                tenantName: w.tenant.name,
                paidAt: mergedOrder.payment?.paidAt || new Date().toISOString(),
              };
            }
            const nextOrders = [...w.orders];
            nextOrders[existingIdx] = mergedOrder;
            return { ...w, orders: nextOrders };
          }),
        );

        if (applied) {
          setLastLiveEventAt(evt.emittedAt || new Date().toISOString());
        }

        if (persistOfflineCandidate.value) {
          const { tenantId: offTenantId, order: offOrder } = persistOfflineCandidate.value;
          const src = offOrder.orderSource === 'QR_SELF_ORDER' ? 'QR_SELF_ORDER' : 'POS_CASHIER';
          enqueueOfflineTransaction({
            source: src,
            tenantId: offTenantId,
            orderNumber: offOrder.orderNumber,
            summary: `Meja ${offOrder.tableNumber || '-'} · ${offOrder.customerName}`,
            grandTotal: offOrder.grandTotal,
          });
          void saveOfflineTransactionRecord(
            buildIndexedDbOfflineTransaction({
              tenantId: offTenantId,
              source: src,
              order: offOrder,
              inventoryMovements: [],
              journalEntries: [],
            }),
          );
        }

        if (printCandidate.value) {
          const printItem = printCandidate.value;
          setAutoPrintQueue((q) =>
            q.some((item) => item.id === `ap-${printItem.order.id}`)
              ? q
              : [
                  {
                    id: `ap-${printItem.order.id}`,
                    order: printItem.order,
                    tenantName: printItem.tenantName,
                    receivedAt: printItem.paidAt,
                  },
                  ...q,
                ],
          );
        }
        return applied;
      }

      if (evt.type === 'STOREFRONT_BOOKING_UPDATE') {
        const incomingBooking =
          payload.booking && typeof payload.booking === 'object'
            ? (payload.booking as import('../types/domain').PublicStorefrontBookingRecord)
            : null;
        if (!incomingBooking?.id) return false;

        setWorkspaces((prev) =>
          prev.map((w) => {
            if (w.tenant.id !== targetTenantId) return w;
            const merged = mergeStorefrontBookingLists({
              tenantId: w.tenant.id,
              lists: [[incomingBooking], w.publicBookings],
              maxItems: 300,
            });
            return { ...w, publicBookings: merged };
          }),
        );
        setLastLiveEventAt(evt.emittedAt || new Date().toISOString());
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('kasirakun-storefront-booking-update', {
              detail: {
                tenantId: targetTenantId,
                action: typeof payload.action === 'string' ? payload.action : 'CREATED',
                booking: incomingBooking,
              },
            }),
          );
        }
        return true;
      }

      if (evt.type === 'STOREFRONT_STOCK_UPDATE') {
        const updatedStocks =
          payload.updatedStocks && typeof payload.updatedStocks === 'object'
            ? (payload.updatedStocks as Record<string, number>)
            : null;
        if (!updatedStocks || Object.keys(updatedStocks).length === 0) return false;

        setWorkspaces((prev) =>
          prev.map((w) => {
            if (w.tenant.id !== targetTenantId) return w;
            return {
              ...w,
              products: (w.products ?? []).map((p) => {
                const nextRaw = updatedStocks[p.id];
                if (typeof nextRaw !== 'number' || !Number.isFinite(nextRaw)) return p;
                const nextQty = Math.max(0, Math.floor(nextRaw));
                return {
                  ...p,
                  stockQty: nextQty.toFixed(4),
                  isAvailable: nextQty > 0,
                };
              }),
            };
          }),
        );
        setLastLiveEventAt(evt.emittedAt || new Date().toISOString());
        return true;
      }

      return false;
    },
    [localDeviceId],
  );

  const pullDailyCatchupForTenant = useCallback(
    async (targetTenantId: string, token: string): Promise<{ ok: boolean; appliedCount: number }> => {
      if (!targetTenantId || !token) return { ok: false, appliedCount: 0 };
      const sinceSeq = lastCatchupSeqRef.current.get(targetTenantId) ?? 0;
      const res = await fetchDailyRealtimeCatchup<Record<string, unknown>>({
        tenantId: targetTenantId,
        authToken: token,
        sinceSeq,
      });
      if (!res.ok) return { ok: false, appliedCount: 0 };
      if (res.ablyEnabled) {
        setSseAblyEnabled(true);
      }
      if (res.upstashEnabled) {
        setSseUpstashEnabled(true);
      }
      let appliedCount = 0;
      for (const evt of res.events) {
        if (applyIncomingRealtimeEvent(targetTenantId, evt)) {
          appliedCount += 1;
        }
      }
      if (res.latestSeq > sinceSeq) {
        lastCatchupSeqRef.current.set(targetTenantId, res.latestSeq);
      }
      if (appliedCount > 0) {
        setLastLiveEventAt(new Date().toISOString());
      }
      return { ok: true, appliedCount };
    },
    [applyIncomingRealtimeEvent],
  );

  const refreshLiveCatchupNow = useCallback(async () => {
    if (!activeTenantId || !session.token) {
      return { ok: false, appliedCount: 0, flushedCount: 0 };
    }
    const flushRes = await flushRealtimeOutbox({
      authToken: session.token,
      tenantId: activeTenantId,
    });
    const pullRes = await pullDailyCatchupForTenant(activeTenantId, session.token);
    return {
      ok: pullRes.ok || flushRes.sentCount > 0,
      appliedCount: pullRes.appliedCount,
      flushedCount: flushRes.sentCount,
    };
  }, [activeTenantId, pullDailyCatchupForTenant, session.token]);

  // Persistent Realtime Outbox observer & automatic FIFO retry (survives tab close, PWA restart, and Android APK/AAB kill)
  useEffect(() => {
    const syncCount = () => {
      setPendingRealtimeOutboxCount(getPendingRealtimeOutboxCount(activeTenantId));
    };
    syncCount();
    const unsubOutbox = subscribeRealtimeOutbox(syncCount);

    if (session.role === 'GUEST' || !session.token || !activeTenantId) {
      return () => {
        unsubOutbox();
      };
    }

    const token = session.token;
    const tenantId = activeTenantId;
    const tryFlush = () => {
      if (getPendingRealtimeOutboxCount(tenantId) > 0) {
        void flushRealtimeOutbox({ authToken: token, tenantId });
      }
    };

    // 1. Immediate flush on app startup / tab reopen / login restore
    tryFlush();

    // 2. Periodic safety retry every 20s while online and queue is non-empty
    const retryTimer = window.setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        tryFlush();
      }
    }, 20_000);

    // 3. Flush on online & foreground resume (Web/PWA + Capacitor Android APK/AAB)
    const onOnline = () => tryFlush();
    const onVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        tryFlush();
      }
    };
    window.addEventListener('online', onOnline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisible);
    }

    let capRemove: (() => void) | null = null;
    try {
      const cap = (
        window as unknown as {
          Capacitor?: {
            Plugins?: {
              App?: {
                addListener?: (
                  evt: 'appStateChange',
                  cb: (st: { isActive?: boolean }) => void,
                ) => Promise<{ remove?: () => void }> | { remove?: () => void };
              };
            };
          };
        }
      ).Capacitor;
      const addListener = cap?.Plugins?.App?.addListener;
      if (typeof addListener === 'function') {
        Promise.resolve(
          addListener('appStateChange', (st) => {
            if (st?.isActive) tryFlush();
          }),
        )
          .then((handle) => {
            if (handle && typeof handle.remove === 'function') {
              capRemove = () => handle.remove?.();
            }
          })
          .catch(() => {});
      }
    } catch {
      // ignore outside Capacitor native shell
    }

    return () => {
      unsubOutbox();
      window.clearInterval(retryTimer);
      window.removeEventListener('online', onOnline);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisible);
      }
      capRemove?.();
    };
  }, [activeTenantId, session.role, session.token]);

  // Lightweight multi-device presence heartbeat & smart 2-device Ably activation gate (0 Neon queries)
  useEffect(() => {
    if (session.role === 'GUEST' || !session.token || !activeTenantId) {
      setAblySleepingSolo(false);
      setAblySseUrl(null);
      setActiveDeviceCount(1);
      prevAblyActiveRef.current = false;
      return undefined;
    }
    const targetTenantId = activeTenantId;
    const token = session.token;
    if (session.role !== 'MASTER_ADMIN') {
      try {
        const rawPayload = token.split('.')[0];
        if (rawPayload) {
          const base64 = rawPayload.replace(/-/g, '+').replace(/_/g, '/');
          const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
          const decoded = JSON.parse(atob(padded)) as { allowedTenantIds?: string[] };
          if (
            Array.isArray(decoded.allowedTenantIds) &&
            decoded.allowedTenantIds.length > 0 &&
            !decoded.allowedTenantIds.includes(targetTenantId)
          ) {
            return undefined;
          }
        }
      } catch {
        // non-blocking
      }
    }

    let cancelled = false;
    const tenantName =
      workspaces.find((w) => w.tenant.id === targetTenantId)?.tenant.name || targetTenantId;
    const syncMode =
      workspaces.find((w) => w.tenant.id === targetTenantId)?.tenant.settings?.syncPolicy?.mode ||
      'DAILY_SCHEDULED';
    const deviceLabel =
      typeof navigator !== 'undefined' && /android|iphone|ipad|mobile/i.test(navigator.userAgent)
        ? `HP ${session.fullName || 'Kasir'}`
        : `Perangkat ${session.fullName || 'Kasir'}`;

    const runHeartbeat = async () => {
      if (cancelled) return;
      const res = await sendRealtimePresenceHeartbeat({
        tenantId: targetTenantId,
        tenantName,
        deviceId: localDeviceId,
        deviceLabel,
        page: typeof window !== 'undefined' ? window.location.pathname : '/dashboard',
        syncMode,
        ablyAttached: sseConnectedRef.current,
        action: 'heartbeat',
        authToken: token,
      });
      if (cancelled || !res) return;
      setActiveDeviceCount(Math.max(1, res.activeDeviceCount));
      setMinDevicesToActivateAbly(Math.max(1, res.minDevicesToActivate));
      setSseAblyEnabled(Boolean(res.ablyConfigured));

      const isSleepingSolo =
        Boolean(res.ablyConfigured) &&
        !res.ablyEnabledForTenant &&
        res.reason === 'SINGLE_DEVICE_LOCAL_ONLY';
      setAblySleepingSolo(isSleepingSolo);

      if (res.ablyEnabledForTenant && res.ablySseUrl) {
        setAblySseUrl((prev) => (prev === res.ablySseUrl ? prev : res.ablySseUrl ?? null));
        if (!prevAblyActiveRef.current) {
          prevAblyActiveRef.current = true;
          void pullDailyCatchupForTenant(targetTenantId, token);
        }
      } else {
        prevAblyActiveRef.current = false;
        setAblySseUrl(null);
      }
    };

    void runHeartbeat();
    const timer = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void runHeartbeat();
      }
    }, 40_000);

    const onFocusOrOnline = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void runHeartbeat();
      }
    };
    const onLeave = () => {
      void sendRealtimePresenceHeartbeat({
        tenantId: targetTenantId,
        deviceId: localDeviceId,
        action: 'leave',
        authToken: token,
      });
    };

    window.addEventListener('online', onFocusOrOnline);
    window.addEventListener('pagehide', onLeave);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onFocusOrOnline);
    }

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('online', onFocusOrOnline);
      window.removeEventListener('pagehide', onLeave);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onFocusOrOnline);
      }
      onLeave();
    };
  }, [
    activeTenantId,
    localDeviceId,
    pullDailyCatchupForTenant,
    session.fullName,
    session.role,
    session.token,
  ]);

  // Zero-DB cross-device Ably Push / SSE + same-device BroadcastChannel + 26h Daily Catch-Up subscription
  useEffect(() => {
    if (session.role === 'GUEST' || !session.token || !activeTenantId) {
      setSseConnected(false);
      setSseStatus('DISCONNECTED');
      return undefined;
    }
    const targetTenantId = activeTenantId;
    const token = session.token;
    // Wait until activeTenantId matches an authorized tenant in the token (avoids transient 403 during bootstrap)
    if (session.role !== 'MASTER_ADMIN') {
      try {
        const rawPayload = token.split('.')[0];
        if (rawPayload) {
          const base64 = rawPayload.replace(/-/g, '+').replace(/_/g, '/');
          const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
          const decoded = JSON.parse(atob(padded)) as { allowedTenantIds?: string[] };
          if (
            Array.isArray(decoded.allowedTenantIds) &&
            decoded.allowedTenantIds.length > 0 &&
            !decoded.allowedTenantIds.includes(targetTenantId)
          ) {
            setSseConnected(false);
            setSseStatus('DISCONNECTED');
            return undefined;
          }
        }
      } catch {
        // non-blocking: server still enforces strict token authorization
      }
    }

    const unsubscribe = subscribeRealtimeChannel<Record<string, unknown>>({
      channel: `tenant:${targetTenantId}`,
      authToken: token,
      ablySseUrl,
      pausedForSingleDevice: ablySleepingSolo,
      onConnectionChange: (nextStatus, meta) => {
        setSseStatus(nextStatus);
        setSseConnected(nextStatus === 'CONNECTED');
        if (meta && typeof meta.ablyEnabled === 'boolean') {
          setSseAblyEnabled(meta.ablyEnabled);
        }
        if (meta && typeof meta.upstashEnabled === 'boolean') {
          setSseUpstashEnabled(meta.upstashEnabled);
        }
        if (nextStatus === 'CONNECTED') {
          void flushRealtimeOutbox({ authToken: token, tenantId: targetTenantId }).then(() =>
            pullDailyCatchupForTenant(targetTenantId, token),
          );
        }
      },
      onEvent: (evt) => {
        applyIncomingRealtimeEvent(targetTenantId, evt);
      },
    });

    const handleResumeCatchup = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void pullDailyCatchupForTenant(targetTenantId, token);
      }
    };
    const handleOnlineCatchup = () => {
      void pullDailyCatchupForTenant(targetTenantId, token);
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleResumeCatchup);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnlineCatchup);
    }

    return () => {
      unsubscribe();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleResumeCatchup);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnlineCatchup);
      }
    };
  }, [
    ablySleepingSolo,
    ablySseUrl,
    activeTenantId,
    applyIncomingRealtimeEvent,
    pullDailyCatchupForTenant,
    session.role,
    session.token,
  ]);

  const loginAsMaster = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/master-login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const rawText = await res.text();
        let data: {
          authenticated?: boolean;
          accountScope?: AccountScope;
          email?: string;
          username?: string;
          fullName?: string;
          phone?: string;
          idleTimeoutMinutes?: number;
          token?: string;
          customers?: ManagedCustomerAccount[];
          workspaces?: TenantWorkspaceData[];
          error?: string;
        } = {};
        try {
          data = rawText ? (JSON.parse(rawText) as typeof data) : {};
        } catch {
          return {
            ok: false,
            error: `Server autentikasi mengembalikan respons tidak valid (HTTP ${res.status}). Pastikan endpoint /api aktif di Vercel.`,
          };
        }
        if (!res.ok || !data.authenticated) {
          return { ok: false, error: data.error || `Login Master Admin gagal (HTTP ${res.status}).` };
        }
        if (Array.isArray(data.customers)) {
          setCustomers(data.customers);
        }
        if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
          const upgraded = normalizeAndUpgradeWorkspaces(data.workspaces);
          setWorkspaces(upgraded);
          setActiveTenantId(upgraded[0].tenant.id);
        }
        justLoggedOutRef.current = false;
        setSession({
          role: 'MASTER_ADMIN',
          accountScope: data.accountScope ?? 'REAL',
          username: data.username,
          email: data.email || email,
          fullName: data.fullName || 'Master Pemilik KasirAkun',
          phone: data.phone,
          idleTimeoutMinutes: data.idleTimeoutMinutes ?? 30,
          token: data.token,
        });
        setSyncStatus('synced');
        navigate('/master', { replace: true });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Gagal menghubungi server autentikasi.' };
      }
    },
    [navigate]
  );

  const loginAsCustomer: AppContextValue['loginAsCustomer'] = useCallback(
    async (email: string, password: string, captcha) => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password,
            ...(captcha?.captchaChallengeToken
              ? { captchaChallengeToken: captcha.captchaChallengeToken }
              : {}),
            ...(captcha?.captchaAnswer ? { captchaAnswer: captcha.captchaAnswer } : {}),
            ...(captcha?.turnstileToken ? { turnstileToken: captcha.turnstileToken } : {}),
            ...(captcha?.humanTicket ? { humanTicket: captcha.humanTicket } : {}),
          }),
        });
        const data = (await res.json()) as {
          authenticated?: boolean;
          role?: 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';
          accountScope?: AccountScope;
          email?: string;
          username?: string;
          fullName?: string;
          phone?: string;
          idleTimeoutMinutes?: number;
          token?: string;
          sessionId?: string;
          realtimeUserChannel?: string;
          customers?: ManagedCustomerAccount[];
          customer?: ManagedCustomerAccount;
          staff?: StaffAccount;
          ownerAccount?: ManagedCustomerAccount | null;
          workspaces?: TenantWorkspaceData[];
          error?: string;
          code?: string;
          conflictToken?: string;
          activeDevice?: { deviceLabel: string; loggedInAt: string; lastSeenAt: string };
          incomingDeviceLabel?: string;
          trialExpired?: boolean;
          expiresAt?: string;
          nextChallenge?: { challengeToken: string; svgDataUrl: string; expiresAt: string };
        };

        if (res.status === 409 && data.code === 'SESSION_CONFLICT' && data.conflictToken && data.activeDevice) {
          return {
            ok: false,
            error: data.error || 'Akun ini sedang aktif di perangkat lain.',
            sessionConflict: {
              conflictToken: data.conflictToken,
              activeDevice: data.activeDevice,
              incomingDeviceLabel: data.incomingDeviceLabel,
            },
          };
        }

        if (!res.ok || !data.authenticated || !data.token) {
          return {
            ok: false,
            error: data.error || 'Username/email atau kata sandi tidak sesuai.',
            trialExpired: data.trialExpired,
            expiresAt: data.expiresAt,
            nextChallenge: data.nextChallenge,
          };
        }

        try {
          window.sessionStorage.setItem('ka_show_app_handoff_prompt', '1');
        } catch {
          // ignore
        }

        if (data.role === 'MASTER_ADMIN') {
          if (Array.isArray(data.customers)) {
            setCustomers(data.customers);
          }
          if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
            const upgraded = normalizeAndUpgradeWorkspaces(data.workspaces);
            setWorkspaces(upgraded);
            setActiveTenantId(upgraded[0].tenant.id);
          }
          justLoggedOutRef.current = false;
          setSession({
            role: 'MASTER_ADMIN',
            accountScope: data.accountScope ?? 'REAL',
            username: data.username,
            email: data.email || email,
            fullName: data.fullName || 'Master Pemilik KasirAkun',
            phone: data.phone,
            idleTimeoutMinutes: data.idleTimeoutMinutes ?? 30,
            sessionId: data.sessionId,
            realtimeUserChannel: data.realtimeUserChannel,
            token: data.token,
          });
          setSyncStatus('synced');
          navigate('/master', { replace: true });
          return { ok: true, role: 'MASTER_ADMIN', defaultRoute: '/master' };
        }

        const isolatedWorkspaces = normalizeAndUpgradeWorkspaces(data.workspaces ?? []);

        if (data.role === 'CUSTOMER' && data.customer) {
          // Strictly isolate in-memory state to ONLY this authenticated user's own customer + workspaces
          setCustomers([data.customer]);
          if (isolatedWorkspaces.length > 0) {
            setWorkspaces(isolatedWorkspaces);
            setActiveTenantId(data.customer.primaryTenantId || isolatedWorkspaces[0].tenant.id);
          }
          justLoggedOutRef.current = false;
          setSession({
            role: 'CUSTOMER',
            accountScope: data.accountScope ?? data.customer.accountScope ?? 'REAL',
            username: data.customer.username,
            email: data.customer.email,
            fullName: data.customer.fullName,
            phone: data.customer.phone,
            customerId: data.customer.id,
            idleTimeoutMinutes: data.idleTimeoutMinutes ?? data.customer.idleTimeoutMinutes ?? 0,
            sessionId: data.sessionId,
            realtimeUserChannel: data.realtimeUserChannel,
            token: data.token,
          });
          setSyncStatus('synced');
          navigate('/dashboard', { replace: true });
          return { ok: true, role: 'CUSTOMER', customer: data.customer, defaultRoute: '/dashboard' };
        }

        if (data.role === 'STAFF' && data.staff && isolatedWorkspaces.length > 0) {
          const staffWs = isolatedWorkspaces[0];
          const loginLog: ActivityLogEntry = {
            id: `act-login-${Date.now()}`,
            tenantId: staffWs.tenant.id,
            actorName: data.staff.fullName,
            actorEmail: data.staff.email,
            actorRole: 'STAFF',
            actionType: 'AUTH_LOGIN',
            summary: `Pegawai (${data.staff.roleTitle}) masuk ke workspace ${staffWs.tenant.name}.`,
            createdAt: new Date().toISOString(),
          };
          const updatedStaffWs: TenantWorkspaceData = {
            ...staffWs,
            activityLogs: [loginLog, ...(staffWs.activityLogs ?? [])].slice(0, 300),
          };

          setCustomers(data.ownerAccount ? [data.ownerAccount] : []);
          setWorkspaces([updatedStaffWs]);
          setActiveTenantId(staffWs.tenant.id);

          const nextSession: AppSession = {
            role: 'STAFF',
            accountScope: data.accountScope ?? staffWs.tenant.accountScope ?? 'REAL',
            username: data.staff.username,
            email: data.staff.email,
            fullName: data.staff.fullName,
            phone: data.staff.phone,
            staffId: data.staff.id,
            staffTenantId: staffWs.tenant.id,
            staffRoleTitle: data.staff.roleTitle,
            staffPermissions: data.staff.permissions,
            idleTimeoutMinutes: data.idleTimeoutMinutes ?? data.staff.idleTimeoutMinutes ?? 0,
            sessionId: data.sessionId,
            realtimeUserChannel: data.realtimeUserChannel,
            token: data.token,
          };
          const staffHome = getDefaultHomeRouteForSession(nextSession);
          justLoggedOutRef.current = false;
          setSession(nextSession);
          navigate(staffHome, { replace: true });
          void syncWorkspaceToServer(data.token, updatedStaffWs);

          return {
            ok: true,
            role: 'STAFF',
            defaultRoute: staffHome,
          };
        }

        return { ok: false, error: 'Gagal memuat data akun dari database.' };
      } catch {
        return { ok: false, error: 'Gagal terhubung ke server database autentikasi.' };
      }
    },
    [navigate, syncWorkspaceToServer]
  );

  const completeServerAuthPayload: AppContextValue['completeServerAuthPayload'] = useCallback(
    (rawData, options) => {
      const data = rawData as {
        role?: string;
        token?: string;
        sessionId?: string;
        realtimeUserChannel?: string;
        accountScope?: 'REAL' | 'DEMO' | 'SIMULATION';
        username?: string;
        email?: string;
        fullName?: string;
        phone?: string;
        idleTimeoutMinutes?: number;
        customers?: ManagedCustomerAccount[];
        customer?: ManagedCustomerAccount;
        staff?: StaffAccount;
        ownerAccount?: ManagedCustomerAccount | null;
        workspaces?: TenantWorkspaceData[];
        handoffCompleted?: boolean;
      };
      if (!data || !data.token) {
        return { ok: false, error: 'Token sesi login tidak valid.' };
      }

      if (!options?.suppressAppHandoffPrompt && !data.handoffCompleted) {
        try {
          window.sessionStorage.setItem('ka_show_app_handoff_prompt', '1');
        } catch {
          // ignore
        }
      }

      if (data.role === 'MASTER_ADMIN') {
        if (Array.isArray(data.customers)) {
          setCustomers(data.customers);
        }
        if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
          const upgraded = normalizeAndUpgradeWorkspaces(data.workspaces);
          setWorkspaces(upgraded);
          setActiveTenantId(upgraded[0].tenant.id);
        }
        justLoggedOutRef.current = false;
        setSession({
          role: 'MASTER_ADMIN',
          accountScope: data.accountScope ?? 'REAL',
          username: data.username,
          email: data.email || 'master@kasirakun.id',
          fullName: data.fullName || 'Master Pemilik KasirAkun',
          phone: data.phone,
          idleTimeoutMinutes: data.idleTimeoutMinutes ?? 30,
          sessionId: data.sessionId,
          realtimeUserChannel: data.realtimeUserChannel,
          token: data.token,
        });
        setSyncStatus('synced');
        navigate('/master', { replace: true });
        return { ok: true, defaultRoute: '/master' };
      }

      const isolatedWorkspaces = normalizeAndUpgradeWorkspaces(data.workspaces ?? []);
      if (data.role === 'CUSTOMER' && data.customer) {
        setCustomers([data.customer]);
        if (isolatedWorkspaces.length > 0) {
          setWorkspaces(isolatedWorkspaces);
          setActiveTenantId(data.customer.primaryTenantId || isolatedWorkspaces[0].tenant.id);
        }
        justLoggedOutRef.current = false;
        setSession({
          role: 'CUSTOMER',
          accountScope: data.accountScope ?? data.customer.accountScope ?? 'REAL',
          username: data.customer.username,
          email: data.customer.email,
          fullName: data.customer.fullName,
          phone: data.customer.phone,
          customerId: data.customer.id,
          idleTimeoutMinutes: data.idleTimeoutMinutes ?? data.customer.idleTimeoutMinutes ?? 0,
          sessionId: data.sessionId,
          realtimeUserChannel: data.realtimeUserChannel,
          token: data.token,
        });
        setSyncStatus('synced');
        navigate('/dashboard', { replace: true });
        return { ok: true, defaultRoute: '/dashboard' };
      }

      if (data.role === 'STAFF' && data.staff && isolatedWorkspaces.length > 0) {
        const staffWs = isolatedWorkspaces[0];
        setCustomers(data.ownerAccount ? [data.ownerAccount] : []);
        setWorkspaces([staffWs]);
        setActiveTenantId(staffWs.tenant.id);
        const nextSession: AppSession = {
          role: 'STAFF',
          accountScope: data.accountScope ?? staffWs.tenant.accountScope ?? 'REAL',
          username: data.staff.username,
          email: data.staff.email,
          fullName: data.staff.fullName,
          phone: data.staff.phone,
          staffId: data.staff.id,
          staffTenantId: staffWs.tenant.id,
          staffRoleTitle: data.staff.roleTitle,
          staffPermissions: data.staff.permissions,
          idleTimeoutMinutes: data.idleTimeoutMinutes ?? data.staff.idleTimeoutMinutes ?? 0,
          sessionId: data.sessionId,
          realtimeUserChannel: data.realtimeUserChannel,
          token: data.token,
        };
        const staffHome = getDefaultHomeRouteForSession(nextSession);
        justLoggedOutRef.current = false;
        setSession(nextSession);
        setSyncStatus('synced');
        navigate(staffHome, { replace: true });
        return { ok: true, defaultRoute: staffHome };
      }

      return { ok: false, error: 'Respons login tidak lengkap.' };
    },
    [navigate],
  );

  const loginWithPasskey: AppContextValue['loginWithPasskey'] = useCallback(
    async (params) => {
      const authRes = await authenticateWithPasskey({
        targetTab: params?.targetTab,
        identifier: params?.identifier,
      });
      if (!authRes.ok || !authRes.data || !authRes.data.token) {
        return { ok: false, error: authRes.error || 'Login dengan Passkey gagal.' };
      }

      const data = authRes.data;
      if (data.role === 'MASTER_ADMIN') {
        if (Array.isArray(data.customers)) {
          setCustomers(data.customers);
        }
        if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
          const upgraded = normalizeAndUpgradeWorkspaces(data.workspaces);
          setWorkspaces(upgraded);
          setActiveTenantId(upgraded[0].tenant.id);
        }
        justLoggedOutRef.current = false;
        setSession({
          role: 'MASTER_ADMIN',
          accountScope: data.accountScope ?? 'REAL',
          username: data.username,
          email: data.email || 'master@kasirakun.id',
          fullName: data.fullName || 'Master Pemilik KasirAkun',
          phone: data.phone,
          idleTimeoutMinutes: data.idleTimeoutMinutes ?? 30,
          token: data.token,
        });
        setSyncStatus('synced');
        navigate('/master', { replace: true });
        return { ok: true, defaultRoute: '/master' };
      }

      const isolatedWorkspaces = normalizeAndUpgradeWorkspaces(data.workspaces ?? []);

      if (data.role === 'CUSTOMER' && data.customer) {
        setCustomers([data.customer]);
        if (isolatedWorkspaces.length > 0) {
          setWorkspaces(isolatedWorkspaces);
          setActiveTenantId(data.customer.primaryTenantId || isolatedWorkspaces[0].tenant.id);
        }
        justLoggedOutRef.current = false;
        setSession({
          role: 'CUSTOMER',
          accountScope: data.accountScope ?? data.customer.accountScope ?? 'REAL',
          username: data.customer.username,
          email: data.customer.email,
          fullName: data.customer.fullName,
          phone: data.customer.phone,
          customerId: data.customer.id,
          idleTimeoutMinutes: data.idleTimeoutMinutes ?? data.customer.idleTimeoutMinutes ?? 0,
          token: data.token,
        });
        setSyncStatus('synced');
        navigate('/dashboard', { replace: true });
        return { ok: true, defaultRoute: '/dashboard' };
      }

      if (data.role === 'STAFF' && data.staff && isolatedWorkspaces.length > 0) {
        const staffWs = isolatedWorkspaces[0];
        const nowIso = new Date().toISOString();
        const todayYmd = formatLocalDateYmd(new Date(nowIso));
        const hrCfg = { ...DEFAULT_HR_SETTINGS, ...(staffWs.hrSettings ?? {}) };
        const staffBio = (staffWs.staffBiometrics ?? []).find((b) => b.staffId === data.staff!.id);
        const autoCheckInEnabled =
          hrCfg.autoCheckInOnFingerprintLogin &&
          (staffBio ? staffBio.autoCheckInOnFingerprintLogin !== false : true);
        const existingTodayAtt = (staffWs.staffAttendances ?? []).find(
          (a) => a.staffId === data.staff!.id && a.workDate === todayYmd
        );

        let nextAttendances = staffWs.staffAttendances ?? [];
        const extraLogs: ActivityLogEntry[] = [];
        if (autoCheckInEnabled && !existingTodayAtt) {
          const checkInMetrics = computeCheckInMetrics({
            checkInIso: nowIso,
            settings: hrCfg,
          });
          const autoAtt: StaffAttendanceRecord = {
            id: `att-${todayYmd}-${data.staff.id}`,
            tenantId: staffWs.tenant.id,
            staffId: data.staff.id,
            staffName: data.staff.fullName,
            roleTitle: data.staff.roleTitle,
            workDate: todayYmd,
            checkInAt: nowIso,
            checkInMethod: 'FINGERPRINT_LOGIN',
            status: checkInMetrics.status,
            lateMinutes: checkInMetrics.lateMinutes,
            workMinutes: 0,
            overtimeMinutes: 0,
            overtimeApproved: true,
            notes: 'Otomatis Check-In saat login menggunakan Sidik Jari / Passkey perangkat.',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          nextAttendances = [autoAtt, ...nextAttendances];
          extraLogs.push({
            id: `act-att-login-${Date.now()}`,
            tenantId: staffWs.tenant.id,
            actorName: data.staff.fullName,
            actorEmail: data.staff.email,
            actorRole: 'STAFF',
            actionType: 'HR_ATTENDANCE',
            summary: `Check-In otomatis via Sidik Jari Login (${checkInMetrics.status}${checkInMetrics.lateMinutes > 0 ? `, terlambat ${checkInMetrics.lateMinutes} mnt` : ''}).`,
            createdAt: nowIso,
          });
        }

        const loginLog: ActivityLogEntry = {
          id: `act-login-${Date.now()}`,
          tenantId: staffWs.tenant.id,
          actorName: data.staff.fullName,
          actorEmail: data.staff.email,
          actorRole: 'STAFF',
          actionType: 'AUTH_LOGIN',
          summary: `Pegawai (${data.staff.roleTitle}) masuk via Passkey / Sidik Jari ke workspace ${staffWs.tenant.name}.`,
          createdAt: nowIso,
        };
        const updatedStaffWs: TenantWorkspaceData = {
          ...staffWs,
          staffAttendances: nextAttendances,
          activityLogs: [...extraLogs, loginLog, ...(staffWs.activityLogs ?? [])].slice(0, 300),
        };

        setCustomers(data.ownerAccount ? [data.ownerAccount] : []);
        setWorkspaces([updatedStaffWs]);
        setActiveTenantId(staffWs.tenant.id);

        const nextSession: AppSession = {
          role: 'STAFF',
          accountScope: data.accountScope ?? staffWs.tenant.accountScope ?? 'REAL',
          username: data.staff.username,
          email: data.staff.email,
          fullName: data.staff.fullName,
          phone: data.staff.phone,
          staffId: data.staff.id,
          staffTenantId: staffWs.tenant.id,
          staffRoleTitle: data.staff.roleTitle,
          staffPermissions: data.staff.permissions,
          idleTimeoutMinutes: data.idleTimeoutMinutes ?? data.staff.idleTimeoutMinutes ?? 0,
          token: data.token,
        };
        const staffHome = getDefaultHomeRouteForSession(nextSession);
        justLoggedOutRef.current = false;
        setSession(nextSession);
        navigate(staffHome, { replace: true });
        void syncWorkspaceToServer(data.token, updatedStaffWs);

        return {
          ok: true,
          defaultRoute: staffHome,
        };
      }

      return { ok: false, error: 'Gagal memuat sesi akun dari Passkey.' };
    },
    [navigate, syncWorkspaceToServer]
  );

  const loginWithNativeBiometric: AppContextValue['loginWithNativeBiometric'] = useCallback(
    async () => {
      const unlockRes = await unlockNativeBiometricSession();
      if (!unlockRes.ok || !unlockRes.token || !unlockRes.meta) {
        return { ok: false, error: unlockRes.error || 'Verifikasi sidik jari gagal.' };
      }

      const token = unlockRes.token;
      const meta = unlockRes.meta;

      try {
        const [bootRes, meRes] = await Promise.all([
          fetch('/api/db/bootstrap', {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => null),
        ]);

        if (bootRes.status === 401 || bootRes.status === 403 || bootRes.status === 404) {
          await clearNativeBiometricUnlock();
          return {
            ok: false,
            error: 'Sesi sidik jari sudah kedaluwarsa atau dicabut. Silakan masuk ulang pakai Username/Password atau Google.',
          };
        }
        if (!bootRes.ok) {
          return {
            ok: false,
            error: 'Tidak dapat memverifikasi sesi ke server. Periksa koneksi internet Anda lalu coba lagi.',
          };
        }

        const data = (await bootRes.json()) as {
          role?: 'MASTER_ADMIN' | 'CUSTOMER' | 'STAFF';
          accountScope?: AccountScope;
          idleTimeoutMinutes?: number;
          customers?: ManagedCustomerAccount[];
          workspaces?: TenantWorkspaceData[];
        };
        const meJson = meRes && meRes.ok
          ? ((await meRes.json().catch(() => null)) as {
              user?: { email?: string; fullName?: string };
            } | null)
          : null;

        const verifiedEmail = meJson?.user?.email || meta.email;
        const verifiedName = meJson?.user?.fullName || meta.fullName;

        if (data.role === 'MASTER_ADMIN') {
          if (Array.isArray(data.customers)) setCustomers(data.customers);
          if (Array.isArray(data.workspaces) && data.workspaces.length > 0) {
            const upgraded = normalizeAndUpgradeWorkspaces(data.workspaces);
            setWorkspaces(upgraded);
            setActiveTenantId(upgraded[0].tenant.id);
          }
          justLoggedOutRef.current = false;
          setSession({
            role: 'MASTER_ADMIN',
            accountScope: 'REAL',
            email: verifiedEmail,
            fullName: verifiedName,
            idleTimeoutMinutes: data.idleTimeoutMinutes ?? 30,
            token,
          });
          setSyncStatus('synced');
          navigate('/master', { replace: true });
          return { ok: true, defaultRoute: '/master' };
        }

        if (data.role === 'CUSTOMER') {
          const cust = Array.isArray(data.customers) ? data.customers[0] : undefined;
          const wss = Array.isArray(data.workspaces) ? normalizeAndUpgradeWorkspaces(data.workspaces) : [];
          if (!cust || wss.length === 0) {
            await clearNativeBiometricUnlock();
            return { ok: false, error: 'Data usaha tidak ditemukan. Silakan masuk ulang.' };
          }
          setCustomers([cust]);
          setWorkspaces(wss);
          const primaryId =
            wss.find((w) => w.tenant.id === cust.primaryTenantId)?.tenant.id || wss[0].tenant.id;
          setActiveTenantId(primaryId);
          const nextSession: AppSession = {
            role: 'CUSTOMER',
            accountScope: data.accountScope ?? 'REAL',
            customerId: cust.id,
            username: cust.username,
            email: cust.email || verifiedEmail,
            fullName: cust.fullName || verifiedName,
            phone: cust.phone,
            idleTimeoutMinutes: data.idleTimeoutMinutes ?? cust.idleTimeoutMinutes ?? 0,
            token,
          };
          justLoggedOutRef.current = false;
          setSession(nextSession);
          setSyncStatus('synced');
          const home = getDefaultHomeRouteForSession(nextSession);
          navigate(home, { replace: true });
          return { ok: true, defaultRoute: home };
        }

        if (data.role === 'STAFF') {
          const wss = Array.isArray(data.workspaces) ? normalizeAndUpgradeWorkspaces(data.workspaces) : [];
          const staffWs = wss[0];
          const staffRec = (staffWs?.staffAccounts ?? []).find(
            (s) => s.email.trim().toLowerCase() === verifiedEmail.trim().toLowerCase(),
          );
          if (!staffWs || !staffRec) {
            await clearNativeBiometricUnlock();
            return { ok: false, error: 'Akun pegawai sudah tidak aktif. Hubungi pemilik usaha.' };
          }
          setCustomers(Array.isArray(data.customers) ? data.customers : []);
          setWorkspaces([staffWs]);
          setActiveTenantId(staffWs.tenant.id);
          const nextSession: AppSession = {
            role: 'STAFF',
            accountScope: data.accountScope ?? staffWs.tenant.accountScope ?? 'REAL',
            username: staffRec.username,
            email: staffRec.email,
            fullName: staffRec.fullName,
            phone: staffRec.phone,
            staffId: staffRec.id,
            staffTenantId: staffWs.tenant.id,
            staffRoleTitle: staffRec.roleTitle,
            staffPermissions: staffRec.permissions,
            idleTimeoutMinutes: data.idleTimeoutMinutes ?? staffRec.idleTimeoutMinutes ?? 0,
            token,
          };
          justLoggedOutRef.current = false;
          setSession(nextSession);
          setSyncStatus('synced');
          const staffHome = getDefaultHomeRouteForSession(nextSession);
          navigate(staffHome, { replace: true });
          return { ok: true, defaultRoute: staffHome };
        }

        return { ok: false, error: 'Peran akun tidak dikenali oleh server.' };
      } catch {
        return {
          ok: false,
          error: 'Gagal menghubungi server untuk memverifikasi sesi sidik jari. Periksa koneksi internet Anda.',
        };
      }
    },
    [navigate]
  );

  const impersonateCustomer = useCallback(
    (customerId: string) => {
      const found = customers.find((c) => c.id === customerId);
      if (!found) return;
      if (found.primaryTenantId) {
        setActiveTenantId(found.primaryTenantId);
      }
      setSession((prev) =>
        prev.role === 'MASTER_ADMIN'
          ? {
              ...prev,
              impersonatingCustomerId: found.id,
              impersonatingCustomerName: found.fullName,
            }
          : prev
      );
      navigate('/dashboard');
    },
    [customers, navigate]
  );

  const exitImpersonation = useCallback(() => {
    setSession((prev) =>
      prev.role === 'MASTER_ADMIN'
        ? {
            ...prev,
            impersonatingCustomerId: undefined,
            impersonatingCustomerName: undefined,
          }
        : prev
    );
    navigate('/master');
  }, [navigate]);

  const updateOwnAccountProfile: AppContextValue['updateOwnAccountProfile'] = useCallback(
    (patch) => {
      if (session.role === 'GUEST') {
        return { ok: false, error: 'Silakan login terlebih dahulu.' };
      }

      if (session.role === 'CUSTOMER' && session.customerId) {
        const target = customers.find((c) => c.id === session.customerId);
        if (!target) return { ok: false, error: 'Akun pengguna tidak ditemukan.' };

        if (patch.newPassword && patch.newPassword.trim()) {
          if (patch.currentPassword !== target.passwordDemo) {
            return { ok: false, error: 'Kata sandi saat ini tidak sesuai.' };
          }
          const pwCheck = validateStrongPassword(patch.newPassword.trim());
          if (!pwCheck.valid) {
            return { ok: false, error: pwCheck.error || 'Kata sandi baru belum memenuhi syarat keamanan.' };
          }
        }

        const nextFullName = patch.fullName?.trim() || target.fullName;
        const nextPhone = patch.phone?.trim() ?? target.phone;
        const nextPassword = patch.newPassword?.trim() || target.passwordDemo;

        const updated: ManagedCustomerAccount = {
          ...target,
          fullName: nextFullName,
          phone: nextPhone,
          passwordDemo: nextPassword,
        };

        setCustomers((prev) => prev.map((c) => (c.id === target.id ? updated : c)));
        setSession((prev) => ({
          ...prev,
          fullName: nextFullName,
          phone: nextPhone,
        }));
        void syncCustomerToServer(session.token, updated);
        return { ok: true };
      }

      // Master Admin profile update (display name / phone)
      const nextFullName = patch.fullName?.trim() || session.fullName;
      const nextPhone = patch.phone?.trim() ?? session.phone;
      setSession((prev) => ({
        ...prev,
        fullName: nextFullName,
        phone: nextPhone,
      }));
      return { ok: true };
    },
    [customers, session, syncCustomerToServer]
  );

  const updateOwnIdleTimeout: AppContextValue['updateOwnIdleTimeout'] = useCallback(
    async (idleTimeoutMinutes) => {
      if (session.role === 'GUEST') {
        return { ok: false, error: 'Silakan masuk terlebih dahulu.' };
      }
      if (session.role === 'STAFF') {
        return {
          ok: false,
          error: 'Batas waktu sesi pegawai diatur oleh Pemilik Usaha atau Master Admin.',
        };
      }
      const normalized =
        idleTimeoutMinutes <= 0
          ? 0
          : Math.min(1440, Math.max(5, Math.round(idleTimeoutMinutes)));

      try {
        if (session.token) {
          const res = await fetch('/api/auth/session-timeout', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.token}`,
            },
            body: JSON.stringify({ idleTimeoutMinutes: normalized }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            idleTimeoutMinutes?: number;
            customer?: ManagedCustomerAccount;
            error?: string;
          };
          if (!res.ok) {
            return { ok: false, error: data.error || 'Gagal menyimpan batas waktu sesi.' };
          }
          const savedMinutes =
            typeof data.idleTimeoutMinutes === 'number' ? data.idleTimeoutMinutes : normalized;
          setSession((prev) => ({ ...prev, idleTimeoutMinutes: savedMinutes }));
          if (session.role === 'CUSTOMER' && session.customerId) {
            setCustomers((prev) =>
              prev.map((c) =>
                c.id === session.customerId ? { ...c, idleTimeoutMinutes: savedMinutes } : c
              )
            );
          }
          return { ok: true, idleTimeoutMinutes: savedMinutes };
        }
        setSession((prev) => ({ ...prev, idleTimeoutMinutes: normalized }));
        return { ok: true, idleTimeoutMinutes: normalized };
      } catch {
        return { ok: false, error: 'Gagal menghubungi server untuk memperbarui batas waktu sesi.' };
      }
    },
    [session.customerId, session.role, session.token]
  );

  const clearLocalSessionState = useCallback(
    (redirectTo: string | null = '/login') => {
      justLoggedOutRef.current = true;
      try {
        window.sessionStorage.removeItem(STORAGE_KEY);
        window.sessionStorage.removeItem(CUSTOMERS_STORAGE_KEY);
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
        window.sessionStorage.removeItem(ACTIVE_TENANT_STORAGE_KEY);
        clearOfflineLocalPersistence();
      } catch {
        // ignore
      }
      // Switch route (replace history entry so browser Back never snaps back into protected page)
      // and reset session in the exact same React batch so no dashboard/loading screen ever flashes
      if (redirectTo) {
        navigate(redirectTo, { replace: true });
      }
      setSession(GUEST_SESSION);
      setOauthPendingUser(null);
      setBetterAuthError(null);
      setCustomers(createInitialCustomers());
      setWorkspaces(createInitialWorkspaces());
      setActiveTenantId('tenant-resto-pak-budi');
      setSyncStatus('local');
    },
    [navigate]
  );

  const logoutSession = useCallback(
    async (redirectTo: string | null = '/login') => {
      const currentToken = session.token;
      clearLocalSessionState(redirectTo);
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
          ch.postMessage({ type: 'LOGOUT' });
          ch.close();
        }
      } catch {
        // ignore BroadcastChannel errors on unsupported environments
      }
      // Release active single-device lock on server
      if (currentToken) {
        void fetch('/api/auth/session/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${currentToken}` },
          keepalive: true,
        }).catch(() => {});
      }
      // Unconditionally revoke Better Auth DB session AND force-expire all cookie variants (including __Secure-)
      // with keepalive: true so even an immediate reload or tab close completes server-side logout cleanly
      void fetch('/api/auth/force-logout', {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
      }).catch(() => {
        // ignore offline network error
      });
      void authClient.signOut().catch(() => {
        // ignore if Better Auth is unconfigured
      });
    },
    [clearLocalSessionState, session.token]
  );

  // Cross-tab browser single-session guard & instant logout sync across tabs
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== OFFLINE_SESSION_LS_KEY) return;
      if (!event.newValue) {
        // Another tab logged out an UMKM Owner/Staff account
        if (session.role === 'CUSTOMER' || session.role === 'STAFF') {
          clearLocalSessionState('/login');
        }
        return;
      }
      try {
        const syncedSession = JSON.parse(event.newValue) as AppSession;
        if (
          syncedSession &&
          (syncedSession.role === 'CUSTOMER' || syncedSession.role === 'STAFF')
        ) {
          const syncedWsRaw = window.localStorage.getItem(OFFLINE_WORKSPACES_LS_KEY);
          const syncedCustRaw = window.localStorage.getItem(OFFLINE_CUSTOMERS_LS_KEY);
          const syncedTenantId = window.localStorage.getItem(OFFLINE_ACTIVE_TENANT_LS_KEY);
          if (syncedWsRaw) {
            const parsedWs = JSON.parse(syncedWsRaw) as TenantWorkspaceData[];
            if (Array.isArray(parsedWs) && parsedWs.length > 0) {
              setWorkspaces(normalizeAndUpgradeWorkspaces(parsedWs));
            }
          }
          if (syncedCustRaw) {
            const parsedCust = JSON.parse(syncedCustRaw) as ManagedCustomerAccount[];
            if (Array.isArray(parsedCust)) {
              setCustomers(parsedCust);
            }
          }
          if (syncedTenantId) {
            setActiveTenantId(syncedTenantId);
          }
          justLoggedOutRef.current = false;
          setSession(syncedSession);
        }
      } catch {
        // ignore malformed storage sync payload
      }
    };

    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
        channel.onmessage = (ev: MessageEvent) => {
          const msg = ev.data as { type?: string } | null;
          if (!msg?.type) return;
          if (msg.type === 'LOGOUT') {
            if (session.role !== 'GUEST') {
              clearLocalSessionState('/login');
            }
          } else if (msg.type === 'PING_ACTIVE_SESSION') {
            if (session.role === 'MASTER_ADMIN') {
              channel?.postMessage({
                type: 'ACTIVE_MASTER_SESSION',
                email: session.email,
                fullName: session.fullName,
              });
            }
          } else if (msg.type === 'REQUEST_MASTER_LOGOUT') {
            if (session.role === 'MASTER_ADMIN') {
              void logoutSession('/login');
            }
          }
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      channel?.close();
    };
  }, [session.role, session.email, session.fullName, clearLocalSessionState, logoutSession]);

  const completeCustomerOnboarding: AppContextValue['completeCustomerOnboarding'] = useCallback(
    async (input) => {
      const { customer, workspace } = provisionOnboardedCustomer(input);
      const res = await fetch('/api/auth/register-onboarded', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer, workspace, invoiceId: input.invoice.id }),
      });
      const data = (await res.json()) as {
        authenticated?: boolean;
        accountScope?: AccountScope;
        idleTimeoutMinutes?: number;
        token?: string;
        customer?: ManagedCustomerAccount;
        workspace?: TenantWorkspaceData;
        error?: string;
      };
      if (!res.ok || !data.authenticated || !data.customer || !data.workspace) {
        throw new Error(data.error || 'Gagal menyimpan akun & usaha baru ke database.');
      }

      const resolvedScope: AccountScope =
        data.accountScope ?? data.customer.accountScope ?? input.accountScope ?? 'REAL';

      // Strictly isolate state to ONLY this newly registered REAL or SIMULATION user
      setOauthPendingUser(null);
      setCustomers([data.customer]);
      setWorkspaces([data.workspace]);
      setActiveTenantId(data.workspace.tenant.id);
      setSession({
        role: 'CUSTOMER',
        accountScope: resolvedScope,
        username: data.customer.username,
        email: data.customer.email,
        fullName: data.customer.fullName,
        phone: data.customer.phone,
        customerId: data.customer.id,
        idleTimeoutMinutes: data.idleTimeoutMinutes ?? data.customer.idleTimeoutMinutes ?? 0,
        token: data.token,
      });
      setSyncStatus('synced');
      return { customer: data.customer, workspace: data.workspace };
    },
    []
  );

  const updateManagedCustomer: AppContextValue['updateManagedCustomer'] = useCallback(
    (customerId, customerPatch, tenantPatch) => {
      let updatedCustomerRef: ManagedCustomerAccount | null = null;
      setCustomers((prev) =>
        prev.map((c) => {
          if (c.id !== customerId) return c;
          const next = applyMasterCustomerUpdate(c, customerPatch);
          updatedCustomerRef = next;
          return next;
        })
      );

      if (updatedCustomerRef) {
        const custSnapshot: ManagedCustomerAccount = updatedCustomerRef;
        void syncCustomerToServer(session.token, custSnapshot);
        setWorkspaces((prev) =>
          prev.map((ws) => {
            if (!custSnapshot.tenantIds.includes(ws.tenant.id)) return ws;
            const nextWs: TenantWorkspaceData = {
              ...ws,
              tenant: {
                ...ws.tenant,
                activeModules: custSnapshot.activeModules,
                taxEntity: tenantPatch?.taxEntity ?? ws.tenant.taxEntity,
                isPkp: tenantPatch?.isPkp !== undefined ? tenantPatch.isPkp : ws.tenant.isPkp,
                serviceChargeRate: tenantPatch?.serviceChargeRate ?? ws.tenant.serviceChargeRate,
                settings: {
                  ...ws.tenant.settings,
                  thermalPaperWidth:
                    tenantPatch?.thermalPaperWidth ?? ws.tenant.settings.thermalPaperWidth,
                  autoPrintQrOrders:
                    tenantPatch?.autoPrintQrOrders !== undefined
                      ? tenantPatch.autoPrintQrOrders
                      : ws.tenant.settings.autoPrintQrOrders,
                  qrisMdrRate: tenantPatch?.qrisMdrRate ?? ws.tenant.settings.qrisMdrRate,
                  syncPolicy: tenantPatch?.syncPolicy
                    ? normalizeWorkspaceSyncPolicy({
                        ...ws.tenant.settings.syncPolicy,
                        ...tenantPatch.syncPolicy,
                      })
                    : ws.tenant.settings.syncPolicy,
                  nightModeDefault:
                    tenantPatch?.nightModeDefault !== undefined
                      ? tenantPatch.nightModeDefault
                      : ws.tenant.settings.nightModeDefault,
                  enableCashierShiftMode:
                    tenantPatch?.enableCashierShiftMode !== undefined
                      ? tenantPatch.enableCashierShiftMode
                      : ws.tenant.settings.enableCashierShiftMode,
                  quickLockPinHash:
                    tenantPatch?.quickLockPinHash !== undefined
                      ? tenantPatch.quickLockPinHash
                      : ws.tenant.settings.quickLockPinHash,
                },
              },
            };
            void syncWorkspaceToServer(session.token, nextWs, { forceImmediate: true });
            return nextWs;
          })
        );
      }
    },
    [session.token, syncCustomerToServer, syncWorkspaceToServer]
  );

  const deactivateManagedCustomer = useCallback(
    (customerId: string, reason?: string) => {
      let updatedRef: ManagedCustomerAccount | null = null;
      setCustomers((prev) =>
        prev.map((c) => {
          if (c.id !== customerId) return c;
          const next = deactivateCustomerAccount(c, reason);
          updatedRef = next;
          return next;
        })
      );
      if (updatedRef) {
        const snap: ManagedCustomerAccount = updatedRef;
        void syncCustomerToServer(session.token, snap);
        setWorkspaces((prev) =>
          prev.map((ws) => {
            if (!snap.tenantIds.includes(ws.tenant.id)) return ws;
            const nextWs: TenantWorkspaceData = {
              ...ws,
              tenant: {
                ...ws.tenant,
                activeModules: ['POS_BASIC'],
              },
            };
            void syncWorkspaceToServer(session.token, nextWs);
            return nextWs;
          })
        );
      }
    },
    [session.token, syncCustomerToServer, syncWorkspaceToServer]
  );

  const reactivateManagedCustomer = useCallback(
    (customerId: string, modulesToRestore?: FeatureModule['code'][]) => {
      let updatedRef: ManagedCustomerAccount | null = null;
      setCustomers((prev) =>
        prev.map((c) => {
          if (c.id !== customerId) return c;
          const next = reactivateCustomerAccount(c, modulesToRestore);
          updatedRef = next;
          return next;
        })
      );
      if (updatedRef) {
        const snap: ManagedCustomerAccount = updatedRef;
        void syncCustomerToServer(session.token, snap);
        setWorkspaces((prev) =>
          prev.map((ws) => {
            if (!snap.tenantIds.includes(ws.tenant.id)) return ws;
            const nextWs: TenantWorkspaceData = {
              ...ws,
              tenant: {
                ...ws.tenant,
                activeModules: snap.activeModules,
              },
            };
            void syncWorkspaceToServer(session.token, nextWs);
            return nextWs;
          })
        );
      }
    },
    [session.token, syncCustomerToServer, syncWorkspaceToServer]
  );

  const activeCustomer = useMemo(() => {
    if (session.role === 'CUSTOMER' && session.customerId) {
      return customers.find((c) => c.id === session.customerId) ?? null;
    }
    if (session.role === 'STAFF' && session.staffTenantId) {
      return customers.find((c) => c.tenantIds.includes(session.staffTenantId!)) ?? null;
    }
    return null;
  }, [customers, session.customerId, session.role, session.staffTenantId]);

  const visibleWorkspaces = useMemo(
    () =>
      getVisibleWorkspacesForSession({
        session,
        workspaces,
        customers,
      }),
    [customers, session, workspaces]
  );

  const activeWorkspace = useMemo(() => {
    const pool = visibleWorkspaces.length > 0 ? visibleWorkspaces : workspaces;
    const raw = pool.find((w) => w.tenant.id === activeTenantId) ?? pool[0];
    if (!raw.recipeTemplates) {
      return {
        ...raw,
        recipeTemplates: deriveRecipeTemplatesFromWorkspace(raw),
      };
    }
    return raw;
  }, [visibleWorkspaces, workspaces, activeTenantId]);

  const makeActivityLog = useCallback(
    (tenantId: string, actionType: ActivityActionType, summary: string): ActivityLogEntry => ({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenantId,
      actorName: session.fullName || 'Pengguna',
      actorEmail: session.email || '-',
      actorRole:
        session.role === 'MASTER_ADMIN'
          ? 'MASTER_ADMIN'
          : session.role === 'STAFF'
          ? 'STAFF'
          : 'OWNER',
      actionType,
      summary,
      createdAt: new Date().toISOString(),
    }),
    [session.email, session.fullName, session.role]
  );

  const updateWorkspaceById = useCallback(
    (tenantId: string, updater: (ws: TenantWorkspaceData) => TenantWorkspaceData) => {
      setWorkspaces((prev) => {
        const next = prev.map((w) => (w.tenant.id === tenantId ? updater(w) : w));
        const target = next.find((w) => w.tenant.id === tenantId);
        if (target) {
          if (session.token || (typeof navigator !== 'undefined' && !navigator.onLine)) {
            void syncWorkspaceToServer(session.token, target);
          }
        }
        return next;
      });
    },
    [session.token, syncWorkspaceToServer]
  );

  const switchTenant = useCallback(
    (tenantId: string) => {
      if (session.role === 'STAFF') return;
      if (session.role === 'CUSTOMER') {
        const allowed = activeCustomer?.tenantIds ?? [];
        if (!allowed.includes(tenantId)) return;
      }
      setActiveTenantId(tenantId);
    },
    [activeCustomer?.tenantIds, session.role]
  );

  const findWorkspaceBySlug = useCallback(
    (slug: string) => workspaces.find((w) => w.tenant.slug === slug),
    [workspaces]
  );

  const completePosCheckout: AppContextValue['completePosCheckout'] = useCallback(
    (params) => {
      const ws = activeWorkspace;
      const isPayLaterPreview = params.paymentMethod === 'PAY_LATER';
      const redeemedPts = Math.max(0, Math.floor(params.loyaltyPointsRedeemed || 0));
      const loyaltyDiscStr = redeemedPts > 0 ? params.loyaltyDiscountAmount || '0' : '0';

      const result = processOrderCheckout({
        tenant: ws.tenant,
        products: ws.products,
        recipes: ws.recipes,
        accounts: ws.accounts,
        cart: params.cart,
        orderSource: ws.tenant.vertical === 'FREELANCE' ? 'FREELANCE_INVOICE' : 'POS_CASHIER',
        paymentMethod: params.paymentMethod,
        customerName: params.customerName,
        tableId: params.tableId,
        tableNumber: params.tableNumber,
        discountAmount: params.discountAmount,
        gatewayRefId: params.gatewayRefId,
        stylistName: params.stylistName,
        stylistCommissionRate: params.stylistCommissionRate,
        customAttributes: params.customAttributes,
        splitPayment: params.splitPayment,
        paymentNote: params.paymentNote,
        salesChannel: params.salesChannel,
        channelCommissionFee: params.channelCommissionFee,
        loyaltyPointsRedeemed: redeemedPts,
        loyaltyDiscountAmount: loyaltyDiscStr,
        markPaidImmediately: true,
        journalSeqStart: ws.journalEntries.length + 1,
        regionalTaxRegistry,
      });

      const trimmedCustNameForLoyalty = (params.customerName || '').trim().toLowerCase();
      const hasRegisteredMember = Boolean(
        params.customerId ||
          (trimmedCustNameForLoyalty &&
            (ws.crmCustomers ?? []).some(
              (c) => c.name.trim().toLowerCase() === trimmedCustNameForLoyalty
            ))
      );
      const earnedPts =
        !isPayLaterPreview && hasRegisteredMember
          ? calculateEarnedLoyaltyPoints(result.order.grandTotal, ws.tenant.settings?.loyaltyProgram)
          : 0;
      if (earnedPts > 0) {
        result.order.loyaltyPointsEarned = earnedPts;
      }

      const discountDec = new Decimal(params.discountAmount || '0');
      const discountNote = discountDec.gt(0)
        ? ` [Diskon Rp${discountDec.toFixed(0)}]`
        : '';
      const isPayLater = params.paymentMethod === 'PAY_LATER';
      const saleLog = makeActivityLog(
        ws.tenant.id,
        'POS_SALE',
        `Transaksi POS #${result.order.orderNumber} (${params.customerName || 'Pelanggan Umum'}) · Total Rp${new Decimal(result.order.grandTotal).toFixed(0)} (${isPayLater ? 'Kasbon / Tempo' : params.paymentMethod})${discountNote}`
      );

      const trimmedCustName = (params.customerName || '').trim();
      const normalizedCustKey = trimmedCustName.toLowerCase();
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const orderGrand = new Decimal(result.order.grandTotal || '0');
        const resolvedMethod = result.order.payment?.paymentMethod ?? params.paymentMethod;
        const updatedShifts = (prev.cashierShifts ?? []).map((sh) => {
          if (sh.status !== 'OPEN') return sh;
          if (sh.branchId && result.order.branchId && sh.branchId !== result.order.branchId) {
            return sh;
          }
          // PAY_LATER (Kasbon / Tempo) has not brought cash or bank settlement into the shift drawer yet
          if (resolvedMethod === 'PAY_LATER') {
            return sh;
          }
          if (resolvedMethod === 'CASH') {
            return {
              ...sh,
              expectedCash: new Decimal(sh.expectedCash || sh.openingCash || '0')
                .plus(orderGrand)
                .toFixed(4),
            };
          }
          if (resolvedMethod === 'SPLIT_CASH_QRIS') {
            const cashPart = new Decimal(result.order.payment?.cashPortion || '0');
            const nonCashPart = result.order.payment?.nonCashPortion
              ? new Decimal(result.order.payment.nonCashPortion)
              : Decimal.max(new Decimal(0), orderGrand.minus(cashPart));
            return {
              ...sh,
              expectedCash: new Decimal(sh.expectedCash || sh.openingCash || '0')
                .plus(cashPart)
                .toFixed(4),
              nonCashTotal: new Decimal(sh.nonCashTotal || '0').plus(nonCashPart).toFixed(4),
            };
          }
          return {
            ...sh,
            nonCashTotal: new Decimal(sh.nonCashTotal || '0').plus(orderGrand).toFixed(4),
          };
        });

        const existingCustomers = prev.crmCustomers ?? [];
        const matchedIdx = existingCustomers.findIndex(
          (c) =>
            (params.customerId && c.id === params.customerId) ||
            (normalizedCustKey && c.name.trim().toLowerCase() === normalizedCustKey)
        );
        let nextCrmCustomers = existingCustomers;
        if (matchedIdx >= 0) {
          nextCrmCustomers = existingCustomers.map((c, idx) => {
            if (idx !== matchedIdx) return c;
            const nextSpend = new Decimal(c.totalSpent || c.totalSpend || '0')
              .plus(orderGrand)
              .toFixed(4);
            const nextReceivable =
              resolvedMethod === 'PAY_LATER'
                ? new Decimal(c.receivableBalance || '0').plus(orderGrand).toFixed(4)
                : c.receivableBalance || '0.0000';
            const withSpend = {
              ...c,
              phoneWa: c.phoneWa || params.customerPhoneWa?.trim() || '',
              totalSpend: nextSpend,
              totalSpent: nextSpend,
              receivableBalance: nextReceivable,
            };
            return applyCustomerLoyaltyMutation({
              customer: withSpend,
              pointsRedeemed: redeemedPts,
              loyaltyDiscountAmount: loyaltyDiscStr,
              pointsEarned: earnedPts,
              orderNumber: result.order.orderNumber,
              createdAtIso: result.order.createdAt,
            });
          });
        } else if (resolvedMethod === 'PAY_LATER' && trimmedCustName) {
          // Automatically register customer in Buku Kasbon when Kasir creates a Kasbon for a new customer
          nextCrmCustomers = [
            {
              id: `crm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              tenantId: ws.tenant.id,
              name: trimmedCustName,
              phoneWa: params.customerPhoneWa?.trim() || '',
              totalSpend: orderGrand.toFixed(4),
              totalSpent: orderGrand.toFixed(4),
              loyaltyPoints: 0,
              receivableBalance: orderGrand.toFixed(4),
              notes: `Kasbon otomatis dari POS #${result.order.orderNumber}`,
              createdAt: new Date().toISOString(),
            },
            ...existingCustomers,
          ];
        }

        return {
          ...prev,
          products: result.updatedProducts,
          inventoryMovements: [...result.newInventoryMovements, ...prev.inventoryMovements],
          orders: [result.order, ...prev.orders],
          journalEntries: [...result.newJournalEntries, ...prev.journalEntries],
          cashierShifts: updatedShifts,
          crmCustomers: nextCrmCustomers,
          activityLogs: [saleLog, ...(prev.activityLogs ?? [])].slice(0, 300),
        };
      });

      const shouldBufferTxLocally =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        normalizeWorkspaceSyncPolicy(ws.tenant.settings?.syncPolicy).mode === 'DAILY_SCHEDULED';
      if (shouldBufferTxLocally) {
        enqueueOfflineTransaction({
          source: 'POS_CASHIER',
          tenantId: ws.tenant.id,
          orderNumber: result.order.orderNumber,
          summary: `${result.order.customerName} (${result.order.items.length} item)`,
          grandTotal: result.order.grandTotal,
        });
        void saveOfflineTransactionRecord(
          buildIndexedDbOfflineTransaction({
            tenantId: ws.tenant.id,
            source: 'POS_CASHIER',
            order: result.order,
            inventoryMovements: result.newInventoryMovements,
            journalEntries: result.newJournalEntries,
          })
        );
      }

      const stockUpdates = extractStockUpdatesFromProducts(ws.products, result.updatedProducts);
      void publishRealtimeClientEvent({
        channel: `tenant:${ws.tenant.id}`,
        type: 'WORKSPACE_LIVE_DELTA',
        payload: {
          originDeviceId: localDeviceId,
          tenantId: ws.tenant.id,
          action: 'POS_SALE',
          actorName: session.fullName || 'Kasir',
          orders: [result.order],
          journalEntries: result.newJournalEntries,
          inventoryMovements: result.newInventoryMovements,
          stockUpdates,
          emittedAt: new Date().toISOString(),
        },
        authToken: session.token,
      });

      return result.order;
    },
    [
      activeWorkspace,
      localDeviceId,
      makeActivityLog,
      regionalTaxRegistry,
      session.fullName,
      session.token,
      updateWorkspaceById,
    ]
  );

  const createPendingQrOrder: AppContextValue['createPendingQrOrder'] = useCallback(
    (params) => {
      const ws = workspaces.find((w) => w.tenant.id === params.tenantId);
      if (!ws) throw new Error('Tenant tidak ditemukan.');
      const result = processOrderCheckout({
        tenant: ws.tenant,
        products: ws.products,
        recipes: ws.recipes,
        accounts: ws.accounts,
        cart: params.cart,
        orderSource: 'QR_SELF_ORDER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: params.customerName,
        tableId: params.tableId,
        tableNumber: params.tableNumber,
        markPaidImmediately: false,
        journalSeqStart: ws.journalEntries.length + 1,
        regionalTaxRegistry,
      });

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        orders: [result.order, ...prev.orders],
      }));

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueOfflineTransaction({
          source: 'QR_SELF_ORDER',
          tenantId: ws.tenant.id,
          orderNumber: result.order.orderNumber,
          summary: `Meja ${params.tableNumber} · ${params.customerName}`,
          grandTotal: result.order.grandTotal,
        });
        void saveOfflineTransactionRecord(
          buildIndexedDbOfflineTransaction({
            tenantId: ws.tenant.id,
            source: 'QR_SELF_ORDER',
            order: result.order,
            inventoryMovements: [],
            journalEntries: [],
          })
        );
      }

      return result.order;
    },
    [regionalTaxRegistry, updateWorkspaceById, workspaces]
  );

  const finalizeQrOrderViaWebhook: AppContextValue['finalizeQrOrderViaWebhook'] = useCallback(
    (params) => {
      const ws = workspaces.find((w) => w.tenant.id === params.tenantId);
      if (!ws) return null;
      const targetOrder = ws.orders.find((o) => o.id === params.orderId);
      if (!targetOrder) return null;
      if (targetOrder.paymentStatus === 'PAID') return targetOrder;

      const payment = {
        id: `pay-${targetOrder.id}`,
        tenantId: ws.tenant.id,
        orderId: targetOrder.id,
        paymentMethod: 'QRIS_DYNAMIC' as const,
        amountPaid: targetOrder.grandTotal,
        mdrFee: params.mdrFee,
        gatewayRefId: params.gatewayRefId,
        paidAt: params.paidAt,
      };

      const paidOrder: Order = {
        ...targetOrder,
        paymentStatus: 'PAID',
        kitchenStatus: 'PENDING',
        payment,
      };

      // Deduct recipe/retail stock and post balanced journals
      const checkoutStock = processOrderCheckout({
        tenant: ws.tenant,
        products: ws.products,
        recipes: ws.recipes,
        accounts: ws.accounts,
        cart: targetOrder.items.map((i) => ({
          productId: i.productId,
          qty: Number(i.qty),
          notes: i.notes,
        })),
        orderSource: 'QR_SELF_ORDER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: targetOrder.customerName,
        tableId: targetOrder.tableId,
        tableNumber: targetOrder.tableNumber,
        markPaidImmediately: false,
        journalSeqStart: ws.journalEntries.length + 1,
      });

      const newJournals = createSaleJournalEntries({
        tenantId: ws.tenant.id,
        order: paidOrder,
        payment,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: checkoutStock.updatedProducts,
        inventoryMovements: [...checkoutStock.newInventoryMovements, ...prev.inventoryMovements],
        orders: prev.orders.map((o) => (o.id === paidOrder.id ? paidOrder : o)),
        journalEntries: [...newJournals, ...prev.journalEntries],
      }));

      const shouldBufferQrTx =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        normalizeWorkspaceSyncPolicy(ws.tenant.settings?.syncPolicy).mode === 'DAILY_SCHEDULED';
      if (shouldBufferQrTx) {
        enqueueOfflineTransaction({
          source: 'QR_SELF_ORDER',
          tenantId: ws.tenant.id,
          orderNumber: paidOrder.orderNumber,
          summary: `QRIS Lunas · Meja ${paidOrder.tableNumber || '-'} · ${paidOrder.customerName}`,
          grandTotal: paidOrder.grandTotal,
        });
        void saveOfflineTransactionRecord(
          buildIndexedDbOfflineTransaction({
            tenantId: ws.tenant.id,
            source: 'QR_SELF_ORDER',
            order: paidOrder,
            inventoryMovements: checkoutStock.newInventoryMovements,
            journalEntries: newJournals,
          })
        );
      }

      // Trigger Cashier Auto-Print Queue
      if (ws.tenant.settings.autoPrintQrOrders) {
        setAutoPrintQueue((q) => [
          {
            id: `ap-${paidOrder.id}`,
            order: paidOrder,
            tenantName: ws.tenant.name,
            receivedAt: params.paidAt,
          },
          ...q,
        ]);
      }

      return paidOrder;
    },
    [updateWorkspaceById, workspaces]
  );

  const dismissAutoPrint = useCallback((id: string) => {
    setAutoPrintQueue((q) => q.filter((item) => item.id !== id));
  }, []);

  const markReceiptPrinted = useCallback(
    (tenantId: string, orderId: string) => {
      updateWorkspaceById(tenantId, (prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, isReceiptPrinted: true } : o)),
      }));
    },
    [updateWorkspaceById]
  );

  const updateKitchenStatus = useCallback(
    (tenantId: string, orderId: string, status: KitchenStatus) => {
      updateWorkspaceById(tenantId, (prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, kitchenStatus: status } : o)),
      }));
      void publishRealtimeClientEvent({
        channel: `tenant:${tenantId}`,
        type: 'KITCHEN_TICKET_UPDATE',
        payload: {
          tenantId,
          orderId,
          kitchenStatus: status,
        },
        authToken: session.token,
      });
      void fetch(`/api/kitchen/tickets/${orderId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
        },
        body: JSON.stringify({ kitchenStatus: status }),
      }).catch(() => {});
    },
    [session.token, updateWorkspaceById]
  );

  const recordOperationalExpense: AppContextValue['recordOperationalExpense'] = useCallback(
    (params) => {
      const ws = activeWorkspace;
      const lockStatus = isDateInLockedPeriod(params.expenseDate, ws.closedAccountingPeriods);
      if (lockStatus.locked) {
        throw new Error(lockStatus.message || 'Periode akuntansi untuk tanggal ini sudah dikunci.');
      }
      const wh = calculateWithholdingTax(params.amount, params.withholdingTaxType);
      const expense: OperationalExpense = {
        id: `exp-${Date.now()}`,
        tenantId: ws.tenant.id,
        expenseAccountId: params.expenseAccountId,
        paymentAccountId: params.paymentAccountId,
        expenseDate: params.expenseDate,
        description: params.description.trim(),
        amount: new Decimal(params.amount).toFixed(4),
        withholdingTaxType: params.withholdingTaxType,
        withholdingTaxAmount: wh.withheldAmount,
        customAttributes: params.customAttributes ?? {},
        createdAt: new Date().toISOString(),
      };

      const journal = createExpenseJournalEntry({
        tenantId: ws.tenant.id,
        expense,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });

      const expLog = makeActivityLog(
        ws.tenant.id,
        'EXPENSE_RECORD',
        `Input biaya operasional: ${expense.description} — Rp${new Decimal(expense.amount).toFixed(0)}`
      );

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        expenses: [expense, ...prev.expenses],
        journalEntries: [journal, ...prev.journalEntries],
        activityLogs: [expLog, ...(prev.activityLogs ?? [])].slice(0, 300),
      }));

      void publishRealtimeClientEvent({
        channel: `tenant:${ws.tenant.id}`,
        type: 'WORKSPACE_LIVE_DELTA',
        payload: {
          originDeviceId: localDeviceId,
          tenantId: ws.tenant.id,
          action: 'EXPENSE',
          actorName: session.fullName || 'Pemilik',
          expenses: [expense],
          journalEntries: [journal],
          emittedAt: new Date().toISOString(),
        },
        authToken: session.token,
      });

      return expense;
    },
    [activeWorkspace, localDeviceId, makeActivityLog, session.fullName, session.token, updateWorkspaceById]
  );

  const quickAdjustProductStock: AppContextValue['quickAdjustProductStock'] = useCallback(
    (params) => {
      const ws = activeWorkspace;
      const target = ws.products.find((p) => p.id === params.productId);
      if (!target) return { ok: false, error: 'Barang tidak ditemukan.' };
      if (!Number.isFinite(params.delta) || params.delta === 0) {
        return { ok: false, error: 'Perubahan stok tidak boleh 0.' };
      }
      const currentDec = new Decimal(target.stockQty || '0');
      const nextRaw = currentDec.plus(new Decimal(params.delta));
      if (nextRaw.lt(0)) {
        return { ok: false, error: 'Stok tidak boleh menjadi negatif.' };
      }
      const nextSplit = applyStockDeltaToSplit({
        product: target,
        delta: new Decimal(params.delta).toFixed(4),
      });
      const movement: InventoryMovement = {
        id: `mov-adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId: ws.tenant.id,
        productId: target.id,
        movementType: 'OPNAME_ADJ',
        qtyChange: new Decimal(params.delta).toFixed(4),
        unitCost: target.costPriceAvg || '0.0000',
        referenceId: null,
        reasonCode: params.delta > 0 ? 'OPNAME_SURPLUS' : 'CORRECTION',
        notes: params.reason?.trim() || `Penyesuaian cepat stok (${params.delta > 0 ? '+' : ''}${params.delta} ${target.unit})`,
        actorName: session.fullName || session.email || 'Pemilik',
        createdAt: new Date().toISOString(),
      };
      const log = makeActivityLog(
        ws.tenant.id,
        'STOCK_OPNAME',
        `Penyesuaian cepat stok ${target.name}: ${params.delta > 0 ? '+' : ''}${params.delta} ${target.unit}`
      );
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === target.id
            ? {
                ...p,
                stockQty: nextSplit.stockQty,
                warehouseQty: nextSplit.warehouseQty,
                shelfQty: nextSplit.shelfQty,
              }
            : p
        ),
        inventoryMovements: [movement, ...prev.inventoryMovements],
        activityLogs: [log, ...(prev.activityLogs ?? [])].slice(0, 300),
      }));
      void publishRealtimeClientEvent({
        channel: `tenant:${ws.tenant.id}`,
        type: 'WORKSPACE_LIVE_DELTA',
        payload: {
          originDeviceId: localDeviceId,
          tenantId: ws.tenant.id,
          action: 'STOCK_UPDATE',
          actorName: session.fullName || 'Pemilik',
          inventoryMovements: [movement],
          stockUpdates: [
            {
              productId: target.id,
              stockQty: nextSplit.stockQty,
              warehouseQty: nextSplit.warehouseQty,
              shelfQty: nextSplit.shelfQty,
            },
          ],
          emittedAt: new Date().toISOString(),
        },
        authToken: session.token,
      });
      return { ok: true, newStock: nextSplit.stockQty };
    },
    [activeWorkspace, localDeviceId, makeActivityLog, session.email, session.fullName, session.token, updateWorkspaceById]
  );

  const saveRecurringExpense: AppContextValue['saveRecurringExpense'] = useCallback(
    (tpl) => {
      const ws = activeWorkspace;
      const nowIso = new Date().toISOString();
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const list = prev.recurringExpenses ?? [];
        if (tpl.id && list.some((r) => r.id === tpl.id)) {
          return {
            ...prev,
            recurringExpenses: list.map((r) =>
              r.id === tpl.id
                ? {
                    ...r,
                    name: tpl.name.trim(),
                    expenseAccountId: tpl.expenseAccountId,
                    paymentAccountId: tpl.paymentAccountId,
                    amount: new Decimal(tpl.amount || '0').toFixed(4),
                    dueDayOfMonth: Math.min(28, Math.max(1, Number(tpl.dueDayOfMonth) || 1)),
                    isActive: tpl.isActive,
                    notes: tpl.notes,
                  }
                : r
            ),
          };
        }
        const created: RecurringExpenseTemplate = {
          id: tpl.id || `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tenantId: ws.tenant.id,
          name: tpl.name.trim(),
          expenseAccountId: tpl.expenseAccountId,
          paymentAccountId: tpl.paymentAccountId,
          amount: new Decimal(tpl.amount || '0').toFixed(4),
          dueDayOfMonth: Math.min(28, Math.max(1, Number(tpl.dueDayOfMonth) || 1)),
          lastPaidMonth: tpl.lastPaidMonth ?? null,
          isActive: tpl.isActive,
          notes: tpl.notes,
          createdAt: nowIso,
        };
        return {
          ...prev,
          recurringExpenses: [created, ...list],
        };
      });
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const deleteRecurringExpense: AppContextValue['deleteRecurringExpense'] = useCallback(
    (id) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        recurringExpenses: (prev.recurringExpenses ?? []).filter((r) => r.id !== id),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const payRecurringExpenseNow: AppContextValue['payRecurringExpenseNow'] = useCallback(
    (id, targetMonthKey) => {
      const ws = activeWorkspace;
      const tpl = (ws.recurringExpenses ?? []).find((r) => r.id === id);
      if (!tpl) return { ok: false, error: 'Jadwal biaya rutin tidak ditemukan.' };
      const todayIso = new Date().toISOString().slice(0, 10);
      const monthKey = targetMonthKey || todayIso.slice(0, 7);
      const expenseDate =
        monthKey === todayIso.slice(0, 7)
          ? todayIso
          : `${monthKey}-${String(Math.min(28, Math.max(1, tpl.dueDayOfMonth))).padStart(2, '0')}`;
      const lockCheck = isDateInLockedPeriod(expenseDate, ws.closedAccountingPeriods);
      if (lockCheck.locked) {
        return { ok: false, error: lockCheck.message || 'Periode akuntansi bulan ini sudah dikunci.' };
      }

      const expense: OperationalExpense = {
        id: `exp-rec-${Date.now()}`,
        tenantId: ws.tenant.id,
        expenseAccountId: tpl.expenseAccountId,
        paymentAccountId: tpl.paymentAccountId,
        expenseDate,
        description: `${tpl.name} (${monthKey})`,
        amount: new Decimal(tpl.amount || '0').toFixed(4),
        withholdingTaxType: 'NONE',
        withholdingTaxAmount: '0.0000',
        customAttributes: { recurringTemplateId: tpl.id },
        createdAt: new Date().toISOString(),
      };
      const journal = createExpenseJournalEntry({
        tenantId: ws.tenant.id,
        expense,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      const expLog = makeActivityLog(
        ws.tenant.id,
        'EXPENSE_RECORD',
        `Bayar biaya rutin 1-klik: ${expense.description} · Rp${new Decimal(expense.amount).toFixed(0)}`
      );
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        expenses: [expense, ...prev.expenses],
        journalEntries: [journal, ...prev.journalEntries],
        recurringExpenses: (prev.recurringExpenses ?? []).map((r) =>
          r.id === tpl.id ? { ...r, lastPaidMonth: monthKey } : r
        ),
        activityLogs: [expLog, ...(prev.activityLogs ?? [])].slice(0, 300),
      }));
      return { ok: true };
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const lockAccountingPeriod: AppContextValue['lockAccountingPeriod'] = useCallback(
    (monthKey, notes) => {
      const ws = activeWorkspace;
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        return { ok: false, error: 'Format bulan tidak valid (YYYY-MM).' };
      }
      if ((ws.closedAccountingPeriods ?? []).some((p) => p.monthKey === monthKey)) {
        return { ok: false, error: `Periode ${monthKey} sudah dikunci.` };
      }
      const readiness = evaluateMonthlyClosingReadiness({
        monthKey,
        orders: ws.orders,
        expenses: ws.expenses,
        cashierShifts: ws.cashierShifts,
        recurringExpenses: ws.recurringExpenses,
        closedPeriods: ws.closedAccountingPeriods,
      });
      const record: ClosedAccountingPeriod = {
        monthKey,
        closedAt: new Date().toISOString(),
        closedBy: session.fullName || session.email || 'Pemilik Usaha',
        netProfitSnapshot: readiness.estimatedNetProfit,
        totalRevenueSnapshot: readiness.monthRevenue,
        notes: notes?.trim() || undefined,
      };
      const log = makeActivityLog(
        ws.tenant.id,
        'ACCOUNTING_ACTION',
        `Tutup Buku & Kunci Periode Akuntansi ${monthKey}`
      );
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        closedAccountingPeriods: [record, ...(prev.closedAccountingPeriods ?? [])].sort((a, b) =>
          b.monthKey.localeCompare(a.monthKey)
        ),
        activityLogs: [log, ...(prev.activityLogs ?? [])].slice(0, 300),
      }));
      return { ok: true };
    },
    [activeWorkspace, makeActivityLog, session.email, session.fullName, updateWorkspaceById]
  );

  const unlockAccountingPeriod: AppContextValue['unlockAccountingPeriod'] = useCallback(
    (monthKey) => {
      const ws = activeWorkspace;
      const log = makeActivityLog(
        ws.tenant.id,
        'ACCOUNTING_ACTION',
        `Buka kunci periode akuntansi ${monthKey}`
      );
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        closedAccountingPeriods: (prev.closedAccountingPeriods ?? []).filter(
          (p) => p.monthKey !== monthKey
        ),
        activityLogs: [log, ...(prev.activityLogs ?? [])].slice(0, 300),
      }));
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const runMonthlyDepreciation = useCallback(() => {
    const ws = activeWorkspace;
    const today = new Date().toISOString().slice(0, 10);
    const batch = createMonthlyDepreciationBatch({
      tenantId: ws.tenant.id,
      assets: ws.fixedAssets,
      accounts: ws.accounts,
      entryDate: today,
      entrySeq: ws.journalEntries.length + 1,
    });

    if (batch.journalEntry) {
      const je = batch.journalEntry;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        fixedAssets: batch.updatedAssets,
        journalEntries: [je, ...prev.journalEntries],
      }));
    }

    return {
      count: ws.fixedAssets.filter((a) => a.status === 'ACTIVE').length,
      totalDepreciation: batch.totalDepreciation,
    };
  }, [activeWorkspace, updateWorkspaceById]);

  const reverseJournal = useCallback(
    (journalEntryId: string, reason: string) => {
      const ws = activeWorkspace;
      const original = ws.journalEntries.find((j) => j.id === journalEntryId);
      if (!original || original.status === 'REVERSED') return;

      const reversal = createReversingJournalEntry({
        original,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
        reason,
      });

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        journalEntries: [
          reversal,
          ...prev.journalEntries.map((j) =>
            j.id === journalEntryId ? { ...j, status: 'REVERSED' as const } : j
          ),
        ],
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const addCustomField = useCallback(
    (field: Omit<CustomFieldDefinition, 'id' | 'tenantId'>) => {
      const ws = activeWorkspace;
      const created: CustomFieldDefinition = {
        ...field,
        id: `cf-${Date.now()}`,
        tenantId: ws.tenant.id,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        customFields: [...prev.customFields, created],
      }));
      void fetch('/api/custom-fields', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
        },
        body: JSON.stringify({ ...field, tenantId: ws.tenant.id }),
      }).catch(() => {});
    },
    [activeWorkspace, session.token, updateWorkspaceById]
  );

  const removeCustomField = useCallback(
    (fieldId: string) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        customFields: prev.customFields.filter((f) => f.id !== fieldId),
      }));
      void fetch(`/api/custom-fields/${encodeURIComponent(fieldId)}?tenantId=${encodeURIComponent(ws.tenant.id)}`, {
        method: 'DELETE',
        headers: session.token ? { Authorization: `Bearer ${session.token}` } : {},
      }).catch(() => {});
    },
    [activeWorkspace, session.token, updateWorkspaceById]
  );

  const updateOperationalExpense: AppContextValue['updateOperationalExpense'] = useCallback(
    (expenseId, patch) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        expenses: prev.expenses.map((exp) =>
          exp.id === expenseId ? { ...exp, ...patch } : exp
        ),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const voidOperationalExpense = useCallback(
    (expenseId: string, reason: string) => {
      const ws = activeWorkspace;
      const originalJe = ws.journalEntries.find(
        (j) => j.sourceModule === 'EXPENSE' && j.sourceId === expenseId && j.status !== 'REVERSED'
      );
      const reversal = originalJe
        ? createReversingJournalEntry({
            original: originalJe,
            accounts: ws.accounts,
            entrySeq: ws.journalEntries.length + 1,
            reason: reason || 'Pembatalan biaya operasional',
          })
        : null;

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== expenseId),
        journalEntries: reversal
          ? [
              reversal,
              ...prev.journalEntries.map((j) =>
                j.id === originalJe?.id ? { ...j, status: 'REVERSED' as const } : j
              ),
            ]
          : prev.journalEntries,
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const addCategory = useCallback(
    (name: string): Category => {
      const ws = activeWorkspace;
      const created: Category = {
        id: `cat-${Date.now()}`,
        tenantId: ws.tenant.id,
        name: name.trim(),
        sortOrder: ws.categories.length + 1,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const nextCategories = [...prev.categories, created];
        const nextTaxonomy = mergePresetTaxonomyWithExisting(
          prev.tenant.vertical,
          [created],
          getEffectiveTaxonomy(prev)
        );
        return {
          ...prev,
          categories: nextCategories,
          taxonomy: nextTaxonomy,
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menambahkan kategori "${created.name}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
      return created;
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const updateCategory = useCallback(
    (categoryId: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        categories: prev.categories.map((c) => (c.id === categoryId ? { ...c, name: clean } : c)),
        activityLogs: [
          makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Mengubah nama kategori menjadi "${clean}"`),
          ...(prev.activityLogs ?? []),
        ],
      }));
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        const nextTaxonomy = syncFlatArraysFromItems({
          ...eff,
          productTypeItems: (eff.productTypeItems ?? []).filter((pt) => pt.categoryId !== categoryId),
          brandItems: (eff.brandItems ?? []).filter((b) => b.categoryId !== categoryId),
          sizeItems: (eff.sizeItems ?? []).filter((s) => s.categoryId !== categoryId),
          unitItems: (eff.unitItems ?? []).filter((u) => u.categoryId !== categoryId),
        });
        return {
          ...prev,
          categories: prev.categories.filter((c) => c.id !== categoryId),
          taxonomy: nextTaxonomy,
          products: prev.products.map((p) =>
            p.categoryId === categoryId ? { ...p, categoryId: null } : p
          ),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menghapus kategori ID ${categoryId}`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const addTaxonomyValue: AppContextValue['addTaxonomyValue'] = useCallback(
    (kind, rawValue) => {
      const clean = rawValue.trim();
      if (!clean) return;
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const effective = getEffectiveTaxonomy(prev);
        const nextValues = mergeUniqueTaxonomyValues(effective[kind], [clean]);
        return {
          ...prev,
          taxonomy: {
            ...effective,
            [kind]: nextValues,
          },
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menambahkan master ${kind} "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const removeTaxonomyValue: AppContextValue['removeTaxonomyValue'] = useCallback(
    (kind, valueToRemove) => {
      const ws = activeWorkspace;
      const needle = valueToRemove.trim().toLowerCase();
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const effective = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: {
            ...effective,
            [kind]: effective[kind].filter((v) => v.trim().toLowerCase() !== needle),
          },
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menghapus master ${kind} "${valueToRemove}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  // Structured Hierarchical Taxonomy CRUD (Kategori -> Jenis -> Merek / Ukuran / Satuan)
  const addProductTypeItem: AppContextValue['addProductTypeItem'] = useCallback(
    (input) => {
      const clean = input.name.trim();
      if (!clean || !input.categoryId) return null;
      const ws = activeWorkspace;
      const created: TaxonomyProductType = {
        id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        categoryId: input.categoryId,
        name: clean,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        const exists = (eff.productTypeItems ?? []).some(
          (i) => i.categoryId === input.categoryId && i.name.trim().toLowerCase() === clean.toLowerCase()
        );
        if (exists) return prev;
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            productTypeItems: [created, ...(eff.productTypeItems ?? [])],
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menambahkan jenis "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
      return created;
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const updateProductTypeItem: AppContextValue['updateProductTypeItem'] = useCallback(
    (id, patch) => {
      const clean = patch.name.trim();
      if (!clean || !patch.categoryId) return;
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            productTypeItems: (eff.productTypeItems ?? []).map((item) =>
              item.id === id ? { ...item, categoryId: patch.categoryId, name: clean } : item
            ),
            brandItems: (eff.brandItems ?? []).map((b) =>
              b.productTypeId === id ? { ...b, categoryId: patch.categoryId } : b
            ),
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Memperbarui jenis menjadi "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const deleteProductTypeItem: AppContextValue['deleteProductTypeItem'] = useCallback(
    (id) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            productTypeItems: (eff.productTypeItems ?? []).filter((item) => item.id !== id),
            brandItems: (eff.brandItems ?? []).filter((b) => b.productTypeId !== id),
            sizeItems: (eff.sizeItems ?? []).filter((s) => s.productTypeId !== id),
            unitItems: (eff.unitItems ?? []).filter((u) => u.productTypeId !== id),
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menghapus jenis ID ${id}`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const addBrandItem: AppContextValue['addBrandItem'] = useCallback(
    (input) => {
      const clean = input.name.trim();
      if (!clean || !input.categoryId) return null;
      const ws = activeWorkspace;
      const created: TaxonomyBrand = {
        id: `br-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        categoryId: input.categoryId,
        productTypeId: input.productTypeId || null,
        name: clean,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        const exists = (eff.brandItems ?? []).some(
          (i) =>
            i.categoryId === input.categoryId &&
            i.productTypeId === (input.productTypeId || null) &&
            i.name.trim().toLowerCase() === clean.toLowerCase()
        );
        if (exists) return prev;
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            brandItems: [created, ...(eff.brandItems ?? [])],
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menambahkan merek "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
      return created;
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const updateBrandItem: AppContextValue['updateBrandItem'] = useCallback(
    (id, patch) => {
      const clean = patch.name.trim();
      if (!clean || !patch.categoryId) return;
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            brandItems: (eff.brandItems ?? []).map((item) =>
              item.id === id
                ? { ...item, categoryId: patch.categoryId, productTypeId: patch.productTypeId || null, name: clean }
                : item
            ),
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Memperbarui merek menjadi "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const deleteBrandItem: AppContextValue['deleteBrandItem'] = useCallback(
    (id) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            brandItems: (eff.brandItems ?? []).filter((item) => item.id !== id),
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menghapus merek ID ${id}`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const addSizeItem: AppContextValue['addSizeItem'] = useCallback(
    (input) => {
      const clean = input.label.trim();
      if (!clean) return null;
      const ws = activeWorkspace;
      const created: TaxonomySize = {
        id: `sz-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        categoryId: input.categoryId || null,
        productTypeId: input.productTypeId || null,
        label: clean,
        measurementUnit: input.measurementUnit?.trim() || inferMeasurementUnit(clean),
      };
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        const exists = (eff.sizeItems ?? []).some(
          (i) =>
            i.categoryId === (input.categoryId || null) &&
            i.productTypeId === (input.productTypeId || null) &&
            i.label.trim().toLowerCase() === clean.toLowerCase()
        );
        if (exists) return prev;
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            sizeItems: [created, ...(eff.sizeItems ?? [])],
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menambahkan ukuran/berat "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
      return created;
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const updateSizeItem: AppContextValue['updateSizeItem'] = useCallback(
    (id, patch) => {
      const clean = patch.label.trim();
      if (!clean) return;
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            sizeItems: (eff.sizeItems ?? []).map((item) =>
              item.id === id
                ? {
                    ...item,
                    categoryId: patch.categoryId || null,
                    productTypeId: patch.productTypeId || null,
                    label: clean,
                    measurementUnit: patch.measurementUnit?.trim() || inferMeasurementUnit(clean),
                  }
                : item
            ),
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Memperbarui ukuran/berat menjadi "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const deleteSizeItem: AppContextValue['deleteSizeItem'] = useCallback(
    (id) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            sizeItems: (eff.sizeItems ?? []).filter((item) => item.id !== id),
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menghapus ukuran/berat ID ${id}`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const addUnitItem: AppContextValue['addUnitItem'] = useCallback(
    (input) => {
      const clean = input.name.trim();
      if (!clean) return null;
      const ws = activeWorkspace;
      const created: TaxonomyUnit = {
        id: `unit-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        categoryId: input.categoryId || null,
        productTypeId: input.productTypeId || null,
        name: clean,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        const exists = (eff.unitItems ?? []).some(
          (i) =>
            i.categoryId === (input.categoryId || null) &&
            i.productTypeId === (input.productTypeId || null) &&
            i.name.trim().toLowerCase() === clean.toLowerCase()
        );
        if (exists) return prev;
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            unitItems: [created, ...(eff.unitItems ?? [])],
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menambahkan satuan "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
      return created;
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const updateUnitItem: AppContextValue['updateUnitItem'] = useCallback(
    (id, patch) => {
      const clean = patch.name.trim();
      if (!clean) return;
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            unitItems: (eff.unitItems ?? []).map((item) =>
              item.id === id
                ? {
                    ...item,
                    categoryId: patch.categoryId || null,
                    productTypeId: patch.productTypeId || null,
                    name: clean,
                  }
                : item
            ),
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Memperbarui satuan menjadi "${clean}"`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const deleteUnitItem: AppContextValue['deleteUnitItem'] = useCallback(
    (id) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const eff = getEffectiveTaxonomy(prev);
        return {
          ...prev,
          taxonomy: syncFlatArraysFromItems({
            ...eff,
            presetVersion: CURRENT_TAXONOMY_PRESET_VERSION,
            unitItems: (eff.unitItems ?? []).filter((item) => item.id !== id),
          }),
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'CATALOG_CHANGE', `Menghapus satuan ID ${id}`),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  // Purchase Order (PO) Lifecycle & Atomic PO-to-Stock Conversion
  const createPurchaseOrder: AppContextValue['createPurchaseOrder'] = useCallback(
    (po) => {
      const ws = activeWorkspace;
      const stamped: PurchaseOrder = {
        ...po,
        tenantId: ws.tenant.id,
        createdByName: po.createdByName || session.fullName || 'Pengguna',
      };
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        purchaseOrders: [stamped, ...(prev.purchaseOrders ?? [])],
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'PURCHASE_ORDER',
            `Membuat Purchase Order ${stamped.poNumber} ke ${stamped.supplierName} (${stamped.items.length} item · Rp${new Decimal(stamped.totalEstimatedCost).toFixed(0)})`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
      return stamped;
    },
    [activeWorkspace, makeActivityLog, session.fullName, updateWorkspaceById]
  );

  const updatePurchaseOrderStatus: AppContextValue['updatePurchaseOrderStatus'] = useCallback(
    (poId, status) => {
      const ws = activeWorkspace;
      const target = (ws.purchaseOrders ?? []).find((p) => p.id === poId);
      if (!target) return;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        purchaseOrders: (prev.purchaseOrders ?? []).map((p) =>
          p.id === poId ? { ...p, status } : p
        ),
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'PURCHASE_ORDER',
            `Mengubah status PO ${target.poNumber} menjadi ${status}`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const receivePurchaseOrderToStock: AppContextValue['receivePurchaseOrderToStock'] = useCallback(
    (params) => {
      const ws = activeWorkspace;
      const po = (ws.purchaseOrders ?? []).find((p) => p.id === params.poId);
      if (!po) throw new Error('Purchase Order tidak ditemukan.');
      if (po.status === 'RECEIVED') throw new Error('Purchase Order ini sudah diterima ke stok.');

      const now = new Date().toISOString();
      const updatedProductMap = new Map(ws.products.map((p) => [p.id, { ...p }]));
      const newMovements: InventoryMovement[] = [];
      const newJournals: typeof ws.journalEntries = [];
      let totalPurchase = new Decimal(0);
      let updatedPriceCount = 0;
      let seq = ws.journalEntries.length + 1;

      for (const item of po.items) {
        const prod = updatedProductMap.get(item.productId);
        if (!prod) continue;
        const itemUnitCost = item.unitCostEstimate ?? item.unitCost ?? '0';
        const calc = calculateRestockMovingAverage({
          currentQty: prod.stockQty,
          currentAvgCost: prod.costPriceAvg,
          addedQty: item.orderedQty,
          purchaseUnitCost: itemUnitCost,
        });
        prod.stockQty = calc.newQty;
        prod.costPriceAvg = calc.newAvgCost;
        const overrideRaw = params.sellingPriceOverrides?.[prod.id];
        if (overrideRaw !== undefined && prod.itemType !== 'RAW_MATERIAL') {
          try {
            const overrideDec = new Decimal(overrideRaw || '0');
            const prevSellDec = new Decimal(prod.sellingPrice || '0');
            if (overrideDec.gt(0) && !overrideDec.eq(prevSellDec)) {
              prod.sellingPrice = overrideDec.toFixed(4);
              updatedPriceCount += 1;
            }
          } catch {
            // ignore invalid price override
          }
        }
        totalPurchase = totalPurchase.plus(new Decimal(calc.totalPurchaseValue));

        newMovements.push({
          id: `mov-po-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          tenantId: ws.tenant.id,
          productId: prod.id,
          movementType: 'IN_PURCHASE',
          qtyChange: new Decimal(item.orderedQty).toFixed(4),
          unitCost: new Decimal(itemUnitCost).toFixed(4),
          referenceId: params.receiptNumber?.trim() || po.poNumber,
          notes: params.notes?.trim() || `Penerimaan barang dari ${po.poNumber}`,
          receiptImageUrl: params.receiptImageUrl || undefined,
          receiptNumber: params.receiptNumber?.trim() || po.poNumber,
          supplierName: po.supplierName,
          actorName: session.fullName || 'Pengguna',
          createdAt: now,
        });

        if (new Decimal(calc.totalPurchaseValue).gt(0)) {
          newJournals.push(
            createInventoryPurchaseJournalEntry({
              tenantId: ws.tenant.id,
              productName: `${prod.name} (${po.poNumber})`,
              addedQty: item.orderedQty,
              unit: prod.unit,
              totalPurchaseValue: calc.totalPurchaseValue,
              paymentAccountCode: params.paymentAccountCode,
              accounts: ws.accounts,
              entrySeq: seq++,
            })
          );
        }
      }

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: prev.products.map((p) => updatedProductMap.get(p.id) ?? p),
        inventoryMovements: [...newMovements, ...prev.inventoryMovements],
        journalEntries: [...newJournals, ...prev.journalEntries],
        purchaseOrders: (prev.purchaseOrders ?? []).map((p) =>
          p.id === po.id ? { ...p, status: 'RECEIVED', receivedAt: now } : p
        ),
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'PURCHASE_ORDER',
            `Penerimaan barang PO ${po.poNumber} (${po.supplierName}) · ${newMovements.length} item masuk stok · Total Rp${totalPurchase.toFixed(0)}${
              updatedPriceCount > 0 ? ` · ${updatedPriceCount} harga jual diperbarui` : ''
            }`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));

      return {
        itemCount: newMovements.length,
        totalPurchaseValue: totalPurchase.toFixed(4),
        updatedPriceCount,
      };
    },
    [activeWorkspace, makeActivityLog, session.fullName, updateWorkspaceById]
  );

  const updateReceiptDesign: AppContextValue['updateReceiptDesign'] = useCallback(
    (design) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        tenant: {
          ...prev.tenant,
          settings: {
            ...prev.tenant.settings,
            receiptDesign: design,
          },
        },
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'SETTINGS_UPDATE',
            'Memperbarui desain tata letak struk thermal (Receipt Designer)'
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const applyCommonCategoryPresets: AppContextValue['applyCommonCategoryPresets'] = useCallback(
    (categoryNames) => {
      const ws = activeWorkspace;
      const existingLower = new Set(ws.categories.map((c) => c.name.trim().toLowerCase()));
      const toCreate: Category[] = [];
      let sortBase = ws.categories.length;

      for (const rawName of categoryNames) {
        const clean = rawName.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (existingLower.has(key)) continue;
        const matchedGroup = findMatchingPresetGroup(ws.tenant.vertical, clean);
        const aliasExists = matchedGroup?.aliases?.some((a) =>
          existingLower.has(a.trim().toLowerCase())
        );
        if (aliasExists) continue;
        existingLower.add(key);
        sortBase += 1;
        toCreate.push({
          id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}-${sortBase}`,
          tenantId: ws.tenant.id,
          name: clean,
          sortOrder: sortBase,
        });
      }

      updateWorkspaceById(ws.tenant.id, (prev) => {
        const nextCategories = [...prev.categories, ...toCreate];
        const nextTaxonomy = mergePresetTaxonomyWithExisting(
          prev.tenant.vertical,
          nextCategories,
          getEffectiveTaxonomy(prev)
        );
        return {
          ...prev,
          categories: nextCategories,
          taxonomy: nextTaxonomy,
          activityLogs: [
            makeActivityLog(
              ws.tenant.id,
              'CATALOG_CHANGE',
              toCreate.length > 0
                ? `Menambahkan ${toCreate.length} kategori preset umum beserta struktur Jenis, Merek, Ukuran & Satuan`
                : 'Memperbarui struktur preset Jenis, Merek, Ukuran & Satuan pada kategori yang sudah ada'
            ),
            ...(prev.activityLogs ?? []),
          ],
        };
      });

      return toCreate.length;
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const addProduct = useCallback(
    (product: Omit<Product, 'id' | 'tenantId' | 'createdAt'>): Product => {
      const ws = activeWorkspace;
      const now = new Date().toISOString();
      const created: Product = {
        ...product,
        id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        tenantId: ws.tenant.id,
        createdAt: now,
      };

      const initialQtyDec = new Decimal(created.stockQty || '0');
      const hasInitialReceipt = Boolean(
        created.purchaseReceiptImageUrl || created.purchaseReceiptNumber || created.supplierName
      );
      const initialPurchaseMovement: InventoryMovement | null =
        hasInitialReceipt && initialQtyDec.gt(0)
          ? {
              id: `mov-in-init-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              tenantId: ws.tenant.id,
              productId: created.id,
              movementType: 'IN_PURCHASE',
              qtyChange: initialQtyDec.toFixed(4),
              unitCost: new Decimal(created.costPriceAvg || '0').toFixed(4),
              referenceId: created.purchaseReceiptNumber?.trim() || null,
              notes: 'Stok awal & bukti pembelian produk baru',
              receiptImageUrl: created.purchaseReceiptImageUrl,
              receiptNumber: created.purchaseReceiptNumber?.trim() || undefined,
              supplierName: created.supplierName?.trim() || undefined,
              actorName: session.fullName || 'Pengguna',
              createdAt: now,
            }
          : null;

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: [created, ...prev.products],
        inventoryMovements: initialPurchaseMovement
          ? [initialPurchaseMovement, ...prev.inventoryMovements]
          : prev.inventoryMovements,
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'CATALOG_CHANGE',
            `Menambahkan item baru "${created.name}" (${created.itemType})${
              created.purchaseReceiptImageUrl ? ' dengan foto bukti pembelian' : ''
            }`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
      return created;
    },
    [activeWorkspace, makeActivityLog, session.fullName, updateWorkspaceById]
  );

  const updateProduct: AppContextValue['updateProduct'] = useCallback(
    (productId, patch) => {
      const ws = activeWorkspace;
      const existing = ws.products.find((p) => p.id === productId);
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const updatedProducts = prev.products.map((p) =>
          p.id !== productId ? p : { ...p, ...patch }
        );
        // If a raw material's average cost changed, automatically recalculate dependent menu HPP
        const touched = updatedProducts.find((p) => p.id === productId);
        const logEntry = makeActivityLog(
          ws.tenant.id,
          'CATALOG_CHANGE',
          `Memperbarui item "${patch.name ?? existing?.name ?? productId}"`
        );
        if (touched && touched.itemType === 'RAW_MATERIAL' && patch.costPriceAvg !== undefined) {
          const affectedMenuIds = new Set(
            prev.recipes
              .filter((r) => r.ingredientProductId === productId)
              .map((r) => r.menuProductId)
          );
          if (affectedMenuIds.size > 0) {
            return {
              ...prev,
              products: updatedProducts.map((p) => {
                if (!affectedMenuIds.has(p.id)) return p;
                const bom = calculateBomUnitCost(p.id, prev.recipes, updatedProducts);
                return { ...p, costPriceAvg: bom.unitCost };
              }),
              activityLogs: [logEntry, ...(prev.activityLogs ?? [])],
            };
          }
        }
        return {
          ...prev,
          products: updatedProducts,
          activityLogs: [logEntry, ...(prev.activityLogs ?? [])],
        };
      });
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const deleteProduct = useCallback(
    (productId: string) => {
      const ws = activeWorkspace;
      const existing = ws.products.find((p) => p.id === productId);
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
        recipes: prev.recipes.filter(
          (r) => r.menuProductId !== productId && r.ingredientProductId !== productId
        ),
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'CATALOG_CHANGE',
            `Menghapus item "${existing?.name ?? productId}" dari katalog`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const restockInventoryItem: AppContextValue['restockInventoryItem'] = useCallback(
    (params) => {
      const ws = activeWorkspace;
      const target = ws.products.find((p) => p.id === params.productId);
      if (!target) throw new Error('Produk / bahan baku tidak ditemukan.');

      const calc = calculateRestockMovingAverage({
        currentQty: target.stockQty,
        currentAvgCost: target.costPriceAvg,
        addedQty: params.addedQty,
        purchaseUnitCost: params.unitPurchaseCost,
      });

      const cleanReceiptNo = params.receiptNumber?.trim() || undefined;
      const cleanSupplier = params.supplierName?.trim() || undefined;
      const cleanNotes = params.notes?.trim() || undefined;

      const movement: InventoryMovement = {
        id: `mov-in-${Date.now()}`,
        tenantId: ws.tenant.id,
        productId: target.id,
        movementType: 'IN_PURCHASE',
        qtyChange: new Decimal(params.addedQty).toFixed(4),
        unitCost: new Decimal(params.unitPurchaseCost).toFixed(4),
        referenceId: cleanReceiptNo ?? null,
        notes: cleanNotes,
        receiptImageUrl: params.receiptImageUrl || undefined,
        receiptNumber: cleanReceiptNo,
        supplierName: cleanSupplier,
        actorName: session.fullName || 'Pengguna',
        createdAt: new Date().toISOString(),
      };

      const journal = new Decimal(calc.totalPurchaseValue).gt(0)
        ? createInventoryPurchaseJournalEntry({
            tenantId: ws.tenant.id,
            productName: target.name,
            addedQty: params.addedQty,
            unit: target.unit,
            totalPurchaseValue: calc.totalPurchaseValue,
            paymentAccountCode: params.paymentAccountCode,
            accounts: ws.accounts,
            entrySeq: ws.journalEntries.length + 1,
          })
        : null;

      let updatedSellingPrice: string | undefined;
      if (params.newSellingPrice !== undefined && target.itemType !== 'RAW_MATERIAL') {
        try {
          const nextSell = new Decimal(params.newSellingPrice || '0');
          const currSell = new Decimal(target.sellingPrice || '0');
          if (nextSell.gt(0) && !nextSell.eq(currSell)) {
            updatedSellingPrice = nextSell.toFixed(4);
          }
        } catch {
          // ignore malformed selling price
        }
      }

      let updatedSecondarySellingPrice: string | undefined;
      if (
        params.newSecondaryUnitSellingPrice !== undefined &&
        target.itemType !== 'RAW_MATERIAL' &&
        target.secondaryUnit
      ) {
        try {
          const nextPackSell = new Decimal(params.newSecondaryUnitSellingPrice || '0');
          const currPackSell = new Decimal(target.secondaryUnitSellingPrice || '0');
          if (nextPackSell.gt(0) && !nextPackSell.eq(currPackSell)) {
            updatedSecondarySellingPrice = nextPackSell.toFixed(4);
          }
        } catch {
          // ignore malformed pack selling price
        }
      }

      const logSummary = `Restock / Kulakan "${target.name}" +${Number(params.addedQty)} ${target.unit}${
        cleanSupplier ? ` (${cleanSupplier})` : ''
      }${cleanReceiptNo ? ` · Nota ${cleanReceiptNo}` : ''}${
        updatedSellingPrice
          ? ` · Harga jual baru Rp${new Decimal(updatedSellingPrice).toFixed(0)}`
          : ''
      }${
        params.receiptImageUrl ? ' · Bukti Nota Terlampir' : ''
      }`;

      updateWorkspaceById(ws.tenant.id, (prev) => {
        const nextProducts = prev.products.map((p) => {
          if (p.id !== target.id) return p;
          const nextSplit = applyStockDeltaToSplit({
            product: p,
            delta: params.addedQty,
            preferredAddBucket: 'WAREHOUSE',
          });
          return {
            ...p,
            stockQty: calc.newQty,
            warehouseQty: nextSplit.warehouseQty,
            shelfQty: nextSplit.shelfQty,
            costPriceAvg: calc.newAvgCost,
            ...(updatedSellingPrice ? { sellingPrice: updatedSellingPrice } : {}),
            ...(updatedSecondarySellingPrice
              ? { secondaryUnitSellingPrice: updatedSecondarySellingPrice }
              : {}),
          };
        });
        // Sync dependent BOM menu HPP automatically when raw material Moving Average changes
        const affectedMenus = new Set(
          prev.recipes
            .filter((r) => r.ingredientProductId === target.id)
            .map((r) => r.menuProductId)
        );
        const finalProducts =
          affectedMenus.size > 0
            ? nextProducts.map((p) =>
                affectedMenus.has(p.id)
                  ? { ...p, costPriceAvg: calculateBomUnitCost(p.id, prev.recipes, nextProducts).unitCost }
                  : p
              )
            : nextProducts;

        return {
          ...prev,
          products: finalProducts,
          inventoryMovements: [movement, ...prev.inventoryMovements],
          journalEntries: journal ? [journal, ...prev.journalEntries] : prev.journalEntries,
          activityLogs: [
            makeActivityLog(ws.tenant.id, 'RESTOCK_PURCHASE', logSummary),
            ...(prev.activityLogs ?? []),
          ],
        };
      });

      const nextSplitPreview = applyStockDeltaToSplit({
        product: target,
        delta: params.addedQty,
        preferredAddBucket: 'WAREHOUSE',
      });
      void publishRealtimeClientEvent({
        channel: `tenant:${ws.tenant.id}`,
        type: 'WORKSPACE_LIVE_DELTA',
        payload: {
          originDeviceId: localDeviceId,
          tenantId: ws.tenant.id,
          action: 'STOCK_UPDATE',
          actorName: session.fullName || 'Pengguna',
          inventoryMovements: [movement],
          journalEntries: journal ? [journal] : [],
          stockUpdates: [
            {
              productId: target.id,
              stockQty: calc.newQty,
              warehouseQty: nextSplitPreview.warehouseQty,
              shelfQty: nextSplitPreview.shelfQty,
              costPriceAvg: calc.newAvgCost,
              ...(updatedSellingPrice ? { sellingPrice: updatedSellingPrice } : {}),
            },
          ],
          emittedAt: new Date().toISOString(),
        },
        authToken: session.token,
      });

      return {
        ...calc,
        updatedSellingPrice,
        updatedSecondarySellingPrice,
      };
    },
    [
      activeWorkspace,
      localDeviceId,
      makeActivityLog,
      session.fullName,
      session.token,
      updateWorkspaceById,
    ]
  );

  const adjustInventoryStock: AppContextValue['adjustInventoryStock'] = useCallback(
    (params) => {
      const ws = activeWorkspace;
      const target = ws.products.find((p) => p.id === params.productId);
      if (!target) return;

      const currentQty = new Decimal(target.stockQty || '0');
      const actualQty = Decimal.max(new Decimal(0), new Decimal(params.actualStockQty || '0'));
      const delta = actualQty.minus(currentQty);
      if (delta.isZero()) return;

      const movement: InventoryMovement = {
        id: `mov-opn-${Date.now()}`,
        tenantId: ws.tenant.id,
        productId: target.id,
        movementType: 'OPNAME_ADJ',
        qtyChange: delta.toFixed(4),
        unitCost: target.costPriceAvg,
        referenceId: null,
        reasonCode: params.reasonCode ?? (delta.gt(0) ? 'OPNAME_SURPLUS' : 'CORRECTION'),
        notes: params.notes?.trim() || undefined,
        actorName: session.fullName || 'Pengguna',
        createdAt: new Date().toISOString(),
      };

      const journal = createStockOpnameJournalEntry({
        tenantId: ws.tenant.id,
        productName: target.name,
        qtyDelta: delta.toFixed(4),
        unitCostAvg: target.costPriceAvg,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === target.id ? { ...p, stockQty: actualQty.toFixed(4) } : p
        ),
        inventoryMovements: [movement, ...prev.inventoryMovements],
        journalEntries: journal ? [journal, ...prev.journalEntries] : prev.journalEntries,
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'STOCK_OPNAME',
            `Stock Opname "${target.name}" (${delta.gt(0) ? '+' : ''}${Number(delta.toFixed(4))} ${target.unit})`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
      void publishRealtimeClientEvent({
        channel: `tenant:${ws.tenant.id}`,
        type: 'WORKSPACE_LIVE_DELTA',
        payload: {
          originDeviceId: localDeviceId,
          tenantId: ws.tenant.id,
          action: 'STOCK_UPDATE',
          actorName: session.fullName || 'Pengguna',
          inventoryMovements: [movement],
          journalEntries: journal ? [journal] : [],
          stockUpdates: [{ productId: target.id, stockQty: actualQty.toFixed(4) }],
          emittedAt: new Date().toISOString(),
        },
        authToken: session.token,
      });
    },
    [
      activeWorkspace,
      localDeviceId,
      makeActivityLog,
      session.fullName,
      session.token,
      updateWorkspaceById,
    ]
  );

  const bulkAdjustInventoryStock: AppContextValue['bulkAdjustInventoryStock'] = useCallback(
    (params) => {
      const ws = activeWorkspace;
      const preview = computeBulkAdjustmentPreview(params.entries, ws.products);
      if (preview.changedCount === 0) {
        return {
          adjustedCount: 0,
          netValuationDelta: '0.0000',
          journalEntryNumber: null,
        };
      }

      const now = new Date().toISOString();
      const batchRefId = `OPM-BATCH-${Date.now()}`;
      const cleanBatchNotes = (params.batchNotes ?? '').trim();

      const newMovements: InventoryMovement[] = preview.changedLines.map((line, idx) => ({
        id: `mov-opn-bulk-${Date.now()}-${idx}`,
        tenantId: ws.tenant.id,
        productId: line.productId,
        movementType: 'OPNAME_ADJ',
        qtyChange: line.qtyDelta,
        unitCost: line.unitCost,
        referenceId: batchRefId,
        reasonCode: line.reasonCode,
        notes: [line.notes, cleanBatchNotes].filter(Boolean).join(' · ') || undefined,
        actorName: session.fullName || 'Pengguna',
        createdAt: now,
      }));

      const journal = createBulkStockOpnameJournalEntry({
        tenantId: ws.tenant.id,
        batchRefId,
        changedLines: preview.changedLines,
        batchNotes: cleanBatchNotes || undefined,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });

      const updatedQtyMap = new Map(preview.changedLines.map((l) => [l.productId, l.actualQty]));

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: prev.products.map((p) => {
          const nextQty = updatedQtyMap.get(p.id);
          return nextQty !== undefined ? { ...p, stockQty: nextQty } : p;
        }),
        inventoryMovements: [...newMovements, ...prev.inventoryMovements],
        journalEntries: journal ? [journal, ...prev.journalEntries] : prev.journalEntries,
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'STOCK_OPNAME',
            `Bulk Stock Opname (${preview.changedCount} item${cleanBatchNotes ? ` · ${cleanBatchNotes}` : ''})`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));

      return {
        adjustedCount: preview.changedCount,
        netValuationDelta: preview.netValuationDelta,
        journalEntryNumber: journal?.entryNumber ?? null,
      };
    },
    [
      activeWorkspace,
      makeActivityLog,
      session.fullName,
      updateWorkspaceById,
    ]
  );

  const addStaffAccount: AppContextValue['addStaffAccount'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const cleanEmail = input.email.trim().toLowerCase();
      if (!input.fullName.trim()) {
        return { ok: false, error: 'Nama pegawai wajib diisi.' };
      }
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return { ok: false, error: 'Email pegawai tidak valid.' };
      }
      const pwCheck = validateStrongPassword(input.password.trim());
      if (!pwCheck.valid) {
        return { ok: false, error: pwCheck.error || 'Kata sandi pegawai belum memenuhi syarat keamanan.' };
      }
      if (input.permissions.length === 0) {
        return { ok: false, error: 'Pilih minimal 1 hak akses fitur untuk pegawai.' };
      }

      const duplicateCustomer = customers.some((c) => c.email.toLowerCase() === cleanEmail);
      const duplicateStaff = workspaces.some((w) =>
        (w.staffAccounts ?? []).some((s) => s.email.toLowerCase() === cleanEmail)
      );
      if (duplicateCustomer || duplicateStaff) {
        return { ok: false, error: `Email "${cleanEmail}" sudah terdaftar pada akun lain.` };
      }

      const cleanUsername = input.username?.trim().toLowerCase() || undefined;
      if (cleanUsername) {
        const duplicateUsername = workspaces.some((w) =>
          (w.staffAccounts ?? []).some((s) => (s.username || '').toLowerCase() === cleanUsername)
        );
        if (duplicateUsername) {
          return { ok: false, error: `Username "@${cleanUsername}" sudah digunakan pegawai lain.` };
        }
      }

      const created: StaffAccount = {
        id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        tenantId: ws.tenant.id,
        fullName: input.fullName.trim(),
        ...(cleanUsername ? { username: cleanUsername } : {}),
        email: cleanEmail,
        password: input.password.trim(),
        phone: input.phone?.trim() || '',
        roleTitle: input.roleTitle.trim() || 'Pegawai',
        permissions: Array.from(new Set(input.permissions)),
        isActive: true,
        idleTimeoutMinutes:
          typeof input.idleTimeoutMinutes === 'number' && input.idleTimeoutMinutes > 0
            ? Math.min(1440, Math.max(5, Math.round(input.idleTimeoutMinutes)))
            : 0,
        createdAt: new Date().toISOString(),
      };

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        staffAccounts: [created, ...(prev.staffAccounts ?? [])],
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'STAFF_MANAGE',
            `Menambahkan akun pegawai "${created.fullName}" (${created.roleTitle} · ${created.permissions.length} hak akses)`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));

      return { ok: true, staff: created };
    },
    [activeWorkspace, customers, makeActivityLog, session.fullName, updateWorkspaceById, workspaces]
  );

  const updateStaffAccount: AppContextValue['updateStaffAccount'] = useCallback(
    (staffId, patch) => {
      const ws = activeWorkspace;
      const target = (ws.staffAccounts ?? []).find((s) => s.id === staffId);
      if (!target) return;
      const normalizedTimeout =
        patch.idleTimeoutMinutes !== undefined
          ? patch.idleTimeoutMinutes <= 0
            ? 0
            : Math.min(1440, Math.max(5, Math.round(patch.idleTimeoutMinutes)))
          : target.idleTimeoutMinutes ?? 0;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts ?? []).map((s) =>
          s.id === staffId
            ? {
                ...s,
                ...patch,
                idleTimeoutMinutes: normalizedTimeout,
                permissions: patch.permissions ? Array.from(new Set(patch.permissions)) : s.permissions,
              }
            : s
        ),
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'STAFF_MANAGE',
            `Memperbarui akun pegawai "${patch.fullName ?? target.fullName}"${
              patch.isActive === false
                ? ' (Dinonaktifkan)'
                : patch.isActive === true
                ? ' (Diaktifkan)'
                : ''
            }`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const updateTenantStaffIdleTimeout: AppContextValue['updateTenantStaffIdleTimeout'] = useCallback(
    (tenantId, staffId, idleTimeoutMinutes) => {
      const normalizedTimeout =
        idleTimeoutMinutes <= 0
          ? 0
          : Math.min(1440, Math.max(5, Math.round(idleTimeoutMinutes)));
      updateWorkspaceById(tenantId, (prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts ?? []).map((s) =>
          s.id === staffId ? { ...s, idleTimeoutMinutes: normalizedTimeout } : s
        ),
      }));
    },
    [updateWorkspaceById]
  );

  const deleteStaffAccount: AppContextValue['deleteStaffAccount'] = useCallback(
    (staffId) => {
      const ws = activeWorkspace;
      const target = (ws.staffAccounts ?? []).find((s) => s.id === staffId);
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts ?? []).filter((s) => s.id !== staffId),
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'STAFF_MANAGE',
            `Menghapus akun pegawai "${target?.fullName ?? staffId}"`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  // ============================================================================
  // HR: ABSENSI (FACE RECOGNITION / SIDIK JARI), LEMBUR, BPJS & KITIR GAJI
  // ============================================================================

  const updateHrSettings: AppContextValue['updateHrSettings'] = useCallback(
    (patch) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        hrSettings: {
          ...DEFAULT_HR_SETTINGS,
          ...(prev.hrSettings ?? {}),
          ...patch,
        },
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'HR_ATTENDANCE',
            `Memperbarui pengaturan jam kerja & metode absensi pegawai.`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const saveStaffBiometricProfile: AppContextValue['saveStaffBiometricProfile'] = useCallback(
    (staffId, patch) => {
      const ws = activeWorkspace;
      const nowIso = new Date().toISOString();
      const existing = (ws.staffBiometrics ?? []).find((b) => b.staffId === staffId);
      const staff = (ws.staffAccounts ?? []).find((s) => s.id === staffId);
      const next: StaffBiometricProfile = {
        staffId,
        tenantId: ws.tenant.id,
        faceEnrolled: existing?.faceEnrolled ?? false,
        faceDescriptor: existing?.faceDescriptor,
        faceThumbnailUrl: existing?.faceThumbnailUrl ?? null,
        faceEnrolledAt: existing?.faceEnrolledAt ?? null,
        fingerprintEnrolled: existing?.fingerprintEnrolled ?? false,
        fingerprintCredentialId: existing?.fingerprintCredentialId ?? null,
        fingerprintDeviceLabel: existing?.fingerprintDeviceLabel ?? null,
        fingerprintEnrolledAt: existing?.fingerprintEnrolledAt ?? null,
        autoCheckInOnFingerprintLogin: existing?.autoCheckInOnFingerprintLogin ?? true,
        ...patch,
        updatedAt: nowIso,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const list = prev.staffBiometrics ?? [];
        const exists = list.some((b) => b.staffId === staffId);
        return {
          ...prev,
          staffBiometrics: exists
            ? list.map((b) => (b.staffId === staffId ? next : b))
            : [next, ...list],
          activityLogs: [
            makeActivityLog(
              ws.tenant.id,
              'HR_ATTENDANCE',
              `Memperbarui data biometrik (${patch.faceEnrolled ? 'Wajah' : patch.fingerprintEnrolled ? 'Sidik Jari' : 'Profil'}) untuk pegawai "${staff?.fullName ?? staffId}".`
            ),
            ...(prev.activityLogs ?? []),
          ],
        };
      });
      return next;
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const recordStaffAttendanceCheckIn: AppContextValue['recordStaffAttendanceCheckIn'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const staff = (ws.staffAccounts ?? []).find((s) => s.id === input.staffId);
      if (!staff) {
        return { ok: false, error: 'Data pegawai tidak ditemukan.' };
      }
      const nowIso = input.timestampIso ?? new Date().toISOString();
      const workDate = input.workDate ?? formatLocalDateYmd(new Date(nowIso));
      const existing = (ws.staffAttendances ?? []).find(
        (a) => a.staffId === staff.id && a.workDate === workDate
      );
      if (existing && existing.checkInAt) {
        return { ok: false, error: `${staff.fullName} sudah melakukan Check-In pada tanggal ${workDate}.` };
      }
      const cfg = { ...DEFAULT_HR_SETTINGS, ...(ws.hrSettings ?? {}) };
      const metrics = computeCheckInMetrics({ checkInIso: nowIso, settings: cfg });
      const record: StaffAttendanceRecord = {
        id: existing?.id ?? `att-${workDate}-${staff.id}`,
        tenantId: ws.tenant.id,
        staffId: staff.id,
        staffName: staff.fullName,
        roleTitle: staff.roleTitle,
        workDate,
        checkInAt: nowIso,
        checkOutAt: existing?.checkOutAt ?? null,
        checkInMethod: input.method,
        checkOutMethod: existing?.checkOutMethod ?? null,
        faceMatchScorePct: input.faceMatchScorePct ?? null,
        checkInPhotoUrl: input.photoUrl ?? null,
        checkOutPhotoUrl: existing?.checkOutPhotoUrl ?? null,
        status: metrics.status,
        lateMinutes: metrics.lateMinutes,
        workMinutes: existing?.workMinutes ?? 0,
        overtimeMinutes: existing?.overtimeMinutes ?? 0,
        overtimeApproved: true,
        notes: input.notes?.trim() || existing?.notes || '',
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      const methodLabel =
        input.method === 'FACE_RECOGNITION'
          ? `Wajah (${input.faceMatchScorePct ?? 100}%)`
          : input.method === 'FINGERPRINT_APP' || input.method === 'FINGERPRINT_LOGIN'
            ? 'Sidik Jari'
            : 'Aplikasi';

      updateWorkspaceById(ws.tenant.id, (prev) => {
        const list = prev.staffAttendances ?? [];
        const has = list.some((a) => a.id === record.id);
        return {
          ...prev,
          staffAttendances: has
            ? list.map((a) => (a.id === record.id ? record : a))
            : [record, ...list],
          activityLogs: [
            makeActivityLog(
              ws.tenant.id,
              'HR_ATTENDANCE',
              `Check-In "${staff.fullName}" via ${methodLabel} (${metrics.status}${metrics.lateMinutes > 0 ? `, terlambat ${metrics.lateMinutes} mnt` : ''}).`
            ),
            ...(prev.activityLogs ?? []),
          ],
        };
      });

      return { ok: true, record };
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const recordStaffAttendanceCheckOut: AppContextValue['recordStaffAttendanceCheckOut'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const staff = (ws.staffAccounts ?? []).find((s) => s.id === input.staffId);
      if (!staff) {
        return { ok: false, error: 'Data pegawai tidak ditemukan.' };
      }
      const nowIso = input.timestampIso ?? new Date().toISOString();
      const workDate = input.workDate ?? formatLocalDateYmd(new Date(nowIso));
      const existing = (ws.staffAttendances ?? []).find(
        (a) => a.staffId === staff.id && a.workDate === workDate
      );
      if (!existing || !existing.checkInAt) {
        return { ok: false, error: `${staff.fullName} belum melakukan Check-In hari ini.` };
      }
      if (existing.checkOutAt) {
        return { ok: false, error: `${staff.fullName} sudah melakukan Check-Out hari ini.` };
      }
      const cfg = { ...DEFAULT_HR_SETTINGS, ...(ws.hrSettings ?? {}) };
      const outMetrics = computeCheckOutMetrics({
        checkInIso: existing.checkInAt,
        checkOutIso: nowIso,
        existingStatus: existing.status,
        settings: cfg,
      });

      const updated: StaffAttendanceRecord = {
        ...existing,
        checkOutAt: nowIso,
        checkOutMethod: input.method,
        checkOutPhotoUrl: input.photoUrl ?? existing.checkOutPhotoUrl ?? null,
        faceMatchScorePct: input.faceMatchScorePct ?? existing.faceMatchScorePct ?? null,
        status: outMetrics.status,
        workMinutes: outMetrics.workMinutes,
        overtimeMinutes: Math.max(existing.overtimeMinutes, outMetrics.overtimeMinutes),
        notes: input.notes?.trim()
          ? [existing.notes, input.notes.trim()].filter(Boolean).join(' · ')
          : existing.notes,
        updatedAt: nowIso,
      };

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        staffAttendances: (prev.staffAttendances ?? []).map((a) =>
          a.id === updated.id ? updated : a
        ),
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'HR_ATTENDANCE',
            `Check-Out "${staff.fullName}" (durasi ${Math.floor(outMetrics.workMinutes / 60)}j ${outMetrics.workMinutes % 60}m${updated.overtimeMinutes > 0 ? `, lembur ${updated.overtimeMinutes} mnt` : ''}).`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));

      return { ok: true, record: updated };
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const upsertManualStaffAttendance: AppContextValue['upsertManualStaffAttendance'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const staff = (ws.staffAccounts ?? []).find((s) => s.id === input.staffId);
      if (!staff) {
        return { ok: false, error: 'Data pegawai tidak ditemukan.' };
      }
      const nowIso = new Date().toISOString();
      const existing = (ws.staffAttendances ?? []).find(
        (a) => a.staffId === staff.id && a.workDate === input.workDate
      );
      const record: StaffAttendanceRecord = {
        id: existing?.id ?? `att-${input.workDate}-${staff.id}`,
        tenantId: ws.tenant.id,
        staffId: staff.id,
        staffName: staff.fullName,
        roleTitle: staff.roleTitle,
        workDate: input.workDate,
        checkInAt: existing?.checkInAt ?? null,
        checkOutAt: existing?.checkOutAt ?? null,
        checkInMethod: existing?.checkInMethod ?? 'APP_MANUAL',
        checkOutMethod: existing?.checkOutMethod ?? null,
        faceMatchScorePct: existing?.faceMatchScorePct ?? null,
        checkInPhotoUrl: existing?.checkInPhotoUrl ?? null,
        checkOutPhotoUrl: existing?.checkOutPhotoUrl ?? null,
        status: input.status,
        lateMinutes: Math.max(0, Math.round(input.lateMinutes ?? existing?.lateMinutes ?? 0)),
        workMinutes: existing?.workMinutes ?? (input.status === 'HADIR' || input.status === 'LEMBUR' ? 480 : 0),
        overtimeMinutes: Math.max(
          0,
          Math.round(input.overtimeMinutes ?? existing?.overtimeMinutes ?? 0)
        ),
        overtimeApproved: input.overtimeApproved ?? existing?.overtimeApproved ?? true,
        notes: input.notes !== undefined ? input.notes.trim() : existing?.notes ?? '',
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      updateWorkspaceById(ws.tenant.id, (prev) => {
        const list = prev.staffAttendances ?? [];
        const has = list.some((a) => a.id === record.id);
        return {
          ...prev,
          staffAttendances: has
            ? list.map((a) => (a.id === record.id ? record : a))
            : [record, ...list],
          activityLogs: [
            makeActivityLog(
              ws.tenant.id,
              'HR_ATTENDANCE',
              `Catatan kehadiran "${staff.fullName}" (${input.workDate}): ${input.status}${record.overtimeMinutes > 0 ? `, lembur ${record.overtimeMinutes} mnt (${record.overtimeApproved ? 'Disetujui' : 'Menunggu'})` : ''}.`
            ),
            ...(prev.activityLogs ?? []),
          ],
        };
      });

      return { ok: true, record };
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const saveStaffCompensationProfile: AppContextValue['saveStaffCompensationProfile'] = useCallback(
    (staffId, patch) => {
      const ws = activeWorkspace;
      const nowIso = new Date().toISOString();
      const staff = (ws.staffAccounts ?? []).find((s) => s.id === staffId);
      const existing =
        (ws.staffCompensations ?? []).find((c) => c.staffId === staffId) ??
        createDefaultStaffCompensation(ws.tenant.id, staffId, nowIso);
      const next: StaffCompensationProfile = {
        ...existing,
        ...patch,
        tenantId: ws.tenant.id,
        staffId,
        updatedAt: nowIso,
      };

      updateWorkspaceById(ws.tenant.id, (prev) => {
        const list = prev.staffCompensations ?? [];
        const has = list.some((c) => c.staffId === staffId);
        return {
          ...prev,
          staffCompensations: has
            ? list.map((c) => (c.staffId === staffId ? next : c))
            : [next, ...list],
          activityLogs: [
            makeActivityLog(
              ws.tenant.id,
              'HR_PAYROLL',
              `Menyimpan penetapan gaji & status BPJS untuk "${staff?.fullName ?? staffId}" (BPJS Kes: ${next.bpjsKesehatanStatus}, BPJS TK: ${next.bpjsKetenagakerjaanStatus}).`
            ),
            ...(prev.activityLogs ?? []),
          ],
        };
      });

      return next;
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const generateOrUpdatePayrollSlip: AppContextValue['generateOrUpdatePayrollSlip'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const staff = (ws.staffAccounts ?? []).find((s) => s.id === input.staffId);
      if (!staff) {
        return { ok: false, error: 'Data pegawai tidak ditemukan.' };
      }
      const profile =
        (ws.staffCompensations ?? []).find((c) => c.staffId === staff.id) ??
        createDefaultStaffCompensation(ws.tenant.id, staff.id);
      const existing = (ws.payrollSlips ?? []).find(
        (s) => s.staffId === staff.id && s.periodMonth === input.periodMonth
      );
      if (existing && existing.status === 'PAID') {
        return {
          ok: false,
          error: `Kitir gaji ${staff.fullName} untuk periode ${input.periodMonth} sudah berstatus Dibayar dan terkunci untuk audit.`,
        };
      }

      const slip = calculateMonthlyPayrollSlip({
        tenantId: ws.tenant.id,
        periodMonth: input.periodMonth,
        staff,
        profile,
        attendances: ws.staffAttendances ?? [],
        bonusAmount: input.bonusAmount,
        cashAdvanceDeduction: input.cashAdvanceDeduction,
        extraOtherDeduction: input.extraOtherDeduction,
        extraOtherDeductionLabel: input.extraOtherDeductionLabel,
        notes: input.notes,
        existingSlipId: existing?.id,
        existingSlipNumber: existing?.slipNumber,
      });

      updateWorkspaceById(ws.tenant.id, (prev) => {
        const list = prev.payrollSlips ?? [];
        const has = list.some((s) => s.id === slip.id);
        return {
          ...prev,
          payrollSlips: has
            ? list.map((s) => (s.id === slip.id ? slip : s))
            : [slip, ...list],
          activityLogs: [
            makeActivityLog(
              ws.tenant.id,
              'HR_PAYROLL',
              `Menghitung kitir gaji ${slip.slipNumber} untuk "${staff.fullName}" periode ${input.periodMonth} (Gaji Bersih Rp${new Decimal(slip.netTakeHomePay).toFixed(0)}).`
            ),
            ...(prev.activityLogs ?? []),
          ],
        };
      });

      return { ok: true, slip };
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const approveAndPayPayrollSlip: AppContextValue['approveAndPayPayrollSlip'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const target = (ws.payrollSlips ?? []).find((s) => s.id === input.slipId);
      if (!target) {
        return { ok: false, error: 'Kitir gaji tidak ditemukan.' };
      }
      if (target.status === 'PAID') {
        return { ok: false, error: 'Kitir gaji ini sudah ditandai lunas/dibayar.' };
      }
      const nowIso = new Date().toISOString();
      const shouldJournal = input.recordToAccounting !== false;
      const journalEntry = shouldJournal
        ? buildPayrollJournalEntry({
            slip: target,
            paymentMethod: input.paymentMethod,
            accounts: ws.accounts,
            nowIso,
          })
        : null;

      const updatedSlip: PayrollSlip = {
        ...target,
        status: 'PAID',
        paymentMethod: input.paymentMethod,
        paidAt: nowIso,
        journalEntryId: journalEntry?.id ?? null,
      };

      const totalCostToBusiness = new Decimal(target.grossEarnings)
        .minus(new Decimal(target.lateDeduction))
        .minus(new Decimal(target.absentDeduction))
        .plus(new Decimal(target.totalEmployerObligations));

      const salaryCoa = ws.accounts.find((a) => a.code === '6101');
      const paymentCode = input.paymentMethod === 'CASH' ? '1101' : '1102';
      const paymentCoa =
        ws.accounts.find((a) => a.code === paymentCode) ??
        ws.accounts.find((a) => a.code === '1101');

      const expenseRecord: OperationalExpense | null = shouldJournal
        ? {
            id: `exp-pay-${target.id}`,
            tenantId: ws.tenant.id,
            expenseAccountId: salaryCoa?.id ?? `acc-${ws.tenant.id}-6101`,
            expenseAccountCode: salaryCoa?.code ?? '6101',
            paymentAccountId: paymentCoa?.id ?? `acc-${ws.tenant.id}-${paymentCode}`,
            paymentAccountCode: paymentCoa?.code ?? paymentCode,
            expenseDate: nowIso.slice(0, 10),
            description: `Gaji & BPJS Pegawai: ${target.staffName} (${target.periodMonth} · ${target.slipNumber})`,
            amount: Decimal.max(new Decimal(0), totalCostToBusiness).toFixed(4),
            withholdingTaxType: 'NONE',
            withholdingTaxAmount: new Decimal(target.pph21Deduction || '0').toFixed(4),
            customAttributes: {
              payrollSlipId: target.id,
              slipNumber: target.slipNumber,
              periodMonth: target.periodMonth,
              staffId: target.staffId,
              netTakeHomePay: target.netTakeHomePay,
            },
            createdAt: nowIso,
          }
        : null;

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        payrollSlips: (prev.payrollSlips ?? []).map((s) =>
          s.id === updatedSlip.id ? updatedSlip : s
        ),
        journalEntries: journalEntry
          ? [journalEntry, ...prev.journalEntries]
          : prev.journalEntries,
        expenses: expenseRecord
          ? [expenseRecord, ...prev.expenses]
          : prev.expenses,
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'HR_PAYROLL',
            `Membayar kitir gaji ${updatedSlip.slipNumber} ("${updatedSlip.staffName}") via ${input.paymentMethod === 'CASH' ? 'Kas Tunai' : 'Transfer Bank'}${journalEntry ? ' + otomatis tercatat di Pembukuan' : ''}.`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));

      return { ok: true, slip: updatedSlip };
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  const saveProductRecipes: AppContextValue['saveProductRecipes'] = useCallback(
    (menuProductId, items) => {
      const ws = activeWorkspace;
      const cleanItems: ProductRecipe[] = items
        .filter((i) => i.ingredientProductId && new Decimal(i.quantityRequired || '0').gt(0))
        .map((i, idx) => ({
          id: `rec-${menuProductId}-${Date.now()}-${idx}`,
          tenantId: ws.tenant.id,
          menuProductId,
          ingredientProductId: i.ingredientProductId,
          quantityRequired: new Decimal(i.quantityRequired).toFixed(4),
        }));

      const nextRecipes = [
        ...ws.recipes.filter((r) => r.menuProductId !== menuProductId),
        ...cleanItems,
      ];
      const bom = calculateBomUnitCost(menuProductId, nextRecipes, ws.products);

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        recipes: nextRecipes,
        products: prev.products.map((p) =>
          p.id === menuProductId && cleanItems.length > 0
            ? { ...p, costPriceAvg: bom.unitCost }
            : p
        ),
      }));

      return { unitCost: bom.unitCost };
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const saveRecipeTemplate: AppContextValue['saveRecipeTemplate'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const existingTemplates = deriveRecipeTemplatesFromWorkspace(ws);
      const cleanIngredients: RecipeTemplateIngredient[] = input.ingredients
        .filter((i) => i.ingredientProductId && new Decimal(i.quantityRequired || '0').gt(0))
        .map((i) => ({
          ingredientProductId: i.ingredientProductId,
          quantityRequired: new Decimal(i.quantityRequired).toFixed(4),
        }));

      const templateId = input.id || `tpl-${Date.now()}`;
      const existing = existingTemplates.find((t) => t.id === templateId);
      const template: RecipeTemplate = {
        id: templateId,
        tenantId: ws.tenant.id,
        name: input.name.trim(),
        description: input.description.trim(),
        yieldPortions: Math.max(1, input.yieldPortions || 1),
        ingredients: cleanIngredients,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };

      const metrics = calculateRecipeFormulationMetrics(
        cleanIngredients,
        ws.products,
        template.yieldPortions
      );

      updateWorkspaceById(ws.tenant.id, (prev) => {
        const prevTemplates = deriveRecipeTemplatesFromWorkspace(prev);
        const nextTemplates = existing
          ? prevTemplates.map((t) => (t.id === templateId ? template : t))
          : [template, ...prevTemplates];

        // Auto-sync any MENU_ITEM products referencing this BOM template!
        const linkedMenuIds = prev.products
          .filter((p) => p.recipeTemplateId === templateId)
          .map((p) => p.id);

        let nextRecipes = prev.recipes;
        let nextProducts = prev.products;

        if (linkedMenuIds.length > 0) {
          const linkedSet = new Set(linkedMenuIds);
          const rebuiltLines: ProductRecipe[] = [];
          for (const menuId of linkedMenuIds) {
            cleanIngredients.forEach((ing, idx) => {
              rebuiltLines.push({
                id: `rec-${menuId}-${Date.now()}-${idx}`,
                tenantId: prev.tenant.id,
                menuProductId: menuId,
                ingredientProductId: ing.ingredientProductId,
                quantityRequired: new Decimal(ing.quantityRequired)
                  .div(template.yieldPortions)
                  .toFixed(4),
              });
            });
          }
          nextRecipes = [
            ...prev.recipes.filter((r) => !linkedSet.has(r.menuProductId)),
            ...rebuiltLines,
          ];
          nextProducts = prev.products.map((p) =>
            linkedSet.has(p.id) ? { ...p, costPriceAvg: metrics.unitCost } : p
          );
        }

        return {
          ...prev,
          recipeTemplates: nextTemplates,
          recipes: nextRecipes,
          products: nextProducts,
        };
      });

      return { template, unitCost: metrics.unitCost };
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const deleteRecipeTemplate = useCallback(
    (templateId: string) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const prevTemplates = deriveRecipeTemplatesFromWorkspace(prev);
        return {
          ...prev,
          recipeTemplates: prevTemplates.filter((t) => t.id !== templateId),
          products: prev.products.map((p) =>
            p.recipeTemplateId === templateId ? { ...p, recipeTemplateId: null } : p
          ),
        };
      });
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const addTable = useCallback(
    (tableNumber: string): RestaurantTable => {
      const ws = activeWorkspace;
      const cleanNum = tableNumber.trim().toUpperCase();
      const tokenSuffix = cleanNum.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const created: RestaurantTable = {
        id: `tbl-${Date.now()}`,
        tenantId: ws.tenant.id,
        tableNumber: cleanNum,
        qrToken: `qr-${ws.tenant.slug.slice(0, 14)}-meja-${tokenSuffix}-${Date.now().toString(36).slice(-3)}`,
        isActive: true,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        tables: [...prev.tables, created],
      }));
      return created;
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const updateTable: AppContextValue['updateTable'] = useCallback(
    (tableId, patch) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        tables: prev.tables.map((t) => (t.id === tableId ? { ...t, ...patch } : t)),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        tables: prev.tables.filter((t) => t.id !== tableId),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const addFixedAsset: AppContextValue['addFixedAsset'] = useCallback(
    (assetInput) => {
      const ws = activeWorkspace;
      const assetAcc = ws.accounts.find((a) => a.code === '1201')!;
      const accumAcc = ws.accounts.find((a) => a.code === '1202')!;
      const deprExpAcc = ws.accounts.find((a) => a.code === '6106')!;
      const created: FixedAsset = {
        ...assetInput,
        id: `fa-${Date.now()}`,
        tenantId: ws.tenant.id,
        accumulatedDepreciation: '0.0000',
        assetAccountId: assetAcc.id,
        accumDeprAccountId: accumAcc.id,
        deprExpenseAccountId: deprExpAcc.id,
        status: 'ACTIVE',
      };
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        fixedAssets: [created, ...prev.fixedAssets],
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const updateTenantProfile: AppContextValue['updateTenantProfile'] = useCallback(
    (patch) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const { settings: settingsPatch, ...rest } = patch;
        return {
          ...prev,
          tenant: {
            ...prev.tenant,
            ...rest,
            settings: settingsPatch
              ? { ...prev.tenant.settings, ...settingsPatch }
              : prev.tenant.settings,
          },
        };
      });
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const toggleTenantModule = useCallback(
    (code: Tenant['activeModules'][number]) => {
      if (code === 'POS_BASIC') return; // core module always active
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const exists = prev.tenant.activeModules.includes(code);
        const nextModules = exists
          ? prev.tenant.activeModules.filter((m) => m !== code)
          : [...prev.tenant.activeModules, code];
        // Also keep owning customer record in sync if one owns this tenant
        setCustomers((prevCusts) =>
          prevCusts.map((c) =>
            c.tenantIds.includes(prev.tenant.id)
              ? applyMasterCustomerUpdate(c, { activeModules: nextModules })
              : c
          )
        );
        return {
          ...prev,
          tenant: {
            ...prev.tenant,
            activeModules: nextModules,
          },
        };
      });
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const hasModule = useCallback(
    (code: FeatureModule['code']) =>
      canAccessModule(
        activeWorkspace.tenant.activeModules,
        code,
        activeCustomer?.status ?? null
      ),
    [activeWorkspace.tenant.activeModules, activeCustomer?.status]
  );

  // Reset branch filter whenever switching active tenant
  useEffect(() => {
    setActiveBranchId('ALL');
  }, [activeWorkspace.tenant.id]);

  // =========================================================================
  // ALL-IN-ONE ACTIONS: Hybrid Plan, Demo Control, Kost, Agro, Multi-Branch, POS Pro
  // =========================================================================
  const isModuleFrozen = useCallback(
    (code: AddOnModuleCode) => frozenAddOnCodes.includes(code),
    [frozenAddOnCodes]
  );

  const isQrisFrozen = useMemo(() => isQrisDokuFrozen(frozenAddOnCodes), [frozenAddOnCodes]);
  const isWaAutoFrozen = useMemo(() => isWhatsAppAutoFrozen(frozenAddOnCodes), [frozenAddOnCodes]);

  const updatePlatformModules = useCallback(
    async (nextFrozenCodes: AddOnModuleCode[], note?: string) => {
      if (session.role !== 'MASTER_ADMIN' || !session.token) {
        return { ok: false, error: 'Hanya Master Admin yang dapat mengubah status modul.' };
      }
      try {
        const res = await fetch('/api/master/platform-modules', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({ frozenAddOnCodes: nextFrozenCodes, note }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          frozenAddOnCodes?: unknown;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || 'Gagal menyimpan pengaturan modul.' };
        }
        setFrozenAddOnCodes(normalizeFrozenAddOnCodes(data.frozenAddOnCodes, false));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Tidak dapat terhubung ke server untuk menyimpan pengaturan modul.' };
      }
    },
    [session.role, session.token]
  );

  const hasAddOn = useCallback(
    (code: AddOnModuleCode) => {
      if (frozenAddOnCodes.includes(code)) return false;
      return tenantHasAddOn(activeWorkspace.tenant, code);
    },
    [activeWorkspace.tenant, frozenAddOnCodes]
  );

  const switchHybridPlan = useCallback(
    (
      planCode: SubscriptionPlanCode,
      customAddOns?: AddOnModuleCode[],
      opts?: { waFonnteQuotaTier?: '1000' | '10000' }
    ) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const nextAddOns = customAddOns ?? (prev.tenant.activeAddOns ?? []);
        const nextLegacy = deriveLegacyModulesFromHybrid(planCode, nextAddOns);
        const nextTier =
          opts?.waFonnteQuotaTier ?? prev.tenant.settings?.waFonnteQuotaTier ?? '1000';
        const nextMonthlyLimit =
          nextTier === '10000' ? 10000 : prev.tenant.settings?.waFonnteMonthlyLimit ?? 1000;
        return enforceWorkspacePlanEntitlements({
          ...prev,
          tenant: {
            ...prev.tenant,
            subscriptionPlan: planCode,
            activeAddOns: nextAddOns,
            activeModules: nextLegacy,
            settings: {
              ...prev.tenant.settings,
              waFonnteQuotaTier: nextTier,
              waFonnteMonthlyLimit: opts?.waFonnteQuotaTier
                ? opts.waFonnteQuotaTier === '10000'
                  ? 10000
                  : 1000
                : nextMonthlyLimit,
            },
          },
        });
      });
      setActiveBranchId('ALL');
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const activateAddOn = useCallback(
    (code: AddOnModuleCode) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const current = prev.tenant.activeAddOns ?? [];
        const nextAddOns = Array.from(new Set([...current, code]));
        const plan = prev.tenant.subscriptionPlan ?? 'BASIC';
        return {
          ...prev,
          tenant: {
            ...prev.tenant,
            activeAddOns: nextAddOns,
            activeModules: deriveLegacyModulesFromHybrid(plan, nextAddOns),
          },
        };
      });
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const deactivateAddOn = useCallback(
    (code: AddOnModuleCode) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const nextAddOns = (prev.tenant.activeAddOns ?? []).filter((a) => a !== code);
        const plan = prev.tenant.subscriptionPlan ?? 'BASIC';
        return {
          ...prev,
          tenant: {
            ...prev.tenant,
            activeAddOns: nextAddOns,
            activeModules: deriveLegacyModulesFromHybrid(plan, nextAddOns),
          },
        };
      });
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const updateDemoConfig: AppContextValue['updateDemoConfig'] = useCallback(
    async (next) => {
      try {
        const res = await fetch('/api/demo-config', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
          },
          body: JSON.stringify(next),
        });
        const data = (await res.json()) as { config?: SystemDemoConfig; error?: string };
        if (!res.ok || !data.config) {
          return { ok: false, error: data.error || 'Gagal menyimpan konfigurasi demo.' };
        }
        setSystemDemoConfig(data.config);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Gagal menghubungi server.' };
      }
    },
    [session.token]
  );

  const submitDemoRequest: AppContextValue['submitDemoRequest'] = useCallback(async (input) => {
    try {
      const res = await fetch('/api/demo-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { request?: DemoAppointmentRequest; error?: string };
      if (!res.ok || !data.request) {
        return { ok: false, error: data.error || 'Gagal mengirim jadwal demo.' };
      }
      setDemoRequests((prev) => [data.request!, ...prev]);
      return { ok: true, request: data.request };
    } catch {
      return { ok: false, error: 'Gagal menghubungi server.' };
    }
  }, []);

  const approveDemoRequest: AppContextValue['approveDemoRequest'] = useCallback(
    async (requestId, opts) => {
      try {
        const res = await fetch(`/api/demo-requests/${encodeURIComponent(requestId)}/approve`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
          },
          body: JSON.stringify(opts ?? {}),
        });
        const data = (await res.json()) as {
          request?: DemoAppointmentRequest;
          customer?: ManagedCustomerAccount;
          workspace?: TenantWorkspaceData;
          error?: string;
        };
        if (!res.ok || !data.request) {
          return { ok: false, error: data.error || 'Gagal menyetujui permintaan demo.' };
        }
        setDemoRequests((prev) => prev.map((r) => (r.id === requestId ? data.request! : r)));
        if (data.customer) {
          setCustomers((prev) => [data.customer!, ...prev.filter((c) => c.id !== data.customer!.id)]);
        }
        if (data.workspace) {
          const upgradedWs = upgradeWorkspaceRetailPresetsIfNeeded(data.workspace);
          setWorkspaces((prev) => [upgradedWs, ...prev.filter((w) => w.tenant.id !== upgradedWs.tenant.id)]);
        }
        return { ok: true, request: data.request };
      } catch {
        return { ok: false, error: 'Gagal menghubungi server.' };
      }
    },
    [session.token]
  );

  const rejectDemoRequest: AppContextValue['rejectDemoRequest'] = useCallback(
    async (requestId) => {
      try {
        const res = await fetch(`/api/demo-requests/${encodeURIComponent(requestId)}/reject`, {
          method: 'POST',
          headers: {
            ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
          },
        });
        const data = (await res.json()) as { request?: DemoAppointmentRequest; error?: string };
        if (!res.ok || !data.request) {
          return { ok: false, error: data.error || 'Gagal menolak permintaan demo.' };
        }
        setDemoRequests((prev) => prev.map((r) => (r.id === requestId ? data.request! : r)));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Gagal menghubungi server.' };
      }
    },
    [session.token]
  );

  const registerDemoTrialUser: AppContextValue['registerDemoTrialUser'] = useCallback(
    async (input) => {
      try {
        const res = await fetch('/api/auth/demo-register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as {
          registered?: boolean;
          resumed?: boolean;
          trialAuthToken?: string;
          trialExpired?: boolean;
          expiresAt?: string;
          code?: string;
          registrant?: {
            id: string;
            fullName: string;
            username?: string;
            email: string;
            phone: string;
            demoExpiresAt: string;
            durationDays: number;
            demoAuthMethod?: 'PASSWORD' | 'GOOGLE';
            demoStyle?: 'PRESET_DATA' | 'CUSTOM_BLANK';
          };
          error?: string;
        };
        if (!res.ok || !data.registered || !data.registrant) {
          return {
            ok: false,
            error: data.error || 'Gagal mendaftarkan akun demo.',
            trialExpired: data.trialExpired,
            expiresAt: data.expiresAt,
            code: data.code,
          };
        }
        return {
          ok: true,
          resumed: data.resumed,
          trialAuthToken: data.trialAuthToken,
          registrant: data.registrant,
        };
      } catch {
        return { ok: false, error: 'Gagal terhubung ke server pendaftaran demo.' };
      }
    },
    []
  );

  const registerDemoTrialGoogle: AppContextValue['registerDemoTrialGoogle'] = useCallback(
    async (opts) => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (opts?.handoffCode?.trim()) {
          headers['x-oauth-handoff'] = opts.handoffCode.trim();
        }
        const res = await fetch('/api/auth/demo-register-google', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({ source: opts?.source ?? 'web' }),
        });
        const data = (await res.json()) as {
          registered?: boolean;
          masterBypass?: boolean;
          resumed?: boolean;
          trialAuthToken?: string;
          trialExpired?: boolean;
          expiresAt?: string;
          code?: string;
          registrant?: {
            id: string;
            fullName: string;
            username?: string;
            email: string;
            phone: string;
            demoExpiresAt: string;
            durationDays: number;
            demoAuthMethod?: 'PASSWORD' | 'GOOGLE';
            demoStyle?: 'PRESET_DATA' | 'CUSTOM_BLANK';
          };
          error?: string;
        };
        if (!res.ok || (!data.registered && !data.masterBypass)) {
          return {
            ok: false,
            error: data.error || 'Gagal mendaftarkan akun demo dengan Google.',
            trialExpired: data.trialExpired,
            expiresAt: data.expiresAt,
            code: data.code,
          };
        }
        return {
          ok: true,
          masterBypass: data.masterBypass,
          resumed: data.resumed,
          trialAuthToken: data.trialAuthToken,
          registrant: data.registrant,
        };
      } catch {
        return { ok: false, error: 'Gagal terhubung ke server autentikasi Google.' };
      }
    },
    []
  );

  const enterInstantDemo: AppContextValue['enterInstantDemo'] = useCallback(
    async (vertical, options) => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (session.token) {
          headers.Authorization = `Bearer ${session.token}`;
        }
        const res = await fetch('/api/auth/demo-instant', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            vertical,
            selectedPlan: options?.selectedPlan,
            selectedAddOns: options?.selectedAddOns,
            waFonnteQuotaTier: options?.waFonnteQuotaTier,
            registrantEmail: options?.registrantEmail,
            trialAuthToken: options?.trialAuthToken,
            demoStyle: options?.demoStyle ?? 'PRESET_DATA',
            customBusinessName: options?.customBusinessName,
            initialCapital: options?.initialCapital,
            source: options?.source,
          }),
        });
        const data = (await res.json()) as {
          authenticated?: boolean;
          token?: string;
          customer?: ManagedCustomerAccount;
          workspaces?: TenantWorkspaceData[];
          error?: string;
          requiresRegistration?: boolean;
          trialExpired?: boolean;
          expiresAt?: string;
        };
        if (!res.ok || !data.authenticated || !data.customer || !data.workspaces?.length) {
          return {
            ok: false,
            error: data.error || 'Gagal membuka ruang demo.',
            requiresRegistration: data.requiresRegistration,
            trialExpired: data.trialExpired,
            expiresAt: data.expiresAt,
          };
        }
        const upgradedDemoWorkspaces = normalizeAndUpgradeWorkspaces(data.workspaces);
        const nextSession: AppSession = {
          role: 'CUSTOMER',
          accountScope: 'DEMO',
          username: data.customer.username,
          email: data.customer.email,
          fullName: data.customer.fullName,
          phone: data.customer.phone,
          customerId: data.customer.id,
          token: data.token,
        };
        try {
          window.sessionStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify([data.customer]));
          window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(upgradedDemoWorkspaces));
          window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
          window.sessionStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, upgradedDemoWorkspaces[0].tenant.id);
        } catch {
          // ignore storage quota errors
        }
        justLoggedOutRef.current = false;
        setCustomers([data.customer]);
        setWorkspaces(upgradedDemoWorkspaces);
        setActiveTenantId(upgradedDemoWorkspaces[0].tenant.id);
        setSession(nextSession);
        setSyncStatus('synced');
        navigate('/dashboard', { replace: true });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Gagal terhubung ke server demo.' };
      }
    },
    [navigate, session.token]
  );

  const impersonateDemoAccount: AppContextValue['impersonateDemoAccount'] = useCallback(
    async (customerId) => {
      if (!session.token) {
        return { ok: false, error: 'Sesi Master Admin diperlukan.' };
      }
      try {
        const res = await fetch(`/api/master/demo-accounts/${encodeURIComponent(customerId)}/impersonate`, {
          method: 'POST',
          credentials: 'include',
          headers: { Authorization: `Bearer ${session.token}` },
        });
        const data = (await res.json()) as {
          authenticated?: boolean;
          token?: string;
          customer?: ManagedCustomerAccount;
          workspaces?: TenantWorkspaceData[];
          error?: string;
        };
        if (!res.ok || !data.authenticated || !data.customer || !data.workspaces?.length) {
          return { ok: false, error: data.error || 'Gagal membuka akun demo.' };
        }
        const upgradedDemoWorkspaces = normalizeAndUpgradeWorkspaces(data.workspaces);
        const nextSession: AppSession = {
          role: 'CUSTOMER',
          accountScope: 'DEMO',
          username: data.customer.username,
          email: data.customer.email,
          fullName: data.customer.fullName,
          phone: data.customer.phone,
          customerId: data.customer.id,
          token: data.token,
        };
        try {
          window.sessionStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify([data.customer]));
          window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(upgradedDemoWorkspaces));
          window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
          window.sessionStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, upgradedDemoWorkspaces[0].tenant.id);
        } catch {
          // ignore storage quota errors
        }
        justLoggedOutRef.current = false;
        setCustomers([data.customer]);
        setWorkspaces(upgradedDemoWorkspaces);
        setActiveTenantId(upgradedDemoWorkspaces[0].tenant.id);
        setSession(nextSession);
        setSyncStatus('synced');
        navigate('/dashboard', { replace: true });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Gagal terhubung ke server.' };
      }
    },
    [navigate, session.token]
  );

  const enterMagicDemo: AppContextValue['enterMagicDemo'] = useCallback(
    async (magicToken) => {
      try {
        const res = await fetch(`/api/auth/magic-demo/${encodeURIComponent(magicToken)}`, {
          credentials: 'include',
        });
        const data = (await res.json()) as {
          authenticated?: boolean;
          token?: string;
          customer?: ManagedCustomerAccount;
          workspaces?: TenantWorkspaceData[];
          error?: string;
        };
        if (!res.ok || !data.authenticated || !data.customer || !data.workspaces?.length) {
          return { ok: false, error: data.error || 'Link demo tidak valid atau kadaluarsa.' };
        }
        const upgradedMagicWorkspaces = normalizeAndUpgradeWorkspaces(data.workspaces);
        const nextSession: AppSession = {
          role: 'CUSTOMER',
          accountScope: 'DEMO',
          email: data.customer.email,
          fullName: data.customer.fullName,
          phone: data.customer.phone,
          customerId: data.customer.id,
          token: data.token,
        };
        try {
          window.sessionStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify([data.customer]));
          window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(upgradedMagicWorkspaces));
          window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
          window.sessionStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, upgradedMagicWorkspaces[0].tenant.id);
        } catch {
          // ignore storage quota errors
        }
        setCustomers([data.customer]);
        setWorkspaces(upgradedMagicWorkspaces);
        setActiveTenantId(upgradedMagicWorkspaces[0].tenant.id);
        setSession(nextSession);
        setSyncStatus('synced');
        navigate('/dashboard');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Gagal memverifikasi link akses demo.' };
      }
    },
    [navigate]
  );

  // --- KOST & KONTRAKAN ---
  const addBoardingRoom: AppContextValue['addBoardingRoom'] = useCallback(
    (input) => {
      const created: BoardingRoom = {
        id: `room-${Date.now().toString(36)}`,
        tenantId: activeWorkspace.tenant.id,
        branchId: activeBranchId !== 'ALL' ? activeBranchId : activeWorkspace.branches?.[0]?.id ?? null,
        roomNumber: input.roomNumber.trim(),
        roomType: input.roomType.trim() || 'Standar AC',
        monthlyRate: new Decimal(input.monthlyRate || '0').toFixed(4),
        yearlyRate: input.yearlyRate ? new Decimal(input.yearlyRate).toFixed(4) : undefined,
        includedFacilities:
          input.includedFacilities && input.includedFacilities.length > 0
            ? [...input.includedFacilities]
            : undefined,
        status: 'AVAILABLE',
        notes: input.notes?.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        boardingRooms: [...(prev.boardingRooms ?? []), created],
      }));
      return created;
    },
    [activeBranchId, activeWorkspace.branches, activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const updateBoardingRoomStatus: AppContextValue['updateBoardingRoomStatus'] = useCallback(
    (roomId, status) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        boardingRooms: (prev.boardingRooms ?? []).map((r) => (r.id === roomId ? { ...r, status } : r)),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const checkInBoardingTenant: AppContextValue['checkInBoardingTenant'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const room = (ws.boardingRooms ?? []).find((r) => r.id === input.roomId);
      const monthsPaid = Math.max(
        1,
        Math.min(36, Math.round(input.monthsPaid ?? (input.billingCycle === 'TAHUNAN' ? 12 : 1)))
      );
      const cycle: 'BULANAN' | 'TAHUNAN' =
        input.billingCycle ?? (monthsPaid >= 12 ? 'TAHUNAN' : 'BULANAN');

      const normalizedAddOns: BoardingFacilityAddOn[] | undefined =
        input.facilityAddOns && input.facilityAddOns.length > 0
          ? input.facilityAddOns
              .filter((a) => a.name.trim().length > 0)
              .map((a) => ({
                id: a.id || `addon-${Date.now().toString(36)}`,
                name: a.name.trim(),
                monthlyFee: new Decimal(a.monthlyFee || '0').toFixed(4),
                durationMode: a.durationMode ?? 'FOLLOW_RENT',
                durationMonths: a.durationMonths,
              }))
          : undefined;

      const computedNextDue =
        input.nextDueDate?.trim() || computePrepaidDueDate(input.checkInDate, monthsPaid);

      const created: BoardingTenant = {
        id: `bten-${Date.now().toString(36)}`,
        tenantId: ws.tenant.id,
        roomId: input.roomId,
        fullName: input.fullName.trim(),
        nikKtp: input.nikKtp.trim(),
        phoneWa: input.phoneWa.trim(),
        emergencyContact: input.emergencyContact.trim(),
        checkInDate: input.checkInDate,
        billingCycle: cycle,
        nextDueDate: computedNextDue,
        depositAmount: new Decimal(input.depositAmount || '0').toFixed(4),
        includedFacilities:
          input.includedFacilities && input.includedFacilities.length > 0
            ? [...input.includedFacilities]
            : room?.includedFacilities
            ? [...room.includedFacilities]
            : undefined,
        facilityAddOns: normalizedAddOns,
        isActive: true,
        createdAt: new Date().toISOString(),
      };

      const depJe = createBoardingDepositJournal({
        tenantId: ws.tenant.id,
        branchId: room?.branchId ?? ws.branches?.[0]?.id ?? null,
        boardingTenant: created,
        roomNumber: room?.roomNumber ?? '-',
        paymentAccountCode: input.paymentAccountCode,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
        entryDate: input.checkInDate,
      });

      // Optional: Collect opening prepaid rent immediately at Check-In (1..24 months) with balanced journal
      let openingInvoice: BoardingInvoice | null = null;
      let openingRentJe: ReturnType<typeof createBoardingRentPaymentJournal> | null = null;
      if (input.collectOpeningRentNow) {
        const monthlyRate = room?.monthlyRate ?? room?.monthlyPrice ?? '0';
        const yearlyRate = room?.yearlyRate ?? room?.annualPrice;
        const rentAmt =
          input.openingRentAmount ??
          computePrepaidRentAmount({ monthlyRate, yearlyRate, monthsCount: monthsPaid });
        const addOnAmt = computeFacilityAddOnsTotal(normalizedAddOns, monthsPaid);
        const regResolution = resolveEffectiveRegionalTax(
          'KOST_KONTRAKAN',
          ws.tenant.settings?.regionalTax,
          regionalTaxRegistry
        );
        const calc = calculateBoardingInvoice({
          rentAmount: rentAmt,
          utilityFee: addOnAmt,
          lateFee: '0',
          regionalTaxRate: regResolution.applies ? regResolution.rateDecimal : '0',
        });
        const paidAt = new Date().toISOString();
        const periodLabel =
          monthsPaid === 1
            ? input.checkInDate.slice(0, 7)
            : monthsPaid === 12
            ? `TAHUNAN-${input.checkInDate.slice(0, 4)}`
            : `${monthsPaid}BLN-${input.checkInDate.slice(0, 7)}`;

        openingInvoice = {
          id: `binv-${Date.now().toString(36)}-in`,
          tenantId: ws.tenant.id,
          branchId: room?.branchId ?? ws.branches?.[0]?.id ?? null,
          roomId: input.roomId,
          boardingTenantId: created.id,
          periodMonth: periodLabel,
          billingCycle: cycle,
          monthsCount: monthsPaid,
          dueDate: input.checkInDate,
          rentAmount: new Decimal(rentAmt).toFixed(4),
          utilityFee: new Decimal(addOnAmt).toFixed(4),
          facilityAddOns: normalizedAddOns,
          lateFee: '0.0000',
          regionalTaxAmount: calc.regionalTaxAmount,
          regionalTaxLabel: regResolution.applies ? regResolution.taxLabel : undefined,
          totalAmount: calc.totalAmount,
          pph42Amount: calc.pph42Amount,
          paymentStatus: 'PAID',
          paidAt,
          createdAt: paidAt,
        };

        openingRentJe = createBoardingRentPaymentJournal({
          tenantId: ws.tenant.id,
          branchId: openingInvoice.branchId,
          invoice: openingInvoice,
          tenantName: created.fullName,
          roomNumber: room?.roomNumber ?? '-',
          paymentAccountCode: input.paymentAccountCode,
          accounts: ws.accounts,
          entrySeq: ws.journalEntries.length + (depJe ? 2 : 1),
          entryDate: input.checkInDate,
        });
      }

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        boardingRooms: (prev.boardingRooms ?? []).map((r) =>
          r.id === input.roomId ? { ...r, status: 'OCCUPIED' } : r
        ),
        boardingTenants: [created, ...(prev.boardingTenants ?? [])],
        boardingInvoices: openingInvoice
          ? [openingInvoice, ...(prev.boardingInvoices ?? [])]
          : prev.boardingInvoices,
        journalEntries: [
          ...(openingRentJe ? [openingRentJe] : []),
          ...(depJe ? [depJe] : []),
          ...prev.journalEntries,
        ],
      }));
      return created;
    },
    [activeWorkspace, regionalTaxRegistry, updateWorkspaceById]
  );

  const checkOutBoardingTenant: AppContextValue['checkOutBoardingTenant'] = useCallback(
    (tenantId) => {
      const ws = activeWorkspace;
      const target = (ws.boardingTenants ?? []).find((t) => t.id === tenantId);
      if (!target) return;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        boardingTenants: (prev.boardingTenants ?? []).map((t) =>
          t.id === tenantId ? { ...t, isActive: false } : t
        ),
        boardingRooms: (prev.boardingRooms ?? []).map((r) =>
          r.id === target.roomId ? { ...r, status: 'AVAILABLE' } : r
        ),
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const createBoardingInvoice: AppContextValue['createBoardingInvoice'] = useCallback(
    (input) => {
      const normalizedAddOns: BoardingFacilityAddOn[] | undefined =
        input.facilityAddOns && input.facilityAddOns.length > 0
          ? input.facilityAddOns
              .filter((a) => a.name.trim().length > 0)
              .map((a) => ({
                id: a.id || `addon-${Date.now().toString(36)}`,
                name: a.name.trim(),
                monthlyFee: new Decimal(a.monthlyFee || '0').toFixed(4),
                durationMode: a.durationMode ?? 'FOLLOW_RENT',
                durationMonths: a.durationMonths,
              }))
          : undefined;
      const regResolution = resolveEffectiveRegionalTax(
        'KOST_KONTRAKAN',
        activeWorkspace.tenant.settings?.regionalTax,
        regionalTaxRegistry
      );
      const calc = calculateBoardingInvoice({
        rentAmount: input.rentAmount,
        utilityFee: input.utilityFee,
        lateFee: input.lateFee,
        regionalTaxRate: regResolution.applies ? regResolution.rateDecimal : '0',
      });
      const bt = (activeWorkspace.boardingTenants ?? []).find((t) => t.id === input.boardingTenantId);
      const monthsCount = Math.max(
        1,
        Math.min(36, Math.round(input.monthsCount ?? (input.billingCycle === 'TAHUNAN' ? 12 : 1)))
      );
      const cycle = input.billingCycle ?? bt?.billingCycle ?? (monthsCount >= 12 ? 'TAHUNAN' : 'BULANAN');
      const dueDate = input.dueDate?.trim() || bt?.nextDueDate || `${input.periodMonth}-10`;
      const created: BoardingInvoice = {
        id: `binv-${Date.now().toString(36)}`,
        tenantId: activeWorkspace.tenant.id,
        branchId: activeBranchId !== 'ALL' ? activeBranchId : activeWorkspace.branches?.[0]?.id ?? null,
        roomId: input.roomId,
        boardingTenantId: input.boardingTenantId,
        periodMonth: input.periodMonth,
        billingCycle: cycle,
        monthsCount,
        dueDate,
        rentAmount: new Decimal(input.rentAmount || '0').toFixed(4),
        utilityFee: new Decimal(input.utilityFee || '0').toFixed(4),
        facilityAddOns: normalizedAddOns,
        lateFee: new Decimal(input.lateFee || '0').toFixed(4),
        lateFeePerDay: input.lateFeePerDay
          ? new Decimal(input.lateFeePerDay).toFixed(4)
          : undefined,
        daysOverdue: input.daysOverdue,
        regionalTaxAmount: calc.regionalTaxAmount,
        regionalTaxLabel: regResolution.applies ? regResolution.taxLabel : undefined,
        totalAmount: calc.totalAmount,
        pph42Amount: calc.pph42Amount,
        paymentStatus: 'UNPAID',
        paidAt: null,
        createdAt: new Date().toISOString(),
      };
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        boardingInvoices: [created, ...(prev.boardingInvoices ?? [])],
        boardingTenants: input.persistAddOnsToTenant
          ? (prev.boardingTenants ?? []).map((t) =>
              t.id === input.boardingTenantId
                ? { ...t, facilityAddOns: normalizedAddOns ?? [] }
                : t
            )
          : prev.boardingTenants,
      }));
      return created;
    },
    [
      activeBranchId,
      activeWorkspace.boardingTenants,
      activeWorkspace.branches,
      activeWorkspace.tenant.id,
      activeWorkspace.tenant.settings?.regionalTax,
      regionalTaxRegistry,
      updateWorkspaceById,
    ]
  );

  const payBoardingInvoice: AppContextValue['payBoardingInvoice'] = useCallback(
    (invoiceId, paymentAccountCode, options) => {
      const ws = activeWorkspace;
      const inv = (ws.boardingInvoices ?? []).find((i) => i.id === invoiceId);
      if (!inv || inv.paymentStatus === 'PAID') return;
      const bt = (ws.boardingTenants ?? []).find((t) => t.id === inv.boardingTenantId);
      const room = (ws.boardingRooms ?? []).find((r) => r.id === inv.roomId);

      // Apply optional late-fee override chosen by the Kost manager inside the unified Catat Bayar modal
      let effectiveInv = inv;
      if (options?.lateFeeOverride !== undefined) {
        const nextLate = new Decimal(options.lateFeeOverride || '0');
        const safeLate = nextLate.isNegative() ? new Decimal(0) : nextLate;
        const oldLate = new Decimal(inv.lateFee || '0');
        const diff = safeLate.minus(oldLate);
        const nextTotal = new Decimal(inv.totalAmount || '0').plus(diff);
        effectiveInv = {
          ...inv,
          lateFee: safeLate.toFixed(4),
          totalAmount: (nextTotal.isNegative() ? new Decimal(0) : nextTotal).toFixed(4),
        };
      }

      const je = createBoardingRentPaymentJournal({
        tenantId: ws.tenant.id,
        branchId: effectiveInv.branchId ?? ws.branches?.[0]?.id ?? null,
        invoice: effectiveInv,
        tenantName: bt?.fullName ?? 'Penghuni',
        roomNumber: room?.roomNumber ?? '-',
        paymentAccountCode,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      const paidAt = options?.paidAt
        ? new Date(`${options.paidAt.slice(0, 10)}T12:00:00.000Z`).toISOString()
        : new Date().toISOString();
      const monthsToExtend = Math.max(
        1,
        Math.round(
          effectiveInv.monthsCount ??
            ((effectiveInv.billingCycle ?? bt?.billingCycle) === 'TAHUNAN' ? 12 : 1)
        )
      );
      // Prepaid Kost rule: advance from the tenant's CURRENT nextDueDate (or invoice dueDate)
      // so paying early BEFORE the due date extends seamlessly from the due date!
      const baseDue = bt?.nextDueDate || effectiveInv.dueDate;
      const nextDueAfterPay = baseDue ? computePrepaidDueDate(baseDue, monthsToExtend) : undefined;
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        boardingInvoices: (prev.boardingInvoices ?? []).map((i) =>
          i.id === invoiceId
            ? {
                ...effectiveInv,
                paymentStatus: 'PAID',
                paidAt,
              }
            : i
        ),
        boardingTenants: (prev.boardingTenants ?? []).map((t) =>
          t.id === effectiveInv.boardingTenantId && nextDueAfterPay
            ? { ...t, nextDueDate: nextDueAfterPay }
            : t
        ),
        journalEntries: [je, ...prev.journalEntries],
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  // --- PETERNAKAN & PERTANIAN ---
  const createAgroBatch: AppContextValue['createAgroBatch'] = useCallback(
    (input) => {
      const created: AgroBatch = {
        id: `agro-${Date.now().toString(36)}`,
        tenantId: activeWorkspace.tenant.id,
        branchId: activeBranchId !== 'ALL' ? activeBranchId : activeWorkspace.branches?.[0]?.id ?? null,
        name: input.name.trim(),
        agroType: input.agroType,
        startDate: input.startDate,
        initialQty: new Decimal(input.initialQty || '0').toFixed(4),
        mortalityQty: '0.0000',
        unit: input.unit.trim() || (input.agroType === 'TERNAK' ? 'ekor' : 'hektar'),
        status: 'ACTIVE',
        accumulatedCost: '0.0000',
        notes: input.notes?.trim() || undefined,
        usages: [],
        harvests: [],
        createdAt: new Date().toISOString(),
      };
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        agroBatches: [created, ...(prev.agroBatches ?? [])],
      }));
      return created;
    },
    [activeBranchId, activeWorkspace.branches, activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const updateAgroMortality: AppContextValue['updateAgroMortality'] = useCallback(
    (batchId, mortalityQty) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        agroBatches: (prev.agroBatches ?? []).map((b) =>
          b.id === batchId ? { ...b, mortalityQty: new Decimal(mortalityQty || '0').toFixed(4) } : b
        ),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const addAgroBatchUsage: AppContextValue['addAgroBatchUsage'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const batch = (ws.agroBatches ?? []).find((b) => b.id === input.batchId);
      if (!batch) throw new Error('Batch Agro tidak ditemukan.');
      const res = recordAgroBatchUsage({
        tenantId: ws.tenant.id,
        branchId: batch.branchId ?? ws.branches?.[0]?.id ?? null,
        batch,
        usageCategory: input.usageCategory,
        productId: input.productId,
        description: input.description,
        qtyUsed: input.qtyUsed,
        unit: input.unit,
        unitCost: input.unitCost,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        agroBatches: (prev.agroBatches ?? []).map((b) => (b.id === batch.id ? res.updatedBatch : b)),
        products: input.productId
          ? prev.products.map((p) =>
              p.id === input.productId
                ? {
                    ...p,
                    stockQty: Decimal.max(
                      new Decimal(0),
                      new Decimal(p.stockQty || '0').minus(new Decimal(input.qtyUsed || '0'))
                    ).toFixed(4),
                  }
                : p
            )
          : prev.products,
        journalEntries: [res.journalEntry, ...prev.journalEntries],
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const harvestAgroBatch: AppContextValue['harvestAgroBatch'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const batch = (ws.agroBatches ?? []).find((b) => b.id === input.batchId);
      const targetProd = ws.products.find((p) => p.id === input.targetProductId);
      if (!batch || !targetProd) throw new Error('Batch atau produk hasil panen tidak ditemukan.');
      const res = recordAgroHarvest({
        tenantId: ws.tenant.id,
        branchId: batch.branchId ?? ws.branches?.[0]?.id ?? null,
        batch,
        targetProduct: targetProd,
        netHarvestQty: input.netHarvestQty,
        unit: input.unit,
        harvestDate: input.harvestDate,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        agroBatches: (prev.agroBatches ?? []).map((b) => (b.id === batch.id ? res.updatedBatch : b)),
        products: prev.products.map((p) => (p.id === targetProd.id ? res.updatedProduct : p)),
        journalEntries: [res.journalEntry, ...prev.journalEntries],
      }));
      return { unitHpp: res.harvest.unitHppComputed };
    },
    [activeWorkspace, updateWorkspaceById]
  );

  // --- MULTI-BRANCH, 3-STEP TRANSFER, SUPPLIER PO & BLIND OPNAME ---
  const addBranch: AppContextValue['addBranch'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const existingBranches = ws.branches ?? [];
      if (existingBranches.length >= 1 && !tenantHasAddOn(ws.tenant, 'ADDON_EXTRA_BRANCH')) {
        return existingBranches[0];
      }
      const created: Branch = {
        id: `br-${Date.now().toString(36)}`,
        tenantId: ws.tenant.id,
        code: input.code.trim().toUpperCase() || `CAB-${existingBranches.length + 1}`,
        name: input.name.trim(),
        branchType: input.branchType,
        address: input.address.trim(),
        phone: input.phone.trim(),
        nitku22: input.nitku22?.trim() || ws.tenant.nitku22,
        isDefault: existingBranches.length === 0,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const nextBranches = [...(prev.branches ?? []), created];
        const nextBranchStocks = ensureBranchStocksForTenant({
          tenantId: prev.tenant.id,
          branches: nextBranches,
          products: prev.products,
          existingStocks: prev.branchStocks ?? [],
        });
        return {
          ...prev,
          branches: nextBranches,
          branchStocks: nextBranchStocks,
        };
      });
      return created;
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const createStockTransfer: AppContextValue['createStockTransfer'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const now = new Date().toISOString();
      const seq = (ws.stockTransfers?.length ?? 0) + 1;
      const created: StockTransfer = {
        id: `trf-${Date.now().toString(36)}`,
        tenantId: ws.tenant.id,
        transferNumber: `TRF-${now.slice(0, 10).replace(/-/g, '')}-${String(seq).padStart(4, '0')}`,
        sourceBranchId: input.sourceBranchId,
        destinationBranchId: input.destinationBranchId,
        status: 'REQUESTED',
        requestedBy: session.fullName || 'Pemilik Usaha',
        notes: input.notes?.trim() || undefined,
        items: input.items.map((it, idx) => {
          const prod = ws.products.find((p) => p.id === it.productId);
          return {
            id: `trfi-${Date.now()}-${idx + 1}`,
            productId: it.productId,
            productNameSnapshot: prod?.name ?? 'Produk',
            unit: prod?.unit ?? 'pcs',
            requestedQty: new Decimal(it.requestedQty || '0').toFixed(4),
            shippedQty: '0.0000',
            receivedQty: '0.0000',
            damagedQty: '0.0000',
            unitCostAtShip: prod?.costPriceAvg ?? '0.0000',
          };
        }),
        createdAt: now,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        stockTransfers: [created, ...(prev.stockTransfers ?? [])],
      }));
      return created;
    },
    [activeWorkspace, session.fullName, updateWorkspaceById]
  );

  const shipStockTransferById: AppContextValue['shipStockTransferById'] = useCallback(
    (transferId) => {
      const ws = activeWorkspace;
      const trf = (ws.stockTransfers ?? []).find((t) => t.id === transferId);
      if (!trf) throw new Error('Data transfer tidak ditemukan.');
      const branches = ws.branches ?? [];
      const srcName = branches.find((b) => b.id === trf.sourceBranchId)?.name ?? 'Cabang Sumber';
      const dstName = branches.find((b) => b.id === trf.destinationBranchId)?.name ?? 'Cabang Tujuan';
      const ensuredStocks = ensureBranchStocksForTenant({
        tenantId: ws.tenant.id,
        branches,
        products: ws.products,
        existingStocks: ws.branchStocks ?? [],
      });
      const res = shipStockTransfer({
        tenantId: ws.tenant.id,
        transfer: trf,
        sourceBranchName: srcName,
        destinationBranchName: dstName,
        branchStocks: ensuredStocks,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        stockTransfers: (prev.stockTransfers ?? []).map((t) =>
          t.id === transferId ? res.updatedTransfer : t
        ),
        branchStocks: res.updatedBranchStocks,
        journalEntries: [res.journalEntry, ...prev.journalEntries],
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const receiveStockTransferById: AppContextValue['receiveStockTransferById'] = useCallback(
    (transferId, receivedQuantities) => {
      const ws = activeWorkspace;
      const trf = (ws.stockTransfers ?? []).find((t) => t.id === transferId);
      if (!trf) throw new Error('Data transfer tidak ditemukan.');
      const branches = ws.branches ?? [];
      const dstName = branches.find((b) => b.id === trf.destinationBranchId)?.name ?? 'Cabang Tujuan';
      const res = receiveStockTransfer({
        tenantId: ws.tenant.id,
        transfer: trf,
        destinationBranchName: dstName,
        receivedQuantities,
        branchStocks: ws.branchStocks ?? [],
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        stockTransfers: (prev.stockTransfers ?? []).map((t) =>
          t.id === transferId ? res.updatedTransfer : t
        ),
        branchStocks: res.updatedBranchStocks,
        journalEntries: [res.journalEntry, ...prev.journalEntries],
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const addSupplier: AppContextValue['addSupplier'] = useCallback(
    (input) => {
      const created: Supplier = {
        id: `sup-${Date.now().toString(36)}`,
        tenantId: activeWorkspace.tenant.id,
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        defaultTermDays: Math.max(0, input.defaultTermDays),
        notes: input.notes?.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        suppliers: [created, ...(prev.suppliers ?? [])],
      }));
      return created;
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const receivePoWithLandedCost: AppContextValue['receivePoWithLandedCost'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const po = (ws.purchaseOrders ?? []).find((p) => p.id === input.poId);
      if (!po) throw new Error('Purchase Order tidak ditemukan.');
      const ensured = ensureBranchStocksForTenant({
        tenantId: ws.tenant.id,
        branches: ws.branches ?? [],
        products: ws.products,
        existingStocks: ws.branchStocks ?? [],
      });
      const res = receivePurchaseOrderWithLandedCost({
        tenantId: ws.tenant.id,
        po,
        branchId: input.branchId,
        landedCostShipping: input.landedCostShipping,
        paymentType: input.paymentType,
        paymentAccountCode: input.paymentAccountCode,
        branchStocks: ensured,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        purchaseOrders: (prev.purchaseOrders ?? []).map((p) =>
          p.id === po.id ? res.updatedPo : p
        ),
        branchStocks: res.updatedBranchStocks,
        journalEntries: [res.journalEntry, ...prev.journalEntries],
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const receivePurchaseOrderPartial: AppContextValue['receivePurchaseOrderPartial'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const po = (ws.purchaseOrders ?? []).find((p) => p.id === input.poId);
      if (!po) throw new Error('Purchase Order tidak ditemukan.');
      if (po.status === 'RECEIVED' || po.status === 'CANCELLED') {
        throw new Error('PO ini sudah selesai diterima atau dibatalkan.');
      }

      const plan = computePartialPoReceivePlan(po, input.items);
      if (!plan.hasAnyReceivedNow) {
        throw new Error('Masukkan minimal 1 barang dengan jumlah terima lebih dari 0.');
      }

      const now = new Date().toISOString();
      const targetBranchId = input.branchId || po.branchId || ws.branches?.[0]?.id || '';
      const shippingDec = new Decimal(input.landedCostShipping || '0');
      const batchSubtotalDec = new Decimal(plan.batchSubtotal);
      const batchGrandDec = batchSubtotalDec.plus(shippingDec);

      const updatedProductMap = new Map(ws.products.map((p) => [p.id, { ...p }]));
      const ensuredBranchStocks = ensureBranchStocksForTenant({
        tenantId: ws.tenant.id,
        branches: ws.branches ?? [],
        products: ws.products,
        existingStocks: ws.branchStocks ?? [],
      }).map((bs) => ({ ...bs }));

      const newMovements: InventoryMovement[] = [];
      let receivedItemCount = 0;

      for (const planItem of plan.items) {
        const recNow = new Decimal(planItem.receivedNowQty);
        if (recNow.lte(0)) continue;
        receivedItemCount += 1;

        // Allocate shipping cost proportionally by batch line value
        const lineVal = new Decimal(planItem.batchLineTotal);
        const allocatedShipping =
          shippingDec.gt(0) && batchSubtotalDec.gt(0)
            ? shippingDec.times(lineVal.div(batchSubtotalDec))
            : new Decimal(0);
        const effectiveUnitCost = new Decimal(planItem.unitCost).plus(
          recNow.gt(0) ? allocatedShipping.div(recNow) : new Decimal(0)
        );

        const prod = updatedProductMap.get(planItem.productId);
        if (prod) {
          const calc = calculateRestockMovingAverage({
            currentQty: prod.stockQty,
            currentAvgCost: prod.costPriceAvg,
            addedQty: recNow.toFixed(4),
            purchaseUnitCost: effectiveUnitCost.toFixed(4),
          });
          prod.stockQty = calc.newQty;
          prod.costPriceAvg = calc.newAvgCost;
        }

        if (targetBranchId) {
          const bs = ensuredBranchStocks.find(
            (b) => b.branchId === targetBranchId && b.productId === planItem.productId
          );
          if (bs) {
            const calcBr = calculateRestockMovingAverage({
              currentQty: bs.stockQty,
              currentAvgCost: bs.movingAvgCost,
              addedQty: recNow.toFixed(4),
              purchaseUnitCost: effectiveUnitCost.toFixed(4),
            });
            bs.stockQty = calcBr.newQty;
            bs.movingAvgCost = calcBr.newAvgCost;
            bs.updatedAt = now;
          }
        }

        newMovements.push({
          id: `mov-popart-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          tenantId: ws.tenant.id,
          productId: planItem.productId,
          movementType: 'IN_PURCHASE',
          qtyChange: recNow.toFixed(4),
          unitCost: effectiveUnitCost.toFixed(4),
          referenceId: input.receiptNumber?.trim() || po.poNumber,
          notes:
            input.notes?.trim() ||
            `Terima ${plan.nextStatus === 'PARTIAL' ? 'parsial' : 'penuh'} PO ${po.poNumber}`,
          receiptNumber: input.receiptNumber?.trim() || po.poNumber,
          supplierName: po.supplierName,
          actorName: session.fullName || 'Pengguna',
          createdAt: now,
        });
      }

      const newJournals: typeof ws.journalEntries = [];
      if (batchGrandDec.gt(0)) {
        const creditAccountCode =
          input.paymentType === 'TEMPO_HUTANG' ? '2101' : input.paymentAccountCode;
        const entryDate = now.slice(0, 10);
        newJournals.push(
          buildJournalEntry({
            id: `je-popart-${Date.now()}`,
            tenantId: ws.tenant.id,
            branchId: targetBranchId || null,
            entryNumber: `PO-${entryDate.replace(/-/g, '')}-${String(ws.journalEntries.length + 1).padStart(4, '0')}`,
            entryDate,
            sourceModule: 'INVENTORY',
            sourceId: po.id,
            description: `Penerimaan ${plan.nextStatus === 'PARTIAL' ? 'Parsial' : 'Selesai'} PO ${po.poNumber} (${po.supplierName})`,
            accounts: ws.accounts,
            draftLines: [
              {
                accountCode: '1105',
                debit: batchGrandDec.toFixed(4),
                credit: '0.0000',
                memo: `Masuk stok dari PO ${po.poNumber} (${receivedItemCount} item)`,
              },
              {
                accountCode: creditAccountCode,
                debit: '0.0000',
                credit: batchGrandDec.toFixed(4),
                memo:
                  input.paymentType === 'TEMPO_HUTANG'
                    ? `Utang supplier ${po.supplierName} (${po.poNumber})`
                    : `Pembayaran tunai/transfer PO ${po.poNumber}`,
              },
            ],
          })
        );
      }

      const planByProduct = new Map(plan.items.map((pi) => [pi.productId, pi]));
      const updatedPo: PurchaseOrder = {
        ...po,
        branchId: targetBranchId || po.branchId,
        status: plan.nextStatus,
        paymentType: input.paymentType,
        landedCostShipping: new Decimal(po.landedCostShipping || '0')
          .plus(shippingDec)
          .toFixed(4),
        paidAmount:
          input.paymentType === 'TUNAI'
            ? new Decimal(po.paidAmount || po.amountPaid || '0')
                .plus(batchGrandDec)
                .toFixed(4)
            : po.paidAmount || po.amountPaid || '0.0000',
        receivedAt: plan.nextStatus === 'RECEIVED' ? now : po.receivedAt,
        items: po.items.map((it) => {
          const pi = planByProduct.get(it.productId);
          return pi
            ? {
                ...it,
                receivedQty: pi.newTotalReceivedQty,
              }
            : it;
        }),
      };

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: prev.products.map((p) => updatedProductMap.get(p.id) ?? p),
        branchStocks: ensuredBranchStocks,
        inventoryMovements: [...newMovements, ...prev.inventoryMovements],
        journalEntries: [...newJournals, ...prev.journalEntries],
        purchaseOrders: (prev.purchaseOrders ?? []).map((p) =>
          p.id === po.id ? updatedPo : p
        ),
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'PURCHASE_ORDER',
            `[Audit Terima PO ${plan.nextStatus === 'PARTIAL' ? 'Parsial' : 'Lengkap'}] ${po.poNumber} (${po.supplierName}) · ${receivedItemCount} item masuk stok · Batch Rp${batchGrandDec.toFixed(0)} · Sisa ${new Decimal(plan.totalRemainingQty).toDecimalPlaces(0).toString()} unit`
          ),
          ...(prev.activityLogs ?? []),
        ].slice(0, 300),
      }));

      return {
        nextStatus: plan.nextStatus,
        batchTotal: batchGrandDec.toFixed(4),
        receivedItemCount,
      };
    },
    [activeWorkspace, makeActivityLog, session.fullName, updateWorkspaceById]
  );

  const paySupplierDebt: AppContextValue['paySupplierDebt'] = useCallback(
    (poId, payAmount, paymentAccountCode, notes) => {
      const ws = activeWorkspace;
      const po = (ws.purchaseOrders ?? []).find((p) => p.id === poId);
      if (!po) throw new Error('PO hutang supplier tidak ditemukan.');
      const res = recordSupplierDebtPayment({
        tenantId: ws.tenant.id,
        po,
        payAmount,
        paymentAccountCode,
        notes,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        purchaseOrders: (prev.purchaseOrders ?? []).map((p) =>
          p.id === poId ? res.updatedPo : p
        ),
        journalEntries: [res.journalEntry, ...prev.journalEntries],
      }));
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const createBlindOpnameSession: AppContextValue['createBlindOpnameSession'] = useCallback(
    (branchId, isBlindCount) => {
      const ws = activeWorkspace;
      const now = new Date().toISOString();
      const ensured = ensureBranchStocksForTenant({
        tenantId: ws.tenant.id,
        branches: ws.branches ?? [],
        products: ws.products,
        existingStocks: ws.branchStocks ?? [],
      });
      const branchItems = ensured.filter((bs) => bs.branchId === branchId);
      const seq = (ws.stockOpnameSessions?.length ?? 0) + 1;
      const created: StockOpnameSession = {
        id: `opn-${Date.now().toString(36)}`,
        tenantId: ws.tenant.id,
        branchId,
        sessionNumber: `SO-${now.slice(0, 10).replace(/-/g, '')}-${String(seq).padStart(4, '0')}`,
        isBlindCount,
        status: 'IN_PROGRESS',
        createdBy: session.fullName || 'Petugas SO',
        totalVarianceValue: '0.0000',
        items: branchItems.map((bs, idx) => {
          const prod = ws.products.find((p) => p.id === bs.productId);
          return {
            id: `opni-${Date.now()}-${idx + 1}`,
            productId: bs.productId,
            productNameSnapshot: prod?.name ?? bs.productId,
            barcodeQr: prod?.barcodeQr,
            unit: prod?.unit ?? 'pcs',
            systemQtySnapshot: bs.stockQty,
            physicalQty: isBlindCount ? '0.0000' : bs.stockQty,
            varianceQty: '0.0000',
            unitCostSnapshot: bs.movingAvgCost,
            varianceValue: '0.0000',
          };
        }),
        createdAt: now,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        branchStocks: ensured,
        stockOpnameSessions: [created, ...(prev.stockOpnameSessions ?? [])],
      }));
      return created;
    },
    [activeWorkspace, session.fullName, updateWorkspaceById]
  );

  const updateOpnamePhysicalQty: AppContextValue['updateOpnamePhysicalQty'] = useCallback(
    (sessionId, productId, physicalQty) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        stockOpnameSessions: (prev.stockOpnameSessions ?? []).map((sess) => {
          if (sess.id !== sessionId) return sess;
          return {
            ...sess,
            items: sess.items.map((it) => {
              if (it.productId !== productId) return it;
              const phys = new Decimal(physicalQty || '0');
              const sys = new Decimal(it.systemQtySnapshot || '0');
              const diff = phys.minus(sys);
              const val = diff.times(new Decimal(it.unitCostSnapshot || '0'));
              return {
                ...it,
                physicalQty: phys.toFixed(4),
                varianceQty: diff.toFixed(4),
                varianceValue: val.toFixed(4),
              };
            }),
          };
        }),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const approveOpnameSessionById: AppContextValue['approveOpnameSessionById'] = useCallback(
    (sessionId) => {
      const ws = activeWorkspace;
      const target = (ws.stockOpnameSessions ?? []).find((s) => s.id === sessionId);
      if (!target) throw new Error('Sesi Stock Opname tidak ditemukan.');
      const branchName =
        (ws.branches ?? []).find((b) => b.id === target.branchId)?.name ?? 'Cabang Utama';
      const res = approveStockOpnameSession({
        tenantId: ws.tenant.id,
        session: target,
        branchName,
        approvedBy: session.fullName || 'Pemilik Usaha',
        branchStocks: ws.branchStocks ?? [],
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const itemPhysicalMap = new Map(
          res.updatedSession.items.map((it) => [it.productId, it.physicalQty])
        );
        const nextProducts = prev.products.map((p) => {
          const phys = itemPhysicalMap.get(p.id);
          if (phys === undefined) return p;
          const split = resolveProductStockSplit({
            ...p,
            stockQty: phys,
          });
          return {
            ...p,
            stockQty: split.totalQty,
            warehouseQty: split.warehouseQty,
            shelfQty: split.shelfQty,
          };
        });
        return {
          ...prev,
          products: nextProducts,
          stockOpnameSessions: (prev.stockOpnameSessions ?? []).map((s) =>
            s.id === sessionId ? res.updatedSession : s
          ),
          branchStocks: res.updatedBranchStocks,
          journalEntries: res.journalEntry
            ? [res.journalEntry, ...prev.journalEntries]
            : prev.journalEntries,
        };
      });
    },
    [activeWorkspace, session.fullName, updateWorkspaceById]
  );

  const transferProductShelfWarehouse: AppContextValue['transferProductShelfWarehouse'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const target = ws.products.find((p) => p.id === input.productId);
      if (!target) throw new Error('Produk tidak ditemukan.');
      const res = transferWarehouseAndShelf({
        product: target,
        qty: input.qty,
        direction: input.direction,
      });
      const dirLabel =
        input.direction === 'TO_SHELF' ? 'Gudang ke Rak Pajangan' : 'Rak Pajangan ke Gudang';
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === target.id
            ? {
                ...p,
                stockQty: res.totalQty,
                warehouseQty: res.warehouseQty,
                shelfQty: res.shelfQty,
              }
            : p
        ),
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'STOCK_TRANSFER',
            `Pindah stok "${target.name}" (${new Decimal(res.transferredQty).toDecimalPlaces(2).toString()} ${target.unit}) dari ${dirLabel}${input.notes?.trim() ? ` · ${input.notes.trim()}` : ''}`
          ),
          ...(prev.activityLogs ?? []),
        ],
      }));
      return {
        warehouseQty: res.warehouseQty,
        shelfQty: res.shelfQty,
        totalQty: res.totalQty,
      };
    },
    [activeWorkspace, makeActivityLog, updateWorkspaceById]
  );

  // --- ADVANCED POS: SHIFT, OPEN/SPLIT BILL, MOVE/MERGE TABLE, VOID AUDIT, PROMO, PRICETIER, CRM ---
  const openCashierShift: AppContextValue['openCashierShift'] = useCallback(
    (openingCash) => {
      const ws = activeWorkspace;
      const branchId =
        activeBranchId !== 'ALL' ? activeBranchId : ws.branches?.[0]?.id ?? 'default-branch';
      const created: CashierShift = {
        id: `shift-${Date.now().toString(36)}`,
        tenantId: ws.tenant.id,
        branchId,
        cashierName: session.fullName || 'Kasir',
        cashierEmail: session.email || 'kasir@toko.id',
        openedAt: new Date().toISOString(),
        openingCash: new Decimal(openingCash || '0').toFixed(4),
        expectedCash: new Decimal(openingCash || '0').toFixed(4),
        status: 'OPEN',
      };
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        cashierShifts: [created, ...(prev.cashierShifts ?? [])],
      }));
      return created;
    },
    [activeBranchId, activeWorkspace, session.email, session.fullName, updateWorkspaceById]
  );

  const closeActiveCashierShift: AppContextValue['closeActiveCashierShift'] = useCallback(
    (actualClosingCash) => {
      const ws = activeWorkspace;
      const openShift = (ws.cashierShifts ?? []).find((s) => s.status === 'OPEN');
      if (!openShift) throw new Error('Tidak ada shift kasir yang sedang dibuka.');
      const recon = computeLiveShiftReconciliation({
        tenantName: ws.tenant.name,
        shift: openShift,
        orders: ws.orders,
        expenses: ws.expenses,
        actualCashCounted: actualClosingCash,
      });
      const shiftWithExpected: CashierShift = {
        ...openShift,
        expectedCash: recon.expectedCashInDrawer,
        nonCashTotal: recon.totalNonCashSales,
      };
      const res = closeCashierShift({
        tenantId: ws.tenant.id,
        shift: shiftWithExpected,
        actualClosingCash,
        accounts: ws.accounts,
        entrySeq: ws.journalEntries.length + 1,
      });
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        cashierShifts: (prev.cashierShifts ?? []).map((s) =>
          s.id === openShift.id ? res.closedShift : s
        ),
        journalEntries: res.journalEntry
          ? [res.journalEntry, ...prev.journalEntries]
          : prev.journalEntries,
        auditLogs: res.auditLog ? [res.auditLog, ...(prev.auditLogs ?? [])] : prev.auditLogs ?? [],
      }));
      return {
        variance: res.closedShift.cashVariance ?? '0.0000',
        closedShift: res.closedShift,
      };
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const holdOpenBill: AppContextValue['holdOpenBill'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const now = new Date().toISOString();
      const result = processOrderCheckout({
        tenant: ws.tenant,
        products: ws.products,
        recipes: ws.recipes,
        accounts: ws.accounts,
        cart: input.cart,
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: input.customerName || 'Tamu Meja',
        tableId: input.tableId ?? null,
        tableNumber: input.tableNumber,
        discountAmount: input.discountAmount ?? '0',
        journalSeqStart: ws.journalEntries.length + 1,
      });
      const openOrder: Order = {
        ...result.order,
        id: `open-${Date.now().toString(36)}`,
        branchId: activeBranchId !== 'ALL' ? activeBranchId : ws.branches?.[0]?.id ?? null,
        orderMode: input.orderMode ?? 'DINE_IN',
        customerPhoneWa: input.customerPhoneWa,
        isOpenBill: true,
        paymentStatus: 'UNPAID',
        payment: undefined,
        createdAt: now,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        orders: [openOrder, ...prev.orders],
      }));
      return openOrder;
    },
    [activeBranchId, activeWorkspace, updateWorkspaceById]
  );

  const settleOpenBill: AppContextValue['settleOpenBill'] = useCallback(
    (orderId, paymentMethod) => {
      const ws = activeWorkspace;
      const openOrd = ws.orders.find(
        (o) => o.id === orderId && (o.isOpenBill || o.paymentStatus === 'UNPAID')
      );
      if (!openOrd) return null;
      const result = processOrderCheckout({
        tenant: ws.tenant,
        products: ws.products,
        recipes: ws.recipes,
        accounts: ws.accounts,
        cart: openOrd.items.map((it) => ({
          productId: it.productId,
          qty: Number(it.qty),
          notes: it.notes,
        })),
        orderSource: openOrd.orderSource,
        paymentMethod,
        customerName: openOrd.customerName,
        tableId: openOrd.tableId ?? null,
        tableNumber: openOrd.tableNumber,
        discountAmount: openOrd.discountAmount,
        journalSeqStart: ws.journalEntries.length + 1,
        regionalTaxRegistry,
      });
      const settled: Order = {
        ...result.order,
        id: openOrd.id,
        orderNumber: openOrd.orderNumber,
        branchId: openOrd.branchId,
        orderMode: openOrd.orderMode,
        parentOrderId: openOrd.parentOrderId,
        customerPhoneWa: openOrd.customerPhoneWa,
        isOpenBill: false,
        cashierEmail: session.email,
      };
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const orderGrand = new Decimal(settled.grandTotal || '0');
        const isCash = paymentMethod === 'CASH';
        return {
          ...prev,
          products: result.updatedProducts,
          orders: prev.orders.map((o) => (o.id === openOrd.id ? settled : o)),
          inventoryMovements: [...result.newInventoryMovements, ...prev.inventoryMovements],
          journalEntries: [...result.newJournalEntries, ...prev.journalEntries],
          cashierShifts: (prev.cashierShifts ?? []).map((sh) => {
            if (sh.status !== 'OPEN') return sh;
            if (sh.branchId && settled.branchId && sh.branchId !== settled.branchId) return sh;
            return isCash
              ? {
                  ...sh,
                  expectedCash: new Decimal(sh.expectedCash || sh.openingCash || '0')
                    .plus(orderGrand)
                    .toFixed(4),
                }
              : {
                  ...sh,
                  nonCashTotal: new Decimal(sh.nonCashTotal || '0').plus(orderGrand).toFixed(4),
                };
          }),
        };
      });

      const shouldBufferLocally =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        normalizeWorkspaceSyncPolicy(ws.tenant.settings?.syncPolicy).mode === 'DAILY_SCHEDULED';
      if (shouldBufferLocally) {
        const txSource = settled.orderSource === 'QR_SELF_ORDER' ? 'QR_SELF_ORDER' : 'POS_CASHIER';
        enqueueOfflineTransaction({
          source: txSource,
          tenantId: ws.tenant.id,
          orderNumber: settled.orderNumber,
          summary: `${settled.customerName} (${settled.items.length} item)`,
          grandTotal: settled.grandTotal,
        });
        void saveOfflineTransactionRecord(
          buildIndexedDbOfflineTransaction({
            tenantId: ws.tenant.id,
            source: txSource,
            order: settled,
            inventoryMovements: result.newInventoryMovements,
            journalEntries: result.newJournalEntries,
          })
        );
      }

      if (openOrd.orderSource === 'QR_SELF_ORDER' && ws.tenant.settings.autoPrintQrOrders) {
        setAutoPrintQueue((q) =>
          q.some((item) => item.id === `ap-${settled.id}`)
            ? q
            : [
                {
                  id: `ap-${settled.id}`,
                  order: settled,
                  tenantName: ws.tenant.name,
                  receivedAt: settled.payment?.paidAt || new Date().toISOString(),
                },
                ...q,
              ]
        );
      }

      const settledStockUpdates = extractStockUpdatesFromProducts(
        ws.products,
        result.updatedProducts,
      );
      void publishRealtimeClientEvent({
        channel: `tenant:${ws.tenant.id}`,
        type: 'WORKSPACE_LIVE_DELTA',
        payload: {
          originDeviceId: localDeviceId,
          tenantId: ws.tenant.id,
          action: 'ORDER_SETTLED',
          actorName: session.fullName || 'Kasir',
          orders: [settled],
          journalEntries: result.newJournalEntries,
          inventoryMovements: result.newInventoryMovements,
          stockUpdates: settledStockUpdates,
          emittedAt: new Date().toISOString(),
        },
        authToken: session.token,
      });

      if (openOrd.orderSource === 'QR_SELF_ORDER') {
        void fetch(`/api/qr-orders/${encodeURIComponent(openOrd.id)}/cashier-confirm`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
          },
          body: JSON.stringify({ tenantId: ws.tenant.id }),
        }).catch(() => {
          // Silent SSE fallback already notifies tenant channel
        });
      }

      return settled;
    },
    [activeWorkspace, regionalTaxRegistry, session.email, session.token, updateWorkspaceById]
  );

  const splitOpenBill: AppContextValue['splitOpenBill'] = useCallback(
    (orderId, mode, splitValue) => {
      const ws = activeWorkspace;
      const orig = ws.orders.find(
        (o) => o.id === orderId && (o.isOpenBill || o.paymentStatus === 'UNPAID')
      );
      if (!orig) return [];

      const now = new Date().toISOString();
      let createdParts: Order[] = [];

      if (mode === 'EQUAL') {
        const parts = Math.max(2, Math.min(8, Number(splitValue) || 2));
        const subEach = new Decimal(orig.subtotal).div(parts).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        const taxEach = new Decimal(orig.taxAmount).div(parts).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        const svcEach = new Decimal(orig.serviceCharge).div(parts).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        const grandEach = subEach.plus(taxEach).plus(svcEach);
        createdParts = Array.from({ length: parts }, (_, idx) => ({
          ...orig,
          id: `${orig.id}-split-${idx + 1}`,
          parentOrderId: orig.id,
          orderNumber: `${orig.orderNumber}-S${idx + 1}`,
          customerName: `${orig.customerName} (Split ${idx + 1}/${parts})`,
          subtotal: subEach.toFixed(4),
          taxAmount: taxEach.toFixed(4),
          serviceCharge: svcEach.toFixed(4),
          grandTotal: grandEach.toFixed(4),
          createdAt: now,
        }));
      } else {
        const selectedIds = new Set(Array.isArray(splitValue) ? splitValue : []);
        const groupA = orig.items.filter((i) => selectedIds.has(i.id));
        const groupB = orig.items.filter((i) => !selectedIds.has(i.id));
        if (groupA.length === 0 || groupB.length === 0) return [orig];

        const buildPart = (items: Order['items'], suffix: string): Order => {
          const sub = items.reduce(
            (s, i) => s.plus(new Decimal(i.qty).times(new Decimal(i.unitPrice))),
            new Decimal(0)
          );
          const ratio = new Decimal(orig.subtotal).gt(0) ? sub.div(new Decimal(orig.subtotal)) : new Decimal(0.5);
          const tax = new Decimal(orig.taxAmount).times(ratio).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
          const svc = new Decimal(orig.serviceCharge).times(ratio).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
          return {
            ...orig,
            id: `${orig.id}-${suffix}`,
            parentOrderId: orig.id,
            orderNumber: `${orig.orderNumber}-${suffix}`,
            customerName: `${orig.customerName} (${suffix})`,
            items,
            subtotal: sub.toFixed(4),
            taxAmount: tax.toFixed(4),
            serviceCharge: svc.toFixed(4),
            grandTotal: sub.plus(tax).plus(svc).toFixed(4),
            createdAt: now,
          };
        };
        createdParts = [buildPart(groupA, 'A'), buildPart(groupB, 'B')];
      }

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        orders: [...createdParts, ...prev.orders.filter((o) => o.id !== orig.id)],
      }));
      return createdParts;
    },
    [activeWorkspace, updateWorkspaceById]
  );

  const moveOrMergeTable: AppContextValue['moveOrMergeTable'] = useCallback(
    (orderId, targetTableId, targetTableNumber, mergeWithOrderId) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const src = prev.orders.find((o) => o.id === orderId);
        if (!src) return prev;
        if (mergeWithOrderId) {
          const dst = prev.orders.find((o) => o.id === mergeWithOrderId);
          if (!dst) return prev;
          const mergedItems = [...dst.items, ...src.items];
          const mergedSub = new Decimal(dst.subtotal).plus(new Decimal(src.subtotal));
          const mergedTax = new Decimal(dst.taxAmount).plus(new Decimal(src.taxAmount));
          const mergedSvc = new Decimal(dst.serviceCharge).plus(new Decimal(src.serviceCharge));
          const mergedOrder: Order = {
            ...dst,
            items: mergedItems,
            subtotal: mergedSub.toFixed(4),
            taxAmount: mergedTax.toFixed(4),
            serviceCharge: mergedSvc.toFixed(4),
            grandTotal: mergedSub.plus(mergedTax).plus(mergedSvc).toFixed(4),
          };
          return {
            ...prev,
            orders: prev.orders
              .filter((o) => o.id !== src.id)
              .map((o) => (o.id === dst.id ? mergedOrder : o)),
          };
        }
        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? { ...o, tableId: targetTableId, tableNumber: targetTableNumber }
              : o
          ),
        };
      });
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const voidOrderWithAudit: AppContextValue['voidOrderWithAudit'] = useCallback(
    (orderId, reason) => {
      const ws = activeWorkspace;
      const target = ws.orders.find((o) => o.id === orderId);
      if (!target || target.paymentStatus === 'VOID') return;
      const now = new Date().toISOString();
      const audit: AuditLog = {
        id: `aud-void-${Date.now()}`,
        tenantId: ws.tenant.id,
        branchId: target.branchId ?? ws.branches?.[0]?.id ?? null,
        actorName: session.fullName || 'Kasir',
        actorEmail: session.email || 'kasir@toko.id',
        actionType: 'VOID_ORDER',
        referenceId: target.id,
        amount: target.grandTotal,
        reason: reason.trim() || 'Pembatalan transaksi kasir',
        createdAt: now,
      };
      // Reverse any posted sales journals tied to this order (immutable ledger rule)
      const relatedJournals = ws.journalEntries.filter(
        (je) => je.sourceId === target.id && je.status === 'POSTED'
      );
      const reversingEntries = relatedJournals.map((je, idx) =>
        createReversingJournalEntry({
          original: je,
          reason: `Void order ${target.orderNumber}: ${audit.reason}`,
          accounts: ws.accounts,
          entrySeq: ws.journalEntries.length + idx + 1,
        })
      );
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const targetTs = new Date(target.createdAt).getTime();
        const wasPaidCash = target.paymentStatus === 'PAID' && (target.payment?.paymentMethod ?? 'CASH') === 'CASH';
        const wasPaidNonCash = target.paymentStatus === 'PAID' && target.payment?.paymentMethod && target.payment.paymentMethod !== 'CASH';
        const voidGrand = new Decimal(target.grandTotal || '0');
        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === orderId ? { ...o, paymentStatus: 'VOID', isOpenBill: false } : o
          ),
          cashierShifts: (prev.cashierShifts ?? []).map((sh) => {
            if (sh.status !== 'OPEN') return sh;
            const openTs = new Date(sh.openedAt).getTime();
            if (Number.isNaN(targetTs) || Number.isNaN(openTs) || targetTs < openTs) return sh;
            if (sh.branchId && target.branchId && sh.branchId !== target.branchId) return sh;
            if (wasPaidCash) {
              return {
                ...sh,
                expectedCash: Decimal.max(
                  new Decimal(0),
                  new Decimal(sh.expectedCash || sh.openingCash || '0').minus(voidGrand)
                ).toFixed(4),
              };
            }
            if (wasPaidNonCash) {
              return {
                ...sh,
                nonCashTotal: Decimal.max(
                  new Decimal(0),
                  new Decimal(sh.nonCashTotal || '0').minus(voidGrand)
                ).toFixed(4),
              };
            }
            return sh;
          }),
          journalEntries: [
            ...reversingEntries,
            ...prev.journalEntries.map((je) =>
              relatedJournals.some((r) => r.id === je.id) ? { ...je, status: 'REVERSED' as const } : je
            ),
          ],
          auditLogs: [audit, ...(prev.auditLogs ?? [])],
        };
      });
      void publishRealtimeClientEvent({
        channel: `tenant:${ws.tenant.id}`,
        type: 'WORKSPACE_LIVE_DELTA',
        payload: {
          originDeviceId: localDeviceId,
          tenantId: ws.tenant.id,
          action: 'ORDER_VOID',
          actorName: session.fullName || 'Kasir',
          orders: [{ ...target, paymentStatus: 'VOID', isOpenBill: false }],
          journalEntries: reversingEntries,
          reversedJournalIds: relatedJournals.map((r) => r.id),
          emittedAt: now,
        },
        authToken: session.token,
      });
    },
    [activeWorkspace, localDeviceId, session.email, session.fullName, session.token, updateWorkspaceById]
  );

  const addPromotion: AppContextValue['addPromotion'] = useCallback(
    (input) => {
      const created: Promotion = {
        ...input,
        id: `promo-${Date.now().toString(36)}`,
        tenantId: activeWorkspace.tenant.id,
        discountValue: new Decimal(input.discountValue || '0').toFixed(4),
        minPurchase: new Decimal(input.minPurchase || '0').toFixed(4),
        createdAt: new Date().toISOString(),
      };
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        promotions: [created, ...(prev.promotions ?? [])],
      }));
      return created;
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const updatePromotion: AppContextValue['updatePromotion'] = useCallback(
    (promoId, patch) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        promotions: (prev.promotions ?? []).map((p) => {
          if (p.id !== promoId) return p;
          return {
            ...p,
            ...patch,
            discountValue:
              patch.discountValue !== undefined
                ? new Decimal(patch.discountValue || '0').toFixed(4)
                : p.discountValue,
            minPurchase:
              patch.minPurchase !== undefined
                ? new Decimal(patch.minPurchase || '0').toFixed(4)
                : p.minPurchase,
          };
        }),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const deletePromotion: AppContextValue['deletePromotion'] = useCallback(
    (promoId) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        promotions: (prev.promotions ?? []).filter((p) => p.id !== promoId),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const togglePromotion: AppContextValue['togglePromotion'] = useCallback(
    (promoId) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        promotions: (prev.promotions ?? []).map((p) =>
          p.id === promoId ? { ...p, isActive: !p.isActive } : p
        ),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const addPriceTier: AppContextValue['addPriceTier'] = useCallback(
    (input) => {
      const created: PriceTier = {
        ...input,
        id: `pt-${Date.now().toString(36)}`,
        tenantId: activeWorkspace.tenant.id,
        minQty: new Decimal(input.minQty || '1').toFixed(4),
        tierPrice: new Decimal(input.tierPrice || '0').toFixed(4),
      };
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        priceTiers: [created, ...(prev.priceTiers ?? [])],
      }));
      return created;
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const deletePriceTier: AppContextValue['deletePriceTier'] = useCallback(
    (tierId) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        priceTiers: (prev.priceTiers ?? []).filter((t) => t.id !== tierId),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const replaceProductPriceTiers: AppContextValue['replaceProductPriceTiers'] = useCallback(
    (productId, tiers) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const remaining = (prev.priceTiers ?? []).filter((t) => t.productId !== productId);
        const created: PriceTier[] = tiers
          .filter((t) => Number(t.minQty) >= 2 && Number(t.tierPrice) > 0)
          .map((t, idx) => ({
            id: `pt-${Date.now().toString(36)}-${idx}`,
            tenantId: activeWorkspace.tenant.id,
            productId,
            label: t.label.trim() || `Grosir >= ${Math.floor(Number(t.minQty))}`,
            minQty: new Decimal(t.minQty).toFixed(4),
            tierPrice: new Decimal(t.tierPrice).toFixed(4),
          }));
        return {
          ...prev,
          priceTiers: [...created, ...remaining],
        };
      });
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const addCrmCustomer: AppContextValue['addCrmCustomer'] = useCallback(
    (input) => {
      const normalizedName = input.name.trim().toLowerCase().replace(/\s+/g, ' ');
      const normalizedPhone = (input.phoneWa || '').replace(/\D/g, '');
      const existing = (activeWorkspace.crmCustomers ?? []).find((c) => {
        const sameName =
          normalizedName &&
          c.name.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedName;
        const samePhone =
          normalizedPhone.length >= 8 &&
          (c.phoneWa || '').replace(/\D/g, '') === normalizedPhone;
        return Boolean(sameName || samePhone);
      });

      if (existing) {
        const merged: CrmCustomer = {
          ...existing,
          name: input.name.trim() || existing.name,
          phoneWa: input.phoneWa.trim() || existing.phoneWa,
          notes: input.notes?.trim() || existing.notes,
        };
        updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
          ...prev,
          crmCustomers: (prev.crmCustomers ?? []).map((c) =>
            c.id === existing.id ? merged : c
          ),
        }));
        return merged;
      }

      const created: CrmCustomer = {
        ...input,
        id: `crm-${Date.now().toString(36)}`,
        tenantId: activeWorkspace.tenant.id,
        totalSpend: new Decimal(input.totalSpend || '0').toFixed(4),
        totalSpent: new Decimal(input.totalSpent || input.totalSpend || '0').toFixed(4),
        receivableBalance: new Decimal(input.receivableBalance || '0').toFixed(4),
        createdAt: new Date().toISOString(),
      };
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        crmCustomers: [created, ...(prev.crmCustomers ?? [])],
      }));
      return created;
    },
    [activeWorkspace.crmCustomers, activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const recordCrmReceivablePayment: AppContextValue['recordCrmReceivablePayment'] = useCallback(
    (customerId, payAmount, paymentAccountCode, notes) => {
      const ws = activeWorkspace;
      const cust = (ws.crmCustomers ?? []).find((c) => c.id === customerId);
      if (!cust) return null;
      const prevBalance = new Decimal(cust.receivableBalance || '0');
      const payDec = Decimal.min(prevBalance, new Decimal(payAmount || '0'));
      if (payDec.lte(0)) return null;
      const remainingAfter = Decimal.max(new Decimal(0), prevBalance.minus(payDec));
      const nowIso = new Date().toISOString();
      const entryDate = nowIso.slice(0, 10);
      const receiptNumber = `KBN-${entryDate.replace(/-/g, '')}-${String(ws.journalEntries.length + 1).padStart(4, '0')}`;
      const paymentLabel = paymentAccountCode === '1101' ? 'Kas Tunai (1101)' : 'Transfer Bank / QRIS (1102)';

      const je = buildJournalEntry({
        id: `je-ar-${Date.now()}`,
        tenantId: ws.tenant.id,
        branchId: activeBranchId !== 'ALL' ? activeBranchId : ws.branches?.[0]?.id ?? null,
        entryNumber: receiptNumber,
        entryDate,
        sourceModule: 'POS',
        sourceId: cust.id,
        description: `Cicilan / Pelunasan Kasbon ${cust.name} (${receiptNumber})`,
        accounts: ws.accounts,
        draftLines: [
          { accountCode: paymentAccountCode, debit: payDec.toFixed(4), credit: '0.0000', memo: `Penerimaan kasbon ${cust.name}` },
          { accountCode: '1104', debit: '0.0000', credit: payDec.toFixed(4), memo: `Pengurangan piutang usaha ${cust.name}` },
        ],
      });

      const paymentRecord = {
        id: `kbn-${Date.now().toString(36)}`,
        receiptNumber,
        amount: payDec.toFixed(4),
        remainingAfter: remainingAfter.toFixed(4),
        paymentAccountCode,
        paymentLabel,
        notes: notes?.trim() || undefined,
        paidAt: nowIso,
        actorName: session.fullName || 'Pengguna',
      };

      updateWorkspaceById(ws.tenant.id, (prev) => ({
        ...prev,
        crmCustomers: (prev.crmCustomers ?? []).map((c) =>
          c.id === customerId
            ? {
                ...c,
                receivableBalance: remainingAfter.toFixed(4),
                kasbonPayments: [paymentRecord, ...(c.kasbonPayments ?? [])].slice(0, 50),
              }
            : c
        ),
        journalEntries: [je, ...prev.journalEntries],
        activityLogs: [
          makeActivityLog(
            ws.tenant.id,
            'POS_SALE',
            `[Audit Cicilan Kasbon] ${cust.name} bayar Rp${payDec.toFixed(0)} (${paymentLabel}) · No. ${receiptNumber} · Sisa Rp${remainingAfter.toFixed(0)}`
          ),
          ...(prev.activityLogs ?? []),
        ].slice(0, 300),
      }));

      return {
        receiptNumber,
        paidAmount: payDec.toFixed(4),
        remainingAfter: remainingAfter.toFixed(4),
      };
    },
    [activeBranchId, activeWorkspace, makeActivityLog, session.fullName, updateWorkspaceById]
  );

  const updateRegionalTaxRule: AppContextValue['updateRegionalTaxRule'] = useCallback((rule) => {
    const nowIso = new Date().toISOString();
    const stampedRule: RegionalTaxRule = {
      ...rule,
      updatedAt: nowIso,
    };
    setRegionalTaxRegistry((prev) => {
      const exists = prev.some((r) => r.regionCode === stampedRule.regionCode);
      if (exists) {
        return prev.map((r) => (r.regionCode === stampedRule.regionCode ? stampedRule : r));
      }
      return [...prev, stampedRule];
    });
    // Auto-sync matching tenants immediately
    setWorkspaces((prev) =>
      prev.map((ws) => {
        const reg = ws.tenant.settings.regionalTax;
        if (!reg || reg.regionCode !== stampedRule.regionCode) return ws;
        return {
          ...ws,
          tenant: {
            ...ws.tenant,
            settings: {
              ...ws.tenant.settings,
              regionalTax: {
                ...reg,
                cityName: stampedRule.cityName,
                province: stampedRule.province,
                lastSyncedAt: nowIso,
              },
            },
          },
        };
      })
    );
  }, []);

  const syncLatestRegionalTaxes: AppContextValue['syncLatestRegionalTaxes'] = useCallback(() => {
    const nowIso = new Date().toISOString();
    const existingCodes = new Set(regionalTaxRegistry.map((r) => r.regionCode));
    const merged = mergeLatestRegionalTaxRegistry(regionalTaxRegistry);
    let addedCount = 0;
    let updatedCount = 0;
    for (const r of merged) {
      if (existingCodes.has(r.regionCode)) {
        updatedCount += 1;
      } else {
        addedCount += 1;
      }
    }
    setRegionalTaxRegistry(merged);
    const byCode = new Map(merged.map((r) => [r.regionCode, r]));
    const syncedTenants = workspaces.filter((ws) => {
      const reg = ws.tenant.settings.regionalTax;
      return Boolean(reg && byCode.has(reg.regionCode));
    }).length;
    setWorkspaces((prev) =>
      prev.map((ws) => {
        const reg = ws.tenant.settings.regionalTax;
        if (!reg) return ws;
        const matched = byCode.get(reg.regionCode);
        if (!matched) return ws;
        return {
          ...ws,
          tenant: {
            ...ws.tenant,
            settings: {
              ...ws.tenant.settings,
              regionalTax: {
                ...reg,
                cityName: matched.cityName,
                province: matched.province,
                lastSyncedAt: nowIso,
              },
            },
          },
        };
      })
    );
    return {
      addedCount,
      updatedCount,
      syncedTenants,
    };
  }, [regionalTaxRegistry, workspaces]);

  const updateTenantRegionalAndWa: AppContextValue['updateTenantRegionalAndWa'] = useCallback(
    (patch) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        tenant: {
          ...prev.tenant,
          settings: {
            ...prev.tenant.settings,
            ...(patch.businessWhatsappNumber !== undefined
              ? { businessWhatsappNumber: patch.businessWhatsappNumber.trim() }
              : {}),
            ...(patch.regionalTax !== undefined ? { regionalTax: patch.regionalTax } : {}),
            ...(patch.whatsappChannelMode !== undefined
              ? { whatsappChannelMode: patch.whatsappChannelMode }
              : {}),
            ...(patch.manualMonthlyTurnoverAdjustments !== undefined
              ? { manualMonthlyTurnoverAdjustments: patch.manualMonthlyTurnoverAdjustments }
              : {}),
            ...(patch.staticQrisImageUrl !== undefined
              ? { staticQrisImageUrl: patch.staticQrisImageUrl }
              : {}),
            ...(patch.staticQrisMerchantName !== undefined
              ? { staticQrisMerchantName: patch.staticQrisMerchantName.trim() }
              : {}),
          },
        },
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const updateVerticalOps: AppContextValue['updateVerticalOps'] = useCallback(
    (updater, revenuePosting) => {
      const ws = activeWorkspace;
      updateWorkspaceById(ws.tenant.id, (prev) => {
        const nextOps = updater(prev.verticalOps ?? {});
        const nextJournals = [...prev.journalEntries];
        if (revenuePosting) {
          const grossDec = new Decimal(revenuePosting.grossAmount || '0');
          const pbjtDec = new Decimal(revenuePosting.pbjtAmount || '0');
          const otaDec = new Decimal(revenuePosting.otaCommissionAmount || '0');
          const netCashDec = Decimal.max(new Decimal(0), grossDec.plus(pbjtDec).minus(otaDec));
          if (grossDec.gt(0)) {
            const cashAcc = revenuePosting.paymentAccountCode ?? '1102';
            const lines: Array<{ accountCode: string; debit: string; credit: string; memo?: string }> = [
              {
                accountCode: cashAcc,
                debit: netCashDec.toFixed(4),
                credit: '0',
                memo: revenuePosting.description,
              },
            ];
            if (otaDec.gt(0)) {
              lines.push({
                accountCode: '6105',
                debit: otaDec.toFixed(4),
                credit: '0',
                memo: 'Potongan Komisi Channel / OTA',
              });
            }
            lines.push({
              accountCode: '4101',
              debit: '0',
              credit: grossDec.toFixed(4),
              memo: 'Pendapatan Usaha (Di luar PBJT Daerah)',
            });
            if (pbjtDec.gt(0)) {
              lines.push({
                accountCode: '2102',
                debit: '0',
                credit: pbjtDec.toFixed(4),
                memo: 'Titipan PBJT Pajak Daerah (Terpisah dari Omzet Pemilik)',
              });
            }
            const today = new Date().toISOString().slice(0, 10);
            const je = buildJournalEntry({
              id: `je-vops-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              tenantId: prev.tenant.id,
              branchId: activeBranchId !== 'ALL' ? activeBranchId : prev.branches?.[0]?.id ?? null,
              entryNumber: `VOP-${today.replace(/-/g, '')}-${String(nextJournals.length + 1).padStart(4, '0')}`,
              entryDate: today,
              sourceModule: 'POS',
              sourceId: null,
              description: revenuePosting.description,
              accounts: prev.accounts,
              draftLines: lines,
            });
            nextJournals.unshift(je);
          }
        }
        return {
          ...prev,
          verticalOps: nextOps,
          journalEntries: nextJournals,
        };
      });
    },
    [activeBranchId, activeWorkspace, updateWorkspaceById]
  );

  const processSalesReturn: AppContextValue['processSalesReturn'] = useCallback(
    (input) => {
      const ws = activeWorkspace;
      const order = ws.orders.find((o) => o.id === input.orderId);
      if (!order) {
        return { ok: false, error: 'Transaksi penjualan tidak ditemukan.' };
      }

      const existingForOrder = (ws.salesReturns ?? []).filter((r) => r.orderId === order.id);
      const actorName = session.fullName || 'Pemilik Usaha';
      const branchId = activeBranchId !== 'ALL' ? activeBranchId : order.branchId ?? ws.branches?.[0]?.id ?? null;

      const exec = buildSalesReturnExecution({
        tenantId: ws.tenant.id,
        branchId,
        order,
        existingReturnsForOrder: existingForOrder,
        lines: input.lines,
        reason: input.reason,
        notes: input.notes,
        refundAccountCode: input.refundAccountCode,
        accounts: ws.accounts,
        processedByName: actorName,
      });

      if (!exec.ok || !exec.returnRecord || !exec.journalEntry) {
        return { ok: false, error: exec.error || 'Gagal memproses retur penjualan.' };
      }

      const deltaMap = new Map(
        (exec.stockDeltas ?? []).map((d) => [d.productId, new Decimal(d.qtyAdded)])
      );
      const nowIso = exec.returnRecord.createdAt;
      const returnRecord = exec.returnRecord;
      const journalEntry = exec.journalEntry;
      const movements = exec.inventoryMovements ?? [];

      updateWorkspaceById(ws.tenant.id, (prev) => {
        const nextProducts = prev.products.map((p) => {
          const added = deltaMap.get(p.id);
          if (!added) return p;
          return {
            ...p,
            stockQty: new Decimal(p.stockQty || '0').plus(added).toFixed(4),
          };
        });

        const nextBranchStocks = (prev.branchStocks ?? []).map((bs) => {
          if (branchId && bs.branchId !== branchId) return bs;
          const added = deltaMap.get(bs.productId);
          if (!added) return bs;
          return {
            ...bs,
            stockQty: new Decimal(bs.stockQty || '0').plus(added).toFixed(4),
            updatedAt: nowIso,
          };
        });

        const activityEntry: ActivityLogEntry = {
          id: `act-ret-${Date.now()}`,
          tenantId: prev.tenant.id,
          branchId,
          actorName,
          actorEmail: session.email || 'owner@kasirakun.id',
          actorRole: session.role === 'STAFF' ? 'STAFF' : session.role === 'MASTER_ADMIN' ? 'MASTER_ADMIN' : 'OWNER',
          actionType: 'SALES_RETURN',
          summary: `Retur ${returnRecord.returnNumber} atas Nota ${returnRecord.orderNumber} (Refund Rp${Math.round(Number(returnRecord.totalRefundAmount)).toLocaleString('id-ID')})`,
          createdAt: nowIso,
        };

        const auditEntry: AuditLog = {
          id: `aud-ret-${Date.now()}`,
          tenantId: prev.tenant.id,
          branchId,
          actorName,
          actorEmail: session.email || 'owner@kasirakun.id',
          actionType: 'REFUND',
          referenceId: returnRecord.returnNumber,
          amount: returnRecord.totalRefundAmount,
          reason: `Retur Penjualan ${returnRecord.orderNumber}: ${returnRecord.reason}`,
          createdAt: nowIso,
        };

        return {
          ...prev,
          products: nextProducts,
          branchStocks: nextBranchStocks,
          inventoryMovements: [...movements, ...prev.inventoryMovements],
          journalEntries: [journalEntry, ...prev.journalEntries],
          salesReturns: [returnRecord, ...(prev.salesReturns ?? [])],
          activityLogs: [activityEntry, ...(prev.activityLogs ?? [])],
          auditLogs: [auditEntry, ...(prev.auditLogs ?? [])],
        };
      });

      const returnStockUpdates = ws.products
        .filter((p) => deltaMap.has(p.id))
        .map((p) => ({
          productId: p.id,
          stockQty: new Decimal(p.stockQty || '0').plus(deltaMap.get(p.id)!).toFixed(4),
        }));
      void publishRealtimeClientEvent({
        channel: `tenant:${ws.tenant.id}`,
        type: 'WORKSPACE_LIVE_DELTA',
        payload: {
          originDeviceId: localDeviceId,
          tenantId: ws.tenant.id,
          action: 'SALES_RETURN',
          actorName,
          salesReturns: [returnRecord],
          journalEntries: [journalEntry],
          inventoryMovements: movements,
          stockUpdates: returnStockUpdates,
          emittedAt: nowIso,
        },
        authToken: session.token,
      });

      return { ok: true, record: returnRecord };
    },
    [activeBranchId, activeWorkspace, localDeviceId, session.email, session.fullName, session.role, session.token, updateWorkspaceById]
  );

  const updateGlobalContractTemplate: AppContextValue['updateGlobalContractTemplate'] = useCallback(
    (template) => {
      const stamped: DigitalContractTemplate = {
        ...template,
        scope: 'GLOBAL_MASTER',
        updatedBy: session.fullName || 'Master Admin',
        updatedAt: new Date().toISOString(),
      };
      setGlobalContractTemplates((prev) => {
        const exists = prev.some((t) => t.id === stamped.id);
        return exists ? prev.map((t) => (t.id === stamped.id ? stamped : t)) : [stamped, ...prev];
      });
    },
    [session.fullName]
  );

  const deleteGlobalContractTemplate: AppContextValue['deleteGlobalContractTemplate'] = useCallback(
    (templateId) => {
      setGlobalContractTemplates((prev) => prev.filter((t) => t.id !== templateId));
    },
    []
  );

  const saveTenantContractTemplate: AppContextValue['saveTenantContractTemplate'] = useCallback(
    (template) => {
      const stamped: DigitalContractTemplate = {
        ...template,
        scope: 'TENANT_CUSTOM',
        updatedBy: session.fullName || 'Pemilik Usaha',
        updatedAt: new Date().toISOString(),
      };
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => {
        const list = prev.contractTemplates ?? [];
        const exists = list.some((t) => t.id === stamped.id);
        return {
          ...prev,
          contractTemplates: exists
            ? list.map((t) => (t.id === stamped.id ? stamped : t))
            : [stamped, ...list],
        };
      });
    },
    [activeWorkspace.tenant.id, session.fullName, updateWorkspaceById]
  );

  const deleteTenantContractTemplate: AppContextValue['deleteTenantContractTemplate'] = useCallback(
    (templateId) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        contractTemplates: (prev.contractTemplates ?? []).filter((t) => t.id !== templateId),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const createDigitalContract: AppContextValue['createDigitalContract'] = useCallback(
    (contractInput) => {
      const nowIso = new Date().toISOString();
      const record: DigitalContractRecord = {
        ...contractInput,
        id: `dcon-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId: activeWorkspace.tenant.id,
        createdAt: nowIso,
      };
      const actorName = session.fullName || 'Pemilik Usaha';
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        digitalContracts: [record, ...(prev.digitalContracts ?? [])],
        activityLogs: [
          {
            id: `act-con-${Date.now()}`,
            tenantId: prev.tenant.id,
            actorName,
            actorEmail: session.email || 'owner@kasirakun.id',
            actorRole: session.role === 'STAFF' ? 'STAFF' : session.role === 'MASTER_ADMIN' ? 'MASTER_ADMIN' : 'OWNER',
            actionType: 'CONTRACT_GENERATED',
            summary: `Membuat Kontrak Digital ${record.contractNumber} untuk ${record.customerName}`,
            createdAt: nowIso,
          },
          ...(prev.activityLogs ?? []),
        ],
      }));
      return record;
    },
    [activeWorkspace.tenant.id, session.email, session.fullName, session.role, updateWorkspaceById]
  );

  const updateDigitalContractStatus: AppContextValue['updateDigitalContractStatus'] = useCallback(
    (contractId, status) => {
      updateWorkspaceById(activeWorkspace.tenant.id, (prev) => ({
        ...prev,
        digitalContracts: (prev.digitalContracts ?? []).map((c) =>
          c.id === contractId ? { ...c, status } : c
        ),
      }));
    },
    [activeWorkspace.tenant.id, updateWorkspaceById]
  );

  const value: AppContextValue = {
    route,
    navigate,
    workspaces,
    visibleWorkspaces,
    activeTenantId: activeWorkspace.tenant.id,
    activeWorkspace,
    switchTenant,
    findWorkspaceBySlug,
    autoPrintQueue,
    dismissAutoPrint,
    markReceiptPrinted,
    completePosCheckout,
    createPendingQrOrder,
    finalizeQrOrderViaWebhook,
    updateKitchenStatus,
    recordOperationalExpense,
    updateOperationalExpense,
    voidOperationalExpense,
    runMonthlyDepreciation,
    reverseJournal,
    addCustomField,
    removeCustomField,
    addCategory,
    updateCategory,
    deleteCategory,
    addTaxonomyValue,
    removeTaxonomyValue,
    addProductTypeItem,
    updateProductTypeItem,
    deleteProductTypeItem,
    addBrandItem,
    updateBrandItem,
    deleteBrandItem,
    addSizeItem,
    updateSizeItem,
    deleteSizeItem,
    addUnitItem,
    updateUnitItem,
    deleteUnitItem,
    applyCommonCategoryPresets,
    createPurchaseOrder,
    updatePurchaseOrderStatus,
    receivePurchaseOrderToStock,
    updateReceiptDesign,
    addProduct,
    updateProduct,
    deleteProduct,
    restockInventoryItem,
    adjustInventoryStock,
    bulkAdjustInventoryStock,
    addStaffAccount,
    updateStaffAccount,
    updateTenantStaffIdleTimeout,
    deleteStaffAccount,
    updateHrSettings,
    saveStaffBiometricProfile,
    recordStaffAttendanceCheckIn,
    recordStaffAttendanceCheckOut,
    upsertManualStaffAttendance,
    saveStaffCompensationProfile,
    generateOrUpdatePayrollSlip,
    approveAndPayPayrollSlip,
    saveProductRecipes,
    saveRecipeTemplate,
    deleteRecipeTemplate,
    addTable,
    updateTable,
    deleteTable,
    addFixedAsset,
    updateTenantProfile,
    toggleTenantModule,
    hasModule,
    frozenAddOnCodes,
    isModuleFrozen,
    isQrisFrozen,
    isWaAutoFrozen,
    updatePlatformModules,
    syncStatus,
    customers,
    session,
    activeCustomer,
    oauthPendingUser,
    betterAuthError,
    hydrateFromBetterAuthSession,
    refreshMasterBootstrap,
    loginAsMaster,
    loginAsCustomer,
    loginWithPasskey,
    completeServerAuthPayload,
    loginWithNativeBiometric,
    impersonateCustomer,
    exitImpersonation,
    updateOwnAccountProfile,
    updateOwnIdleTimeout,
    logoutSession,
    completeCustomerOnboarding,
    updateManagedCustomer,
    deactivateManagedCustomer,
    reactivateManagedCustomer,
    // All-In-One additions
    activeBranchId,
    setActiveBranchId,
    hasAddOn,
    switchHybridPlan,
    activateAddOn,
    deactivateAddOn,
    systemDemoConfig,
    demoRequests,
    updateDemoConfig,
    submitDemoRequest,
    approveDemoRequest,
    rejectDemoRequest,
    registerDemoTrialUser,
    registerDemoTrialGoogle,
    enterInstantDemo,
    impersonateDemoAccount,
    enterMagicDemo,
    addBoardingRoom,
    updateBoardingRoomStatus,
    checkInBoardingTenant,
    checkOutBoardingTenant,
    createBoardingInvoice,
    payBoardingInvoice,
    createAgroBatch,
    updateAgroMortality,
    addAgroBatchUsage,
    harvestAgroBatch,
    addBranch,
    createStockTransfer,
    shipStockTransferById,
    receiveStockTransferById,
    addSupplier,
    receivePoWithLandedCost,
    receivePurchaseOrderPartial,
    paySupplierDebt,
    createBlindOpnameSession,
    updateOpnamePhysicalQty,
    approveOpnameSessionById,
    transferProductShelfWarehouse,
    openCashierShift,
    closeActiveCashierShift,
    holdOpenBill,
    settleOpenBill,
    splitOpenBill,
    moveOrMergeTable,
    voidOrderWithAudit,
    addPromotion,
    updatePromotion,
    deletePromotion,
    togglePromotion,
    addPriceTier,
    deletePriceTier,
    replaceProductPriceTiers,
    addCrmCustomer,
    recordCrmReceivablePayment,
    regionalTaxRegistry,
    updateRegionalTaxRule,
    syncLatestRegionalTaxes,
    updateTenantRegionalAndWa,
    updateVerticalOps,
    processSalesReturn,
    globalContractTemplates,
    updateGlobalContractTemplate,
    deleteGlobalContractTemplate,
    saveTenantContractTemplate,
    deleteTenantContractTemplate,
    createDigitalContract,
    updateDigitalContractStatus,
    updateWorkspaceSyncPolicy: (patch: Partial<WorkspaceSyncPolicy>) => {
      const targetWs = activeWorkspace;
      const nextPolicy = normalizeWorkspaceSyncPolicy({
        ...targetWs.tenant.settings?.syncPolicy,
        ...patch,
      });
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(ACTIVE_SYNC_MODE_STORAGE_KEY, nextPolicy.mode);
        } catch {
          // ignore
        }
      }
      const targetTenantId = activeWorkspace.tenant.id;
      let latestNextWs: TenantWorkspaceData | null = null;
      setWorkspaces((prev) =>
        prev.map((w) => {
          if (w.tenant.id !== targetTenantId) return w;
          const updated: TenantWorkspaceData = {
            ...w,
            tenant: {
              ...w.tenant,
              settings: {
                ...w.tenant.settings,
                syncPolicy: nextPolicy,
              },
            },
          };
          latestNextWs = updated;
          return updated;
        })
      );
      if (session.token && latestNextWs) {
        void syncWorkspaceToServer(session.token, latestNextWs, { forceImmediate: true });
      }
    },
    updateTenantUiPreferences: (patch: {
      nightModeDefault?: boolean;
      quickLockPinHash?: string | null;
      enableCashierShiftMode?: boolean;
      loyaltyProgram?: LoyaltyProgramConfig;
      ownerClosingPhoneWa?: string;
      ownerAuthorizationPinHash?: string | null;
      requireManagerPinForSensitiveActions?: boolean;
      bypassManagerPinForOwnerLogin?: boolean;
    }) => {
      const targetTenantId = activeWorkspace.tenant.id;
      let latestNextWs: TenantWorkspaceData | null = null;
      setWorkspaces((prev) =>
        prev.map((w) => {
          if (w.tenant.id !== targetTenantId) return w;
          const updated: TenantWorkspaceData = {
            ...w,
            tenant: {
              ...w.tenant,
              settings: {
                ...w.tenant.settings,
                ...(patch.nightModeDefault !== undefined
                  ? { nightModeDefault: patch.nightModeDefault }
                  : {}),
                ...(patch.quickLockPinHash !== undefined
                  ? { quickLockPinHash: patch.quickLockPinHash }
                  : {}),
                ...(patch.enableCashierShiftMode !== undefined
                  ? { enableCashierShiftMode: patch.enableCashierShiftMode }
                  : {}),
                ...(patch.loyaltyProgram !== undefined
                  ? { loyaltyProgram: patch.loyaltyProgram }
                  : {}),
                ...(patch.ownerClosingPhoneWa !== undefined
                  ? { ownerClosingPhoneWa: patch.ownerClosingPhoneWa }
                  : {}),
                ...(patch.ownerAuthorizationPinHash !== undefined
                  ? { ownerAuthorizationPinHash: patch.ownerAuthorizationPinHash }
                  : {}),
                ...(patch.requireManagerPinForSensitiveActions !== undefined
                  ? {
                      requireManagerPinForSensitiveActions:
                        patch.requireManagerPinForSensitiveActions,
                    }
                  : {}),
                ...(patch.bypassManagerPinForOwnerLogin !== undefined
                  ? {
                      bypassManagerPinForOwnerLogin: patch.bypassManagerPinForOwnerLogin,
                    }
                  : {}),
              },
            },
          };
          latestNextWs = updated;
          return updated;
        })
      );
      if (session.token && latestNextWs) {
        void syncWorkspaceToServer(session.token, latestNextWs);
      }
    },
    recordSecurityAuditLog: (actionType: ActivityActionType, summary: string) => {
      const targetTenantId = activeWorkspace.tenant.id;
      const entry = makeActivityLog(targetTenantId, actionType, summary);
      let latestNextWs: TenantWorkspaceData | null = null;
      setWorkspaces((prev) =>
        prev.map((w) => {
          if (w.tenant.id !== targetTenantId) return w;
          const updated: TenantWorkspaceData = {
            ...w,
            activityLogs: [entry, ...(w.activityLogs ?? [])].slice(0, 300),
          };
          latestNextWs = updated;
          return updated;
        })
      );
      if (session.token && latestNextWs) {
        void syncWorkspaceToServer(session.token, latestNextWs);
      }
    },
    triggerManualBackupNow: async (options?: { refreshMasterCatalog?: boolean }) => {
      const nowIso = new Date().toISOString();
      if (!session.token) {
        return {
          ok: false,
          syncedOrders: 0,
          syncedSnapshots: 0,
          syncedMasterItems: 0,
          masterBundleTotal: 0,
          syncedAt: nowIso,
          error: 'Masuk terlebih dahulu untuk membackup ke database.',
        };
      }
      const [beforeTxs, beforeSnaps, beforeContrib] = await Promise.all([
        listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED'] }),
        listPendingWorkspaceSnapshots(),
        listPendingMasterContributions(),
      ]);

      const replayRes = await replayPendingOfflineSnapshots({
        forceIgnoreBackoff: true,
        skipMasterCatalogPull: true,
      });

      // Avoid double-writing Neon! Only call syncWorkspaceToServer if replayPendingOfflineSnapshots
      // did NOT already commit the active workspace with a fresh lastAutoBackupAt stamp.
      let syncedActive = replayRes.syncedTenantIds.includes(activeWorkspace.tenant.id);
      if (!syncedActive) {
        const freshPolicy = normalizeWorkspaceSyncPolicy({
          ...activeWorkspace.tenant.settings?.syncPolicy,
          lastAutoBackupAt: nowIso,
        });
        const updatedActiveWs: TenantWorkspaceData = {
          ...activeWorkspace,
          tenant: {
            ...activeWorkspace.tenant,
            settings: {
              ...activeWorkspace.tenant.settings,
              syncPolicy: freshPolicy,
            },
          },
        };
        setWorkspaces((prev) =>
          prev.map((w) => (w.tenant.id === activeWorkspace.tenant.id ? updatedActiveWs : w))
        );
        syncedActive = await syncWorkspaceToServer(session.token, updatedActiveWs, {
          forceImmediate: true,
          preferLocalOnConflict: true,
          backupStampIso: nowIso,
        });
      }

      let bundleTotal = 0;
      if (options?.refreshMasterCatalog !== false) {
        const bundleRes = await syncLocalMasterCatalogBundleIfNeeded({
          authToken: session.token,
        });
        bundleTotal = bundleRes.totalItems;
      }

      const [afterTxs, afterSnaps, afterContrib] = await Promise.all([
        listOfflineTransactionRecords({ statuses: ['PENDING', 'FAILED'] }),
        listPendingWorkspaceSnapshots(),
        listPendingMasterContributions(),
      ]);

      const remaining = afterTxs.length + afterSnaps.length + afterContrib.length;
      return {
        ok: remaining === 0 && syncedActive,
        syncedOrders: Math.max(0, beforeTxs.length - afterTxs.length),
        syncedSnapshots: Math.max(syncedActive ? 1 : 0, beforeSnaps.length - afterSnaps.length),
        syncedMasterItems: Math.max(0, beforeContrib.length - afterContrib.length),
        masterBundleTotal: bundleTotal,
        syncedAt: nowIso,
        error: remaining > 0 ? 'Sebagian antrean lokal gagal disinkronkan. Coba lagi saat koneksi stabil.' : null,
      };
    },
    syncMasterCatalogLocalNow: async () => {
      if (!session.token) {
        return { ok: false, upToDate: false, totalItems: 0, revision: null };
      }
      const res = await syncLocalMasterCatalogBundleIfNeeded({
        authToken: session.token,
        force: true,
      });
      if (res.ok && res.revision) {
        const nowIso = new Date().toISOString();
        const updatedWs: TenantWorkspaceData = {
          ...activeWorkspace,
          tenant: {
            ...activeWorkspace.tenant,
            settings: {
              ...activeWorkspace.tenant.settings,
              syncPolicy: {
                ...normalizeWorkspaceSyncPolicy(activeWorkspace.tenant.settings?.syncPolicy),
                lastMasterCatalogRevision: res.revision,
                lastMasterCatalogSyncAt: nowIso,
              },
            },
          },
        };
        setWorkspaces((prev) =>
          prev.map((w) => (w.tenant.id === activeWorkspace.tenant.id ? updatedWs : w))
        );
      }
      return {
        ok: res.ok,
        upToDate: res.upToDate,
        totalItems: res.totalItems,
        revision: res.revision,
      };
    },
    restoreWorkspaceFromBackup: async (restoredWs: TenantWorkspaceData) => {
      try {
        const normalized = normalizeAndUpgradeWorkspaces([restoredWs])[0];
        const targetId = activeWorkspace.tenant.id;
        const boundWs: TenantWorkspaceData = {
          ...normalized,
          tenant: {
            ...normalized.tenant,
            id: targetId,
            slug: activeWorkspace.tenant.slug || normalized.tenant.slug,
            accountScope: activeWorkspace.tenant.accountScope,
            ownerAccountId: activeWorkspace.tenant.ownerAccountId,
            workspaceVersion:
              latestVersionByTenantRef.current.get(targetId) ??
              activeWorkspace.tenant.workspaceVersion,
          },
        };

        setWorkspaces((prev) =>
          prev.map((w) => (w.tenant.id === targetId ? boundWs : w))
        );

        await savePendingWorkspaceSnapshot(targetId, boundWs, { incrementTxCount: true });

        let syncedToServer = false;
        if (session.token && session.role !== 'GUEST' && (typeof navigator === 'undefined' || navigator.onLine)) {
          syncedToServer = await syncWorkspaceToServer(session.token, boundWs, {
            forceImmediate: true,
            forceFullSnapshot: true,
            preferLocalOnConflict: true,
          });
        }

        return { ok: true, syncedToServer };
      } catch (err) {
        return {
          ok: false,
          syncedToServer: false,
          error:
            err instanceof Error
              ? err.message
              : 'Gagal memulihkan data backup ke usaha aktif.',
        };
      }
    },
    sseConnected,
    hydrateLiveKitchenTickets: async (tenantId: string) => {
      if (!session.token || !tenantId) return;
      try {
        const res = await fetch(`/api/kitchen/tickets?tenantId=${encodeURIComponent(tenantId)}`, {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
          tickets?: Array<{ id?: string; orderId?: string; kitchenStatus?: KitchenStatus }>;
        };
        if (!Array.isArray(data.tickets) || data.tickets.length === 0) return;
        const statusByOrder = new Map<string, KitchenStatus>();
        for (const t of data.tickets) {
          const oid = t.orderId || t.id;
          if (oid && t.kitchenStatus) statusByOrder.set(oid, t.kitchenStatus);
        }
        if (statusByOrder.size === 0) return;
        setWorkspaces((prev) =>
          prev.map((w) =>
            w.tenant.id === tenantId
              ? {
                  ...w,
                  orders: w.orders.map((o) => {
                    const nextStatus = statusByOrder.get(o.id);
                    return nextStatus && nextStatus !== o.kitchenStatus
                      ? { ...o, kitchenStatus: nextStatus }
                      : o;
                  }),
                }
              : w
          )
        );
      } catch {
        // non-blocking offline-safe
      }
    },
    trialStatus: (() => {
      const matchedCustomer = customers.find(
        (c) => c.id === session.customerId || c.id === activeWorkspace.tenant.ownerAccountId
      );
      const expiresAt = matchedCustomer?.demoExpiresAt ?? null;
      const isRealTrial = Boolean(
        expiresAt &&
          (session.accountScope === 'DEMO' || activeWorkspace.tenant.accountScope === 'DEMO')
      );
      if (!isRealTrial || !expiresAt) {
        return { isRealTrial: false, isExpired: false, daysRemaining: 7, expiresAt: null };
      }
      const diffMs = Date.parse(expiresAt) - Date.now();
      const isExpired = Number.isFinite(diffMs) ? diffMs <= 0 : false;
      const daysRemaining = Number.isFinite(diffMs)
        ? Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)))
        : 0;
      return { isRealTrial, isExpired, daysRemaining, expiresAt };
    })(),
    startBlankSevenDayTrial: async (input) => {
      try {
        const res = await completeCustomerOnboarding({
          fullName: input.fullName,
          email: input.email,
          phone: input.whatsappNumber,
          password: input.password,
          businessName: input.businessName,
          vertical: input.vertical,
          initialCapital: input.initialCapital || '0',
          selectedPlan: input.selectedPlan ?? 'BASIC',
          selectedAddOns: input.selectedAddOns ?? [],
          accountScope: 'DEMO',
          demoDurationDays: 7,
        } as unknown as ProvisionOnboardedCustomerInput);
        return { ok: Boolean(res?.workspace) };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal memulai Trial 7 Hari.',
        };
      }
    },
    createAdditionalBusiness: async (input) => {
      try {
        const ownerId = session.customerId || activeWorkspace.tenant.ownerAccountId || 'owner-self';
        const { workspace: createdWs } = provisionOnboardedCustomer({
          fullName: session.fullName || 'Pemilik Usaha',
          email: session.email || 'owner@kasirakun.id',
          phone: input.phone || session.phone || '',
          password: 'kept-existing-owner-account',
          businessName: input.businessName,
          vertical: input.vertical,
          address: input.address || '',
          initialCapital: input.initialCapital || '0',
          selectedPlan: activeWorkspace.tenant.subscriptionPlan ?? 'BASIC',
          selectedAddOns: activeWorkspace.tenant.activeAddOns ?? [],
          accountScope: activeWorkspace.tenant.accountScope ?? 'REAL',
        } as unknown as ProvisionOnboardedCustomerInput);

        const linkedWs: TenantWorkspaceData = {
          ...createdWs,
          tenant: {
            ...createdWs.tenant,
            ownerAccountId: ownerId,
          },
        };
        setWorkspaces((prev) => [...prev, linkedWs]);
        setActiveTenantId(linkedWs.tenant.id);
        if (session.token) {
          await syncWorkspaceToServer(session.token, linkedWs, {
            forceImmediate: true,
            forceFullSnapshot: true,
          });
        }
        return { ok: true, tenantId: linkedWs.tenant.id };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal menambahkan usaha baru.',
        };
      }
    },
    quickAdjustProductStock,
    saveRecurringExpense,
    deleteRecurringExpense,
    payRecurringExpenseNow,
    lockAccountingPeriod,
    unlockAccountingPeriod,
    sseStatus,
    sseAblyEnabled,
    sseUpstashEnabled,
    ablySleepingSolo,
    activeDeviceCount,
    minDevicesToActivateAbly,
    lastLiveEventAt,
    localDeviceId,
    pendingRealtimeOutboxCount,
    refreshLiveCatchupNow,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
