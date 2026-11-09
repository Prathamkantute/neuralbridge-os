# 12. MVP features · 13. Roadmap · 14. Monthly cost (INR) · 15. Risks · 16. Testing and acceptance

## 12. MVP feature list (Phases 1 and 2)

**Phase 1: operational foundation**
1. Git for this project, with a private remote (D7). This comes before anything else.
2. Model registry (`model_registry`), seeded only with the ids and prices verified in 01-research.md, each with its source URL and date.
3. Central router (`chooseModel`, pure): data-class gate, health, circuit breakers, budget check, fallback, escalation, plus a `/api/router/preview` dry run.
4. At least **two independent providers live**: Anthropic API key (D2) + Groq. Optional: Gemini paid, local Ollama after the benchmark.
5. Cost ledger in micro-USD, budgets with warning and block, a cost dashboard, and cost per accepted deliverable.
6. Organisation: departments, employees, role templates. Only the MVP employees are active.
7. Work items, dependencies, hand-overs with evidence, reviews, bounded review rounds.
8. The general approval engine plus your single approval queue (document and gate approvals are kept, and also written here).
9. Scoped memory entries (decisions, lessons, summaries). The register stays the only source of client facts.
10. Audit for every CEO action (exists; extended).
11. Login: local-only, single user (D8).

**Phase 2: one complete department (Software Engineering)**
1. ENG-MGR → ENG-ARCH → ENG-DEV-1 → QAS-TEST-1 → QAS-REV → CEO, with work moving through `work_items`.
2. The developer edits only in the project workspace, on a git branch per work item.
3. The Docker sandbox runs allow-listed `install`/`test`/`lint` with no network. Output is stored as `sandbox_runs` evidence.
4. Independent review on a different provider family. The author can never approve its own work.
5. Engineering floor (level 6) and the executive approval desk shown live in the existing studio, driven only by events.

## 13. Phased implementation roadmap

Complexity: S (under a day of build), M (1–3 days), L (3–7 days), for this solo, laptop-based project. Estimated cost means **model spend during testing** at the 01-research.md prices. Building itself happens in your own interactive Claude Code sessions.

| # | Milestone | Scope and deliverables | Depends on | Complexity | Acceptance criteria | Tests | Est. model cost |
|---|---|---|---|---|---|---|---|
| M0 | Safety net | git init + private remote, `docs/hq` approved, Ollama benchmark (D6) | D1, D6, D7 | S | history exists; benchmark table recorded: tokens/s and pass/fail for 3 models × 3 tasks | none (measurement) | ₹0 (local) |
| M1 | Router and registry | `model_registry`, `routing_policies`, `provider_health`, `route_decisions`, `chooseModel`, adapters `classify()`, Anthropic API key in use | M0, D2 | L | routine call goes to the cheapest eligible model; CLIENT data never reaches a non-cleared provider; a 429 opens the circuit and falls back; `claude-cli` is never chosen automatically; every decision is explained in `route_decisions` | unit: eligibility, scoring, circuit timings, escalation; contract tests with recorded responses; fault injection | 20 routine smoke calls ≈ ₹3 |
| M2 | Ledger and budgets | `llm_calls`, `call_outcomes`, `budgets`, dashboard, warning at 80% and block at 100% | M1, D9 | M | dashboard numbers equal the hand-computed sum of the ledger; at the limit, new non-R0 calls queue | unit: integer cost maths, period boundaries (IST vs UTC), estimate labelling | ₹0 (mock) |
| M3 | Work and approvals | `work_items`, deps, `handovers`, `reviews`, `approvals`, policies, one CEO queue | M1 | L | a hand-over without evidence is refused; self-approval is refused; review rounds stop at {max_review_rounds} and escalate | unit: every state transition, policy chains; DB triggers refuse edits | ₹0 (mock) |
| M4 | Organisation | departments, employees, templates, CEO pause and stop, employee directory page | M3 | M | a paused employee gets no work; permissions come only from the employee row | unit: permission checks, cross-project refusal | ₹0 |
| M5 | Engineering department | branch per item, Docker sandbox, ENG → QA → CEO flow, level-6 floor | M3, M4 | L | one real project item goes from requirement → code → sandbox tests → independent review → CEO approval, with evidence stored | end-to-end test in mock mode + one real run; sandbox has no network (checked by a test that tries to connect out) | one real run of 10 heavy Sonnet calls ≈ ₹114 |
| M6 | Evaluation set | 30 NeuralBridge-style cases with graders; success rates fed to the router | M1 | M | each candidate model has a measured success rate per class; candidates below {min_success_rate} are dropped | the graders are tested on known good and bad answers | 30 cases × 4 models at routine sizes ≈ $1.07 ≈ ₹102 |
| M7 | Memory | scoped `memory_entries`, task summaries, a context builder with brief size limits | M3 | M | briefs stay under their token limit; no cross-project memory | unit: scoping, supersede chain | ₹0 |
| M8 | Boardroom | meetings, agenda from code, at most departments + 1 calls | M3, M4 | M | minutes produce real work items and approvals; a meeting costs ≤ the planned number of calls | unit + mock end-to-end | 4 routine Haiku reports + 1 heavy Sonnet call ≈ ₹12 |
| M9 | HQ overview | React Three Fiber tower (code-drawn), floor switcher, live glow from events, floors 6, 10 and 11 detailed | M5, ADR-4 | L | no glow or movement without a recorded event; 60 fps on this laptop; works at 390 px with a 2D floor list | `behaviour.ts` honesty tests for every new state; performance trace | ₹0 |
| M10+ | Expansion | more departments, cloud move with real login, PostgreSQL if needed, optional detailed 3D (ADR-4 option B) | M1–M9 | L each | per milestone | per milestone | per milestone |

MVP = **M0 to M6**. The MVP is done only when the Phase 2 end-to-end acceptance test passes with stored evidence. M7 to M9 come next.

## 14. Monthly cost estimate (INR)

Rate: ₹95.2492 per USD, RBI reference rate of 6 Nov 2026 (01-research.md). Model costs use the per-task prices in 01-research.md section 3, with a **×2 safety factor** for thinking tokens and retries.

The task volumes are **assumptions for you to replace**, not forecasts:

| Plan | Assumed tasks per month (routine on Haiku 5.5 / heavy on Sonnet 5.5 / critical heavy on Opus 5.5) | Model spend | ×2 | **INR / month** |
|---|---|---|---|---|
| Bootstrap | 300 / 20 / 5 | $0.405 + $2.40 + $1.20 = $4.005 | $8.01 | **≈ ₹763** |
| Balanced | 1,000 / 60 / 20 | $1.35 + $7.20 + $4.80 = $13.35 | $26.70 | **≈ ₹2,543** |
| Growth | 4,000 / 200 / 60 | $5.40 + $24.00 + $14.40 = $43.80 | $87.60 | **≈ ₹8,344** |

| Cost line | Bootstrap | Balanced | Growth |
|---|---|---|---|
| Model API (above) | ≈ ₹763 | ≈ ₹2,543 | ≈ ₹8,344 |
| Infrastructure and hosting | ₹0 (this laptop) | ₹0 (this laptop) | [TO CONFIRM: cloud host chosen at M10] |
| Database | ₹0 (local file) | ₹0 (local file) | [TO CONFIRM: Turso plan] |
| Storage and backup | [TO CONFIRM: your Google Drive plan] | same | [TO CONFIRM: object storage] |
| Monitoring | ₹0 (built-in dashboard) | ₹0 | ₹0 to [TO CONFIRM] |
| Development tools | your Claude plan [TO CONFIRM: plan price] | same | same |
| GitHub private repository | [TO CONFIRM: GitHub plan] | same | same |
| Forex fee and GST on foreign services | [TO CONFIRM: with your CA] | same | same |

How to read this:
- **Fixed costs:** subscription, GitHub, storage. **Variable:** model API.
- **Free-tier assumption:** none is counted. Gemini free, OpenRouter `:free` and Groq free can cut PUBLIC-work costs, but they can end at any time.
- **Price changes already announced:** `gemini-3.8-flash` doubles on 1 Jan 2027 and `gemini-4-argon` doubles on 1 Dec 2026. The plans above use Claude for the routine and heavy tiers, so they are not affected.
- **Optional upgrades:** Gemini paid as a second-opinion checker on `gemini-3.1-pro-preview` (₹2.86 per routine-size check, ₹12.57 per heavy-size check), Anthropic Batch API for overnight jobs at half price.
- **Budget caps (D9) are your decision.** A sensible pattern is a monthly company cap of about 1.5× the plan you pick, a per-project cap, and a daily cap of 1/20 of the monthly cap. The router enforces whatever numbers you set.

## 15. Risk register

| ID | Risk | Likelihood | Impact | Owner | Mitigation |
|---|---|---|---|---|---|
| R1 | Automated use of the Claude subscription breaks Anthropic's terms; the account is restricted | High if unchanged | High | Pratham | ADR-6: API key for automation; `claude-cli` only for jobs you start (D2, D3) |
| R2 | Client data sent to a free tier that trains on it | Medium | High | System | data-class gate in the router + the existing privacy verdicts; tests prove CLIENT data is refused |
| R3 | Provider prices change (two Gemini price doublings are already announced) | High | Medium | AIML-EVAL | `model_registry` keeps dated prices; monthly re-check; budgets stop overruns |
| R4 | Models retired (Gemini 2.5 re-routed 1 Dec 2026; Mistral Devstral already retired) | High | Medium | AIML-EVAL | registry `status`; router skips retired models; monthly check |
| R5 | DeepSeek data processed in the People's Republic of China | n/a | High for client data | Pratham | PUBLIC only or not used (D5) |
| R6 | Local models too slow on a 4 GB GPU | Medium | Low | AIML-EVAL | M0 benchmark before any routing to local models |
| R7 | Scope explosion (11 floors, 70 roles) delays useful output | High | High | Pratham | MVP = M0 to M6; dormant employees cost nothing; floors added one at a time |
| R8 | This project is not under version control, so a bad change cannot be undone | Present now | High | Pratham | M0: git + private remote (D7) |
| R9 | Prompt injection from web pages or uploads makes an agent misuse tools | Medium | High | QAS-SEC | data wrapping; tools fixed by employee row; no shell; sandbox has no network |
| R10 | Agents claim work they did not do | Medium | High | System | hand-overs need evidence (file hashes, sandbox run ids); code checks the evidence |
| R11 | Runaway loops or costs | Medium | Medium | System | bounded rounds, 3 models max per call, budgets with auto-block |
| R12 | Laptop loss or failure loses all data | Low | Very high | Pratham | daily backup of `data/` plus a restore drill each milestone |
| R13 | 3D view costs weeks and slows the laptop | Medium | Medium | Pratham | ADR-4: lightweight overview first; detailed 3D only after the MVP |
| R14 | Free-tier limits for Groq and Gemini not verified (numbers only in the consoles) | n/a | Low | Pratham | read them in each console before relying on them; the router treats 429 as normal |
| R15 | Cerebras and Cloudflare data handling not verified | n/a | Medium | Pratham | not cleared; not used for CLIENT or INTERNAL data |
| R16 | `_to_delete/` holds old zip files and copies of source | Low | Low | Pratham | you decide; nothing deleted by us |

## 16. Testing and acceptance strategy

| Layer | What is tested | How |
|---|---|---|
| Unit (vitest, as today) | `chooseModel` eligibility and scoring, circuit timings, budget maths in integers, approval transitions, permission checks, hand-over evidence validation, robot honesty rules in `behaviour.ts` | pure functions; every rule has at least one failing case |
| Database | append-only triggers on every new history table; cross-project refusal | throwaway database, as `tests/register.test.ts` does today |
| Adapter contract | each provider's real response and error shapes (429, 5xx, auth, refusal) | recorded fixtures, scrubbed of personal data, as with `tests/fixtures/claude-stream.jsonl` |
| Fault injection | provider down, quota hit, Claude fully unavailable | fake adapters that fail on cue; assert fallback, escalation and that routine work continues with Claude off |
| End-to-end (mock mode, Playwright) | requirement → work items → code → sandbox → review → CEO approval; the floor shows each state only after its event | mock providers labelled MOCK; screenshots per state; 390 px with no horizontal scroll |
| Real acceptance (with your keys) | one Phase 2 run on a test project; evaluation set M6 | evidence stored; cost of the run reported from the ledger |
| Security | sandbox cannot reach the network; agents cannot widen tools; keys never appear in logs or prompts | dedicated tests plus a key-pattern scan of the `data/` logs |

The MVP is accepted when all of these are true at once:
- Routine work runs with Claude switched off.
- At least two providers serve calls through the router.
- A CLIENT-data call is never routed to a non-cleared provider.
- The engineering flow completes with stored evidence and your approval.
- Every robot movement in the test run maps to a recorded event.
- `npm test`, `typecheck`, `lint` and `build` pass.
