---
name: delivery-gates
description: >
  This skill should be used when planning or sequencing client delivery work — when the user says
  "what do we build first", "plan the increment", "are we ready to start", "is this done",
  "definition of done", "sprint", "phase", "milestone", "acceptance criteria", "sign off",
  "handover", or asks whether design or build can begin. It carries NeuralBridge's phase-gated
  incremental delivery model, entry and exit criteria, and the defect-versus-change mechanism.
metadata:
  version: "0.2.0"
---

# Delivery gates

The delivery model is **phase-gated incremental delivery with risk-first spikes**. Three mechanisms,
each doing a different job.

| Mechanism | Level | Job |
|---|---|---|
| **Gates** | Client | Nothing crosses without a written, dated approval from a named person. Gates are where scope, money and dates get committed. |
| **Increments** | Delivery | Vertical slices, independently usable and independently acceptable. Scope frozen inside an increment, open between them. |
| **Spikes** | Risk | Before committing to work that depends on an unknown, a time-boxed investigation whose only output is a decision plus evidence — never production code. |

This is the incremental model with stage gates, plus V-model traceability applied selectively to the
money and measurement core, plus time-boxed spikes. Do not substitute pure waterfall (requirements
are never complete up front) or ceremony-heavy Scrum (money rules must be frozen and signed, not
discovered).

**Who opens a gate.** An AI team may plan, build, review and test inside a gate, but it never opens
one. Gates open only on a dated, written approval by a named human: Pratham for our side, the named
client approver for theirs. An AI review that passed is evidence for the gate, not the gate.

## The gates

| Gate | Name | Exit criteria |
|---|---|---|
| **G0** | Engagement defined | Boundary agreed, register accepted, named client contact, commercial arrangement in place |
| **G1** | Requirements baselined | Written client answers for this increment's blocking items; bounded requirements document signed. **Per increment, not once for the whole system** — this is what makes the model incremental rather than waterfall |
| **G2** | Design approved | UX, architecture, data model and integration specification signed for this increment |
| **G3** | Increment accepted | Built, tested, UAT passed, signed. Repeats per increment |
| **G4** | Pilot validated | Real data from real sources; any calculation parallel-run against manual calculation and reconciled |
| **G5** | Release and handover | Documentation, training, agreed support terms, source handover |

Never skip ahead simply because code can be generated. If asked to build before G1 for that
increment, say which gate is open and what closes it.

## Definition of Ready

An increment may not start until **all** of these are true:

- A commercial arrangement covering it exists in writing (R14).
- Every requirement in it has an ID in the register and a written client answer. No TBDs inside scope.
- Its dependencies are closed, or explicitly stubbed with the stub agreed in writing.
- Acceptance criteria are written and agreed **before** build.
- Test data is available — real, or synthetic with the synthetic set agreed.

## Definition of Done

An increment is not done until **all** of these are true:

- Every acceptance criterion passes, checked by someone who did not build it.
- Tests were actually run and their real output is recorded. "Not run" is written as "not run".
- Security checklist passes: authentication, per-role authorisation, input validation, audit events,
  error states.
- Edge cases tested: missing data, duplicate data, late and out-of-order data, invalid data,
  concurrent action, permission denial.
- No open blocking defect.
- Register, API documentation and operator notes updated.
- Client acceptance recorded.

## Sequencing increments

Order by **what unblocks fastest**, not by what is most visible or most fun.

- Prefer a first increment whose missing inputs are *content* (which a client can produce in days)
  over one whose missing inputs are *business rules* (which need meetings, an accountant, or a
  lawyer).
- Make the first increment a genuine vertical slice — something a real user can complete end to end,
  including authentication, roles, audit logging and deployment — rather than a framework with
  nothing to show.
- Isolate the riskiest logic into its own increment so it gets its own acceptance.
- Defer a mobile app until there is data in the system worth checking on a phone. A short
  pre-transaction flow is covered by responsive web.
- Open a spike on the longest-lead unknown immediately and run it in parallel; it blocks nothing else.

## The first increment for a new client

Discovery is increment zero and is paid (R14). Its output is the register, the boundary table, the
first-round questions and a bounded scope document for increment one. Ask the first round of
questions in one short batch, ordered by what they unblock: content the client can send in days first,
business rules that need their accountant or lawyer next.

## Defect versus change

Apply this every time the client says "that is not what we asked for."

- **Defect** — output fails a requirement already recorded with its own ID in a signed document.
  Corrected at our cost.
- **Change** — the requirement itself is different from what was recorded, because the client's
  needs or decisions have moved. Assessed, scheduled and priced before acting on it.
- **Before anything is signed** — a change to an answer already dated and logged, once that answer
  has been used to produce content in a draft, is a **change**. The dated log entry stands in for the
  signed requirement. This closes the period in which most discovery work happens.
- **Analytical deliverables** — for a document deliverable, a defect is a respect in which it fails
  to reflect information already logged at time of delivery. A request to add a scenario not
  derivable from what was logged is a change.

Only the written record decides. Verbal conversations, meeting impressions, early drafts and emails
discussing intentions do not.

## Change control

1. A change request is raised in writing, describing what differs from the agreed requirement.
2. It is assessed in writing, stating the effect on scope and, where relevant, fee and timeline.
3. It takes effect only on written approval by the named approver.
4. While under assessment, work continues against the currently agreed requirement. Nothing is
   altered or re-worked on the strength of a request alone.
5. Every approved change is logged with ID, date and approver, and amends the relevant baseline.

## When new information arrives

Reconcile it against previous decisions. Identify contradictions explicitly. State which requirements
or deliverables change. Never silently overwrite an approved decision. Missing inputs pause the
affected workstream only — unrelated work continues.
