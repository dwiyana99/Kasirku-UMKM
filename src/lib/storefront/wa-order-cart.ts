/**
 * Pure WhatsApp Storefront Cart & Order Message Engine for `/toko/:slug`.
 * Uses Decimal.js for all Rupiah totals so there are zero floating-point discrepancies.
 * Supports product variants (e.g. Ukuran/Warna) and F&B modifiers (Cup, Gula, Es, Topping) + per-item notes.
 */

import Decimal from 'decimal.js';
import { buildWhatsappDirectUrl } from '../landing/url-helper.ts';

export interface StorefrontCartLine {
  /** Composite key distinguishing different variants/modifiers of the same product; defaults to productId */
  lineKey?: string;
  productId: string;
  name: string;
  unit: string;
  unitPrice: string; // NUMERIC(19,4)
  qty: number;
  variantLabel?: string;
  modifierSummary?: string;
  itemNotes?: string;
}

export type StorefrontFulfillmentMode = 'PICKUP' | 'DELIVERY';

export interface StorefrontCartSummary {
  lineCount: number;
  totalQty: number;
  subtotal: string; // NUMERIC(19,4)
}

export interface StorefrontWaOrderMessageParams {
  businessName: string;
  lines: readonly StorefrontCartLine[];
  customerName?: string;
  fulfillmentMode: StorefrontFulfillmentMode;
  deliveryAddress?: string;
  notes?: string;
}

function formatIdrPlain(amount: Decimal.Value): string {
  const num = new Decimal(amount || 0).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  return `Rp ${num.toLocaleString('id-ID')}`;
}

export function resolveStorefrontLineKey(
  line: Pick<StorefrontCartLine, 'lineKey' | 'productId'>
): string {
  return line.lineKey && line.lineKey.trim() ? line.lineKey.trim() : line.productId;
}

export function buildStorefrontLineKey(params: {
  productId: string;
  variantId?: string | null;
  modifierOptionIds?: readonly string[];
  itemNotes?: string;
}): string {
  const parts = [params.productId];
  if (params.variantId) parts.push(`v:${params.variantId}`);
  if (params.modifierOptionIds && params.modifierOptionIds.length > 0) {
    const sorted = [...params.modifierOptionIds].sort().join(',');
    parts.push(`m:${sorted}`);
  }
  const cleanNotes = params.itemNotes?.trim().toLowerCase();
  if (cleanNotes) {
    parts.push(`n:${cleanNotes}`);
  }
  return parts.join('|');
}

export function computeStorefrontCustomizedUnitPrice(params: {
  basePrice: string;
  variantPrice?: string | null;
  modifierPriceDeltas?: readonly string[];
}): string {
  let total = new Decimal(params.variantPrice || params.basePrice || '0');
  for (const delta of params.modifierPriceDeltas ?? []) {
    total = total.plus(new Decimal(delta || '0'));
  }
  if (total.isNegative()) total = new Decimal(0);
  return total.toFixed(4);
}

export function upsertStorefrontCartLine(
  lines: readonly StorefrontCartLine[],
  item: Omit<StorefrontCartLine, 'qty'>,
  deltaQty: number
): StorefrontCartLine[] {
  const targetKey = resolveStorefrontLineKey(item);
  const idx = lines.findIndex((l) => resolveStorefrontLineKey(l) === targetKey);
  if (idx === -1) {
    if (deltaQty <= 0) return [...lines];
    return [...lines, { ...item, lineKey: targetKey, qty: deltaQty }];
  }
  const nextQty = lines[idx].qty + deltaQty;
  if (nextQty <= 0) {
    return lines.filter((l) => resolveStorefrontLineKey(l) !== targetKey);
  }
  return lines.map((l, i) => (i === idx ? { ...l, qty: nextQty } : l));
}

export function computeStorefrontCartSummary(
  lines: readonly StorefrontCartLine[]
): StorefrontCartSummary {
  let totalQty = 0;
  let subtotal = new Decimal(0);
  for (const line of lines) {
    if (line.qty <= 0) continue;
    totalQty += line.qty;
    subtotal = subtotal.plus(new Decimal(line.unitPrice || '0').times(line.qty));
  }
  return {
    lineCount: lines.filter((l) => l.qty > 0).length,
    totalQty,
    subtotal: subtotal.toFixed(4),
  };
}

export function buildStorefrontWhatsAppOrderMessage(
  params: StorefrontWaOrderMessageParams
): string {
  const activeLines = params.lines.filter((l) => l.qty > 0);
  const summary = computeStorefrontCartSummary(activeLines);
  const customer = params.customerName?.trim() || 'Pelanggan';
  const modeLabel =
    params.fulfillmentMode === 'DELIVERY' ? 'Diantar ke Alamat' : 'Ambil di Tempat';

  const rows: string[] = [
    `Halo ${params.businessName}, saya ingin memesan:`,
    '',
  ];

  activeLines.forEach((line, idx) => {
    const lineTotal = new Decimal(line.unitPrice || '0').times(line.qty);
    const optionBadges = [line.variantLabel?.trim(), line.modifierSummary?.trim()].filter(
      (part): part is string => Boolean(part)
    );
    const optionText = optionBadges.length > 0 ? ` [${optionBadges.join(' · ')}]` : '';
    rows.push(
      `${idx + 1}. ${line.name}${optionText} (${line.qty} ${line.unit} x ${formatIdrPlain(line.unitPrice)}) = ${formatIdrPlain(lineTotal)}`
    );
    if (line.itemNotes?.trim()) {
      rows.push(`   Catatan item: ${line.itemNotes.trim()}`);
    }
  });

  rows.push('');
  rows.push(`Total Estimasi: ${formatIdrPlain(summary.subtotal)} (${summary.totalQty} item)`);
  rows.push(`Nama Pemesan: ${customer}`);
  rows.push(`Pengambilan: ${modeLabel}`);

  if (params.fulfillmentMode === 'DELIVERY' && params.deliveryAddress?.trim()) {
    rows.push(`Alamat Antar: ${params.deliveryAddress.trim()}`);
  }
  if (params.notes?.trim()) {
    rows.push(`Catatan: ${params.notes.trim()}`);
  }
  rows.push('');
  rows.push('Mohon konfirmasi ketersediaan dan total akhirnya. Terima kasih!');

  return rows.join('\n');
}

export function buildStorefrontWhatsAppOrderUrl(
  whatsappNumber: string | null | undefined,
  params: StorefrontWaOrderMessageParams
): string | null {
  if (params.lines.filter((l) => l.qty > 0).length === 0) return null;
  const message = buildStorefrontWhatsAppOrderMessage(params);
  return buildWhatsappDirectUrl(whatsappNumber, message);
}
