# Jigyasa

**An AI mentor that teaches in the language you think in.**

Jigyasa is a multilingual learning companion for students, professionals and curious learners. We’re building it for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon) in the **Learn a New Skill** track.

## What a lesson looks like

Imagine learning about load balancing and asking, *“Agar Server A down ho gaya toh?”*

1. **Learn** — The mentor walks you through a live diagram. Switch off Server A and watch what happens to incoming requests.
2. **Draw** — Add a backup server, connect it to the load balancer and explain your design by voice or text.
3. **Test** — Predict where the next request will go. Try the simulation, get feedback and revisit any step that’s unclear.

```mermaid
flowchart LR
    Client --> LB[Load balancer]
    LB -. Health check fails .-> A["Server A - offline"]
    LB -->|Next request| B["Server B - online"]
```

## How we plan to build it

- **Generative UI** turns lesson plans into interactive diagrams, simulation controls and quizzes.
- **Sarvam’s language model** plans lessons around the learner’s goals and adapts explanations to their questions.
- **Saaras** transcribes spoken questions and explanations, including Hinglish.
- **Bulbul** narrates the lesson as the visual examples change.

System design and computer networks are our first example topics. Our goal is to make personalised mentorship accessible across languages, locations and backgrounds.

## Project status

The first scaffold includes a four-node guest lesson, a prediction exercise and an isolated Sarvam diagnostic. The lesson uses a fixed view while the editable React Flow canvas is pending. The public-facing UI makes no paid requests. Authentication, cloud progress, live mentoring and deployment are still planned.

## Local development

Use a supported even-numbered Node release from 22.18 onward. Start in the folder containing this README. No key is needed to run the guest lesson.

1. Run `npm ci` to install the versions pinned in `package-lock.json`.
2. Run `npm run dev` and open [localhost:3000](http://localhost:3000).
3. Send two requests, take A offline, select a destination and check the prediction. Try again to reset.

The planner offers bilingual offline samples for motion, chemical equations, fractions, cell biology, HTTP caching and public speaking. The separate personal finance example lives in `src/content/sample-plan.json`. It is free and needs no sign-in. Check the handwritten visual lessons at `/courses/plan/lessons`, then set `reviewed` to `true` in `src/content/visual-lessons.json` to approve one. Production ignores unapproved lessons.

For real AI plans, set `SARVAM_KEY` in `.env` and run `PLANNER_DEV_LIVE=1 npm run dev`. It spends real credits, up to 40 calls or ₹5 per server run, and has no effect in a production build. The Listen button uses the same limit for Sarvam’s voice. Set `PLANNER_DEV_LIVE=0` to see what a guest sees.

### Local Postgres & Supabase testing (required before touching hosted DB)

Always test schema migrations, RLS policies, leaderboard RPCs, and persistence flows against a **local Postgres / Supabase stack via Docker** before pushing anything to the hosted Supabase project:

1. Start Docker Desktop, then run `npx supabase start` (spins up local Postgres on `:54322`, Auth + PostgREST on `http://127.0.0.1:54321`, and Studio on `http://127.0.0.1:54323`, automatically applying forward migrations in `supabase/migrations/`).
2. Point local dev testing at the local URL & publishable/anon key printed by `npx supabase status` (keep hosted project env values untouched in production/preview).
3. Use `npx supabase db reset` to cleanly replay `supabase/migrations/` from scratch, and run `npx supabase stop` when done. Rollback scripts live in `supabase/rollbacks/` (outside `supabase/migrations/` so CLI never auto-runs rollbacks).

| Check | Command |
| --- | --- |
| Offline provider fixtures, no install or key required | `npm run test:smoke` |
| TypeScript, lesson tests and production build | `npm run typecheck`, `npm test`, `npm run build` |
| Real planner routes with offline samples (stop other Next dev servers for this checkout first) | `npm run test:e2e -- --config playwright.planner.config.ts` |
| Browser checks at 360 and 1440 pixels | `npx playwright install chromium` once, then `npm run test:e2e` |
| Opt-in live diagnostic, spends credits | See [verification notes](docs/VERIFICATION.md) before running |

## Project guides

Starting an issue? Use the [engineer and agent handoff](docs/HANDOFF.md) to find the relevant files, example inputs, expected results and review evidence. The [organisation issues](https://github.com/Root-Access-Devs/jigyasa/issues) track the current owners and acceptance criteria.

Before building, check the [research TODOs](docs/DELIVERY.md#research-follow-up), [visual component choices](docs/VISUAL_LEARNING.md), [prompt comparisons](docs/PROMPT_TESTS.md) and [affordability measurements](docs/AFFORDABILITY.md).

Read the [spec](docs/SPEC.md), [technical choices](docs/TECH_CHOICES.md), [learning contracts](docs/LEARNING.md), [dependency map](docs/DELIVERY.md#dependency-map) and [agent instructions](AGENTS.md). The [verification log](docs/VERIFICATION.md) distinguishes completed checks from outstanding work.
