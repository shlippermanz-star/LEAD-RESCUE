# Setup guide

This walks you from "runs on my laptop" to "live on the internet". Each step is optional and
independent: the app keeps working (in simulated mode) for anything you have not connected yet.
Put every value in `.env.local` locally, and in **Vercel → Project → Settings → Environment
Variables** in production. Never commit keys to Git.

## 1. Run locally

```bash
npm install
cp .env.example .env.local   # optional, everything works empty
npm run dev                  # http://localhost:3000
```

Local data lives in `.data/` (delete that folder to start fresh).

## 2. Database: Supabase

1. Create a project at https://supabase.com (pick a region close to your customers, e.g. Canada Central).
2. Open **SQL Editor → New query**, paste the whole file `supabase/migrations/0001_init.sql`, click **Run**.
   Then do the same for each later file, in order: `0002_invitations.sql`, `0003_calendar_feed.sql`,
   `0004_mailing_address.sql`, `0005_admin_permissions.sql`, `0006_lead_indexes.sql`, `0007_lead_notes.sql` (and any newer numbered files).
   This creates every table, the row-level security rules, and the permissions.
3. Open **Project Settings → Database → Connection string → Transaction pooler** (port **6543**).
   Copy it, put your database password in it, and set it as `DATABASE_URL`.
4. From **Project Settings → API**, copy the **Project URL** to `NEXT_PUBLIC_SUPABASE_URL` and the
   **anon public** key to `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Logins then go through Supabase Auth.
5. In **Authentication → URL Configuration** set the Site URL to your production domain.
   Under **Redirect URLs** add `https://YOUR-DOMAIN/auth/confirm` so "Forgot password?" links work
   (they land on `/auth/confirm`, which signs the user in and opens the "choose a new password" page).

Future migrations: add a new numbered file in `supabase/migrations/` and run it the same way.
The local database applies new files automatically.

## 3. AI agent: Claude

1. Create an API key at https://console.anthropic.com → **API Keys**.
2. Set `ANTHROPIC_API_KEY`. The default model is `claude-opus-5-5` (change with `ANTHROPIC_MODEL`
   or per business in Settings → AI agent).
3. Check `/api/health`: it should say `"ai":"anthropic"`.

If the API is down or errors, the agent falls back to the simulator and labels the draft so you know.
The public demo keeps using the simulator (free) unless you set `DEMO_USE_REAL_AI=true`.

## 4. Sending email: Resend

1. Create an account at https://resend.com, add and verify your sending domain (DNS records).
2. Create an API key → `RESEND_API_KEY`. Set `EMAIL_FROM`, e.g. `Northside Plumbing <hello@yourdomain.com>`.
3. **Real sending only starts when `EMAIL_MODE=live`.** While testing, also set
   `EMAIL_ALLOWLIST=you@yourdomain.com` so only your own inbox can receive mail.
4. Demo workspaces never send, whatever the settings.

## 5. Receiving customer replies (inbound email)

Each lead gets a private reply address: `reply+<token>@INBOUND_EMAIL_DOMAIN`.

1. Pick a subdomain for replies, e.g. `reply.yourdomain.com`, set `INBOUND_EMAIL_DOMAIN` to it.
2. Point that domain's MX records at an inbound provider (Postmark Inbound, SendGrid Inbound Parse,
   Mailgun Routes or a Cloudflare Email Worker).
3. Have it POST JSON to `https://YOUR-APP/api/inbound/email` with header
   `x-inbound-secret: <INBOUND_EMAIL_SECRET>` and body
   `{ "from", "to", "subject", "text", "messageId" }`. Most providers need a 10-line adapter
   to rename their fields to these.
4. Replies from an address that doesn't match the lead are ignored and logged as a security event.
   Duplicate deliveries are ignored.

Not yet tested against a live provider (no credentials were available during the build).

## 6. Billing: Stripe (test mode)

1. In the Stripe dashboard (Test mode), create three recurring prices: $49, $99, $199 per month.
   Put their IDs in `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PROFESSIONAL`, `STRIPE_PRICE_BUSINESS`.
2. Set `STRIPE_SECRET_KEY` (starts with `sk_test_`).
3. **Developers → Webhooks → Add endpoint**: `https://YOUR-APP/api/stripe/webhook`, events
   `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`.
   Copy the signing secret to `STRIPE_WEBHOOK_SECRET`.
4. Test card: `4242 4242 4242 4242`, any future date, any CVC.

## 7. Deploy to Vercel

1. Push the repo to GitHub (done) and import it at https://vercel.com/new.
2. Add the environment variables above. Set `APP_URL` to your public address (used in form,
   embed, invite and email unsubscribe links; without it emails only say "reply STOP"). Also set `SESSION_SECRET` (run `openssl rand -hex 32`)
   and `CRON_SECRET` (another random string).
3. `vercel.json` already schedules `/api/cron/tick` every 5 minutes; this runs follow-ups and AI
   work even when nobody has the app open. (Vercel's Hobby plan only allows daily crons; use Pro,
   or an external pinger such as cron-job.org calling the URL with
   `Authorization: Bearer <CRON_SECRET>`.)
4. After deploying, open `/api/health` and confirm `db`, `ai`, `email` show what you expect.

## Before real customers: checklist

- [ ] Run `npm test` and `npm run build`; both pass
- [ ] `/api/health` shows `db: postgres`
- [ ] Your business profile has accurate services, hours, service areas and (optionally) pricing
- [ ] Send yourself a test inquiry through your public form, approve the draft, confirm it arrives
- [ ] Reply to that email and confirm the reply appears on the lead
- [ ] Only then remove `EMAIL_ALLOWLIST`, and only enable auto-send once you trust the drafts

## Password reset

"Forgot password?" on the login page. With Supabase, Supabase sends the email (see step 2.5 for the
redirect URL). Without Supabase (local login), LeadRescue signs a 1-hour, single-use link and emails
it through Resend when `EMAIL_MODE=live`, `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL` are set. In
local development with no email provider, the link is printed in the terminal running `npm run dev`.
The page never reveals whether an email has an account.

## Team invitations

Settings → Team → "Create invite link". When `EMAIL_MODE=live`, `RESEND_API_KEY`, `EMAIL_FROM` and
`APP_URL` are set (and the address passes `EMAIL_ALLOWLIST`), the invite is emailed automatically.
Otherwise the screen says so plainly and you copy the link yourself. Links expire after 7 days and
work once, only for the invited email address.

## Email compliance (CASL, Canada)

Every customer email gets a footer added at send time (the AI never writes it): business name,
mailing address (Settings → Business → Mailing address; a P.O. box is fine), phone/email, and an
unsubscribe link plus `List-Unsubscribe` one-click headers. Unsubscribes take effect instantly and
stop all automation for that lead. Links never expire. Fill in the mailing address before going live.
This is product support for compliance, not legal advice.
