import {
  accountFromRow,
  entryFromRow,
  entryToRow,
  settingsFromRow,
  tagFromRow,
  type AccountRow,
  type EntryRow,
  type SettingsRow,
  type TagRow,
} from '../data/supabaseRows';
import type { Entry } from '../domain/types';
import type { WidgetData } from './summary';

/**
 * The widget's own small Supabase client. Scriptable has no fetch, so every
 * request goes through `Http`, which the Scriptable side implements with its
 * Request class (and tests with the in-memory fake). Rows are the same as the
 * website's (data/supabaseRows.ts), so both write identical data.
 */

export interface HttpResponse {
  status: number;
  text: string;
}

/** Rejects (throws) when there's no connection. */
export interface Http {
  request(
    method: string,
    url: string,
    headers: Record<string, string>,
    body?: string,
  ): Promise<HttpResponse>;
}

export type WidgetErrorCode = 'offline' | 'signed-out' | 'credentials' | 'server';

export class WidgetError extends Error {
  readonly code: WidgetErrorCode;
  constructor(message: string, code: WidgetErrorCode) {
    super(message);
    this.name = 'WidgetError';
    this.code = code;
  }
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Seconds since 1970, when the access token stops working. */
  expiresAt: number;
  userId: string;
  email: string;
}

const PAGE = 1000;

function parse(text: string): Record<string, unknown> {
  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function createApi(http: Http, supabaseUrl: string, publishableKey: string) {
  const base = supabaseUrl.replace(/\/+$/, '');

  async function send(
    method: string,
    path: string,
    { token, body, prefer }: { token?: string; body?: string; prefer?: string } = {},
  ): Promise<HttpResponse> {
    const headers: Record<string, string> = {
      apikey: publishableKey,
      'Content-Type': 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (prefer) headers.Prefer = prefer;
    let res: HttpResponse;
    try {
      res = await http.request(method, `${base}${path}`, headers, body);
    } catch {
      throw new WidgetError('You’re offline.', 'offline');
    }
    if (!res.status) throw new WidgetError('You’re offline.', 'offline');
    if (res.status === 401) throw new WidgetError('Sign in again.', 'signed-out');
    if (res.status >= 400) {
      const json = parse(res.text);
      throw new WidgetError(
        String(json.message ?? json.msg ?? json.error_description ?? 'Something went wrong.'),
        'server',
      );
    }
    return res;
  }

  async function token(grant: 'password' | 'refresh_token', payload: object): Promise<Session> {
    let res: HttpResponse;
    try {
      res = await send('POST', `/auth/v1/token?grant_type=${grant}`, {
        body: JSON.stringify(payload),
      });
    } catch (error) {
      if (error instanceof WidgetError && error.code === 'server') {
        throw grant === 'password'
          ? new WidgetError('Email or password is incorrect.', 'credentials')
          : new WidgetError('Sign in again.', 'signed-out');
      }
      throw error;
    }
    const json = parse(res.text) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
      user?: { id?: string; email?: string };
    };
    if (!json.access_token || !json.refresh_token || !json.user?.id) {
      throw new WidgetError('Sign in again.', 'signed-out');
    }
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresAt: json.expires_at ?? Math.floor(Date.now() / 1000) + (json.expires_in ?? 3600),
      userId: json.user.id,
      email: json.user.email ?? '',
    };
  }

  async function selectAll<Row>(table: string, query: string, session: Session): Promise<Row[]> {
    const rows: Row[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const res = await send(
        'GET',
        `/rest/v1/${table}?select=*&user_id=eq.${session.userId}${query}&offset=${offset}&limit=${PAGE}`,
        { token: session.accessToken },
      );
      const page = JSON.parse(res.text) as Row[];
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }

  const refresh = (session: Session) =>
    token('refresh_token', { refresh_token: session.refreshToken });

  return {
    signIn: (email: string, password: string) =>
      token('password', { email: email.trim().toLowerCase(), password }),

    refresh,

    /** A session that's good for at least another minute. */
    async fresh(session: Session): Promise<Session> {
      return session.expiresAt - 60 > Date.now() / 1000 ? session : refresh(session);
    },

    /** Entries from `fromDate` on, plus tags, accounts and settings. */
    async load(session: Session, fromDate: string): Promise<WidgetData> {
      const [entries, tags, accounts, settings] = await Promise.all([
        selectAll<EntryRow>('entries', `&date=gte.${fromDate}&order=date.asc,id.asc`, session),
        selectAll<TagRow>('tags', '&order=sort_order.asc,id.asc', session),
        selectAll<AccountRow>('accounts', '&order=sort_order.asc,id.asc', session),
        selectAll<SettingsRow>('settings', '', session),
      ]);
      return {
        entries: entries.map(entryFromRow),
        tags: tags.map(tagFromRow),
        accounts: accounts.map(accountFromRow),
        settings: settingsFromRow(settings[0]),
      };
    },

    async putEntries(session: Session, entries: readonly Entry[]): Promise<void> {
      if (entries.length === 0) return;
      await send('POST', '/rest/v1/entries?on_conflict=id', {
        token: session.accessToken,
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: JSON.stringify(entries.map((e) => entryToRow(e, session.userId))),
      });
    },
  };
}

export type Api = ReturnType<typeof createApi>;
