---
name: project-register
description: >
  This skill should be used when maintaining the controlled record of a client engagement — when the
  user says "the client told us", "new information", "update the register", "what did we agree",
  "assumptions", "open questions", "what's blocking", "risks", "dependencies", or when any new client
  fact arrives that must be reconciled against earlier decisions. It defines the register's structure,
  its ID scheme, and the rule that entries are superseded, never overwritten.
metadata:
  version: "0.2.0"
---

# The project register

One controlled document per engagement. Every later decision, specification and acceptance criterion
traces back to an entry in it. If something is not in the register, it is not agreed (R1).

Keep it in one controlled place: the project's register in NeuralBridge OS, or `docs/register.md` in
version control for a code-only repository. Never both for the same project, and never in chat
history, a chat product's memory or someone's inbox. A fresh session must be able to read it, and
every agent prompt loads it from that one place.

A starting template is in `references/register-template.md`.

## Structure and ID scheme

| Section | Prefix | Contents |
|---|---|---|
| Confirmed facts | `CF-nn` | What the client has stated. Client-stated, not independently verified — say so |
| Observations | `OBS-nn` | What we verified ourselves (their live site, a document, a system) |
| Assumptions | `AS-nn` | What we are assuming in the absence of an answer, **and what changes if it is wrong** |
| Open decisions | `OD-nn` | Decisions the client owns and has not made. Never answer these ourselves |
| Dependencies | `DEP-nn` | Inputs owed by the client or a supplier, with what each blocks |
| Risks | `RISK-nn` | Flagged to the client, with the owner named |
| Responsibility boundary | — | Two-column table: ours / theirs |
| Change log | — | Version, date, change, approver |

IDs are permanent. An entry is **superseded**, never renumbered and never silently rewritten.

## Writing entries well

**Confirmed facts** carry their provenance. "Client-stated; not independently verified" is different
from "observed on their public site on <date>". Never promote the first into the second.

**Assumptions** are useless without their consequence. Write `AS-04 | Cooling and hot water may need
separate metering | If wrong: data model, invoice design and meter count per connection all change`.
An assumption with no stated consequence is a guess wearing a label.

**Open decisions** stay questions. Never record our preference as the answer. If the client asks what
we would do, answer in conversation and still leave the register entry open until they decide.

**Dependencies** name the owner and what they block. A dependency with no named owner never arrives.

**Risks** name the owner too, and describe a concrete failure, not an abstract worry. "The refund
promise is a cash liability, not a software feature — software can determine who is owed the money
but cannot make it available" beats "financial risk".

## When new information arrives

Run this sequence every time, before doing any work the new information implies:

1. **Record it** as a new `CF-nn`, with its provenance and date.
2. **Reconcile** it against every existing entry. Read the assumptions and open decisions specifically.
3. **Name contradictions explicitly.** If the new fact contradicts an approved decision, say so out
   loud. Do not silently overwrite.
4. **State what changes** — which requirements, which deliverables, which increments, which risks.
5. **Add the new open decisions** the fact creates. A new actor or a new money path almost always
   creates several.
6. **Extend the boundary table** if the new information introduces responsibilities. New commercial,
   legal or regulatory matters belong to the client, not to us.
7. **Log the change** with a version bump.

A new actor type is the highest-value trigger for this sequence. When a client mentions a role you
have not modelled — an intermediary, an agent, a franchisee, a reseller — the label they use decides
nothing. What decides everything is: **what may this actor do, and does money or authority pass
through them?** Ask that, not "what do you call them."

## Two questions that pay for themselves

When any intermediary is introduced, ask these before designing anything:

1. **Does money land in their account before reaching the client, or do they only facilitate a payment
   that settles directly?** The first answer means float, settlement, reconciliation, shortfall
   handling, and a solvency dependency on a third party. The second is a moderate feature. Same word,
   two different systems.
2. **Do they get write access to customer, billing or measurement records?** If yes, and if they are
   remunerated on their territory's revenue, the incentive and the access point in the same
   direction. That needs permissions, append-only audit and maker-checker controls — designed in, not
   added later.

## Keeping it honest

- Never record a number the client did not give. An illustrative example mentioned in a meeting is not
  a confirmed figure — record it as an example and say so.
- Never let a register entry claim more certainty than its source. "Roughly 20%" with no measurement
  behind it does not belong in a client-facing document.
- Never delete a risk because it became uncomfortable. Close it with a resolution, or leave it open.
- A dictated or typed brief from Pratham is not itself a register entry. Pull each client fact out of
  it as a CF with "told to Pratham by <who>, <date>" and confirm the wording with him.
- An entry that a deliverable relies on is cited by ID in that deliverable (for example "per CF-07").
  A deliverable claim with no entry behind it is a finding for review.
