@AGENTS.md

# NeuralBridge OS: rules for changing this code

This is NeuralBridge's internal system for client work. A mistake here can end up in a client contract, so these rules come before speed or features.

## Never break these

1. **The register is the only source of facts.** Agents must not receive client "facts" from anywhere else. Prompts load the register through `registerAsText()`.
2. **History is append-only.** The database has triggers that refuse deletes and edits on `register_entries` text, `document_versions`, `audit_log`, `agent_events`, `provider_health`, `route_decisions`, `employee_status_log`, `task_messages`, `employee_lessons`, `gate_approvals`, `gate_withdrawals`, `project_parameters`, `stage_moves`, `checklist_ticks`, `business_settings`, `payments`, issued `bills` and their `bill_lines`, and `followups` text. Never drop or bypass these triggers. Changes are new rows: supersede, close, clear, or create a new version.
3. **Fail closed.** If a check cannot run, record a blocking issue. Never treat "could not check" as "passed".
4. **No invented values.** Unknown business values are `{parameter}` tokens or `[TO CONFIRM: ...]`. Never add a default number to make something work.
5. **Fixed template sections are inserted by code, never by the model.** See `assembleDocument()` in `src/lib/docs/templates.ts`.
6. **The Agent Floor shows only recorded events.** Never add timers or effects that imply progress not present in `agent_events`. In the studio, busy agents (thinking, working, failed) go to their desk; typing happens only while working and stops when the agent goes quiet; papers are carried only for a real handoff; pets react only to something waiting for approval or a finished task. Idle agents may wander, sit in the lounge or get a coffee, because none of that looks like work. These rules live in `src/lib/world/behaviour.ts` and are tested; the engine must ask them, not decide on its own.
7. **Approval rules live in `approveVersion()`.** Do not weaken them. "client_ready" needs 0 blocking, 0 pending, the AI check run, and an unchanged register. "discussion" needs 0 blocking. "override" needs a written reason.
8. **Mock mode is always labelled.** Anything produced with `NB_MOCK_LLM=1` must say MOCK on screen.
9. **Animations use only `transform` and `opacity`.** No animated shadows, blur or layout properties.
10. **Plain, simple English** in every UI string and prompt.
11. **The studio is our own artwork, drawn in code.** Do not paste in third-party sprites, tile sets, icon packs or character art, and do not copy another product's look. Layouts are personal preferences saved per person in `studio_layouts`; they never hold business records, and every saved layout goes through `parseLayout()`.
12. **Money is code, never AI.** Amounts are whole paise, worked out only in `src/lib/billing/money.ts`. Never add a default tax rate, fee or due period. Issued quotes and invoices are frozen; payments are only ever added (mistakes are reversals).
13. **Client information goes only to providers cleared in `src/lib/llm/catalog.ts`.** Never loosen a privacy verdict or remove the confirmation flags (`GEMINI_PAID`, `OPENROUTER_TRAINING_OFF`, `MISTRAL_PAID`, `OLLAMA_REMOTE_OK`).
14. **Stages move only through `moveStage()`** in `src/lib/workflow.ts`. Checklist items the app can work out are never ticked by hand, and gate items can never be skipped.

## Where things are

| Area | Files |
|---|---|
| Database schema and triggers | `src/lib/schema.ts`, `src/lib/db.ts` |
| Clients, projects, gates, files | `src/lib/workspace.ts`, `src/lib/gates.ts` |
| Register | `src/lib/register.ts` |
| Parameters | `src/lib/parameters.ts` |
| Documents, checks, approval | `src/lib/docs/documents.ts`, `src/lib/docs/rules.ts`, `src/lib/docs/templates.ts` |
| Agent calls, streaming, logging | `src/lib/llm/run.ts`, `src/lib/llm/providers.ts`, `src/lib/llm/cli-stream.ts` |
| Model router, fallback, provider health | `src/lib/llm/router.ts` (pure, tested), `src/lib/llm/health.ts`, `config/models.json`, `config/routing.json`. Claude Code (`claude-cli`) runs only when `startedBy: "ceo"`; never relax that |
| HQ architecture (approved 10 Nov 2026) | `docs/hq/` |
| Tell the office (one box, typed or spoken) | `src/lib/intake.ts`, `src/components/OfficeBox.tsx`, `src/app/office/`, `officeAction` in `src/app/actions.ts` |
| Employee lessons and department playbooks ("training": told on every job, never retrained) | `src/lib/lessons.ts`, `config/playbooks/<dept>.md` |
| Tasks: the AI office (brief, plan, review loop, your decisions) | `src/lib/tasks/tasks.ts`, `src/lib/tasks/office.ts` (pure rules, tested: no self-review, independent reviewer, at most `MAX_REVIEWS`, a review that cannot run is never a pass) |
| Company structure, employees, pause | `config/org.json`, `src/lib/org.ts` (pure), `src/lib/org-store.ts`, `src/app/company/` |
| Live events and floor | `src/lib/events.ts`, `src/lib/floor-state.ts`, `src/components/AgentFloor.tsx`, `src/app/api/events/` |
| Studio (Agent Floor scene) | `src/components/world/` (engine, canvas drawing, full-screen panels and editor), `src/lib/world/` (isometric maths, furniture catalog, layouts, editor actions, walking, behaviour rules, per-person storage), `src/app/api/studio/layout/` |
| Adding agents | `src/lib/llm/manage.ts`, `config/agents.json` |
| Prompts, models, phrases | `config/` |
| Document templates | `templates/` |
| Imports | `scripts/import.ts`, `imports/example.json` |
| Project workflow (stages, checklists) | `src/lib/workflow.ts`, `config/workflow.json` |
| Quotes, invoices, payments | `src/lib/billing/money.ts` (pure maths), `src/lib/billing/billing.ts`, `src/lib/business.ts` |
| Follow-ups, search, dashboard data | `src/lib/followups.ts`, `src/lib/search.ts`, `src/lib/overview.ts` |
| AI providers and privacy rule | `src/lib/llm/catalog.ts`, `src/lib/llm/openai-stream.ts` |
| Word export and letterhead | `src/lib/docs/export-docx.ts`, `src/components/Letterhead.tsx` |
| App shell and shared UI | `src/components/AppShell.tsx`, `src/components/ui.tsx`, `src/components/business-ui.tsx` |

## Before you finish any change

1. `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` all pass.
2. A new rule or check has a unit test in `tests/`.
3. A UI change has been checked at desktop width and at 390px phone width, with no horizontal scroll.
4. If you changed a prompt or template, run one document draft in mock mode and confirm the structure still assembles.
5. Update `README.md` if anything Pratham does changes.

## Do not

- Do not add features that are not asked for.
- Do not change `config/agents.json` model ids or prices on your own. Never guess an OpenAI or Gemini model id.
- Do not read, print or commit `.env.local`, `data/` or `imports/` contents. They hold keys and client information.
