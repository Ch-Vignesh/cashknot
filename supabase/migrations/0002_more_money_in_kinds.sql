-- CashKnot database, version 2: more kinds of money in.
--
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Adds salary, interest and money from family or friends to the kinds an
-- entry of type "received" can have. Cashback and refunds still lower
-- "actually spent"; the new kinds are money in, shown on their own.
--
-- Safe to run on a project that already has data: it only widens the rule.

alter table public.entries drop constraint if exists entries_received_type_check;

alter table public.entries add constraint entries_received_type_check
  check (received_type in ('cashback', 'refund', 'income', 'salary', 'interest', 'family'));
