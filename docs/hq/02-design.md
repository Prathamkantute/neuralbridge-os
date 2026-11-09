# 4. Workforce · 5. Model matrix · 6. Token optimisation · 7. Orchestration · 8. The 11-floor HQ

## 4. Agent workforce organisation chart

An **employee** is a row in a table: an identity with a department, manager, permissions, tools, memory scope and a *routing class*. It is **not** a running process and does not have its own model. Sixty employees cost nothing until one is given work. Many roles need no AI at all: their "work" is plain code (metrics, money, status).

```mermaid
flowchart TB
  CEO[CEO: Pratham Kantute, human, final authority]
  CEO --> COO[EXE-COO Operations]
  CEO --> CTO[EXE-CTO Technology]
  CEO --> CFO[EXE-CFO Finance: code-first]
  CEO --> CPO[EXE-CPO Product]
  CEO --> CSO[EXE-CSO Security]
  CTO --> ENG[ENG Software Engineering]
  CTO --> AI[AIML AI and ML]
  CSO --> QA[QAS QA and Security: independent of ENG]
  CPO --> PRD[PRD Product and Design]
  COO --> RES[RES Research and Intelligence]
  COO --> SAL[SAL Business Development and Sales]
  COO --> MKT[MKT Marketing and Branding]
  COO --> DEL[DEL Client Delivery and Support]
  CFO --> FIN[FIN Finance and Administration]
```

Employee IDs are `DEPT-ROLE[-n]`. **MVP** marks the employees active in Phases 1 and 2. All others are defined but dormant.

| Dept | Employees (ID: role) | Today's agent it grows from |
|---|---|---|
| EXE | EXE-COO (MVP: plans work and runs meetings), EXE-CTO (MVP: reviews major technical changes), EXE-CFO, EXE-CPO, EXE-CSO | Orchestrator |
| ENG | ENG-MGR (MVP), ENG-ARCH (MVP), ENG-DEV-1 (MVP), ENG-BE, ENG-FE, ENG-FS, ENG-DB, ENG-OPS, ENG-INT | Coder |
| AIML | AIML-MGR, AIML-LLM, AIML-RAG, AIML-AGT, AIML-ML, AIML-DS, AIML-EVAL (MVP: runs the model evaluation set) | none |
| QAS | QAS-MGR, QAS-TEST-1 (MVP), QAS-AUTO, QAS-REV (MVP: code review), QAS-SEC, QAS-PERF, QAS-REL | Checker, Second checker |
| PRD | PRD-PM, PRD-BA (MVP: requirements from the register), PRD-UX, PRD-UXR, PRD-DOC | Drafter |
| RES | RES-MGR, RES-TECH (MVP), RES-MKT, RES-COMP, RES-DOC | Researcher |
| SAL | SAL-MGR, SAL-LEAD, SAL-BD, SAL-PROP (proposal writer), SAL-CRM | Drafter |
| MKT | MKT-MGR, MKT-CONT, MKT-SEO, MKT-SOC, MKT-BRAND | Quick helper |
| FIN | FIN-MGR, FIN-ACC, FIN-COST (code-first: cost reports from the ledger), FIN-ADM, FIN-HR, FIN-REC | none (billing is plain code) |
| DEL | DEL-MGR, DEL-IMPL, DEL-SUP, DEL-TECH, DEL-DOC | Drafter |

Hard rules:
- No employee approves its own work. QAS staff are never assigned ENG work. FIN money is code only (CLAUDE.md rule 12).
- No employee sends anything outside NeuralBridge, commits money or signs. Those are CEO approvals (section 11 in 03-build.md).
- Every employee record holds: ID, name, department, designation, manager, supervisor, role template, routing class, tools, permissions, responsibilities, metrics, status, memory scope.

## 5. Model assignment and fallback matrix

Employees inherit a **role template**. A template gives a routing class, tools and context, so the matrix stays at about 15 rows instead of 60.

**Routing classes** (the router chooses within a class; candidates are listed in preference order):

| Class | Used for | Candidates in order (CLIENT data) | Extra candidates for PUBLIC data only | Fallback when all are down |
|---|---|---|---|---|
| R0 none | metrics, money, status, schedules | plain code | | n/a |
| R1 tiny | classify, extract fields, route | `claude-haiku-5-5`, `openai/gpt-oss-20b` (Groq), local `qwen3:4b`* | Gemini free `gemini-3.1-flash-lite` | queue and retry later; never escalate to premium |
| R2 light | summaries, notes, routine docs, internal emails | `claude-haiku-5-5`, `openai/gpt-oss-120b` (Groq), `gemini-3.5-flash-lite` (paid) | Gemini free, OpenRouter `:free` | R3 with a checker step |
| R3 write | client documents, proposals, SOW | `claude-sonnet-5-5`, `gemini-3.8-flash` (paid) | | R4, or escalate to CEO |
| R4 code | code generation and debugging | `claude-sonnet-5-5`, `gpt-6.1-terra`* | `deepseek-flash`* | escalate to CEO (no silent downgrade) |
| R5 reason | architecture, analysis, hard review | `claude-sonnet-5-5`, `gemini-3.1-pro-preview` (paid) | `deepseek-v4-pro`* | R6 if critical |
| R6 premium | critical decisions, final review of major deliverables | `claude-opus-5-5`, `gemini-4-argon` (paid)* | | **escalate to CEO** |
| R7 research | web search with sources | Claude API web search tool†, Gemini grounding (paid) | | CEO starts `claude-cli` manually |
| R8 check | independent review | a **different provider family** from the author: Anthropic ↔ Google | | blocking issue: "check could not run" (fail closed) |

\* Candidate until it passes the M6 evaluation. † Anthropic web search pricing was **not verified** in this research, so it is [TO CONFIRM] before use.

**Role templates:**

| Template | Employees | Class | Tools | Context received | Expected cost per task (from 01-research.md section 3) | Escalates when |
|---|---|---|---|---|---|---|
| Planner | EXE-COO, ENG-MGR, managers | R2 (R5 for new projects) | none | task brief, project summary, employee list | ₹0.13 to ₹2.86 | plan names an agent it may not use; more than 8 steps |
| Architect | ENG-ARCH, EXE-CTO | R5 | read workspace | requirements, existing ADRs | ₹2.57 to ₹12.57 | major change goes to CTO review, then CEO |
| Developer | ENG-DEV, ENG-BE/FE/FS/DB/INT | R4 | read and edit workspace (branch only) | work item, affected files, acceptance criteria | ₹11.43 heavy | 2 failed review rounds |
| Tester | QAS-TEST, QAS-AUTO | R2 (writing tests: R4) | run fixed test commands in the Docker sandbox | work item, diff, acceptance criteria | ₹0.13 to ₹11.43 | sandbox cannot run, which counts as blocking |
| Reviewer | QAS-REV, QAS-SEC | R8 | read diff | diff, criteria, security checklist | ₹2.57 | any blocking finding goes back to the author |
| Writer | PRD-BA, SAL-PROP, DEL-DOC, PRD-DOC | R3 | none | register (CLIENT data), template | ₹11.43 | fact missing: `[TO CONFIRM]`, never a guess |
| Researcher | RES-* | R7 | web search, web fetch | question only (PUBLIC data) | depends on searches | sources disagree |
| Helper | MKT-*, FIN-ADM, DEL-SUP | R1/R2 | none | narrow brief | ₹0.13 | anything legal, commercial or financial goes to a human |
| Ledger | FIN-COST, FIN-ACC, EXE-CFO | R0 (R2 to word the report) | read ledger | numbers computed by code | about ₹0 | any number not traceable to a record |
| Evaluator | AIML-EVAL | R1 to R6 (runs the evaluation set) | none | eval cases | budget-capped | success rate drops below its threshold |

## 6. Token and cost optimisation engine

Ordered by saving per hour of work:

1. **Do not call a model** when code can do the job (R0): status reports, metrics, cost reports, reminders, routing decisions.
2. **Compact task brief** (JSON, under about 1,500 tokens) instead of whole histories: objective, acceptance criteria, ids of relevant register entries, the files to touch, and earlier decisions by id. The context builder assembles it from the database. The agent asks for more by id if needed (at most 2 extra fetches).
3. **Scoped context**: only this project's data (it is already per-project). For non-document work, only the register entries a work item cites. Document drafting keeps the full register, because the register is the only source of facts (CLAUDE.md rule 1).
4. **Provider prompt caching**: a stable prefix first (`_rules.md` + agent prompt + template), volatile parts last. The existing prompt order already does this. Anthropic cache reads are about a tenth of the input price.
5. **Result cache**: key = hash(model, prompt version, input hashes, register version). It is reused only while every input version is unchanged, and never for anything that was rejected.
6. **Batching**: several small extractions from one document become one call with a JSON schema. Work that is not urgent (overnight reports, evaluation runs) uses the Anthropic Batch API at half price.
7. **Bounded loops**: at most {max_review_rounds} review rounds per work item (recommended 2, for you to confirm), then escalate. At most 3 models tried per call and 1 retry per model.
8. **Output limits**: each schema sets a `max_tokens` that fits the job. JSON output, no essays.
9. **Budgets**: daily, weekly and monthly limits per company, department and project. At 80%, only R0 to R2 run and you are told. At 100%, everything except R0 queues for your approval.

**Cost dashboard** (computed by code from the ledger): input and output tokens, cost per provider, department, project and task, failed and retried spend, cache hit rate, success rate per model and class, this month's spend, and an end-of-month estimate (linear from spend to date, labelled as an estimate). **Cost per accepted deliverable** = total cost of all calls on items that were accepted ÷ number of accepted items.

## 7. Company orchestration

### Work item lifecycle

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> assigned: manager or COO assigns
  assigned --> working: worker picks it up
  working --> waiting_input: missing fact or dependency
  waiting_input --> working: answered
  working --> in_review: hand-over submitted with evidence
  in_review --> changes_requested: reviewer finds blocking issue
  changes_requested --> working
  in_review --> awaiting_approval: needs a human approval category
  in_review --> completed: auto-approval category
  awaiting_approval --> completed: CEO approves
  awaiting_approval --> changes_requested: CEO requests changes
  working --> failed: error after fallbacks
  failed --> assigned: resume
  working --> blocked: budget, dependency, provider outage
  blocked --> assigned
```

A work item uses the JSON shape from your brief: `task_id`, `assigned_by`, `assigned_to`, `objective`, `priority`, `dependencies`, `acceptance_criteria`, `deadline`, `status`. A **hand-over** must contain: work completed, files modified, tests performed, known limitations, outstanding tasks, evidence (file hashes, test output ids), and the next recommended action. A hand-over without evidence is rejected by code before any reviewer sees it.

### How one call is routed

1. The context builder makes the brief and labels its **data class** (the highest class of any input).
2. The router gets the candidates of the routing class and drops any that fail: privacy verdict for this data class (`catalog.ts`), key present, circuit not open, budget headroom, context window fits, `claude-cli` (unless the CEO started the job).
3. Score = estimated cost ÷ success rate. Success rate = (accepted + 1) ÷ (attempts + 2) for that model and class. Ties go to policy order. Critical items only consider models at or above their minimum capability tier.
4. Call it. On failure:
   - rate limit (429): the model is unavailable until its `retry-after`, else 60 s, doubling up to 1 h
   - 5xx three times: circuit open for 5 minutes
   - auth error: disabled until the CEO fixes it
   - Then try the next candidate.
5. A fallback to a lower tier on a non-critical item adds a mandatory check step. On a critical item it escalates to you instead.
6. Every decision is written to `route_decisions` and emitted as a `route_selected` or `fallback` event, so the floor can show it.

### Agent lifecycle and robot behaviour (honesty rules)

| Employee state | Comes from | What the robot may do (extends `src/lib/world/behaviour.ts`) |
|---|---|---|
| Available | no open work | wander, lounge, coffee: things that do not look like work |
| Working | a running call, or a running sandbox command | at the desk; types only while events arrive |
| Waiting for input | `waiting_input` | at the desk, hand raised; a question bubble shows the actual question |
| Under review | its hand-over is `in_review` | the reviewer robot (not the author) holds that paper at its desk |
| Blocked | `blocked`, with a reason | at the desk, a red tag with the reason text |
| In a meeting | a `meetings` row is `in_progress` and lists this employee | sits in that meeting room |
| Completed | the hand-over is accepted | one cheer, then available |
| Failed | the call failed after fallbacks | at the desk, head in hands, the error in plain words |
| Offline | its provider is disabled, or the employee is paused by the CEO | not on the floor; badge in the directory |

### Meetings (boardroom)

These are evidence-driven and cheap:
- **Prepare** (R0): code pulls metrics, blocked items, budget and approvals into a structured agenda.
- **Report** (R2, one call per department, under 300 words each): each manager summarises its own numbers.
- **Run** (R5, one call): the COO lists disagreements, proposed decisions and action items as JSON.
- **Close**: decisions needing CEO authority become approval items, and action items become work items.

That is at most departments + 1 calls per meeting, with no chatter.

### CEO controls

Assign work, create projects, approve or reject or request changes or delegate, pause or resume or stop any employee or project, change any routing class's candidates (edit `config/routing.json` and it applies on the next call), set budgets, see everything. No agent can change permissions, budgets, routing or policies. Those are CEO actions in code, recorded in the audit log.

## 8. The 11-floor HQ specification

**Principle:** the building is a *window* onto the database. Every robot, light and screen reflects a row or an event. An empty floor is shown as empty.

| Level | Floor | Rooms | Robots | Live data shown |
|---|---|---|---|---|
| 11 | Executive | CEO office (your desk = the approval desk), boardroom, C-suite offices | EXE-* | approvals waiting, meetings, company metrics wall |
| 10 | Operations centre | provider-health wall, router screen, budget board | EXE-COO desk, AIML-EVAL | provider circuits (open/closed), spend against budget, fallback events |
| 9 | Finance and administration | ledger room, HR desk | FIN-* | invoices due, payments, cost per project (all from code) |
| 8 | QA and security (separate floor from engineering) | test lab (the Docker sandbox shown as a glass room), review booths, release desk | QAS-* | sandbox runs in progress, review queue, defects |
| 7 | AI and ML lab | evaluation bench, model registry board | AIML-* | evaluation runs, success rates per model |
| 6 | Software engineering (first detailed floor) | team pods per project, architecture room, stand-up area | ENG-* | work items by status (kanban wall), branches, hand-overs |
| 5 | Research and intelligence | library, source-check desk | RES-* | research tasks, sources cited |
| 4 | Product and design | requirements room, UX studio | PRD-* | requirements, open decisions from registers |
| 3 | Marketing and branding | content studio | MKT-* | content items awaiting approval |
| 2 | Business development and sales | proposal room, CRM wall | SAL-* | pipeline stages (`workflow.ts`), follow-ups due |
| 1 | Lobby, client delivery and support | reception (new enquiries), handover lounge, support desk | DEL-* | active clients, handovers, support items |

How it is built (ADR-4):
- **Building overview:** React Three Fiber, a low-poly glass tower drawn in code (no imported models). Each floor glows only if one of its employees has an active state. Click a floor to enter it. It is lazy-loaded, so the dashboard never pays for it, and it pauses when the tab is hidden.
- **Inside a floor:** the existing isometric studio engine, one layout per floor (it already supports rooms, desks, furniture and per-person layouts). The new robot states above are added to `behaviour.ts` with unit tests first.
- **Robots:** our own code-drawn style (CLAUDE.md rule 11), with the department colour as a badge.
- **Conventional dashboard** stays the default home page. The HQ is optional.
- **Performance targets:** 60 fps on this laptop with up to 60 robots on one floor and 11 floors in the overview. Draw calls batched per floor. Floors not shown are not drawn.
