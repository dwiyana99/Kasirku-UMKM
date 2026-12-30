import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSidebarNavGroups } from './sidebar-config.ts';
import { ALL_VERTICAL_DEFINITIONS } from '../verticals/vertical-registry.ts';
import type { AddOnModuleCode } from '../../types/domain.ts';

const OWNER_SESSION = { role: 'CUSTOMER' as const };
const ALL_ADDONS = (_code: AddOnModuleCode) => true;

describe('sidebar-config across all 25 UMKM verticals', () => {
  it('orders groups as UTAMA -> TRANSAKSI -> (STOK_GUDANG?) -> KEUANGAN -> LAPORAN -> PENGATURAN for every vertical', () => {
    for (const meta of ALL_VERTICAL_DEFINITIONS) {
      const groups = buildSidebarNavGroups({
        vertical: meta.id,
        plan: 'PRO',
        hasAddOn: ALL_ADDONS,
        session: OWNER_SESSION,
        notifBadgeCount: 0,
        staffCount: 0,
      });

      const ids = groups.map((g) => g.id);
      assert.equal(ids[0], 'UTAMA', `${meta.id}: UTAMA must be first`);
      assert.equal(ids[1], 'TRANSAKSI', `${meta.id}: TRANSAKSI must be second`);

      const keuanganIdx = ids.indexOf('KEUANGAN');
      const laporanIdx = ids.indexOf('LAPORAN');
      const pengaturanIdx = ids.indexOf('PENGATURAN');
      assert.ok(keuanganIdx > 1, `${meta.id}: KEUANGAN must follow TRANSAKSI/STOK_GUDANG`);
      assert.ok(
        laporanIdx > keuanganIdx,
        `${meta.id}: LAPORAN (${laporanIdx}) must come AFTER KEUANGAN (${keuanganIdx})`
      );
      assert.equal(pengaturanIdx, ids.length - 1, `${meta.id}: PENGATURAN must be last`);

      // Verify LAPORAN includes comprehensive financial statements (Ringkas, Laba Rugi, Arus Kas, Neraca, Jurnal)
      const laporanGroup = groups[laporanIdx]!;
      const reportPaths = laporanGroup.items.flatMap((i) =>
        i.children ? i.children.map((c) => c.path) : [i.path]
      );
      for (const expectedPath of [
        '/reports/sales',
        '/reports/finance',
        '/reports/pnl',
        '/reports/cashflow',
        '/reports/balance-sheet',
        '/reports/journal',
      ]) {
        assert.ok(
          reportPaths.includes(expectedPath),
          `${meta.id}: missing report path ${expectedPath}`
        );
      }
    }
  });

  it('does not include Warung Kasbon /crm link on KOST_KONTRAKAN and uses Penghuni Aktif (/kost/tenants)', () => {
    const groups = buildSidebarNavGroups({
      vertical: 'KOST_KONTRAKAN',
      plan: 'PRO',
      hasAddOn: ALL_ADDONS,
      session: OWNER_SESSION,
      notifBadgeCount: 0,
      staffCount: 0,
    });
    const allPaths = groups.flatMap((g) =>
      g.items.flatMap((i) => (i.children ? i.children.map((c) => c.path) : [i.path]))
    );
    assert.ok(!allPaths.includes('/crm'), 'KOST_KONTRAKAN must not expose /crm Warung Kasbon');
    assert.ok(allPaths.includes('/kost/tenants'), 'KOST_KONTRAKAN must include /kost/tenants');
    assert.ok(!allPaths.includes('/reports/stock-summary'), 'KOST_KONTRAKAN has no stock reports');
    assert.equal(groups[1]?.title, 'Operasional & Penghuni');
  });
});
