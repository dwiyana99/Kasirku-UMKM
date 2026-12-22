import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCustomerAccountOrigin,
  classifyMasterAccountOrigin,
  getOriginGroupHeading,
} from './account-classification.ts';

describe('Account Origin Classification', () => {
  it('separates built-in system demos from user-registered demos and admin-created demos', () => {
    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'cust-warung-berkah',
        email: 'demo.sembako@kasirakun.id',
        accountScope: 'DEMO',
        isDemoAccount: true,
        lastInvoiceNumber: 'SUB-20261103-5520',
        adminNotes: 'Demo Warung Sembako & Retail',
      }),
      'SYSTEM_BUILT_IN',
    );

    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'cust-demo-laundry',
        email: 'demo.laundry@kasirakun.id',
        accountScope: 'DEMO',
        isDemoAccount: true,
        lastInvoiceNumber: 'DEMO-LAUNDRY',
        adminNotes: 'Akun demo otomatis untuk jenis usaha Laundry',
      }),
      'SYSTEM_BUILT_IN',
    );

    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'cust-demo-reg-abc123',
        email: 'calon.user@gmail.com',
        accountScope: 'DEMO',
        isDemoAccount: true,
        lastInvoiceNumber: 'TRIAL-ABC123',
        adminNotes: 'Registrasi mandiri Demo Trial 7 hari',
      }),
      'USER_REGISTERED',
    );

    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'cust-demo-adm-xyz789',
        email: 'prospek@toko.id',
        accountScope: 'DEMO',
        isDemoAccount: true,
        lastInvoiceNumber: 'ADM-XYZ789',
        adminNotes: 'Akun Demo dibuat Master Admin',
      }),
      'ADMIN_CREATED',
    );
  });

  it('classifies REAL, SIMULATION, and MASTER accounts accurately', () => {
    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'real-cust-123',
        email: 'owner@toko.id',
        accountScope: 'REAL',
        isDemoAccount: false,
        lastInvoiceNumber: 'SUB-2026-001',
        adminNotes: 'Self-registered via Onboarding Wizard (PRO)',
      }),
      'USER_REGISTERED',
    );

    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'cust-real-adm1',
        email: 'vip@toko.id',
        accountScope: 'REAL',
        isDemoAccount: false,
        lastInvoiceNumber: 'ADM-REAL01',
        adminNotes: 'Akun Real dibuat via Master Admin',
      }),
      'ADMIN_CREATED',
    );

    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'cust-sim-abc123',
        email: 'latihan@kasirakun.id',
        accountScope: 'SIMULATION',
        isDemoAccount: false,
        lastInvoiceNumber: 'SIM-001',
        adminNotes: 'Akun Simulasi bersih dari awal',
      }),
      'ADMIN_CREATED',
    );

    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'cust-sim-user1',
        email: 'user.sim@gmail.com',
        accountScope: 'SIMULATION',
        isDemoAccount: false,
        lastInvoiceNumber: 'SIM-USER1',
        adminNotes: 'Simulasi usaha dari awal (Onboarding Rp 0)',
      }),
      'USER_REGISTERED',
    );

    assert.equal(
      classifyMasterAccountOrigin({
        id: 'master-primary-1',
        isPrimaryOwner: true,
      }),
      'SYSTEM_BUILT_IN',
    );
    assert.equal(
      classifyMasterAccountOrigin({
        id: 'master-1700000000-ab12',
        isPrimaryOwner: false,
      }),
      'ADMIN_CREATED',
    );
  });

  it('honors explicit persisted accountOrigin field and provides clear Indonesian headings', () => {
    assert.equal(
      classifyCustomerAccountOrigin({
        id: 'cust-any',
        email: 'any@example.com',
        accountScope: 'DEMO',
        accountOrigin: 'ADMIN_CREATED',
        isDemoAccount: true,
        lastInvoiceNumber: 'INV-1',
        adminNotes: '',
      }),
      'ADMIN_CREATED',
    );
    const heading = getOriginGroupHeading('DEMO', 'SYSTEM_BUILT_IN');
    assert.ok(heading.title.includes('Bawaan Sistem'));
  });
});
