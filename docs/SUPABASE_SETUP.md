# Set up Supabase for CashKnot

CashKnot uses [Supabase](https://supabase.com) for login and to store each user's data. The free
plan is enough. This takes about 10 minutes, once.

Supabase changes its dashboard from time to time. If a menu below has moved, search the dashboard
for the setting's name.

## 1. Create the project

1. Sign in at [supabase.com/dashboard](https://supabase.com/dashboard) and click **New project**.
2. Name it `cashknot`. Pick the region closest to you (for India: **Mumbai, ap-south-1**).
3. Save the database password somewhere safe. The app doesn't need it.

## 2. Create the tables

1. Open **SQL Editor → New query**.
2. Paste all of [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql) and
   click **Run**. It should finish with "Success. No rows returned".

This creates the tables, turns on row level security (each user can only read and change their own
rows) and gives every new user the default tags and settings.

## 3. Login settings

In **Authentication → Sign In / Providers → Email** (sometimes under **Authentication →
Settings**):

| Setting                 | Value                                                       |
| ----------------------- | ----------------------------------------------------------- |
| Enable Email provider   | On                                                          |
| Confirm email           | **Off** for now (sign-up logs you straight in)              |
| Secure email change     | On                                                          |
| Minimum password length | **8**                                                       |
| Password requirements   | **Lowercase, uppercase letters and digits**                 |
| Email OTP expiration    | 3600 seconds (the app tells people reset links last 1 hour) |

The app checks the same password rules before sending anything, but these settings make the server
enforce them too.

## 4. Where links in emails may go

In **Authentication → URL Configuration**:

- **Site URL:** your live address, e.g. `https://<your-github-username>.github.io/cashknot/`
- **Redirect URLs:** add both
  - `http://localhost:5173/**`
  - `https://<your-github-username>.github.io/cashknot/**`

Without these, the "Reset password" email link will refuse to open the app.

## 5. Optional: a friendlier reset email

In **Authentication → Emails → Reset Password**, change the subject to "Reset your CashKnot
password" and the body to something like:

```html
<h2>Reset your CashKnot password</h2>
<p>Someone asked to reset the password for this email. If it was you, choose a new one:</p>
<p><a href="{{ .ConfirmationURL }}">Choose a new password</a></p>
<p>The link works once, for 1 hour. If you didn't ask, you can ignore this email.</p>
```

Supabase's built-in email service sends only a few emails per hour. That's fine while you're the
only user. Before inviting others, connect your own email provider under **Authentication →
Emails → SMTP Settings** (Resend, Brevo and others have free plans).

## 6. Connect the app

In **Project Settings → API Keys**, copy the **publishable** key (it starts with
`sb_publishable_`; the legacy **anon** key also works). The project URL is in **Project Settings →
Data API** (or on the project's home page).

**On your computer:** copy `.env.example` to `.env.local` and fill in both values, then
`npm run dev`.

**For the live site:** in your GitHub repository, open **Settings → Secrets and variables →
Actions → Variables** and add:

| Name                            | Value                               |
| ------------------------------- | ----------------------------------- |
| `VITE_SUPABASE_URL`             | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…`                  |

Then re-run the **Deploy to GitHub Pages** workflow.

Both values are meant to be public: they ship inside the website anyway. What keeps data private is
row level security from step 2. Never put the **secret** (or `service_role`) key in the app or in
GitHub variables.

## 7. Check it works

1. Open the app and create an account. You should land on Home.
2. In Supabase, **Table Editor → tags** shows your 9 default tags.
3. Log out, then use **Forgot password?**. The email's link should open the app on "Choose a new
   password".
4. Create a second account in a private window and confirm it can't see the first account's data
   (once entries exist).

## Free plan notes

- A free project **pauses after a week with no activity**. Opening the dashboard and clicking
  **Restore** brings it back with the data intact. Using the app regularly keeps it awake.
- The free plan has no automatic backups you can download. Use **Backup and data → Full backup
  (JSON)** in the app now and then.
