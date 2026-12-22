import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePasswordStrength,
  validatePasswordConfirmation,
  validateStrongPassword,
} from './password-policy.ts';

describe('Strong Password Policy', () => {
  it('accepts passwords meeting all 5 requirements', () => {
    const validPasswords = [
      'Demo2026!',
      'Master2026!',
      'TokoBaru#9',
      'Usaha_Aman2026',
      'Kasir@123',
    ];
    for (const pw of validPasswords) {
      const res = validateStrongPassword(pw);
      assert.equal(res.valid, true, `Expected "${pw}" to be valid`);
      assert.equal(res.error, null);
      assert.equal(res.evaluation.passedCount, 5);
    }
  });

  it('rejects passwords missing any individual requirement with clear Indonesian guidance', () => {
    // Too short
    const shortRes = validateStrongPassword('Ab1!xyz');
    assert.equal(shortRes.valid, false);
    assert.equal(shortRes.evaluation.minLength, false);
    assert.ok(shortRes.error?.includes('minimal 8 karakter'));

    // Missing uppercase
    const noUpper = validateStrongPassword('kasir2026!');
    assert.equal(noUpper.valid, false);
    assert.equal(noUpper.evaluation.hasUppercase, false);
    assert.ok(noUpper.error?.includes('huruf besar'));

    // Missing lowercase
    const noLower = validateStrongPassword('KASIR2026!');
    assert.equal(noLower.valid, false);
    assert.equal(noLower.evaluation.hasLowercase, false);
    assert.ok(noLower.error?.includes('huruf kecil'));

    // Missing number
    const noNum = validateStrongPassword('KasirAkun!');
    assert.equal(noNum.valid, false);
    assert.equal(noNum.evaluation.hasNumber, false);
    assert.ok(noNum.error?.includes('angka'));

    // Missing special symbol
    const noSym = validateStrongPassword('KasirAkun2026');
    assert.equal(noSym.valid, false);
    assert.equal(noSym.evaluation.hasSpecialChar, false);
    assert.ok(noSym.error?.includes('simbol'));

    // Space alone must NOT count as a special symbol
    const spaceOnly = evaluatePasswordStrength('Kasir 2026');
    assert.equal(spaceOnly.hasSpecialChar, false);
    assert.equal(spaceOnly.isValid, false);
  });

  it('validates password confirmation match accurately', () => {
    assert.equal(validatePasswordConfirmation('Usaha2026!', '').matched, false);
    assert.equal(validatePasswordConfirmation('Usaha2026!', 'Usaha2026?').matched, false);
    const ok = validatePasswordConfirmation('Usaha2026!', 'Usaha2026!');
    assert.equal(ok.matched, true);
    assert.equal(ok.error, null);
  });
});
