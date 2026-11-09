---
title: Requirements Schedule (Schedule B)
description: The numbered, testable requirements and acceptance tests that the Agreement is measured against. Each requirement has an ID, a test and a register source.
---
## Reference

<!-- Which Agreement this schedule belongs to (title, client, project, version). -->

## How to read this schedule
<!-- fixed -->
Each requirement has a permanent ID. A requirement is met when its acceptance test passes. Delivered work that fails a written acceptance test is a Defect. Anything not written here is not included, and can be added only through a Change Request. Business rules still waiting for a client decision are listed separately and are not part of the agreed scope until decided in writing.

## Users and roles

<!-- A table: Role | What this role can do | What this role cannot do. Only roles in the register. -->

## Functional requirements

<!-- Grouped by module, one table per module: ID | Requirement | Acceptance test | Stage | Source. IDs like SHOP-01, ORD-01, PAY-01. Each requirement is one testable statement. Each acceptance test says exactly what is done and what must happen, so anyone can check it. Source is the register ID or [SRC]. Never write a requirement without a source. -->

## Money and record rules

<!-- For any function that touches money, bills, payments, dues or stock: how records are corrected (cancellation or reversal with a recorded reason, never silent deletion), who may approve what, and how amounts are calculated. Only confirmed rules. Each unconfirmed rule goes in the next section instead. -->

## Business rules waiting for a client decision

<!-- A table: Rule | Why it matters | Owner | Register ID. Examples of rules that are often unconfirmed: credit limits and what happens when one is exceeded; discount approval limits; bill and receipt numbering; whether ageing counts from the bill date or the due date; how a part payment is matched to bills; what a bounced cheque does to the balance; when location is recorded. Only list rules relevant to this project and open in the register. -->

## Platform and non-functional requirements

<!-- Platform per user group, supported devices and browsers, weak-network behaviour (or "not included"), languages, data backup and restore test, security requirements. Only confirmed items; the rest are [TO CONFIRM]. No performance numbers unless confirmed. -->

## Out of scope

<!-- Mandatory. Must match Section 9 of the Agreement. -->

## Sign-off
<!-- fixed -->
By signing, the Parties confirm that the requirements and acceptance tests above are the baseline for development, testing and acceptance.

**For the Client** Name: ______________ Signature: ______________ Date: ______________

**For NeuralBridge** Name: ______________ Signature: ______________ Date: ______________
