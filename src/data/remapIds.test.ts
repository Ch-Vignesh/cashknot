import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, DEFAULT_TAGS } from '../db/defaults';
import type { Snapshot } from './backend';
import { isUuid, remapForAccount } from './remapIds';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const now = '2026-11-30T10:00:00.000Z';

const account: Snapshot = {
  accounts: [],
  tags: DEFAULT_TAGS.map((t, i) => ({ ...t, id: uuid(100 + i) })),
  entries: [],
  repeatRules: [],
  settings: DEFAULT_SETTINGS,
};

describe('remapForAccount', () => {
  it('maps the browser’s default tags onto the account’s by name, and Unknown onto Unknown', () => {
    const out = remapForAccount({ ...account, tags: [...DEFAULT_TAGS] }, account);
    expect(out.tags.map((t) => t.id)).toEqual(account.tags.map((t) => t.id));
  });

  it('gives non-UUID ids fresh UUIDs and keeps every reference pointing the right way', () => {
    const incoming: Snapshot = {
      accounts: [
        {
          id: 'cash',
          name: 'Cash',
          type: 'cash',
          isSavings: false,
          color: '#2BC48A',
          archived: false,
          sortOrder: 0,
        },
      ],
      tags: [
        ...DEFAULT_TAGS,
        {
          id: 'health',
          name: 'Health',
          color: '#5EE0D0',
          isSystem: false,
          archived: false,
          sortOrder: 9,
        },
      ],
      repeatRules: [
        {
          id: 'gym',
          template: {
            kind: 'spent',
            amountPaise: 100000,
            title: 'Gym',
            accountId: 'cash',
            via: null,
            tagIds: ['health'],
          },
          frequency: 'monthly',
          dayOfMonth: 1,
          month: null,
          startDate: '2026-10-01',
          endDate: null,
          paused: false,
        },
      ],
      entries: [
        {
          id: 'e1',
          kind: 'spent',
          amountPaise: 100000,
          title: 'Gym',
          date: '2026-10-01',
          accountId: 'cash',
          via: null,
          tagIds: ['health', 'food', 'health'],
          repeatRuleId: 'gym',
          periodKey: '2026-10',
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      settings: { ...DEFAULT_SETTINGS, lastUsedAccountId: 'cash' },
    };
    const out = remapForAccount(incoming, account);
    const cash = out.accounts[0]!.id;
    const health = out.tags.find((t) => t.name === 'Health')!.id;
    const food = account.tags.find((t) => t.name === 'Food')!.id;
    expect([cash, health, out.repeatRules[0]!.id, out.entries[0]!.id].every(isUuid)).toBe(true);
    expect(out.repeatRules[0]!.template).toMatchObject({ accountId: cash, tagIds: [health] });
    expect(out.entries[0]).toMatchObject({
      accountId: cash,
      tagIds: [health, food],
      repeatRuleId: out.repeatRules[0]!.id,
    });
    expect(out.settings.lastUsedAccountId).toBe(cash);
  });

  it('reuses accounts with the same name and type, and keeps ids the account already has', () => {
    const current: Snapshot = {
      ...account,
      accounts: [
        {
          id: uuid(1),
          name: 'SBI',
          type: 'bank',
          isSavings: false,
          color: '#3DB2FF',
          archived: false,
          sortOrder: 0,
        },
      ],
    };
    const out = remapForAccount(
      {
        ...current,
        accounts: [
          {
            id: uuid(9),
            name: ' sbi ',
            type: 'bank',
            isSavings: false,
            color: '#3DB2FF',
            archived: false,
            sortOrder: 0,
          },
          {
            id: uuid(10),
            name: 'SBI',
            type: 'credit',
            isSavings: false,
            color: '#3DB2FF',
            archived: false,
            sortOrder: 1,
          },
        ],
      },
      current,
    );
    expect(out.accounts.map((a) => a.id)).toEqual([uuid(1), uuid(10)]);
  });

  it('keeps the account’s Unknown tag when the incoming data has none', () => {
    const out = remapForAccount({ ...account, tags: [] }, account);
    expect(out.tags).toEqual([account.tags.find((t) => t.isSystem)]);
  });
});
