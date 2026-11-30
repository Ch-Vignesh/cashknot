import { useLookups } from '../../data/dataContext';
import { OTHER_ID, type Comparison, type Share } from '../../domain/calc';
import type { EntryTemplate } from '../../domain/types';
import { monthTitle } from '../entries/describe';

/** "₹1,751 less than this time in October", or null when last month had nothing. */
export function comparisonText(
  comparison: Comparison,
  today: string,
  money: (paise: number) => string,
): string | null {
  if (comparison.previousPaise === 0) return null;
  const previous = monthTitle(comparison.previousMonth, today);
  const diff = comparison.differencePaise;
  const against = comparison.throughDay === null ? previous : `this time in ${previous}`;
  if (diff === 0) return `The same as ${against}`;
  return `${money(Math.abs(diff))} ${diff < 0 ? 'less' : 'more'} than ${against}`;
}

/** Name for a repeat rule's entry: its title, else its main tag, else the kind. */
export function templateTitle(
  template: EntryTemplate,
  tagName: (id: string | undefined) => string,
): string {
  if (template.title) return template.title;
  if (template.kind === 'spent') return tagName(template.tagIds[0]);
  return template.kind === 'received' ? 'Money in' : 'Transfer';
}

/** Tag shares with names and colors, "Other" included. */
export function useTagShares(shares: readonly Share[]) {
  const { tagsById } = useLookups();
  return shares.map((share) => {
    const tag = tagsById.get(share.id);
    return {
      id: share.id,
      amountPaise: share.amountPaise,
      name: share.id === OTHER_ID ? 'Other' : (tag?.name ?? 'Unknown'),
      color: share.id === OTHER_ID ? 'var(--ribbon-other)' : (tag?.color ?? 'var(--tag-unknown)'),
    };
  });
}
