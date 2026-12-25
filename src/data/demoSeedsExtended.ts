/**
 * KasirAkun UMKM — Extended 6 Realistic Demo Workspaces (30-Day Data) + SystemDemoConfig
 * Covers:
 * 1. Warung Makmur Jaya (WARUNG_SEMBAKO): 2 Cabang + 1 Gudang Pusat, Transfer Stok, PriceTiers, Supplier PO, Blind Opname, Shift & Anti-Fraud sample
 * 2. Kedai Nusantara (KEDAI_MAKAN): Menu + Resep BOM + KDS + Promo
 * 3. Resto Rasa Bali (RESTORAN): Foto Menu, 8 QR Meja, Open/Split Bill, PB1 10%, Promo
 * 4. Studio Desain Kreatif (FREELANCE): Invoice Proyek, PPh 23, Penyusutan Laptop
 * 5. Kost Griya Nyaman (KOST_KONTRAKAN): 12 Kamar, Penghuni, Deposit Liability (2106), Tagihan Bulanan + WA, PPh 4(2) 10%
 * 6. Agro Ternak Mandiri (PETERNAKAN_PERTANIAN): Ayam Broiler Batch #4 & Padi Blok B, Pemakaian Pakan/Pupuk WIP (1109), Panen & HPP/Kg (1110)
 */

import Decimal from 'decimal.js';
import { DEFAULT_CHART_OF_ACCOUNTS } from '../../prisma/seed.ts';
import { buildHierarchicalTaxonomyFromPresets } from '../lib/catalog/taxonomy-presets.ts';
import {
  approveStockOpnameSession,
  ensureBranchStocksForTenant,
  receivePurchaseOrderWithLandedCost,
  receiveStockTransfer,
  recordSupplierDebtPayment,
  shipStockTransfer,
} from '../lib/inventory/multi-branch-engine.ts';
import {
  applyDemoDepreciation,
  buildDemoExpensesBatch,
  buildReconciledOpeningJournal,
  computePhysicalInventoryValuation,
  getDemoDateContext,
  runTimestampedCheckoutChain,
  syncCrmCustomersWithOrders,
} from './demoRealismBuilder.ts';
import {
  calculateBoardingInvoice,
  createBoardingDepositJournal,
  createBoardingRentPaymentJournal,
  recordAgroBatchUsage,
  recordAgroHarvest,
} from '../lib/verticals/kost-agro-engine.ts';
import type {
  Account,
  AgroBatch,
  AuditLog,
  BoardingInvoice,
  BoardingRoom,
  BoardingTenant,
  Branch,
  BranchStock,
  CashierShift,
  Category,
  CrmCustomer,
  DemoAppointmentRequest,
  FixedAsset,
  ManagedCustomerAccount,
  Order,
  PriceTier,
  Product,
  Promotion,
  PurchaseOrder,
  StockOpnameSession,
  StockTransfer,
  Supplier,
  SystemDemoConfig,
  Tenant,
  TenantWorkspaceData,
} from '../types/domain.ts';

function makeAccounts(tenantId: string): Account[] {
  return DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({
    id: `${tenantId}-acc-${a.code}`,
    tenantId,
    code: a.code,
    name: a.name,
    category: a.category,
    normalBalance: a.normalBalance,
    isSystemLocked: a.isSystemLocked,
  }));
}

export const DEFAULT_SYSTEM_DEMO_CONFIG: SystemDemoConfig = {
  globalDemoMode: 'PUBLIC_INSTANT',
  demoMode: 'PUBLIC_INSTANT',
  requireRegistrationForDemo: true,
  defaultDemoDurationDays: 7,
  defaultDurationDays: 7,
  customEnabledPlan: 'PRO',
  allowedDemoPlan: 'PRO',
  customEnabledAddOns: ['ADDON_EXTRA_BRANCH', 'ADDON_RESTO_QR_KDS'],
  demoVisibility: {
    WARUNG_SEMBAKO: true,
    TOKO_RETAIL: true,
    TOKO_FASHION: true,
    TOKO_BANGUNAN: true,
    TOKO_BUAH_SAYUR: true,
    TOKO_DUPA_SEMBAHYANG: true,
    TOKO_FROZEN_FOOD: true,
    KEDAI_MAKAN: true,
    RESTORAN: true,
    BAKERY_CATERING: true,
    MANUFAKTUR_KECIL: true,
    LAUNDRY: true,
    CUCI_KENDARAAN: true,
    BARBERSHOP: true,
    SALON_KECANTIKAN: true,
    SPA_WELLNESS: true,
    BARBERSHOP_SALON: true,
    PET_SHOP: true,
    BIMBEL_KURSUS_GYM: true,
    FREELANCE: true,
    KOST_KONTRAKAN: true,
    HOMESTAY_VILLA: true,
    RENTAL_KENDARAAN: true,
    SEWA_LAPANGAN: true,
    SEWA_GARASI: true,
    PETERNAKAN_PERTANIAN: true,
  },
  visibleDemoVerticals: [
    'WARUNG_SEMBAKO',
    'TOKO_RETAIL',
    'TOKO_FASHION',
    'TOKO_BANGUNAN',
    'TOKO_BUAH_SAYUR',
    'TOKO_DUPA_SEMBAHYANG',
    'TOKO_FROZEN_FOOD',
    'KEDAI_MAKAN',
    'RESTORAN',
    'BAKERY_CATERING',
    'MANUFAKTUR_KECIL',
    'LAUNDRY',
    'CUCI_KENDARAAN',
    'BARBERSHOP',
    'SALON_KECANTIKAN',
    'SPA_WELLNESS',
    'PET_SHOP',
    'BIMBEL_KURSUS_GYM',
    'FREELANCE',
    'KOST_KONTRAKAN',
    'HOMESTAY_VILLA',
    'RENTAL_KENDARAAN',
    'SEWA_LAPANGAN',
    'SEWA_GARASI',
    'PETERNAKAN_PERTANIAN',
  ],
  updatedAt: '2026-12-01T08:00:00.000Z',
};

export const INITIAL_DEMO_APPOINTMENTS: DemoAppointmentRequest[] = [];

/**
 * Distributes post-sale product stock cleanly across outlets & warehouses so
 * SUM(branchStocks.stockQty) === product.stockQty exactly.
 */
function distributeStockAcrossBranches(params: {
  tenantId: string;
  branches: Branch[];
  products: Product[];
  ratios: number[];
  lowStockProductId?: string;
  lowStockOverride?: number;
  now: string;
}): BranchStock[] {
  const result: BranchStock[] = [];
  for (const prod of params.products) {
    if (prod.itemType === 'SERVICE_FREELANCE' || prod.itemType === 'MENU_ITEM') continue;
    const total = Math.max(0, Math.round(Number(prod.stockQty || '0')));
    let remaining = total;
    params.branches.forEach((br, bIdx) => {
      const isLast = bIdx === params.branches.length - 1;
      let qty: number;
      if (isLast) {
        qty = Math.max(0, remaining);
      } else if (params.lowStockProductId === prod.id && bIdx === 1 && params.lowStockOverride !== undefined) {
        qty = Math.min(remaining, params.lowStockOverride);
      } else {
        qty = Math.min(remaining, Math.round(total * (params.ratios[bIdx] ?? 0)));
      }
      remaining -= qty;
      result.push({
        id: `bs-${br.id}-${prod.id}`,
        tenantId: params.tenantId,
        branchId: br.id,
        productId: prod.id,
        stockQty: `${qty.toFixed(4)}`,
        minStockAlert: bIdx === 0 ? prod.minStockAlert : '8.0000',
        sellingPriceOverride: null,
        movingAvgCost: prod.costPriceAvg,
        updatedAt: params.now,
      });
    });
  }
  return result;
}

/**
 * Syncs product `stockQty` and weighted-average `costPriceAvg` directly from `branchStocks`.
 */
function syncProductsFromBranchStocks(products: Product[], branchStocks: BranchStock[]): Product[] {
  return products.map((prod) => {
    if (prod.itemType === 'SERVICE_FREELANCE' || prod.itemType === 'MENU_ITEM') return prod;
    const rows = branchStocks.filter((bs) => bs.productId === prod.id);
    if (!rows.length) return prod;
    let totalQty = new Decimal(0);
    let totalVal = new Decimal(0);
    for (const r of rows) {
      const q = new Decimal(r.stockQty || '0');
      const c = new Decimal(r.movingAvgCost || prod.costPriceAvg || '0');
      totalQty = totalQty.plus(q);
      totalVal = totalVal.plus(q.times(c));
    }
    const nextAvg = totalQty.gt(0)
      ? totalVal.div(totalQty).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      : new Decimal(prod.costPriceAvg || '0');
    return {
      ...prod,
      stockQty: totalQty.toFixed(4),
      costPriceAvg: nextAvg.toFixed(4),
    };
  });
}

/**
 * Enriches the existing 4 base workspaces (Warung, Kedai, Resto, Freelance) with:
 * - Updated realistic demo branding & Multi-Branch setup (Warung Makmur Jaya: 2 Cabang + 1 Gudang Pusat)
 * - Balanced PO, StockTransfer, Blind Opname, Shifts, Promos, PriceTiers & synced CRM
 */
export function enrichBaseWorkspaces(baseWorkspaces: TenantWorkspaceData[]): TenantWorkspaceData[] {
  const dateCtx = getDemoDateContext();
  const now = dateCtx.timestampDaysAgo(0, 8, 30);

  return baseWorkspaces.map((ws) => {
    const tId = ws.tenant.id;
    const vertical = ws.tenant.vertical;

    // Ensure all 36 CoA accounts exist (additive upgrade for old workspaces)
    const existingCodes = new Set(ws.accounts.map((a) => a.code));
    const mergedAccounts: Account[] = [
      ...ws.accounts,
      ...DEFAULT_CHART_OF_ACCOUNTS.filter((a) => !existingCodes.has(a.code)).map((a) => ({
        id: `${tId}-acc-${a.code}`,
        tenantId: tId,
        code: a.code,
        name: a.name,
        category: a.category,
        normalBalance: a.normalBalance,
        isSystemLocked: a.isSystemLocked,
      })),
    ];

    if (vertical === 'WARUNG_SEMBAKO') {
      const branches: Branch[] = [
        {
          id: `${tId}-br-wh`,
          tenantId: tId,
          code: 'GDG-01',
          name: 'Gudang Pusat Makmur',
          branchType: 'CENTRAL_WAREHOUSE',
          address: 'Jl. Raya Logistik No. 8, Bekasi',
          phone: '0813-7745-1000',
          nitku22: '3275011508880002000001',
          isDefault: true,
          isActive: true,
          createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
        },
        {
          id: `${tId}-br-cab1`,
          tenantId: tId,
          code: 'CAB-01',
          name: 'Toko Cabang Utama (Pasar Baru)',
          branchType: 'OUTLET',
          address: 'Jl. Pasar Baru Blok B No. 12, Bekasi',
          phone: '0813-7745-1002',
          nitku22: '3275011508880002000002',
          isDefault: false,
          isActive: true,
          createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
        },
        {
          id: `${tId}-br-cab2`,
          tenantId: tId,
          code: 'CAB-02',
          name: 'Toko Cabang Timur (Harapan Indah)',
          branchType: 'OUTLET',
          address: 'Ruko Harapan Indah Blok C4, Bekasi',
          phone: '0813-7745-1003',
          nitku22: '3275011508880002000003',
          isDefault: false,
          isActive: true,
          createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
        },
      ];

      let branchStocks = distributeStockAcrossBranches({
        tenantId: tId,
        branches,
        products: ws.products,
        ratios: [0.6, 0.25, 0.15],
        lowStockProductId: 'prod-w-beras',
        lowStockOverride: 6,
        now,
      });

      const suppliers: Supplier[] = [
        {
          id: 'sup-w-1',
          tenantId: tId,
          name: 'PT Indomarco Adi Prima (Distributor Sembako)',
          phone: '021-8899-2211',
          address: 'Kawasan Industri Jababeka, Cikarang',
          defaultTermDays: 14,
          notes: 'Pengiriman setiap Selasa & Jumat',
          createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
        },
        {
          id: 'sup-w-2',
          tenantId: tId,
          name: 'CV Sumber Pangan Nusantara',
          phone: '0812-4455-7788',
          address: 'Pasar Induk Cipinang, Jakarta Timur',
          defaultTermDays: 7,
          notes: 'Pemasok beras Rojolele & Pandan Wangi',
          createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
        },
      ];

      const pBeras = ws.products.find((p) => p.id === 'prod-w-beras') ?? ws.products[0];
      const pMinyak = ws.products.find((p) => p.id === 'prod-w-minyak') ?? ws.products[1] ?? pBeras;
      const pGula = ws.products.find((p) => p.id === 'prod-w-gula') ?? ws.products[2] ?? pBeras;

      let seq = ws.journalEntries.length + 10;
      const extraJournals = [];

      // 1) Real Supplier PO receiving (28 karung Beras @ Rp62.000 + Rp140.000 ongkir = Rp1.876.000) + Debt Payment Rp1.000.000
      const poDraft: PurchaseOrder = {
        id: 'po-w-tempo-1',
        tenantId: tId,
        branchId: `${tId}-br-wh`,
        supplierId: 'sup-w-2',
        poNumber: `PO-${dateCtx.dateDaysAgo(5).replace(/-/g, '')}-001`,
        supplierName: 'CV Sumber Pangan Nusantara',
        status: 'DRAFT',
        paymentType: 'TEMPO_HUTANG',
        dueDate: dateCtx.dateDaysAgo(-9),
        landedCostShipping: '140000.0000',
        totalEstimatedCost: '1876000.0000',
        amountPaid: '0.0000',
        notes: 'Kulakan beras tempo 14 hari + cicilan tahap 1 via Bank',
        items: [
          {
            productId: pBeras.id,
            productName: pBeras.name,
            unit: pBeras.unit,
            orderedQty: '28.0000',
            receivedQty: '0.0000',
            unitCostEstimate: pBeras.costPriceAvg,
            lineTotal: '1736000.0000',
          },
        ],
        createdAt: dateCtx.timestampDaysAgo(5, 9, 0),
      };

      const poRecv = receivePurchaseOrderWithLandedCost({
        tenantId: tId,
        po: poDraft,
        branchId: `${tId}-br-wh`,
        landedCostShipping: '140000.0000',
        paymentType: 'TEMPO_HUTANG',
        paymentAccountCode: '1102',
        branchStocks,
        accounts: mergedAccounts,
        entrySeq: seq++,
        receiveDate: dateCtx.dateDaysAgo(5),
      });
      branchStocks = poRecv.updatedBranchStocks;
      extraJournals.push(poRecv.journalEntry);

      const poPay = recordSupplierDebtPayment({
        tenantId: tId,
        po: poRecv.updatedPo,
        payAmount: '1000000.0000',
        paymentAccountCode: '1102',
        notes: 'Pembayaran parsial tahap 1 via transfer bank',
        accounts: mergedAccounts,
        entrySeq: seq++,
        payDate: dateCtx.dateDaysAgo(2),
      });
      extraJournals.push(poPay.journalEntry);
      const purchaseOrders: PurchaseOrder[] = [...(ws.purchaseOrders ?? []), poPay.updatedPo];

      // 2) Real Inter-Branch Stock Transfers: TRF-001 (RECEIVED) & TRF-002 (IN_TRANSIT -> creates 1108)
      const trf1Ship = shipStockTransfer({
        tenantId: tId,
        transfer: {
          id: 'trf-w-001',
          tenantId: tId,
          transferNumber: `TRF-${dateCtx.dateDaysAgo(3).replace(/-/g, '')}-0001`,
          sourceBranchId: `${tId}-br-wh`,
          destinationBranchId: `${tId}-br-cab1`,
          status: 'REQUESTED',
          requestedBy: 'Siti (Kepala Toko Cabang 1)',
          notes: 'Restok minyak goreng cabang Pasar Baru',
          items: [
            {
              id: 'trfi-w-1',
              productId: pMinyak.id,
              productNameSnapshot: pMinyak.name,
              unit: pMinyak.unit,
              requestedQty: '15.0000',
              shippedQty: '0.0000',
              receivedQty: '0.0000',
              damagedQty: '0.0000',
              unitCostAtShip: pMinyak.costPriceAvg,
            },
          ],
          createdAt: dateCtx.timestampDaysAgo(3, 8, 0),
        },
        sourceBranchName: 'Gudang Pusat Makmur',
        destinationBranchName: 'Toko Cabang Utama (Pasar Baru)',
        branchStocks,
        accounts: mergedAccounts,
        entrySeq: seq++,
        shipDate: dateCtx.dateDaysAgo(3),
      });
      branchStocks = trf1Ship.updatedBranchStocks;
      extraJournals.push(trf1Ship.journalEntry);

      const trf1Recv = receiveStockTransfer({
        tenantId: tId,
        transfer: trf1Ship.updatedTransfer,
        destinationBranchName: 'Toko Cabang Utama (Pasar Baru)',
        receivedQuantities: {
          [pMinyak.id]: { receivedQty: '15.0000', damagedQty: '0.0000' },
        },
        branchStocks,
        accounts: mergedAccounts,
        entrySeq: seq++,
        receiveDate: dateCtx.dateDaysAgo(3),
      });
      branchStocks = trf1Recv.updatedBranchStocks;
      extraJournals.push(trf1Recv.journalEntry);

      const trf2Ship = shipStockTransfer({
        tenantId: tId,
        transfer: {
          id: 'trf-w-002',
          tenantId: tId,
          transferNumber: `TRF-${dateCtx.todayDate.replace(/-/g, '')}-0002`,
          sourceBranchId: `${tId}-br-wh`,
          destinationBranchId: `${tId}-br-cab2`,
          status: 'REQUESTED',
          requestedBy: 'Bambang (Cabang Timur)',
          notes: 'Sedang dikirim armada pick-up B 9123 KLA',
          items: [
            {
              id: 'trfi-w-2',
              productId: pMinyak.id,
              productNameSnapshot: pMinyak.name,
              unit: pMinyak.unit,
              requestedQty: '10.0000',
              shippedQty: '0.0000',
              receivedQty: '0.0000',
              damagedQty: '0.0000',
              unitCostAtShip: pMinyak.costPriceAvg,
            },
          ],
          createdAt: dateCtx.timestampDaysAgo(0, 7, 15),
        },
        sourceBranchName: 'Gudang Pusat Makmur',
        destinationBranchName: 'Toko Cabang Timur (Harapan Indah)',
        branchStocks,
        accounts: mergedAccounts,
        entrySeq: seq++,
        shipDate: dateCtx.todayDate,
      });
      branchStocks = trf2Ship.updatedBranchStocks;
      extraJournals.push(trf2Ship.journalEntry);
      const stockTransfers: StockTransfer[] = [trf1Recv.updatedTransfer, trf2Ship.updatedTransfer];

      // 3) Real Blind-Count Stock Opname Session on CAB-01 Gula (-2 kg variance -> Dr 6108 / Cr 1105)
      const cab1GulaRow = branchStocks.find(
        (bs) => bs.branchId === `${tId}-br-cab1` && bs.productId === pGula.id
      );
      const cab1GulaSysQty = Number(cab1GulaRow?.stockQty || '18');
      const cab1GulaPhysQty = Math.max(0, cab1GulaSysQty - 2);
      const opnameApproval = approveStockOpnameSession({
        tenantId: tId,
        session: {
          id: 'opn-w-1',
          tenantId: tId,
          branchId: `${tId}-br-cab1`,
          sessionNumber: `SO-${dateCtx.dateDaysAgo(1).replace(/-/g, '')}-0001`,
          isBlindCount: true,
          status: 'IN_PROGRESS',
          createdBy: 'Hendra Wijaya (Gudang & SO)',
          totalVarianceValue: '0.0000',
          items: [
            {
              id: 'opni-w-1',
              productId: pGula.id,
              productNameSnapshot: pGula.name,
              unit: pGula.unit,
              systemQtySnapshot: `${cab1GulaSysQty.toFixed(4)}`,
              physicalQty: `${cab1GulaPhysQty.toFixed(4)}`,
              varianceQty: '0.0000',
              unitCostSnapshot: pGula.costPriceAvg,
              varianceValue: '0.0000',
            },
          ],
          createdAt: dateCtx.timestampDaysAgo(1, 16, 30),
        },
        branchName: 'Toko Cabang Utama (Pasar Baru)',
        approvedBy: 'Hj. Siti Aminah',
        branchStocks,
        accounts: mergedAccounts,
        entrySeq: seq++,
        approveDate: dateCtx.dateDaysAgo(1),
      });
      branchStocks = opnameApproval.updatedBranchStocks;
      if (opnameApproval.journalEntry) extraJournals.push(opnameApproval.journalEntry);
      const stockOpnameSessions: StockOpnameSession[] = [opnameApproval.updatedSession];

      const syncedProducts = syncProductsFromBranchStocks(ws.products, branchStocks);

      const retailProducts = syncedProducts.filter((p) => p.itemType === 'RETAIL_GOODS');
      const wholesaleSeedTargets = retailProducts.filter(
        (p) => p.id === 'prod-w-minyak' || p.id === 'prod-w-gula' || p.id === 'prod-w-mie'
      );
      const priceTiers: PriceTier[] = wholesaleSeedTargets.flatMap((prod, idx) => {
        if (prod.id === 'prod-w-mie') {
          return [
            {
              id: `pt-w-${idx}-1`,
              tenantId: tId,
              productId: prod.id,
              minQty: '10.0000',
              tierPrice: '3100.0000',
              label: 'Grosir >= 10',
            },
            {
              id: `pt-w-${idx}-2`,
              tenantId: tId,
              productId: prod.id,
              minQty: '20.0000',
              tierPrice: '3000.0000',
              label: 'Grosir >= 20',
            },
          ];
        }
        const cost = Number(prod.costPriceAvg || 0);
        const sell = Number(prod.sellingPrice || 0);
        const spread = Math.max(0, sell - cost);
        const tier6 = Math.round((sell - spread * 0.4) / 100) * 100;
        const tier12 = Math.round((sell - spread * 0.55) / 100) * 100;
        return [
          {
            id: `pt-w-${idx}-1`,
            tenantId: tId,
            productId: prod.id,
            minQty: '6.0000',
            tierPrice: `${Math.max(cost + 100, tier6)}.0000`,
            label: 'Grosir >= 6',
          },
          {
            id: `pt-w-${idx}-2`,
            tenantId: tId,
            productId: prod.id,
            minQty: '12.0000',
            tierPrice: `${Math.max(cost + 100, tier12)}.0000`,
            label: 'Grosir >= 12',
          },
        ];
      });

      const promotions: Promotion[] = [
        {
          id: 'promo-w-1',
          tenantId: tId,
          name: 'Diskon Belanja Grosir 5% (Min Rp250rb)',
          promoType: 'PERCENT',
          discountValue: '5.0000',
          minPurchase: '250000.0000',
          isActive: true,
          createdAt: dateCtx.openingDate + 'T00:00:00.000Z',
        },
        {
          id: 'promo-w-2',
          tenantId: tId,
          name: 'Potongan Member Rp10.000',
          promoType: 'FIXED',
          discountValue: '10000.0000',
          minPurchase: '150000.0000',
          isActive: true,
          createdAt: dateCtx.openingDate + 'T00:00:00.000Z',
        },
      ];

      const crmCustomers = syncCrmCustomersWithOrders(
        [
          {
            id: 'crm-w-1',
            tenantId: tId,
            name: 'Ibu Warteg Bahari',
            phoneWa: '0812-3311-9001',
            email: 'wartegbahari@gmail.com',
            totalSpend: '0.0000',
            loyaltyPoints: 150,
            receivableBalance: '850000.0000',
            notes: 'Langganan beras & minyak goreng tiap Senin (tempo 7 hari)',
            createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
          },
          {
            id: 'crm-w-2',
            tenantId: tId,
            name: 'Pak Joko Catering',
            phoneWa: '0813-8822-4411',
            totalSpend: '0.0000',
            loyaltyPoints: 95,
            receivableBalance: '0.0000',
            notes: 'Beli gula & telur harga grosir',
            createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
          },
        ],
        ws.orders
      );

      const day2CashOrderTotal = ws.orders
        .filter((o) => o.createdAt.slice(0, 10) === dateCtx.dateDaysAgo(2) && o.payment?.paymentMethod === 'CASH')
        .reduce((s, o) => s.plus(new Decimal(o.grandTotal)), new Decimal(0));
      const todayCashOrderTotal = ws.orders
        .filter((o) => o.createdAt.slice(0, 10) === dateCtx.dateDaysAgo(0) && o.payment?.paymentMethod === 'CASH')
        .reduce((s, o) => s.plus(new Decimal(o.grandTotal)), new Decimal(0));
      const sh1Expected = new Decimal('500000.0000').plus(day2CashOrderTotal).toFixed(4);
      const sh2Expected = new Decimal('500000.0000').plus(todayCashOrderTotal).toFixed(4);

      const cashierShifts: CashierShift[] = [
        {
          id: 'sh-w-1',
          tenantId: tId,
          branchId: `${tId}-br-cab1`,
          cashierName: 'Rina Lestari (Kasir)',
          cashierEmail: 'kasir.sembako@kasirakun.id',
          openedAt: dateCtx.timestampDaysAgo(2, 7, 0),
          closedAt: dateCtx.timestampDaysAgo(2, 16, 30),
          openingCash: '500000.0000',
          expectedCash: sh1Expected,
          actualClosingCash: sh1Expected,
          cashVariance: '0.0000',
          status: 'CLOSED',
        },
        {
          id: 'sh-w-2',
          tenantId: tId,
          branchId: `${tId}-br-cab1`,
          cashierName: 'Rina Lestari (Kasir)',
          cashierEmail: 'kasir.sembako@kasirakun.id',
          openedAt: dateCtx.timestampDaysAgo(0, 7, 0),
          closedAt: dateCtx.timestampDaysAgo(0, 16, 30),
          openingCash: '500000.0000',
          expectedCash: sh2Expected,
          actualClosingCash: sh2Expected,
          cashVariance: '0.0000',
          status: 'CLOSED',
        },
      ];

      const auditLogs: AuditLog[] = [];

      return {
        ...ws,
        tenant: {
          ...ws.tenant,
          name: 'Warung Makmur Jaya',
          subscriptionPlan: 'PRO',
          activeAddOns: ['ADDON_EXTRA_BRANCH'],
        },
        accounts: mergedAccounts,
        products: syncedProducts,
        branches,
        branchStocks,
        stockTransfers,
        suppliers,
        purchaseOrders,
        stockOpnameSessions,
        cashierShifts,
        auditLogs,
        promotions,
        priceTiers,
        crmCustomers,
        journalEntries: [...ws.journalEntries, ...extraJournals],
        orders: ws.orders.map((o, idx) => ({
          ...o,
          branchId: idx % 2 === 0 ? `${tId}-br-cab1` : `${tId}-br-cab2`,
          orderMode: 'TAKEAWAY',
        })),
      };
    }

    // Default enrichment for Kedai Nusantara, Resto Rasa Bali, Studio Desain Kreatif
    const renamedTitle =
      vertical === 'KEDAI_MAKAN'
        ? 'Kedai Nusantara'
        : vertical === 'RESTORAN'
        ? 'Resto Rasa Bali'
        : 'Studio Desain Kreatif';

    const hqBranch: Branch = {
      id: `${tId}-br-hq`,
      tenantId: tId,
      code: 'CAB-01',
      name: `${renamedTitle} — Pusat`,
      branchType: 'OUTLET',
      address: ws.tenant.address,
      phone: '0812-3456-7890',
      nitku22: ws.tenant.nitku22,
      isDefault: true,
      isActive: true,
      createdAt: ws.tenant.createdAt,
    };

    const extraTables =
      vertical === 'RESTORAN' && ws.tables.length < 8
        ? [
            ...ws.tables,
            ...Array.from({ length: 8 - ws.tables.length }, (_, idx) => {
              const num = String(ws.tables.length + idx + 1).padStart(2, '0');
              return {
                id: `${tId}-tbl-${num}`,
                tenantId: tId,
                tableNumber: num,
                qrToken: `qr-resto-rasa-bali-meja-${num}`,
                isActive: true,
              };
            }),
          ]
        : ws.tables;

    const promotions: Promotion[] =
      vertical === 'RESTORAN' || vertical === 'KEDAI_MAKAN'
        ? [
            {
              id: `promo-${tId}-1`,
              tenantId: tId,
              name: 'Happy Hour Diskon 10%',
              promoType: 'PERCENT',
              discountValue: '10.0000',
              minPurchase: '75000.0000',
              isActive: true,
              createdAt: now,
            },
            {
              id: `promo-${tId}-2`,
              tenantId: tId,
              name: 'Paket Hemat Buy 2 Get 1',
              promoType: 'BUY_X_GET_Y',
              discountValue: '0.0000',
              minPurchase: '0.0000',
              buyQty: 2,
              getQty: 1,
              isActive: true,
              createdAt: now,
            },
          ]
        : [];

    const crmCustomers: CrmCustomer[] = syncCrmCustomersWithOrders(
      [
        {
          id: `crm-${tId}-1`,
          tenantId: tId,
          name: vertical === 'FREELANCE' ? 'PT Kopi Maju Bersama' : 'Dimas Pratama (Member VIP)',
          phoneWa: '0812-7766-5544',
          totalSpend: '0.0000',
          loyaltyPoints: 185,
          receivableBalance: '0.0000',
          createdAt: now,
        },
      ],
      ws.orders
    );

    return {
      ...ws,
      tenant: {
        ...ws.tenant,
        name: renamedTitle,
        subscriptionPlan: 'PRO',
        activeAddOns:
          vertical === 'RESTORAN' || vertical === 'KEDAI_MAKAN' ? ['ADDON_RESTO_QR_KDS'] : [],
      },
      accounts: mergedAccounts,
      tables: extraTables,
      branches: [hqBranch],
      branchStocks: ensureBranchStocksForTenant({
        tenantId: tId,
        branches: [hqBranch],
        products: ws.products,
        existingStocks: [],
      }),
      stockTransfers: [],
      suppliers: [],
      stockOpnameSessions: [],
      cashierShifts: [],
      auditLogs: [],
      promotions,
      priceTiers: [],
      crmCustomers,
      orders: ws.orders.map((o) => ({
        ...o,
        branchId: hqBranch.id,
        orderMode: vertical === 'RESTORAN' || vertical === 'KEDAI_MAKAN' ? 'DINE_IN' : 'TAKEAWAY',
      })),
    };
  });
}

/**
 * Demo 5 (KOST_KONTRAKAN): "Kost Griya Nyaman" — 12 Rooms, Active Tenants, Deposit Liability (2106),
 * Monthly Invoices (Paid + Unpaid) with WA Billing & PPh Final Pasal 4(2) 10% Journals.
 */
export function createDemoKostWorkspace(): {
  customer: ManagedCustomerAccount;
  workspace: TenantWorkspaceData;
} {
  const tenantId = 'tenant-kost-griya-nyaman';
  const customerId = 'cust-kost-griya';
  const accounts = makeAccounts(tenantId);
  const dateCtx = getDemoDateContext();
  const now = dateCtx.timestampDaysAgo(0, 8, 30);

  const branch: Branch = {
    id: `${tenantId}-br-hq`,
    tenantId,
    code: 'KST-01',
    name: 'Kost Griya Nyaman — Gedung Utama',
    branchType: 'OUTLET',
    address: 'Jl. Setiabudi Tengah No. 22, Jakarta Selatan',
    phone: '0812-6600-8899',
    nitku22: '3174091102850005000001',
    isDefault: true,
    isActive: true,
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const tenant: Tenant = {
    id: tenantId,
    name: 'Kost Griya Nyaman',
    slug: 'kost-griya-nyaman',
    vertical: 'KOST_KONTRAKAN',
    taxEntity: 'WP_OP',
    isPkp: false,
    npwp16: '3174091102850005',
    nitku22: '3174091102850005000001',
    address: 'Jl. Setiabudi Tengah No. 22, Jakarta Selatan',
    receiptFooter: 'Terima kasih telah menjaga kenyamanan Kost Griya Nyaman!',
    cumulativeTurnoverPriorMonths: '162000000.0000',
    serviceChargeRate: '0',
    activeModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
    subscriptionPlan: 'PRO',
    activeAddOns: [],
    accountScope: 'DEMO',
    ownerAccountId: customerId,
    settings: {
      autoPrintQrOrders: false,
      thermalPaperWidth: '58mm',
      qrisMdrRate: '0.007',
    },
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const roomSpecs: Array<{ num: string; type: string; rate: string; status: BoardingRoom['status'] }> = [
    { num: '101', type: 'Standar AC + KM Dalam', rate: '1850000.0000', status: 'OCCUPIED' },
    { num: '102', type: 'Standar AC + KM Dalam', rate: '1850000.0000', status: 'OCCUPIED' },
    { num: '103', type: 'Standar AC + KM Dalam', rate: '1850000.0000', status: 'OCCUPIED' },
    { num: '104', type: 'Standar AC + KM Dalam', rate: '1850000.0000', status: 'OCCUPIED' },
    { num: '105', type: 'Standar Non-AC', rate: '1250000.0000', status: 'OCCUPIED' },
    { num: '106', type: 'Standar Non-AC', rate: '1250000.0000', status: 'AVAILABLE' },
    { num: '201', type: 'Deluxe Full Furnished', rate: '2400000.0000', status: 'OCCUPIED' },
    { num: '202', type: 'Deluxe Full Furnished', rate: '2400000.0000', status: 'OCCUPIED' },
    { num: '203', type: 'Deluxe Full Furnished', rate: '2400000.0000', status: 'OCCUPIED' },
    { num: '204', type: 'Deluxe Full Furnished', rate: '2400000.0000', status: 'AVAILABLE' },
    { num: '205', type: 'VIP Studio Balkon', rate: '3200000.0000', status: 'OCCUPIED' },
    { num: '206', type: 'VIP Studio Balkon', rate: '3200000.0000', status: 'MAINTENANCE' },
  ];

  const boardingRooms: BoardingRoom[] = roomSpecs.map((r, i) => {
    const isNonAc = r.type.toLowerCase().includes('non-ac');
    const includedFacilities = isNonAc
      ? ['Air PDAM', 'Listrik', 'Wi-Fi', 'Kasur & Lemari', 'Parkir Motor']
      : ['Air PDAM', 'Listrik', 'Wi-Fi', 'Kasur & Lemari', 'AC', 'Kamar Mandi Dalam', 'Parkir Motor'];
    return {
      id: `room-kst-${r.num}`,
      tenantId,
      branchId: branch.id,
      roomNumber: r.num,
      roomType: r.type,
      monthlyRate: r.rate,
      yearlyRate: String(Number(r.rate) * 11) + '.0000',
      includedFacilities,
      status: r.status,
      notes: r.status === 'MAINTENANCE' ? 'Perbaikan AC & cat ulang dinding' : undefined,
      createdAt: `2026-10-0${(i % 9) + 1}T08:00:00.000Z`,
    };
  });

  const todayDate = new Date();
  const isoOffset = (offsetDays: number) => {
    const d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const currentPeriodYm = dateCtx.monthPrefix;

  const tenantProfiles: Array<{
    room: string;
    name: string;
    nik: string;
    wa: string;
    dep: string;
    paid: boolean;
    paidDaysAgo?: number;
    newDepositThisMonth?: boolean;
    cycle: 'BULANAN' | 'TAHUNAN';
    checkIn: string;
    dueOffsetDays: number;
    addOns?: Array<{ id: string; name: string; monthlyFee: string }>;
  }> = [
    { room: '101', name: 'Nadia Larasati', nik: '3174015506960001', wa: '0812-1010-2001', dep: '1000000.0000', paid: true, paidDaysAgo: 12, cycle: 'BULANAN', checkIn: '2026-09-01', dueOffsetDays: 14 },
    { room: '102', name: 'Reza Mahendra', nik: '3174021208940002', wa: '0812-1010-2002', dep: '1000000.0000', paid: true, paidDaysAgo: 10, cycle: 'BULANAN', checkIn: '2026-08-15', dueOffsetDays: 4 },
    { room: '103', name: 'Ayu Wulandari', nik: '3273016403970003', wa: '0813-1010-2003', dep: '1000000.0000', paid: true, paidDaysAgo: 8, cycle: 'TAHUNAN', checkIn: '2026-06-01', dueOffsetDays: 190 },
    {
      room: '104',
      name: 'Fajar Nugroho',
      nik: '3578010911930004',
      wa: '0815-1010-2004',
      dep: '1000000.0000',
      paid: false,
      cycle: 'BULANAN',
      checkIn: '2026-09-05',
      dueOffsetDays: -3,
      addOns: [{ id: 'addon-104-parkir', name: 'Parkir Mobil', monthlyFee: '150000.0000' }],
    },
    { room: '105', name: 'Bagus Setiawan', nik: '3374011805980005', wa: '0812-1010-2005', dep: '750000.0000', paid: true, paidDaysAgo: 6, newDepositThisMonth: true, cycle: 'BULANAN', checkIn: dateCtx.dateDaysAgo(10), dueOffsetDays: 18 },
    { room: '201', name: 'Clarissa Tan', nik: '3173014809950006', wa: '0811-1010-2006', dep: '1500000.0000', paid: true, paidDaysAgo: 4, cycle: 'TAHUNAN', checkIn: '2026-07-10', dueOffsetDays: 229 },
    {
      room: '202',
      name: 'Kevin Pratama',
      nik: '3171012204920007',
      wa: '0812-1010-2007',
      dep: '1500000.0000',
      paid: true,
      paidDaysAgo: 2,
      newDepositThisMonth: true,
      cycle: 'BULANAN',
      checkIn: dateCtx.dateDaysAgo(8),
      dueOffsetDays: 2,
      addOns: [{ id: 'addon-202-laundry', name: 'Laundry Bulanan', monthlyFee: '120000.0000' }],
    },
    { room: '203', name: 'Dina Oktaviani', nik: '3275015110960008', wa: '0813-1010-2008', dep: '1500000.0000', paid: false, cycle: 'BULANAN', checkIn: '2026-09-01', dueOffsetDays: 0 },
    { room: '205', name: 'dr. Hendry Gunawan', nik: '3174011402900009', wa: '0811-1010-2009', dep: '2000000.0000', paid: true, paidDaysAgo: 0, cycle: 'TAHUNAN', checkIn: '2026-05-01', dueOffsetDays: 159 },
  ];

  const boardingTenants: BoardingTenant[] = tenantProfiles.map((tp, i) => {
    const rm = boardingRooms.find((r) => r.roomNumber === tp.room);
    return {
      id: `bten-${tp.room}`,
      tenantId,
      roomId: `room-kst-${tp.room}`,
      fullName: tp.name,
      nikKtp: tp.nik,
      phoneWa: tp.wa,
      emergencyContact: `Keluarga ${tp.name.split(' ')[0]} (0812-9000-000${i + 1})`,
      checkInDate: tp.checkIn,
      billingCycle: tp.cycle,
      nextDueDate: isoOffset(tp.dueOffsetDays),
      depositAmount: tp.dep,
      includedFacilities: rm?.includedFacilities ? [...rm.includedFacilities] : undefined,
      facilityAddOns: tp.addOns ? tp.addOns.map((a) => ({ ...a })) : [],
      isActive: true,
      createdAt: `${tp.checkIn}T08:00:00.000Z`,
    };
  });

  const kostOpeningAssets = [
    {
      id: 'fa-kst-1',
      tenantId,
      assetCode: 'FA-KST-001',
      name: '12 Unit AC Daikin Inverter + Water Heater',
      acquisitionDate: '2026-01-15',
      acquisitionCost: '72000000.0000',
      salvageValue: '6000000.0000',
      usefulLifeMonths: 60,
      depreciationMethod: 'STRAIGHT_LINE' as const,
      accumulatedDepreciation: '11000000.0000',
      assetAccountId: accounts.find((a) => a.code === '1201')!.id,
      accumDeprAccountId: accounts.find((a) => a.code === '1202')!.id,
      deprExpenseAccountId: accounts.find((a) => a.code === '6106')!.id,
      status: 'ACTIVE' as const,
    },
    {
      id: 'fa-kst-2',
      tenantId,
      assetCode: 'FA-KST-002',
      name: 'Bangunan Kost Griya Nyaman (12 Kamar & Furnitur)',
      acquisitionDate: '2026-01-01',
      acquisitionCost: '378000000.0000',
      salvageValue: '78000000.0000',
      usefulLifeMonths: 240,
      depreciationMethod: 'STRAIGHT_LINE' as const,
      accumulatedDepreciation: '12500000.0000',
      assetAccountId: accounts.find((a) => a.code === '1201')!.id,
      accumDeprAccountId: accounts.find((a) => a.code === '1202')!.id,
      deprExpenseAccountId: accounts.find((a) => a.code === '6106')!.id,
      status: 'ACTIVE' as const,
    },
  ];

  // 7 existing tenants checked in before active month -> deposit in opening 2106 (Rp9.000.000)
  // 2 newest tenants (Bagus Rp750rb & Kevin Rp1.5jt) pay deposit this month -> total 2106 = Rp11.250.000 exact
  const priorDepositsTotal = tenantProfiles
    .filter((tp) => !tp.newDepositThisMonth)
    .reduce((sum, tp) => sum.plus(new Decimal(tp.dep)), new Decimal(0))
    .toFixed(4);

  const journalEntries = [
    buildReconciledOpeningJournal({
      id: `je-open-${tenantId}`,
      tenantId,
      accounts,
      entryDate: dateCtx.openingDate,
      description: `Saldo Awal Neraca ${dateCtx.monthPrefix} — Kost Griya Nyaman`,
      openingKas: '12000000.0000',
      openingBank: '68000000.0000',
      openingInventory1105: '0.0000',
      fixedAssets: kostOpeningAssets,
      openingDeposit2106: priorDepositsTotal,
    }),
  ];

  let seq = 2;
  const boardingInvoices: BoardingInvoice[] = [];
  const mirroredOrders: Order[] = [];

  for (const tp of tenantProfiles) {
    const bt = boardingTenants.find((t) => t.id === `bten-${tp.room}`)!;
    const room = boardingRooms.find((r) => r.id === `room-kst-${tp.room}`)!;

    if (tp.newDepositThisMonth) {
      const depJe = createBoardingDepositJournal({
        tenantId,
        branchId: branch.id,
        boardingTenant: bt,
        roomNumber: room.roomNumber,
        paymentAccountCode: '1102',
        accounts,
        entrySeq: seq++,
        entryDate: tp.checkIn,
      });
      if (depJe) journalEntries.push(depJe);
    }

    const roomMonthlyRate = room.monthlyRate ?? room.monthlyPrice ?? '1500000.0000';
    const roomYearlyRate = room.yearlyRate ?? room.annualPrice ?? String(Number(roomMonthlyRate) * 11) + '.0000';
    const baseRent = tp.cycle === 'TAHUNAN' ? roomYearlyRate : roomMonthlyRate;
    const activeAddOns = bt.facilityAddOns ?? [];
    const addOnSum = activeAddOns.reduce(
      (acc, item) => acc + Number(item.monthlyFee) * (tp.cycle === 'TAHUNAN' ? 12 : 1),
      0
    );
    const utilityFee = `${addOnSum.toFixed(4)}`;
    const lateFee = !tp.paid && tp.dueOffsetDays < 0 ? '50000.0000' : '0.0000';
    const calc = calculateBoardingInvoice({
      rentAmount: baseRent,
      utilityFee,
      lateFee,
    });

    const paidDaysAgo = tp.paidDaysAgo ?? 2;
    const paidAtIso = tp.paid ? dateCtx.timestampDaysAgo(paidDaysAgo, 10, 30) : null;
    const paidDateStr = tp.paid ? dateCtx.dateDaysAgo(paidDaysAgo) : '';

    const inv: BoardingInvoice = {
      id: `binv-${dateCtx.monthPrefix.replace('-', '')}-${tp.room}`,
      tenantId,
      branchId: branch.id,
      roomId: room.id,
      boardingTenantId: bt.id,
      periodMonth: tp.cycle === 'TAHUNAN' ? `TAHUNAN-${todayDate.getFullYear()}-${todayDate.getFullYear() + 1}` : currentPeriodYm,
      billingCycle: tp.cycle,
      dueDate: isoOffset(tp.dueOffsetDays),
      rentAmount: baseRent,
      utilityFee,
      facilityAddOns: activeAddOns.length > 0 ? activeAddOns : undefined,
      lateFee,
      totalAmount: calc.totalAmount,
      pph42Amount: calc.pph42Amount,
      paymentStatus: tp.paid ? 'PAID' : tp.dueOffsetDays < 0 ? 'OVERDUE' : 'UNPAID',
      paidAt: paidAtIso,
      createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
    };
    boardingInvoices.push(inv);

    if (tp.paid && paidAtIso) {
      journalEntries.push(
        createBoardingRentPaymentJournal({
          tenantId,
          branchId: branch.id,
          invoice: inv,
          tenantName: bt.fullName,
          roomNumber: room.roomNumber,
          paymentAccountCode: '1102',
          accounts,
          entrySeq: seq++,
          entryDate: paidDateStr,
        })
      );

      // Mirror paid BoardingInvoice as Order DTO for Transaction History & Dashboard traceability (no duplicate journal!)
      const orderNum = `KST-${paidDateStr.replace(/-/g, '')}-${tp.room}`;
      mirroredOrders.push({
        id: `ord-${inv.id}`,
        tenantId,
        branchId: branch.id,
        orderNumber: orderNum,
        orderSource: 'FREELANCE_INVOICE',
        orderMode: 'TAKEAWAY',
        tableId: null,
        customerName: bt.fullName,
        subtotal: calc.subtotalRentAndAddOns,
        discountAmount: '0.0000',
        serviceCharge: '0.0000',
        taxType: 'NONE',
        dppNilaiLain: '0.0000',
        taxAmount: calc.regionalTaxAmount,
        grandTotal: calc.totalAmount,
        totalCogs: '0.0000',
        paymentStatus: 'PAID',
        kitchenStatus: 'SERVED',
        isReceiptPrinted: true,
        items: [
          {
            id: `oi-${inv.id}`,
            orderId: `ord-${inv.id}`,
            productId: 'prod-kst-sewa',
            itemNameSnapshot: `Sewa Kamar ${room.roomNumber} (${room.roomType}) · ${tp.cycle === 'TAHUNAN' ? 'Tahunan' : 'Bulanan'}`,
            qty: '1.0000',
            unitPrice: calc.subtotalRentAndAddOns,
            unitCogs: '0.0000',
          },
        ],
        payment: {
          id: `pay-${inv.id}`,
          tenantId,
          orderId: `ord-${inv.id}`,
          paymentMethod: 'BANK_TRANSFER',
          amountPaid: calc.totalAmount,
          mdrFee: '0.0000',
          gatewayRefId: `BCA-KST-${tp.room}`,
          paidAt: paidAtIso,
        },
        customAttributes: {},
        createdAt: paidAtIso,
      });
    }
  }

  mirroredOrders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const kostExpensesRes = buildDemoExpensesBatch({
    tenantId,
    accounts,
    journalSeqStart: seq,
    dateCtx,
    specs: [
      {
        id: 'exp-kst-1',
        daysAgo: 7,
        expenseAccountCode: '6102',
        paymentAccountCode: '1102',
        description: 'Tagihan Listrik PLN & Internet Biznet Gedung Kost',
        amount: '3450000.0000',
      },
      {
        id: 'exp-kst-2',
        daysAgo: 5,
        expenseAccountCode: '6101',
        paymentAccountCode: '1102',
        description: 'Gaji Penjaga Kost & Petugas Kebersihan',
        amount: '2800000.0000',
      },
      {
        id: 'exp-kst-3',
        daysAgo: 2,
        expenseAccountCode: '6103',
        paymentAccountCode: '1101',
        description: 'Servis AC Rutin, Token Air & Perlengkapan Kebersihan',
        amount: '950000.0000',
      },
    ],
  });
  journalEntries.push(...kostExpensesRes.journalEntries);

  const kostDeprRes = applyDemoDepreciation({
    tenantId,
    assets: kostOpeningAssets,
    accounts,
    entryDate: dateCtx.todayDate,
    journalSeqStart: kostExpensesRes.nextJournalSeq,
  });
  if (kostDeprRes.journalEntry) journalEntries.push(kostDeprRes.journalEntry);

  const categories: Category[] = [
    { id: 'cat-kst-1', tenantId, name: 'Sewa Kamar', sortOrder: 1 },
    { id: 'cat-kst-2', tenantId, name: 'Utilitas & Listrik', sortOrder: 2 },
  ];

  const workspace: TenantWorkspaceData = {
    tenant,
    accounts,
    categories,
    taxonomy: buildHierarchicalTaxonomyFromPresets('KOST_KONTRAKAN', categories),
    products: [
      {
        id: 'prod-kst-laundry',
        tenantId,
        categoryId: 'cat-kst-2',
        sku: 'KST-LND',
        barcodeQr: 'KST001',
        name: 'Paket Laundry Bulanan Penghuni',
        description: 'Cuci & setrika maksimal 20 Kg/bulan',
        itemType: 'SERVICE_FREELANCE',
        unit: 'bulan',
        sellingPrice: '150000.0000',
        costPriceAvg: '45000.0000',
        stockQty: '0.0000',
        minStockAlert: '0.0000',
        isLuxuryGoods: false,
        isTaxExempt: true,
        isAvailable: true,
        customAttributes: {},
        createdAt: now,
      },
    ],
    recipes: [],
    inventoryMovements: [],
    purchaseOrders: [],
    tables: [],
    orders: mirroredOrders,
    expenses: kostExpensesRes.expenses,
    fixedAssets: kostDeprRes.updatedAssets,
    customFields: [],
    journalEntries,
    branches: [branch],
    branchStocks: [],
    stockTransfers: [],
    suppliers: [],
    stockOpnameSessions: [],
    boardingRooms,
    boardingTenants,
    boardingInvoices,
    agroBatches: [],
    cashierShifts: [],
    auditLogs: [],
    promotions: [],
    priceTiers: [],
    crmCustomers: [],
  };

  const customer: ManagedCustomerAccount = {
    id: customerId,
    fullName: 'Ibu Dewi Hartono (Demo Kost & Kontrakan)',
    email: 'demo.kost@kasirakun.id',
    passwordDemo: 'Demo2026!',
    phone: '0812-6600-8899',
    role: 'OWNER',
    status: 'ACTIVE',
    billingCycle: 'MONTHLY',
    activeModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
    subscriptionPlan: 'PRO',
    activeAddOns: [],
    monthlyRecurringRevenue: '349000.0000',
    maxTenantsAllowed: 3,
    tenantIds: [tenantId],
    primaryTenantId: tenantId,
    accountScope: 'DEMO',
    isDemoAccount: true,
    demoVertical: 'KOST_KONTRAKAN',
    onboardingCompleted: true,
    lastInvoiceNumber: 'SUB-20261201-6005',
    lastPaidAt: '2026-12-01T08:00:00.000Z',
    validUntil: '2027-01-01T08:00:00.000Z',
    adminNotes: 'Demo Kost Griya Nyaman: 12 kamar, deposit kewajiban (2106), tagihan WA & PPh 4(2) 10%.',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  return { customer, workspace };
}

/**
 * Demo 6 (PETERNAKAN_PERTANIAN): "Agro Ternak Mandiri" — Ayam Broiler Batch #4 & Padi Blok B,
 * Pemakaian Pakan/Pupuk WIP (1109), Panen & Otomatis HPP/Kg ke Persediaan Hasil Panen (1110).
 */
export function createDemoAgroWorkspace(): {
  customer: ManagedCustomerAccount;
  workspace: TenantWorkspaceData;
} {
  const tenantId = 'tenant-agro-ternak-mandiri';
  const customerId = 'cust-agro-mandiri';
  const accounts = makeAccounts(tenantId);
  const dateCtx = getDemoDateContext();
  const now = dateCtx.timestampDaysAgo(0, 8, 30);

  const branch: Branch = {
    id: `${tenantId}-br-hq`,
    tenantId,
    code: 'AGR-01',
    name: 'Farm & Lahan Agro Mandiri',
    branchType: 'OUTLET',
    address: 'Jl. Raya Subang KM 14, Jawa Barat',
    phone: '0813-9900-4455',
    nitku22: '3213012004870006000001',
    isDefault: true,
    isActive: true,
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const tenant: Tenant = {
    id: tenantId,
    name: 'Agro Ternak Mandiri',
    slug: 'agro-ternak-mandiri',
    vertical: 'PETERNAKAN_PERTANIAN',
    taxEntity: 'WP_OP',
    isPkp: false,
    npwp16: '3213012004870006',
    nitku22: '3213012004870006000001',
    address: 'Jl. Raya Subang KM 14, Jawa Barat',
    receiptFooter: 'Hasil panen segar langsung dari peternakan & lahan Agro Ternak Mandiri!',
    cumulativeTurnoverPriorMonths: '215000000.0000',
    serviceChargeRate: '0',
    activeModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
    subscriptionPlan: 'PRO',
    activeAddOns: [],
    accountScope: 'DEMO',
    ownerAccountId: customerId,
    settings: {
      autoPrintQrOrders: false,
      thermalPaperWidth: '58mm',
      qrisMdrRate: '0.007',
    },
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  const categories: Category[] = [
    { id: 'cat-agr-panen', tenantId, name: 'Hasil Panen', sortOrder: 1 },
    { id: 'cat-agr-pakan', tenantId, name: 'Pakan Ternak', sortOrder: 2 },
    { id: 'cat-agr-pupuk', tenantId, name: 'Pupuk & Nutrisi', sortOrder: 3 },
  ];

  // Opening raw materials BEFORE Batch #3, Batch #4 & Padi usages
  let prodPakan: Product = {
    id: 'prod-agr-pakan',
    tenantId,
    categoryId: 'cat-agr-pakan',
    sku: 'PKN-CP511',
    barcodeQr: 'AGR-PKN-01',
    name: 'Pakan Broiler Pokphand CP-511 (50 Kg)',
    description: 'Pakan starter & finisher broiler kualitas tinggi',
    itemType: 'RAW_MATERIAL',
    unit: 'sak',
    sellingPrice: '0.0000',
    costPriceAvg: '410000.0000',
    stockQty: '130.0000',
    minStockAlert: '15.0000',
    isLuxuryGoods: false,
    isTaxExempt: true,
    isAvailable: false,
    customAttributes: {},
    createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
  };

  let prodPupuk: Product = {
    id: 'prod-agr-pupuk',
    tenantId,
    categoryId: 'cat-agr-pupuk',
    sku: 'PPK-NPK50',
    barcodeQr: 'AGR-PPK-01',
    name: 'Pupuk NPK Phonska (50 Kg)',
    description: 'Pupuk majemuk untuk lahan padi sawah',
    itemType: 'RAW_MATERIAL',
    unit: 'karung',
    sellingPrice: '0.0000',
    costPriceAvg: '285000.0000',
    stockQty: '50.0000',
    minStockAlert: '10.0000',
    isLuxuryGoods: false,
    isTaxExempt: true,
    isAvailable: false,
    customAttributes: {},
    createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
  };

  let prodDoc: Product = {
    id: 'prod-agr-doc',
    tenantId,
    categoryId: 'cat-agr-pakan',
    sku: 'BBT-DOC-A',
    barcodeQr: 'AGR-DOC-01',
    name: 'Bibit DOC Ayam Broiler Grade A',
    description: 'Day Old Chick (DOC) vaksin awal siap tebar kandang',
    itemType: 'RAW_MATERIAL',
    unit: 'ekor',
    sellingPrice: '0.0000',
    costPriceAvg: '7500.0000',
    stockQty: '2500.0000',
    minStockAlert: '250.0000',
    isLuxuryGoods: false,
    isTaxExempt: true,
    isAvailable: false,
    customAttributes: {},
    createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
  };

  // Opening harvest goods (Ayam harvested in Batch #3 -> starts at 0; Gabah carryover 1,600 kg in 1110)
  let prodAyamPanen: Product = {
    id: 'prod-agr-ayam',
    tenantId,
    categoryId: 'cat-agr-panen',
    sku: 'HSL-BRL-KG',
    barcodeQr: '899770011001',
    name: 'Ayam Broiler Hidup Grade A',
    description: 'Hasil panen kandang sehat bobot 1.8–2.1 kg/ekor',
    itemType: 'RETAIL_GOODS',
    unit: 'kg',
    sellingPrice: '27500.0000',
    costPriceAvg: '20000.0000',
    stockQty: '0.0000',
    minStockAlert: '50.0000',
    isLuxuryGoods: false,
    isTaxExempt: true,
    isAvailable: true,
    customAttributes: {},
    createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
  };

  const prodGabah: Product = {
    id: 'prod-agr-gabah',
    tenantId,
    categoryId: 'cat-agr-panen',
    sku: 'HSL-GKP-KG',
    barcodeQr: '899770011002',
    name: 'Gabah Kering Panen (IR64)',
    description: 'Gabah sawah Blok B kadar air standar penggilingan',
    itemType: 'RETAIL_GOODS',
    unit: 'kg',
    sellingPrice: '7200.0000',
    costPriceAvg: '4500.0000',
    stockQty: '1600.0000',
    minStockAlert: '200.0000',
    isLuxuryGoods: false,
    isTaxExempt: true,
    isAvailable: true,
    customAttributes: {},
    createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
  };

  const agroOpeningAssets = [
    {
      id: 'fa-agr-1',
      tenantId,
      assetCode: 'FA-AGR-001',
      name: 'Kandang Ayam Semi Closed House & Pompa Irigasi',
      acquisitionDate: '2026-01-20',
      acquisitionCost: '60000000.0000',
      salvageValue: '6000000.0000',
      usefulLifeMonths: 60,
      depreciationMethod: 'STRAIGHT_LINE' as const,
      accumulatedDepreciation: '9000000.0000',
      assetAccountId: accounts.find((a) => a.code === '1201')!.id,
      accumDeprAccountId: accounts.find((a) => a.code === '1202')!.id,
      deprExpenseAccountId: accounts.find((a) => a.code === '6106')!.id,
      status: 'ACTIVE' as const,
    },
    {
      id: 'fa-agr-2',
      tenantId,
      assetCode: 'FA-AGR-002',
      name: 'Mesin Pencacah Pakan, Timbangan & Genset Farm',
      acquisitionDate: '2026-03-01',
      acquisitionCost: '24000000.0000',
      salvageValue: '2400000.0000',
      usefulLifeMonths: 48,
      depreciationMethod: 'STRAIGHT_LINE' as const,
      accumulatedDepreciation: '3600000.0000',
      assetAccountId: accounts.find((a) => a.code === '1201')!.id,
      accumDeprAccountId: accounts.find((a) => a.code === '1202')!.id,
      deprExpenseAccountId: accounts.find((a) => a.code === '6106')!.id,
      status: 'ACTIVE' as const,
    },
  ];

  // Opening 1105 = Pakan (130*410k) + Pupuk (50*285k) + DOC (2500*7.5k) = Rp86.300.000
  // Opening 1110 = Gabah (1600*4.5k) = Rp7.200.000
  const openingRaw1105 = computePhysicalInventoryValuation([prodPakan, prodPupuk, prodDoc]);
  const openingHarvest1110 = computePhysicalInventoryValuation([prodGabah]);

  const journalEntries = [
    buildReconciledOpeningJournal({
      id: `je-open-${tenantId}`,
      tenantId,
      accounts,
      entryDate: dateCtx.openingDate,
      description: `Saldo Awal Neraca ${dateCtx.monthPrefix} — Agro Ternak Mandiri`,
      openingKas: '25000000.0000',
      openingBank: '85000000.0000',
      openingInventory1105: openingRaw1105,
      openingAgroHarvest1110: openingHarvest1110,
      fixedAssets: agroOpeningAssets,
    }),
  ];

  const deductRaw = (prod: Product, usedQty: string): Product => ({
    ...prod,
    stockQty: Decimal.max(0, new Decimal(prod.stockQty).minus(new Decimal(usedQty))).toFixed(4),
  });

  // Batch 1 (HARVESTED): Ayam Broiler Batch #3 -> Total cost Rp33.500.000 / 1.675 kg = Rp20.000/kg EXACT
  let batch3: AgroBatch = {
    id: 'agro-batch-3',
    tenantId,
    branchId: branch.id,
    name: 'Ayam Broiler Batch #3 (Kandang A)',
    agroType: 'TERNAK',
    startDate: dateCtx.dateDaysAgo(13),
    initialQty: '1000.0000',
    mortalityQty: '35.0000',
    unit: 'ekor',
    status: 'ACTIVE',
    accumulatedCost: '0.0000',
    usages: [],
    harvests: [],
    createdAt: dateCtx.timestampDaysAgo(13, 7, 0),
  };

  const u3a = recordAgroBatchUsage({
    tenantId,
    branchId: branch.id,
    batch: batch3,
    usageCategory: 'BIBIT',
    productId: prodDoc.id,
    description: 'DOC Ayam Broiler Grade A (1.000 ekor)',
    qtyUsed: '1000',
    unit: 'ekor',
    unitCost: '7500',
    usageDate: dateCtx.dateDaysAgo(12),
    accounts,
    entrySeq: 2,
  });
  batch3 = u3a.updatedBatch;
  prodDoc = deductRaw(prodDoc, '1000');
  journalEntries.push(u3a.journalEntry);

  const u3b = recordAgroBatchUsage({
    tenantId,
    branchId: branch.id,
    batch: batch3,
    usageCategory: 'PAKAN',
    productId: prodPakan.id,
    description: 'Pakan Broiler Pokphand CP-511 (55 sak)',
    qtyUsed: '55',
    unit: 'sak',
    unitCost: '410000',
    usageDate: dateCtx.dateDaysAgo(11),
    accounts,
    entrySeq: 3,
  });
  batch3 = u3b.updatedBatch;
  prodPakan = deductRaw(prodPakan, '55');
  journalEntries.push(u3b.journalEntry);

  const u3c = recordAgroBatchUsage({
    tenantId,
    branchId: branch.id,
    batch: batch3,
    usageCategory: 'TENAGA_KERJA',
    description: 'Upah Anak Kandang & Vitamin Siklus #3',
    qtyUsed: '1',
    unit: 'paket',
    unitCost: '3450000',
    usageDate: dateCtx.dateDaysAgo(10),
    accounts,
    entrySeq: 4,
  });
  batch3 = u3c.updatedBatch;
  journalEntries.push(u3c.journalEntry);

  const harvest3 = recordAgroHarvest({
    tenantId,
    branchId: branch.id,
    batch: batch3,
    targetProduct: prodAyamPanen,
    netHarvestQty: '1675',
    unit: 'kg',
    harvestDate: dateCtx.dateDaysAgo(9),
    accounts,
    entrySeq: 5,
  });
  batch3 = harvest3.updatedBatch;
  prodAyamPanen = harvest3.updatedProduct;
  journalEntries.push(harvest3.journalEntry);

  // Batch 2 (ACTIVE): Ayam Broiler Batch #4 (in progress -> WIP 1109)
  let batch4: AgroBatch = {
    id: 'agro-batch-4',
    tenantId,
    branchId: branch.id,
    name: 'Ayam Broiler Batch #4 (Kandang B)',
    agroType: 'TERNAK',
    startDate: dateCtx.dateDaysAgo(7),
    initialQty: '1200.0000',
    mortalityQty: '18.0000',
    unit: 'ekor',
    status: 'ACTIVE',
    accumulatedCost: '0.0000',
    usages: [],
    harvests: [],
    createdAt: dateCtx.timestampDaysAgo(7, 7, 0),
  };

  const u4a = recordAgroBatchUsage({
    tenantId,
    branchId: branch.id,
    batch: batch4,
    usageCategory: 'BIBIT',
    productId: prodDoc.id,
    description: 'DOC Ayam Broiler Grade A (1.200 ekor)',
    qtyUsed: '1200',
    unit: 'ekor',
    unitCost: '7500',
    usageDate: dateCtx.dateDaysAgo(7),
    accounts,
    entrySeq: 6,
  });
  batch4 = u4a.updatedBatch;
  prodDoc = deductRaw(prodDoc, '1200');
  journalEntries.push(u4a.journalEntry);

  const u4b = recordAgroBatchUsage({
    tenantId,
    branchId: branch.id,
    batch: batch4,
    usageCategory: 'PAKAN',
    productId: prodPakan.id,
    description: 'Pakan Starter CP-511 (30 sak)',
    qtyUsed: '30',
    unit: 'sak',
    unitCost: '410000',
    usageDate: dateCtx.dateDaysAgo(4),
    accounts,
    entrySeq: 7,
  });
  batch4 = u4b.updatedBatch;
  prodPakan = deductRaw(prodPakan, '30');
  journalEntries.push(u4b.journalEntry);

  // Batch 3 (ACTIVE): Padi Blok B (TANAMAN -> WIP 1109)
  let batchPadi: AgroBatch = {
    id: 'agro-batch-padi-b',
    tenantId,
    branchId: branch.id,
    name: 'Padi IR64 Blok B (2 Hektar)',
    agroType: 'TANAMAN',
    startDate: dateCtx.dateDaysAgo(6),
    initialQty: '2.0000',
    mortalityQty: '0.0000',
    unit: 'hektar',
    status: 'ACTIVE',
    accumulatedCost: '0.0000',
    usages: [],
    harvests: [],
    createdAt: dateCtx.timestampDaysAgo(6, 7, 0),
  };

  const up1 = recordAgroBatchUsage({
    tenantId,
    branchId: branch.id,
    batch: batchPadi,
    usageCategory: 'PUPUK',
    productId: prodPupuk.id,
    description: 'Pupuk NPK Phonska Tabur Tahap 1 (20 karung)',
    qtyUsed: '20',
    unit: 'karung',
    unitCost: '285000',
    usageDate: dateCtx.dateDaysAgo(6),
    accounts,
    entrySeq: 8,
  });
  batchPadi = up1.updatedBatch;
  prodPupuk = deductRaw(prodPupuk, '20');
  journalEntries.push(up1.journalEntry);

  // Harvest sales (4 orders across active month, COGS credits 1110 Persediaan Hasil Panen)
  const agroSales = runTimestampedCheckoutChain({
    tenant,
    initialProducts: [prodAyamPanen, prodGabah],
    recipes: [],
    accounts,
    journalSeqStart: 9,
    dateCtx,
    cogsInventoryAccountCode: '1110',
    specs: [
      {
        daysAgo: 8,
        hour: 9,
        minute: 15,
        cart: [{ productId: 'prod-agr-ayam', qty: 450 }],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'BANK_TRANSFER',
        customerName: 'PD Pasar Jaya (Lapak Potong Ayam)',
      },
      {
        daysAgo: 5,
        hour: 10,
        minute: 30,
        cart: [{ productId: 'prod-agr-gabah', qty: 500 }],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'BANK_TRANSFER',
        customerName: 'Penggilingan Padi Subang Makmur',
      },
      {
        daysAgo: 2,
        hour: 11,
        minute: 0,
        cart: [
          { productId: 'prod-agr-ayam', qty: 380 },
          { productId: 'prod-agr-gabah', qty: 400 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: 'Haji Mahmud (Bandar Ternak)',
      },
      {
        daysAgo: 0,
        hour: 8,
        minute: 45,
        cart: [{ productId: 'prod-agr-ayam', qty: 420 }],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'BANK_TRANSFER',
        customerName: 'Katering Berkah Karawang',
      },
    ],
  });
  journalEntries.push(...agroSales.journalEntries);

  const agroExpensesRes = buildDemoExpensesBatch({
    tenantId,
    accounts,
    journalSeqStart: agroSales.nextJournalSeq,
    dateCtx,
    specs: [
      {
        id: 'exp-agr-1',
        daysAgo: 6,
        expenseAccountCode: '6102',
        paymentAccountCode: '1102',
        description: 'Listrik Blower Kandang Closed House & Pompa Irigasi',
        amount: '2150000.0000',
      },
      {
        id: 'exp-agr-2',
        daysAgo: 3,
        expenseAccountCode: '6103',
        paymentAccountCode: '1101',
        description: 'Solar Genset, Sekam Padi & Disinfektan Kandang',
        amount: '1250000.0000',
      },
      {
        id: 'exp-agr-3',
        daysAgo: 1,
        expenseAccountCode: '6101',
        paymentAccountCode: '1102',
        description: 'Upah Pekerja Panen & Sopir Pengiriman Ternak',
        amount: '2400000.0000',
      },
    ],
  });
  journalEntries.push(...agroExpensesRes.journalEntries);

  const agroDeprRes = applyDemoDepreciation({
    tenantId,
    assets: agroOpeningAssets,
    accounts,
    entryDate: dateCtx.todayDate,
    journalSeqStart: agroExpensesRes.nextJournalSeq,
  });
  if (agroDeprRes.journalEntry) journalEntries.push(agroDeprRes.journalEntry);

  const products = [...agroSales.updatedProducts, prodPakan, prodPupuk, prodDoc];
  const branchStocks = ensureBranchStocksForTenant({
    tenantId,
    branches: [branch],
    products,
    existingStocks: [],
  });

  const crmCustomers = syncCrmCustomersWithOrders(
    [
      {
        id: 'crm-agr-1',
        tenantId,
        name: 'PD Pasar Jaya (Lapak Potong Ayam)',
        phoneWa: '0813-2200-1100',
        totalSpend: '0.0000',
        loyaltyPoints: 120,
        receivableBalance: '0.0000',
        notes: 'Pembeli rutin hasil panen broiler tiap siklus',
        createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
      },
      {
        id: 'crm-agr-2',
        tenantId,
        name: 'Penggilingan Padi Subang Makmur',
        phoneWa: '0812-3300-5599',
        totalSpend: '0.0000',
        loyaltyPoints: 85,
        receivableBalance: '0.0000',
        notes: 'Ambil gabah kering panen (GKP IR64)',
        createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
      },
    ],
    agroSales.orders
  );

  const workspace: TenantWorkspaceData = {
    tenant,
    accounts,
    categories,
    taxonomy: buildHierarchicalTaxonomyFromPresets('PETERNAKAN_PERTANIAN', categories),
    products,
    recipes: [],
    inventoryMovements: agroSales.inventoryMovements,
    purchaseOrders: [],
    tables: [],
    orders: agroSales.orders.map((o) => ({ ...o, branchId: branch.id })),
    expenses: agroExpensesRes.expenses,
    fixedAssets: agroDeprRes.updatedAssets,
    customFields: [],
    journalEntries,
    branches: [branch],
    branchStocks,
    stockTransfers: [],
    suppliers: [
      {
        id: 'sup-agr-1',
        tenantId,
        name: 'PT Charoen Pokphand Indonesia (Pakan & DOC)',
        phone: '0260-441122',
        address: 'Subang, Jawa Barat',
        defaultTermDays: 14,
        createdAt: now,
      },
    ],
    stockOpnameSessions: [],
    boardingRooms: [],
    boardingTenants: [],
    boardingInvoices: [],
    agroBatches: [batch4, batchPadi, batch3],
    cashierShifts: [],
    auditLogs: [],
    promotions: [],
    priceTiers: [],
    crmCustomers,
  };

  const customer: ManagedCustomerAccount = {
    id: customerId,
    fullName: 'Pak Slamet Raharjo (Demo Peternakan & Pertanian)',
    email: 'demo.agro@kasirakun.id',
    passwordDemo: 'Demo2026!',
    phone: '0813-9900-4455',
    role: 'OWNER',
    status: 'ACTIVE',
    billingCycle: 'MONTHLY',
    activeModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
    subscriptionPlan: 'PRO',
    activeAddOns: [],
    monthlyRecurringRevenue: '349000.0000',
    maxTenantsAllowed: 3,
    tenantIds: [tenantId],
    primaryTenantId: tenantId,
    accountScope: 'DEMO',
    isDemoAccount: true,
    demoVertical: 'PETERNAKAN_PERTANIAN',
    onboardingCompleted: true,
    lastInvoiceNumber: 'SUB-20261101-6006',
    lastPaidAt: '2026-11-01T08:00:00.000Z',
    validUntil: '2026-12-01T08:00:00.000Z',
    adminNotes: 'Demo Agro Ternak Mandiri: Ayam Broiler Batch #4, Padi Blok B, Aset Biologis WIP (1109) & HPP Panen otomatis (1110).',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  return { customer, workspace };
}

/**
 * Demo 7 (BARBERSHOP_SALON): "Gentleman Cuts & Salon" — Haircut/Treatment Services, Stylist Commission Tracking,
 * Retail Haircare Stock (Pomade/Serum), Multi-Payment (QRIS/GoPay/OVO) & PPh Final UMKM 0.5% (WP OP).
 */
export function createDemoBarbershopWorkspace(): {
  customer: ManagedCustomerAccount;
  workspace: TenantWorkspaceData;
} {
  const tenantId = 'tenant-barbershop-gentleman';
  const customerId = 'cust-barbershop-gentleman';
  const accounts = makeAccounts(tenantId);
  const dateCtx = getDemoDateContext();
  const now = dateCtx.timestampDaysAgo(0, 8, 30);

  const branch: Branch = {
    id: `${tenantId}-br-hq`,
    tenantId,
    code: 'BRB-01',
    name: 'Gentleman Cuts & Salon — Kemang',
    branchType: 'OUTLET',
    address: 'Jl. Kemang Raya No. 45, Jakarta Selatan',
    phone: '0812-8899-7711',
    nitku22: '3174081205910007000001',
    isDefault: true,
    isActive: true,
    createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
  };

  const tenant: Tenant = {
    id: tenantId,
    name: 'Gentleman Cuts & Salon',
    slug: 'gentleman-cuts-salon',
    vertical: 'BARBERSHOP_SALON',
    taxEntity: 'WP_OP',
    isPkp: false,
    npwp16: '3174081205910007',
    nitku22: '3174081205910007000001',
    address: 'Jl. Kemang Raya No. 45, Jakarta Selatan',
    receiptFooter: 'Terima kasih telah merawat gaya rambut Anda di Gentleman Cuts & Salon!',
    cumulativeTurnoverPriorMonths: '145000000.0000',
    serviceChargeRate: '0',
    activeModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
    subscriptionPlan: 'PRO',
    activeAddOns: [],
    accountScope: 'DEMO',
    ownerAccountId: customerId,
    settings: {
      autoPrintQrOrders: false,
      thermalPaperWidth: '58mm',
      qrisMdrRate: '0.007',
    },
    createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
  };

  const categories: Category[] = [
    { id: 'cat-brb-svc', tenantId, name: 'Layanan Potong & Styling', sortOrder: 1 },
    { id: 'cat-brb-care', tenantId, name: 'Perawatan Rambut & Creambath', sortOrder: 2 },
    { id: 'cat-brb-ret', tenantId, name: 'Produk Retail Haircare', sortOrder: 3 },
  ];

  // Pre-sale opening stock for haircare retail: 32*82k + 24*58k = 2,624,000 + 1,392,000 = 4,016,000
  const initialProducts: Product[] = [
    {
      id: 'prod-brb-cut',
      tenantId,
      categoryId: 'cat-brb-svc',
      sku: 'SVC-CUT-01',
      barcodeQr: 'BRB001',
      name: 'Gentleman Haircut + Cuci + Pijat',
      description: 'Potong rambut presisi, cuci rambut dengan tonic & pijat relaksasi 35 menit',
      itemType: 'SERVICE_FREELANCE',
      unit: 'sesi',
      sellingPrice: '65000.0000',
      costPriceAvg: '0.0000',
      stockQty: '0.0000',
      minStockAlert: '0.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: {},
      createdAt: now,
    },
    {
      id: 'prod-brb-beard',
      tenantId,
      categoryId: 'cat-brb-svc',
      sku: 'SVC-BRD-02',
      barcodeQr: 'BRB002',
      name: 'Hot Towel Shaving & Beard Trim',
      productType: 'Shaving & Beard Trim',
      brand: 'Senior Barber',
      sizeLabel: '30 Menit',
      description: 'Cukur jenggot rapi dengan handuk hangat & aftershave soothing balm',
      itemType: 'SERVICE_FREELANCE',
      unit: 'sesi',
      sellingPrice: '45000.0000',
      costPriceAvg: '0.0000',
      stockQty: '0.0000',
      minStockAlert: '0.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: {},
      createdAt: now,
    },
    {
      id: 'prod-brb-cream',
      tenantId,
      categoryId: 'cat-brb-care',
      sku: 'SVC-CRM-03',
      barcodeQr: 'BRB003',
      name: 'Creambath Ginseng + Hair Spa',
      description: 'Nutrisi akar rambut ginseng, steam uap hangat & blow styling',
      itemType: 'SERVICE_FREELANCE',
      unit: 'sesi',
      sellingPrice: '95000.0000',
      costPriceAvg: '0.0000',
      stockQty: '0.0000',
      minStockAlert: '0.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: {},
      createdAt: now,
    },
    {
      id: 'prod-brb-color',
      tenantId,
      categoryId: 'cat-brb-care',
      sku: 'SVC-CLR-04',
      barcodeQr: 'BRB004',
      name: 'Hair Coloring Fashion / Natural Black',
      description: 'Pewarnaan rambut premium bebas amonia + vitamin pelindung warna',
      itemType: 'SERVICE_FREELANCE',
      unit: 'sesi',
      sellingPrice: '185000.0000',
      costPriceAvg: '0.0000',
      stockQty: '0.0000',
      minStockAlert: '0.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: {},
      createdAt: now,
    },
    {
      id: 'prod-brb-pomade',
      tenantId,
      categoryId: 'cat-brb-ret',
      sku: 'RET-PMD-01',
      barcodeQr: '899550011001',
      name: 'Waterbased Pomade Chief Barber 100g',
      description: 'Strong hold medium shine, mudah dibilas dengan air',
      itemType: 'RETAIL_GOODS',
      unit: 'jar',
      sellingPrice: '135000.0000',
      costPriceAvg: '82000.0000',
      stockQty: '60.0000',
      minStockAlert: '6.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: {},
      createdAt: now,
    },
    {
      id: 'prod-brb-serum',
      tenantId,
      categoryId: 'cat-brb-ret',
      sku: 'RET-SRM-02',
      barcodeQr: '899550011002',
      name: 'Hair Tonic & Anti-Hairfall Serum 150ml',
      description: 'Menyegarkan kulit kepala dan mengurangi kerontokan rambut',
      itemType: 'RETAIL_GOODS',
      unit: 'botol',
      sellingPrice: '98000.0000',
      costPriceAvg: '58000.0000',
      stockQty: '48.0000',
      minStockAlert: '5.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: {},
      createdAt: now,
    },
  ];

  const openingAssets: FixedAsset[] = [
    {
      id: 'fa-brb-1',
      tenantId,
      assetCode: 'FA-BRB-001',
      name: '4 Unit Kursi Barber Hidrolik Takara & Hair Steamer',
      acquisitionDate: '2026-02-01',
      acquisitionCost: '45000000.0000',
      salvageValue: '5000000.0000',
      usefulLifeMonths: 60,
      depreciationMethod: 'STRAIGHT_LINE',
      accumulatedDepreciation: '6000000.0000',
      assetAccountId: accounts.find((a) => a.code === '1201')!.id,
      accumDeprAccountId: accounts.find((a) => a.code === '1202')!.id,
      deprExpenseAccountId: accounts.find((a) => a.code === '6106')!.id,
      status: 'ACTIVE',
    },
  ];

  const openingInventory1105 = computePhysicalInventoryValuation(initialProducts);
  const openingJe = buildReconciledOpeningJournal({
    id: `je-open-${tenantId}`,
    tenantId,
    accounts,
    entryDate: dateCtx.openingDate,
    description: 'Saldo Awal Kas, Bank, Persediaan Haircare & Peralatan Barbershop',
    openingKas: '8500000.0000',
    openingBank: '32000000.0000',
    openingInventory1105,
    fixedAssets: openingAssets,
  });

  const salesRes = runTimestampedCheckoutChain({
    tenant,
    initialProducts,
    recipes: [],
    accounts,
    journalSeqStart: 2,
    dateCtx,
    orderNumberPrefix: 'BRB',
    specs: [
      {
        daysAgo: 12,
        hour: 11,
        minute: 15,
        cart: [
          { productId: 'prod-brb-cut', qty: 8 },
          { productId: 'prod-brb-beard', qty: 4 },
          { productId: 'prod-brb-pomade', qty: 3 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: 'Andi Saputra (Rekap Akhir Pekan)',
        stylistName: 'Raka (Senior Barber)',
        stylistCommissionRate: '0.30',
      },
      {
        daysAgo: 10,
        hour: 15,
        minute: 10,
        cart: [
          { productId: 'prod-brb-cream', qty: 5 },
          { productId: 'prod-brb-color', qty: 3 },
          { productId: 'prod-brb-serum', qty: 3 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'BANK_TRANSFER',
        customerName: 'Nadia Putri & Rekan Kantor',
        stylistName: 'Dina (Hair Stylist)',
        stylistCommissionRate: '0.25',
      },
      {
        daysAgo: 8,
        hour: 14,
        minute: 30,
        cart: [
          { productId: 'prod-brb-cut', qty: 10 },
          { productId: 'prod-brb-beard', qty: 5 },
          { productId: 'prod-brb-pomade', qty: 4 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'EWALLET_GOPAY',
        customerName: 'Komunitas Grooming Kemang',
        stylistName: 'Raka (Senior Barber)',
        stylistCommissionRate: '0.30',
      },
      {
        daysAgo: 6,
        hour: 16,
        minute: 40,
        cart: [
          { productId: 'prod-brb-cut', qty: 9 },
          { productId: 'prod-brb-cream', qty: 4 },
          { productId: 'prod-brb-pomade', qty: 3 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: 'Bima Mahendra',
        stylistName: 'Raka (Senior Barber)',
        stylistCommissionRate: '0.30',
      },
      {
        daysAgo: 4,
        hour: 13,
        minute: 20,
        cart: [
          { productId: 'prod-brb-color', qty: 4 },
          { productId: 'prod-brb-cream', qty: 4 },
          { productId: 'prod-brb-serum', qty: 3 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'EWALLET_OVO',
        customerName: 'Nadia Putri',
        stylistName: 'Dina (Hair Stylist)',
        stylistCommissionRate: '0.25',
      },
      {
        daysAgo: 2,
        hour: 17,
        minute: 10,
        cart: [
          { productId: 'prod-brb-cut', qty: 8 },
          { productId: 'prod-brb-beard', qty: 4 },
          { productId: 'prod-brb-pomade', qty: 2 },
          { productId: 'prod-brb-serum', qty: 2 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: 'Andi Saputra',
        stylistName: 'Raka (Senior Barber)',
        stylistCommissionRate: '0.30',
      },
      {
        daysAgo: 0,
        hour: 10,
        minute: 50,
        cart: [
          { productId: 'prod-brb-cut', qty: 5 },
          { productId: 'prod-brb-cream', qty: 2 },
          { productId: 'prod-brb-color', qty: 2 },
          { productId: 'prod-brb-pomade', qty: 2 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: 'Nadia Putri',
        stylistName: 'Dina (Hair Stylist)',
        stylistCommissionRate: '0.25',
      },
    ],
  });

  const expensesRes = buildDemoExpensesBatch({
    tenantId,
    accounts,
    journalSeqStart: salesRes.nextJournalSeq,
    dateCtx,
    specs: [
      {
        id: 'exp-brb-1',
        daysAgo: 10,
        expenseAccountCode: '6104',
        paymentAccountCode: '1102',
        description: 'Sewa Ruko Studio Barbershop Kemang (Termin Tengah Bulan)',
        amount: '2200000.0000',
      },
      {
        id: 'exp-brb-2',
        daysAgo: 4,
        expenseAccountCode: '6101',
        paymentAccountCode: '1102',
        description: 'Gaji Pokok & Tunjangan Kapster/Stylist (Raka & Dina)',
        amount: '2600000.0000',
      },
      {
        id: 'exp-brb-3',
        daysAgo: 2,
        expenseAccountCode: '6102',
        paymentAccountCode: '1101',
        description: 'Listrik AC, Pemanas Air & Perlengkapan Shaving/Handuk',
        amount: '580000.0000',
      },
    ],
  });

  const deprRes = applyDemoDepreciation({
    tenantId,
    assets: openingAssets,
    accounts,
    entryDate: dateCtx.todayDate,
    journalSeqStart: expensesRes.nextJournalSeq,
  });

  const journalEntries = [openingJe, ...salesRes.journalEntries, ...expensesRes.journalEntries];
  if (deprRes.journalEntry) journalEntries.push(deprRes.journalEntry);

  const orders = salesRes.orders.map((o) => ({ ...o, branchId: branch.id }));
  const crmCustomers = syncCrmCustomersWithOrders(
    [
      {
        id: 'crm-brb-1',
        tenantId,
        name: 'Andi Saputra (Member Barber)',
        phoneWa: '0812-9911-2233',
        totalSpend: '0.0000',
        loyaltyPoints: 92,
        receivableBalance: '0.0000',
        notes: 'Langganan potong rambut tiap 3 minggu — kapster Raka',
        createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
      },
      {
        id: 'crm-brb-2',
        tenantId,
        name: 'Nadia Putri',
        phoneWa: '0813-7722-3344',
        totalSpend: '0.0000',
        loyaltyPoints: 65,
        receivableBalance: '0.0000',
        notes: 'Perawatan creambath & hair coloring rutin',
        createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
      },
    ],
    orders
  );

  const workspace: TenantWorkspaceData = {
    tenant,
    accounts,
    categories,
    taxonomy: buildHierarchicalTaxonomyFromPresets('BARBERSHOP_SALON', categories),
    products: salesRes.updatedProducts,
    recipes: [],
    inventoryMovements: salesRes.inventoryMovements,
    purchaseOrders: [],
    tables: [],
    orders,
    expenses: expensesRes.expenses,
    fixedAssets: deprRes.updatedAssets,
    customFields: [],
    journalEntries,
    branches: [branch],
    branchStocks: ensureBranchStocksForTenant({
      tenantId,
      branches: [branch],
      products: salesRes.updatedProducts,
      existingStocks: [],
    }),
    stockTransfers: [],
    suppliers: [
      {
        id: 'sup-brb-1',
        tenantId,
        name: 'PT Grooming Supply Indonesia',
        phone: '0812-7700-1122',
        address: 'Jakarta Barat',
        defaultTermDays: 14,
        createdAt: now,
      },
    ],
    stockOpnameSessions: [],
    boardingRooms: [],
    boardingTenants: [],
    boardingInvoices: [],
    agroBatches: [],
    cashierShifts: [],
    auditLogs: [],
    promotions: [
      {
        id: 'promo-brb-1',
        tenantId,
        name: 'Diskon Paket Grooming 10% (Min Rp150rb)',
        promoType: 'PERCENT',
        discountValue: '10.0000',
        minPurchase: '150000.0000',
        isActive: true,
        createdAt: now,
      },
    ],
    priceTiers: [],
    crmCustomers,
  };

  const customer: ManagedCustomerAccount = {
    id: customerId,
    fullName: 'Reno Pratama (Demo Barbershop & Salon)',
    email: 'demo.barbersalon@kasirakun.id',
    passwordDemo: 'Demo2026!',
    phone: '0812-8899-7711',
    role: 'OWNER',
    status: 'ACTIVE',
    billingCycle: 'MONTHLY',
    activeModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX'],
    subscriptionPlan: 'PRO',
    activeAddOns: [],
    monthlyRecurringRevenue: '269000.0000',
    maxTenantsAllowed: 3,
    tenantIds: [tenantId],
    primaryTenantId: tenantId,
    accountScope: 'DEMO',
    isDemoAccount: true,
    demoVertical: 'BARBERSHOP_SALON',
    onboardingCompleted: true,
    lastInvoiceNumber: 'SUB-20261101-6007',
    lastPaidAt: '2026-11-01T08:00:00.000Z',
    validUntil: '2026-12-01T08:00:00.000Z',
    adminNotes: 'Demo Gentleman Cuts & Salon: Layanan potong/perawatan, komisi kapster otomatis, stok pomade/serum & multi-payment.',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  return { customer, workspace };
}

/**
 * Demo 8 (TOKO_RETAIL): "Minimarket & Retail Sentosa" — Modern Minimarket & Retail (Expanded Warung Sembako)
 * 2 Lokasi (Toko Utama + Gudang Distribusi), Barcode EAN-13, Kategori Lengkap Modern (Sembako, Minuman,
 * Frozen Food & Es Krim, Skincare & Vitamin, Rumah Tangga, ATK, Elektronik Harian), Harga Grosir, & QRIS Dinamis DOKU.
 */
export function createDemoTokoRetailWorkspace(): {
  customer: ManagedCustomerAccount;
  workspace: TenantWorkspaceData;
} {
  const tenantId = 'tenant-retail-sentosa';
  const customerId = 'cust-retail-sentosa';
  const accounts = makeAccounts(tenantId);
  const dateCtx = getDemoDateContext();
  const now = dateCtx.timestampDaysAgo(0, 8, 30);

  const branches: Branch[] = [
    {
      id: `${tenantId}-br-pusat`,
      tenantId,
      code: 'MKT-01',
      name: 'Minimarket Sentosa — Cabang Utama',
      branchType: 'OUTLET',
      address: 'Jl. Buah Batu No. 88, Bandung',
      phone: '0813-2200-8811',
      nitku22: '3273011806900008000001',
      isDefault: true,
      isActive: true,
      createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
    },
    {
      id: `${tenantId}-br-gdg`,
      tenantId,
      code: 'GDG-MKT',
      name: 'Gudang Distribusi Minimarket Sentosa',
      branchType: 'CENTRAL_WAREHOUSE',
      address: 'Jl. Soekarno Hatta No. 210, Bandung',
      phone: '0813-2200-8812',
      nitku22: '3273011806900008000002',
      isDefault: false,
      isActive: true,
      createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
    },
  ];

  const tenant: Tenant = {
    id: tenantId,
    name: 'Minimarket & Retail Sentosa',
    slug: 'minimarket-retail-sentosa',
    vertical: 'TOKO_RETAIL',
    taxEntity: 'PT_PERORANGAN',
    isPkp: false,
    npwp16: '3273011806900008',
    nitku22: '3273011806900008000001',
    address: 'Jl. Buah Batu No. 88, Bandung',
    receiptFooter: 'Terima kasih telah berbelanja di Minimarket & Retail Sentosa.',
    cumulativeTurnoverPriorMonths: '380000000.0000',
    serviceChargeRate: '0',
    activeModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX', 'MULTI_BRANCH'],
    subscriptionPlan: 'PRO',
    activeAddOns: ['ADDON_EXTRA_BRANCH'],
    accountScope: 'DEMO',
    ownerAccountId: customerId,
    settings: {
      autoPrintQrOrders: false,
      thermalPaperWidth: '58mm',
      qrisMdrRate: '0.007',
    },
    createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
  };

  const categories: Category[] = [
    { id: 'cat-rtl-pokok', tenantId, name: 'Bahan Pokok', sortOrder: 1 },
    { id: 'cat-rtl-instan', tenantId, name: 'Mie & Makanan Instan', sortOrder: 2 },
    { id: 'cat-rtl-minuman', tenantId, name: 'Minuman Kemasan', sortOrder: 3 },
    { id: 'cat-rtl-kopi', tenantId, name: 'Kopi, Teh & Susu', sortOrder: 4 },
    { id: 'cat-rtl-snack', tenantId, name: 'Makanan Ringan & Biskuit', sortOrder: 5 },
    { id: 'cat-rtl-frozen', tenantId, name: 'Frozen Food, Es Krim & Chiller', sortOrder: 6 },
    { id: 'cat-rtl-tubuh', tenantId, name: 'Perawatan Tubuh & Mandi', sortOrder: 7 },
    { id: 'cat-rtl-skincare', tenantId, name: 'Skincare, Kosmetik & Vitamin', sortOrder: 8 },
    { id: 'cat-rtl-rumah', tenantId, name: 'Kebersihan Rumah & Cucian', sortOrder: 9 },
    { id: 'cat-rtl-bayi', tenantId, name: 'Perlengkapan Bayi & Anak', sortOrder: 10 },
    { id: 'cat-rtl-dapur', tenantId, name: 'Perlengkapan Rumah & Dapur', sortOrder: 11 },
    { id: 'cat-rtl-atk', tenantId, name: 'Kertas & ATK', sortOrder: 12 },
    { id: 'cat-rtl-elc', tenantId, name: 'Elektronik Harian & Aksesoris HP', sortOrder: 13 },
    { id: 'cat-rtl-obat', tenantId, name: 'Obat Bebas & P3K', sortOrder: 14 },
    { id: 'cat-rtl-gas', tenantId, name: 'Gas, Galon & Obat Harian', sortOrder: 15 },
  ];

  const initialProducts: Product[] = [
    {
      id: 'prod-rtl-beras',
      tenantId,
      categoryId: 'cat-rtl-pokok',
      sku: 'MKT-BRS-5K',
      barcodeQr: '8992761110053',
      name: 'Beras Sania Premium 5 kg',
      productType: 'Beras',
      brand: 'Sania',
      sizeLabel: '5 kg',
      description: 'Beras pulen pilihan kemasan modern 5 kg.',
      itemType: 'RETAIL_GOODS',
      unit: 'karung',
      sellingPrice: '76500.0000',
      costPriceAvg: '67500.0000',
      stockQty: '150.0000',
      minStockAlert: '10.0000',
      isLuxuryGoods: false,
      isTaxExempt: true,
      isAvailable: true,
      customAttributes: { rak_lorong: 'A-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-minyak',
      tenantId,
      categoryId: 'cat-rtl-pokok',
      sku: 'MKT-MNY-2L',
      barcodeQr: '8992696404441',
      name: 'Minyak Goreng Tropical Pouch 2 liter',
      productType: 'Minyak Goreng',
      brand: 'Tropical',
      sizeLabel: '2 liter',
      description: 'Minyak goreng 2x penyaringan kemasan pouch 2L.',
      itemType: 'RETAIL_GOODS',
      unit: 'pouch',
      sellingPrice: '37900.0000',
      costPriceAvg: '32800.0000',
      stockQty: '190.0000',
      minStockAlert: '15.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'A-02' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-indomie',
      tenantId,
      categoryId: 'cat-rtl-instan',
      sku: 'MKT-MIE-01',
      barcodeQr: '089686010947',
      name: 'Indomie Goreng Original 85 gram',
      productType: 'Mie Instan',
      brand: 'Indomie',
      sizeLabel: '85 gram',
      description: 'Mie instan goreng favorit, tersedia harga grosir per karton.',
      itemType: 'RETAIL_GOODS',
      unit: 'pcs',
      sellingPrice: '3300.0000',
      costPriceAvg: '2650.0000',
      stockQty: '720.0000',
      minStockAlert: '40.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'B-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-aqua',
      tenantId,
      categoryId: 'cat-rtl-minuman',
      sku: 'MKT-AIR-600',
      barcodeQr: '8886008101053',
      name: 'Air Mineral Aqua 600 ml',
      productType: 'Air Mineral',
      brand: 'Aqua',
      sizeLabel: '600 ml',
      description: 'Air mineral pegunungan dingin di chiller minuman.',
      itemType: 'RETAIL_GOODS',
      unit: 'botol',
      sellingPrice: '4500.0000',
      costPriceAvg: '2900.0000',
      stockQty: '540.0000',
      minStockAlert: '48.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'C-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-uht',
      tenantId,
      categoryId: 'cat-rtl-kopi',
      sku: 'MKT-UHT-1L',
      barcodeQr: '8998009010224',
      name: 'Susu UHT Ultra Milk Full Cream 1 liter',
      productType: 'Susu UHT & Steril',
      brand: 'Ultra Milk',
      sizeLabel: '1 liter',
      description: 'Susu cair UHT full cream kemasan keluarga 1 liter.',
      itemType: 'RETAIL_GOODS',
      unit: 'kotak',
      sellingPrice: '21500.0000',
      costPriceAvg: '17600.0000',
      stockQty: '160.0000',
      minStockAlert: '12.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'C-03' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-snack',
      tenantId,
      categoryId: 'cat-rtl-snack',
      sku: 'MKT-SNK-68',
      barcodeQr: '089686598018',
      name: 'Chitato Sapi Panggang 68 gram',
      productType: 'Keripik & Snack Pabrikan',
      brand: 'Chitato',
      sizeLabel: '68 gram',
      description: 'Keripik kentang bergelombang rasa sapi panggang.',
      itemType: 'RETAIL_GOODS',
      unit: 'pack',
      sellingPrice: '12500.0000',
      costPriceAvg: '9400.0000',
      stockQty: '220.0000',
      minStockAlert: '15.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'D-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-nugget',
      tenantId,
      categoryId: 'cat-rtl-frozen',
      sku: 'MKT-FRZ-500',
      barcodeQr: '8994171100516',
      name: 'Kanzler Crispy Chicken Nugget 450 gram',
      productType: 'Nugget, Sosis & Bakso Beku',
      brand: 'Kanzler',
      sizeLabel: '500 gram',
      description: 'Chicken nugget crispy bubble crumb disimpan di freezer -18°C.',
      itemType: 'RETAIL_GOODS',
      unit: 'pack',
      sellingPrice: '48500.0000',
      costPriceAvg: '39200.0000',
      stockQty: '120.0000',
      minStockAlert: '8.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'FRZ-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-eskrim',
      tenantId,
      categoryId: 'cat-rtl-frozen',
      sku: 'MKT-ICE-90',
      barcodeQr: '8999999056711',
      name: "Es Krim Wall's Magnum Classic 80 ml",
      productType: 'Es Krim Stick / Cup / Tub',
      brand: "Wall's",
      sizeLabel: '80 ml',
      description: 'Es krim vanila berlapis cokelat Belgia.',
      itemType: 'RETAIL_GOODS',
      unit: 'pcs',
      sellingPrice: '17500.0000',
      costPriceAvg: '13200.0000',
      stockQty: '150.0000',
      minStockAlert: '12.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'FRZ-02' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-sabun',
      tenantId,
      categoryId: 'cat-rtl-tubuh',
      sku: 'MKT-SBN-400',
      barcodeQr: '8999999502348',
      name: 'Sabun Mandi Cair Lifebuoy Total 10 Refill 400 ml',
      productType: 'Sabun Mandi',
      brand: 'Lifebuoy',
      sizeLabel: '400 ml',
      description: 'Sabun mandi cair antibakteri kemasan pouch isi ulang.',
      itemType: 'RETAIL_GOODS',
      unit: 'pouch',
      sellingPrice: '23500.0000',
      costPriceAvg: '18400.0000',
      stockQty: '120.0000',
      minStockAlert: '10.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'E-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-skincare',
      tenantId,
      categoryId: 'cat-rtl-skincare',
      sku: 'MKT-SKN-100',
      barcodeQr: '8993137701259',
      name: 'Facial Wash Kahf Oil & Acne Care 100 ml',
      productType: 'Facial Wash & Pembersih Wajah',
      brand: 'Kahf',
      sizeLabel: '100 ml',
      description: 'Sabun cuci muka harian untuk kulit berminyak dan berjerawat.',
      itemType: 'RETAIL_GOODS',
      unit: 'tube',
      sellingPrice: '42900.0000',
      costPriceAvg: '33500.0000',
      stockQty: '90.0000',
      minStockAlert: '6.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'E-04' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-rinso',
      tenantId,
      categoryId: 'cat-rtl-rumah',
      sku: 'MKT-DTR-700',
      barcodeQr: '8999999531126',
      name: 'Deterjen Cair Rinso Molto Perfume Essence 700 ml',
      productType: 'Deterjen & Pelembut Pakaian',
      brand: 'Rinso',
      sizeLabel: '700 ml',
      description: 'Deterjen cair konsentrat wangi tahan lama untuk mesin & tangan.',
      itemType: 'RETAIL_GOODS',
      unit: 'pouch',
      sellingPrice: '26900.0000',
      costPriceAvg: '21200.0000',
      stockQty: '130.0000',
      minStockAlert: '10.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'F-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-popok',
      tenantId,
      categoryId: 'cat-rtl-bayi',
      sku: 'MKT-PPK-M34',
      barcodeQr: '8993189270123',
      name: 'Popok Bayi MamyPoko Pants X-tra Kering M34',
      productType: 'Popok & Tisu Basah Bayi',
      brand: 'MamyPoko',
      sizeLabel: 'M (Isi 34)',
      description: 'Popok celana daya serap hingga 10 jam.',
      itemType: 'RETAIL_GOODS',
      unit: 'pack',
      sellingPrice: '59900.0000',
      costPriceAvg: '49500.0000',
      stockQty: '85.0000',
      minStockAlert: '6.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'G-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-sidu',
      tenantId,
      categoryId: 'cat-rtl-atk',
      sku: 'MKT-HVS-A4',
      barcodeQr: '8991389210017',
      name: 'Kertas HVS A4 Sinar Dunia (SiDU) 70 gsm',
      productType: 'A4',
      brand: 'Sinar Dunia (SiDU)',
      sizeLabel: '70 gsm',
      description: 'Kertas HVS A4 putih cerah isi 500 lembar (1 rim).',
      itemType: 'RETAIL_GOODS',
      unit: 'rim',
      sellingPrice: '56000.0000',
      costPriceAvg: '46500.0000',
      stockQty: '95.0000',
      minStockAlert: '8.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'H-01' },
      createdAt: now,
    },
    {
      id: 'prod-rtl-lampu',
      tenantId,
      categoryId: 'cat-rtl-elc',
      sku: 'MKT-LED-12W',
      barcodeQr: '8718696581018',
      name: 'Lampu LED Philips MyCare 12 Watt Putih',
      productType: 'Baterai & Lampu LED',
      brand: 'Philips LED',
      sizeLabel: '12 Watt',
      description: 'Lampu LED hemat energi cahaya putih sejuk untuk rumah tangga.',
      itemType: 'RETAIL_GOODS',
      unit: 'pcs',
      sellingPrice: '46000.0000',
      costPriceAvg: '34500.0000',
      stockQty: '180.0000',
      minStockAlert: '10.0000',
      isLuxuryGoods: false,
      isTaxExempt: false,
      isAvailable: true,
      customAttributes: { rak_lorong: 'I-01' },
      createdAt: now,
    },
  ];

  const openingAssets: FixedAsset[] = [
    {
      id: 'fa-rtl-1',
      tenantId,
      assetCode: 'FA-MKT-001',
      name: 'Chiller Showcase 3 Pintu, Freezer Es Krim & Rak Gondola',
      acquisitionDate: '2026-03-01',
      acquisitionCost: '42000000.0000',
      salvageValue: '4000000.0000',
      usefulLifeMonths: 60,
      depreciationMethod: 'STRAIGHT_LINE',
      accumulatedDepreciation: '5066666.0000',
      assetAccountId: accounts.find((a) => a.code === '1201')!.id,
      accumDeprAccountId: accounts.find((a) => a.code === '1202')!.id,
      deprExpenseAccountId: accounts.find((a) => a.code === '6106')!.id,
      status: 'ACTIVE',
    },
  ];

  const openingInventory1105 = computePhysicalInventoryValuation(initialProducts);
  const openingJe = buildReconciledOpeningJournal({
    id: `je-open-${tenantId}`,
    tenantId,
    accounts,
    entryDate: dateCtx.openingDate,
    description: 'Saldo Awal Kas, Bank, Persediaan Barang & Perlengkapan Minimarket Sentosa',
    openingKas: '15000000.0000',
    openingBank: '65000000.0000',
    openingInventory1105,
    fixedAssets: openingAssets,
  });

  // Strict requirement from taxonomy-hierarchy.test.ts: TOKO_RETAIL orders MUST ONLY use CASH or QRIS_DYNAMIC
  const salesRes = runTimestampedCheckoutChain({
    tenant,
    initialProducts,
    recipes: [],
    accounts,
    journalSeqStart: 2,
    dateCtx,
    orderNumberPrefix: 'MKT',
    specs: [
      {
        daysAgo: 12,
        hour: 9,
        minute: 20,
        cart: [
          { productId: 'prod-rtl-beras', qty: 25 },
          { productId: 'prod-rtl-minyak', qty: 30 },
          { productId: 'prod-rtl-popok', qty: 18 },
          { productId: 'prod-rtl-lampu', qty: 24 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: 'Ibu Rina Kusuma',
      },
      {
        daysAgo: 11,
        hour: 15,
        minute: 40,
        cart: [
          { productId: 'prod-rtl-nugget', qty: 28 },
          { productId: 'prod-rtl-eskrim', qty: 40 },
          { productId: 'prod-rtl-skincare', qty: 22 },
          { productId: 'prod-rtl-sidu', qty: 24 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: 'Karyawan Komplek Buah Batu',
      },
      {
        daysAgo: 10,
        hour: 11,
        minute: 10,
        cart: [
          { productId: 'prod-rtl-indomie', qty: 200 },
          { productId: 'prod-rtl-aqua', qty: 160 },
          { productId: 'prod-rtl-snack', qty: 60 },
          { productId: 'prod-rtl-uht', qty: 36 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: 'Bapak Hendra',
      },
      {
        daysAgo: 9,
        hour: 13,
        minute: 15,
        cart: [
          { productId: 'prod-rtl-lampu', qty: 28 },
          { productId: 'prod-rtl-sabun', qty: 30 },
          { productId: 'prod-rtl-rinso', qty: 30 },
          { productId: 'prod-rtl-popok', qty: 18 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: 'Ibu Dewi Lestari',
      },
      {
        daysAgo: 8,
        hour: 14,
        minute: 30,
        cart: [
          { productId: 'prod-rtl-nugget', qty: 26 },
          { productId: 'prod-rtl-eskrim', qty: 40 },
          { productId: 'prod-rtl-skincare', qty: 22 },
          { productId: 'prod-rtl-sabun', qty: 28 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: 'Pengurus Koperasi Komplek Buah Batu',
      },
      {
        daysAgo: 6,
        hour: 18,
        minute: 5,
        cart: [
          { productId: 'prod-rtl-nugget', qty: 22 },
          { productId: 'prod-rtl-eskrim', qty: 32 },
          { productId: 'prod-rtl-uht', qty: 30 },
          { productId: 'prod-rtl-rinso', qty: 30 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: 'Ibu Rina Kusuma',
      },
      {
        daysAgo: 5,
        hour: 10,
        minute: 45,
        cart: [
          { productId: 'prod-rtl-beras', qty: 22 },
          { productId: 'prod-rtl-minyak', qty: 28 },
          { productId: 'prod-rtl-lampu', qty: 24 },
          { productId: 'prod-rtl-sidu', qty: 20 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: 'Pengurus Masjid Al-Ikhlas',
      },
      {
        daysAgo: 4,
        hour: 11,
        minute: 35,
        cart: [
          { productId: 'prod-rtl-sidu', qty: 32 },
          { productId: 'prod-rtl-lampu', qty: 28 },
          { productId: 'prod-rtl-sabun', qty: 24 },
          { productId: 'prod-rtl-aqua', qty: 120 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: 'Kantor Notaris Buah Batu',
      },
      {
        daysAgo: 3,
        hour: 13,
        minute: 25,
        cart: [
          { productId: 'prod-rtl-beras', qty: 18 },
          { productId: 'prod-rtl-minyak', qty: 24 },
          { productId: 'prod-rtl-popok', qty: 16 },
          { productId: 'prod-rtl-snack', qty: 45 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: 'Bapak Hendra',
      },
      {
        daysAgo: 2,
        hour: 16,
        minute: 45,
        cart: [
          { productId: 'prod-rtl-beras', qty: 16 },
          { productId: 'prod-rtl-rinso', qty: 26 },
          { productId: 'prod-rtl-skincare', qty: 20 },
          { productId: 'prod-rtl-lampu', qty: 18 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'QRIS_DYNAMIC',
        customerName: 'Mas Dimas',
      },
      {
        daysAgo: 0,
        hour: 10,
        minute: 15,
        cart: [
          { productId: 'prod-rtl-indomie', qty: 120 },
          { productId: 'prod-rtl-aqua', qty: 80 },
          { productId: 'prod-rtl-nugget', qty: 16 },
          { productId: 'prod-rtl-eskrim', qty: 24 },
        ],
        orderSource: 'POS_CASHIER',
        paymentMethod: 'CASH',
        customerName: 'Ibu Rina Kusuma',
      },
    ],
  });

  const expensesRes = buildDemoExpensesBatch({
    tenantId,
    accounts,
    journalSeqStart: salesRes.nextJournalSeq,
    dateCtx,
    specs: [
      {
        id: 'exp-rtl-1',
        daysAgo: 10,
        expenseAccountCode: '6102',
        paymentAccountCode: '1102',
        description: 'Tagihan Listrik Chiller Showcase, Freezer & AC Toko',
        amount: '1250000.0000',
      },
      {
        id: 'exp-rtl-2',
        daysAgo: 5,
        expenseAccountCode: '6101',
        paymentAccountCode: '1102',
        description: 'Gaji Kasir Shift & Staff Gudang Minimarket (Tahap Tengah Bulan)',
        amount: '3200000.0000',
      },
      {
        id: 'exp-rtl-3',
        daysAgo: 2,
        expenseAccountCode: '6103',
        paymentAccountCode: '1101',
        description: 'Kantong Belanja Ramah Lingkungan, Kertas Thermal & Kebersihan',
        amount: '380000.0000',
      },
    ],
  });

  const deprRes = applyDemoDepreciation({
    tenantId,
    assets: openingAssets,
    accounts,
    entryDate: dateCtx.todayDate,
    journalSeqStart: expensesRes.nextJournalSeq,
  });

  const journalEntries = [openingJe, ...salesRes.journalEntries, ...expensesRes.journalEntries];
  if (deprRes.journalEntry) journalEntries.push(deprRes.journalEntry);

  const orders = salesRes.orders.map((o) => ({ ...o, branchId: branches[0].id }));
  const branchStocks = distributeStockAcrossBranches({
    tenantId,
    branches,
    products: salesRes.updatedProducts,
    ratios: [0.6, 0.4],
    now,
  });

  const crmCustomers = syncCrmCustomersWithOrders(
    [
      {
        id: 'crm-rtl-1',
        tenantId,
        name: 'Ibu Rina Kusuma (Member Minimarket)',
        phoneWa: '0813-5500-7711',
        totalSpend: '0.0000',
        loyaltyPoints: 345,
        receivableBalance: '0.0000',
        notes: 'Belanja bulanan sembako & frozen food',
        createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
      },
      {
        id: 'crm-rtl-2',
        tenantId,
        name: 'Bapak Hendra',
        phoneWa: '0812-8800-4455',
        totalSpend: '0.0000',
        loyaltyPoints: 45,
        receivableBalance: '0.0000',
        notes: 'Belanja grosir mie instan & minuman dus',
        createdAt: dateCtx.openingDate + 'T08:00:00.000Z',
      },
    ],
    orders
  );

  const workspace: TenantWorkspaceData = {
    tenant,
    accounts,
    categories,
    taxonomy: buildHierarchicalTaxonomyFromPresets('TOKO_RETAIL', categories),
    products: salesRes.updatedProducts,
    recipes: [],
    inventoryMovements: salesRes.inventoryMovements,
    purchaseOrders: [],
    tables: [],
    orders,
    expenses: expensesRes.expenses,
    fixedAssets: deprRes.updatedAssets,
    customFields: [
      {
        id: 'cf-rtl-1',
        tenantId,
        targetEntity: 'products',
        fieldKey: 'rak_lorong',
        fieldLabel: 'Kode Rak / Lorong',
        fieldType: 'TEXT',
        options: [],
        isRequired: false,
      },
    ],
    journalEntries,
    branches,
    branchStocks,
    stockTransfers: [],
    suppliers: [
      {
        id: 'sup-rtl-1',
        tenantId,
        name: 'PT Indomarco Adi Prima (Distributor FMCG)',
        phone: '022-7788-9900',
        address: 'Kawasan Industri Gedebage, Bandung',
        defaultTermDays: 14,
        createdAt: now,
      },
      {
        id: 'sup-rtl-2',
        tenantId,
        name: 'CV Sentra Frozen & Dairy Nusantara',
        phone: '022-6611-4422',
        address: 'Jl. Soekarno Hatta, Bandung',
        defaultTermDays: 7,
        createdAt: now,
      },
    ],
    stockOpnameSessions: [],
    boardingRooms: [],
    boardingTenants: [],
    boardingInvoices: [],
    agroBatches: [],
    cashierShifts: [],
    auditLogs: [],
    promotions: [
      {
        id: 'promo-rtl-1',
        tenantId,
        name: 'Promo Belanja Mingguan Diskon Rp10.000 (Min Rp150rb)',
        promoType: 'FIXED',
        discountValue: '10000.0000',
        minPurchase: '150000.0000',
        isActive: true,
        createdAt: now,
      },
    ],
    priceTiers: [
      {
        id: 'pt-rtl-1',
        tenantId,
        productId: 'prod-rtl-indomie',
        minQty: '40.0000',
        tierPrice: '3050.0000',
        label: 'Grosir 1 Karton (40 pcs)',
      },
      {
        id: 'pt-rtl-2',
        tenantId,
        productId: 'prod-rtl-aqua',
        minQty: '24.0000',
        tierPrice: '3800.0000',
        label: 'Grosir 1 Dus (24 botol)',
      },
    ],
    crmCustomers,
  };

  const customer: ManagedCustomerAccount = {
    id: customerId,
    fullName: 'Budi Santoso (Demo Toko Retail)',
    email: 'demo.retail@kasirakun.id',
    passwordDemo: 'Demo2026!',
    phone: '0813-2200-8811',
    role: 'OWNER',
    status: 'ACTIVE',
    billingCycle: 'MONTHLY',
    activeModules: ['POS_BASIC', 'ACCOUNTING_FULL', 'TAX_CORETAX', 'MULTI_BRANCH'],
    subscriptionPlan: 'PRO',
    activeAddOns: ['ADDON_EXTRA_BRANCH'],
    monthlyRecurringRevenue: '269000.0000',
    maxTenantsAllowed: 5,
    tenantIds: [tenantId],
    primaryTenantId: tenantId,
    accountScope: 'DEMO',
    isDemoAccount: true,
    demoVertical: 'TOKO_RETAIL',
    onboardingCompleted: true,
    lastInvoiceNumber: 'SUB-20261101-6008',
    lastPaidAt: '2026-11-01T08:00:00.000Z',
    validUntil: '2026-12-01T08:00:00.000Z',
    adminNotes: 'Demo Minimarket & Retail Sentosa: 2 lokasi (toko + gudang), barcode EAN-13, sembako hingga frozen food & skincare, harga grosir karton, dan QRIS Dinamis DOKU.',
    createdAt: '2026-10-01T08:00:00.000Z',
  };

  return { customer, workspace };
}

