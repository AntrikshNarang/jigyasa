# Jigyasa

**An interactive, multilingual AI mentor that teaches in the language you think in.**

Jigyasa is an active-learning platform built for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon) in the **Learn a New Skill** track. Instead of passive walls of text, learners explore live interactive simulations, build custom multi-module courses in English, Hindi, and Hinglish, drag and edit diagrams alongside a grounded AI mentor, and practise with verified step-by-step checks.

---

## Core Experience

Imagine learning load balancing and asking *"Agar Server A down ho gaya toh?"* — or generating a full course on Binary Search in Hinglish, Chemical Reactions in Hindi, or Bayes' Theorem in English:

1. **Learn** — Follow an interactive diagram or equation stepper. Switch off Server A, step through live flows, or manipulate math/physics/chemistry visual labs.
2. **Draw & Edit** — Drag a backup server from the palette, wire connections with instant coaching hints, or ask the **Flow Mentor** to propose validated diagram patches and replacements (always via an explicit **Apply** card, never silent mutations).
3. **Test & Verify** — Predict outcomes before seeing the answer, unlock progressive hints, get feedback that explains *why*, and track progress across courses and the community leaderboard.

```mermaid
flowchart LR
    Learner[Learner · EN / HI / Hinglish] --> UI[Next.js 16 App Router UI]
    UI --> Free[Free Guest Path · ₹0]
    UI --> Auth[Supabase Google OAuth · SSR Cookies]
    Free --> Sim[Interactive Simulators + Curated Courses]
    Auth --> Gate[withPaidGate · Atomic Postgres Quotas + Burst Guard]
    Gate --> Sarvam105B[Sarvam-105B · Course Planner, In-Lesson & Flow Mentor]
    Gate --> Speech[Sarvam Saaras STT & Bulbul TTS · Cached Replay]
    Auth --> DB[(Supabase Postgres · Strict RLS)]
```

---

## What Is Built Today

- **Unified Course Studio (`/courses/plan`)**: Goal intake in English, हिन्दी, and Hinglish → editable multi-module outlines → parallel verified section generation (lessons, interactive React Flow diagrams, KaTeX equation steppers, blind answer-leak verification) + sticky desktop / mobile bottom-sheet **Inline AI Tutor & Flow Mentor** + session-only draggable diagrams with one-click layout reset.
- **Public Catalog (`/explore`) & Curated Courses**: Interactive guided Load Balancing course, **7 human-audited Tier-A curated courses** across System Design (DNS/TLS/CDN), Algebra, Physics, Probability, Chemistry (हिन्दी), Algorithms (Hinglish), and Git, plus community-published courses (`private → public` permanent publishing) and real-time keyword search & category/language filtering.
- **Interactive Visual Lab (`/lab`)**:
  - **9 plug-and-play Visual Skills** (`ActivityRegistry`) covering Load Balancing, Equivalent Fractions, Right Triangles, Constant-Speed Motion, Animal Cell, Compound Interest, India Tax Slabs, Chemical Balancing (`KaTeX + mhchem`), and Molecular Bonds (`SmilesDrawer`).
  - **Open Sandbox** with a two-stage decision-routed **Flow Mentor** (patch, replace, clarify, explain, undo) and **Live Mini Agent** (dev sandbox).
- **Guided Lesson Player (`/lessons/lb-health`)**: Full **Learn → Draw → Test** bilingual (EN/HI) deterministic simulation with monotonic `sceneRevision` guards, explicit mentor Apply cards, and zero-cost guest checkpoints.
- **Auth, Persistence, Quotas & Community (`/profile`, `/leaderboard`)**:
  - Server-verified Google OAuth via `@supabase/ssr` (`getUser()` JWT verification) with **Sign-In-at-Intent** preserving unsent drafts across login.
  - Strict Postgres Row-Level Security (`FORCE ROW LEVEL SECURITY`) across learner profiles, courses, enrollments, checkpoints, mentor threads, activity events, and usage ledgers.
  - Atomic Postgres budget reservations (`reserve_paid_budget` / `settle_paid_budget`), per-user daily caps, rolling 60s burst protection, sliding-window API rate limits, and transparent daily allowance UI.
  - Opt-in public `/leaderboard` and private `/profile` progress + allowance dashboard.

---

## Local Development

Use **Node.js 22.18+** (even LTS release). Start in the repository root. **No API keys are required** to run the guest interactive lessons, Visual Lab simulations, curated catalog, and offline planner fixtures.

### 1. Install & Run Guest Mode (Zero Keys Required)

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000):
- Try `/lessons/lb-health` (Learn, Draw, and Test modes in English & Hindi — 0 paid calls).
- Browse `/explore` for curated multi-module courses and all 9 visual simulations.
- Open `/lab` for interactive simulations and free guided mentor prompts.

### 2. Enable Live Sarvam AI & Local Supabase Postgres

Create `.env` (git-ignored — never commit secrets) with:

```env
SARVAM_KEY=<your-sarvam-api-key>
NEXT_PUBLIC_SUPABASE_URL=<supabase-url-or-local-127.0.0.1:54321>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-or-publishable-key>
SUPABASE_SERVICE_ROLE_KEY=<server-only-service-role-key>
```

> **Local Postgres & Supabase rule (required before touching hosted DB):** Always test schema migrations, RLS policies, leaderboard RPCs, and quota reservations against a **local Postgres / Supabase stack via Docker** first:
>
> 1. Start Docker Desktop and run `npx supabase start` (starts local Postgres on `:54322`, Auth + PostgREST on `http://127.0.0.1:54321`, and Studio on `http://127.0.0.1:54323`, applying forward migrations in `supabase/migrations/`).
> 2. Use `npx supabase db reset` to cleanly replay all forward migrations from scratch, and `npx supabase stop` when finished. Rollback scripts live in `supabase/rollbacks/` so the CLI never auto-runs rollbacks.
> 3. For opt-in local live AI testing without signing into hosted OAuth, run `JIGYASA_DEV_LIVE=1 npm run dev` (development-only; ignored in production builds).

---

## Verification & Quality Gates

All offline checks run with **0 paid Sarvam calls** and require no `.env`:

| Check | Command | What It Verifies |
| --- | --- | --- |
| Offline smoke suite | `npm run test:smoke` | Provider fixtures, schema contracts & offline safety |
| Strict TypeScript | `npm run typecheck` | Full App Router + engine + server type safety |
| Unit & contract tests | `npm test` | Vitest suite (simulation, mentor, planner, auth, RLS/DB helpers, rate limits) |
| Production build | `npm run build` | Compiles all routes without `.env` and verifies zero secret leaks |
| Browser E2E (360px & 1440px) | `npx playwright install chromium` once, then `npm run test:e2e` | Guest 0-paid-call flows, keyboard/touch a11y, mobile & desktop layouts |
| Planner browser routes | `npm run test:e2e -- --config playwright.planner.config.ts` | Offline Course Studio flows, drafts, hints, and error recovery |

---

## Project Architecture & Documentation

- **Product Specification & Roadmap:** [docs/SPEC.md](docs/SPEC.md)
- **Engineering Handoff & Contracts:** [docs/HANDOFF.md](docs/HANDOFF.md) · [docs/LEARNING.md](docs/LEARNING.md)
- **Technology & Hosting Decisions:** [docs/TECH_CHOICES.md](docs/TECH_CHOICES.md)
- **Delivery Map & Milestones:** [docs/DELIVERY.md](docs/DELIVERY.md)
- **Affordability & Metering Policy:** [docs/AFFORDABILITY.md](docs/AFFORDABILITY.md)
- **Visual Learning & Prompt Benchmarks:** [docs/VISUAL_LEARNING.md](docs/VISUAL_LEARNING.md) · [docs/PROMPT_TESTS.md](docs/PROMPT_TESTS.md)
- **Verification & Eval Evidence Log:** [docs/VERIFICATION.md](docs/VERIFICATION.md)
- **License:** [MIT License](LICENSE)
