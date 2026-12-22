/**
 * KasirAkun UMKM — Deterministic Account Origin Classification
 *
 * Clearly separates every Master Admin, Real, Simulation, and Demo account by its origin:
 * - SYSTEM_BUILT_IN: Seeded/built-in accounts shipped by the platform for Master Admin testing or primary owner access
 * - USER_REGISTERED: Accounts self-registered by users via Onboarding, Login Register, Demo Trial, or Approved Appointment
 * - ADMIN_CREATED: Accounts manually created by Master Admin via Master Console
 */

import type {
  AccountOrigin,
  AccountScope,
  ManagedCustomerAccount,
  MasterAdminAccountSummary,
} from '../../types/domain.ts';

export type AccountOriginFilter = 'ALL' | AccountOrigin;

export interface AccountOriginMeta {
  origin: AccountOrigin;
  shortLabel: string;
  fullLabel: string;
  description: string;
}

export const ACCOUNT_ORIGIN_META: Record<AccountOrigin, AccountOriginMeta> = {
  SYSTEM_BUILT_IN: {
    origin: 'SYSTEM_BUILT_IN',
    shortLabel: 'Bawaan Sistem',
    fullLabel: 'Bawaan Sistem (Pengujian Master)',
    description: 'Akun standar bawaan sistem yang disiapkan untuk pengujian fitur oleh Master Admin.',
  },
  USER_REGISTERED: {
    origin: 'USER_REGISTERED',
    shortLabel: 'Daftar Mandiri User',
    fullLabel: 'Dibuat oleh User (Pendaftaran Mandiri)',
    description: 'Akun yang dibuat langsung oleh calon pelanggan atau pemilik usaha lewat pendaftaran mandiri.',
  },
  ADMIN_CREATED: {
    origin: 'ADMIN_CREATED',
    shortLabel: 'Dibuat Master Admin',
    fullLabel: 'Dibuat oleh Master Admin',
    description: 'Akun yang dibuat secara manual oleh Master Admin dari Konsol Master.',
  },
};

const SYSTEM_DEMO_IDS = new Set([
  'cust-warung-berkah',
  'cust-demo-user',
  'cust-pak-budi',
  'cust-studio-raka',
  'cust-demo-kost',
  'cust-demo-agro',
  'cust-demo-barbersalon',
  'cust-demo-retail',
]);

export function classifyMasterAccountOrigin(
  account: Pick<MasterAdminAccountSummary, 'id' | 'isPrimaryOwner' | 'accountOrigin'>,
): AccountOrigin {
  if (
    account.accountOrigin === 'SYSTEM_BUILT_IN' ||
    account.accountOrigin === 'ADMIN_CREATED' ||
    account.accountOrigin === 'USER_REGISTERED'
  ) {
    return account.accountOrigin;
  }
  if (
    account.isPrimaryOwner ||
    account.id === 'master-primary-1' ||
    account.id === 'master-owner-google'
  ) {
    return 'SYSTEM_BUILT_IN';
  }
  return 'ADMIN_CREATED';
}

export function classifyCustomerAccountOrigin(
  customer: Pick<
    ManagedCustomerAccount,
    | 'id'
    | 'email'
    | 'accountScope'
    | 'accountOrigin'
    | 'isDemoAccount'
    | 'lastInvoiceNumber'
    | 'adminNotes'
  >,
): AccountOrigin {
  if (
    customer.accountOrigin === 'SYSTEM_BUILT_IN' ||
    customer.accountOrigin === 'USER_REGISTERED' ||
    customer.accountOrigin === 'ADMIN_CREATED'
  ) {
    return customer.accountOrigin;
  }

  const id = (customer.id || '').trim().toLowerCase();
  const email = (customer.email || '').trim().toLowerCase();
  const invoice = (customer.lastInvoiceNumber || '').trim().toUpperCase();
  const notes = (customer.adminNotes || '').trim().toLowerCase();
  const scope: AccountScope =
    customer.accountScope === 'SIMULATION'
      ? 'SIMULATION'
      : customer.accountScope === 'DEMO' || customer.isDemoAccount
      ? 'DEMO'
      : 'REAL';

  // 1. Explicit Master Admin creation markers
  if (
    id.startsWith('cust-demo-adm-') ||
    invoice.startsWith('ADM-') ||
    notes.includes('dibuat master admin') ||
    notes.includes('dibuat via master admin') ||
    notes.includes('dibuat oleh master admin') ||
    notes.includes('akun simulasi bersih dari awal')
  ) {
    return 'ADMIN_CREATED';
  }

  // 2. Explicit user self-registration markers
  if (
    id.startsWith('cust-demo-reg-') ||
    id.startsWith('cust-demo-apv-') ||
    id.startsWith('real-cust-') ||
    invoice.startsWith('TRIAL-') ||
    invoice.startsWith('APV-') ||
    notes.includes('registrasi mandiri') ||
    notes.includes('self-registered') ||
    notes.includes('onboarding wizard') ||
    notes.includes('simulasi usaha dari awal (onboarding')
  ) {
    return 'USER_REGISTERED';
  }

  // 3. Built-in seeded DEMO vertical showcase accounts for Master Admin testing
  if (scope === 'DEMO') {
    if (
      SYSTEM_DEMO_IDS.has(id) ||
      invoice.startsWith('DEMO-') ||
      (email.startsWith('demo.') && email.endsWith('@kasirakun.id')) ||
      notes.includes('akun demo otomatis untuk jenis usaha') ||
      notes.startsWith('demo ')
    ) {
      return 'SYSTEM_BUILT_IN';
    }
    return 'USER_REGISTERED';
  }

  // 4. Simulation accounts: cust-sim-* without onboarding note came from Master Admin generator
  if (scope === 'SIMULATION') {
    if (id.startsWith('cust-sim-') && !notes.includes('onboarding')) {
      return 'ADMIN_CREATED';
    }
    return 'USER_REGISTERED';
  }

  // 5. Real customer accounts default to user self-registered
  return 'USER_REGISTERED';
}

export function getOriginGroupHeading(
  scope: 'REAL' | 'SIMULATION' | 'DEMO' | 'MASTER',
  origin: AccountOrigin,
): { title: string; subtitle: string } {
  if (scope === 'DEMO') {
    if (origin === 'USER_REGISTERED') {
      return {
        title: 'Akun Demo Pendaftaran User',
        subtitle: 'Akun uji coba yang didaftarkan sendiri oleh calon pelanggan UMKM.',
      };
    }
    if (origin === 'ADMIN_CREATED') {
      return {
        title: 'Akun Demo Buatan Master Admin',
        subtitle: 'Akun demo khusus yang dibuat manual oleh Master Admin untuk presentasi atau prospek.',
      };
    }
    return {
      title: 'Akun Demo Bawaan Sistem (Uji Master Admin)',
      subtitle: 'Akun contoh bawaan 22 bidang UMKM untuk pengujian fitur dan simulasi oleh Master Admin.',
    };
  }

  if (scope === 'SIMULATION') {
    if (origin === 'USER_REGISTERED') {
      return {
        title: 'Akun Simulasi Pendaftaran User',
        subtitle: 'Workspace latihan bersih yang dimulai sendiri oleh pengguna lewat halaman onboarding.',
      };
    }
    if (origin === 'ADMIN_CREATED') {
      return {
        title: 'Akun Simulasi Buatan Master Admin',
        subtitle: 'Workspace latihan bersih dari nol yang dibuat oleh Master Admin untuk pengujian alur penuh.',
      };
    }
    return {
      title: 'Akun Simulasi Bawaan Sistem',
      subtitle: 'Akun simulasi standar yang disediakan sistem.',
    };
  }

  if (scope === 'MASTER') {
    if (origin === 'SYSTEM_BUILT_IN') {
      return {
        title: 'Master Admin Utama (Bawaan Sistem)',
        subtitle: 'Akun pemilik platform bawaan sistem (email utama & Google Owner).',
      };
    }
    return {
      title: 'Master Admin Tambahan (Dibuat Admin)',
      subtitle: 'Akun administrator tambahan yang ditambahkan melalui Konsol Master.',
    };
  }

  // REAL
  if (origin === 'ADMIN_CREATED') {
    return {
      title: 'Akun Real Dibuat Master Admin',
      subtitle: 'Akun pelanggan aktif yang diprovisikan langsung oleh Master Admin.',
    };
  }
  if (origin === 'SYSTEM_BUILT_IN') {
    return {
      title: 'Akun Real Bawaan Sistem',
      subtitle: 'Akun usaha standar bawaan sistem.',
    };
  }
  return {
    title: 'Akun Real Pendaftaran User (Pelanggan Mandiri)',
    subtitle: 'Pelanggan UMKM yang mendaftar dan berlangganan langsung melalui halaman pendaftaran.',
  };
}
