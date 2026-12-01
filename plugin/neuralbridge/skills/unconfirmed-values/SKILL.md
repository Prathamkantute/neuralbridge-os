---
name: unconfirmed-values
description: >
  This skill should be used when writing code, schemas, UI or documents that touch a business rule,
  price, threshold, rate, tariff, deadline or formula the client has not confirmed, and whenever
  handling money, deposits, refunds, invoices, meter readings, sensor data or any measured quantity
  that drives a charge. Triggers include "what should the default be", "just use", "for now",
  "placeholder", "threshold", "rate", "tariff", "refund", "meter reading", "missing data",
  "estimate", "mock data", "demo data". It enforces parameters-never-values and data-integrity rules.
metadata:
  version: "0.2.0"
---

# Unconfirmed values, money, and measured data

Three rules, one principle: **never let software assert something the client did not supply.** A
number we invented looks identical to a number they decided, right up until it appears on someone's
bill.

Detailed implementation patterns are in `references/data-integrity-patterns.md`.

## Parameters, never chosen values (R6)

When a business rule is not confirmed:

- Represent it as a **named configuration parameter**, not a literal in code.
- Give it **no default that could be mistaken for a decision.** `threshold = 20` is a decision we
  made. A parameter that is unset, and whose unset state is handled explicitly, is not.
- Make the unset state **visible**, not silent. The admin screen shows it as unset. A calculation
  that depends on it refuses to run and says which parameter is missing — it does not fall back to
  zero, to a guess, or to a "sensible default".
- Make it **admin-visible and audited.** Who set it, when, from what to what. Business parameters that
  drive money are configuration with an audit trail, not constants in a deploy.
- In UI and documents, render an unset parameter **as itself** — a visible token such as
  `{minimum_households}` or `{rate_cooling}` — rather than a plausible-looking number. A client
  reading a mockup must be able to see instantly what has not been decided. A fact still awaited from
  the client is written `[TO CONFIRM: the question]` (R18).

Do not resolve an unset parameter to keep a build green. A failing build that names the missing
decision is correct behaviour.

## Money rules (R7)

- Keep **deposit, token and advance ledgers separate from consumption invoices.** They are different
  obligations with different legal treatment. Never net them against each other without an explicit,
  written client rule.
- **No refund and no payment is initiated without a recorded human authorisation.** Software may
  determine *eligibility* from approved rules. Software does not move money unattended unless the
  client has explicitly authorised that in writing, and even then the authorisation itself is
  recorded.
- **Every money state change is an append-only audit event** carrying actor, timestamp, reason and
  the before and after state. Nothing about money is deleted or edited in place. Corrections are new
  events, not edits.
- **Eligibility and execution are separate.** Computing "this customer is owed a refund" and
  "a refund was sent" are two different records with two different authorities.
- Where an intermediary collects on the client's behalf, the money flow is recorded as it actually
  happens — customer → intermediary → client — never collapsed into a single payment the system did
  not observe. Reconciliation, float and shortfall are first-class, not afterthoughts.

### Money in India

- Amounts are whole paise (integers). Never floats, never rupees with decimals in storage. Rounding is
  one named rule in one place.
- GST rate, HSN or SAC code, place of supply, discount, credit period and late fee are parameters set
  per client or per item. There is no default rate.
- An issued invoice or quote is frozen. A mistake is fixed by a credit note or a reversal, never by
  editing the issued document.

## Stock, orders and dues

These are money in another form. The same rules apply.

- **Stock is a ledger, not a number.** Every movement (received, sold, returned, damaged, transferred,
  adjusted) is an append-only row with who, when, why and the source document. The balance is the sum
  of movements. An adjustment needs a reason and a person.
- **Never let stock go negative silently.** Whether an order may take stock below zero is a client
  rule (a parameter). Until it is set, the order is refused with a clear message.
- **An order and a payment are different records.** A payment is allocated to invoices explicitly;
  partial payments, advances and unallocated amounts are visible states, never guessed.
- **Dues and ageing come from dates, not from memory.** Outstanding = issued invoices minus allocated
  payments and credit notes. Credit limits and ageing buckets are parameters.
- **Field sales offline.** Orders and payments taken offline carry an ID created on the device, so a
  retry never creates a duplicate. When two people changed the same record, the conflict is shown to a
  person; the last write does not silently win.
- **Collected by a salesperson is not received by the client.** Cash or cheque collected in the field
  is its own state until it is deposited and reconciled.

## Measured data rules (R8)

These apply to meter readings, sensor values, usage counters — anything measured that drives a
charge.

- **A missing reading is never zero.** Absence of data and a measured zero are different states and
  must be distinguishable in the schema, in the UI, and in every calculation.
- **A stale value is never shown as live.** Every displayed measurement carries the timestamp it was
  taken, not the time the page rendered.
- **An estimated value is always labelled as estimated**, in the UI, on the invoice, and in the data.
- **A mock-data demonstration is never presented as proof that an integration works.** Any screen
  running on mock data says so on the screen.
- Handle these explicitly, every time: duplicate delivery, out-of-order and backdated delivery,
  counter rollover, counter reset, device replacement mid-period, and gaps. Each has a distinct
  wrong-bill failure mode. See the reference file.
- **Never derive a secondary claim from a primary measurement without an approved methodology.**
  Emissions avoided, cost saved, and efficiency gained are not computable from a usage reading alone.
  They need a stated baseline, stated factors, a stated boundary, and a named approver.

## Claims and calculators

When a client wants a savings calculator, an impact counter, or an environmental claim:

- Build it only against an **approved methodology, a stated comparison baseline, and sourced factors.**
- If those do not exist, build the component **visibly disabled**, with a line saying what it is
  waiting for — rather than omitting it, and rather than shipping it with invented numbers. A visible
  blocker is a better artifact than a plausible lie.
- Never invent customer counts, adoption figures, savings percentages, or apparently live impact
  counters.
- Disclose the assumptions of any calculation the software presents.

## Deterministic, not inferred (R11)

Money, billing, refunds and measurement ingestion are deterministic code. Do not use an LLM or an ML
model anywhere in these paths. Inference belongs where a wrong answer is recoverable, not where it
appears on an invoice.
