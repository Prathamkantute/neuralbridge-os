# 9. Database schema · 10. API architecture · 11. Security and permission matrix

## 9. Database schema (new tables, added beside the existing ones)

Existing tables stay as they are: `clients`, `projects`, `register_entries`, `documents`, `document_versions`, `tasks`, `agent_runs`, `agent_events`, `audit_log`, billing tables, workflow tables, `studio_layouts`.

Money and cost fields are **integers in micro-USD** (cost) or **paise** (rupee amounts). No floating point. Times are ISO-8601 UTC text, like today. **"Append-only"** means database triggers refuse UPDATE and DELETE (CLAUDE.md rule 2); a change is a new row.

| Table | Key columns | Append-only? | Purpose |
|---|---|---|---|
| `departments` | id (`ENG`), name, head_employee_id, floor_level | no (rename allowed, audited) | org structure |
| `employees` | id (`ENG-DEV-1`), name, department_id, designation, manager_id, supervisor_id, template, routing_class, tools_json, permissions_json, memory_scope, status (`available` … `offline`), paused_by, created_at | status changes also go to `employee_status_log` (append-only) | logical employees |
| `model_registry` | id, provider, model_id, routing_classes_json, capability_tier, ctx_window, price_in_micro, price_out_micro, cache_read_micro, source_url, verified_at, status (`active`/`candidate`/`retired`) | yes: a price change is a new row; the latest row wins | verified models and prices |
| `routing_policies` | class, candidates_json (ordered), min_tier_critical, version | yes (versioned) | the matrix in 02-design.md section 5; edits come from `config/routing.json` |
| `provider_health` | id, provider, model_id, at, kind (`ok`/`rate_limit`/`server_error`/`auth`/`quota`), retry_after_s | yes | circuit state is *computed* from this |
| `route_decisions` | id, run_id, work_item_id, class, data_class, candidates_json (each with its reason for being kept or dropped), chosen, fallback_from, est_cost_micro | yes | explains every choice |
| `llm_calls` | extends `agent_runs`: + route_decision_id, cache_read_tokens, cache_write_tokens, cost_micro, cost_basis, result_cache_hit, accepted (set later by review, as a new row in `call_outcomes`) | yes | cost ledger |
| `call_outcomes` | call_id, outcome (`accepted`/`rejected`/`superseded`), by, at | yes | success rates for the router |
| `budgets` | id, scope (`company`/`department`/`project`), scope_id, period (`day`/`week`/`month`), limit_micro, warn_pct, set_by, set_at | yes (new limit = new row) | spend caps (no default numbers) |
| `work_items` | id (`TASK-001`), project_id, parent_id, assigned_by, assigned_to, objective, priority, acceptance_criteria_json, deadline, status, data_class, routing_class, review_rounds | status changes go to `work_item_log` (append-only) | structured tasks |
| `work_item_deps` | work_item_id, depends_on_id | yes | dependencies |
| `handovers` | id, work_item_id, from_employee, completed, files_json (path + sha256), tests_json (sandbox run ids), limitations, outstanding, evidence_json, next_action, at | yes | evidence-based hand-overs |
| `reviews` | id, handover_id, reviewer, verdict (`pass`/`changes`/`blocked`), findings_json, at | yes | independent review |
| `sandbox_runs` | id, work_item_id, image, command (from the allow-list), exit_code, stdout_path, stderr_path, duration_ms, at | yes | test evidence |
| `approvals` | id, category, subject_type, subject_id, requested_by, approver, decision (`approved`/`rejected`/`changes`/`delegated`), reason, evidence_json, at | yes | one approval engine; document and gate approvals keep their own stricter rules and also write here |
| `approval_policies` | category, needs_human (0/1), chain_json, version | yes (versioned) | what needs whom |
| `meetings` | id, kind, agenda_json, status, started_at, ended_at, attendees_json | status in `meeting_log` (append-only) | boardroom |
| `meeting_outputs` | id, meeting_id, kind (`decision`/`action`/`disagreement`), text, owner, creates_work_item_id, creates_approval_id | yes | minutes |
| `memory_entries` | id, scope (`company`/`department`/`project`/`employee`), scope_id, kind (`policy`/`decision`/`lesson`/`summary`), text, source_ref, supersedes_id, version, at | yes (supersede, never edit) | scoped knowledge; never replaces the register |
| `result_cache` | key_hash, model, prompt_version, inputs_hash, output_path, created_at, invalidated_at | rows never deleted (invalidation is a new column value) | reuse identical calls |
| `floors` | level, name, department_id, layout_id (→ `studio_layouts`) | no | the HQ map |

Search stays on SQLite full-text search (`src/lib/search.ts`). Embeddings (`nomic-embed-text`, local) are added only if M7 shows that keyword search misses relevant memory.

## 10. API architecture

Same style as today: **server actions** for CEO actions from pages, **route handlers** for streams and reads, all on `127.0.0.1`. API keys stay on the server (they are never sent to the browser).

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/events?project=&task=&floor=` | GET (SSE) | exists; adds new event types: `route_selected`, `fallback`, `budget_warning`, `budget_blocked`, `handover`, `review_started`, `review_done`, `sandbox_started`, `sandbox_finished`, `meeting_started`, `meeting_ended`, `employee_status` |
| `/api/hq/snapshot?floor=` | GET | floor state for the HQ view (employees, statuses, rooms in use) |
| `/api/router/preview` | POST | dry run: given class + data class, which model would be chosen and why. No model call |
| `/api/work-items` | GET/POST | list and create (CEO or a manager) |
| `/api/work-items/[id]/handover` | POST | submit a hand-over. Code validates the evidence first |
| `/api/work-items/[id]/review` | POST | reviewer verdict |
| `/api/approvals` | GET | your queue across everything |
| `/api/approvals/[id]` | POST | approve / reject / changes / delegate, with a reason |
| `/api/budgets` | GET/POST | read and set limits (CEO only) |
| `/api/costs?group=provider\|department\|project\|model&period=` | GET | dashboard numbers, computed by code |
| `/api/meetings` | GET/POST | schedule and run |
| `/api/employees/[id]/pause` | POST | CEO stop and restart |
| `/api/runs/[id]` | GET | exists; run input and output |

**Provider adapter interface** (fits today's `providers.ts`; every adapter is a small file):

```ts
type ErrorKind = "rate_limit" | "quota" | "auth" | "server" | "bad_request" | "refusal" | "network" | "context_too_long";

interface ProviderAdapter {
  id: ProviderId;                                   // from catalog.ts
  call(req: {
    model: string; system: string; user: string; maxTokens: number;
    jsonSchema?: object; signal: AbortSignal;
    onText?: (delta: string) => void;               // real streamed text only
  }): Promise<{ text: string; model: string; tokensIn: number | null; tokensOut: number | null;
               cacheRead?: number; cacheWrite?: number; reportedCostUsd?: number | null }>;
  classify(error: unknown): { kind: ErrorKind; retryAfterSeconds?: number };
}

// Pure, unit-tested, no I/O:
function chooseModel(input: {
  routingClass: RoutingClass; dataClass: DataClass; critical: boolean; ceoStarted: boolean;
  estTokensIn: number; estTokensOut: number;
  policy: RoutingPolicy; registry: ModelRow[]; health: HealthEvent[]; outcomes: OutcomeStats;
  budget: BudgetState; env: Record<string, string | undefined>; now: number;
}): { chosen: ModelRow | null; considered: { model: string; kept: boolean; reason: string }[]; escalate?: string };
```

**Deployment architecture.**
- *Now:* one Next.js process on your laptop (`npm start`, 127.0.0.1:3000), the libSQL file in `data/`, Docker Desktop for the QA sandbox, an optional Ollama server on 127.0.0.1:11434. Backups: copy `data/` (as today).
- *Later, cloud:* the same app on a host [TO CONFIRM: chosen at the cloud milestone], Turso for the database, object storage for `data/` files. Real login comes before this move (decision D8). The sandbox moves to an isolated worker. Development, staging and production use separate databases, keys and data folders.

## 11. Security and permission matrix

Roles: **CEO** (human), **EXEC** (AI executives), **MGR** (AI managers), **WORKER** (developers, writers, helpers), **QA** (testers, reviewers, security), **FIN** (finance employees), **SYSTEM** (plain code).

| Action | CEO | EXEC | MGR | WORKER | QA | FIN | SYSTEM |
|---|---|---|---|---|---|---|---|
| Read own project's data | ✓ | ✓ | ✓ | ✓ (scoped to its work item) | ✓ (scoped) | ledger only | ✓ |
| Read another client's project | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| Create or assign work items | ✓ | ✓ | ✓ (own department) | ✗ | ✗ | ✗ | ✗ |
| Edit files in the project workspace (git branch `nb/<item>`) | ✓ | ✗ | ✗ | ✓ (developers) | test files only | ✗ | ✗ |
| Run commands | ✓ | ✗ | ✗ | ✗ | via the sandbox allow-list only | ✗ | runs the allow-list for QA |
| Shell access | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Open a pull request (local branch → GitHub) | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | after QA pass + CEO approval |
| Merge to main, deploy, migrate a production database | **CEO approval** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Send anything to a client or outsider | **CEO approval** | draft only | draft only | draft only | ✗ | draft only | ✗ |
| Money: quotes, invoices, payments | ✓ | ✗ | ✗ | ✗ | ✗ | draft only, code computes | ✓ (computes) |
| Approve its own deliverable | n/a | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Change models, budgets, policies, permissions | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Pause or stop employees | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | budget auto-pause |
| Export sensitive data | **CEO approval** | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

Approval levels (confirmed by Pratham on 10 Nov 2026; these replace "approve every plan"):

| Level | Who signs off | Covers |
|---|---|---|
| Team alone | nobody: the work just carries evidence | research, internal drafts, code on its own branch, tests, reviews, fixes, internal reports |
| AI manager | the manager employee of that department (never the author) | task completion, hand-off to the next team |
| **Only Pratham** | you, by name, recorded permanently | anything a client sees, money or prices, contracts, releases, deletions, new tools, spending above budget |

Agreed consequences:
- Review loops are bounded at 2–3 rounds, then come to you.
- Reviewers run on a different AI company, plus non-AI rule checks.
- **One batched CEO inbox with a digest**, instead of a ping per item.
- An **idea pipeline**: employees may propose research, alternatives and automation ideas, but an idea never acts on scope, money or client matters by itself.
- Every "done" carries evidence.
- An event-driven scheduler: idle employees cost nothing.
- Hard daily and monthly budgets.
- Running 24/7 needs an **always-on host**, because the laptop sleeps (open item for the cloud milestone).

Controls:
- **Secrets:** keys stay only in `.env.local`. They are never in prompts, logs or the browser. When the app moves to the cloud, keys go to the host's secret store.
- **Prompt injection:** web pages, uploads, emails and code comments are wrapped and marked as data in prompts (the checker already does this). Tool permissions come from the employee row, never from model output. A model cannot widen its own tools.
- **Sandbox:** the container has `--network none`, a read-only source mount plus a scratch folder, CPU, memory and time limits, a non-root user, and commands from an allow-list in `config/sandbox.json`.
- **Data isolation:** every query takes a `project_id` and the context builder refuses cross-project ids. Memory is scoped.
- **Data class gate:** the router refuses any provider whose privacy verdict does not cover the data class (sections 1 and 7 of this proposal).
- **Audit:** every CEO action and approval goes to the append-only audit log, as it does today.
- **Rate limits:** a concurrency cap per provider. On the local-only app, the HTTP endpoints accept only 127.0.0.1.
- **Backups:** daily copy of `data/` [TO CONFIRM: destination]. A restore drill at each milestone.
