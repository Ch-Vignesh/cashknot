/**
 * A small in-memory stand-in for Supabase's REST API (PostgREST), for unit
 * and browser tests. It answers the requests the Supabase backend sends:
 * paged selects filtered by user_id, upserts, and deletes by id. It also
 * enforces the database rules from supabase/migrations/0001_init.sql that
 * the app could break: uuid ids, entries pointing at real accounts and
 * repeats, one Unknown tag per user, one entry per repeat and period, and the
 * entry shape check.
 *
 * No imports, so the browser tests (Node) and unit tests (jsdom) can share it.
 */

export type FakeRow = Record<string, unknown>;

export interface FakeRequest {
  method: string;
  url: string;
  body: string | null;
}

export interface FakeResponse {
  status: number;
  body: string;
}

const TABLES = ['accounts', 'tags', 'repeat_rules', 'entries', 'settings'] as const;
type TableName = (typeof TABLES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the database trigger gives every new user. */
const DEFAULT_TAGS: ReadonlyArray<[string, string]> = [
  ['Food', '#FF8A3D'],
  ['Groceries', '#FFC83D'],
  ['Travel', '#2BC48A'],
  ['Bills', '#3DB2FF'],
  ['Shopping', '#FF6FAE'],
  ['Fun', '#C6E83A'],
  ['Subscriptions', '#A08BFF'],
  ['Personal', '#E9B48A'],
  ['Unknown', '#C9C9D6'],
];

class DbError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface FakeSupabase {
  /** Rows by table, for checks in tests. */
  rows(table: TableName): FakeRow[];
  /** Adds a user's default tags and settings, as the sign-up trigger does. */
  addUser(userId: string): void;
  /** Answers one REST request (path starting with /rest/v1/). */
  handle(request: FakeRequest): FakeResponse;
  /** While true, every request fails as if the network were down. */
  offline: boolean;
  /** How many requests were answered, by method. */
  readonly calls: Record<string, number>;
}

export function createFakeSupabase(): FakeSupabase {
  const db: Record<TableName, FakeRow[]> = {
    accounts: [],
    tags: [],
    repeat_rules: [],
    entries: [],
    settings: [],
  };
  const calls: Record<string, number> = {};

  const keyOf = (table: TableName) => (table === 'settings' ? 'user_id' : 'id');

  function uuid(value: unknown, column: string) {
    if (value === null || value === undefined) return;
    if (typeof value !== 'string' || !UUID.test(value)) {
      throw new DbError(
        400,
        '22P02',
        `invalid input syntax for type uuid: "${String(value)}" (${column})`,
      );
    }
  }

  function check(table: TableName, row: FakeRow, all: FakeRow[]) {
    uuid(row.user_id, 'user_id');
    if (table !== 'settings') uuid(row.id, 'id');
    const sameUser = (r: FakeRow) => r.user_id === row.user_id;

    if (table === 'tags' && row.is_system) {
      const other = all.find((r) => sameUser(r) && r.is_system && r.id !== row.id);
      if (other)
        throw new DbError(
          409,
          '23505',
          'duplicate key value violates unique constraint "tags_one_system_per_user"',
        );
    }
    if (table === 'settings') uuid(row.last_used_account_id, 'last_used_account_id');
    if (table === 'entries') {
      for (const column of ['account_id', 'from_account_id', 'to_account_id', 'repeat_rule_id']) {
        uuid(row[column], column);
      }
      const tagIds = row.tag_ids;
      if (!Array.isArray(tagIds)) throw new DbError(400, '23502', 'null value in column "tag_ids"');
      tagIds.forEach((id) => uuid(id, 'tag_ids'));
      if (typeof row.title !== 'string')
        throw new DbError(400, '23502', 'null value in column "title"');

      // supabase/migrations/0002_more_money_in_kinds.sql
      const receivedTypes = ['cashback', 'refund', 'income', 'salary', 'interest', 'family'];
      if (row.received_type && !receivedTypes.includes(String(row.received_type))) {
        throw new DbError(
          400,
          '23514',
          'new row violates check constraint "entries_received_type_check"',
        );
      }
      const kind = row.kind;
      const n = tagIds.length;
      const shapeOk =
        (kind === 'spent' &&
          row.account_id &&
          !row.received_type &&
          !row.from_account_id &&
          !row.to_account_id &&
          n >= 1) ||
        (kind === 'received' &&
          row.account_id &&
          row.received_type &&
          !row.from_account_id &&
          !row.to_account_id &&
          n === 0) ||
        (kind === 'transfer' &&
          !row.account_id &&
          row.via === null &&
          !row.received_type &&
          row.from_account_id &&
          row.to_account_id &&
          row.from_account_id !== row.to_account_id &&
          n === 0);
      if (!shapeOk)
        throw new DbError(400, '23514', 'new row violates check constraint "entries_shape"');
      if ((row.repeat_rule_id === null) !== (row.period_key === null)) {
        throw new DbError(
          400,
          '23514',
          'new row violates check constraint "entries_repeat_period"',
        );
      }
      const accounts = db.accounts.filter(sameUser).map((a) => a.id);
      for (const column of ['account_id', 'from_account_id', 'to_account_id']) {
        if (row[column] && !accounts.includes(row[column])) {
          throw new DbError(
            409,
            '23503',
            `insert or update on table "entries" violates foreign key constraint (${column})`,
          );
        }
      }
      if (row.repeat_rule_id) {
        if (!db.repeat_rules.some((r) => sameUser(r) && r.id === row.repeat_rule_id)) {
          throw new DbError(
            409,
            '23503',
            'insert or update on table "entries" violates foreign key constraint (repeat_rule_id)',
          );
        }
        const clash = all.find(
          (r) =>
            r.id !== row.id &&
            r.repeat_rule_id === row.repeat_rule_id &&
            r.period_key === row.period_key,
        );
        if (clash)
          throw new DbError(
            409,
            '23505',
            'duplicate key value violates unique constraint "entries_rule_period_key"',
          );
      }
    }
  }

  function parseFilters(params: URLSearchParams) {
    const filters: Array<(row: FakeRow) => boolean> = [];
    for (const [column, raw] of params) {
      if (['select', 'order', 'offset', 'limit', 'on_conflict', 'columns'].includes(column))
        continue;
      if (raw.startsWith('gte.')) {
        const value = raw.slice(4);
        filters.push((row) => String(row[column]) >= value);
      } else if (raw.startsWith('eq.')) {
        const value = raw.slice(3);
        filters.push((row) => String(row[column]) === value);
      } else if (raw.startsWith('in.(') && raw.endsWith(')')) {
        const values = raw
          .slice(4, -1)
          .split(',')
          .map((v) => v.replace(/^"|"$/g, ''));
        filters.push((row) => values.includes(String(row[column])));
      } else {
        throw new DbError(400, 'PGRST100', `fake: unsupported filter ${column}=${raw}`);
      }
    }
    return (row: FakeRow) => filters.every((f) => f(row));
  }

  function select(table: TableName, params: URLSearchParams): FakeRow[] {
    const matches = parseFilters(params);
    let rows = db[table].filter(matches);
    const order = params.get('order');
    if (order) {
      const keys = order.split(',').map((part) => part.split('.')[0] as string);
      rows = [...rows].sort((a, b) => {
        for (const key of keys) {
          const x = a[key] as string | number;
          const y = b[key] as string | number;
          if (x < y) return -1;
          if (x > y) return 1;
        }
        return 0;
      });
    }
    const offset = Number(params.get('offset') ?? 0);
    const limit = params.has('limit') ? Number(params.get('limit')) : 1000;
    rows = rows.slice(offset, offset + Math.min(limit, 1000));
    const columns = params.get('select') ?? '*';
    if (columns === '*') return rows.map((r) => ({ ...r }));
    const wanted = columns.split(',');
    return rows.map((r) => Object.fromEntries(wanted.map((c) => [c, r[c]])));
  }

  function upsert(table: TableName, body: FakeRow | FakeRow[], conflict: string) {
    const incoming = Array.isArray(body) ? body : [body];
    const next = [...db[table]];
    for (const raw of incoming) {
      const row = { ...raw };
      const index = next.findIndex((r) => r[conflict] === row[conflict]);
      const merged = index === -1 ? row : { ...next[index], ...row };
      check(table, merged, next);
      if (index === -1) next.push(merged);
      else next[index] = merged;
    }
    db[table] = next; // all or nothing, like one statement
  }

  function remove(table: TableName, params: URLSearchParams) {
    const matches = parseFilters(params);
    const doomed = db[table].filter(matches);
    if (table === 'accounts' || table === 'repeat_rules') {
      const column =
        table === 'accounts'
          ? ['account_id', 'from_account_id', 'to_account_id']
          : ['repeat_rule_id'];
      const ids = new Set(doomed.map((r) => r.id));
      if (db.entries.some((e) => column.some((c) => ids.has(e[c])))) {
        throw new DbError(
          409,
          '23503',
          `update or delete on table "${table}" violates foreign key constraint`,
        );
      }
    }
    db[table] = db[table].filter((r) => !matches(r));
  }

  const fake: FakeSupabase = {
    offline: false,
    calls,
    rows: (table) => db[table].map((r) => ({ ...r })),

    addUser(userId) {
      DEFAULT_TAGS.forEach(([name, color], i) => {
        db.tags.push({
          id: crypto.randomUUID(),
          user_id: userId,
          name,
          color,
          is_system: name === 'Unknown',
          archived: false,
          sort_order: i,
        });
      });
      db.settings.push({
        user_id: userId,
        currency: 'INR',
        number_format: 'en-IN',
        monthly_budget_paise: null,
        week_starts_on: 0,
        payment_apps: ['Google Pay', 'PhonePe', 'Debit card', 'Net banking'],
        last_used_account_id: null,
        shortcuts_enabled: true,
        onboarded: false,
        last_backup_at: null,
      });
    },

    handle({ method, url, body }) {
      calls[method] = (calls[method] ?? 0) + 1;
      const parsed = new URL(url, 'http://fake.local');
      const table = parsed.pathname.replace(/^.*\/rest\/v1\//, '') as TableName;
      if (!TABLES.includes(table)) {
        return {
          status: 404,
          body: JSON.stringify({
            code: 'PGRST205',
            message: `Could not find the table '${table}'`,
          }),
        };
      }
      try {
        if (method === 'GET')
          return { status: 200, body: JSON.stringify(select(table, parsed.searchParams)) };
        if (method === 'POST') {
          upsert(
            table,
            JSON.parse(body ?? '[]'),
            parsed.searchParams.get('on_conflict') ?? keyOf(table),
          );
          return { status: 201, body: '' };
        }
        if (method === 'DELETE') {
          remove(table, parsed.searchParams);
          return { status: 204, body: '' };
        }
        return { status: 405, body: JSON.stringify({ message: `fake: ${method} not supported` }) };
      } catch (error) {
        if (error instanceof DbError) {
          return {
            status: error.status,
            body: JSON.stringify({
              code: error.code,
              message: error.message,
              details: null,
              hint: null,
            }),
          };
        }
        throw error;
      }
    },
  };
  return fake;
}
