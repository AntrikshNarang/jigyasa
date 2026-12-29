# Jigyasa

**An interactive, voice-enabled multilingual AI learning studio that teaches in the language you think in.**

**Live Demo:** [https://jigyasa-sarvam.netlify.app/](https://jigyasa-sarvam.netlify.app/) · **Privacy Policy:** [/privacy](https://jigyasa-sarvam.netlify.app/privacy)

Jigyasa is an active-learning platform built for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon) in the **Learn a New Skill** track. Instead of passive walls of English-only text, learners manipulate live visual simulations, generate verified multi-module courses across **12 Indian languages and Hinglish**, speak questions in **11 Indian languages**, listen with selectable Sarvam AI voices (**Ritu** & **Shubh**), and edit interactive diagrams alongside a grounded AI mentor.

---

## Core Experience

Imagine learning load balancing and asking *"Agar Server A down ho gaya toh?"* — or generating a full course on Binary Search in Hinglish, Chemical Reactions in Hindi, or Bayes' Theorem in English:

1. **Learn** — Follow an interactive diagram or equation stepper. Switch off Server A, step through live flows, or manipulate math/physics/chemistry visual labs.
2. **Draw & Edit** — Drag a backup server from the palette, wire connections with instant coaching hints, or ask the **Flow Mentor** to propose validated diagram patches and replacements (always via an explicit **Apply** card, never silent mutations).
3. **Test & Verify** — Predict outcomes before seeing the answer, unlock progressive hints, get feedback that explains *why*, and track progress across courses and the community leaderboard.

```mermaid
flowchart LR
    Learner[Learner · 12 Indian Languages + Voice] --> UI[Next.js 16 App Router UI]
    UI --> Free[Free Guest Path · ₹0]
    UI --> Auth[Supabase Google OAuth · SSR Cookies]
    Free --> Sim[3 Guided Simulators + 7 Curated Courses + 9 Visual Labs]
    Auth --> Gate[withPaidGate · Atomic Postgres Quotas + Burst Guard]
    Gate --> Sarvam105B[Sarvam-105B · Course Studio, Flow & In-Lesson Mentors]
    Gate --> Translate[Sarvam Translate / Mayura · 12-Language Cached Translation]
    Gate --> Speech[Saaras v4 STT + Bulbul v4 Flash TTS · Ritu & Shubh]
    Auth --> DB[(Supabase Postgres · FORCE RLS)]
```

---

## Sarvam AI Stack Used

| Sarvam Product / Model | Endpoint | What It Powers in Jigyasa |
| --- | --- | --- |
| **Sarvam-105B** | `v2/chat/completions` | Multi-module Course Planner, parallel section & React Flow diagram generation, blind answer-leak verification, anti-spoiler Section Tutor, In-Lesson Mentor, two-stage decision-routed Flow Mentor (patch/replace/explain/clarify), and Prompt-to-Visual live lessons |
| **Saaras v4** (`codemix`) | `speech-to-text` | Unified 11-Indian-language + Auto voice question composer across Guided Lessons, Course Studio, and Open Sandbox with editable transcript confirmation before sending |
| **Bulbul v4 Flash** | `text-to-speech` | On-demand section narration and AI mentor reply read-aloud across 11 Indian languages with user-selectable **Ritu** (`ritu_hi_edtech`, female default) & **Shubh** (`shubh_enhi_companion`, male) voices in `/profile` and cached replay |
| **Mayura / Sarvam Translate** | `translate` | On-demand, Postgres-cached translation of full course outlines and individual sections across 12 Indian languages (`en`, `hi`, `hinglish`, `bn`, `gu`, `kn`, `ml`, `mr`, `od`, `pa`, `ta`, `te`) |

---

## What Is Built Today

- **Unified Course Studio (`/courses/plan`)**: Goal intake in **12 Indian languages & Hinglish** (`English`, `हिन्दी`, `Hinglish`, `বাংলা`, `ગુજરાતી`, `ಕನ್ನಡ`, `മലയാളം`, `मराठी`, `ଓଡ଼ିଆ`, `ਪੰਜਾਬੀ`, `தமிழ்`, `తెలుగు`) → editable multi-module outlines → parallel verified section generation (lessons, interactive React Flow diagrams with step-focus camera & fullscreen lightbox, KaTeX equation steppers, blind answer-leak checks) → on-demand 12-language **Sarvam Translate**, 11-language **Voice Ask + Listen**, sticky desktop / mobile bottom-sheet **Inline AI Tutor & Flow Mentor**, and session-only draggable diagrams.
- **3 Interactive Guided Simulators (`/lessons`)**:
  - **Computing — Load Balancing & Failover (`/lessons/lb-health`)**: Full **Learn → Draw → Test** bilingual (`EN`/`HI`) failover simulation with task narration, explicit mentor Apply cards, and voice mentor.
  - **Maths — Equivalent Fractions & Visual Bars (`/lessons/fractions-visual`)**: Interactive fraction-strip slicer, hands-on `2/3 = 4/6` strip builder with live missing-piece / overshoot gap highlights, and visual comparison challenge (`EN`/`HI` + voice mentor).
  - **Physics — Speed, Unit Conversion & Motion (`/lessons/motion-speed`)**: Animated constant-speed road track with per-second trail dots, hands-on `km/h → m/s` (`÷ 3.6`) `60 m` target challenge, and high-speed train prediction (`EN`/`HI` + voice mentor).
- **Public Catalog (`/explore`) & Curated Courses**: All **3 guided interactive simulators**, **7 human-audited curated courses** across System Design (DNS/TLS/CDN), Algebra, Physics, Probability, Chemistry (हिन्दी), Algorithms (Hinglish), and Git, plus community-published courses (`private → public` permanent publishing) with real-time search and language/category filtering.
- **Interactive Visual Lab (`/lab`)**: **9 plug-and-play Visual Skills**, **Open Sandbox** with two-stage decision-routed **Flow Mentor** (voice + text, patch/replace/clarify/explain/undo), and **Prompt-to-Visual AI** live lesson generator.
- **Auth, Voice Settings, Quotas & Leaderboard (`/profile`, `/leaderboard`)**:
  - Server-verified Google OAuth via `@supabase/ssr` (`getUser()` JWT verification), `/profile` **Voice & learning preferences** (**Ritu** Female vs **Shubh** Male with live sample preview), strict Postgres `FORCE ROW LEVEL SECURITY`, server-derived leaderboard points, atomic Postgres budget reservations (`₹15/user/day`, `₹250` global cap), Sarvam API key round-robin + automatic failover (`SARVAM_KEY`, `SARVAM_KEY_2`), and an instant `PAID_FEATURES_ENABLED=0` kill switch.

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
| `SARVAM_KEY` | For live AI | Server only | Primary Sarvam API key (`sarvam-105b`, `saaras:v4`, `bulbul:v4-flash`, `mayura`/`translate`) |
| `SARVAM_KEY_2` | Optional | Server only | Secondary Sarvam API key — enables automatic round-robin load balancing and quota/rate-limit failover |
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
