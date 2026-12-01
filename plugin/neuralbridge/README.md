# NeuralBridge

NeuralBridge's client-engagement working model, packaged so it travels to any repository and any
client project.

It exists because a fresh Claude session starts blind. Without it, a session will happily hard-code a
threshold nobody decided, invent a tariff, treat a missing meter reading as zero, and ship a savings
calculator full of made-up percentages — then present a mock-data demo as proof the integration
works. This plugin carries the discipline that prevents all of that into every session.

## Components

**Skills** (5)

| Skill | Loads when |
|---|---|
| `engagement-rules` | Any client engagement. Carries the fourteen working rules and the four-way scope classification every request passes through before work starts. Triggers on "is this in scope", "the client asked for", "they approved it", "quick change", and on any request for a date or price while dependencies are open |
| `delivery-gates` | Planning or sequencing delivery. Gates G0–G5, definition of ready and done, increment sequencing, and the defect-versus-change mechanism |
| `project-register` | Maintaining the controlled record. Structure, ID scheme, and the procedure for reconciling new client information against earlier decisions. Includes a register template |
| `unconfirmed-values` | Any code, schema, UI or document touching an unconfirmed business rule, money, stock, dues or measured data. Parameters-never-values, append-only ledgers, Indian money rules, field-sales offline rules, and measurement integrity. Includes concrete implementation patterns |
| `ai-office` | A team of AI specialists working one engagement: approval boundary, independent review, bounded fix loop, team meeting, notes and lessons, honest status |

**Agents** (8)

| Agent | Remit |
|---|---|
| `delivery-lead` | Turns a brief into a gated plan, routes steps to specialists, reconciles them, decides what goes to Pratham |
| `product-requirements` | Confirmed requirements, assumptions, open questions, priorities, scope boundaries |
| `architecture-integration` | Data models, APIs, named integrations, feasibility spikes, business-rule implementation |
| `ux-ui` | Flows, screen structure, every interaction state, trust-critical interface copy |
| `web-development` | Approved public-site and web-portal implementation |
| `mobile-development` | Approved mobile implementation — and judging whether an app is warranted yet |
| `qa-security` | Adversarial review of code, permissions, billing edges, and client-facing commercial documents |
| `documentation-delivery` | Specifications, acceptance criteria, scope documents, handover, delivery tracking |

No hooks, no MCP servers. Nothing here needs external services.

## Setup

None. Install the plugin and the skills load on their trigger phrases; the agents are available as
subagents.

## Using it

Skills load themselves when a request matches. You can also name one directly.

Agents are invoked by name or by describing the work — "review this scope document before I send it"
reaches `qa-security`; "plan a spike against the supplier's API" reaches `architecture-integration`.

The intended pattern is that one coordinating session routes work to specialists, reconciles their
output, and presents a single consolidated answer — rather than the user choosing which specialist to
call. Where two specialists disagree, the coordinator decides and records the override with its
reasoning. A silent override defeats the point of having specialists.

Do not activate every agent for a simple question. Trivial mechanical work is cheaper done directly
than by a cold-started agent re-deriving context that is already in hand.

## What belongs in the repository, not here

This plugin carries **method**. It deliberately carries no client facts.

Per-project material lives in the repository so any session can read it:

- `docs/register.md` — the project register. Start from
  `skills/project-register/references/register-template.md`
- `docs/scope.md` — the signed scope and exclusions
- `CLAUDE.md` — a short pointer telling sessions to read the register before starting work

Keeping project facts out of the plugin is what lets the plugin be reused on the next client without
carrying the last one's decisions into it.

## Versioning

`0.2.0` (December 2026). Derived from the Nandikoti engagement (2026), then extended from running
NeuralBridge OS and its AI office with live clients (document intelligence, field sales, orders,
payments, dues and stock). Added: R15 to R18 (client data clearance, AI as a product, fail closed,
one marker for unknowns), Indian money rules, stock and dues rules, the AI office skill and the
delivery lead agent. Rules R1–R18 and gates G0–G5 are stable; adjust increment sequencing per
engagement.

NeuralBridge OS loads the same method: its department playbooks (`config/playbooks`) follow these
rules, and its register uses the same CF, OBS, AS, OD, DEP and RISK types.
