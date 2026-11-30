import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, DEFAULT_TAGS, UNKNOWN_TAG_ID } from './defaults';

describe('default tags', () => {
  it('has the nine tags from the spec, in order', () => {
    expect(DEFAULT_TAGS.map((t) => t.name)).toEqual([
      'Food',
      'Groceries',
      'Travel',
      'Bills',
      'Shopping',
      'Fun',
      'Subscriptions',
      'Personal',
      'Unknown',
    ]);
  });

  it('marks only Unknown as a system tag', () => {
    const system = DEFAULT_TAGS.filter((t) => t.isSystem);
    expect(system.map((t) => t.id)).toEqual([UNKNOWN_TAG_ID]);
  });

  it('gives every tag a unique id and sort order', () => {
    expect(new Set(DEFAULT_TAGS.map((t) => t.id)).size).toBe(DEFAULT_TAGS.length);
    expect(DEFAULT_TAGS.map((t) => t.sortOrder)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('default settings', () => {
  it('uses rupees, Indian grouping and Sunday-first weeks', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      currency: 'INR',
      numberFormat: 'en-IN',
      weekStartsOn: 0,
      monthlyBudgetPaise: null,
      paymentApps: ['Google Pay', 'PhonePe', 'Debit card', 'Net banking'],
    });
  });
});
