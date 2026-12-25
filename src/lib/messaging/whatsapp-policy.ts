/**
 * Centralized WhatsApp Sending Policy & Cashier Kiosk Focus Helper.
 *
 * Business rules:
 * 1. If the owner has NOT filled in their business/owner WhatsApp number in Settings
 *    (`tenant.settings.businessWhatsappNumber`), ALL WhatsApp sending buttons (owner recap,
 *    customer receipt/order details, billing reminders) MUST be hidden so the UI stays clean
 *    and never confuses non-tech-savvy owners.
 * 2. When the owner WA number IS missing, the Dashboard Ringkasan displays a clear reminder
 *    with a 1-click link to Settings.
 * 3. When the owner WA number IS configured:
 *    - Without Fonnte Add-On (`hasFonnte === false`): sends directly via `https://wa.me/...`
 *      (for owner recap -> directly to owner's saved WA digits; for customer receipt -> to
 *      customer's WA digits via DirectWaCustomerModal).
 *    - With Fonnte Add-On (`hasFonnte === true`): unlocks automated Fonnte WhatsApp Gateway.
 */

import Decimal from 'decimal.js';
import type {
  AppSession,
  Order,
  Tenant,
  WhatsappChannelPreference,
} from '../../types/domain.ts';
import { formatRupiah } from '../pos/checkout-service.ts';
import { normalizeIndonesianWaDigits } from './whatsapp-direct.ts';

export type WhatsappSendChannel = 'HIDDEN' | 'WA_ME_DIRECT' | 'FONNTE';

export interface WhatsappPolicyState {
  hasOwnerWa: boolean;
  ownerWaDigits: string | null;
  hasFonnte: boolean;
  channel: WhatsappSendChannel;
  effectiveMode: 'HIDDEN' | WhatsappChannelPreference;
  preferredChannel: WhatsappChannelPreference;
  addOnRequiredForPreferred: boolean;
  masterRelayUnavailable: boolean;
  ownTokenMissing: boolean;
  channelLabel: string;
  canShowSendButtons: boolean;
  canSendOwnerRecap: boolean;
  canSendCustomerMessage: boolean;
  needsOwnerWaReminder: boolean;
}

export function evaluateWhatsappSendingPolicy(input: {
  businessWhatsappNumber?: string | null;
  hasFonnte: boolean;
  preferredChannel?: WhatsappChannelPreference | null;
  masterRelayEnabled?: boolean;
  hasOwnFonnteToken?: boolean;
}): WhatsappPolicyState {
  const ownerWaDigits = normalizeIndonesianWaDigits(input.businessWhatsappNumber);
  const hasOwnerWa = Boolean(ownerWaDigits);
  const preferred: WhatsappChannelPreference =
    input.preferredChannel ?? (input.hasFonnte ? 'FONNTE_MASTER' : 'WA_ME_DIRECT');
  const masterRelayEnabled = input.masterRelayEnabled ?? true;
  const hasOwnFonnteToken = input.hasOwnFonnteToken ?? true;

  if (!hasOwnerWa) {
    return {
      hasOwnerWa: false,
      ownerWaDigits: null,
      hasFonnte: input.hasFonnte,
      channel: 'HIDDEN',
      effectiveMode: 'HIDDEN',
      preferredChannel: preferred,
      addOnRequiredForPreferred: !input.hasFonnte && preferred !== 'WA_ME_DIRECT',
      masterRelayUnavailable: false,
      ownTokenMissing: false,
      channelLabel: 'Nomor WA Pemilik Belum Diisi',
      canShowSendButtons: false,
      canSendOwnerRecap: false,
      canSendCustomerMessage: false,
      needsOwnerWaReminder: true,
    };
  }

  // User explicitly chose free wa.me direct even if they own the Fonnte Add-On
  if (preferred === 'WA_ME_DIRECT') {
    return {
      hasOwnerWa: true,
      ownerWaDigits,
      hasFonnte: input.hasFonnte,
      channel: 'WA_ME_DIRECT',
      effectiveMode: 'WA_ME_DIRECT',
      preferredChannel: 'WA_ME_DIRECT',
      addOnRequiredForPreferred: false,
      masterRelayUnavailable: false,
      ownTokenMissing: false,
      channelLabel: 'WhatsApp Langsung (wa.me · Gratis)',
      canShowSendButtons: true,
      canSendOwnerRecap: true,
      canSendCustomerMessage: true,
      needsOwnerWaReminder: false,
    };
  }

  // User wants Fonnte (Master Relay or Own Token) — strictly requires ADDON_WA_FONNTE
  if (!input.hasFonnte) {
    return {
      hasOwnerWa: true,
      ownerWaDigits,
      hasFonnte: false,
      channel: 'WA_ME_DIRECT',
      effectiveMode: 'WA_ME_DIRECT',
      preferredChannel: preferred,
      addOnRequiredForPreferred: true,
      masterRelayUnavailable: false,
      ownTokenMissing: false,
      channelLabel: 'WhatsApp Langsung (wa.me · Butuh Add-On untuk Fonnte)',
      canShowSendButtons: true,
      canSendOwnerRecap: true,
      canSendCustomerMessage: true,
      needsOwnerWaReminder: false,
    };
  }

  if (preferred === 'FONNTE_OWN') {
    return {
      hasOwnerWa: true,
      ownerWaDigits,
      hasFonnte: true,
      channel: 'FONNTE',
      effectiveMode: 'FONNTE_OWN',
      preferredChannel: 'FONNTE_OWN',
      addOnRequiredForPreferred: false,
      masterRelayUnavailable: false,
      ownTokenMissing: !hasOwnFonnteToken,
      channelLabel: 'WA Fonnte Sendiri (Add-On Aktif)',
      canShowSendButtons: true,
      canSendOwnerRecap: true,
      canSendCustomerMessage: true,
      needsOwnerWaReminder: false,
    };
  }

  // Default Fonnte mode: FONNTE_MASTER (Shared Relay via Master Admin)
  return {
    hasOwnerWa: true,
    ownerWaDigits,
    hasFonnte: true,
    channel: 'FONNTE',
    effectiveMode: 'FONNTE_MASTER',
    preferredChannel: 'FONNTE_MASTER',
    addOnRequiredForPreferred: false,
    masterRelayUnavailable: !masterRelayEnabled,
    ownTokenMissing: false,
    channelLabel: 'Numpang WA Fonnte Master Admin',
    canShowSendButtons: true,
    canSendOwnerRecap: true,
    canSendCustomerMessage: true,
    needsOwnerWaReminder: false,
  };
}

/**
 * Formats outgoing message for Master Admin shared relay so customers always clearly
 * recognize which UMKM sent the transaction details.
 */
export function formatMasterRelayMessage(params: {
  message: string;
  tenantName: string;
  senderFooter?: string;
}): string {
  const trimmed = params.message.trim();
  const footerLabel = (params.senderFooter || 'via KasirAkun UMKM').trim();
  const attribution = `_${params.tenantName} (${footerLabel})_`;
  if (trimmed.includes(footerLabel)) return trimmed;
  return `${trimmed}\n\n${attribution}`;
}

export function buildOwnerRecapWaUrl(input: {
  businessWhatsappNumber?: string | null;
  message: string;
}): { ok: boolean; url: string | null; ownerDigits: string | null } {
  const ownerDigits = normalizeIndonesianWaDigits(input.businessWhatsappNumber);
  if (!ownerDigits) {
    return { ok: false, url: null, ownerDigits: null };
  }
  const encoded = encodeURIComponent(input.message.trim());
  return {
    ok: true,
    ownerDigits,
    url: `https://wa.me/${ownerDigits}?text=${encoded}`,
  };
}

export function formatPaymentMethodIndonesian(method: string): string {
  switch (method) {
    case 'CASH':
      return 'Tunai';
    case 'QRIS_STATIC':
      return 'QRIS Instan';
    case 'SPLIT_CASH_QRIS':
      return 'Campur (Tunai + QRIS Instan)';
    case 'QRIS_DYNAMIC':
      return 'QRIS';
    case 'EWALLET_GOPAY':
      return 'GoPay';
    case 'EWALLET_DANA':
      return 'DANA';
    case 'EWALLET_OVO':
      return 'OVO';
    case 'EWALLET_SHOPEEPAY':
      return 'ShopeePay';
    case 'VIRTUAL_ACCOUNT':
      return 'Virtual Account';
    case 'BANK_TRANSFER':
      return 'Transfer Bank';
    case 'EDC_CARD':
    case 'CARD':
      return 'Kartu Debit/Kredit (EDC)';
    default:
      return method;
  }
}

export function buildCustomerReceiptWaMessage(params: {
  tenant: Pick<Tenant, 'name' | 'address' | 'receiptFooter'>;
  order: Order;
}): string {
  const { tenant, order } = params;
  const splitDetailLines =
    order.payment?.paymentMethod === 'SPLIT_CASH_QRIS' &&
    order.payment.cashPortion &&
    order.payment.nonCashPortion
      ? [
          `  - Tunai: ${formatRupiah(order.payment.cashPortion)}`,
          `  - QRIS Instan: ${formatRupiah(order.payment.nonCashPortion)}`,
        ]
      : [];
  return [
    `*${tenant.name.toUpperCase()}*`,
    tenant.address ? tenant.address : null,
    `No. Nota: ${order.orderNumber}`,
    `Pelanggan: ${order.customerName}`,
    '---',
    ...order.items.map((it) => {
      const sub = new Decimal(it.qty).times(new Decimal(it.unitPrice));
      return `${Number(it.qty)}x ${it.itemNameSnapshot} = ${formatRupiah(sub)}`;
    }),
    '---',
    `*TOTAL: ${formatRupiah(order.grandTotal)}*`,
    order.payment
      ? `Metode: ${formatPaymentMethodIndonesian(order.payment.paymentMethod)} (Lunas)`
      : null,
    ...splitDetailLines,
    tenant.receiptFooter || 'Terima kasih atas kunjungan Anda.',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Determines whether the current session should use Cashier Kiosk Focus Mode on `/pos`:
 * staff users whose role is focused solely on cashier sales (no accounting/catalog/inventory/expense admin permissions).
 */
export function isCashierKioskFocusSession(
  session: Pick<AppSession, 'role' | 'staffPermissions'>,
  route: string
): boolean {
  if (session.role !== 'STAFF') return false;
  if (route !== '/pos') return false;
  const perms = session.staffPermissions ?? [];
  if (!perms.includes('POS_CASHIER')) return false;
  const hasBackofficePerm = perms.some(
    (p) =>
      p === 'ACCOUNTING_TAX' ||
      p === 'CATALOG_MANAGE' ||
      p === 'INVENTORY_RESTOCK' ||
      p === 'INVENTORY_OPNAME' ||
      p === 'EXPENSE_INPUT'
  );
  return !hasBackofficePerm;
}
