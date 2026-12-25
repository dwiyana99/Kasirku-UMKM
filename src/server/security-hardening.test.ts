import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isNeonWarm } from '../lib/prisma.ts';
import {
  allowsCatalogItemPhotoUpload,
  allowsDeliveryProofUpload,
  allowsRoomShowcasePhotoUpload,
} from '../lib/catalog/media-upload-policy.ts';
import {
  DEFAULT_BACKUP_TIMEZONE,
  DEFAULT_WORKSPACE_SYNC_POLICY,
  getBackupTimezoneOffsetHours,
  getBackupTimezoneShortLabel,
} from '../lib/offline/daily-backup-scheduler.ts';
import { buildExcelWorkbookXml } from '../lib/export/excel-spreadsheet.ts';

describe('Security, Neon Economy & Platform Policy Hardening', () => {
  it('isNeonWarm() returns false when DB is cold and does not wake Postgres', () => {
    assert.equal(isNeonWarm(60_000), false);
  });

  it('allowsDeliveryProofUpload() is strictly false so receipts/proofs remain closed', () => {
    assert.equal(allowsDeliveryProofUpload(), false);
  });

  it('allowsCatalogItemPhotoUpload() & allowsRoomShowcasePhotoUpload() scope photos strictly to visual verticals', () => {
    assert.equal(allowsCatalogItemPhotoUpload('RESTORAN'), true);
    assert.equal(allowsCatalogItemPhotoUpload('KEDAI_MAKAN'), true);
    assert.equal(allowsCatalogItemPhotoUpload('HOMESTAY_VILLA'), true);
    assert.equal(allowsCatalogItemPhotoUpload('FREELANCE'), true);
    assert.equal(allowsCatalogItemPhotoUpload('WARUNG_SEMBAKO'), false);
    assert.equal(allowsCatalogItemPhotoUpload('TOKO_RETAIL'), false);

    assert.equal(allowsRoomShowcasePhotoUpload('KOST_KONTRAKAN'), true);
    assert.equal(allowsRoomShowcasePhotoUpload('HOMESTAY_VILLA'), true);
    assert.equal(allowsRoomShowcasePhotoUpload('WARUNG_SEMBAKO'), false);
  });

  it('DEFAULT_WORKSPACE_SYNC_POLICY locks default backup schedule to 00:00 WITA (UTC+8) in DAILY_SCHEDULED mode', () => {
    assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.mode, 'DAILY_SCHEDULED');
    assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.dailyBackupHour, 0);
    assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.dailyBackupMinute, 0);
    assert.equal(DEFAULT_WORKSPACE_SYNC_POLICY.timezone, DEFAULT_BACKUP_TIMEZONE);
    assert.equal(DEFAULT_BACKUP_TIMEZONE, 'Asia/Makassar');
    assert.equal(getBackupTimezoneOffsetHours('Asia/Makassar'), 8);
    assert.equal(getBackupTimezoneShortLabel('Asia/Makassar'), 'WITA');
  });

  it('buildExcelWorkbookXml neutralizes spreadsheet formula injection in log exports', () => {
    const xml = buildExcelWorkbookXml([
      {
        name: 'Log Aktivitas',
        headers: ['Waktu', 'Keterangan'],
        rows: [['2026-04-10', '=CMD|"/C calc"!A0']],
      },
    ]);
    assert.ok(xml.includes('&apos;='), 'Formula prefix must be neutralized with XML-escaped leading apostrophe');
    assert.ok(xml.includes('Log Aktivitas'));
  });
});
