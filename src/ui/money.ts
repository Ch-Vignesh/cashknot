import { formatCompactPaise, formatPaise, spokenPaise } from '../domain/money';
import type { Paise } from '../domain/types';
import { useHideAmounts } from './preferences';

/**
 * Formats money for the screen, honouring "Hide amounts". Every amount the
 * interface shows goes through this, so one switch hides them all. Hidden
 * amounts are a fixed-width mask, so their length doesn't hint at the size.
 */
export interface Money {
  (paise: Paise): string;
  /** "1.2k" for calendar cells and chart labels. */
  compact: (paise: Paise) => string;
  /** "340 rupees" for screen readers. */
  spoken: (paise: Paise) => string;
  hidden: boolean;
}

export const MASK = '₹••••';

export function makeMoney(hidden: boolean): Money {
  const money = ((paise: Paise) => (hidden ? MASK : formatPaise(paise))) as Money;
  money.compact = (paise) => (hidden ? '••' : formatCompactPaise(paise));
  money.spoken = (paise) => (hidden ? 'amount hidden' : spokenPaise(paise));
  money.hidden = hidden;
  return money;
}

const VISIBLE = makeMoney(false);
const HIDDEN = makeMoney(true);

export function useMoney(): Money {
  return useHideAmounts() ? HIDDEN : VISIBLE;
}
