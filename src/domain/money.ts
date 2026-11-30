import type { Paise } from './types';

/**
 * Money is stored as integer paise (₹340 = 34000). These helpers convert
 * between what people type, what we store, and what we show, using integer
 * arithmetic only. No floating-point math touches an amount.
 */

export type ParseAmountResult =
  | { ok: true; paise: Paise }
  | { ok: false; reason: 'empty' | 'invalid' | 'too-many-decimals' | 'not-positive' | 'too-large' };

const AMOUNT_PATTERN = /^(\d+)(?:\.(\d*))?$/;

/**
 * Parse a typed rupee amount such as "340", "340.5", "1,240" or "₹1,00,000"
 * into paise. The amount must be above zero with at most two decimals.
 */
export function parseAmount(input: string): ParseAmountResult {
  const cleaned = input.trim().replace(/^₹/, '').replace(/[,\s]/g, '');
  if (cleaned === '') return { ok: false, reason: 'empty' };

  const match = AMOUNT_PATTERN.exec(cleaned);
  if (!match) return { ok: false, reason: 'invalid' };

  const [, rupeesPart = '', decimalsPart = ''] = match;
  if (decimalsPart.length > 2) return { ok: false, reason: 'too-many-decimals' };

  const rupees = Number(rupeesPart);
  const paisePart = Number(decimalsPart.padEnd(2, '0'));
  const paise = rupees * 100 + paisePart;

  if (!Number.isSafeInteger(paise)) return { ok: false, reason: 'too-large' };
  if (paise <= 0) return { ok: false, reason: 'not-positive' };
  return { ok: true, paise };
}

const rupeeGrouping = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/**
 * Short labels for calendar cells and chart bars: "340", "1.5k", "24.3k",
 * "1.2L" (lakh). Whole rupees only; the full amount is always shown elsewhere.
 */
export function formatCompactPaise(paise: Paise): string {
  const rupees = Math.round(Math.abs(paise) / 100);
  const sign = paise < 0 ? '−' : '';
  const oneDecimal = (value: number) => String(Math.round(value * 10) / 10);
  if (rupees >= 100_000) return `${sign}${oneDecimal(rupees / 100_000)}L`;
  if (rupees >= 1_000) return `${sign}${oneDecimal(rupees / 1_000)}k`;
  return `${sign}${rupees}`;
}

/** What a screen reader should say: "340 rupees", "340 rupees 50 paise", "minus 469 rupees". */
export function spokenPaise(paise: Paise): string {
  const abs = Math.abs(paise);
  const fraction = abs % 100;
  const rupees = (abs - fraction) / 100;
  const words = `${rupeeGrouping.format(rupees)} ${rupees === 1 ? 'rupee' : 'rupees'}${
    fraction ? ` ${fraction} paise` : ''
  }`;
  return paise < 0 ? `minus ${words}` : words;
}

/** Amount as typed in a form: 34050 → "340.50", 34000 → "340". */
export function paiseToInput(paise: Paise): string {
  const fraction = paise % 100;
  const rupees = (paise - fraction) / 100;
  return fraction === 0 ? String(rupees) : `${rupees}.${String(fraction).padStart(2, '0')}`;
}

/**
 * Format paise for display: whole rupees when paise are zero, otherwise two
 * decimals, with Indian digit grouping. Negative amounts keep their minus sign.
 *
 *   formatPaise(10000000) → "₹1,00,000"
 *   formatPaise(34050)    → "₹340.50"
 *   formatPaise(-46900)   → "−₹469"
 */
export function formatPaise(paise: Paise): string {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(`Amount must be a whole number of paise, got ${paise}`);
  }
  const abs = Math.abs(paise);
  const fraction = abs % 100;
  const rupees = (abs - fraction) / 100;
  const decimals = fraction === 0 ? '' : `.${String(fraction).padStart(2, '0')}`;
  const sign = paise < 0 ? '−' : '';
  return `${sign}₹${rupeeGrouping.format(rupees)}${decimals}`;
}
