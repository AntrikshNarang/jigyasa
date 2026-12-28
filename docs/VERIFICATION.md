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
