import { format } from 'date-fns';
import { isLocalDate, parseLocalDate } from '../../domain/dates';
import type { Account, AccountType, LocalDate, RepeatFrequency } from '../../domain/types';
import { ordinal } from './describe';

export type RepeatChoice = 'never' | RepeatFrequency;

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Bank account',
  credit: 'Credit card',
  paylater: 'Pay later',
  wallet: 'Wallet',
  cash: 'Cash',
};

/** The one-line note under a transfer, by the kind of To account (spec, Add screen). */
export function transferNote(from: Account | undefined, to: Account | undefined): string {
  if (!from || !to) return 'Pick where the money came from and where it went.';
  if (from.id === to.id) return 'Pick two different accounts.';
  if (to.isSavings) return 'Counts as saved. Moving money between your accounts isn’t spending.';
  if (to.type === 'credit' || to.type === 'paylater') {
    return 'Bill payment. Not counted as spending, because each purchase was counted when you made it.';
  }
  if (to.type === 'wallet') {
    return 'Wallet top-up. Spending is counted later, when you pay with the wallet.';
  }
  return 'Moving money between your accounts. Not counted as spending.';
}

export function repeatNote(choice: RepeatChoice, date: LocalDate): string {
  if (choice === 'never' || !isLocalDate(date)) return 'Just this once.';
  const day = parseLocalDate(date).getDate();
  if (choice === 'monthly') {
    const last = day > 28 ? ' (or the month’s last day)' : '';
    return `Adds itself on the ${ordinal(day)} of every month${last}, so you never type it again. Stop it any time from Subscriptions.`;
  }
  return `Adds itself every year on ${format(parseLocalDate(date), 'd MMM')}. Stop it any time from Subscriptions.`;
}
