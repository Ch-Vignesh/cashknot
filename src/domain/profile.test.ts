import { describe, expect, it } from 'vitest';
import { checkName, cleanName, firstName, greeting, initialOf, NAME_MAX_LENGTH } from './profile';

describe('cleanName', () => {
  it('trims and collapses spaces', () => {
    expect(cleanName('  Vignesh   C  ')).toBe('Vignesh C');
    expect(cleanName('   ')).toBe('');
  });
});

describe('checkName', () => {
  it('allows an empty name, which removes it', () => {
    expect(checkName('')).toBeNull();
    expect(checkName('   ')).toBeNull();
  });

  it(`refuses names over ${NAME_MAX_LENGTH} characters, counting letters not bytes`, () => {
    expect(checkName('a'.repeat(NAME_MAX_LENGTH))).toBeNull();
    expect(checkName('a'.repeat(NAME_MAX_LENGTH + 1))).toBe('too-long');
    // Telugu letters take several bytes each but still count as one character.
    expect(checkName('వి'.repeat(10))).toBeNull();
  });
});

describe('greeting', () => {
  it('uses the first name', () => {
    expect(firstName('Vignesh Chinthakuntla')).toBe('Vignesh');
    expect(greeting('Vignesh Chinthakuntla')).toBe('Hi, Vignesh');
  });

  it('falls back without a name', () => {
    expect(greeting(null)).toBe('Hi there');
    expect(greeting('  ')).toBe('Hi there');
  });
});

describe('initialOf', () => {
  it('prefers the name, then the email', () => {
    expect(initialOf('vignesh', 'x@example.com')).toBe('V');
    expect(initialOf(null, 'me@example.com')).toBe('M');
    expect(initialOf('', '')).toBe('?');
  });
});
