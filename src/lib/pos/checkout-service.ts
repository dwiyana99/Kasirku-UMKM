/**
 * KasirAkun UMKM — POS Checkout, Perpetual COGS (Moving Average + BOM Recipe) & ESC/POS Thermal Receipt Service
 */

import Decimal from 'decimal.js';
import type {
  Account,
  InventoryMovement,
  JournalEntry,
  Order,
  OrderItem,
  OrderSource,
  Payment,
  PaymentMethod,
  Product,
  ProductRecipe,
  RegionalTaxRule,
  SalesChannelType,
  SelectedOrderModifier,
  Tenant,
} from '../../types/domain.ts';
import { calculateOrderTax } from '../tax/indonesia-tax-engine.ts';
import { createSaleJournalEntries } from '../accounting/journal-engine.ts';
import { getEffectiveReceiptDesign, getEscPosDividerChar } from './receipt-design.ts';
import { calculateChannelMdr } from './payment-verifier.ts';
import { applyStockDeltaToSplit } from '../inventory/warehouse-fmi-engine.ts';
import { deductProductVariantStock } from '../catalog/variant-matrix-engine.ts';
import { formatModifierSummary } from './modifier-engine.ts';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface CartLineInput {
  productId: string;
  qty: number;
  notes?: string;
  /** Optional unit price per sold unit (used for multi-unit pack pricing or wholesale price tiers) */
  unitPriceOverride?: string;
  /** How many base inventory units are deducted per 1 sold unit (default 1; e.g., 40 for 1 dus = 40 pcs) */
  packMultiplier?: number;
  /** Display unit label when selling in secondary/pack unit (e.g., 'dus', 'karung', 'pak') */
  displayUnit?: string;
  /** Selected variant ID & label when selling a Product with variantMatrix */
  variantId?: string;
  variantName?: string;
  /** Selected F&B modifiers (cup size, ice, sugar, spicy level, add-ons) */
  selectedModifiers?: SelectedOrderModifier[];
}

export interface CheckoutInput {
  tenant: Tenant;
  products: Product[];
  recipes: ProductRecipe[];
  accounts: Account[];
  cart: CartLineInput[];
  orderSource: OrderSource;
  paymentMethod: PaymentMethod;
  customerName: string;
  tableId?: string | null;
  tableNumber?: string;
  discountAmount?: string;
  gatewayRefId?: string | null;
  stylistName?: string;
  stylistCommissionRate?: string;
  customAttributes?: Record<string, string | number | boolean>;
  markPaidImmediately?: boolean;
  journalSeqStart: number;
  regionalTaxRegistry?: RegionalTaxRule[];
  /** Optional deterministic timestamp for historical/demo order creation (keeps order, payment, movements, and journals on the same date) */
  createdAtIso?: string;
  /** Optional explicit order number override */
  orderNumberOverride?: string;
  /** Optional cashier email attribution */
  cashierEmail?: string;
  /** Optional inventory account code credited by COGS (default 1105; 1110 for Agro harvest sales) */
  cogsInventoryAccountCode?: '1105' | '1110';
  /** Required when paymentMethod === 'SPLIT_CASH_QRIS': exact Tunai + QRIS Instan breakdown */
  splitPayment?: {
    cashAmount: string;
    qrisAmount?: string;
  };
  /** Optional payment verification note (e.g. EDC approval code / Bank transfer ref) */
  paymentNote?: string;
  /** Optional sales channel for omnichannel / marketplace tracking */
  salesChannel?: SalesChannelType;
  /** Optional marketplace / platform commission deducted (NUMERIC 19,4) */
  channelCommissionFee?: string;
  /** Optional loyalty points redeemed & earned attribution */
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountAmount?: string;
  loyaltyPointsEarned?: number;
}

export interface SplitCashQrisCalculation {
  isValid: boolean;
  reason?: string;
  grandTotal: string;
  cashAmount: string;
  qrisAmount: string;
}

/**
 * Pure Decimal.js split calculator for Tunai + QRIS Instan dalam 1 struk.
 */
export function calculateSplitCashQris(
  grandTotalInput: string | number | Decimal,
  cashAmountInput: string | number | Decimal
): SplitCashQrisCalculation {
  const grandTotal =
    grandTotalInput instanceof Decimal
      ? grandTotalInput.toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      : new Decimal(String(grandTotalInput || '0').replace(/[^\d.-]/g, '') || '0').toDecimalPlaces(
          0,
          Decimal.ROUND_HALF_UP
        );

  const cleanedCash = String(cashAmountInput ?? '').replace(/[^\d.-]/g, '').trim();
  let cashDec = new Decimal(0);
  if (cleanedCash && cleanedCash !== '-' && cleanedCash !== '.') {
    try {
      cashDec = new Decimal(cleanedCash).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    } catch {
      cashDec = new Decimal(0);
    }
  }

  if (grandTotal.lte(0)) {
    return {
      isValid: false,
      reason: 'Total belanja harus lebih dari Rp0.',
      grandTotal: '0.0000',
      cashAmount: '0.0000',
      qrisAmount: '0.0000',
    };
  }

  if (cashDec.lte(0)) {
    return {
      isValid: false,
      reason: 'Masukkan nominal tunai lebih dari Rp0.',
      grandTotal: grandTotal.toFixed(4),
      cashAmount: '0.0000',
      qrisAmount: grandTotal.toFixed(4),
    };
  }

  if (cashDec.gte(grandTotal)) {
    return {
      isValid: false,
      reason: 'Nominal tunai sudah mencukupi total belanja. Gunakan Bayar Tunai saja.',
      grandTotal: grandTotal.toFixed(4),
      cashAmount: cashDec.toFixed(4),
      qrisAmount: '0.0000',
    };
  }

  const qrisDec = grandTotal.minus(cashDec);
  return {
    isValid: true,
    grandTotal: grandTotal.toFixed(4),
    cashAmount: cashDec.toFixed(4),
    qrisAmount: qrisDec.toFixed(4),
  };
}

export interface CheckoutResult {
  order: Order;
  payment: Payment | null;
  updatedProducts: Product[];
  newInventoryMovements: InventoryMovement[];
  newJournalEntries: JournalEntry[];
}

export function formatRupiah(value: string | number | Decimal): string {
  const dec = value instanceof Decimal ? value : new Decimal(value || '0');
  const isNeg = dec.lt(0);
  const absInt = dec.abs().toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  const formatted = new Intl.NumberFormat('id-ID').format(absInt);
  return isNeg ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function computeMenuItemRecipeCogs(
  menuProductId: string,
  recipes: ProductRecipe[],
  products: Product[]
): Decimal {
  const menuRecipes = recipes.filter((r) => r.menuProductId === menuProductId);
  if (!menuRecipes.length) {
    const product = products.find((p) => p.id === menuProductId);
    return new Decimal(product?.costPriceAvg || '0');
  }
  return menuRecipes.reduce((sum, r) => {
    const ing = products.find((p) => p.id === r.ingredientProductId);
    const ingCost = new Decimal(ing?.costPriceAvg || '0');
    return sum.plus(ingCost.times(new Decimal(r.quantityRequired)));
  }, new Decimal(0));
}

export function processOrderCheckout(input: CheckoutInput): CheckoutResult {
  if (!input.cart.length) {
    throw new Error('Keranjang belanja tidak boleh kosong.');
  }

  const nowIso = input.createdAtIso ?? new Date().toISOString();
  const dateStamp = nowIso.slice(0, 10).replace(/-/g, '');
  const orderId = input.orderNumberOverride
    ? `ord-${input.tenant.id}-${input.orderNumberOverride.toLowerCase()}`
    : `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const orderNumber =
    input.orderNumberOverride ??
    `INV-${dateStamp}-${String(Math.floor(1000 + Math.random() * 9000))}`;

  const productMap = new Map<string, Product>(input.products.map((p) => [p.id, { ...p }]));
  const orderItems: OrderItem[] = [];
  const newMovements: InventoryMovement[] = [];
  const taxItemsInput: Array<{
    lineSubtotal: string;
    isLuxuryGoods: boolean;
    isTaxExempt: boolean;
  }> = [];

  let subtotal = new Decimal(0);
  let totalCogs = new Decimal(0);

  for (const cartLine of input.cart) {
    const prod = productMap.get(cartLine.productId);
    if (!prod) {
      throw new Error(`Produk dengan ID ${cartLine.productId} tidak ditemukan.`);
    }
    const qtyDec = new Decimal(cartLine.qty);
    if (qtyDec.lte(0)) {
      throw new Error(`Kuantitas untuk ${prod.name} harus lebih dari 0.`);
    }

    const rawMultiplier =
      typeof cartLine.packMultiplier === 'number' &&
      Number.isFinite(cartLine.packMultiplier) &&
      cartLine.packMultiplier > 1
        ? cartLine.packMultiplier
        : 1;
    const multiplierDec = new Decimal(rawMultiplier);
    const baseQtyDec = qtyDec.times(multiplierDec);

    const unitPrice =
      cartLine.unitPriceOverride !== undefined && cartLine.unitPriceOverride !== ''
        ? new Decimal(cartLine.unitPriceOverride)
        : new Decimal(prod.sellingPrice).times(multiplierDec);
    const lineSub = unitPrice.times(qtyDec);
    subtotal = subtotal.plus(lineSub);

    let unitCogs = new Decimal(prod.costPriceAvg || '0').times(multiplierDec);

    const matchedVariant =
      cartLine.variantId && prod.variantMatrix?.length
        ? prod.variantMatrix.find((v) => v.id === cartLine.variantId)
        : undefined;

    if (matchedVariant?.costPriceAvg && new Decimal(matchedVariant.costPriceAvg).gt(0)) {
      unitCogs = new Decimal(matchedVariant.costPriceAvg).times(multiplierDec);
    }

    // Perpetual COGS & Stock Deduction (always deducted in base inventory unit)
    if (prod.itemType === 'MENU_ITEM') {
      const menuRecipes = input.recipes.filter((r) => r.menuProductId === prod.id);
      if (menuRecipes.length > 0) {
        const baseMenuCogs = computeMenuItemRecipeCogs(prod.id, input.recipes, input.products);
        unitCogs = baseMenuCogs.times(multiplierDec);
        for (const rec of menuRecipes) {
          const ing = productMap.get(rec.ingredientProductId);
          if (ing) {
            const qtyUsed = new Decimal(rec.quantityRequired).times(baseQtyDec);
            const nextSplit = applyStockDeltaToSplit({
              product: ing,
              delta: qtyUsed.negated().toFixed(4),
            });
            ing.stockQty = nextSplit.stockQty;
            ing.warehouseQty = nextSplit.warehouseQty;
            ing.shelfQty = nextSplit.shelfQty;
            newMovements.push({
              id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              tenantId: input.tenant.id,
              productId: ing.id,
              movementType: 'OUT_RECIPE',
              qtyChange: qtyUsed.negated().toFixed(4),
              unitCost: ing.costPriceAvg,
              referenceId: orderId,
              createdAt: nowIso,
            });
          }
        }
      }
    } else if (prod.itemType === 'RETAIL_GOODS') {
      if (matchedVariant && prod.variantMatrix?.length) {
        const varResult = deductProductVariantStock(prod, matchedVariant.id, baseQtyDec.toFixed(4));
        prod.variantMatrix = varResult.updatedVariants;
        prod.stockQty = varResult.updatedParentStock;
        prod.shelfQty = varResult.updatedParentStock;
        prod.warehouseQty = '0.0000';
      } else {
        const nextSplit = applyStockDeltaToSplit({
          product: prod,
          delta: baseQtyDec.negated().toFixed(4),
        });
        prod.stockQty = nextSplit.stockQty;
        prod.warehouseQty = nextSplit.warehouseQty;
        prod.shelfQty = nextSplit.shelfQty;
      }
      newMovements.push({
        id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId: input.tenant.id,
        productId: prod.id,
        movementType: 'OUT_SALE',
        qtyChange: baseQtyDec.negated().toFixed(4),
        unitCost: unitCogs.div(multiplierDec).toFixed(4),
        referenceId: orderId,
        ...(matchedVariant ? { variantId: matchedVariant.id, variantName: matchedVariant.name } : {}),
        createdAt: nowIso,
      });
    } else {
      // SERVICE_FREELANCE: no inventory deduction, zero inventory COGS
      unitCogs = new Decimal(0);
    }

    // Automatic BOM Stock & COGS Deduction for Selected Menu Modifiers / Toppings
    if (cartLine.selectedModifiers && cartLine.selectedModifiers.length > 0) {
      for (const selMod of cartLine.selectedModifiers) {
        let linkedIngId = selMod.ingredientProductId ?? null;
        let linkedIngQty = selMod.ingredientQty ?? null;
        if ((!linkedIngId || !linkedIngQty) && prod.modifierGroups?.length) {
          const grp = prod.modifierGroups.find((g) => g.id === selMod.groupId);
          const opt = grp?.options.find((o) => o.id === selMod.optionId);
          if (opt?.ingredientProductId && opt?.ingredientQty) {
            linkedIngId = opt.ingredientProductId;
            linkedIngQty = opt.ingredientQty;
          }
        }
        if (linkedIngId && linkedIngQty) {
          const perUnitIngQty = new Decimal(linkedIngQty || '0');
          const ingProd = productMap.get(linkedIngId);
          if (ingProd && perUnitIngQty.gt(0)) {
            const totalIngUsed = perUnitIngQty.times(qtyDec);
            const nextSplit = applyStockDeltaToSplit({
              product: ingProd,
              delta: totalIngUsed.negated().toFixed(4),
            });
            ingProd.stockQty = nextSplit.stockQty;
            ingProd.warehouseQty = nextSplit.warehouseQty;
            ingProd.shelfQty = nextSplit.shelfQty;

            const ingCostPerUnit = new Decimal(ingProd.costPriceAvg || '0');
            unitCogs = unitCogs.plus(ingCostPerUnit.times(perUnitIngQty));

            newMovements.push({
              id: `mov-mod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              tenantId: input.tenant.id,
              productId: ingProd.id,
              movementType: 'OUT_RECIPE',
              qtyChange: totalIngUsed.negated().toFixed(4),
              unitCost: ingProd.costPriceAvg,
              referenceId: orderId,
              notes: `Modifier ${selMod.groupName}: ${selMod.optionLabel} (${prod.name})`,
              createdAt: nowIso,
            });
          }
        }
      }
    }

    totalCogs = totalCogs.plus(unitCogs.times(qtyDec));

    const variantLabel = cartLine.variantName || matchedVariant?.name;
    const variantSuffix = variantLabel ? ` (${variantLabel})` : '';
    const packSuffix =
      multiplierDec.gt(1) && cartLine.displayUnit
        ? ` (${cartLine.displayUnit} isi ${multiplierDec.toFixed(0)} ${prod.unit})`
        : '';

    orderItems.push({
      id: `oi-${orderId}-${orderItems.length + 1}`,
      orderId,
      productId: prod.id,
      itemNameSnapshot: `${prod.name}${variantSuffix}${packSuffix}`,
      qty: qtyDec.toFixed(4),
      unitPrice: unitPrice.toFixed(4),
      unitCogs: unitCogs.toFixed(4),
      ...(matchedVariant || cartLine.variantId
        ? { variantId: cartLine.variantId ?? matchedVariant?.id, variantName: variantLabel }
        : {}),
      ...(cartLine.selectedModifiers && cartLine.selectedModifiers.length > 0
        ? { selectedModifiers: cartLine.selectedModifiers }
        : {}),
      notes: cartLine.notes,
    });

    taxItemsInput.push({
      lineSubtotal: lineSub.toFixed(4),
      isLuxuryGoods: prod.isLuxuryGoods,
      isTaxExempt: prod.isTaxExempt,
    });
  }

  const discountDec = Decimal.min(subtotal, new Decimal(input.discountAmount || '0'));
  const serviceRate = new Decimal(input.tenant.serviceChargeRate || '0');
  const serviceCharge = subtotal
    .minus(discountDec)
    .times(serviceRate)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

  const taxResult = calculateOrderTax({
    vertical: input.tenant.vertical,
    isPkp: input.tenant.isPkp,
    items: taxItemsInput,
    discountAmount: discountDec.toFixed(4),
    serviceCharge: serviceCharge.toFixed(4),
    regionalTax: input.tenant.settings.regionalTax,
    regionalTaxRegistry: input.regionalTaxRegistry,
  });

  const taxAmount = new Decimal(taxResult.taxAmount);
  const grandTotal = subtotal.minus(discountDec).plus(serviceCharge).plus(taxAmount);

  const isPayLater = input.paymentMethod === 'PAY_LATER';
  const markPaid = isPayLater ? false : (input.markPaidImmediately ?? true);
  const mdrCalc = calculateChannelMdr({
    paymentMethod: input.paymentMethod,
    grossAmount: grandTotal.toFixed(4),
    tenantQrisMdrRate: input.tenant.settings.qrisMdrRate,
  });
  const mdrFee = isPayLater ? new Decimal(0) : new Decimal(mdrCalc.mdrFee);

  const stylistCommissionRate = input.stylistCommissionRate
    ? new Decimal(input.stylistCommissionRate)
    : new Decimal(0);
  const stylistCommissionAmount =
    input.stylistName && stylistCommissionRate.gt(0)
      ? subtotal.minus(discountDec).times(stylistCommissionRate).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      : new Decimal(0);

  let splitCashPortion: string | undefined;
  let splitNonCashPortion: string | undefined;

  if (input.paymentMethod === 'SPLIT_CASH_QRIS') {
    const splitCalc = calculateSplitCashQris(grandTotal, input.splitPayment?.cashAmount ?? '0');
    if (!splitCalc.isValid) {
      throw new Error(splitCalc.reason || 'Nominal pembayaran campur tidak valid.');
    }
    if (input.splitPayment?.qrisAmount) {
      const providedQris = new Decimal(input.splitPayment.qrisAmount).toDecimalPlaces(
        0,
        Decimal.ROUND_HALF_UP
      );
      if (!providedQris.eq(new Decimal(splitCalc.qrisAmount))) {
        throw new Error('Jumlah Tunai + QRIS Instan harus sama persis dengan Total Bayar.');
      }
    }
    splitCashPortion = splitCalc.cashAmount;
    splitNonCashPortion = splitCalc.qrisAmount;
  }

  const payment: Payment | null =
    markPaid || isPayLater
      ? {
          id: `pay-${orderId}`,
          tenantId: input.tenant.id,
          orderId,
          paymentMethod: input.paymentMethod,
          amountPaid: isPayLater ? '0.0000' : grandTotal.toFixed(4),
          ...(splitCashPortion ? { cashPortion: splitCashPortion } : {}),
          ...(splitNonCashPortion ? { nonCashPortion: splitNonCashPortion } : {}),
          mdrFee: mdrFee.toFixed(4),
          gatewayRefId:
            input.gatewayRefId ??
            (input.paymentMethod !== 'CASH' && !isPayLater
              ? `${input.paymentMethod}-${Date.now()}`
              : null),
          ...(input.paymentNote?.trim() ? { paymentNote: input.paymentNote.trim() } : {}),
          paidAt: isPayLater ? null : nowIso,
        }
      : null;

  const channelCommissionDec = new Decimal(input.channelCommissionFee || '0');
  const safeChannelCommission = channelCommissionDec.gt(0)
    ? Decimal.min(grandTotal, channelCommissionDec).toFixed(4)
    : undefined;

  const order: Order = {
    id: orderId,
    tenantId: input.tenant.id,
    orderNumber,
    orderSource: input.orderSource,
    salesChannel:
      input.salesChannel ??
      (input.orderSource === 'QR_SELF_ORDER' ? 'QR_SELF_ORDER' : 'POS_STORE'),
    ...(safeChannelCommission ? { channelCommissionFee: safeChannelCommission } : {}),
    tableId: input.tableId ?? null,
    tableNumber: input.tableNumber,
    customerName: input.customerName.trim() || 'Pelanggan Umum',
    ...(input.loyaltyPointsRedeemed && input.loyaltyPointsRedeemed > 0
      ? {
          loyaltyPointsRedeemed: input.loyaltyPointsRedeemed,
          loyaltyDiscountAmount: new Decimal(input.loyaltyDiscountAmount || '0').toFixed(4),
        }
      : {}),
    ...(input.loyaltyPointsEarned && input.loyaltyPointsEarned > 0
      ? { loyaltyPointsEarned: input.loyaltyPointsEarned }
      : {}),
    subtotal: subtotal.toFixed(4),
    discountAmount: discountDec.toFixed(4),
    serviceCharge: serviceCharge.toFixed(4),
    taxType: taxResult.taxType,
    dppNilaiLain: taxResult.dppNilaiLain,
    taxAmount: taxAmount.toFixed(4),
    grandTotal: grandTotal.toFixed(4),
    totalCogs: totalCogs.toFixed(4),
    paymentStatus: isPayLater ? 'UNPAID' : markPaid ? 'PAID' : 'PENDING_QRIS',
    kitchenStatus:
      input.tenant.vertical === 'RESTORAN' || input.tenant.vertical === 'KEDAI_MAKAN'
        ? 'PENDING'
        : 'SERVED',
    isReceiptPrinted: false,
    cashierEmail: input.cashierEmail,
    stylistName: input.stylistName,
    stylistCommissionRate: input.stylistName ? stylistCommissionRate.toFixed(4) : undefined,
    stylistCommissionAmount: input.stylistName ? stylistCommissionAmount.toFixed(4) : undefined,
    items: orderItems,
    payment: payment ?? undefined,
    customAttributes: input.customAttributes ?? {},
    createdAt: nowIso,
  };

  const newJournalEntries =
    (markPaid || isPayLater) && payment
      ? createSaleJournalEntries({
          tenantId: input.tenant.id,
          order,
          payment,
          accounts: input.accounts,
          entrySeq: input.journalSeqStart,
          cogsInventoryAccountCode: input.cogsInventoryAccountCode,
        })
      : [];

  return {
    order,
    payment,
    updatedProducts: Array.from(productMap.values()),
    newInventoryMovements: newMovements,
    newJournalEntries,
  };
}

/**
 * Generates plain ESC/POS byte sequence (UTF-8 commands) for 58mm / 80mm Bluetooth thermal printers
 * Honors the tenant's customized ReceiptDesignConfig settings.
 */
export function buildEscPosReceiptCommands(order: Order, tenant: Tenant): Uint8Array {
  const ESC = 0x1b;
  const GS = 0x1d;
  const design = getEffectiveReceiptDesign(tenant);
  const lineWidth = tenant.settings.thermalPaperWidth === '58mm' ? 32 : 48;
  const sep = getEscPosDividerChar(design.dividerStyle).repeat(lineWidth) + '\n';

  const padRow = (left: string, right: string) => {
    const maxLeft = Math.max(4, lineWidth - right.length - 1);
    const trimmedLeft = left.length > maxLeft ? left.slice(0, maxLeft) : left;
    const spaces = Math.max(1, lineWidth - trimmedLeft.length - right.length);
    return `${trimmedLeft}${' '.repeat(spaces)}${right}\n`;
  };

  const lines: string[] = [`${tenant.name.toUpperCase()}\n`];
  if (design.headerTagline.trim()) {
    lines.push(`${design.headerTagline.trim()}\n`);
  }
  if (design.showAddress && tenant.address) {
    lines.push(`${tenant.address}\n`);
  }
  if (design.showNpwp && tenant.npwp16) {
    lines.push(`NPWP: ${tenant.npwp16}\n`);
  }
  lines.push(sep);
  lines.push(padRow(`No: ${order.orderNumber}`, order.createdAt.slice(11, 16)));
  if (design.showCustomerInfo) {
    lines.push(
      padRow(
        `Pelanggan: ${order.customerName}`,
        order.tableNumber ? `Meja ${order.tableNumber}` : 'Takeaway'
      )
    );
  }
  lines.push(sep);

  for (const item of order.items) {
    const qtyNum = Number(item.qty);
    const lineTot = new Decimal(item.qty).times(new Decimal(item.unitPrice));
    lines.push(`${item.itemNameSnapshot}\n`);
    if (item.selectedModifiers && item.selectedModifiers.length > 0) {
      lines.push(`  [${formatModifierSummary(item.selectedModifiers)}]\n`);
    }
    lines.push(padRow(`  ${qtyNum} x ${formatRupiah(item.unitPrice)}`, formatRupiah(lineTot)));
    if (design.showItemNotes && item.notes) {
      lines.push(`  Catatan: ${item.notes}\n`);
    }
  }

  lines.push(sep);
  lines.push(padRow('Subtotal', formatRupiah(order.subtotal)));
  if (design.showDiscountLine && new Decimal(order.discountAmount).gt(0)) {
    lines.push(padRow('Diskon', `-${formatRupiah(order.discountAmount)}`));
  }
  if (order.loyaltyPointsRedeemed && order.loyaltyPointsRedeemed > 0) {
    lines.push(
      padRow(
        `Tukar Poin (${order.loyaltyPointsRedeemed} pts)`,
        `-${formatRupiah(order.loyaltyDiscountAmount || '0')}`
      )
    );
  }
  if (order.loyaltyPointsEarned && order.loyaltyPointsEarned > 0) {
    lines.push(padRow('Bonus Poin Member', `+${order.loyaltyPointsEarned} pts`));
  }
  if (design.showServiceChargeLine && new Decimal(order.serviceCharge).gt(0)) {
    lines.push(padRow('Service Charge', formatRupiah(order.serviceCharge)));
  }
  if (design.showTaxLine && new Decimal(order.taxAmount).gt(0)) {
    if (order.taxType === 'PPN_11_12') {
      if (design.showDppDetailLine) {
        lines.push(padRow('DPP Nilai Lain (11/12)', formatRupiah(order.dppNilaiLain)));
      }
      lines.push(padRow('PPN 12% x DPP', formatRupiah(order.taxAmount)));
    } else if (order.taxType === 'PB1_RESTO_10') {
      lines.push(padRow('PB1 Restoran (10%)', formatRupiah(order.taxAmount)));
    } else {
      lines.push(padRow('PPN 12%', formatRupiah(order.taxAmount)));
    }
  }
  lines.push(sep);
  lines.push(padRow('TOTAL BAYAR', formatRupiah(order.grandTotal)));
  if (order.payment) {
    const methodLabel =
      order.payment.paymentMethod === 'CASH'
        ? 'Tunai'
        : order.payment.paymentMethod === 'QRIS_STATIC'
        ? 'QRIS Instan'
        : order.payment.paymentMethod === 'SPLIT_CASH_QRIS'
        ? 'Campur'
        : order.payment.paymentMethod === 'QRIS_DYNAMIC'
        ? 'QRIS Dinamis'
        : order.payment.paymentMethod === 'EDC_CARD'
        ? 'Kartu EDC'
        : order.payment.paymentMethod === 'BANK_TRANSFER'
        ? 'Transfer Bank'
        : order.payment.paymentMethod;
    lines.push(padRow(`Bayar (${methodLabel})`, formatRupiah(order.payment.amountPaid)));
    if (
      order.payment.paymentMethod === 'SPLIT_CASH_QRIS' &&
      order.payment.cashPortion &&
      order.payment.nonCashPortion
    ) {
      lines.push(padRow('  - Tunai', formatRupiah(order.payment.cashPortion)));
      lines.push(padRow('  - QRIS Instan', formatRupiah(order.payment.nonCashPortion)));
    }
  }
  lines.push(sep);
  if (design.showFeedbackQr && design.feedbackQrUrl.trim()) {
    lines.push(`${design.feedbackQrLabel || 'Nilai layanan kami:'}\n`);
    lines.push(`${design.feedbackQrUrl.trim()}\n`);
    lines.push(sep);
  }
  if (design.showFooter && tenant.receiptFooter) {
    lines.push(`${tenant.receiptFooter}\n`);
  }
  const waNum = (tenant.settings?.businessWhatsappNumber || '').trim();
  const waCustomNote = (design.whatsappFooterNote || '').trim();
  if (design.showWhatsappFooter !== false && (waNum || waCustomNote)) {
    if (waCustomNote) {
      lines.push(`${waCustomNote}\n`);
    }
    if (waNum) {
      lines.push(`WA Toko: ${waNum}\n`);
    }
  }
  if (design.showPoweredBy) {
    lines.push(`KasirAkun UMKM\n`);
  }
  lines.push('\n\n');

  const encoder = new TextEncoder();
  const bodyBytes = encoder.encode(lines.join(''));
  const initCmd = new Uint8Array([ESC, 0x40]); // Initialize printer
  const cutCmd = new Uint8Array([GS, 0x56, 0x41, 0x03]); // Partial cut

  const output = new Uint8Array(initCmd.length + bodyBytes.length + cutCmd.length);
  output.set(initCmd, 0);
  output.set(bodyBytes, initCmd.length);
  output.set(cutCmd, initCmd.length + bodyBytes.length);
  return output;
}
