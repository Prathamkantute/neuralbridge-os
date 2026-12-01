# Data integrity patterns

Concrete patterns for the rules in `SKILL.md`. Language-agnostic; adapt the syntax, keep the shape.

---

## 1. Unset business parameters

**Wrong** — a decision nobody made, indistinguishable from one they did:

```js
const MINIMUM_HOUSEHOLDS = 20;            // where did 20 come from?
const rate = config.rateCooling ?? 0;      // silently bills nothing
const days = config.windowDays || 90;      // a fallback masquerading as a rule
```

**Right** — absence is a state, and it is loud:

```js
// Parameters are rows, not constants. Unset is a real, queryable state.
// { key, value, unit, set_by, set_at, previous_value }

function requireParam(key) {
  const p = params.get(key);
  if (p === undefined || p.value === null) {
    throw new UnsetParameterError(
      `Business parameter "${key}" has not been set by the client. ` +
      `This value is a client decision and has no safe default.`
    );
  }
  return p.value;
}
```

Rules that follow:

- No `??`, `||` or `DEFAULT` on a business parameter. Those operators are how invented numbers get
  into production.
- A calculation that needs an unset parameter **fails and names it.** It does not return zero, skip
  the line item, or substitute.
- Changing a parameter writes an audit row. Business parameters are data with history, not a deploy.
- Schema: `NOT NULL` is wrong for these columns. The column must be able to say "not decided", and
  every read site must handle it.

**In UI and mockups**, render the unset parameter as itself:

```html
<span class="param">{rate_cooling}</span>
```

A client reading a screen must see instantly what is undecided. A plausible placeholder number
teaches them the opposite.

---

## 2. Money: eligibility is not execution

Two records, two authorities, never one:

```
refund_eligibility        refund_execution
------------------        ----------------
customer_id               eligibility_id
determined_at             authorised_by      <- a person, always
rule_version              authorised_at
amount_due                method
basis (JSON)              reference
                          executed_at
```

- Software writes `refund_eligibility` from approved rules. Software **never** writes
  `refund_execution` without a recorded human authorisation.
- `basis` captures the inputs the determination used, so the decision can be re-explained months
  later without re-running it.
- `rule_version` matters: a refund determined under one parameter set must remain explainable after
  the parameters change.

## 3. Money: append-only ledgers

```sql
-- Correct: events accumulate. Balance is derived, never stored and edited.
CREATE TABLE token_ledger_event (
  id            BIGSERIAL PRIMARY KEY,
  customer_id   TEXT NOT NULL,
  event_type    TEXT NOT NULL,   -- received | reversed | refund_authorised | refunded | adjusted
  amount_minor  BIGINT NOT NULL, -- integer minor units. Never float for money.
  actor         TEXT NOT NULL,   -- who, including 'system:<job>' where applicable
  reason        TEXT NOT NULL,
  occurred_at   TIMESTAMPTZ NOT NULL,
  recorded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- No UPDATE. No DELETE. A correction is a new event referencing the original.
```

Keep deposit/token ledgers in a different table from consumption invoices. They are different
obligations. Netting them requires an explicit written client rule.

## 4. Measured data: the failure modes

Each row is a distinct way a "working" integration produces a wrong bill.

| Failure | What it does to a bill | The check |
|---|---|---|
| Cumulative read as interval | Massively overstates usage — each reading is a running total added again | Two readings across a known consumption event; confirm which interpretation matches reality |
| Interval read as cumulative | Understates, or zeroes | Same check |
| Decimal scaling wrong | Every bill from that device off by a constant factor, invisibly | Cross-check one raw value against an independent reference reading |
| Unit wrong | Same as above | Same |
| Timezone unstated | Readings near midnight land in the wrong day or cycle — error concentrated at every boundary | Correlate a reading to a known wall-clock event; establish the offset explicitly |
| Counter rollover | Huge negative delta — discarded, or read as a credit | Confirm rollover point; distinguish rollover from reset from device swap |
| Counter reset | Same | Same |
| Device replaced mid-period | Differencing across the swap gives nonsense | Require a stable **device** identity on every reading, separate from the connection identity; treat identity change as a hard boundary |
| Duplicate delivery | Double-bills the interval | Require a stable per-reading identifier; de-duplicate on it, never on arrival order |
| Out-of-order / backdated | Late reading dropped as "already billed", or double-counted | Attribute by reading time, never by arrival time |
| Gap / silence | Outage looks like zero consumption | Distinguish "reporting zero" from "not reporting". If the feed offers no heartbeat, that is a hard requirement to raise, not something to assume away |

## 5. Measured data: the schema that makes it possible

```sql
CREATE TABLE reading (
  device_id       TEXT NOT NULL,        -- device, not connection
  reading_id      TEXT NOT NULL,        -- stable, from the source; de-dup key
  measured_at     TIMESTAMPTZ NOT NULL, -- source time, with real offset
  received_at     TIMESTAMPTZ NOT NULL, -- our time. Never conflate the two.
  raw_value       NUMERIC NOT NULL,     -- exactly as received, unscaled
  unit            TEXT NOT NULL,
  scale_factor    NUMERIC NOT NULL,     -- applied at read time, recorded here
  semantic        TEXT NOT NULL,        -- 'cumulative' | 'interval'
  quality         TEXT NOT NULL,        -- 'measured' | 'estimated' | 'suspect'
  PRIMARY KEY (device_id, reading_id)
);
```

- Store `raw_value` unmodified. Derived values are computed, never overwritten onto the source.
- `quality` is not optional. An estimated value must remain labelled all the way to the invoice line.
- There is **no row** for a missing reading. Absence is absence. Never insert a zero to fill a gap.

```js
// Wrong
const usage = readings.reduce((s, r) => s + (r.value ?? 0), 0);

// Right
const gaps = findGaps(readings, period);
if (gaps.length) {
  return { status: 'INCOMPLETE', gaps, message: 'Period has unmeasured intervals.' };
}
```

## 6. Presenting measurements

- Every displayed value carries the timestamp it was measured, not the time the page rendered.
- A value older than its expected reporting interval is shown as stale, with its age — not silently
  rendered as current.
- An estimated value is visibly labelled wherever it appears, including on the invoice.
- A bill shows the readings it was calculated from, with their timestamps, so a customer can check it.
- A disputed reading suspends the bill's due status until investigated. Design for this from the
  start; retrofitting it into a billing engine is expensive.

## 7. Demo and mock data

- Any screen running on mock data says so **on the screen**, not in a comment or a README.
- Never present a mock-data demonstration as evidence that an integration works.
- A feasibility test passes only on data originating from the actual source under test — not a
  hand-constructed payload, not a canned sample from documentation, not a mock server we wrote.
- Distinguish three spike outcomes, never two: **pass** (evidenced), **fail** (tried with real access
  and it does not work), and **inconclusive** (never actually tested). Recording inconclusive as fail
  abandons a workable route; recording it as pass is how false confidence reaches production.
