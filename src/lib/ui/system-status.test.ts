import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ActionDoubleTapGuard,
  buildShareableProofText,
  buildWhatsappProofUrl,
  classifyResponseLatency,
  markAllStagesDone,
  setActiveProcessStage,
  type ProcessStage,
} from './system-status';

test('classifyResponseLatency maps Jakob Nielsen 0.1s, 1s, and 10s thresholds accurately', () => {
  const instant = classifyResponseLatency(45, 'Memproses...');
  assert.equal(instant.tier, 'INSTANT');
  assert.equal(instant.showSpinner, true);
  assert.equal(instant.showProgressHint, false);
  assert.equal(instant.showLongWaitWarning, false);

  const brief = classifyResponseLatency(650, 'Menyimpan transaksi...');
  assert.equal(brief.tier, 'BRIEF');
  assert.equal(brief.showProgressHint, false);
  assert.equal(brief.showLongWaitWarning, false);

  const extended = classifyResponseLatency(3500, 'Menyinkronkan kas...');
  assert.equal(extended.tier, 'EXTENDED');
  assert.equal(extended.showProgressHint, true);
  assert.equal(extended.showLongWaitWarning, false);
  assert.match(extended.statusMessage, /3 dtk/);

  const longWait = classifyResponseLatency(12400, 'Menghubungi gateway...');
  assert.equal(longWait.tier, 'LONG_WAIT');
  assert.equal(longWait.showLongWaitWarning, true);
  assert.match(longWait.statusMessage, /jangan tutup halaman/i);
});

test('ActionDoubleTapGuard blocks rapid double-taps while in flight and during post-submit cooldown', () => {
  const guard = new ActionDoubleTapGuard();

  // First tap acquires lock immediately
  assert.equal(guard.acquire('pos-checkout', 1000), true);
  assert.equal(guard.isLocked('pos-checkout', 1010), true);

  // Rapid second tap 40ms later is blocked
  assert.equal(guard.acquire('pos-checkout', 1040), false);

  // Release with 600ms cooldown
  guard.release('pos-checkout', 600, 1100);
  assert.equal(guard.isLocked('pos-checkout', 1400), true);
  assert.equal(guard.acquire('pos-checkout', 1400), false);

  // After cooldown passes, next legitimate action succeeds
  assert.equal(guard.isLocked('pos-checkout', 1750), false);
  assert.equal(guard.acquire('pos-checkout', 1750), true);
});

test('setActiveProcessStage and markAllStagesDone progress stages deterministically', () => {
  const initial: ProcessStage[] = [
    { id: 'process', label: 'Diproses', state: 'pending' },
    { id: 'send', label: 'Dicatat', state: 'pending' },
    { id: 'done', label: 'Diterima', state: 'pending' },
  ];

  const step2 = setActiveProcessStage(initial, 'send');
  assert.deepEqual(
    step2.map((s) => s.state),
    ['done', 'active', 'pending']
  );

  const failed = setActiveProcessStage(initial, 'send', 'send');
  assert.deepEqual(
    failed.map((s) => s.state),
    ['done', 'error', 'pending']
  );

  const completed = markAllStagesDone(initial);
  assert.deepEqual(
    completed.map((s) => s.state),
    ['done', 'done', 'done']
  );
});

test('buildShareableProofText and buildWhatsappProofUrl format Indonesian proof cleanly', () => {
  const text = buildShareableProofText(
    {
      id: 'proof-1',
      title: 'Pembayaran Berhasil',
      referenceCode: 'POS-2026-0091',
      timestampIso: '2026-12-29T10:15:00.000Z',
      statusLabel: 'Lunas & Jurnal Tercatat',
      amountLabel: 'Total Bayar',
      amountValue: 'Rp85.000',
      details: [
        { label: 'Metode', value: 'Tunai' },
        { label: 'Kembalian', value: 'Rp15.000', mono: true },
      ],
    },
    'Resto Rasa Bali'
  );

  assert.match(text, /\*Resto Rasa Bali\*/);
  assert.match(text, /POS-2026-0091/);
  assert.match(text, /Rp85\.000/);
  assert.match(text, /Kembalian: Rp15\.000/);

  const waUrl = buildWhatsappProofUrl(text, '0812-3456-7890');
  assert.ok(waUrl.startsWith('https://wa.me/6281234567890?text='));
});
