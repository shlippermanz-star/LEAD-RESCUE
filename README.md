# LeadRescue

**An AI sales assistant for home-service businesses** (plumbing, HVAC, roofing, landscaping, cleaning).
It answers every new inquiry in minutes, asks the right qualifying questions, follows up with
customers who go quiet, offers real appointment slots from your hours, and tells you exactly
what needs your attention. You stay in control: by default **nothing is sent without your approval**.

> Status: working MVP. 161 automated tests + 35 browser checks pass. See
> [docs/PROGRESS.md](docs/PROGRESS.md) for what is done and what is next.

## Try it in 2 minutes (no accounts or keys needed)

You need [Node.js 22+](https://nodejs.org).

```bash
npm install
npm run dev
```

Open http://localhost:3000 and click **Try the live demo**. You get your own private sandbox
workspace full of clearly-labelled fictional leads. Nothing there ever emails anyone.

**Want to feel the real speed?** `npm run dev` rebuilds each page the first time you open it, which
is slow on older computers. To try the fast, production version on your own machine:

```bash
npm run build   # once, takes a minute or two
npm start       # then open http://localhost:3000
```

Run `npm run build` again after you pull new code. The app opens in light mode; the moon/sun button
at the top switches to dark mode, and your browser remembers the choice.

With no settings at all, LeadRescue runs fully on your computer:

| Piece | Without keys (default) | With keys |
|---|---|---|
| Database | Built-in local Postgres (PGlite) in `.data/` | Supabase Postgres (`DATABASE_URL`) |
| Logins | Local email + password | Supabase Auth |
| AI agent | Rule-based simulator (clearly labelled) | Claude (`ANTHROPIC_API_KEY`) |
| Email | Recorded as "simulated", never sent | Resend, only when `EMAIL_MODE=live` |
| Background jobs | Runs inside the app every 20 s | Vercel Cron every 5 min |
| Billing | Pricing page, checkout disabled | Stripe test mode |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app for development |
| `npm run build && npm start` | Production build and start |
| `npm test` | Run the 161 automated tests |
| `npm run typecheck` | Check the code for type errors |
| `npm run e2e` | Browser smoke test (start the app on port 3100 first) |
| `npm run a11y` | Accessibility audit with axe-core (WCAG 2.1 AA; app running on port 3000) |

## Docs

- [docs/SETUP.md](docs/SETUP.md): connect Supabase, Claude, Resend, Stripe, and deploy to Vercel
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit together, and the safety rules
- [docs/PROGRESS.md](docs/PROGRESS.md): what is built, test results, known limitations, next steps
- [.env.example](.env.example): every setting, explained

## Safety rules built in

- Approval-first: AI drafts wait for you. Auto-send needs an explicit, recorded authorisation.
- The agent never invents prices, discounts, guarantees or availability. Every draft is checked
  by a guardrail validator; anything risky is held for a human.
- Customer messages are treated as untrusted data. Attempts to override the agent's
  instructions or pull other customers' data are detected and flagged.
- "Stop" / unsubscribe is honoured instantly and permanently.
- Appointments are only *held* by the agent; they become *confirmed* only when you confirm.
- Emergency stop halts every automated action for the business immediately.
- Every business's data is isolated with Postgres row-level security, tested on real Postgres.
