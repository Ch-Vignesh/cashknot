# CashKnot

A free, open-source expense tracker for paying in rupees across many accounts and apps: bank
accounts, credit cards, pay later, wallets and UPI apps. Log an expense in seconds, see what you
actually spent after cashback and refunds, and never count a card bill or transfer as spending.

> **Status:** live at https://ch-vignesh.github.io/cashknot/ with login, and your data saved in
> your Supabase account (the same on every device). Without Supabase keys it runs in local mode,
> keeping data in the browser. See [PLAN.md](PLAN.md) for the build plan and checklist.

## Privacy

- You log in with an email and password. Your entries are stored in a
  [Supabase](https://supabase.com) Postgres database, so they follow you to any device.
- Row level security means each account can only ever read and change its own rows. This is
  enforced by the database, not just the app.
- No analytics, no trackers, no ads. Fonts are bundled with the app.

## Run it locally

You need Node.js 22.22 or later (the version in [`.nvmrc`](.nvmrc) is what CI uses) and a free
Supabase project. [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) walks through creating one in
about 10 minutes.

```sh
npm install
cp .env.example .env.local   # then fill in your Supabase URL and publishable key
npm run dev                  # http://localhost:5173
```

| Command            | What it does                                            |
| ------------------ | ------------------------------------------------------- |
| `npm run dev`      | Dev server with hot reload                              |
| `npm run build`    | Type-check, then build the static site into `dist/`     |
| `npm run preview`  | Serve the production build locally                      |
| `npm test`         | Unit and component tests (Vitest, Testing Library)      |
| `npm run test:e2e` | Browser and accessibility tests (Playwright, axe)       |
| `npm run lint`     | ESLint                                                  |
| `npm run format`   | Format everything with Prettier                         |
| `npm run check`    | Type-check, lint, format check and unit tests in one go |

Before your first `npm run test:e2e`, download the browser once: `npx playwright install chromium`.
Browser tests never touch a real Supabase project; they answer its requests themselves.

## Deploy to GitHub Pages

1. Push this repository to GitHub (for example as `cashknot`).
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. In **Settings → Secrets and variables → Actions → Variables**, add `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. In Supabase, add your Pages address to the allowed redirect URLs
   ([step 4 of the setup guide](docs/SUPABASE_SETUP.md#4-where-links-in-emails-may-go)).
5. Push to `main`. The **Deploy to GitHub Pages** workflow runs the checks, builds with the right
   base path (`/<repo-name>/`), and publishes the site.

The workflow copies `index.html` to `404.html`, so reloading a deep link such as
`/<repo-name>/calendar` or opening a password reset link still opens the app.

## Everyday features

- Add or edit an entry in a pop-up on the same page: full screen on phones, a panel on wider
  screens. Esc, the close button or the phone's back gesture closes it.
- **Hide amounts** for using CashKnot in public: one tap (or H on a keyboard) turns every amount
  into ₹••••, and it stays hidden on that device until you show them again.
- **Works offline**: the app opens from a copy kept on the device; changes made offline wait
  (“Offline · 2 waiting to sync”) and upload by themselves when the connection is back.
- **iPhone widget** (Profile and settings → iPhone): a Home Screen and lock screen widget through
  the free Scriptable app, with tap-to-add that also works offline. Built from `widget/scriptable`
  into `dist/widget/cashknot-widget.js` on every deploy; the one-time loader script fetches it, so
  widget fixes arrive with website updates.
- **Import from notes** (Accounts → Backup and data): paste months of plain-text notes like
  “195 - eggs - D”, “2.1 - CB - C” or “60000 - savings - CUB bank - No C/D”, check the preview
  (anything doubtful is marked), and import. Lines already in CashKnot are left out.
- **Export** a full backup (JSON), an Excel workbook (every entry plus a summary per month), or a
  CSV of entries.
- **Money in by kind**: salary, interest, from family or friends, other income, cashback and
  refunds. Only cashback and refunds lower “actually spent”. Insights shows money in by kind,
  and **Find entries** lists a month’s entries for any tag, kind or account.
- The add form keeps the account and payment app behind **More details**, set to the last one
  used.
- **Profile and settings** (the avatar on Home, or the bottom of the sidebar): your name for the
  Home greeting, change password, account info, preferences and log out.
- Light by default on every device. Dark is a switch in Profile and settings → Appearance.
- Desktop shortcuts: N new entry (Quick add on Home), H hide amounts, ← → change month, Enter
  saves, Esc closes. Single-letter shortcuts can be switched off.

## Login rules

- Email and password. Emails are trimmed and lower-cased, so `Me@Mail.com` and `me@mail.com` are
  one account. Signing up with a taken email says so and offers "Log in instead".
- Passwords: 8–72 characters with an uppercase letter, a lowercase letter and a number. Checked
  live in the form and enforced again by Supabase.
- "Keep me logged in" (on by default) keeps the session after the browser closes; off, it ends with
  the tab. Sessions refresh themselves.
- Five wrong passwords in a row pause the log-in button for 30 seconds (Supabase also rate-limits
  on the server). Errors never say whether it was the email or the password that was wrong.
- Forgot password sends a one-hour link and never reveals whether the email has an account.
- Change password (in Accounts and settings) asks for the current password first.
- Log out on this device, or on all devices.

## Tech stack

| Area             | Choice                                                        |
| ---------------- | ------------------------------------------------------------- |
| Language         | TypeScript 6.0 in strict mode                                 |
| UI               | React 19                                                      |
| Build            | Vite 8                                                        |
| Routing          | React Router 8                                                |
| Login and data   | Supabase (Auth, Postgres with row level security)             |
| Offline, install | vite-plugin-pwa 2 (Workbox): installable app shell            |
| Dates            | date-fns 4                                                    |
| Styling          | Plain CSS: tokens as CSS variables, CSS modules per component |
| Fonts            | Bricolage Grotesque and Figtree, self-hosted (OFL)            |
| Charts           | Hand-built SVG and CSS (no chart library)                     |
| Tests            | Vitest 5, Testing Library, Playwright, axe                    |
| Code style       | ESLint 10, Prettier 3                                         |
| Hosting          | GitHub Pages via GitHub Actions                               |

## Project structure

```
src/
  app/          routes, responsive shell (bottom bar / rail / sidebar), error pages
  features/     auth/ home/ add-entry/ calendar/ insights/ accounts/
  domain/       auth.ts, money.ts, dates.ts, types.ts (and later calc.ts, repeat.ts)
                Pure TypeScript: no React, no database. Easy to test and reuse.
  lib/          supabase.ts (the client, session storage)
  data/         the data store, the Backend interface (Supabase when logged in, IndexedDB in
                local mode), backup, id matching for imports
  db/           Dexie schema and default tags (used by the IndexedDB backend)
  ui/           shared components: Button, Field, Notice, Page, Panel, icons…
  styles/       tokens.css (every color, size and radius), base.css
  test/         Vitest setup and auth test helpers
supabase/
  migrations/   SQL to run in Supabase, in order (0001_init.sql first)
docs/           SUPABASE_SETUP.md
tests/e2e/      Playwright browser and accessibility tests
```

## Rules that keep the numbers right

- **Money is whole paise.** ₹340 is stored as `34000`. Never use floating-point for money.
  Use `parseAmount` and `formatPaise` in [`src/domain/money.ts`](src/domain/money.ts).
- **Dates are local calendar dates** (`YYYY-MM-DD`), never UTC timestamps, so an 11 pm entry
  stays on its day. Use [`src/domain/dates.ts`](src/domain/dates.ts).
- **One source of truth.** Only entries, accounts, tags, repeat rules and settings are stored.
  Every total, chart and calendar figure is computed from them.
- **Transfers are never spending.** A credit card bill payment is a transfer, not an expense.
- **Database changes are migrations.** Never edit a migration that has run on the live project;
  add the next numbered file in `supabase/migrations/`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
