import { describe, expect, it } from 'vitest';
import { formatPaise, parseAmount } from './money';

describe('parseAmount', () => {
  it.each([
    ['340', 34000],
    ['340.5', 34050],
    ['340.50', 34050],
    ['0.01', 1],
    ['1,240', 124000],
    ['₹1,00,000', 10000000],
    ['  8400  ', 840000],
    ['12.', 1200],
  ])('parses %j as %i paise', (input, paise) => {
    expect(parseAmount(input)).toEqual({ ok: true, paise });
  });

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['abc', 'invalid'],
    ['-5', 'invalid'],
    ['1e3', 'invalid'],
    ['.5', 'invalid'],
    ['1.2.3', 'invalid'],
    ['1.234', 'too-many-decimals'],
    ['0', 'not-positive'],
    ['0.00', 'not-positive'],
    ['99999999999999999', 'too-large'],
  ])('rejects %j as %s', (input, reason) => {
    expect(parseAmount(input)).toEqual({ ok: false, reason });
  });
});

describe('formatPaise', () => {
  it.each([
    [34000, '₹340'],
    [34050, '₹340.50'],
    [34005, '₹340.05'],
    [1, '₹0.01'],
    [0, '₹0'],
    [1105900, '₹11,059'],
    [10000000, '₹1,00,000'],
    [1234567800, '₹1,23,45,678'],
    [-46900, '−₹469'],
  ])('formats %i paise as %s', (paise, text) => {
    expect(formatPaise(paise)).toBe(text);
  });

  it('refuses fractional paise', () => {
    expect(() => formatPaise(340.5)).toThrow(RangeError);
  });
});
