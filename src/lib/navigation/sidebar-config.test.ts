import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSidebarNavGroups, type SidebarNavGroup } from './sidebar-config';
import { tenantHasAddOn } from '../saas/hybrid-pricing';
import type { AddOnModuleCode, BusinessVertical, SubscriptionPlanCode } from '../../types/domain';

function makeHasAddOn(plan: SubscriptionPlanCode, activeAddOns: AddOnModuleCode[] = []) {
  const tenant = {
    subscriptionPlan: plan,
    activeAddOns,
  } as Parameters<typeof tenantHasAddOn>[0];
  return (code: AddOnModuleCode) => tenantHasAddOn(tenant, code);
}

function collectAllPaths(groups: SidebarNavGroup[]): string[] {
  const paths: string[] = [];
  for (const g of groups) {
    for (const item of g.items) {
      paths.push(item.path);
      if (item.children) {
        for (const sub of item.children) {
          paths.push(sub.path);
        }
      }
    }
  }
  return paths;
}

const OWNER_SESSION = { role: 'CUSTOMER' as const };

test('Warung Sembako PRO places PO and Stock Opname strictly inside Gudang & Pembelian dropdown and hides F&B/Kost/Agro menus', () => {
  const groups = buildSidebarNavGroups({
    vertical: 'WARUNG_SEMBAKO',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 3,
  });

  const stokGroup = groups.find((g) => g.id === 'STOK_GUDANG');
  assert.ok(stokGroup, 'STOK_GUDANG group should exist for Warung Sembako');

  const gudangDropdown = stokGroup.items.find((i) => i.path === 'dd-gudang-pembelian');
  assert.ok(gudangDropdown, 'Gudang & Pembelian dropdown must exist');
  assert.equal(gudangDropdown.label, 'Gudang & Pembelian');

  const childPaths = (gudangDropdown.children ?? []).map((c) => c.path);
  assert.ok(childPaths.includes('/inventory/restock-monitor'), 'Monitor Stok & Restok must be inside Gudang & Pembelian');
  assert.ok(childPaths.includes('/purchasing/restock'));
  assert.ok(childPaths.includes('/purchasing/po'), 'PO must be inside Gudang & Pembelian');
  assert.ok(childPaths.includes('/opname'), 'Stock Opname must be inside Gudang & Pembelian');

  // Ensure PO and Opname are NOT top-level items
  const topLevelPaths = groups.flatMap((g) => g.items.map((i) => i.path));
  assert.ok(!topLevelPaths.includes('/purchasing/po'));
  assert.ok(!topLevelPaths.includes('/opname'));

  // Irrelevant vertical features must be hidden
  const allPaths = collectAllPaths(groups);
  assert.ok(!allPaths.includes('/tables'));
  assert.ok(!allPaths.includes('/kitchen'));
  assert.ok(!allPaths.includes('/catalog/recipes'));
  assert.ok(!allPaths.includes('/catalog/raw-materials'));
  assert.ok(!allPaths.includes('/kost'));
  assert.ok(!allPaths.includes('/agro'));
  assert.ok(!allPaths.includes('/tax'), 'Unpurchased Tax Coretax add-on on PRO must stay hidden');
});

test('Warung Sembako LITE keeps sidebar ultra-simple: no PO, no Opname, no locked menus, and clean Notifikasi + Kontak Pelanggan placement', () => {
  const groups = buildSidebarNavGroups({
    vertical: 'WARUNG_SEMBAKO',
    plan: 'LITE',
    hasAddOn: makeHasAddOn('LITE'),
    session: OWNER_SESSION,
    notifBadgeCount: 2,
  });

  const utama = groups.find((g) => g.id === 'UTAMA');
  assert.deepEqual(
    utama?.items.map((i) => i.path),
    ['/dashboard', '/notifications']
  );
  assert.equal(utama?.items[1].badgeCount, 2);

  const transaksi = groups.find((g) => g.id === 'TRANSAKSI');
  assert.deepEqual(
    transaksi?.items.map((i) => i.path),
    ['/pos', '/transactions', '/crm', '/returns']
  );

  const allPaths = collectAllPaths(groups);
  assert.ok(allPaths.includes('/inventory/restock-monitor'), 'Stock-bearing LITE includes Monitor Stok & Restok');
  assert.ok(!allPaths.includes('/contracts'), 'Warung Sembako hides Kontrak Digital');
  assert.ok(!allPaths.includes('/purchasing/po'), 'LITE must not show PO');
  assert.ok(!allPaths.includes('/opname'), 'LITE must not show Stock Opname');
  assert.ok(!allPaths.includes('/promo-crm'), 'LITE must not show Promo/CRM Pro');
  assert.ok(!allPaths.includes('/settings/payments'), 'LITE cash-only hides Payment Settings');
  assert.ok(!allPaths.includes('/staff'), 'LITE hides Staff RBAC');
});

test('KOST_KONTRAKAN hides all inventory, POS, PO, Opname, and F&B items completely', () => {
  const groups = buildSidebarNavGroups({
    vertical: 'KOST_KONTRAKAN',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 1,
  });

  assert.equal(
    groups.find((g) => g.id === 'STOK_GUDANG'),
    undefined,
    'Kost must not show Produk & Gudang section'
  );
  const allPaths = collectAllPaths(groups);
  assert.ok(allPaths.includes('/kost/rooms'));
  assert.ok(allPaths.includes('/kost/tenants'));
  assert.ok(allPaths.includes('/kost/billing'));
  assert.ok(allPaths.includes('/kost/reminders'));
  assert.ok(allPaths.includes('/transactions'));
  assert.ok(allPaths.includes('/crm'));
  assert.ok(!allPaths.includes('/pos'));
  assert.ok(!allPaths.includes('/purchasing/po'));
  assert.ok(!allPaths.includes('/opname'));
  assert.ok(!allPaths.includes('/promo-crm'));
});

test('FREELANCE hides Gudang & Pembelian, PO, and Opname while showing Katalog Jasa and Daftar Klien', () => {
  const groups = buildSidebarNavGroups({
    vertical: 'FREELANCE',
    plan: 'EXPERT',
    hasAddOn: makeHasAddOn('EXPERT'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });

  const allPaths = collectAllPaths(groups);
  assert.ok(allPaths.includes('/pos'));
  assert.ok(allPaths.includes('/catalog/products'));
  assert.ok(!allPaths.includes('dd-gudang-pembelian'));
  assert.ok(!allPaths.includes('/purchasing/po'));
  assert.ok(!allPaths.includes('/opname'));
  assert.ok(!allPaths.includes('/tables'));
  assert.ok(allPaths.includes('/tax'), 'EXPERT includes Tax Coretax');
});

test('RESTORAN with QR/KDS groups Meja QR & Layar Dapur cleanly and includes Bahan Mentah & Resep BOM when Inventory Pro is active', () => {
  const groups = buildSidebarNavGroups({
    vertical: 'RESTORAN',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO', ['ADDON_RESTO_QR_KDS']),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });

  const allPaths = collectAllPaths(groups);
  assert.ok(allPaths.includes('dd-meja-dapur'));
  assert.ok(allPaths.includes('/tables'));
  assert.ok(allPaths.includes('/kitchen'));
  assert.ok(allPaths.includes('/catalog/raw-materials'));
  assert.ok(allPaths.includes('/catalog/recipes'));
  assert.ok(allPaths.includes('dd-pelanggan-crm'));
});

test('Specialized verticals expose exact tailored separated sub-menus and hide irrelevant modules', () => {
  const laundryGroups = buildSidebarNavGroups({
    vertical: 'LAUNDRY',
    plan: 'LITE',
    hasAddOn: makeHasAddOn('LITE'),
    session: OWNER_SESSION,
    notifBadgeCount: 1,
  });
  const laundryPaths = collectAllPaths(laundryGroups);
  assert.ok(laundryPaths.includes('/operations/active'));
  assert.ok(laundryPaths.includes('/operations/ready'));
  assert.ok(laundryPaths.includes('/operations/history'));
  assert.ok(!laundryPaths.includes('/purchasing/po'));

  const rentalGroups = buildSidebarNavGroups({
    vertical: 'RENTAL_KENDARAAN',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  assert.equal(rentalGroups.some((g) => g.id === 'STOK_GUDANG'), false);
  const rentalPaths = collectAllPaths(rentalGroups);
  assert.ok(rentalPaths.includes('/operations/fleet'));
  assert.ok(rentalPaths.includes('/operations/active'));
  assert.ok(rentalPaths.includes('/operations/returns'));
  assert.ok(rentalPaths.includes('/operations/history'));
  assert.ok(rentalPaths.includes('/contracts'), 'Rental Kendaraan shows Kontrak Digital');
  assert.ok(!rentalPaths.includes('/returns'), 'Rental Kendaraan hides Retur Penjualan');

  const homestayGroups = buildSidebarNavGroups({
    vertical: 'HOMESTAY_VILLA',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  assert.equal(homestayGroups.some((g) => g.id === 'STOK_GUDANG'), false);
  const homestayPaths = collectAllPaths(homestayGroups);
  assert.ok(homestayPaths.includes('/operations/units'));
  assert.ok(homestayPaths.includes('/operations/bookings'));
  assert.ok(homestayPaths.includes('/operations/billing'));

  const mfgGroups = buildSidebarNavGroups({
    vertical: 'MANUFAKTUR_KECIL',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  const mfgPaths = collectAllPaths(mfgGroups);
  assert.ok(mfgPaths.includes('/operations/work-orders'));
  assert.ok(mfgPaths.includes('/operations/history'));
  assert.ok(mfgPaths.includes('/catalog/raw-materials'));
});

test('Every UMKM vertical (all 22 active + legacy) only exposes valid non-empty groups', () => {
  const verticals: BusinessVertical[] = [
    'WARUNG_SEMBAKO',
    'TOKO_RETAIL',
    'TOKO_FASHION',
    'TOKO_BANGUNAN',
    'MANUFAKTUR_KECIL',
    'BARBERSHOP',
    'SALON_KECANTIKAN',
    'SPA_WELLNESS',
    'BARBERSHOP_SALON',
    'KEDAI_MAKAN',
    'RESTORAN',
    'BAKERY_CATERING',
    'LAUNDRY',
    'CUCI_KENDARAAN',
    'RENTAL_KENDARAAN',
    'SEWA_LAPANGAN',
    'PET_SHOP',
    'BIMBEL_KURSUS_GYM',
    'HOMESTAY_VILLA',
    'SEWA_GARASI',
    'FREELANCE',
    'KOST_KONTRAKAN',
    'PETERNAKAN_PERTANIAN',
  ];

  for (const vertical of verticals) {
    const groups = buildSidebarNavGroups({
      vertical,
      plan: 'BASIC',
      hasAddOn: makeHasAddOn('BASIC'),
      session: OWNER_SESSION,
      notifBadgeCount: 0,
    });
    assert.ok(groups.length >= 4, `Expected >= 4 groups for ${vertical}`);
    for (const g of groups) {
      assert.ok(g.items.length > 0, `Group ${g.id} must not be empty for ${vertical}`);
    }
  }
});

test('Audit across all 22 UMKM verticals x 4 plans: zero duplicate paths, zero duplicate labels in any group, and grouped tax dropdown on EXPERT', () => {
  const verticals: BusinessVertical[] = [
    'WARUNG_SEMBAKO',
    'TOKO_RETAIL',
    'TOKO_FASHION',
    'TOKO_BANGUNAN',
    'MANUFAKTUR_KECIL',
    'BARBERSHOP',
    'SALON_KECANTIKAN',
    'SPA_WELLNESS',
    'KEDAI_MAKAN',
    'RESTORAN',
    'BAKERY_CATERING',
    'LAUNDRY',
    'CUCI_KENDARAAN',
    'RENTAL_KENDARAAN',
    'SEWA_LAPANGAN',
    'PET_SHOP',
    'BIMBEL_KURSUS_GYM',
    'HOMESTAY_VILLA',
    'SEWA_GARASI',
    'FREELANCE',
    'KOST_KONTRAKAN',
    'PETERNAKAN_PERTANIAN',
  ];
  const plans: SubscriptionPlanCode[] = ['LITE', 'BASIC', 'PRO', 'EXPERT'];

  for (const vertical of verticals) {
    for (const plan of plans) {
      const groups = buildSidebarNavGroups({
        vertical,
        plan,
        hasAddOn: makeHasAddOn(plan),
        session: OWNER_SESSION,
        notifBadgeCount: 0,
      });

      const seenPaths = new Set<string>();
      for (const group of groups) {
        const seenLabelsInGroup = new Set<string>();
        for (const item of group.items) {
          assert.ok(
            !seenPaths.has(item.path),
            `Duplicate sidebar path "${item.path}" in ${vertical} (${plan})`,
          );
          seenPaths.add(item.path);

          const normLabel = item.label.trim().toLowerCase();
          assert.ok(
            !seenLabelsInGroup.has(normLabel),
            `Duplicate sidebar label "${item.label}" in group ${group.id} for ${vertical} (${plan})`,
          );
          seenLabelsInGroup.add(normLabel);

          if (item.children) {
            for (const sub of item.children) {
              assert.ok(
                !seenPaths.has(sub.path),
                `Duplicate sidebar sub-path "${sub.path}" in ${vertical} (${plan})`,
              );
              seenPaths.add(sub.path);

              const normSubLabel = sub.label.trim().toLowerCase();
              assert.ok(
                !seenLabelsInGroup.has(normSubLabel),
                `Duplicate label "${sub.label}" inside group ${group.id} for ${vertical} (${plan})`,
              );
              seenLabelsInGroup.add(normSubLabel);
            }
          }
        }
      }

      // EXPERT plan groups both tax pages cleanly inside dd-pajak dropdown (no two separate top-level tax menus)
      const keuangan = groups.find((g) => g.id === 'KEUANGAN');
      assert.ok(keuangan);
      if (plan === 'EXPERT') {
        const taxDropdown = keuangan.items.find((i) => i.path === 'dd-pajak');
        assert.ok(taxDropdown, `EXPERT must group tax menus in dd-pajak for ${vertical}`);
        assert.equal(taxDropdown.children?.length, 2);
      } else {
        assert.ok(
          keuangan.items.some((i) => i.path === '/kepatuhan-pajak'),
          `${plan} must show direct PPh Final 0,5% link for ${vertical}`,
        );
      }
    }
  }
});

