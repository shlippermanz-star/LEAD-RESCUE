# Progress note (read this first when resuming)

_Last updated: 2026-12-14 ~00:00 Toronto._

## State

- All spec areas built and working end-to-end in simulated mode: auth + onboarding, leads
  (list/search/filter/sort/detail/pipeline), autonomous agent with approval-first, job queue,
  email layer, appointment holds + confirmation, analytics, activity center with pause/resume and
  emergency stop, demo sandbox, pricing + Stripe checkout, public inquiry form, settings.
- UI: premium dark design. Dashboard has greeting chips, KPI tiles, agent briefing, pipeline funnel,
  live activity feed, 7/30/90-day range toggle. Topbar has ⌘K command palette, agent status pill,
  notifications and account menu. Pages auto-refresh every 20 s while visible.

## Tests (last run)

- `npm test`: **66/66 pass** on PGlite; also 66/66 against real Postgres 16
  (`tests/setup-real-postgres.sh`, then `TEST_DATABASE_URL=postgres://app:app@localhost:5433/leadrescue_test npm test`).
- `npm run e2e` (app on port 3100): **23/23 browser checks pass**.
- `npm run typecheck` and `next build` clean.

## Not verified against live services (no credentials during build)

- Supabase Auth adapter, Resend sending, inbound email provider, Stripe checkout/webhooks,
  real Claude API calls. Interfaces are built and documented in docs/SETUP.md.

## Known limitations

- Email only (no SMS). Single owner per workspace (no team invites yet).
- Local PGlite database handles one connection at a time (fine for dev, use Supabase in production).
- Demo uses the simulated agent by default.

## Next ideas (in priority order)

1. Lead detail and inbox visual polish to match the new dashboard.
2. Team invites; SMS via Twilio; Google Calendar sync.
3. More tests: guardrail edge cases, inbound route, rate-limit, API routes.
