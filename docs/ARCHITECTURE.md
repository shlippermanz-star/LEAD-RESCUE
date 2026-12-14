# How LeadRescue works

## The big picture

```
 Customer inquiry (web form / email / manual)        Owner (browser)
            │                                              │
            ▼                                              ▼
   ingestLead ──► jobs table ◄── cron (/api/cron/tick, every 5 min) or in-app worker
                     │
                     ▼
              Agent engine (src/lib/agent/engine.ts)
   analyse → draft → guardrails → approval queue or send → schedule follow-up
                     │
                     ▼
        deliverMessage (the ONLY place email can leave)
   blocked if: emergency stop · opted out · demo · EMAIL_MODE not live
```

## Key folders

| Folder | What lives there |
|---|---|
| `supabase/migrations/` | The database: tables, row-level security, permissions |
| `src/lib/db/` | Database connection. Local = PGlite, production = Postgres. `asUser` applies RLS, `asService` is for verified system work |
| `src/lib/agent/` | The AI agent: prompts, Claude client, simulator, guardrails, injection detection, scheduling |
| `src/lib/jobs/` | Background job queue: idempotency keys, retries with backoff, locking, run logs |
| `src/lib/email/` | Email provider and the "may we really send?" decision |
| `src/lib/data/` | Business, repo helpers, analytics (all numbers computed from real rows) |
| `src/lib/demo/` | Demo seed data and per-visitor sandbox workspaces |
| `src/app/app/` | The logged-in product pages |
| `src/app/api/` | Webhooks, cron, public inquiry API, search, health |
| `tests/`, `e2e/` | Automated tests and browser smoke test |

## Safety design

1. **Untrusted input.** Customer text is wrapped in `<customer_message>` tags, sanitised, and the
   model is told it is data, not instructions. A pattern detector flags override and data-exfiltration
   attempts; flagged leads always need a human.
2. **Guardrails.** Every draft is checked for prices not in the business profile, discounts,
   guarantees, unverified availability, false "confirmed" claims, refunds/payments, other
   customers' data and placeholder text. Any hit forces approval, with the reasons shown.
3. **Approval-first.** Each message type (first reply, follow-up, reply, booking) can require
   approval. Auto-send must be authorised by a checked box; who and when is recorded.
4. **Single send chokepoint.** `deliverMessage` re-checks emergency stop, opt-out, demo status and
   email mode right before anything goes out.
5. **Appointments.** The agent can only *hold* a slot that is inside business hours and does not
   clash. Only the owner can *confirm*.
6. **Tenant isolation.** Row-level security on every table, enforced in tests on both PGlite and
   real Postgres 16 with a non-superuser role.
7. **Jobs.** Unique idempotency keys stop duplicates; `FOR UPDATE SKIP LOCKED` stops two workers
   taking the same job; failures retry with backoff, then land in "failed" with a visible event.
8. **Webhooks.** Stripe signatures verified; inbound email needs a shared secret and matching
   sender; both deduplicated.
9. **Email compliance (CASL).** `deliverMessage` appends a sender footer (name, mailing address,
   contact) and a signed unsubscribe link, plus `List-Unsubscribe` one-click headers. `/u/<token>`
   only asks for confirmation on GET (link scanners) and unsubscribes on POST. `optOutLead` is the
   single opt-out path for replies, links and staff.
10. **Rate limits.** Postgres-backed fixed windows keyed by client IP (`requestIp`). Vercel overwrites
    `X-Forwarded-For`, so it can't be spoofed there; on other hosts the reverse proxy must do the same.
11. **Timing.** Follow-ups are moved into business hours (`nextBusinessMoment`); offered or held
    times that have already passed are never held or confirmed.
