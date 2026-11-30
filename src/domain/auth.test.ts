import { describe, expect, it } from 'vitest';
import {
  byteLength,
  checkEmail,
  checkPassword,
  normalizeEmail,
  passwordStrength,
  PASSWORD_MAX_BYTES,
} from './auth';

describe('normalizeEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  Vignesh@Example.COM ')).toBe('vignesh@example.com');
  });
});

describe('checkEmail', () => {
  it.each([['name@example.com'], ['first.last+bills@mail.co.in'], ['  Me@Example.com  ']])(
    'accepts %s',
    (email) => {
      expect(checkEmail(email)).toBeNull();
    },
  );

  it('asks for an email when empty or only spaces', () => {
    expect(checkEmail('')).toBe('empty');
    expect(checkEmail('   ')).toBe('empty');
  });

  it.each([
    ['plainaddress'],
    ['@example.com'],
    ['name@'],
    ['name@example'],
    ['name@example.c'],
    ['name @example.com'],
    ['name@exa mple.com'],
    ['name@@example.com'],
    ['name@.example.com'],
    ['name@example..com'],
  ])('rejects %s', (email) => {
    expect(checkEmail(email)).toBe('invalid');
  });

  it('rejects addresses over 254 characters', () => {
    const email = `${'a'.repeat(250)}@x.in`;
    expect(checkEmail(email)).toBe('too-long');
  });
});

describe('checkPassword', () => {
  const met = (password: string) =>
    Object.fromEntries(checkPassword(password).rules.map((r) => [r.id, r.met]));

  it('accepts 8+ characters with upper, lower and a number', () => {
    expect(checkPassword('Rupee2026').valid).toBe(true);
    expect(checkPassword('Aa345678').valid).toBe(true);
  });

  it('flags each missing rule', () => {
    expect(met('short1A')).toMatchObject({ length: false, uppercase: true, number: true });
    expect(met('alllowercase1')).toMatchObject({ uppercase: false, lowercase: true });
    expect(met('ALLUPPERCASE1')).toMatchObject({ lowercase: false, uppercase: true });
    expect(met('NoNumbersHere')).toMatchObject({ number: false });
    expect(checkPassword('').valid).toBe(false);
  });

  it('allows spaces and symbols, and never trims', () => {
    expect(checkPassword('  My Card 4 ₹ ').valid).toBe(true);
    expect(checkPassword('Pass wo1').valid).toBe(true);
  });

  it('counts characters, not bytes, for the minimum', () => {
    // 7 characters, but more than 8 bytes because ₹ is 3 bytes in UTF-8.
    expect(met('Aa1₹₹₹₹')).toMatchObject({ length: false });
  });

  it('refuses passwords over 72 bytes and only then shows that rule', () => {
    expect(checkPassword('Aa1' + 'x'.repeat(69)).rules.map((r) => r.id)).not.toContain('max');
    expect(checkPassword('Aa1' + 'x'.repeat(69)).valid).toBe(true);

    const tooLong = checkPassword('Aa1' + 'x'.repeat(70));
    expect(tooLong.valid).toBe(false);
    expect(tooLong.rules.at(-1)).toMatchObject({ id: 'max', met: false });
  });

  it('measures the limit in UTF-8 bytes, as bcrypt does', () => {
    expect(byteLength('₹')).toBe(3);
    // 24 rupee signs are 72 bytes; with Aa1 it's 75 bytes.
    expect(byteLength('Aa1' + '₹'.repeat(24))).toBeGreaterThan(PASSWORD_MAX_BYTES);
    expect(checkPassword('Aa1' + '₹'.repeat(24)).valid).toBe(false);
  });
});

describe('passwordStrength', () => {
  it('is weak while a rule is broken', () => {
    expect(passwordStrength('password')).toBe('weak');
    expect(passwordStrength('')).toBe('weak');
  });

  it('is okay for a short valid password', () => {
    expect(passwordStrength('Rupee2026')).toBe('okay');
  });

  it('is strong when long, or 10+ with a symbol', () => {
    expect(passwordStrength('Groceries2026Nov')).toBe('strong');
    expect(passwordStrength('Rupee#2026')).toBe('strong');
  });
});
