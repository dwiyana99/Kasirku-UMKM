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
  assert.ok(allPaths.includes('/tax'), 'PRO includes Pajak Pro & Coretax');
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
    ['/pos', '/transactions', '/promo-crm', '/crm', '/returns']
  );

  const allPaths = collectAllPaths(groups);
  assert.ok(allPaths.includes('/inventory/restock-monitor'), 'Stock-bearing LITE includes Monitor Stok & Restok');
  assert.ok(allPaths.includes('/promo-crm'), 'LITE includes standalone Promo & Diskon menu');
  assert.ok(!allPaths.includes('/contracts'), 'Warung Sembako hides Kontrak Digital');
  assert.ok(!allPaths.includes('/purchasing/po'), 'BASIC must not show PO by default');
  assert.ok(!allPaths.includes('/opname'), 'BASIC must not show Stock Opname by default');
  assert.ok(!allPaths.includes('/settings/payments'), 'BASIC hides Dynamic QRIS Payment Settings when add-on inactive');
  assert.ok(allPaths.includes('/staff'), 'BASIC includes Pegawai & Hak Akses (up to 2 staff incl. owner)');
});

test('Toko Buah & Sayuran and Toko Dupa & Alat Persembahyangan expose tailored non-barcode menus and standalone Promo & Diskon on LITE/BASIC', () => {
  const buahLite = buildSidebarNavGroups({
    vertical: 'TOKO_BUAH_SAYUR',
    plan: 'LITE',
    hasAddOn: makeHasAddOn('LITE'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  const buahPaths = collectAllPaths(buahLite);
  assert.ok(buahPaths.includes('/pos'));
  assert.ok(buahPaths.includes('/promo-crm'), 'Toko Buah & Sayur LITE must expose standalone Promo & Diskon');
  assert.ok(buahPaths.includes('/catalog/products'));
  const buahTransaksi = buahLite.find((g) => g.id === 'TRANSAKSI');
  assert.equal(buahTransaksi?.items[0].label, 'Kasir Buah & Sayur');
  assert.equal(
    buahTransaksi?.items.find((i) => i.path === '/promo-crm')?.label,
    'Promo & Diskon'
  );
  const buahStok = buahLite.find((g) => g.id === 'STOK_GUDANG');
  assert.equal(buahStok?.items[0].label, 'Katalog Buah & Sayur');

  const dupaBasic = buildSidebarNavGroups({
    vertical: 'TOKO_DUPA_SEMBAHYANG',
    plan: 'BASIC',
    hasAddOn: makeHasAddOn('BASIC'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  const dupaPaths = collectAllPaths(dupaBasic);
  assert.ok(dupaPaths.includes('/pos'));
  assert.ok(dupaPaths.includes('/promo-crm'), 'Toko Dupa BASIC must expose standalone Promo & Diskon');
  assert.ok(dupaPaths.includes('/catalog/taxonomy'));
  const dupaTransaksi = dupaBasic.find((g) => g.id === 'TRANSAKSI');
  assert.equal(dupaTransaksi?.items[0].label, 'Kasir Dupa & Altar');
  const dupaStok = dupaBasic.find((g) => g.id === 'STOK_GUDANG');
  assert.equal(dupaStok?.items[0].label, 'Katalog Dupa & Altar');

  // Also verify similar UMKM verticals unlock Promo & Diskon on LITE/BASIC
  for (const v of [
    'TOKO_FROZEN_FOOD',
    'BAKERY_CATERING',
    'BARBERSHOP',
    'SALON_KECANTIKAN',
    'RESTORAN',
    'KEDAI_MAKAN',
  ] as BusinessVertical[]) {
    for (const p of ['LITE', 'BASIC'] as SubscriptionPlanCode[]) {
      const g = buildSidebarNavGroups({
        vertical: v,
        plan: p,
        hasAddOn: makeHasAddOn(p),
        session: OWNER_SESSION,
        notifBadgeCount: 0,
      });
      assert.ok(
        collectAllPaths(g).includes('/promo-crm'),
        `${v} (${p}) must include standalone Promo & Diskon`
      );
    }
  }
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
  assert.ok(allPaths.includes('/promo-crm'));
  assert.ok(allPaths.includes('/crm'));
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

test('Every UMKM vertical (all 24 active + legacy) only exposes valid non-empty groups', () => {
  const verticals: BusinessVertical[] = [
    'WARUNG_SEMBAKO',
    'TOKO_BUAH_SAYUR',
    'TOKO_DUPA_SEMBAHYANG',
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

test('Audit across all 24 UMKM verticals x 4 plans: zero duplicate paths, zero duplicate labels in any group, and grouped tax dropdown on EXPERT', () => {
  const verticals: BusinessVertical[] = [
    'WARUNG_SEMBAKO',
    'TOKO_BUAH_SAYUR',
    'TOKO_DUPA_SEMBAHYANG',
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

      // PRO (and legacy EXPERT) groups both tax pages cleanly inside dd-pajak dropdown
      const keuangan = groups.find((g) => g.id === 'KEUANGAN');
      assert.ok(keuangan);
      if (plan === 'PRO' || plan === 'EXPERT') {
        const taxDropdown = keuangan.items.find((i) => i.path === 'dd-pajak');
        assert.ok(taxDropdown, `${plan} must group tax menus in dd-pajak for ${vertical}`);
        assert.equal(taxDropdown.children?.length, 2);
      } else {
        assert.ok(
          keuangan.items.some((i) => i.path === '/kepatuhan-pajak'),
          `${plan} must show direct Pajak UMKM link for ${vertical}`,
        );
      }
    }
  }
});

test('Kelola Pegawai (Absensi & Gaji/BPJS) menu is hidden when staffCount=0 and appears once owner adds staff or STAFF logs in', () => {
  const noStaffGroups = buildSidebarNavGroups({
    vertical: 'WARUNG_SEMBAKO',
    plan: 'BASIC',
    hasAddOn: makeHasAddOn('BASIC'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
    staffCount: 0,
  });
  assert.equal(
    noStaffGroups.some((g) => g.id === 'PEGAWAI'),
    false,
    'Owner without staff must NOT see Kelola Pegawai attendance/payroll group'
  );

  const withStaffGroups = buildSidebarNavGroups({
    vertical: 'WARUNG_SEMBAKO',
    plan: 'BASIC',
    hasAddOn: makeHasAddOn('BASIC'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
    staffCount: 1,
  });
  const hrGroup = withStaffGroups.find((g) => g.id === 'PEGAWAI');
  assert.ok(hrGroup, 'Owner with >= 1 staff must see Kelola Pegawai group');
  assert.deepEqual(
    hrGroup.items.map((i) => i.path),
    ['/hr/attendance', '/hr/payroll']
  );

  const staffSessionGroups = buildSidebarNavGroups({
    vertical: 'WARUNG_SEMBAKO',
    plan: 'BASIC',
    hasAddOn: makeHasAddOn('BASIC'),
    session: { role: 'STAFF', staffPermissions: ['POS_CASHIER'] },
    notifBadgeCount: 0,
    staffCount: 1,
  });
  const staffHrGroup = staffSessionGroups.find((g) => g.id === 'PEGAWAI');
  assert.ok(staffHrGroup, 'Logged-in STAFF must see their Attendance & Kitir Gaji menu');
  assert.deepEqual(
    staffHrGroup.items.map((i) => i.path),
    ['/hr/attendance', '/hr/payroll']
  );
});

test('Dedicated LAPORAN group shows all 6 decision reports for stock verticals and only Sales & Finance for non-stock verticals', () => {
  const retailGroups = buildSidebarNavGroups({
    vertical: 'WARUNG_SEMBAKO',
    plan: 'LITE',
    hasAddOn: makeHasAddOn('LITE'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  const retailLaporan = retailGroups.find((g) => g.id === 'LAPORAN');
  assert.ok(retailLaporan, 'Stock vertical must have dedicated LAPORAN group');
  const retailReportPaths = collectAllPaths([retailLaporan]);
  assert.ok(retailReportPaths.includes('/reports/sales'));
  assert.ok(retailReportPaths.includes('/reports/stock-summary'));
  assert.ok(retailReportPaths.includes('/reports/stock-movement'));
  assert.ok(retailReportPaths.includes('/reports/fmi-smi-dmi'));
  assert.ok(retailReportPaths.includes('/reports/stock-opname'));
  assert.ok(retailReportPaths.includes('/reports/finance'));
  assert.ok(collectAllPaths(retailGroups).includes('/stock-opname'), 'Dedicated /stock-opname must exist for stock verticals');

  const kostGroups = buildSidebarNavGroups({
    vertical: 'KOST_KONTRAKAN',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  const kostLaporan = kostGroups.find((g) => g.id === 'LAPORAN');
  assert.ok(kostLaporan, 'Non-stock vertical must have dedicated LAPORAN group');
  const kostReportPaths = collectAllPaths([kostLaporan]);
  assert.ok(kostReportPaths.includes('/reports/sales'));
  assert.ok(kostReportPaths.includes('/reports/finance'));
  assert.ok(!kostReportPaths.includes('/reports/stock-summary'));
  assert.ok(!kostReportPaths.includes('/reports/fmi-smi-dmi'));
  assert.ok(!kostReportPaths.includes('/reports/stock-opname'));
});

test('FASE 24 cross-vertical audit: pure service verticals use Stok & Belanja without /opname and Pajak Pro label adapts per vertical', () => {
  const barberPro = buildSidebarNavGroups({
    vertical: 'BARBERSHOP',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  const barberStok = barberPro.find((g) => g.id === 'STOK_GUDANG');
  const barberDropdown = barberStok?.items.find((i) => i.path === 'dd-gudang-pembelian');
  assert.equal(barberDropdown?.label, 'Stok & Belanja');
  const barberChildPaths = (barberDropdown?.children ?? []).map((c) => c.path);
  assert.ok(!barberChildPaths.includes('/opname'), 'Barbershop must hide Gudang & Rak (/opname)');
  const barberTaxLabel = barberPro
    .find((g) => g.id === 'KEUANGAN')
    ?.items.find((i) => i.path === 'dd-pajak')
    ?.children?.find((c) => c.path === '/tax')?.label;
  assert.equal(barberTaxLabel, 'Pajak Pro (PPN & Coretax)');

  const lapanganPro = buildSidebarNavGroups({
    vertical: 'SEWA_LAPANGAN',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  });
  const lapanganPaths = collectAllPaths(lapanganPro);
  assert.ok(!lapanganPaths.includes('/opname'), 'Sewa Lapangan must hide /opname');
  assert.ok(!lapanganPaths.includes('/purchasing/po'), 'Sewa Lapangan must hide /purchasing/po');
  const lapanganTaxLabel = lapanganPro
    .find((g) => g.id === 'KEUANGAN')
    ?.items.find((i) => i.path === 'dd-pajak')
    ?.children?.find((c) => c.path === '/tax')?.label;
  assert.equal(lapanganTaxLabel, 'Pajak Pro (PPN, PB1 & Coretax)');

  const kostTaxLabel = buildSidebarNavGroups({
    vertical: 'KOST_KONTRAKAN',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  })
    .find((g) => g.id === 'KEUANGAN')
    ?.items.find((i) => i.path === 'dd-pajak')
    ?.children?.find((c) => c.path === '/tax')?.label;
  assert.equal(kostTaxLabel, 'Pajak Pro (PPh Final & Coretax)');

  const freelanceTaxLabel = buildSidebarNavGroups({
    vertical: 'FREELANCE',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  })
    .find((g) => g.id === 'KEUANGAN')
    ?.items.find((i) => i.path === 'dd-pajak')
    ?.children?.find((c) => c.path === '/tax')?.label;
  assert.equal(freelanceTaxLabel, 'Pajak Pro (PPh & Coretax)');

  const restoTaxLabel = buildSidebarNavGroups({
    vertical: 'RESTORAN',
    plan: 'PRO',
    hasAddOn: makeHasAddOn('PRO'),
    session: OWNER_SESSION,
    notifBadgeCount: 0,
  })
    .find((g) => g.id === 'KEUANGAN')
    ?.items.find((i) => i.path === 'dd-pajak')
    ?.children?.find((c) => c.path === '/tax')?.label;
  assert.equal(restoTaxLabel, 'Pajak Pro (PPN, PB1 & Coretax)');
});




