import { describe, expect, it } from 'vitest';
import {
  SAMPLE_ACCOUNTS,
  SAMPLE_ENTRIES,
  SAMPLE_REPEAT_RULES,
  SAMPLE_TAGS,
  sampleSettings,
} from '../domain/sample';
import type { Snapshot } from './backend';
import { needsBackupReminder, parseBackup, toBackupJson, toCsv } from './backup';

const sample: Snapshot = {
  accounts: [...SAMPLE_ACCOUNTS],
  tags: [...SAMPLE_TAGS],
  entries: [...SAMPLE_ENTRIES],
  repeatRules: [...SAMPLE_REPEAT_RULES],
  settings: sampleSettings(),
};

describe('JSON backup', () => {
  it('round-trips every table with a schema version', () => {
    const json = toBackupJson(sample, new Date('2026-11-28T10:00:00Z'));
    expect(JSON.parse(json)).toMatchObject({ app: 'cashknot', schemaVersion: 1 });
    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.snapshot).toEqual(sample);
    expect(parsed.counts).toEqual({
      entries: SAMPLE_ENTRIES.length,
      accounts: 8,
      tags: 9,
      repeatRules: 4,
    });
    expect(parsed.exportedAt).toBe('2026-11-28T10:00:00.000Z');
  });

  it('refuses files that are not CashKnot backups', () => {
    expect(parseBackup('not json')).toMatchObject({ ok: false });
    expect(parseBackup('{"hello":1}')).toMatchObject({
      ok: false,
      error: "This file isn't a CashKnot backup.",
    });
  });

  it('refuses backups from a newer version', () => {
    const json = JSON.stringify({ app: 'cashknot', schemaVersion: 99, data: {} });
    expect(parseBackup(json)).toMatchObject({
      ok: false,
      error: expect.stringContaining('newer version'),
    });
  });

  it('refuses damaged entries, naming which one', () => {
    const broken = JSON.parse(toBackupJson(sample));
    broken.data.entries[2].amountPaise = 12.5;
    expect(parseBackup(JSON.stringify(broken))).toMatchObject({
      ok: false,
      error: 'Entry 3 in this backup is damaged.',
    });
  });

  it('fills in settings fields an older backup lacks', () => {
    const old = JSON.parse(toBackupJson(sample));
    delete old.data.settings.shortcutsEnabled;
    const parsed = parseBackup(JSON.stringify(old));
    expect(parsed.ok && parsed.snapshot.settings.shortcutsEnabled).toBe(true);
  });
});

describe('CSV export', () => {
  const csv = toCsv(sample);
  const lines = csv.trim().split('\r\n');

  it('has the spec’s columns', () => {
    expect(lines[0]).toBe('date,type,amount (₹),title,account,via,from,to,tags,repeats');
  });

  it('writes spending, money in and transfers', () => {
    expect(lines).toContain('2026-11-11,spent,340,Swiggy,Credit card,,,,Food,');
    expect(lines).toContain('2026-11-09,refund,349,Amazon refund,Amazon Pay Wallet,,,,,');
    expect(
      lines.some(
        (l) => l.startsWith('2026-11-10,transfer,8400,') && l.includes(',SBI,Credit card,'),
      ),
    ).toBe(true);
    expect(
      lines.some((l) => l.startsWith('2026-11-01,transfer,5000,') && l.endsWith(',monthly')),
    ).toBe(true);
  });

  it('quotes cells with commas or quotes', () => {
    const tricky: Snapshot = {
      ...sample,
      entries: [{ ...SAMPLE_ENTRIES[0]!, title: 'Dinner, "big" one' }],
    };
    expect(toCsv(tricky)).toContain('"Dinner, ""big"" one"');
  });
});

describe('backup reminder', () => {
  const entries = (count: number, createdAt: string) =>
    Array.from({ length: count }, (_, i) => ({ ...SAMPLE_ENTRIES[0]!, id: `e${i}`, createdAt }));

  it('shows after 30 days with 20+ new entries', () => {
    const snapshot = {
      ...sample,
      entries: entries(20, '2026-11-20T00:00:00Z'),
      settings: { ...sample.settings, lastBackupAt: '2026-10-01T00:00:00Z' },
    };
    expect(needsBackupReminder(snapshot, new Date('2026-11-28T00:00:00Z'))).toBe(true);
  });

  it('stays quiet with a recent backup or few new entries', () => {
    const recent = {
      ...sample,
      entries: entries(50, '2026-11-20T00:00:00Z'),
      settings: { ...sample.settings, lastBackupAt: '2026-11-15T00:00:00Z' },
    };
    expect(needsBackupReminder(recent, new Date('2026-11-28T00:00:00Z'))).toBe(false);
    const few = {
      ...sample,
      entries: entries(19, '2026-11-20T00:00:00Z'),
      settings: { ...sample.settings, lastBackupAt: null },
    };
    expect(needsBackupReminder(few, new Date('2026-11-28T00:00:00Z'))).toBe(false);
  });
});
