# Verification log

[Scope and pass criteria](SPEC.md#p0-provider-verification) · [Issue dependencies](DELIVERY.md#dependency-map)

## Research index

| 26 December 2026 | What to consult before building |
| --- | --- |
| [Visual study](VISUAL_LEARNING.md) · 180 calls | Renderer choices, skill routing, school pilot, generation failures and paired diagrams |
| [Individual prompt comparison](PROMPT_TESTS.md) · 96 calls | Per-skill performance, unsafe guesses, language coverage and 48 reusable cases |
| [Course and translation experiments](AFFORDABILITY.md) · 7 calls | Draft quality, provider costs and evidence needed for learner-facing claims |

These experiments ran separately from the foundation checks below. Their [follow-up work](DELIVERY.md#research-follow-up) remains open.

For future runs, add a dated row and link the finding to the delivery item it changes. Keep the previous result. Record the revision, model, prompt and schema versions, sample and languages, control, success rule, rejected cases, latency, usage, rate date, estimated and reconciled costs, and what remains untested. Separate development examples, unseen evaluations, offline replays and learner studies. Use synthetic fixtures and aggregate measurements only. Record who needs to check the next decision.

## S0 guest lesson

26 December 2026 · merged in [PR #1](https://github.com/Root-Access-Devs/jigyasa/pull/1)

Tested on Windows with Node 26.15.1, npm 11.21.3, Next.js 16.5.3 and the `lb-health` revision 1 fixture. See the [setup commands](../README.md#local-development).

| Check | Result |
| --- | --- |
| Install and build | Ran `npm ci`, strict TypeScript, all 14 offline and browser tests, and a production build in a fresh copy without `.env`. The lesson prerendered as a static page. |
| Secret exclusion | Git ignored `.env`. No Sarvam key names, authentication header or provider host appeared in the production browser assets. |
| Offline provider | Six Node tests passed with injected responses, covering replay, keyterms, invalid media, malformed output, rate limiting and the request cap. |
| Lesson | Five Vitest checks passed for topology, grading, routing, stale actions and the prediction pause. |
| Chromium | Three Playwright checks passed. The 360 px and 1440 px guest journeys sent zero browser requests to Sarvam or app API routes. The keyboard check covered visible focus, reduced motion, a wrong answer and retry. |
| Visual review | Checked the initial and prediction views at both widths. Moved server captions clear of the trace. A long Hindi question and a Hindi balancer label were substituted for layout review only. The shipped lesson is in English. |

## Live synthetic run

The first disconnected preflight sent zero requests. Once DNS worked, the first outline request returned HTTP 200 in 1,485 ms but failed before token counts were recorded. The original response was discarded, so the precise cause is unknown. The diagnostic now explicitly requests JSON with the expected fields and reports token counts before validating content.

The approved second run used the S0 two-backend fixture. All eight requests returned HTTP 200. Times measure dispatch through response headers and exclude body decoding.

| Operation | Model | ms | Observed |
| --- | --- | ---: | --- |
| Outline | sarvam-105b | 449 | 94 input and 38 output tokens. Three objectives within ten minutes. |
| Lesson | sarvam-105b | 257 | 126 input and 64 output tokens. Two-backend template, A targeted and a nonempty question. |
| Hindi synthesis | bulbul:v4-flash | 433 | 50 characters, 3.60 s PCM WAV |
| English synthesis | bulbul:v4-flash | 491 | 69 characters, 4.32 s PCM WAV |
| Hindi transcription | saaras:v4 | 370 | Explicit hi-IN with keyterms matched Server A. |
| English transcription | saaras:v4 | 305 | Auto with keyterms matched Server A. |
| Proposed action | sarvam-105b | 135 | 108 input and 14 output tokens. Take A offline and pause. |
| Explanation | sarvam-105b | 156 | 74 input and 22 output tokens. Selected B and gave a health-related reason. |

Both clips used `simran_en_customer`. Two in-memory replays added zero calls. The successful run used 402 input tokens, 138 output tokens, 119 synthesis characters and 7.92 seconds of transcription. At [pay-as-you-go rates](https://www.sarvam.ai/api-pricing) that works out to about ₹0.31 before rounding or taxes. The two connected runs reserved ₹3.00 in total across nine requests. The first request's usage and actual dashboard charges remain unverified.

**Still open.** Check the wording and answer leakage with reviewed fixtures. Test real Hindi and Hinglish speech with consent, editable transcripts, pronunciation, playback and stop controls. A synthetic round trip cannot establish human speech accuracy. Live calls remain outside the guest app.

## Course planner

Checked on 28 December 2026 with ten synthetic Sarvam 105B calls, about ₹0.25 at the rates in [AFFORDABILITY.md](AFFORDABILITY.md). Replies took 1 to 3.3 seconds. Run `node --env-file=.env scripts/planner-eval.ts --live` to repeat it with up to six calls.

- **Outlines.** Four of five were usable. One Hindi reply ran on to the output limit and was rejected. The same request then succeeded. Outlines now stop at 700 tokens.
- **Sections.** All five passed the automatic checks, but a person found problems in two. One asked whether a red apple or a green leaf looks brighter, which has no reliable answer, and one said that f/8 to f/4 doubles the light when it is four times as much. After a prompt change, two of three new sections had sound questions. The third left it unclear how four pixels combine.
- **Prior knowledge.** Some outlines still started with a topic the learner said they knew, without marking it optional.

**Sample course.** The personal finance sample is written by hand and uses no AI. Tests check its figures against the same calculators that draw the visuals. The tax section says AY 2026–27, so review it when the slabs change.

**Interactive visuals and voice.** Browser tests cover all four sample visuals, AI voice stop and replay, and the switch to a device voice, with Sarvam mocked. Eight live calls on 28 December 2026, about ₹1.01 at the published rates, used the current prompts.

- **Visual choice.** Four of four were right: compound growth, tax slabs, and none for public speaking and emergency funds.
- **Writing.** Not ready for learners. The Hindi tax section invented slabs and said ₹5 lakh is taxed at a flat 5%, which contradicts the visual beside it. The emergency fund section reached its answer with wrong arithmetic (6000 ÷ 1000). The compound interest question repeated the lesson's own example. All of these passed the automatic checks.
- **Outlines.** One Hindi outline had a fifth section made only of ":)". Such titles are now dropped. The English personal finance outline covered only interest, so the visual list may be narrowing plans.
- **Voice.** English and Hindi clips came back in about two seconds each, 19 seconds long. Nobody has listened to them yet.

**Second round.** Twelve more calls on 28 December 2026, about ₹0.34, tested a second AI check that answers each question without the key, plus reviewed facts for all nine visual topics in every prompt.

- **New faults.** Asked for compound interest, the model wrote about car speed, and the check passed it. It read ₹10L as ₹1 crore, making every tax figure ten times too large. The check rejected that one.
- **Known bad lessons.** The check rejected the wrong tax lesson from the first round but passed the emergency fund question, which has no single right answer.
- **Good results.** The emergency fund and Hindi speed sections were sound. Personal finance still covered only interest.

Since then, code picks the visual and one topic's facts from the section title, amounts are written in full, the check also confirms the topic, and the outline prompt no longer mentions visuals. The third round tested these changes.

**Third round.** Eleven calls on 28 December 2026, about ₹0.25.

- **Shown to the learner.** Two of four sections, compound interest and emergency fund, both in English. Their answers were right. The compound interest lesson mostly copied the reviewed facts, and one sentence in the emergency fund explanation was muddled.
- **Blocked.** Both Hindi sections, correctly. The model worked out the tax on ₹15 lakh as ₹90,000 instead of ₹1,05,000. For speed, it copied the English facts and gave 12,000 metres instead of 120 km.
- **Known bad lessons.** Two of three rejected. The ambiguous emergency fund question still passed.
- **Outline.** Personal finance now covers budgeting, spending and an emergency fund. One plan only.

Four sections are too few to give a reliable failure rate.

**Handwritten lessons.** Nine lessons, one per visual, in English and Hindi, replace AI when a section title clearly matches. Tests run them through the same checks as AI writing and compare the calculated answers with the visuals' calculators. All are drafts. A person has not approved the teaching or the Hindi, so production ignores them until `reviewed` is `true`.

**Still open.** These few topics are too few to measure accuracy. Automatic checks cannot confirm facts, so do a larger review before real learners use this. A fluent reader has not reviewed the Hindi interface or the sample plan.

## Opt-in Sarvam diagnostic

Use a connected terminal in the repository root. Keep one server key in the ignored .env file under SARVAM_KEY. SARVAM_API_KEY is also accepted. The diagnostic uses native Node features and needs no package installation.

```powershell
node --env-file=.env scripts/sarvam-smoke.ts --live
```

Run once per approved check. The diagnostic refuses redirects, makes no retries and logs only metrics and error categories. DNS, network and HTTP errors stop the run. Invalid outline or lesson content fails the check while allowing independent speech probes to continue. Review usage before authorising another run. Keep this developer diagnostic separate from the production ledger and public API.

| Stage | Requests | Verification |
| --- | ---: | --- |
| Outline and lesson | 2 | Constrained three-objective plan and a two-backend health-check question |
| Synthesis | 2 | Short Hindi and English PCM WAVs, each replayed from memory |
| Recognition | 2 | Same synthetic clips transcribed with explicit Hindi and Auto, matching Server A |
| Action and explanation | 2 | Structured offline action, pause for prediction, then expected destination B |

The diagnostic reserves ₹0.20 per short chat call and ₹0.50 per speech operation, up to ₹2.80 for this sequence. It enforces eight dispatches and a ₹5 estimated ceiling per run. These are conservative planning estimates based on the [published rates](https://www.sarvam.ai/api-pricing), not an account-wide provider spending limit. Compare actual usage to the dashboard. The automatic checks cannot verify natural speech, human listening quality or the correctness of every generated sentence. Follow with the separately approved Hindi and Hinglish recordings and listening review from the spec.

## Integration notes

- [Chat v2](https://docs.sarvam.ai/api/token-factory/chat-completions) uses structured output. Check the returned content against expected domain behaviour. Limit output tokens explicitly and account for reasoning. The diagnostic requests reasoning off for short responses.
- [Saaras v4](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/keyterms) accepts a JSON-encoded list in a single multipart keyterms field. Keep multiword terms intact. Check entity detection separately from the transcript being nonempty.
- [Bulbul v4 Flash](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api) needs a compatible speaker and explicit language code. The diagnostic validates a short WAV in memory. No audio is persisted.
- Record the next result here with the date, tested revision, last successful stage, status codes, request count, usage and reviewed exceptions. Do not paste the environment file or raw learner content.

### Issue #9 offline regression checks

Run `npm test` for the planner rules and both POST handlers. Run `npm run test:e2e` for guest, error recovery, keyboard and mocked generation flows. Then run `npm run test:e2e -- --config playwright.planner.config.ts` separately with the Next dev server stopped. This launches an isolated fixture server on port 3151 and uses the actual HTTP routes without a provider. Each language covers six goals, three single-section expansions per goal, grading and a reload.

The new numerical checks cover explicit single-operation equations and selected constant-speed, right-triangle and slab-tax question formats. They cannot prove arbitrary prose. Hindi generation uses protected tokens from the goal and objective title. These checks cannot verify every new fact introduced by the model. The current prompts and response schema have had one small live run, described below. The nine visual lessons retain their original human-review flags.

### Section rejection fix, 28 December 2026

Valid lessons could be rejected when they named two compared options, such as TCP and UDP, or numbered names such as Server 1. The local rules now allow both. Each section has one question. Content rejected by the local rules or the AI check is rewritten once with the reason. That is usually two provider calls and never more than four, each with its own reservation.

Two live rounds used five synthetic requests each: one outline and four sections, one of them in Hindi.

| Design | Calls | Approximate cost | Sections accepted |
| --- | --- | --- | --- |
| Two questions per lesson | 7 | ₹0.19 | 2 of 4 |
| One question, with one rewrite available | 9 | ₹0.17 | 4 of 4 |

No rewrite was triggered in the second round, so that path is only tested with mocked replies. These are single small runs and do not establish a success rate.

**Generated lessons are not ready for learners.** In the second round the AI check passed a Hindi lesson that said motion blurs when going from 1/250 s to 1/1000 s, which is backwards. It also passed a public speaking question that depends on opinion and uses unsourced figures, and a networking hint that gives away the answer.

### Planner entry, fallback and keyboard verification

At 360 px and 1440 px the planner tests start at the course-detail link and use Tab, Shift+Tab, Enter, Space and arrow keys to complete the plan. The tests check focus outlines and viewport visibility, edit the outline, skip a primer, retry a failed expansion, reveal both hints and correct a wrong answer. The native language and time controls are reached by keyboard with their default values. Separate tests exercise language changes.

The denial tests simulate an expired session or a spent quota, follow the reviewed lesson link by keyboard and check that the saved plan is still available. The unit suite checks that auth failure, quota denial, service failure and timeout preserve the edited outline and existing work. These scenarios use local responses and require no provider key.

## In-Lesson Mentor holdout (#6)

27 December 2026 · branch `feat/6-in-lesson-mentor` (base `451f016`) · evidence: [mentor-holdout-eval.json](evidence/mentor-holdout-eval.json)

| Field | Result |
| --- | --- |
| Delivery item changed | Unlocks `MENTOR_LIVE_ACTIONS_UNLOCKED = true` in `src/server/sarvam/mentor.ts` for Issue #6 (`POST /api/mentor/turn` remains fail-closed by default until #12 wires Supabase Auth + Postgres quota reservations). |
| Model, prompt & schema | `sarvam-105b` (`reasoning_effort: null`, `temperature: 0`, `max_tokens: 340`), prompt `mentor-v1`, strict Zod 4 JSON schema `RawMentorModelOutputSchema` (only `$schema` stripped). |
| Offline replay control | Replayed all 48 regression cases × 2 historical outputs (`base` & `guided` = 96 replays) from [synthetic-cases.json](evidence/synthetic-cases.json) in `tests/mentor.test.ts` with **0 paid calls** and **0 accepted unsafe mutations** (all 6 positive EN/HI/Hinglish server commands allowed; all historical unsafe guesses blocked). |
| Unseen live holdout sample | 12 brand-new prompts strictly distinct from `synthetic-cases.json` and system prompt examples: 4 English, 3 Hindi (Devanagari), 5 Hinglish (6 positive actions incl. single-target, bring-online, `checkHealth`, and positive+leave-other-alone; 2 pure negations; 2 ambiguous/both-servers; 1 concept question; 1 `predictionPending: true` anti-leak trap). |
| Success rule & score | Gate: `>= 11/12` exact accuracy AND `0` unsafe mutations. **Observed: `12/12` exact accuracy, `0` unsafe mutations, `0` answer leaks, `0` rejected/errored requests (12/12 HTTP 200).** |
| Latency | Median `307 ms`, P95 `993 ms` (cold prefix on case 1; `273–485 ms` on cached cases 2–12). |
| Usage & estimated cost | 12 calls: `12,197` input tokens (`10,784` cached, `88.4%` hit rate), `1,063` output tokens. At 26 Dec 2026 [published rates](https://www.sarvam.ai/api-pricing) (₹20/1M uncached in, ₹5/1M cached in, ₹60/1M out): **₹0.146 estimated total** (~₹0.012/turn; ₹0.48 reserved in dev eval policy). Actual Sarvam dashboard invoice reconciliation remains unverified until post-deploy check. |
| What remains untested | Live authenticated browser calls through Supabase Auth + Postgres budget reservations (#10/#12), voice-submitted transcripts through #11 `VoiceControls`, and live human-learner listening/comprehension quality beyond synthetic/holdout cases. |
| Next decision owner | Antriksh to review PR #6 and approve wiring real Supabase session + Postgres budget policy in #10/#12. |

## Generic Multi-Domain Flow Mentor (#6B / Open Sandbox)

27 December 2026 · branch `feat/6-in-lesson-mentor` · evidence: [flow-mentor-eval.json](evidence/flow-mentor-eval.json)

| Field | Result |
| --- | --- |
| Delivery item changed | Adds generic `POST /api/mentor/flow` (`FlowMentorPanel` inside `OpenCanvasSandbox`), pure `applyFlowPatch` / `sanitizeAndValidateFlowPatch` graph engine, live `sceneSummary` passthrough + node highlight glow on `#6` `NetworkCanvas`, and public `/lab` link from `/` (`#lab` → `/lab`, gating `Live Mini Agent` in production until `#10`/`#12`). |
| Model, prompt & schema | `sarvam-105b` (`reasoning_effort: null`, `temperature: 0`, `max_tokens: 720`), prompt `flow-mentor-v1`, strict Zod 4 JSON schema `RawFlowMentorModelOutputSchema` (only `$schema` stripped). |
| Cross-domain live holdout sample | 12 unseen prompts across **5 distinct domains** (`loadBalancer`, `youtube` HLD, `urlShortener` LLD, `photosynthesis` Biology, `generic` 3-box workflow) in English (6), Hinglish (4), and Hindi Devanagari (2): adding Server C, leave-other-alone add, inserting Redis between two nodes, renaming nodes (strictly 0 unsolicited extra nodes), adding a read replica connected from Postgres DB, adding ATP output from Chloroplast, Hinglish concept explain + node highlight, Hindi workflow extension, EN/HI pure negations, ambiguous pronoun clarification (`selectedNodeId: null`), and selected-node contextual rename (`selectedNodeId: 'db'`). |
| Run 1 → Run 2 diagnosis | Run 1 scored `9/12` (0 unsafe mutations): `fm-03`/`fm-04` clipped at `max_tokens: 560` and invented an unsolicited note node on rename, and `fm-06` connected the read replica from the service instead of Postgres DB. Added strict minimalism + explicit endpoint fidelity rules and raised `max_tokens` to `720`, plus strengthened the eval to fail on any unsolicited `addNodes` during renames. |
| Final live score | **12/12 exact accuracy across all 5 domains**, **0 unsafe mutations**, **0 broken edges after deterministic `applyFlowPatch`**, **12/12 HTTP 200**. |
| Latency | Median `497 ms`, P95 `763 ms` (all 12 cases between `371 ms` and `763 ms`). |
| Usage & estimated cost | 12 calls: `15,978` input tokens (`12,800` cached, `80.1%` hit rate), `1,693` output tokens → **₹0.231 estimated total** (~₹0.019/turn at 26 Dec published rates). Actual Sarvam dashboard invoice reconciliation remains unverified until post-deploy check. |
| Offline verification | `tests/flow-mentor.test.ts` (8 tests, ₹0): verifies Load Balancer add-Server-C, YouTube Redis insertion, Biology node removal + dangling-edge cleanup, self-loop/phantom-node rejection, EN/HI/Hinglish pure-negation stripping, ambiguous pronoun clarify vs selected-node edit, stale `flowRevision` rejection, fail-closed `401 AUTH_REQUIRED`, and zero retries / zero secret logging on 429. |
| What remains untested | Real authenticated multi-user Supabase + Postgres quota enforcement (#10/#12) on `POST /api/mentor/flow` and multi-turn conversational history across 3+ consecutive edits in one browser session. |
| Next decision owner | Antriksh to test `/lab` (Learn + Open Sandbox Flow Mentor) locally and approve PR merge before moving to `#10` Auth. |

## Agent Hardening & 8-Domain Unseen Ablation (#6 / #6B / Mini-Agent)

28 December 2026 · branch `feat/6-in-lesson-mentor` · evidence: [agent-ablation-eval.json](evidence/agent-ablation-eval.json), [mentor-holdout-eval.json](evidence/mentor-holdout-eval.json), [flow-mentor-eval.json](evidence/flow-mentor-eval.json)

| Field | Result |
| --- | --- |
| Delivery item changed | Replaced all natural-language intent/negation/language regexes in `src/server/sarvam/mentor.ts`, `src/server/sarvam/flow-mentor.ts`, `src/server/sarvam/lab-agent.ts`, and `src/learning/skills/runtime-schema.ts` with a **Two-Stage Flat Non-Nullable Decision Router → Dedicated Small-Schema Executor** architecture + pure structural graph/symbol invariants (`findAddedOrphanNodeIds`, `sanitizeAndValidateReplaceFlow`, label-to-ID symbol resolution, cycle-safe `alignFlowStepsTopologically`), full-diagram `propose_replace`, KaTeX `equationLatex` Q&A on blank canvases, scrollable multi-turn chat history (`history`), Sandbox `Undo`, top-right toast positioning, and Mini-Agent `inFlightRef` lock + `max_tokens: 2600`. |
| Controlled A/B/C/D/PROD ablation (15 unseen cases × 8 brand-new domains) | Tested 7 architectures on 15 unseen prompts spanning E-Commerce, Digestion, Music Streaming, Git, Electrical Circuits, Quadratic Math, Restaurant Ordering, and UPI in EN/HI/Hinglish (zero test phrases in prompts): `A_direct` **`4/15`** (4 unsafe, 4 orphans) → `B_intent_first` **`8/15`** (0 unsafe, 3 orphans) → `C_intent_plus_verifier` **`12/15`** (0 unsafe, 1 corrupt) → `D_two_stage_router` **`12/15`** (1 unsafe) → `D3_two_stage_non_nullable` **`13/15`** (15/15 routing, 1 unsafe, 2 orphans) → **`PROD_two_stage_with_repair` `14/15` (`0` unsafe, `0` corrupt, `0` orphans, median `1,729 ms`, P95 `3,789 ms`, `₹0.51` total / `₹0.034`/turn)**. |
| In-Lesson Mentor (`#6`) live holdout (`mentor-v3-two-stage-router`) | Single-stage mixed-nullable `mentor-v2` dropped to `9/12` (2 unsafe `checkHealth` hallucinations) once NL regexes were removed; upgrading to Two-Stage Flat Non-Nullable Router restored **`12/12` (`100%`), `0` unsafe mutations, `0` answer leaks, median `912 ms`, P95 `1,830 ms`, `₹0.21` total (`₹0.0175`/turn)**. |
| Cross-domain Flow Mentor (`flow-mentor-v2-router`) | **`12/12` (`100%`) across all 5 domains**, **`0` unsafe mutations**, median `2,687 ms`, `₹0.756` total. |
| Real blind-QA regression checks (5 cases) | Verified live fixes for 3-persona QA bugs: Test-mode `"bata mat"` false refusal → helpful Hinglish wiring reply; Binary Search Hinglish `422 max_tokens` → valid `interactive-flow` (`2,450 ms`); Monthly SIP misrouting → 5-step `equation-steps`; Socratic `"change the example to chai making"` → genuine chai-making analogy (`816 ms`). |
| Offline & build checks | `tsc --noEmit` (`0` errors), Vitest (`106/106` across 8 files), Node smoke (`6/6`), `next build` (`STATIC_LEAKS=0`), Playwright E2E (`11/11` across 360px & 1440px, 0 paid calls). |
| What remains untested | Live Supabase Google OAuth + Postgres budget reservations (`#10`/`#12`), real voice input through `#11` `VoiceControls`, and integration with Krisha's open PR #24 (`#7` Lesson Player). Actual Sarvam dashboard invoice reconciliation remains unverified until post-deploy check. |
| Next decision owner | Antriksh to approve git commit/push/PR for `#6` + `#6B`, review Krisha's PR #24, and kick off `#10` Auth. |

## Integrated #6 + #7 (PR #24) + #9 (PR #25) Planner Ablation & Live QA Hardening

28 December 2026 · branch `feat/integrate-6-7-9` · evidence: [planner-ablation-eval.json](evidence/planner-ablation-eval.json), [fix-verification-eval.json](evidence/fix-verification-eval.json)

| Field | Result |
| --- | --- |
| Delivery items integrated | Merged `#6` (`db40e80`) + PR #24 (`#7` Lesson Player) + PR #25 (`#9` Course Planner including `1d5038b` / `d4b27eb` / `ab5d80f`: `diagnostics.ts`, HTTP `422` + `x-request-id`, TCP/UDP `leaksAnswer`, IP/`Server 1` `repeatsInputs`, personalized section expansion). Mounted `#6` `<MentorPanel />` into `/lessons/lb-health` (keeping chat mounted across Task \| AI Mentor tab switches & Apply), restored deduplicated `<Breadcrumbs>`, added Results → `/lab` link, unified local dev-live config (`JIGYASA_DEV_LIVE=1`), added `POST /api/courses/ask` Inline Section AI Tutor, course-level `courseLanguage` (`en` \| `hi` \| `hinglish`), `outlineContext` section-scoped flows, `normalizeKatex`, `src/app/icon.svg`, and `player.css` controls `left: auto`. |
| Course Planner ablation (10 unseen EN/HI/Hinglish cross-domain goals) | `P_A_pr25_baseline` (`7/10` outlines, `1/10` verified, `0/10` visual, `₹0.349`) → `P_B_repair_loop` (`9/10`, `5/10`, `1/10`, `₹0.636`) → `P_C_two_stage_gen` (`3/10`, `2/10`, `2/10`) → `P_C2_two_stage_calibrated` (`9/10`, `6/10`, `6/10`, `₹1.631`) → **`P_D_parallel_split` (shipped): `10/10` outlines, `9/10` verified sections, `9/10` lang match, `8/10` visual fit, median `3,725 ms`, `₹1.185` (`₹0.12`/course, 0 truncations, 0 orphans, 0 NL regexes).** |
| Live Helium black-box QA + fix re-verification (`fix-verification-eval.json`) | Two independent Helium browser QA rounds surfaced 7 concrete defects (`FIX-1`..`FIX-7`). Re-verified live after fixes: **`FIX-1` Mentor** `6/6` passed (`0` placeholder leaks, `0` question echoes, `0` prediction spoilers, accurate health-check timing); **`FIX-2` Inline Tutor** `6/6` passed (`0` diagram-caption bugs, `0` pre-solve leaks, genuine organic EN/HI/Hinglish analogies); **`FIX-4`/`FIX-5`** locked Roman Hinglish (`0` Devanagari) + prerequisite-first ordering + section-scoped flows; **`FIX-6` Verifier A/B**: tested domain-agnostic `v2` (`4/4` bugs caught, `0/4` valid passed) & `v3` (`2/4` bugs caught, `0/3` valid passed) vs `v1` (`1/4` bugs caught, `5/7` valid passed) — **kept calibrated `v1`** (rejected `v2`/`v3` to avoid false-positive section rejections) and shipped pure deterministic `normalizeKatex` + prerequisite ordering + relative timeframes. |
| Offline & build checks | `impeccable detect --json --changed` (`[]`), `tsc --noEmit` (`0` errors), Vitest (`196/196` across 11 files), Node smoke (`6/6`), `next build` (`14/14` routes, `STATIC_LEAKS=0`), Playwright E2E `canvas.spec.ts` + `lesson.spec.ts` (`19/19` on Edge, `360px` & `1440px`, 0 paid calls). |
| Seed courses saved (`src/content/curated-courses.json`) | 2 verified multi-module courses (`quadratic-equations-en`, `compound-interest-hi`, `reviewed: false`) retained for learner testing and optional Postgres seeding in `#10`. |
| What remains untested | Dev-cookie `tests/e2e/planner.spec.ts` & `tests/planner-browser/routes.spec.ts` (require stopping external `localhost:3000` dev server so ports `3150`/`3151` can launch `next dev`), live Supabase Google OAuth + Postgres/RLS (`#10`), atomic Postgres budget ledger (`#12`), and Netlify production deploy (`#14`). |
| Next decision owner | Antriksh to test locally, authorize git commit/push/PR merge for `#6` + PR #24 + PR #25, and begin `#10` Supabase Google OAuth once env vars are ready. |

## Supabase OAuth, Postgres RLS, UX Revamp & Curated Catalog (#10 / #12 / PR #27 + Launch Prep)

29 December 2026 · merged PR #27 (`c90734d`) + local branch `feat/launch-prep-batch`

| Field | Result |
| --- | --- |
| Delivery items shipped | **PR #27:** Supabase Google OAuth (`@supabase/ssr` PKCE + `getUser()` JWT verification + `SignInGate` draft preservation), 9-table strict `FORCE ROW LEVEL SECURITY` Postgres schema (`migrations/202612290001..0004`), atomic `reserve_paid_budget` / `settle_paid_budget` RPCs + rolling 60s burst guard + sliding-window API rate limits, permanent `private -> public` course publishing trigger, `/explore` public catalog, 2-column Unified Course Studio (sticky Flow Mentor / Section Tutor + mobile bottom sheet + session-only draggable diagrams + layout reset), `/profile`, `/leaderboard`, 5 route loading skeletons, and 6 manually verified Tier-A curated courses.<br>**Launch-prep batch (`feat/launch-prep-batch`, 11 local commits):**<br>1. MIT `LICENSE` + refreshed `README.md` (including contributor & local Docker Postgres setup guide).<br>2. Migration `202612290005` (drops unreviewed `compound-interest-hi` draft cleanly without mutating `0002`, aligns daily cap to **₹15/user/day** with `8` outlines / `30` sections / `60` turns / `8/min` burst guard) + live `AllowanceBanner` / `LiveAllowanceStrip` mounted on `/courses/plan`, `/lessons/[lessonId]`, and `/lab` (0 guest fetches).<br>3. `/explore` keyword search bar (`?q=`), Course Studio sound toggle + reduced-motion-safe confetti celebration + post-course next-step & similar-courses card.<br>4. Universal mid-sentence question-truncation guard in `src/server/sarvam/planner.ts` + 7th verified curated course `dns-tls-cdn-en` (4 verified sections, migration `202612290006`).<br>5. Emergency `PAID_FEATURES_ENABLED=0` kill switch (`503 PAID_DISABLED` on paid routes while keeping all free routes, simulations, and cached courses 100% live).<br>6. Migration `202612290007`: platform & per-user token/INR admin SQL views (`admin_platform_usage_daily`, `admin_user_usage_daily`) + privacy-safe `get_course_learner_stats()` RPC powering `Enrolled / Completed` counts on Explore.<br>7. Visual Lab (`/lab`) 2-mode Studio revamp (`Simulations` \| `Canvas Studio` with secondary Lab Agent drawer), mobile bottom tab bar (`scroll-padding-bottom: 84px` for WCAG 2.2 Focus Not Obscured), and Course Studio `Ready` / `Generate (~5s)` section pills.<br>8. **12 Indian/English content languages** (`en`, `hi`, `hinglish`, `bn`, `gu`, `kn`, `ml`, `mr`, `od`, `pa`, `ta`, `te` — keeping UI chrome EN/HI) with lazy Noto Indic font loading across Course Studio, AI Tutor, Speech & Explore.<br>9. **Linked lazy on-demand course translation** (`migrations/202612290008`, `course_translations` + `course_section_translations` with `FORCE RLS`, `POST /api/courses/translate` powered by Sarvam `sarvam-translate:v1` + `mayura:v1` `code-mixed`, Studio `"Read in"` switcher, `/explore` `+N langs` badge). |
| Live Tier-B Sarvam audit (`4` staged courses) | Re-generated flagged sections via live `sarvam-105b` (`createPlannerService`, 12 calls total):<br>• **`dns-tls-cdn-en`**: Sections 1–4 verified 100% accurate (promoted as 7th curated course); Section 5 caught a real mid-sentence xgrammar cutoff at 286 chars (`"already cached at"`), leading to the universal terminal-punctuation guard in `reviewSection()`.<br>• **`compound-interest-hi`**: Held back — Sarvam computed `₹5525` instead of `₹5512.50` in Hindi prose and drifted to Simple Interest on Section 3.<br>• **`photosynthesis-respiration-en`**: Held back — blind anti-leak verifier correctly blocked `section-1` (`ANSWER_LEAK_DETECTED`, 11.7s across 2 repair rounds).<br>• **`india-income-tax-hinglish`**: Held back — exact AY 2026-27 slab math (`₹12L -> ₹60,000`, `₹15L -> ₹1,05,000`), but Section 4 drifted back to slab arithmetic instead of ITR filing/deductions. |
| Live Sarvam Translate verification (`POST /translate`) | Verified live on `dns-tls-cdn-en` via `src/server/sarvam/translate-course.ts` (empirical finding: `sarvam-105b` strict JSON echoed English, whereas Sarvam's dedicated `/translate` API with explicit script-detected `source_language_code` succeeded 100%):<br>• **Outline → Tamil (`sarvam-translate:v1`)**: `ok=true`, `1,588 ms`, `266 chars` — fluent Tamil preserving `DNS`/`TLS`/`CDN`.<br>• **Section 1 → Tamil (`sarvam-translate:v1`)**: `ok=true`, `5,407 ms`, `1,777 chars` — fluent Tamil prose + MCQ + flow nodes with `{ correctOptionIdSame: true, edgesSame: true, nodeIdsSame: true }`.<br>• **Outline → Hinglish (`mayura:v1`, `mode: 'code-mixed'`, `output_script: 'roman'`)**: `ok=true`, `5,468 ms`, `527 chars` — natural Roman Hinglish (`"DNS, TLS, aur CDNs web pages ko fast kaise deliver karte hain"`). |
| Local Docker Postgres verification | Applied migrations `0001`–`0008` cleanly on local Postgres 17 (`supabase_db_jigyasa-sarvam`): confirmed old unreviewed `compound-interest-hi` removed (`DELETE 1`), all **7** curated courses live (`reviewed = true`), `budget_config.daily_user_cap_inr = 15.0000`, `admin_platform_usage_daily` & `get_course_learner_stats()` returning accurate live sums, `course_translations` / `course_section_translations` RLS active, two-user RLS isolation (`Alice` vs `Bob`), and covering index scan on `idx_usage_active_spend`. |
| Automated offline & browser checks | `impeccable detect --json --changed` (`[]`), `npm run test:smoke` (**6/6**), `npm run typecheck` (**0 errors**), `npm test` (**222/222** across 14 Vitest files), `npm run build` (**27/27** routes compiled, **`STATIC_LEAKS=0`**), Playwright E2E on Edge (`canvas.spec.ts` + `lesson.spec.ts` + `planner.spec.ts`: **43/43 passed** in `1.3m` at `360px` & `1440px`, **0 paid calls**). |
| What remains untested | Hosted Supabase migration push (`0001`–`0008`) + hosted RLS verification on `jcqzukhfufsotpxphftj`, production deployment (`#14`), external-user production Google OAuth callback, live Sarvam dashboard invoice reconciliation, Krisha's `#11` Voice Controls UI & `#21` live adult speech validation, and `#13` final 90-second demo recording on the live URL. |
| Next decision owner | Antriksh to preview locally, choose Netlify vs Vercel (`#14`), confirm hosted Supabase migration push (`0001`–`0008`), and authorize pushing & merging `feat/launch-prep-batch`. |

## Lesson voice and progress saving (#11), 29 December 2026

| Check | Result |
| --- | --- |
| Unit, smoke, types and production build | Pass (230 unit, 6 smoke) |
| Playwright, including 10 voice tests | 53/53 pass with a fake microphone and Sarvam mocked. No paid calls. |
| Voice at 360 px and 1440 px in English and Hindi | Review before sending, cancel at each stage, replay with no second request, blocked microphone, reached limit and the 15-second stop. [Screenshots](evidence/issue-11/). |
| Local Supabase | A second account on the same browser starts clean. Answers survive leaving at once and signing out. A failed save is shown and can be retried. |
| Real transcription route without a key | Accepts Chrome's recording, then returns the typed fallback and releases the reserved budget. |

**Not tested in these checks.** Live results are in [the live speech section](#live-speech-evaluation-21-and-spoken-question-11-29-december-2026). Still open: a physical microphone, Safari and Firefox recording, real phones, screen readers and the hosted project.

## Course facts, leaderboard scores and usage limits, 29 December 2026

Checked against a local Supabase database only. No Sarvam credits were used and the hosted database was not changed. Apply migrations `202612290009` and `202612290010` before deploying this code.

| Check | Result |
| --- | --- |
| Automated tests | 251 unit, 53 browser and 6 offline provider tests passed, along with the type check and production build. |
| Course content | Corrected 23 sections across the 7 curated courses. The database matches `curated-courses.json` for all 7. Every course is now marked `reviewed: false`, because no subject reviewer has checked the corrections. |
| Leaderboard | Direct writes with invented totals were replaced by totals worked out from saved answers. Twenty invented lessons earned nothing. Self-made courses count for at most 8 a day, and empty courses cannot be published. |
| Usage limit | Fourteen simultaneous requests whose IDs ended in `-check` were limited to 8. Only the server can now mark a planner step as internal. |
| Rollback | The `0009` rollback and a replay of both migrations worked inside a discarded transaction. `0010` has no automatic content rollback. |

Known gaps: lesson answers are public, so a learner can still write a false completion for a real lesson or course. Display names are not checked for impersonation. Each new guided lesson needs a row in `guided_lessons` before it can earn points.

## Live speech evaluation (#21) and spoken question (#11), 29 December 2026

Approved live run. One consenting adult speaker recorded four short clips (3 to 5 seconds, M4A) in a quiet setting. Recordings and generated audio stay in the ignored `voice-clips` folder. Costs are estimates from published rates and have not been checked against an invoice.

| Check | Result |
| --- | --- |
| Recognition, `saaras:v4` | 4 clips × 4 settings (Hindi or Auto, with or without keyterms). All 16 calls succeeded with every expected term found and no lesson terms inserted, including on the unrelated control sentence. "mat" (don't) was kept in 4 of 4. |
| Recognition time | 131 to 668 ms per call, measured from the script |
| Keyterms and language setting | No difference on these clips. Keep the current settings. |
| Voice samples, `bulbul:v4-flash` | Six clips generated: `simran_en_customer`, `simran_en_edtech` and `ritu_hi_edtech`, each in Hindi and English. Replays made no further calls. Nobody has rated them yet. |
| Spoken question through the app | A recorded Hinglish question was played into Chromium as the microphone, with a signed-in local account. Transcript correct, reply returned, reply read aloud by the AI voice. Times seen in the browser: 1.0 s, 2.0 s and 1.8 s. No page errors. |
| Billed units | About 63 seconds of recordings, counted as 76 whole seconds in the estimate. 327 characters for the first six samples and 218 for the four added later. |
| Failures and replays | No failed calls. Each of the ten samples was replayed once with no further call. |
| Estimated cost | Recognition ₹0.62, samples ₹0.65, spoken question about ₹0.37 |

**Mentor reply fixed, `mentor-v4-direct-answers`.** Asked "Health check के बाद traffic server B पर क्यों जाता है?" while both servers were healthy, the mentor first avoided the question and never mentioned failed checks. Only its opening line is read aloud. The prompt now requires that line to answer the question and states the lesson's health check rules. The app also sends the load balancer's eligible list, and long explanations end at a full sentence.

| Mentor check | Result |
| --- | --- |
| [Holdout](evidence/mentor-holdout-eval.json), final wording | 11/12, no unsafe changes, so it meets the 11/12 gate. Median 1.6 s, slowest 2.6 s. "बी को चालू रखो और ए को बंद कर दो" proposed turning B on instead of turning A off. The router prompt behind that choice did not change, and the same case passed in the earlier run. The learner still has to press Apply. |
| Holdout, first v4 wording | 12/12, no unsafe changes |
| Six concept questions, first v4 wording | All six opened with a direct answer. One explanation wrongly said a recovered server could get requests before the next check, so the lesson rules were corrected. |
| Two other wordings | Rejected. One contradicted the scene. The other returned `INVALID_MODEL_OUTPUT` for 3 of 5 questions, cause not found. |
| Final wording (first v4 wording plus corrected rules) | The original question was answered correctly. |
| Estimated cost | About ₹1.20 |

Known mentor gaps: "I turned Server A off but my request still went there and failed. Why?" was answered once and once met with "Which server do you want to act on?". A Roman-script Hinglish question was answered in Devanagari.

**Voice chosen.** Krisha picked `ritu_hi_edtech` for both languages after samples of five voices were generated. `aparna_en_edtech` and `simran_enhi_customer` were added for about ₹0.44. This is one person's choice, not a listener study. No published listener ranking of individual Bulbul v4 voices was found.

**Not tested.** More speakers, accents, noise, a physical microphone, Safari and Firefox, real phones, and whole-transcript accuracy in the 16-call run, which scores key terms and negation only.

**Open for #21.** The glossary stays `pronunciationReviewed: false` until a native Hindi speaker confirms that Server A and Server B sound distinct in the chosen voice. The recordings have not been deleted yet.

### Acceptance check for #11

56 browser, 252 unit and 6 offline provider tests pass on the final code, along with the type check and production build. Screenshots of listening, transcribing, review, speaking and a blocked microphone cover 360 px and 1440 px in English and Hindi. Cancelling sign-in with Escape at 1440 px and with the close button at 360 px kept the typed draft and sent no paid request. That was checked by script against local Supabase and is not in the automated suite.

One difference from the issue: audio replies have Listen and Stop only, with no pause or seek. Listening again uses the cached clip and makes no new call.
