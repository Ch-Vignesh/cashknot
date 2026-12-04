# CashKnot: build plan

Started 28 Nov 2026. Goal: a working CashKnot on the web that you use every day from your phone
and laptop, with your data saved in your account, so later UI updates keep it.

The build spec (data model, calculation rules, screens) and the "Expenditure App Design" canvas
(colors, type, layout) still apply. What changed on 28 Nov:

| Spec said                            | Now                                                  |
| ------------------------------------ | ---------------------------------------------------- |
| No login, no servers                 | Email and password login, data in Supabase           |
| Data only in the browser (IndexedDB) | Data in your Supabase account, same on every device  |
| Works fully offline                  | App shell installs; saving will need internet        |
| Export is the only backup            | Export stays, and moves local data into your account |

**Order agreed on 28 Nov:** build the whole app first, with data kept in this browser ("local
mode"); connect Supabase last. Until then the app opens without a login.

## Where things stand

| Block                         | Status  | Notes                                                        |
| ----------------------------- | ------- | ------------------------------------------------------------ |
| Login screens and rules       | ✅ Done | Switched off until Supabase keys are set                     |
| Data layer                    | ✅ Done | One `Backend` interface; IndexedDB now, Supabase next        |
| Entries (M2)                  | ✅ Done | Add, edit, delete with Undo, Quick add, inline account/tag   |
| Calculations and Home (M3)    | ✅ Done | Sample month shows exactly the spec's numbers                |
| Repeating entries (M4)        | ✅ Done | Engine with every edge case tested; Coming up; Subscriptions |
| Calendar (M5)                 | ✅ Done | Phone and desktop layouts, day panel, add to a day           |
| Insights (M6)                 | ✅ Done | Every section, card grid on desktop                          |
| Accounts and settings (M7)    | ✅ Done | Accounts, payment apps, tags, budget, first-run setup        |
| Data safety (M8, local part)  | ✅ Done | JSON/CSV export, checked import, persistence, reminder       |
| Desktop shortcuts (M9)        | ✅ Done | N, H, Enter, Esc, ← →; single letters can be switched off    |
| Add and edit in a pop-up      | ✅ Done | Same page; full screen on phones, panel on wider screens     |
| Light and dark mode           | ✅ Done | Light by default; Dark is a switch in Profile and settings   |
| Profile and settings (30 Nov) | ✅ Done | Name and greeting, account info, preferences, log out        |
| Hide amounts                  | ✅ Done | One tap on Home, Calendar, Insights or the sidebar; or H     |
| Wide windows                  | ✅ Done | Content fills up to 1680 px; Accounts in two columns         |
| Polish (M9)                   | ✅ Done | Install suggestion, delete unused accounts/tags, axe passes  |
| **Supabase data backend**     | ✅ Done | Data in your account, same on every device; see below        |
| **Go live**                   | ✅ Done | Live on GitHub Pages with login and Supabase data            |

Tests: 448 unit and component tests (including randomised checks that every breakdown adds up,
and 10,000 entries well under 100 ms) and 37 browser tests (axe accessibility and contrast
checks in light and dark at phone and desktop widths, offline reload, export then import).

## Supabase data backend (done 1 Dec)

- [x] Project created, `0001_init.sql` run, login settings, redirect URLs, keys in `.env.local`
      and GitHub variables
- [x] `src/data/supabaseBackend.ts`: the `Backend` interface over the five tables (rows mapped in
      `supabaseRows.ts`), paged reads, chunked writes; used whenever someone is logged in
- [x] Imports, sample data and Delete all fit the data to the account first (`remapIds.ts`): fresh
      UUIDs for ids like `food`, and the account's own tags and accounts reused by name
- [x] "Replace" writes everything new first and removes old rows last, so a failure part-way never
      leaves less than before
- [x] "Move this browser's data into my account" on Home, first-run setup and Backup and data
- [x] Failed saves are undone on screen with a plain message ("You're offline…"); loading offline
      shows Try again
- [x] Tests against an in-memory stand-in for Supabase (`src/test/fakeSupabase.ts`) that enforces
      the database's rules; browser tests use it too

## Go live (30 Nov)

Live at **https://ch-vignesh.github.io/cashknot/** (repo `Ch-Vignesh/cashknot`).

- [x] Push to GitHub; Settings → Pages → Source: GitHub Actions
- [x] Remove the expired custom domain from the `Ch-Vignesh.github.io` repo (it redirected every
      Pages site to a domain someone else now serves)
- [x] Settings → Secrets and variables → Actions → Variables: `VITE_SUPABASE_URL`,
      `VITE_SUPABASE_PUBLISHABLE_KEY`
- [x] Supabase Site URL and redirect URLs: `https://ch-vignesh.github.io/cashknot/` (and `/**`)
- [ ] Manual test pass below on your phone and laptop

Login and Supabase data are live.

## Manual test pass

- [ ] New email → sign up → first-run setup → Home
- [ ] Same email again → "An account with this email already exists"
- [ ] Wrong password → "Email or password is incorrect"; five in a row → 30 s pause
- [ ] Forgot password → email → link → new password works, old one doesn't
- [ ] Close the browser and reopen → still logged in. Untick "Keep me logged in" → closing the tab
      logs out
- [ ] Add a ₹340 Swiggy expense on the phone → it shows on the laptop after refresh
- [ ] Credit card bill transfer shows "Not spending" and doesn't change Spent
- [ ] Netflix set to repeat monthly adds itself next month ("Added 1 repeating entry")
- [ ] Second account in a private window sees none of the first account's data

## Import, export and money in (1 Dec)

- [x] `0002_more_money_in_kinds.sql`: salary, interest and from family or friends as kinds of
      money in (run it in the SQL Editor before using them)
- [x] Only cashback and refunds lower "actually spent"; the rest is money in
- [x] Import from notes: `domain/notesImport.ts` reads the notes, `data/notesPlan.ts` matches
      accounts and tags, the screen previews and imports. Checked against three real months: every
      amount line read, and September's totals match the notes' own to the paisa
- [x] Excel export (`data/xlsx.ts`, no library): Entries and Months sheets
- [x] Add form: account and payment app behind More details
- [x] Insights: Money in by kind, and Find entries (one dropdown: tag, kind or account)

## Offline and the iPhone widget (1 Dec)

Picked from the design canvas: **W2** (light, tag ribbon) on the Home Screen, **E2** (form with
sync status) when it's tapped, **L3** (month and budget bar) on the lock screen.

- [x] Website works offline: device copy in IndexedDB, an outbox that syncs in order, a sync badge,
      quiet refresh when the tab comes back (`data/offlineBackend.ts`, `data/offlineStorage.ts`)
- [x] Widget logic shared with the website: numbers from `domain/calc.ts`, rows from
      `data/supabaseRows.ts` (`src/widget/`), with its own outbox for offline entries
- [x] Scriptable script (`widget/scriptable/main.ts`), built into `dist/widget/cashknot-widget.js`;
      tested against a stand-in Scriptable
- [x] Setup page with the one-time loader script (Profile and settings → iPhone)
- [x] Fix the blank screen when running it on the phone (5 Dec): native sign-in alert; the add
      form sends messages as blocked `cashknot-bridge://` loads, so nothing waits inside the
      WebView; fonts built in (no network); native quick add if the form doesn't load; errors
      shown in an alert instead of failing silently
- [ ] On the phone: install Scriptable, copy the script, run it once, add the widgets

## Later (after go-live)

- Offline queue for saves; search and filters; budgets per tag; receipts.
- Code-split the bundle (the build warns about a 500 kB+ chunk, mostly supabase-js).
- Native apps with Capacitor, widgets.

## Risks

- **Free Supabase projects pause after a week unused.** Daily use keeps it awake; Restore brings
  it back with the data.
- **Built-in email sends only a few emails an hour.** Connect an SMTP provider before inviting
  others (setup guide, step 5).
- **Local mode data lives in one browser.** Back it up from Backup and data; Home reminds you.
- **Log out on all devices** reaches other devices within about an hour, not instantly.
