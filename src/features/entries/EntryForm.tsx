import { addDays } from 'date-fns';
import { useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useData, useLookups, useSnapshot } from '../../data/dataContext';
import { GOT_BACK_TYPES } from '../../domain/calc';
import { isLocalDate, parseLocalDate, toLocalDate } from '../../domain/dates';
import { paiseToInput, parseAmount, type ParseAmountResult } from '../../domain/money';
import type {
  Account,
  AccountType,
  Entry,
  EntryKind,
  LocalDate,
  ReceivedType,
  Tag,
} from '../../domain/types';
import { Button } from '../../ui/Button';
import { AddChip, Chip, Segmented, type SegmentOption } from '../../ui/controls';
import { Field } from '../../ui/Field';
import { AlertIcon, CalendarIcon, ChevronRightIcon } from '../../ui/icons';
import { Notice } from '../../ui/Notice';
import { useToast } from '../../ui/toastContext';
import { RECEIVED_LABELS } from './describe';
import { ACCOUNT_TYPE_LABELS, repeatNote, transferNote, type RepeatChoice } from './entryText';
import styles from './EntryForm.module.css';

const KIND_OPTIONS: readonly SegmentOption<EntryKind>[] = [
  { value: 'spent', label: 'Spent', color: 'var(--primary)' },
  { value: 'received', label: 'Received', color: 'var(--money-in)' },
  { value: 'transfer', label: 'Transfer' },
];

const REPEAT_OPTIONS: readonly SegmentOption<RepeatChoice>[] = [
  { value: 'never', label: 'Never' },
  { value: 'monthly', label: 'Monthly', color: 'var(--primary)' },
  { value: 'yearly', label: 'Yearly', color: 'var(--primary)' },
];

/** Cashback first: it's the most common money in day to day. */
const RECEIVED_TYPES: readonly ReceivedType[] = [
  'cashback',
  'refund',
  'salary',
  'interest',
  'family',
  'income',
];

const SAVE_LABELS: Record<EntryKind, string> = {
  spent: 'Save expense',
  received: 'Save money in',
  transfer: 'Save transfer',
};

const AMOUNT_MESSAGES: Record<Exclude<ParseAmountResult, { ok: true }>['reason'], string> = {
  empty: 'Enter an amount.',
  invalid: 'Enter an amount like 340 or 340.50.',
  'too-many-decimals': 'Use at most two decimals.',
  'not-positive': 'The amount must be above zero.',
  'too-large': 'That amount is too large.',
};

interface FormState {
  kind: EntryKind;
  amount: string;
  title: string;
  accountId: string;
  via: string | null;
  receivedType: ReceivedType;
  fromId: string;
  toId: string;
  /** In the order picked; the first is the main tag. */
  tagIds: string[];
  date: LocalDate;
  repeat: RepeatChoice;
  applyToRule: boolean;
}

function initialState(
  entry: Entry | undefined,
  accounts: readonly Account[],
  lastUsedAccountId: string | null,
  date: LocalDate,
  kind: EntryKind,
): FormState {
  const fallbackAccount =
    (accounts.find((a) => a.id === lastUsedAccountId) ?? accounts[0])?.id ?? '';
  const from = accounts.find((a) => a.type === 'bank' && !a.isSavings) ?? accounts[0];
  const to =
    accounts.find((a) => a.isSavings && a.id !== from?.id) ??
    accounts.find((a) => a.id !== from?.id);
  const base: FormState = {
    kind,
    amount: '',
    title: '',
    accountId: fallbackAccount,
    via: null,
    receivedType: 'cashback',
    fromId: from?.id ?? '',
    toId: to?.id ?? '',
    tagIds: [],
    date,
    repeat: 'never',
    applyToRule: false,
  };
  if (!entry) return base;

  const shared = {
    ...base,
    kind: entry.kind,
    amount: paiseToInput(entry.amountPaise),
    title: entry.title,
    date: entry.date,
  };
  if (entry.kind === 'spent') {
    return { ...shared, accountId: entry.accountId, via: entry.via, tagIds: entry.tagIds };
  }
  if (entry.kind === 'received') {
    return {
      ...shared,
      accountId: entry.accountId,
      via: entry.via,
      receivedType: entry.receivedType,
    };
  }
  return { ...shared, fromId: entry.fromAccountId, toId: entry.toAccountId };
}

interface Problems {
  amount?: string;
  account?: string;
  transfer?: string;
  date?: string;
}

function findProblems(state: FormState, accountsById: ReadonlyMap<string, Account>): Problems {
  const problems: Problems = {};
  const amount = parseAmount(state.amount);
  if (!amount.ok) problems.amount = AMOUNT_MESSAGES[amount.reason];
  if (state.kind === 'transfer') {
    if (!accountsById.has(state.fromId) || !accountsById.has(state.toId)) {
      problems.transfer = 'Pick both accounts.';
    } else if (state.fromId === state.toId) {
      problems.transfer = 'Pick two different accounts.';
    }
  } else if (!accountsById.has(state.accountId)) {
    problems.account = accountsById.size === 0 ? 'Add an account first.' : 'Pick an account.';
  }
  if (!isLocalDate(state.date)) problems.date = 'Pick a date.';
  return problems;
}

function buildEntry(state: FormState, existing: Entry | undefined, unknownTagId: string): Entry {
  const now = new Date().toISOString();
  const amount = parseAmount(state.amount);
  if (!amount.ok) throw new Error('buildEntry called with an invalid amount');
  const base = {
    id: existing?.id ?? crypto.randomUUID(),
    amountPaise: amount.paise,
    title: state.title.trim(),
    date: state.date,
    repeatRuleId: existing?.repeatRuleId ?? null,
    periodKey: existing?.periodKey ?? null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };
  if (state.kind === 'spent') {
    return {
      ...base,
      kind: 'spent',
      accountId: state.accountId,
      via: state.via,
      tagIds: state.tagIds.length > 0 ? state.tagIds : [unknownTagId],
    };
  }
  if (state.kind === 'received') {
    return {
      ...base,
      kind: 'received',
      receivedType: state.receivedType,
      accountId: state.accountId,
      via: state.via,
    };
  }
  return { ...base, kind: 'transfer', fromAccountId: state.fromId, toAccountId: state.toId };
}

export interface EntryFormProps {
  /** Editing this entry; otherwise a new one. */
  entry?: Entry;
  initialDate?: LocalDate;
  initialKind?: EntryKind;
  /** "compact" is desktop Quick add: smaller, selects instead of chips, stays open after saving. */
  variant?: 'full' | 'compact';
  /** After Save (not "Save and add another"), or after Delete (null). */
  onDone?: (saved: Entry | null) => void;
  /** Esc and the close button. */
  onCancel?: () => void;
  /** Mark the amount field so the pop-up focuses it when it opens. */
  autoFocusAmount?: boolean;
  /** Called with the amount input, e.g. so the N shortcut can focus Quick add. */
  amountRef?: (node: HTMLInputElement | null) => void;
}

export function EntryForm({
  entry,
  initialDate,
  initialKind = 'spent',
  variant = 'full',
  onDone,
  onCancel,
  amountRef,
  autoFocusAmount = false,
}: EntryFormProps) {
  const { store, today } = useData();
  const { activeAccounts, accountsById, activeTags, tagsById, unknownTag } = useLookups();
  const { settings } = useSnapshot();
  const toast = useToast();
  const uid = useId();
  const compact = variant === 'compact';

  const [state, setState] = useState<FormState>(() =>
    initialState(
      entry,
      activeAccounts,
      settings.lastUsedAccountId,
      initialDate ?? today,
      initialKind,
    ),
  );
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Account and payment app: one tap away, so the form stays short.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const localAmountRef = useRef<HTMLInputElement | null>(null);

  const update = (patch: Partial<FormState>) => {
    setState((current) => ({ ...current, ...patch }));
    setSavedMessage(null);
  };

  // Archived accounts and tags stay visible on the entry that uses them.
  const accounts = withExtra(activeAccounts, accountsById, entryAccountIds(entry));
  const tags = withExtra(activeTags, tagsById, entry?.kind === 'spent' ? entry.tagIds : []);
  const selectedAccount = accountsById.get(state.accountId);
  const showVia = state.kind !== 'transfer' && selectedAccount?.type === 'bank';
  const problems = submitted ? findProblems(state, accountsById) : {};
  const showDetails = detailsOpen || Boolean(problems.account);
  const detailsSummary = selectedAccount
    ? `${state.kind === 'received' ? 'Into' : 'From'} ${selectedAccount.name}${
        showVia && state.via ? ` via ${state.via}` : ''
      }`
    : 'Pick an account';
  const ids = {
    amount: `${uid}-amount`,
    title: `${uid}-title`,
    account: `${uid}-account`,
    transfer: `${uid}-transfer`,
    tags: `${uid}-tags`,
    date: `${uid}-date`,
  };

  const note =
    state.kind === 'transfer'
      ? transferNote(accountsById.get(state.fromId), accountsById.get(state.toId))
      : state.kind === 'received'
        ? GOT_BACK_TYPES.has(state.receivedType)
          ? 'This lowers what you actually spent this month.'
          : 'This is shown as money in. It doesn’t change your spending.'
        : null;

  async function save(another: boolean) {
    if (pending) return;
    setSubmitted(true);
    setSaveError(null);
    const found = findProblems(state, accountsById);
    const first = (['amount', 'account', 'transfer', 'date'] as const).find((key) => found[key]);
    if (first) {
      document.getElementById(ids[first])?.focus();
      return;
    }
    if (!unknownTag && state.kind === 'spent' && state.tagIds.length === 0) {
      setSaveError('Pick a tag.');
      return;
    }

    const built = buildEntry(state, entry, unknownTag?.id ?? '');
    setPending(true);
    try {
      const saved = await store.saveEntry(built, {
        repeat: !entry && state.repeat !== 'never' ? state.repeat : null,
        applyToRule: Boolean(entry?.repeatRuleId) && state.applyToRule,
      });
      if (another || compact) {
        const label = built.title || (built.kind === 'spent' ? tagName(built.tagIds[0]) : 'entry');
        setState((current) => ({ ...current, amount: '', title: '', repeat: 'never' }));
        setSubmitted(false);
        setSavedMessage(`Saved “${label}”. Ready for the next one.`);
        localAmountRef.current?.focus();
      } else {
        onDone?.(saved);
      }
    } catch {
      setSaveError("Couldn't save. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  function tagName(id: string | undefined) {
    return (id && tagsById.get(id)?.name) || 'entry';
  }

  async function remove() {
    if (!entry) return;
    const title = state.title.trim() || 'entry';
    await store.deleteEntry(entry.id);
    toast.show({
      message: `Deleted “${title}”`,
      actionLabel: 'Undo',
      onAction: () => void store.restoreEntry(entry.id),
    });
    onDone?.(null);
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Escape' && onCancel && !compact) {
      event.preventDefault();
      onCancel();
    }
  };

  const setAmountRef = (node: HTMLInputElement | null) => {
    localAmountRef.current = node;
    amountRef?.(node);
  };

  const toggleTag = (id: string) =>
    update({
      tagIds: state.tagIds.includes(id)
        ? state.tagIds.filter((t) => t !== id)
        : [...state.tagIds, id],
    });

  return (
    <form
      className={compact ? styles.compact : styles.form}
      onSubmit={onSubmit}
      onKeyDown={onKeyDown}
      noValidate
      aria-label={entry ? 'Edit entry' : compact ? 'Quick add' : 'New entry'}
    >
      <Segmented
        label="Type of entry"
        value={state.kind}
        options={KIND_OPTIONS}
        onChange={(kind) => update({ kind })}
        size={compact ? 'sm' : 'md'}
      />

      <div className={compact ? styles.pair : styles.stack}>
        <div className={styles.amountField}>
          <label htmlFor={ids.amount} className={styles.label}>
            Amount
          </label>
          <div
            className={`${compact ? styles.amountBox : styles.amountLine} ${
              problems.amount ? styles.invalid : ''
            } ${state.kind === 'received' ? styles.moneyIn : ''}`}
          >
            <span className={styles.amountPrefix} aria-hidden="true">
              {state.kind === 'received' ? '+₹' : '₹'}
            </span>
            <input
              ref={setAmountRef}
              id={ids.amount}
              className={styles.amountInput}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              data-autofocus={autoFocusAmount ? '' : undefined}
              placeholder="0"
              value={state.amount}
              aria-invalid={problems.amount ? true : undefined}
              aria-describedby={problems.amount ? `${ids.amount}-error` : undefined}
              onChange={(event) => update({ amount: event.target.value })}
            />
          </div>
          <FieldError id={`${ids.amount}-error`} message={problems.amount} />
        </div>

        <Field
          id={ids.title}
          label={state.kind === 'transfer' ? 'Note (optional)' : 'What was it for?'}
          placeholder={compact ? 'Swiggy, petrol…' : 'Swiggy, petrol, rent…'}
          value={state.title}
          maxLength={120}
          autoComplete="off"
          onChange={(event) => update({ title: event.target.value })}
        />
      </div>

      {state.kind === 'received' ? (
        compact ? null : (
          <ChipGroup label="What kind of money in?">
            {RECEIVED_TYPES.map((type) => (
              <Chip
                key={type}
                pressed={state.receivedType === type}
                onClick={() => update({ receivedType: type })}
              >
                {RECEIVED_LABELS[type]}
              </Chip>
            ))}
          </ChipGroup>
        )
      ) : null}

      {state.kind !== 'transfer' ? (
        compact ? (
          <div className={styles.pair}>
            <SelectField
              id={ids.account}
              label={state.kind === 'received' ? 'Received in' : 'Paid from'}
              value={state.accountId}
              error={problems.account}
              onChange={(accountId) => update({ accountId, via: null })}
              options={accounts.map((a) => ({ value: a.id, label: a.name }))}
              placeholder={accounts.length === 0 ? 'No accounts yet' : undefined}
            />
            {showVia ? (
              <SelectField
                id={`${uid}-via`}
                label="Via (optional)"
                value={state.via ?? ''}
                onChange={(via) => update({ via: via || null })}
                options={[
                  { value: '', label: 'None' },
                  ...settings.paymentApps.map((app) => ({ value: app, label: app })),
                ]}
              />
            ) : null}
            {state.kind === 'received' ? (
              <SelectField
                id={`${uid}-rtype`}
                label="Kind of money in"
                value={state.receivedType}
                onChange={(receivedType) => update({ receivedType: receivedType as ReceivedType })}
                options={RECEIVED_TYPES.map((t) => ({ value: t, label: RECEIVED_LABELS[t] }))}
              />
            ) : null}
          </div>
        ) : null
      ) : compact ? (
        <div className={styles.pair}>
          <SelectField
            id={ids.transfer}
            label="From"
            value={state.fromId}
            error={problems.transfer}
            onChange={(fromId) => update({ fromId })}
            options={accounts.map((a) => ({ value: a.id, label: a.name }))}
          />
          <SelectField
            id={`${uid}-to`}
            label="To"
            value={state.toId}
            onChange={(toId) => update({ toId })}
            options={accounts.map((a) => ({ value: a.id, label: a.name }))}
          />
        </div>
      ) : (
        <div className={styles.stack}>
          <ChipGroup label="From" id={ids.transfer} error={problems.transfer}>
            {accounts.map((account) => (
              <Chip
                key={account.id}
                dot={account.color}
                pressed={state.fromId === account.id}
                onClick={() => update({ fromId: account.id })}
              >
                {account.name}
              </Chip>
            ))}
          </ChipGroup>
          <ChipGroup label="To">
            {accounts.map((account) => (
              <Chip
                key={account.id}
                dot={account.color}
                pressed={state.toId === account.id}
                onClick={() => update({ toId: account.id })}
              >
                {account.name}
              </Chip>
            ))}
          </ChipGroup>
        </div>
      )}

      {note ? (
        <p className={state.kind === 'received' ? styles.noteIn : styles.noteMove}>{note}</p>
      ) : null}

      {state.kind === 'spent' ? (
        <ChipGroup
          label="Tags"
          id={ids.tags}
          hint={compact ? undefined : 'The first one you pick is the main tag.'}
        >
          {tags.map((tag) => (
            <Chip
              key={tag.id}
              dot={tag.color}
              fillColor={tag.color}
              size={compact ? 'sm' : 'md'}
              pressed={state.tagIds.includes(tag.id)}
              onClick={() => toggleTag(tag.id)}
            >
              {tag.name}
            </Chip>
          ))}
          <NewTag
            tags={tags}
            size={compact ? 'sm' : 'md'}
            onAdded={(tag) => update({ tagIds: [...state.tagIds, tag.id] })}
          />
        </ChipGroup>
      ) : null}

      <div className={compact ? styles.pair : styles.stack}>
        <DateField
          id={ids.date}
          value={state.date}
          today={today}
          compact={compact}
          error={problems.date}
          onChange={(date) => update({ date })}
        />
        {entry ? null : compact ? (
          <SelectField
            id={`${uid}-repeat`}
            label="Repeat"
            value={state.repeat}
            onChange={(repeat) => update({ repeat: repeat as RepeatChoice })}
            options={REPEAT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
        ) : (
          <div className={styles.group}>
            <p className={styles.label} id={`${uid}-repeat-label`}>
              Repeat
            </p>
            <Segmented
              label="Repeat"
              value={state.repeat}
              options={REPEAT_OPTIONS}
              onChange={(repeat) => update({ repeat })}
            />
            <p className={styles.hint}>{repeatNote(state.repeat, state.date)}</p>
          </div>
        )}
      </div>

      {state.kind !== 'transfer' && !compact ? (
        <div className={styles.details}>
          <button
            type="button"
            className={styles.detailsToggle}
            aria-expanded={showDetails}
            aria-controls={`${uid}-details`}
            onClick={() => setDetailsOpen((open) => !open)}
          >
            <span className={styles.detailsLabel}>More details</span>
            <span className={styles.detailsSummary}>{detailsSummary}</span>
            <ChevronRightIcon
              size={18}
              className={showDetails ? styles.chevronOpen : styles.chevron}
            />
          </button>
          {showDetails ? (
            <div id={`${uid}-details`}>
              <div className={styles.stack}>
                <ChipGroup
                  label={state.kind === 'received' ? 'Received in' : 'Paid from'}
                  id={ids.account}
                  error={problems.account}
                >
                  {accounts.map((account) => (
                    <Chip
                      key={account.id}
                      dot={account.color}
                      pressed={state.accountId === account.id}
                      onClick={() => update({ accountId: account.id, via: null })}
                    >
                      {account.name}
                    </Chip>
                  ))}
                  <NewAccount
                    accounts={accounts}
                    onAdded={(account) => update({ accountId: account.id, via: null })}
                  />
                </ChipGroup>
                {showVia ? (
                  <ChipGroup label="Via (optional)">
                    {settings.paymentApps.map((app) => (
                      <Chip
                        key={app}
                        pressed={state.via === app}
                        onClick={() => update({ via: state.via === app ? null : app })}
                      >
                        {app}
                      </Chip>
                    ))}
                  </ChipGroup>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {entry?.repeatRuleId ? (
        <div className={styles.group}>
          <p className={styles.label}>This entry repeats. Apply your changes to</p>
          <Segmented
            label="Apply changes to"
            value={state.applyToRule ? 'future' : 'this'}
            options={[
              { value: 'this', label: 'Only this one' },
              { value: 'future', label: 'This and future ones', color: 'var(--primary)' },
            ]}
            onChange={(choice) => update({ applyToRule: choice === 'future' })}
          />
        </div>
      ) : null}

      <div className={styles.footer}>
        {savedMessage ? <Notice tone="success" title={savedMessage} /> : null}
        {saveError ? <Notice tone="error" title={saveError} /> : null}
        <Button
          type="submit"
          block
          loading={pending}
          loadingLabel="Saving…"
          className={compact ? styles.compactSave : undefined}
        >
          {entry ? 'Save changes' : SAVE_LABELS[state.kind]}
        </Button>
        {compact ? (
          <p className={styles.hintCenter}>Or press Enter. The form stays open for the next one.</p>
        ) : entry ? (
          <Button variant="ghost" block onClick={() => void remove()} className={styles.delete}>
            Delete entry
          </Button>
        ) : (
          <Button variant="ghost" block onClick={() => void save(true)}>
            Save and add another
          </Button>
        )}
      </div>
    </form>
  );
}

/* ---------- Pieces ---------- */

function entryAccountIds(entry: Entry | undefined): string[] {
  if (!entry) return [];
  return entry.kind === 'transfer' ? [entry.fromAccountId, entry.toAccountId] : [entry.accountId];
}

function withExtra<T extends { id: string }>(
  active: readonly T[],
  byId: ReadonlyMap<string, T>,
  extraIds: readonly string[],
): T[] {
  const list = [...active];
  for (const id of extraIds) {
    const item = byId.get(id);
    if (item && !list.some((existing) => existing.id === id)) list.push(item);
  }
  return list;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className={styles.error}>
      <AlertIcon size={16} />
      <span>{message}</span>
    </p>
  );
}

function ChipGroup({
  label,
  id,
  error,
  hint,
  children,
}: {
  label: string;
  id?: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    <div className={styles.group}>
      <p className={styles.label} id={labelId}>
        {label}
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        id={id}
        tabIndex={id ? -1 : undefined}
        className={styles.chips}
        aria-describedby={error && id ? `${id}-error` : undefined}
      >
        {children}
      </div>
      {hint && !error ? <p className={styles.hint}>{hint}</p> : null}
      {id ? <FieldError id={`${id}-error`} message={error} /> : null}
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  options,
  onChange,
  error,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
}) {
  return (
    <div className={styles.group}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <select
        id={id}
        className={`${styles.select} ${error ? styles.invalid : ''}`}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function DateField({
  id,
  value,
  today,
  compact,
  error,
  onChange,
}: {
  id: string;
  value: LocalDate;
  today: LocalDate;
  compact: boolean;
  error?: string;
  onChange: (date: LocalDate) => void;
}) {
  const yesterday = toLocalDate(addDays(parseLocalDate(today), -1));
  return (
    <div className={styles.group}>
      <label htmlFor={id} className={styles.label}>
        {compact ? 'Date' : 'When'}
      </label>
      <div className={styles.dateRow}>
        {compact ? null : (
          <>
            <Chip pressed={value === today} onClick={() => onChange(today)}>
              Today
            </Chip>
            <Chip pressed={value === yesterday} onClick={() => onChange(yesterday)}>
              Yesterday
            </Chip>
          </>
        )}
        <span className={styles.dateBox}>
          {compact ? null : <CalendarIcon size={18} />}
          <input
            id={id}
            type="date"
            className={styles.dateInput}
            value={value}
            max="2100-12-31"
            aria-invalid={error ? true : undefined}
            onChange={(event) => onChange(event.target.value)}
          />
        </span>
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

const NEW_ACCOUNT_TYPES: readonly AccountType[] = ['bank', 'credit', 'paylater', 'wallet', 'cash'];

/** "+ Account": add an account inline; it's selected straight away. */
function NewAccount({
  accounts,
  onAdded,
}: {
  accounts: readonly Account[];
  onAdded: (a: Account) => void;
}) {
  const { store } = useData();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [savings, setSavings] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the account a name.');
    if (accounts.some((a) => a.name.toLowerCase() === trimmed.toLowerCase())) {
      return setError(`You already have an account called ${trimmed}.`);
    }
    const account = await store.addAccount({ name: trimmed, type, isSavings: savings });
    onAdded(account);
    setOpen(false);
    setName('');
    setSavings(false);
    setError(null);
  }

  return (
    <>
      <AddChip aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Account
      </AddChip>
      {open ? (
        <div className={styles.inlinePanel}>
          <Field
            id={nameId}
            label="New account name"
            placeholder="HDFC, Paytm Wallet…"
            value={name}
            maxLength={60}
            error={error}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void add();
              }
            }}
          />
          <div role="group" aria-label="Account type" className={styles.chips}>
            {NEW_ACCOUNT_TYPES.map((t) => (
              <Chip key={t} size="sm" pressed={type === t} onClick={() => setType(t)}>
                {ACCOUNT_TYPE_LABELS[t]}
              </Chip>
            ))}
          </div>
          {type === 'bank' ? (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={savings}
                onChange={(e) => setSavings(e.target.checked)}
              />
              Savings account: money moved in counts as saved
            </label>
          ) : null}
          <Button className={styles.inlineAdd} onClick={() => void add()}>
            Add and use this account
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** "+ New tag": name only; the color is picked automatically. */
function NewTag({
  tags,
  size,
  onAdded,
}: {
  tags: readonly Tag[];
  size: 'md' | 'sm';
  onAdded: (t: Tag) => void;
}) {
  const { store } = useData();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the tag a name.');
    if (tags.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())) {
      return setError(`There's already a tag called ${trimmed}.`);
    }
    const tag = await store.addTag(trimmed);
    onAdded(tag);
    setOpen(false);
    setName('');
    setError(null);
  }

  return (
    <>
      <AddChip size={size} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        New tag
      </AddChip>
      {open ? (
        <div className={styles.inlineRow}>
          <Field
            id={nameId}
            label="New tag name"
            placeholder="Gifts, pets, rent…"
            value={name}
            maxLength={40}
            error={error}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void add();
              }
            }}
          />
          <Button className={styles.inlineAdd} onClick={() => void add()}>
            Add tag
          </Button>
        </div>
      ) : null}
    </>
  );
}
