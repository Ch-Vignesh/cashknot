import { format } from 'date-fns';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useData } from '../../data/dataContext';
import {
  defaultAccountNames,
  isAlreadySaved,
  planImport,
  ROLE_ACCOUNTS,
  type AccountNames,
  type PlanRow,
} from '../../data/notesPlan';
import { RECEIVED_TYPES } from '../../domain/calc';
import { parseLocalDate, todayLocal } from '../../domain/dates';
import {
  FAMILY_TAG,
  parseNotes,
  type DraftTarget,
  type NotesResult,
} from '../../domain/notesImport';
import type { ReceivedType } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { useMoney } from '../../ui/money';
import { Notice } from '../../ui/Notice';
import { RECEIVED_LABELS } from '../entries/describe';
import { SettingsHeader } from './parts';
import styles from './ImportNotesPage.module.css';
import settings from './settings.module.css';

const PLACEHOLDER = `october
01-10-2026
195 - eggs - D
2.1 - CB - C
04
2020 - Fuel - CC - D
60000 - savings - CUB bank - No C/D`;

/** One select value per choice: a tag, a kind of money in, or the original move. */
function valueOf(target: DraftTarget): string {
  if (target.kind === 'spent') return `tag:${target.tag}`;
  if (target.kind === 'received') return `in:${target.receivedType}`;
  return 'move';
}

function targetFrom(value: string, original: DraftTarget, current: DraftTarget): DraftTarget {
  if (value === 'move') return original;
  const account = current.kind === 'transfer' ? current.from : current.account;
  if (value.startsWith('tag:')) return { kind: 'spent', tag: value.slice(4), account };
  return { kind: 'received', receivedType: value.slice(3) as ReceivedType, account };
}

interface Row extends PlanRow {
  original: DraftTarget;
  duplicate: boolean;
}

/**
 * Import from notes: paste plain-text notes ("195 - eggs - D"), check what
 * was understood, change anything that's off, then save it all at once.
 */
export function ImportNotesPage() {
  const money = useMoney();
  const { store, state } = useData();
  const ids = { notes: useId(), onlyCheck: useId() };
  const [text, setText] = useState('');
  const [result, setResult] = useState<NotesResult | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [names, setNames] = useState<AccountNames>(() => defaultAccountNames(state.data));
  const [onlyCheck, setOnlyCheck] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tagNames = useMemo(() => {
    const own = state.data.tags.filter((t) => !t.archived).map((t) => t.name);
    const wanted = rows.flatMap((r) => (r.target.kind === 'spent' ? [r.target.tag] : []));
    const extra = [...new Set([FAMILY_TAG, ...wanted])].filter(
      (name) => !own.some((o) => o.toLowerCase() === name.toLowerCase()),
    );
    return { own, extra };
  }, [state.data.tags, rows]);

  function read() {
    const parsed = parseNotes(text, Number(todayLocal().slice(0, 4)));
    setResult(parsed);
    setDone(null);
    setError(null);
    setOnlyCheck(false);
    setRows(
      parsed.drafts.map((draft) => {
        const duplicate = isAlreadySaved(draft, draft.target, state.data);
        return {
          draft,
          target: draft.target,
          original: draft.target,
          include: !duplicate,
          duplicate,
        };
      }),
    );
  }

  const included = rows.filter((r) => r.include);
  const toCheck = rows.filter((r) => r.draft.check && r.include).length;
  const months = useMemo(() => {
    const byMonth = new Map<string, { count: number; out: number; in: number; moved: number }>();
    for (const row of included) {
      const month = row.draft.date.slice(0, 7);
      const sum = byMonth.get(month) ?? { count: 0, out: 0, in: 0, moved: 0 };
      sum.count += 1;
      if (row.target.kind === 'spent') sum.out += row.draft.amountPaise;
      else if (row.target.kind === 'received') sum.in += row.draft.amountPaise;
      else sum.moved += row.draft.amountPaise;
      byMonth.set(month, sum);
    }
    return [...byMonth].sort(([a], [b]) => a.localeCompare(b));
  }, [included]);

  const update = (index: number, patch: Partial<Row>) =>
    setRows((list) => list.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  async function save() {
    setPending(true);
    setError(null);
    try {
      const plan = planImport(rows, state.data, names);
      await store.addImported(plan);
      const count = plan.entries.length;
      setDone(
        `Imported ${count} ${count === 1 ? 'entry' : 'entries'}${
          plan.newAccountNames.length
            ? `, with new accounts: ${plan.newAccountNames.join(', ')}`
            : ''
        }.`,
      );
      setRows([]);
      setResult(null);
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  const visible = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => !onlyCheck || (row.draft.check && row.include));

  return (
    <div className={settings.page}>
      <SettingsHeader
        title="Import from notes"
        back="/accounts/backup"
        backLabel="Back to Backup and data"
      >
        Paste notes with one amount per line, like “195 - eggs - D”. You’ll see everything before
        it’s saved.
      </SettingsHeader>

      {done ? (
        <Notice tone="success" title={done}>
          <p>
            See them on <Link to="/">Home</Link> and in <Link to="/insights">Insights</Link>.
          </p>
        </Notice>
      ) : null}

      <section className={settings.card} aria-labelledby={`${ids.notes}-title`}>
        <h2 id={`${ids.notes}-title`} className={settings.softTitle}>
          Your notes
        </h2>
        <label className={settings.label} htmlFor={ids.notes}>
          Paste one month or several
        </label>
        <textarea
          id={ids.notes}
          className={styles.notes}
          rows={10}
          value={text}
          placeholder={PLACEHOLDER}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
        />
        <p className={settings.mutedSmall}>
          Understands D (money out), C (money in), CB (cashback), CC (credit card), UK (unknown) and
          “No C/D” (moved between your accounts); dates like 01-10-2026, day lines like “04”, and
          month names.
        </p>
        <div className={settings.actions}>
          <Button className={settings.compactPrimary} onClick={read} disabled={text.trim() === ''}>
            Read notes
          </Button>
        </div>
      </section>

      {result ? (
        <>
          <section className={settings.card} aria-labelledby="import-summary">
            <h2 id="import-summary" className={settings.softTitle}>
              What was read
            </h2>
            {months.length === 0 ? (
              <p className={settings.mutedSmall}>
                No amounts found. Check the notes have amounts at the start of lines.
              </p>
            ) : (
              <ul className={styles.months}>
                {months.map(([month, sum]) => (
                  <li key={month}>
                    <span className={styles.monthName}>
                      {format(parseLocalDate(`${month}-01`), 'MMMM yyyy')}
                    </span>
                    <span>
                      {sum.count} entries: {money(sum.out)} out, {money(sum.in)} in
                      {sum.moved ? `, ${money(sum.moved)} moved` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {rows.some((r) => r.duplicate) ? (
              <p className={settings.mutedSmall}>
                {rows.filter((r) => r.duplicate).length} already in CashKnot (same day, amount and
                title), so left out. Tick them to import anyway.
              </p>
            ) : null}
            {result.skipped.length > 0 ? (
              <details className={styles.skipped}>
                <summary>
                  {result.skipped.length} {result.skipped.length === 1 ? 'line' : 'lines'} not read
                </summary>
                <ul>
                  {result.skipped.map((s) => (
                    <li key={s.line}>
                      Line {s.line}: “{s.raw}” · {s.reason}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>

          <section className={settings.card} aria-labelledby="import-accounts">
            <h2 id="import-accounts" className={settings.softTitle}>
              Accounts
            </h2>
            <p className={settings.mutedSmall}>
              Your own accounts with these names are used; any that don’t exist yet are added.
            </p>
            <div className={styles.names}>
              <Field
                label="Plain D and C lines"
                value={names.bank}
                onChange={(e) => setNames({ ...names, bank: e.target.value })}
              />
              <Field
                label="CC (credit card)"
                value={names.card}
                onChange={(e) => setNames({ ...names, card: e.target.value })}
              />
              <Field
                label="Apay (wallet)"
                value={names.wallet}
                onChange={(e) => setNames({ ...names, wallet: e.target.value })}
              />
            </div>
            <p className={settings.mutedSmall}>
              Also used when the notes mention them: {ROLE_ACCOUNTS.payLater.name},{' '}
              {ROLE_ACCOUNTS.slice.name}, and savings accounts {ROLE_ACCOUNTS.cub.name},{' '}
              {ROLE_ACCOUNTS.federal.name}, {ROLE_ACCOUNTS.post.name}.
            </p>
          </section>

          <section className={settings.card} aria-labelledby="import-entries">
            <div className={styles.listHeader}>
              <h2 id="import-entries" className={settings.softTitle}>
                Entries
              </h2>
              <label className={styles.onlyCheck} htmlFor={ids.onlyCheck}>
                <input
                  id={ids.onlyCheck}
                  type="checkbox"
                  className={settings.toggle}
                  checked={onlyCheck}
                  onChange={(e) => setOnlyCheck(e.target.checked)}
                />
                Only the {toCheck} to check
              </label>
            </div>
            <ul className={styles.rows}>
              {visible.map(({ row, index }) => {
                const label =
                  row.draft.title ||
                  (row.target.kind === 'spent'
                    ? row.target.tag
                    : row.target.kind === 'received'
                      ? RECEIVED_LABELS[row.target.receivedType]
                      : 'Move');
                const amount = money(row.draft.amountPaise);
                return (
                  <li
                    key={row.draft.line}
                    className={`${styles.row} ${row.draft.check && row.include ? styles.rowCheck : ''} ${
                      row.include ? '' : styles.rowOff
                    }`}
                  >
                    <input
                      type="checkbox"
                      className={settings.toggle}
                      checked={row.include}
                      aria-label={`Import ${label}, ${amount}, ${row.draft.date}`}
                      onChange={(e) => update(index, { include: e.target.checked })}
                    />
                    <span className={styles.rowDate}>
                      {format(parseLocalDate(row.draft.date), 'd MMM')}
                    </span>
                    <span className={styles.rowTitle}>{label}</span>
                    <span className={styles.rowAmount}>{amount}</span>
                    <select
                      className={styles.rowSelect}
                      aria-label={`What ${label} is`}
                      value={valueOf(row.target)}
                      onChange={(e) =>
                        update(index, {
                          target: targetFrom(e.target.value, row.original, row.target),
                        })
                      }
                    >
                      {row.original.kind === 'transfer' ? (
                        <option value="move">
                          Move: {moveLabel(row.original, names, row.draft.savingsName)}
                        </option>
                      ) : null}
                      <optgroup label="Spending">
                        {tagNames.own.map((name) => (
                          <option key={name} value={`tag:${name}`}>
                            {name}
                          </option>
                        ))}
                        {tagNames.extra.map((name) => (
                          <option key={name} value={`tag:${name}`}>
                            {name} (new tag)
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Money in">
                        {RECEIVED_TYPES.map((type) => (
                          <option key={type} value={`in:${type}`}>
                            {RECEIVED_LABELS[type]}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                    {row.duplicate ? (
                      <span className={styles.rowNote}>Already in CashKnot</span>
                    ) : row.draft.check ? (
                      <span className={styles.rowNote}>{row.draft.check}</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          <div className={styles.footer}>
            {error ? <Notice tone="error" title={error} /> : null}
            <Button
              block
              loading={pending}
              loadingLabel="Importing…"
              disabled={included.length === 0}
              onClick={() => void save()}
            >
              Import {included.length} {included.length === 1 ? 'entry' : 'entries'}
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function moveLabel(target: DraftTarget, names: AccountNames, savingsName?: string): string {
  if (target.kind !== 'transfer') return '';
  const name = (role: keyof typeof ROLE_ACCOUNTS) =>
    role === 'bank' || role === 'card' || role === 'wallet'
      ? names[role] || ROLE_ACCOUNTS[role].name
      : role === 'savings'
        ? (savingsName ?? ROLE_ACCOUNTS.savings.name)
        : ROLE_ACCOUNTS[role].name;
  return `${name(target.from)} → ${name(target.to)}`;
}
