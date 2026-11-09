# NeuralBridge HQ: architecture proposal (for CEO review)

Status: **APPROVED by Pratham Kantute on 10 Nov 2026** ("i approve the plan go ahead"). Build progress is tracked in [04-plan.md](04-plan.md), section 13. The approval levels follow the operating model Pratham confirmed the same day; see [03-build.md](03-build.md), section 11.

| File | Deliverables |
|---|---|
| this file | 1. Executive architecture proposal, decisions needed, architecture decision records |
| [01-research.md](01-research.md) | 2. Provider research with sources and dates · 3. Capability and cost comparison |
| [02-design.md](02-design.md) | 4. Workforce org chart · 5. Model assignment and fallback matrix · 6. Token optimisation · 7. Orchestration · 8. 11-floor HQ specification |
| [03-build.md](03-build.md) | 9. Database schema · 10. API architecture · 11. Security and permission matrix |
| [04-plan.md](04-plan.md) | 12. MVP feature list · 13. Roadmap · 14. Monthly cost in INR · 15. Risk register · 16. Testing and acceptance |

---

## 1. Executive proposal

### What exists today (inspected, not assumed)

NeuralBridge OS already does a large part of "an AI company that does real work", and it works:

| Already working | Where |
|---|---|
| Clients, projects, gates G0 to G5, stage workflow, checklists | `src/lib/workspace.ts`, `src/lib/workflow.ts` |
| Register (the only source of client facts), append-only history enforced by database triggers | `src/lib/register.ts`, `src/lib/schema.ts` |
| Documents with a deterministic rules check plus an independent AI check, approval rules | `src/lib/docs/*` |
| Orchestrator plans, CEO approves the plan, steps run, resume after failure | `src/lib/tasks/tasks.ts` |
| 8 AI providers behind one call path, with a **privacy gate** that blocks providers that may train on client data | `src/lib/llm/catalog.ts`, `providers.ts`, `run.ts` |
| Every AI call logged: input/output files, tokens, time, cost basis | `agent_runs` table |
| Live event stream and an isometric **Agent Floor studio** whose characters only move for recorded events | `src/lib/events.ts`, `src/components/world/*`, `src/lib/world/behaviour.ts` |
| Quotes, invoices, payments in plain code (whole paise) | `src/lib/billing/*` |

What is **missing** for the HQ vision: a model router (today each agent has one fixed model, no fallback), budgets and a cost dashboard, a company structure (departments, employees, managers), structured hand-overs and reviews between agents, a general approval engine, meetings, scoped memory, a sandbox where QA can actually run tests, and the multi-floor building view.

### The proposal in one paragraph

Keep the current Next.js + TypeScript + libSQL system and grow it into the HQ. Do not rewrite it in Python. Add one central, deterministic **Model Router** (plain code, no AI) that picks a model for every call from a policy list, filtered by the data's sensitivity, provider health, quota and budget, and scored by *cost per accepted result*. Make "employees" rows in a table (identity, department, manager, permissions, routing class), all sharing the same few models. Agents talk only through **work items, hand-overs and reviews** stored in the database, never free chat. The 11-floor HQ is a *view*: each floor is the existing studio engine showing that department, plus a light 3D building overview for navigation.

### Two findings that change the brief

1. **Your Claude subscription must not power automated work.** Anthropic's Consumer Terms forbid access "through automated or non-human means, whether through a bot, script, or otherwise" except "when you are accessing our Services via an Anthropic API Key or where we otherwise explicitly permit it". The Claude Code legal page says developers building products or services "should use API key authentication". Today the Researcher and Coder run `claude -p` on your login. In the HQ, the router will **never** send automated work to the subscription. Claude Code on your login stays only for jobs you start yourself. Sources are in 01-research.md, section 2.8.
2. **Claude is not expensive. Your subscription is what is scarce.** Through the API, Claude Haiku 5.5 costs $0.10 per 1M input tokens and $0.50 per 1M output tokens. That makes it one of the cheapest models that is also cleared for client information, cheaper than paid Gemini Flash-Lite. Claude Opus 5.5 is $4 / $20. With an API key, routine work can run on Haiku 5.5 and Groq for a few rupees a day. Opus stays the escalation tier.

### Data sensitivity decides the provider first, price second

| Data class | Example | Allowed providers |
|---|---|---|
| PUBLIC | Researching a vendor's public API docs, marketing ideas with no client named | Any, including free tiers that may train (Gemini free, OpenRouter `:free`, DeepSeek) |
| INTERNAL | NeuralBridge's own plans, prices, finances | Only providers cleared in `catalog.ts` (no training on inputs) |
| CLIENT | Anything from a register, upload, transcript or client code | Cleared providers only, and only that project's context |
| RESTRICTED | Keys, passwords, bank details, ID numbers | **No model at all.** Plain code only |

This is how free tiers are used *legally and safely*: only for PUBLIC work.

---

## 2. Target architecture (one process, clear modules)

```mermaid
flowchart TB
  CEO[CEO: dashboard, approvals, HQ view] --> UI[Next.js app: pages, server actions, SSE]
  UI --> ORCH[Orchestration: work items, hand-overs, reviews, meetings]
  ORCH --> POL[Policy and approval engine]
  ORCH --> MEM[Memory and context builder]
  ORCH --> ROUTER[Model router: deterministic]
  ROUTER --> BUD[Budgets and cost ledger]
  ROUTER --> HEALTH[Provider health and circuit breakers]
  ROUTER --> ADAPT[Provider adapters: Anthropic, Groq, Gemini, OpenAI, Mistral, OpenRouter, Ollama]
  ORCH --> TOOLS[Tool service: workspace files, git branches, Docker test sandbox, web search]
  ORCH --> EV[(agent_events)]
  EV --> HQ[HQ view: building overview + per-floor studio]
  ORCH --> DB[(libSQL: register, work items, approvals, ledger, audit)]
```

The modules are TypeScript folders with one public file each, so they can be split into separate services later. No microservices now.

---

## 3. Architecture decision records

Each decision compares at least two options. "Chosen" is a recommendation until you approve it.

**ADR-1. Language and runtime: keep the Next.js/TypeScript modular monolith** (instead of rebuilding with Python + FastAPI)
- *Keep TS*: about 6,000 lines of working, tested code. One language, one process. The rules (append-only triggers, privacy gate, approval rules) are already enforced here.
- *Python/FastAPI*: better ML libraries. But it means a second runtime, rewriting working rules (each rewrite risks breaking a safeguard), and two deploy targets.
- **Chosen: keep TS.** Add an optional Python worker later, only if fine-tuning or ML evaluation needs it.

**ADR-2. Database: stay on SQLite/libSQL (Turso when moving to cloud)** (instead of PostgreSQL now)
- *libSQL*: already in use, triggers in place, one file to back up, Turso needs no code change.
- *PostgreSQL*: better concurrent writes and row-level security, but needs a server and a migration of every trigger.
- **Chosen: libSQL now.** Move to PostgreSQL when more than one person logs in or several worker processes write at once.

**ADR-3. Task queue: a jobs table in the database plus one worker loop** (instead of Redis/BullMQ)
- *DB queue*: durable, survives restarts (tasks are already marked "interrupted" and can resume), nothing new to install.
- *Redis*: needed only for many parallel workers. Unnecessary parallel execution is against the cost goal anyway.
- **Chosen: DB queue**, with a concurrency limit per provider.

**ADR-4. HQ visual: extend the existing studio per floor, plus a light 3D overview** (instead of a full realistic 3D build now)
- *Option A: per-floor isometric studio + React Three Fiber overview.* The building, made from simple shapes drawn in code, is for picking a floor. Inside, each floor is the existing studio engine, whose behaviour rules are already tested. Low cost, consistent, honest by design.
- *Option B: full realistic 3D (Three.js, GLB models made in Blender).* This is closest to the brief, but every robot, desk and room must be modelled by us (no third-party character art, CLAUDE.md rule 11). Weeks of asset work before any business value, and the 3D engine would need its own honesty tests.
- **Chosen: A for the MVP. B becomes a Phase 5 option**, once the backend is proven. React Three Fiber and Three.js are new dependencies and need your approval.

**ADR-5. Where QA runs code: a local Docker sandbox** (instead of a cloud sandbox)
- *Docker* (installed: version 29.8.2): no network, project workspace mounted read-only plus a scratch folder, fixed commands only (install, test, lint), time and memory limits. Free.
- *Cloud microVMs* (for example Vercel Sandbox): stronger isolation, but per-use cost (not researched) and client code leaves the laptop.
- **Chosen: Docker.** Agents still never get a shell. The *app* runs a fixed command list in the container and saves the output as evidence.

**ADR-6. Claude access: an API key for every automated call** (instead of using the subscription for automation)
- See finding 1. The `claude-cli` provider stays available only for jobs you start yourself.

**ADR-7. Router logic: deterministic code** (instead of "ask an AI which model to use")
- An AI router costs tokens on every call and cannot be audited. A scoring function over measured success rates, prices and health is free, testable and explainable.

---

## 4. Decisions needed from you before any building

| # | Decision | Recommendation |
|---|---|---|
| D1 | Approve ADR-1 to ADR-7 | Approve |
| D2 | Create an Anthropic API key with a monthly spend limit, for automated Claude calls | Yes: it is required for finding 1 |
| D3 | Stop automatic routing to `claude-cli` (keep it for jobs you start) | Yes |
| D4 | Allow free tiers that may train, for PUBLIC work only | Yes, with the data-class gate |
| D5 | DeepSeek (data processed in the People's Republic of China): PUBLIC only, or not at all? | PUBLIC only, or skip |
| D6 | Install Ollama (about 4 GB disk) and benchmark small models on this laptop | Yes, it is a non-destructive test |
| D7 | Put this project under git (it is not a git repository today) and push to a private remote | Yes, before any HQ code |
| D8 | Login: the MVP stays local-only (listening on 127.0.0.1, one user). Real login is added before the cloud move | Yes |
| D9 | Monthly budget caps (the starting numbers are yours to choose) | See 04-plan.md, section 14 |
| D10 | MVP scope = Phases 1 and 2 in 04-plan.md | Approve |
