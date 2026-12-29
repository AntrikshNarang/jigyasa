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

## Local Development & Contributing

### Prerequisites
- **Node.js `22.18+`** (even LTS release) and `npm`
- **Optional (for full DB, Auth, Leaderboard & Quota testing):** Docker Desktop (used by `npx supabase start` to run a local Postgres 17 + Supabase stack)

### Option A — Quick Start in Guest / Offline Mode (Zero Keys Required)

```bash
git clone https://github.com/Root-Access-Devs/jigyasa.git
cd jigyasa
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000):
- Try `/lessons/lb-health` (Learn, Draw, and Test modes in English & Hindi — **0 paid calls**).
- Browse `/explore` for all **7 curated multi-module courses** and **9 interactive visual simulations**.
- Open `/lab` for hands-on simulations and free guided mentor prompts.

### Option B — Full Local Stack (Local Docker Postgres + Live Sarvam AI)

1. **Start local Supabase (Postgres, Auth, PostgREST, Studio):**
   ```bash
   npx supabase start
   npx supabase status
   ```
   - Local Postgres runs on `127.0.0.1:54322`, API/Auth on `http://127.0.0.1:54321`, and Studio UI on `http://127.0.0.1:54323`.
   - Forward migrations in `supabase/migrations/` are applied automatically. Use `npx supabase db reset` to cleanly replay migrations from scratch, and `npx supabase stop` when done. Rollback scripts live in `supabase/rollbacks/`.
2. **Create `.env` in the repository root** *(git-ignored — never commit secrets)*:
   ```env
   SARVAM_KEY=<your-sarvam-api-key>
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable-key-from-supabase-status>
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key-from-supabase-status>
   ```
3. **Start the dev server (or production build locally):**
   ```bash
   # Development mode (hot reload; sign in via Google OAuth or http://localhost:3000/auth/dev-local)
   npm run dev

   # Optional: test production build locally
   npm run build
   npm run start
   ```

### Environment Variables Reference

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `SARVAM_KEY` | For live AI | Server only | Sarvam API key (`sarvam-105b`, `saaras:v4`, `bulbul:v4-flash`, `mayura`/`translate`) |
| `NEXT_PUBLIC_SUPABASE_URL` | For Auth/DB | Public | Supabase project URL (or `http://127.0.0.1:54321` locally) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | For Auth/DB | Public | Supabase anon/publishable key (also accepts `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) |
| `SUPABASE_SERVICE_ROLE_KEY` | For live quotas | Server only | Atomic Postgres quota RPCs & server-written translation caches (never expose to client!) |
| `PAID_FEATURES_ENABLED` | Optional | Server only | Set to `0` or `false` to instantly pause all paid Sarvam routes (guided/curated paths stay 100% live) |
| `JIGYASA_DEV_LIVE` | Dev only | Server only | Set to `1` locally for guest-bypassed dev AI testing (ignored in production builds) |

### Contributing Workflow & Codebase Map

1. **Branching:** Fork `Root-Access-Devs/jigyasa`, branch off `main` (`feat/...` or `fix/...`), keep commits small and grouped by concern, and open a PR against `main`.
2. **Database Safety Rule:** Always test new schema changes against local Docker Supabase first (`npx supabase db reset`). Never edit an already-merged migration file — always add a new numbered forward migration under `supabase/migrations/` plus a matching rollback script under `supabase/rollbacks/`.
3. **Codebase Map:**
   - `src/learning/` — Pure TypeScript contracts (Zod 4), deterministic simulation & grading engines, planner & speech validators (zero React/DOM/server imports).
   - `src/server/` — Server-only Sarvam transport & prompts, `@supabase/ssr` auth verification, Postgres RLS repositories, atomic `withPaidGate` policy, and burst rate limiters.
   - `src/ui/` — Next.js App Router React components (`canvas/`, `explore/`, `leaderboard/`, `mentor/`, `planner/`, `player/`, `profile/`, `shell/`, `usage/`).
   - `supabase/migrations/` & `supabase/rollbacks/` — Versioned SQL schema, strict RLS policies, RPCs, and curated seeds.
4. **Before opening a PR:** Run `npm run test:smoke && npm run typecheck && npm test && npm run build` (all run offline with **0 paid Sarvam calls**).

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
