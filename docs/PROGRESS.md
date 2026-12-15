# Progress note (read this first when resuming)

_Last updated: 2026-12-14 ~03:40 Toronto. Follow-ups now land inside business hours. CASL: every customer email gets a sender footer (name, mailing address, contact) + signed unsubscribe link + one-click List-Unsubscribe headers; /u/<token> page; migration 0004 (mailing_address). Accessibility: axe-core WCAG 2.1 AA audit of 19 pages, 0 violations, runs in CI (e2e/a11y.mjs), desktop + phone layouts; skip-to-content link and visible keyboard focus everywhere. Security headers: CSP (Next "without nonces" pattern; Stripe the only outside form target), HSTS when APP_URL is https, no X-Powered-By. Login: per-IP+account, per-account and per-IP limits; constant-time response for unknown emails. Forgot-password flow (Supabase + local signed single-use 1h links), /auth/confirm. Local sessions carry a password fingerprint: changing/resetting a password signs out every other device. Settings → Your account: change password (re-checks current password; other devices signed out; e2e-verified). Delete workspace (owner only, type name, cancels Stripe first, cascades everything; e2e-verified). Stripe webhook ignores events for deleted workspaces / junk metadata instead of retrying forever. AI prompt: no longer says "real member of the team" (honesty), customer name/email/service sanitised as untrusted. Migration 0006: per-lead indexes (jobs, events, appointments, dedupe). Data-leak guardrail now checks a draft's emails/phones against ALL other leads (was last 500). Scale check on real Postgres: 20k leads + 40k messages, dashboard metrics ~40 ms, leak lookup ~17 ms. Team permissions: owner/admin-only settings, auto-send, delete, lifting emergency stop (app checks + RLS, migration 0005)._ Latest: in-app Help page; simulator no longer treats "not urgent" / "no rush" as an emergency; fewer false "manipulation" flags on normal questions; "don't call me, email instead" is no longer an unsubscribe; business hours + timezone validated (onboarding and settings); form errors read as plain sentences; duplicate form submissions (double-click) no longer create two leads; picking an offered time that has already passed gets fresh times instead of a past hold; a hold whose time passed cannot be confirmed (lead page offers "Cancel hold"); appointments can be cancelled from the lead page (lead returns to Qualified); invalid dates rejected._

Added since the first note: team invitations, CSV export, website embed code, getting-started
checklist, private calendar feed (.ics), mobile lead cards, exactly-once email sending, double-booking lock, Claude refusal fallbacks, CI.

## State

- All spec areas built and working end-to-end in simulated mode: auth + onboarding, leads
  (list/search/filter/sort/detail/pipeline), autonomous agent with approval-first, job queue,
  email layer, appointment holds + confirmation, analytics, activity center with pause/resume and
  emergency stop, demo sandbox, pricing + Stripe checkout, public inquiry form, settings.
- Lead page: private team notes (RLS: members add as themselves; authors or admins delete; never
  read by the AI) and an audited "Edit contact details" form. Migration 0007.
- People on several teams switch from the account menu (cookie re-checked against memberships on
  every request). Every action, the lead page, search and CSV export are locked to the team on screen.
- UI: light theme by default with an optional dark mode (remembered per browser); restrained champagne accent and serif headlines. Accessibility audit runs in both themes (`THEME=dark npm run a11y`).
- UI (layout): Dashboard has greeting chips, KPI tiles, agent briefing, pipeline funnel,
  live activity feed, 7/30/90-day range toggle. Topbar has ⌘K command palette, agent status pill,
  notifications and account menu. Pages auto-refresh every 20 s while visible.

## Tests (last run)

- `npm test`: **161/161 pass** on PGlite; also 161/161 against real Postgres 16
  (`tests/setup-real-postgres.sh`, then `TEST_DATABASE_URL=postgres://app:app@localhost:5433/leadrescue_test npm test`).
- `npm run e2e` (app on port 3100): **35/35 browser checks pass**.
- `npm run typecheck` and `next build` clean.

## Not verified against live services (no credentials during build)

- Supabase Auth adapter, Resend sending, inbound email provider, Stripe checkout (webhooks are tested with locally signed events),
  real Claude API calls. Interfaces are built and documented in docs/SETUP.md.

## Known limitations

- Email only (no SMS). Team invites are emailed automatically when live email is configured; otherwise the owner copies the link.
- Roles: owner/admin manage settings, auto-send, deletes, team and lifting the emergency stop; members work leads. Finer permissions are not built.
- Local PGlite database handles one connection at a time (fine for dev, use Supabase in production).
- Demo uses the simulated agent by default.

## Next ideas (in priority order)

1. Lead detail and inbox visual polish to match the new dashboard.
2. SMS via Twilio; two-way Google Calendar sync (one-way .ics feed exists).
3. More tests: guardrail edge cases, inbound route, rate-limit, API routes.
