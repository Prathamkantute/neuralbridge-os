---
title: Scope of Work
description: What one release will build, module by module, in NeuralBridge house style. A schedule to the Agreement. Signed at Gate G0.
---
## 1. The two companies

<!-- Two short blocks, one after the other, each starting with a "### " sub-heading.
"### Client": business (one sentence on what they make or sell and to whom), legal form, place of business, GSTIN / FSSAI or other registrations, and the contact for this project (name, role, mobile). Every value from the register, cited. Anything missing is [TO CONFIRM: ...].
"### Service provider": NeuralBridge. Use NEURALBRIDGE DETAILS only: business, legal form (sole proprietorship), place, contact for this project. Write registration details (PAN, GST status) only if they are in the source material, otherwise [TO CONFIRM: NeuralBridge PAN and GST status].
Format each value as "**Label:** value". -->

## 2. What the software does for the business

<!-- Start with two short paragraphs in plain words: "**Today,** ..." (how the work runs now, from the register: phone, paper, re-entry, who carries what in their head) and "**From this release,** ..." (what changes for them). Only what the client told us or we observed; no general industry claims.
Then a table: Business goal | How the software gets there. One row per goal the client stated or the register supports (for example money comes back faster, cash cannot go missing, bad credit stopped before goods go out). No goal without a register citation.
Then "The main features" as a short bullet list grouped by user (for example salesman's phone, office, owners, underneath).
Then "How it works, in one picture": two or three sentences describing the life of one piece of work from start to finish. -->

## 3. Requirements: the modules in this release

<!-- A table: # | Module | What it covers | Where the truth lives. Number modules M1, M2, ... Each row one line. "Where the truth lives" says which system is the record for that data (the app, the client's accounting software, both). Every module must trace to the register or the source material. If the client has not agreed a module, mark it "(NeuralBridge proposal)" in the sentence before the table. -->

## 4. Detail of each module

<!-- For every module in section 3, in the same order, a "### M<n> <Module name>" sub-heading, then:
**Business purpose achieved** - one or two sentences on why the client needs it, in their terms.
**Features** - bullets. Each feature bounded: say what it does, never "and more" or "any other".
**How it works** - a short paragraph on the rule that makes it safe (for example a payment is approved by a second person, nothing is deleted, permissions checked by the database). No promises the register does not support.
Finish each module with a line starting "> Needs:" listing the open decisions (cite OD-xx), dependencies (DEP-xx) or data it is waiting for. If it is blocked, say "> Blocked until ..." and name the entry. -->

## 5. Time required for each module

<!-- Effort in working days for one developer, per module, ONLY if the estimates are recorded in the register or the source material. If not, write one line: [TO CONFIRM: effort estimate per module, recorded in the register before this section is drafted]. Never estimate here.
When estimates exist: a table # | Module | Effort (days) | Stage | Note, then a contingency row only if recorded, then the build total. Say plainly that these are effort estimates, not delivery dates, and that a calendar date for a stage is given once that stage's inputs are in hand. Then a short calendar-by-stage table if recorded. Finish with what moves the figures (late answers or data, the riskiest integration, client time for testing). -->

## 6. Changes during the build
<!-- fixed -->
What is written in this document is this release. Anything new that comes up while it is being built is handled as follows, so that nobody has to argue later about what was included.

- **Up to {change_allowance_days} days of development effort** — accommodated within the agreed scope, where it does not put an agreed delivery at risk. It is written down and acknowledged, so there is a record of what was added.
- **More than {change_allowance_days} days of development effort** — a new task. We describe it, estimate it, and confirm it with the client in writing before starting. It is additional billable work and is scheduled separately from this release.
- **Several small changes that together pass {change_allowance_days} days** — grouped and treated as one new task, rather than absorbed one at a time. The allowance is for the occasional small thing, not a standing arrangement.
- **A defect is never a change.** Where the software does not do what this document describes, we fix it at our own cost and it is not counted against anything.
- Nothing outside this document is built without that written confirmation, and no agreed date moves because of work that was never agreed.

## 7. Not included in this release

<!-- Mandatory. A bullet list of everything a reasonable client might assume is included but is not: writing into their accounting software, returns and credit notes, purchases and production, automatic messaging APIs, e-invoicing, app-store publishing, AI features, more branches, data not supplied in the agreed lists, any change to third-party software. Use only what fits this project; add what the register says is out of scope. -->

## 8. How this release is accepted

<!-- Opening line: the release is complete when all of the following are true and the acceptance page is signed. Then a bullet list of checkable acceptance points, each one testable by a person or a test, never an opinion: figures match the client's books to the paisa on an agreed cut-off date, a payment cannot be approved by the person who collected it, number series have no gaps, each user sees only their own records, entries made with a weak signal reach the office, report totals equal the documents they are built from, daily backup running with one restore tested, no sample data or placeholder setting left, a pilot of an agreed length with real users. Only points that fit this project. -->

## 9. Testing period
<!-- fixed -->
The client has {acceptance_period_days} working days to test each delivery and send a written list of anything that does not work as this document describes. Anything not on that list, or any part already in daily use, counts as accepted.

## 10. Support after go-live
<!-- fixed -->
**For {support_months} months from the day this release goes into production, NeuralBridge supports the platform at no cost.** This covers anything where the platform does not work as this document describes, found in real daily use.

**Covered by this support, at no cost:**

- Investigating and fixing any issue in the platform — errors, failures, wrong figures, screens that do not behave as described.
- Problems that appear once staff are using it for real and trace back to our work.
- Questions from the client's office or field staff about how something in the platform works.

**Not covered, and quoted separately:**

- **Any new feature, new module, or change to an agreed business rule.** Each one is described, estimated and confirmed with the client based on the scope of that work before it is taken up, and is additional billable work.
- Failures of the cloud or server provider, the SMS provider, the internet, phones, printers or the client's accounting software; and changes to that software, to a third-party service, or to the law after go-live.
- Data entered incorrectly by users, and anything caused by changes made to the system by someone other than NeuralBridge.

After the free period, support continues under a separate arrangement, agreed before the free period ends.

## 11. What this document is, and is not
<!-- fixed -->
This Scope of Work describes what will be built. The commercial terms — price, payment stages, ownership, warranty and support — are in the separate Agreement, to which this document is a schedule. The decisions, data and accounts the client needs to provide are listed in the Agreement's checklist. Prices appear only in the separate quotation. Where a business rule has not been decided, this document says so rather than filling in a number; those rules are built as named settings the client can see and change, and the software keeps them switched off and says so on screen until the client decides.

## 12. Signatures
<!-- fixed -->
| Approved for the client | For NeuralBridge |
|---|---|
| Signature: | Signature: |
| Name: | Name: |
| Designation: | Designation: Proprietor |
| Place and date: | Place and date: |
