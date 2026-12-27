/**
 * Pure Kitchen / Barista Checker Ticket formatter (F&B).
 * Strictly omits all Rupiah prices & totals so kitchen/barista staff focus on
 * table number, service mode, quantities, drink/food modifiers, and special notes.
 */

import type { BusinessVertical, Order, Tenant } from '../../types/domain.ts';
import { formatModifierSummary } from './modifier-engine.ts';

const FNB_VERTICALS = new Set<BusinessVertical>([
  'RESTORAN',
  'KEDAI_MAKAN',
  'BAKERY_CATERING',
]);

export function isFoodAndBeverageVertical(vertical?: BusinessVertical): boolean {
  if (!vertical) return false;
  return FNB_VERTICALS.has(vertical);
}

export function buildKitchenCheckerEscPosText(
  order: Order,
  tenant: Pick<Tenant, 'name'>,
  paperWidth: '58mm' | '80mm' = '80mm'
): string {
  const width = paperWidth === '58mm' ? 32 : 48;
  const sep = '='.repeat(width);
  const thinSep = '-'.repeat(width);
  const serviceMode = order.tableNumber ? `MEJA ${order.tableNumber}` : 'BUNGKUS / TAKEAWAY';
  const sourceLabel = order.orderSource === 'QR_SELF_ORDER' ? 'QR MEJA' : 'KASIR';
  const timeStr = new Date(order.createdAt).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const lines: string[] = [
    sep,
    'CHECKER DAPUR / BARISTA',
    tenant.name.toUpperCase(),
    sep,
    `TUJUAN : ${serviceMode}`,
    `NOTA   : ${order.orderNumber} (${sourceLabel})`,
    `JAM    : ${timeStr}`,
    `TAMU   : ${order.customerName || 'Tamu Umum'}`,
    thinSep,
  ];

  for (const item of order.items) {
    const qtyNum = Number(item.qty || 0);
    const qtyLabel = Number.isInteger(qtyNum) ? String(qtyNum) : qtyNum.toFixed(1);
    lines.push(`[ ${qtyLabel}x ] ${item.itemNameSnapshot}`);
    if (item.selectedModifiers && item.selectedModifiers.length > 0) {
      lines.push(`   Opsi: ${formatModifierSummary(item.selectedModifiers)}`);
    } else if (item.variantName) {
      lines.push(`   Opsi: ${item.variantName}`);
    }
    if (item.notes && item.notes.trim()) {
      lines.push(`   CATATAN: ${item.notes.trim()}`);
    }
  }

  const totalQty = order.items.reduce((sum, it) => sum + Number(it.qty || 0), 0);
  lines.push(thinSep);
  lines.push(`TOTAL PORSI: ${totalQty} item`);
  lines.push(sep);
  lines.push('');
  lines.push('');

  return lines.join('\n');
}

export function buildKitchenCheckerEscPosBytes(
  order: Order,
  tenant: Pick<Tenant, 'name'>,
  paperWidth: '58mm' | '80mm' = '80mm'
): Uint8Array {
  const ESC = 0x1b;
  const GS = 0x1d;
  const text = buildKitchenCheckerEscPosText(order, tenant, paperWidth);
  const encoder = new TextEncoder();
  const body = encoder.encode(text);
  const init = new Uint8Array([ESC, 0x40]);
  const cut = new Uint8Array([GS, 0x56, 0x41, 0x03]);
  const out = new Uint8Array(init.length + body.length + cut.length);
  out.set(init, 0);
  out.set(body, init.length);
  out.set(cut, init.length + body.length);
  return out;
}
