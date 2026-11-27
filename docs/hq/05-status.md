# 05. Status and next steps (28 Nov 2026)

What the weak-point review of 27 Nov found, what is now built, and what is left. Plain status, no promises.

## Weak points and what was done

| Weak point | Status | Where |
|---|---|---|
| Never run for real | **Open. Needs Pratham's API keys.** First real job: one SOW for a real client, end to end. | README "API keys" |
| Work dies on restart | Done. Planning tasks become "Plan again", working tasks become "Resume", stuck runs are marked failed. Nothing looks busy that is not. | `src/lib/db.ts` |
| No way to stop a running task | Done. Stop task works while busy; the call under way finishes, nothing else runs; a stopped task cannot be overwritten. | `src/lib/tasks/tasks.ts` (`cancel`, `stopped`) |
| No cost control | Done. Daily and per-task limits in `config/budget.json` (no default). Every call checks; an unpriced run stops calls (fail closed). Settings shows spend. | `src/lib/budget.ts`, router `budgetRemainingMicro` |
| Testers cannot really test | Done. Git history per project workspace; tests run by the app in Docker (no network, allowed images only); failing or unrun tests block reviews by code. | `src/lib/sandbox.ts`, `config/sandbox.json` |
| Learning is all manual | Done. Lessons suggested from repeated review findings (Pratham approves each). Playbooks per department. | `src/lib/lessons.ts`, `config/playbooks/` |
| No way to measure quality | Done. `npm run eval`: sample jobs per employee, checked by code; last score on Company page. | `src/lib/evals.ts`, `config/evals/cases.json` |
| You must sit at the screen | Done. Telegram alert when something waits; no client details in it. | `src/lib/notify.ts` |
| Clients cannot see progress | Partly. Client update tab builds a progress note from records; Pratham sends it. No online portal. | `src/lib/client-update.ts` |
| No backups | Done. `npm run backup`: safe database copy plus all data files. | `scripts/backup.ts` |
| Tests could touch real data | Fixed. Every test run uses a temporary data folder. Leftover test rows in the real database need Pratham's decision (see below). | `vitest.config.ts`, `tests/setup-env.ts` |

## Left on purpose, and why

- **Online client portal.** Needs hosting, login and access rules before any client data goes online. Do it only after the office has run real jobs. Until then: Client update tab.
- **Email and meeting intake.** Paste the email or notes into Tell the office (for a project) today. Automatic intake from Gmail or Fireflies needs those connectors authorised and a register-draft step; build after the first real jobs.
- **Fewer, sharper roles.** 31 active employees run on 8 agents, so many "different" people are the same model. Recommendation: after the first evals, keep active only the roles that pass and are used (change `config/org.json`, which only Pratham edits).
- **Parallel task limit.** Several tasks can run at once. The spending limit caps the cost; add a running-task limit if the laptop or rate limits struggle.

## Needs Pratham

1. Add API keys (README section 4), then open Settings: every agent should show ready, no MOCK label.
2. Set `daily_usd` and `per_task_usd` in `config/budget.json`, and prices in `config/agents.json`.
3. Optional: Telegram bot token and chat id in `.env.local`.
4. Optional for code work: start Docker Desktop and add allowed images to `config/sandbox.json`.
5. Run `npm run eval` once, then one real SOW task.
6. Decide what to do with leftover test rows written to the real database on 27-28 Nov: up to two clients named "Stop Test Client" (projects "Stop Test", task "stoptask1"), and taught-then-retired lesson rows for "eng-dev". Options: leave them, or move the test projects to "Lost or stopped". History rows cannot be deleted by design.
