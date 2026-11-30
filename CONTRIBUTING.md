# Contributing

Thanks for helping. This is an open-source project that other people will read and extend, so
readable code matters more than clever code.

## Getting set up

```sh
npm install
npx playwright install chromium   # once, for browser tests
npm run dev
```

Before you open a pull request, run:

```sh
npm run check       # types, lint, format, unit tests
npm run test:e2e    # browser and accessibility tests
```

CI runs the same checks on every pull request.

## How the code is organised

- `src/domain/` holds the money, date, calculation and repeat logic. It must not import React
  or the database, so it can be tested on its own and reused unchanged in the native apps.
- `supabase/migrations/` holds the database schema as numbered SQL files. **Never edit a
  migration that has run on the live project.** Add the next numbered file instead.
- `src/lib/supabase.ts` is the only place that creates the Supabase client.
- `src/features/<screen>/` holds one folder per screen.
- `src/ui/` holds shared components.
- `src/styles/tokens.css` holds every color, size and radius. Take values only from there.

## Rules

- **Money:** integer paise only. No floating-point arithmetic on amounts.
- **Dates:** local `YYYY-MM-DD` strings, never UTC timestamps.
- **Computed, not stored:** totals and figures are always derived from entries.
- **Tests first** for calculations and the repeat engine, before wiring them to screens.
- **Accessibility:** real `button`, `label` and `input` elements; tap targets at least 44 × 44 px;
  visible keyboard focus; colors are never the only signal; respect `prefers-reduced-motion`.
- **Privacy:** data goes only to the user's own Supabase rows, protected by row level security.
  No analytics, no third-party scripts or fonts loaded at runtime.
- **Login:** never trim passwords, never say which of email or password was wrong, and never
  reveal whether an email has an account from the forgot-password page.
- **Dependencies:** open an issue before adding a dependency. Check the library's official
  documentation for the current version and API instead of relying on memory.
- **Words:** the interface uses plain words: "Actually spent", "Transfer", "Not spending".

## Commit and pull request tips

- Keep pull requests focused on one change.
- Include tests for new behavior.
- For UI changes, add screenshots at phone (390 px) and desktop (1280 px) widths.
