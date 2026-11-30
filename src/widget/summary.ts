import { format } from 'date-fns';
import {
  budgetStatus,
  compareWithPreviousMonth,
  entriesInMonth,
  monthOf,
  spentByTag,
  topWithOther,
  totals,
  OTHER_ID,
} from '../domain/calc';
import { parseLocalDate } from '../domain/dates';
import { formatPaise } from '../domain/money';
import type { Account, Entry, LocalDate, Paise, Settings, Tag } from '../domain/types';

/**
 * Everything the iPhone widget shows (design W2, lock screen L3), worked out
 * with the same calculation code as the website so the numbers always match.
 * Pure: no Scriptable, no network.
 */

export interface WidgetData {
  /** At least this month and last month; deleted entries may be included. */
  entries: Entry[];
  tags: Tag[];
  accounts: Account[];
  settings: Settings;
}

export interface Segment {
  name: string;
  color: string;
  amountPaise: Paise;
  label: string;
}

export interface WidgetView {
  /** "November" */
  monthName: string;
  actuallySpentPaise: Paise;
  actuallySpent: string;
  /** Tag ribbon: top five tags and Other, by main tag. */
  ribbon: Segment[];
  /** Top tags for the legend and the large widget's bars, Other excluded. */
  topTags: Segment[];
  budget: {
    usedPercent: number;
    monthGonePercent: number | null;
    left: string;
    total: string;
    perDay: string | null;
  } | null;
  /** "₹1,751 less than October", or null when last month had nothing. */
  comparison: string | null;
  dayOfMonth: number;
  /** For the small widget's footer: "35% of budget · day 11" or "day 11". */
  footer: string;
  today: { total: string; count: number };
}

const OTHER_COLOR = '#D8D6E8';

export function widgetView(data: WidgetData, today: LocalDate): WidgetView {
  const month = monthOf(today);
  const inMonth = entriesInMonth(data.entries, month);
  const sums = totals(inMonth, data.accounts);
  const budget = budgetStatus(
    sums.actuallySpentPaise,
    data.settings.monthlyBudgetPaise,
    month,
    today,
  );
  const comparison = compareWithPreviousMonth(data.entries, data.accounts, month, today);
  const tags = new Map(data.tags.map((t) => [t.id, t]));
  const segment = (id: string, amountPaise: Paise): Segment => {
    const tag = tags.get(id);
    return {
      name: id === OTHER_ID ? 'Other' : (tag?.name ?? 'Unknown'),
      color: id === OTHER_ID ? OTHER_COLOR : (tag?.color ?? '#C9C9D6'),
      amountPaise,
      label: formatPaise(amountPaise),
    };
  };
  const ribbon = topWithOther(spentByTag(inMonth)).map((s) => segment(s.id, s.amountPaise));
  const todayEntries = inMonth.filter((e) => e.date === today && e.deletedAt === null);
  const todaySpent = totals(todayEntries, data.accounts).spentPaise;
  const dayOfMonth = Number(today.slice(8, 10));
  const previousName = format(parseLocalDate(`${comparison.previousMonth}-01`), 'MMMM');
  const diff = comparison.differencePaise;

  return {
    monthName: format(parseLocalDate(`${month}-01`), 'MMMM'),
    actuallySpentPaise: sums.actuallySpentPaise,
    actuallySpent: formatPaise(sums.actuallySpentPaise),
    ribbon,
    topTags: ribbon.filter((s) => s.name !== 'Other'),
    budget: budget
      ? {
          usedPercent: budget.usedPercent,
          monthGonePercent: budget.monthGonePercent,
          left: formatPaise(Math.max(0, budget.leftPaise)),
          total: formatPaise(budget.budgetPaise),
          perDay:
            budget.leftPerDayPaise !== null && budget.leftPaise > 0
              ? formatPaise(budget.leftPerDayPaise)
              : null,
        }
      : null,
    comparison:
      comparison.previousPaise === 0
        ? null
        : diff === 0
          ? `The same as ${previousName}`
          : `${formatPaise(Math.abs(diff))} ${diff < 0 ? 'less' : 'more'} than ${previousName}`,
    dayOfMonth,
    footer: budget ? `${budget.usedPercent}% of budget · day ${dayOfMonth}` : `Day ${dayOfMonth}`,
    today: { total: formatPaise(todaySpent), count: todayEntries.length },
  };
}
