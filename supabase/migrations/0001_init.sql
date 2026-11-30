-- CashKnot database, version 1.
--
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- It's safe to read top to bottom: tables, then security rules, then the
-- trigger that gives every new user their default tags and settings.
--
-- Mirrors the data model in the build spec (entries, accounts, tags, repeat
-- rules, settings). Money is whole paise in bigint; dates are local calendar
-- dates (`date`, sent as YYYY-MM-DD), never timestamps.
--
-- Never edit this file after it has run on the live project. Add
-- 0002_….sql with the change instead, so every change is a migration.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Accounts: SBI, Credit card, Amazon Pay Wallet, Cash…
-- ---------------------------------------------------------------------------

create table public.accounts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  type        text not null check (type in ('bank', 'credit', 'paylater', 'wallet', 'cash')),
  is_savings  boolean not null default false,
  color       text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  archived    boolean not null default false,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Only bank accounts can be savings accounts.
  constraint accounts_savings_is_bank check (not is_savings or type = 'bank'),
  -- Lets entries point at (user_id, id), so an entry can only use its owner's accounts.
  constraint accounts_user_id_id_key unique (user_id, id)
);

create index accounts_user_sort_idx on public.accounts (user_id, sort_order);

-- ---------------------------------------------------------------------------
-- Tags: Food, Groceries… and the system tag Unknown
-- ---------------------------------------------------------------------------

create table public.tags (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  color       text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  -- True only for Unknown, which can't be removed or archived.
  is_system   boolean not null default false,
  archived    boolean not null default false,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint tags_system_not_archived check (not (is_system and archived))
);

create index tags_user_sort_idx on public.tags (user_id, sort_order);
-- One Unknown tag per user.
create unique index tags_one_system_per_user on public.tags (user_id) where is_system;

-- ---------------------------------------------------------------------------
-- Repeat rules: Netflix monthly on the 14th, savings transfer on the 1st…
-- ---------------------------------------------------------------------------

create table public.repeat_rules (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The entry to create: kind, amount_paise, title, account ids, via, tag_ids, received_type.
  template      jsonb not null,
  frequency     text not null check (frequency in ('monthly', 'yearly')),
  -- Clamped to the month's last day when the month is shorter.
  day_of_month  smallint not null check (day_of_month between 1 and 31),
  -- Yearly rules only.
  month         smallint check (month between 1 and 12),
  start_date    date not null,
  end_date      date,
  paused        boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint repeat_rules_month_only_yearly check ((frequency = 'yearly') = (month is not null)),
  constraint repeat_rules_dates check (end_date is null or end_date >= start_date),
  constraint repeat_rules_user_id_id_key unique (user_id, id)
);

-- ---------------------------------------------------------------------------
-- Entries: one spending, money in, or transfer
-- ---------------------------------------------------------------------------

create table public.entries (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind             text not null check (kind in ('spent', 'received', 'transfer')),
  -- Whole paise: ₹340 is 34000.
  amount_paise     bigint not null check (amount_paise > 0),
  -- Optional; the list shows the tag name when empty.
  title            text not null default '' check (char_length(title) <= 120),
  -- Local calendar date, so an 11 pm entry stays on its day.
  date             date not null,
  -- Spent: paid from. Received: received in. Null for transfers.
  account_id       uuid,
  -- Payment app such as Google Pay; only for bank accounts.
  via              text check (via is null or char_length(via) between 1 and 40),
  received_type    text check (received_type in ('cashback', 'refund', 'income')),
  from_account_id  uuid,
  to_account_id    uuid,
  -- Spent only. First tag is the main tag; Unknown when none is picked.
  tag_ids          uuid[] not null default '{}',
  repeat_rule_id   uuid,
  -- 2026-11 for monthly rules, 2026 for yearly.
  period_key       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- Soft delete: used for Undo, and so a deleted repeat isn't created again.
  deleted_at       timestamptz,

  foreign key (user_id, account_id) references public.accounts (user_id, id),
  foreign key (user_id, from_account_id) references public.accounts (user_id, id),
  foreign key (user_id, to_account_id) references public.accounts (user_id, id),
  foreign key (user_id, repeat_rule_id) references public.repeat_rules (user_id, id),

  constraint entries_shape check (
    (kind = 'spent'
      and account_id is not null and received_type is null
      and from_account_id is null and to_account_id is null
      and cardinality(tag_ids) >= 1)
    or (kind = 'received'
      and account_id is not null and received_type is not null
      and from_account_id is null and to_account_id is null
      and cardinality(tag_ids) = 0)
    or (kind = 'transfer'
      and account_id is null and via is null and received_type is null
      and from_account_id is not null and to_account_id is not null
      and from_account_id <> to_account_id
      and cardinality(tag_ids) = 0)
  ),
  constraint entries_repeat_period check ((repeat_rule_id is null) = (period_key is null))
);

create index entries_user_date_idx on public.entries (user_id, date);
create index entries_user_kind_date_idx on public.entries (user_id, kind, date);
create index entries_account_idx on public.entries (account_id);
create index entries_from_account_idx on public.entries (from_account_id);
create index entries_to_account_idx on public.entries (to_account_id);
-- The repeat engine creates each period once, even if the entry was deleted later.
create unique index entries_rule_period_key on public.entries (repeat_rule_id, period_key)
  where repeat_rule_id is not null;

-- ---------------------------------------------------------------------------
-- Settings: one row per user
-- ---------------------------------------------------------------------------

create table public.settings (
  user_id               uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  currency              text not null default 'INR' check (currency = 'INR'),
  number_format         text not null default 'en-IN',
  monthly_budget_paise  bigint check (monthly_budget_paise is null or monthly_budget_paise > 0),
  -- 0 = Sunday, as in the design.
  week_starts_on        smallint not null default 0 check (week_starts_on between 0 and 6),
  payment_apps          text[] not null default array['Google Pay', 'PhonePe', 'Debit card', 'Net banking'],
  last_used_account_id  uuid,
  -- Single-letter keyboard shortcuts (WCAG 2.1.4 says they must be switchable off).
  shortcuts_enabled     boolean not null default true,
  -- First-run setup finished or skipped.
  onboarded             boolean not null default false,
  last_backup_at        timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at on every change
-- ---------------------------------------------------------------------------

create trigger accounts_updated_at before update on public.accounts
  for each row execute function public.set_updated_at();
create trigger tags_updated_at before update on public.tags
  for each row execute function public.set_updated_at();
create trigger repeat_rules_updated_at before update on public.repeat_rules
  for each row execute function public.set_updated_at();
create trigger entries_updated_at before update on public.entries
  for each row execute function public.set_updated_at();
create trigger settings_updated_at before update on public.settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security: each user sees and changes only their own rows
-- ---------------------------------------------------------------------------

alter table public.accounts enable row level security;
alter table public.tags enable row level security;
alter table public.repeat_rules enable row level security;
alter table public.entries enable row level security;
alter table public.settings enable row level security;

-- `(select auth.uid())` is evaluated once per query rather than once per row.
create policy "Own accounts" on public.accounts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Own tags" on public.tags for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Own repeat rules" on public.repeat_rules for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Own entries" on public.entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Own settings" on public.settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Logged-out visitors get nothing; logged-in users get their own rows via RLS.
revoke all on public.accounts, public.tags, public.repeat_rules, public.entries, public.settings
  from anon;
grant select, insert, update, delete
  on public.accounts, public.tags, public.repeat_rules, public.entries, public.settings
  to authenticated;

-- ---------------------------------------------------------------------------
-- New users start with the default tags and settings
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.settings (user_id) values (new.id);

  insert into public.tags (user_id, name, color, is_system, sort_order) values
    (new.id, 'Food',          '#FF8A3D', false, 0),
    (new.id, 'Groceries',     '#FFC83D', false, 1),
    (new.id, 'Travel',        '#2BC48A', false, 2),
    (new.id, 'Bills',         '#3DB2FF', false, 3),
    (new.id, 'Shopping',      '#FF6FAE', false, 4),
    (new.id, 'Fun',           '#C6E83A', false, 5),
    (new.id, 'Subscriptions', '#A08BFF', false, 6),
    (new.id, 'Personal',      '#E9B48A', false, 7),
    (new.id, 'Unknown',       '#C9C9D6', true,  8);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
