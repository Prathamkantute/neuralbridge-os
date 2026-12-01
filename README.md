# NeuralBridge OS

NeuralBridge's own workspace for client work. It runs on your laptop.

- **Dashboard.** What needs you today: overdue follow-ups, overdue invoices, documents to approve, projects ready to move on. Pipeline value, invoiced, received and outstanding for the financial year.
- **One workflow for every project.** Lead → Discovery → Proposal → Contract → Requirements → Design → Build and test → Pilot → Handover → Completed. Each stage has a checklist and a clear next step. Most items are ticked by the app from real records (documents, gates, quotes, invoices), not by hand.
- **Pipeline.** Leads and deals are simply projects in the first four stages, with your estimated value.
- **Quotes, invoices, payments, TDS.** Worked out by code in paise, numbered without gaps per financial year, frozen once issued. No AI touches money.
- **Follow-ups.** Every promise to chase or reply, with a due date.
- **Clients → Projects → Gates (G0–G5).** Every project lives in its own folder.
- **Register.** The only source of agreed facts: confirmed facts, observations, assumptions, open decisions, dependencies and risks. Entries are never edited or deleted, only superseded or closed.
- **Documents.** Master Services Agreement, Commercial Schedule (A), Requirements Schedule (B), Proposal, SOW, Change Request, Meeting Notes and Handover. They are drafted from the register, checked by rules plus one or two AI checkers from different companies, and approved by you. Every version is kept. Download as Word or PDF on the NeuralBridge letterhead.
- **Standard clauses are never rewritten by AI.** Legal clauses marked "fixed" in a template are inserted word for word. The AI writes only the project-specific sections.
- **Parameters.** Contract values such as warranty days or the liability cap are set once per project, with a source, and filled in everywhere.
- **Your AI office.** Give the manager a brief. It splits the work across employees, each step is checked by a reviewer and fixed until it passes, and only questions, decisions and finished client work come to you. See 2e2.
- **Agent Floor.** A live, animated view of every agent working, built only from real recorded events.
- **Logs.** Every change and every AI call is recorded, with its full input and output saved to disk.

## 1. Install (Windows, PowerShell)

You need:
- **Node.js 22 or newer**: <https://nodejs.org>
- **Claude Code installed and logged in.** The Researcher and Coder agents use it. Check with `claude --version`.
- **An Anthropic API key**, from the Claude Console. The Orchestrator, Drafter and Checker use it.
- Optional: a **Gemini API key** (second checker), a free **Groq key** (quick helper), and **Ollama** (free local helper). See section 4.

```powershell
cd D:\NeuralBridge\NeuralBridge-OS
npm install
copy .env.example .env.local
notepad .env.local        # set NB_OPERATOR and ANTHROPIC_API_KEY (and any optional keys)
npm run build
npm start
```

Open <http://127.0.0.1:3000>. The app only listens on your own machine.

To try it without any API key, add `NB_MOCK_LLM=1` to `.env.local`. Every AI output will then be fake, and a red banner says so. Remove it for real work.

After any change to `.env.local`, stop the app (Ctrl+C) and run `npm start` again.

**After updating the code**, always run `npm install`, then `npm run build`, then `npm start`. Do not run `npm audit fix --force`: it downgrades the lint tool and breaks the build. The reported warnings are inside that development-only lint tool, not in the app.

**First time after this update:** open **Settings → Business details** and fill in your legal name, address and state (and GSTIN and payment details if you have them). Invoices cannot be issued without them. Older projects show "No stage"; open each one and set where it is now.

## 2. How to use it

**The daily loop:** open the **Dashboard**, work down **Needs you now**, then open each active project's **Workflow** tab and do its **Next step**.

1. **New client → New project or lead** (the **+ New** button, top right). Pick the stage it is at now; new leads start at Lead.
2. **Register.** Record what the client told you. Each entry needs its source (who said it, how, when).
   - Assumptions must say what changes if they are wrong.
   - Dependencies must name an owner and what they block.
   - If the client changes something, **supersede** the entry. Never retype it.
3. **Documents → New document.** Pick the type. Paste a transcript or email as source material if you have one. The Drafter writes it, then two checks run on their own:
   - **Rules check** (no AI, same result every time):
     - every citation must exist and must not be superseded
     - every required section must be present
     - every number must appear in the register or source material
     - no fabricated-proof phrases ("case study", "our clients")
     - every `[TO CONFIRM]` and `{parameter}` is counted
   - **Independent Checker** (a second, stronger model): reads every sentence against the register and flags unsupported claims, open decisions written as decided, unbounded promises and anything that could mislead.
4. **Fix and redraft.** Add the missing facts to the register, then press **Redraft**. The Drafter gets the previous version plus every issue found. You can also edit the text yourself, which saves a new version and re-checks it.
5. **Approve.**
   - **Client-ready** is only possible when this exact version has 0 blocking items, 0 to-confirm items, the AI check ran, and the register has not changed since the check.
   - Otherwise you can **override**, but only with a written reason. That reason is stored permanently.
6. **Print / save PDF.** Register IDs are hidden on the printed copy. Unapproved versions print with a DRAFT mark.
7. **Gates.** Record each gate only when you hold written approval from a named client person.
8. **Move the project on.** On the **Workflow** tab, when every required checklist item is done, press **Move to <next stage>**. You can skip unfinished items only with a written reason (kept forever). Gates can never be skipped.

**Contracts for a new client** (the usual order):
1. Add the client's facts and open decisions to the register, or load them with an import file (section 2e).
2. Set the parameters you have agreed on the **Documents** page (warranty days, liability cap and so on). Each value needs a source. Leave unknown ones unset; they stay visible as `{name}`.
3. Draft the **Master Services Agreement**, the **Commercial Schedule (A)** and the **Requirements Schedule (B)**. You can paste an existing draft as source material.
4. Fix and redraft until there are no blocking issues.
5. Approve as a **discussion draft** to send for negotiation. This is allowed when nothing is blocking, even if items are still to be confirmed. It prints with a "FOR DISCUSSION" mark.
6. Record what the client agrees in the register and parameters, redraft, and approve as **client-ready** for signing.
7. Have an advocate review the agreement before signing. The templates are not legal advice and do not include an indemnity clause.

Sentences marked **(NeuralBridge proposal)** are your offers, such as a staging plan. They count as pending until the client agrees.

## 2a. Project workflow and pipeline

- Stages and checklists are in `config/workflow.json`. Edit the wording or add manual items freely. Checks the app can work out itself: `client_contact`, `estimate_set`, `register_has:CF`, `register_no_open:OD`, `doc_exists:<type>`, `doc_approved:<type>` (client-ready or override only), `gate:G0`…`G5`, `quote_sent`, `quote_accepted`, `invoice_issued`, `invoices_paid`. Anything else is `manual` (you tick it).
- **Pipeline** shows every project in Lead, Discovery, Proposal and Contract, with your estimated value and expected close date. Win rate counts won (past Contract) against lost.
- **Mark as lost or stopped** needs a reason. A lost project can be reopened at any stage.
- Every stage move, tick and skip is stored permanently and shown in **Stage history**.
- A tick counts only for the current visit to a stage. If a project goes back and returns, you tick those items again.
- **Delivered projects:** when the client asks for a change or reports a problem, open the project and press **Reopen for a change or fix**. It moves to the **Change or fix** stage with its own checklist (recorded in the register, defect or billable change decided in writing, change request approved if it is a change, built and tested, client confirmed, invoiced if billable), then back to **Completed**. A completed project is never moved back stage by stage.

## 2b. Quotes, invoices and payments

1. **+ New → Quote** (or Invoice). Choose the project. It starts as a draft.
2. Add lines: description, optional SAC code, quantity, rate. The app works out each amount and the totals. You enter the tax rate yourself; there is no default.
3. **Issue** freezes it and gives it the next number for the financial year (April to March), for example `NB/2026-27/0001` and `NBQ/2026-27/0001`. Drafts never get a number, so the series has no gaps.
   - Issuing is refused if your business details or (for invoices) the client's billing address are missing.
   - Tax can only be charged when your GSTIN is set. If both states are known, the app checks IGST (different states) against CGST + SGST (same state).
4. **Quotes:** record the client's answer (accepted needs a note saying where it is in writing). An accepted quote can become a draft invoice in one click.
5. **Invoices:** record each payment with the date, the amount received and any **TDS** the client deducted. The balance counts TDS as paid. Overpaying is refused. A mistake is fixed with a **reversal**, never by editing. An invoice with no money against it can be cancelled with a reason; its number stays used.
6. **Print / save PDF** gives a proper quotation, invoice or tax invoice on your letterhead, with the amount in words and your payment details.

The database itself refuses to change an issued quote or invoice, or to edit or delete a payment.

**Not legal or tax advice.** Check your invoice format with your CA, especially once you are GST registered (e-invoicing rules depend on turnover).

## 2c. Follow-ups and search

- Add a follow-up from the dashboard (**+ New**), a project, or a client. Overdue ones stay on the dashboard until marked done. They can be moved to a new date but never deleted or rewritten.
- The search box at the top searches clients, projects, documents, register entries, quote and invoice numbers, follow-ups and file names. Search never sends anything to an AI.

## 2d. Document library and downloads

- **Documents** in the sidebar lists every document by client, filterable by stage and status. A project's **Documents** tab groups them by stage.
- **Word** and **PDF** use the latest approved version when there is one. The marking comes from the approval record: unapproved versions say "DRAFT · NOT APPROVED", discussion drafts say "DRAFT FOR DISCUSSION". Register IDs are removed from client copies; an internal copy with them is available from the print page.
- `[TO CONFIRM]` items and unset `{parameters}` are highlighted in yellow in the Word file so nobody signs past them.

## 2e. Loading or updating clients from a file

Stop the app first (Ctrl+C), then:

```powershell
npm run import -- imports\ashapura-update.json
npm start
```

- One file holds a client and one or more projects: register entries, parameters, files to attach, documents written outside the app, and the stage the project is at. See `imports/example.json`.
- The same rules as the app apply: every entry needs a source, and nothing is written if anything in the file is invalid.
- Running a file twice is safe: entries, files and documents already there are skipped.
- To update a project that already exists, give its exact name in `"existing"`. The file can then supersede entries (new wording, the old one kept) or close them with a resolution. Nothing is overwritten or deleted.
- A stage is set only on a project that has none yet. After that, move it in the app.
- A document brought in from outside (for example a SOW already sent) arrives as an unapproved draft. Open it, press **Re-check**, then approve it. If it was already sent to the client, use **Override** and write when and how it was sent.
- `retire_empty_projects` marks a project with nothing in it as stopped, with your reason. It can be reopened.
- `imports/` is excluded from git because it holds client information.

## 2e2. Your AI office: briefs, reviews and your desk

1. **Brief.** On a project, open **Agent tasks** and write what the client needs. Put client facts in the register first; the team uses only the register and your brief.
2. **The manager plans.** The Chief Operating Officer splits the brief into steps (at most 8). Each step names one employee, a reviewer, and "done when" checks. Nobody reviews their own work, and a reviewer always runs on a different agent.
3. **Questions come to you first.** If a fact is missing (scope, price, date, name, a client decision), the task shows **Questions for you**. Answer them, and the manager plans again. With no questions, the plan starts by itself: the manager approves plans.
4. **Work and review.** Each employee does its step and writes a hand-over. Its reviewer checks every "done when" item. Problems go back to the same employee to fix, for at most 3 reviews. If it still fails, or a review cannot run, it comes to you as **Needs your decision**: send it back with guidance, accept it, or cancel. A review that could not run is never a pass.
5. **Senior review.** The QA Manager checks the whole result against your brief. If it fails, it comes to you.
6. **Ready for your test.** Client-facing work then waits for you. **Approve** it, or **Ask for changes**: the manager plans the changes with the last result in front of it, and the loop runs again. Internal work is approved by the senior reviewer.
7. **Office conversation.** Every brief, plan, question, hand-over, review, fix request and decision is kept, permanently, on the task page.

Your dashboard and the approval desk on the Agent Floor list everything waiting on you. The **Company** page lists every employee by floor. You can pause anyone: a paused employee takes no new work. The structure is in `config/org.json`.

Limits today: reviewers read the work and the files it changed, but tests are not run yet (a sealed test room is the next milestone). Researcher and Developer work through Claude Code on your login, so they run only on tasks you started.

## 2e3. Tell the office, notes and lessons

**Tell the office** (top of the Dashboard, or the menu) is one box for everything. Type, or press **Speak** and talk; check the words, then send.
- **New client or new project:** give the client and project names. They are created, your words are saved as the project's first file, and the COO plans the work.
- **Work for a project:** a new task for the office.
- **Note to a task in progress:** a change or an idea. The plan, every next step and every review must follow it; a newer note wins over the brief. To stop a task, even while it is working, press **Stop task** on its page: the call already under way finishes, then nothing else runs. **Plan again** restarts it.

**Teaching employees.** The AI models are not retrained. Instead, each employee gets its department's playbook (`config/playbooks`) and every lesson you teach it, word for word, on every job. Teach from a task page ("Teach a lesson", for anyone who worked on it) or from the Company page (each employee's "Lessons and teach"). Retire a lesson there when it no longer applies; it stays in the history.

The Company page also **suggests lessons** from real reviews: the problems reviewers found most often in an employee's work. Press **Teach this** to make one a lesson; nothing is learned until you do.

## 2e4. Safety nets: spending limits, alerts, real tests, quality checks, backups

- **Spending limits.** In `config/budget.json` set `daily_usd` (per India-time day) and `per_task_usd`. There is no default: until you set them, agents can spend without a limit (Settings warns you). With a limit set, every call checks it first; when it is used up, or a run has no known price so the limit cannot be checked, agents stop and the task shows why. Settings shows today's spend.
- **Phone alerts.** Create a Telegram bot (talk to @BotFather in Telegram, send `/newbot`, copy the token), send your bot one message, then get your chat id from `https://api.telegram.org/bot<token>/getUpdates`. Put `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and optionally `NB_APP_URL=http://127.0.0.1:3100` in `.env.local` and restart. You get a message whenever something waits for you. It says only what kind of thing is waiting, never client names or details.
- **The testing team really tests.** Every change an employee makes in a project's `workspace/` is saved in that folder's own git history (never pushed). If the workspace has `nb-test.json` (`{"image": "...", "command": "..."}`), the app runs the tests itself in Docker with no network, and failing or unrun tests block the review. Docker images must be allowed by you in `config/sandbox.json` (a new image is a new tool). Start Docker Desktop before code work.
- **Quality checks.** `npm run eval` gives made-up sample jobs (`config/evals/cases.json`) to the real employees and checks the answers by code: no invented prices or dates, unknowns marked, reviewers catching invented facts. Run it after changing a prompt, playbook, lesson or model; the Company page shows the last score. It uses your API keys, so it costs a little.
- **Restarts.** If the app stops, tasks that were planning show "Plan again" and tasks that were working show "Resume". Nothing looks busy that is not.
- **Client update.** Each project has a **Client update** tab: a progress note built only from records (stage, documents approved as client-ready, open decisions, what the work waits for, risks). Edit, copy and send it yourself.

## 2f. The Agent Floor

**NeuralBridge HQ.** The Agent Floor starts outside the tower: lit windows are floors where someone is working right now. **Enter the lobby** to walk into floor 1 (reception, waiting area, the delivery team). Press **Lift**, pick a floor, and the doors open on that floor's office. **Outside** takes you back out. Each floor keeps its own layout; use Edit room to change it.

In the HQ bar:
- **Talk to the COO**: pick a project and say or type what the client needs (**Speak** uses your browser microphone; check the words before sending). It becomes a real task: the manager plans it and the team starts.
- **War rooms**: one board per live project with open tasks, things waiting for you and documents to review.
- **Sound on/off**: off by default. A soft tick only while an agent is really writing, a bell when something reaches your desk, a chime when the lift arrives.
- **Replay today**: a fast replay of everything recorded today (India time). **Back to live** returns.
- The sky outside follows the time in India.
- **Walk around:** on a computer, the arrow keys (or W A S D) walk your own character. Next to a teammate, press **T** to talk: the COO opens the brief dialog, anyone else opens their card. **H** takes you back to your desk.

**Boardroom meetings.** When a step still fails after 3 reviews, the team meets before it comes to you: the worker, the reviewer and their manager each give a short view, and the manager decides. The meeting can only send the step back once with clear guidance, or pass it to you. It can never accept failing work, and anything about price, fees, budget, contracts, releases, deletions or new tools always comes to you. A review that could not run comes straight to you. You see the whole meeting on the task page (marked Boardroom) and as speech bubbles on the floor; once someone has spoken in it, they stand at their floor's meeting table (when not busy) until the decision. The Boardroom itself is on floor 6 (Executive floor): press **Boardroom** in the HQ bar to go there.

**Company page** shows each employee's record, counted from the office conversation: hand-overs, reviews passed, fixes asked, reviews done and questions.


Open **Agent Floor** in the sidebar, the **Live floor** tab on a project, or the live panel on a task.

**Studio (default).** A full-screen office where every agent is a small robot at its own desk, and you sit at the big desk. Open **Agent Floor** in the sidebar; on a project's **Live floor** tab or a task page, press **Full screen**. **Back to app** (or Esc) leaves it.

The office has five areas: **1 Plan**, **2 Work**, **3 Check**, the **Lounge** and **4 Your office**.
- **Thinking:** the robot sits with a hand on its chin, with a thought bubble showing the step it is on.
- **Working:** it types, and a speech bubble shows the model's latest words as they arrive.
- **Finished:** a quick cheer. **Failed:** hands on its face, a worried look, and the real error in a red bubble.
- **Handover:** the sender walks the paper to the next desk (or to your tray), with what it carries written above it. If the sender is busy, the paper flies over as a paper plane instead.
- **No update:** if an agent goes quiet for 20 seconds, it stops typing and its label says "No update for 25s". Nothing moves for show.
- **When idle,** robots wander, sit on the sofa, get a coffee or look at the fish. None of this looks like work, and as soon as real work starts they go straight back to their desk.
- **Pets:** Sheru the jaguar comes to sit by your desk whenever something needs your approval. Momo the panda claps when a task finishes. Laddoo the hamster rolls about in his ball.
- The panel on the right has four tabs: **Team** (everyone's status, click to find them), **Tasks** (each task and its steps), **Waiting** (links to what needs your approval) and **Activity**. Click any robot to see its model, what it is working on and its latest text. Hide the panel with ☰.
- Scroll or pinch to zoom, drag to look around, and press **Fit** to see the whole office.

**Edit room** lets each person arrange their own studio. It is saved under your name, so other NeuralBridge staff will each have their own once logins are added.
- **Furniture:** pick from desks, sofas, tables, plants, shelves, kitchen, decor, pet homes, signs and wall items, then click to place. Drag to move, **R** or **Turn** to rotate, **Delete** to remove. Many items have colour choices, and signs have your own text.
- **Floors** and **Walls:** paint with a brush, fill an area, or paint a whole wall.
- **Who sits where:** move anyone to another desk.
- **Pets:** add a jaguar, panda or hamster, rename them, or remove them.
- **Room:** make the office bigger or smaller, or go back to the starting office.
- **Undo** (Ctrl+Z) and **Redo** (Ctrl+Y) work while editing. Nothing changes until you press **Save**; **Cancel** throws your edits away.

**Simple view** shows plain status cards. It is the default if "reduce motion" is on in Windows settings; in the studio, reduce motion stops all walking and animation.

On a finished task, **Replay this task** plays its recorded events again at 1x, 4x or 10x.

With `NB_MOCK_LLM=1` and `NB_MOCK_DELAY_MS=8000`, you can demonstrate the studio without API keys. It is clearly labelled MOCK.

**Who made it:** the studio, the robots, the pets and every drawing in it are NeuralBridge's own, drawn in code in this project. No third-party art is used. The earlier pixel office, built on the open-source Pixel Agents engine, has been removed; a leftover `data/office/` folder from it can be deleted.

## 2g. Adding your own agents

**Settings → Add an agent.** Give it a name (e.g. `tally_specialist`), a display name, a description, a provider and model, and its instructions.
- The description matters: the orchestrator reads it to decide when to give this agent work.
- It gets a robot and the next free desk in the studio automatically. Use **Edit room → Who sits where** to move it.
- It follows the same accuracy rules as every agent (`config/prompts/_rules.md` is always added).
- Claude Code agents can only be given safe tools (Read, Glob, Grep, WebSearch, WebFetch, Edit, Write). Shell access is never given.

You can also edit `config/agents.json` directly. `orchestrator`, `drafter` and `checker` are required; every other agent is a task worker.

## 2h. Document templates

- **Scope of Work** (`templates/sow.md`) follows the house style of the first Release 1 SOW: the two companies, what the software does for the business, the module table, each module's purpose, features, how it works and what it needs, time per module, changes during the build, exclusions, acceptance, testing period, support and signatures.
- Its standard clauses (changes, testing period, support, what the document is, signatures) are inserted word for word. They use three parameters you set per project: `{change_allowance_days}`, `{acceptance_period_days}`, `{support_months}`.
- Time per module is written only from estimates you have recorded in the register. The drafter never estimates.
- Every printed page, PDF and Word file carries the NeuralBridge logo and a title block (document, version and date, prepared for, prepared by), made by the app from the record.

## 3. What accuracy means here

- AI cannot be made error-free. This system makes errors **rare, visible and caught before anything reaches a client**.
- **Agents may only use the register.** Missing information becomes `[TO CONFIRM: ...]`, never a guess.
- **Two different checks**, one of them with no AI at all.
- **The system fails closed.** If the AI check cannot run, that counts as a blocking issue.
- **Your approval is the final gate.** Nothing is marked client-ready automatically.

## 4. AI providers and models

**Runs on your Claude subscription.** With no API keys, the COO, writers and checkers run through Claude Code on this laptop, on your Claude plan (no per-token bill; it uses your plan limits). The Claude app does not need to be open; Claude Code only needs to be signed in: open a terminal, run `claude`, and sign in once. It runs only for work you start (a brief, a document, a recheck). When you add an Anthropic API key, the key is used first and your subscription becomes the backup. The second reviewer (Google Gemini) still needs its own key.

Each job goes to the provider best at it. Set the keys in `.env.local`; **Settings** shows which agents can run and why not.

| Agent | Default | Why |
|---|---|---|
| Orchestrator | Claude Opus (API) | Planning |
| Drafter | Claude Sonnet (API) | Careful long writing: contracts, SOWs |
| Checker | Claude Opus (API) | Independent review |
| Second checker | Google Gemini `gemini-3.8-flash` | A different company's model catches different mistakes. Runs automatically after the main check once set up. |
| Researcher, Coder | Claude Code on this laptop | Web research with sources; code |
| Local helper | Ollama on this laptop (free, private) | Tidy notes, summaries. Never contracts or prices. |
| Quick helper | Groq `openai/gpt-oss-120b` (free tier) | Fast, low-risk jobs |

Model ids were checked on each provider's official page on 7 Oct 2026. For Ollama, install a model (`ollama pull <name>`), then copy the exact name shown under **Settings → Ollama on this laptop** into `config/agents.json`.

**Client information rule.** Every agent sees the client's register, so a provider that may train on what you send is blocked:
- **Gemini free tier:** Google may use your inputs to improve its products. Turn on billing for the key, then set `GEMINI_PAID=1`. Until then the second check is skipped (shown on each document) and the main check still runs.
- **OpenRouter:** set `OPENROUTER_TRAINING_OFF=1` only after turning off "providers that may train" in its privacy settings.
- **Mistral free (Experiment) plan:** may train on requests. Set `MISTRAL_PAID=1` only on a paid plan.
- **Claude Code:** on a Pro or Max plan, turn off "Help improve Claude" in claude.ai privacy settings.
- Ollama (local), Groq and the Anthropic API are allowed by default.

Other settings:
- Edit `config/agents.json` to change a provider or model. Changes apply on the next run. Providers: `anthropic`, `claude-cli`, `gemini`, `ollama`, `groq`, `openrouter`, `mistral`, `openai`. **Type exact model ids from the provider's docs.** The app never guesses one.
- Prompts are in `config/prompts/`. `_rules.md` is added to every agent's prompt.
- Templates are in `templates/`. Each `## ` heading becomes a required section. Put `<!-- fixed -->` on the line after a heading to make that section standard wording, inserted word for word. Write `{name}` for a value that comes from project parameters.
- Phrases the rules check flags are in `config/check-rules.json`.
- Costs: runs show tokens until you add prices to `pricing_usd_per_million_tokens` in `agents.json`. Claude Code runs report their own estimate.

Use **Settings → Test** to check each agent.

### Fallback models (the router)

If an agent's own model is busy, down or has a key problem, the router tries the next allowed model instead of failing. The full design is in `docs/hq/`.

- **Which agents have fallbacks.** An agent with `"route"` in `config/agents.json` (today: orchestrator R5, drafter R3, checker R6, quick helper R2) tries its own model first, then the models listed for that class in `config/routing.json`. It tries at most 3 models, and only for "busy / down / key rejected". A bad request or a refusal stops straight away.
- **Client information first.** A fallback is only used if it is cleared for that information (the same rules as above). Restricted data (keys, passwords, bank or ID details) never goes to any model.
- **Critical work never quietly drops in quality.** The checker is marked `critical`: it never falls back below the class's minimum tier, and comes to you instead.
- **Claude Code on your login runs only for jobs you start yourself**, such as approving a task plan, Resume, or Test connection. Anthropic's terms do not allow automated use of a personal subscription. Automated work needs an Anthropic API key.
- **Rest periods.** A model that hit its rate limit rests for the provider's "retry-after" time (or 60 seconds, doubling up to 1 hour). After 3 failures in a row it rests 5 minutes. A rejected key stays off until **Test connection** succeeds.
- **Every switch is visible.** It shows on the Agent Floor ("Switched to …") and is logged with its reasons in the `route_decisions` table. Health is logged in `provider_health`.
- **Models and prices** are in `config/models.json`, each with the page it was read from and the date. Add a model only after checking it on the provider's own page.

## 5. Where your data is

Everything is in the `data/` folder:
- `neuralbridge.db`: the database (clients, projects, register, documents index, stages, quotes, invoices, payments, follow-ups, your business details)
- `clients/<client>/projects/<project>/` for each project:
  - `register.md`: a readable copy of the register, rewritten on every change
  - `documents/`: every version, its source material and its checker runs
  - `uploads/`: client files
  - `tasks/`: every agent's input and output
  - `workspace/`: code written by the Coder

**Back up regularly** with `npm run backup` (to `backups/<date-time>/`) or `npm run backup -- D:\Backups` (another folder or drive). It makes a safe copy of the database even while the app runs, plus every other data file, and never changes `data/`. Keep one copy off this laptop, for example in Google Drive. Backups hold client information, so do not share them.

## 6. Moving to the cloud later

The database is SQLite, which Turso also runs, so the code does not change. Create a Turso database and set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in `.env.local`. Files in `data/` would also need cloud storage. That is a separate step and is not built yet.

## 7. Troubleshooting

- **Researcher or Coder fails with "connection refused".** A Claude Code plugin may have set `ANTHROPIC_BASE_URL` in `%USERPROFILE%\.claude\settings.json`. Remove that line, or fix the plugin, then try `claude -p "hi"` in PowerShell.
- **"claude" not found.** Set `NB_CLAUDE_BIN` in `.env.local` to the full path of `claude.exe`.
- **A task shows "interrupted".** The app was stopped while the task was running. Open the task and press Resume.

## 8. Known limits

- Agents read text files only (.md, .txt, .csv, .json, .html, .eml). PDFs and Word files are stored but not read.
- There is no login, because it is for you alone on your own machine.
- Stopping a task waits for the AI call already under way to finish.
- There is no online client portal: the app runs only on your laptop with no login. Use the Client update tab and send it yourself.
- PDFs are made with the browser's "Save as PDF". Word files are generated directly.
- Quotes and invoices are not emailed from the app, and GST e-invoicing (IRN) is not built.
- Pipeline values are your own estimates; they are never used in client documents.
- Only the Researcher can use the web.
- The live floor reads the database every 0.7 seconds while open. Close idle floor tabs if the laptop is slow.

## Maintaining it

`CLAUDE.md` explains the rules for changing this code. Claude Code reads it automatically. Read it before asking Claude Code to change anything.

## Developer commands

```powershell
npm test            # unit tests: rules check, templates, money maths, workflow, billing guards, providers, Word export
npm run typecheck
npm run lint
npm run dev         # development mode with live reload
npm run eval        # quality checks with the real employees (uses API keys)
npm run backup      # safe copy of the database and data files
```
