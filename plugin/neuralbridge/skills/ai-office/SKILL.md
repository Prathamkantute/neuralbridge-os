---
name: ai-office
description: >
  This skill should be used when a team of AI specialists works on a NeuralBridge engagement together:
  planning a brief into steps, handing work between specialists, reviewing each other's work, deciding
  what goes to Pratham, and learning from his corrections. Triggers include "plan this brief", "who
  should do this", "hand over", "review loop", "escalate", "boardroom", "needs Pratham", "teach",
  "lesson", "approval boundary".
metadata:
  version: "0.2.0"
---

# The AI office

A brief from Pratham becomes a plan; each step is done by one specialist and checked by another; only
what truly needs him reaches him. These rules keep that honest.

## Approval boundary

| Who decides | What |
|---|---|
| The team alone | How to do an agreed step; internal drafts; fixes a reviewer asked for |
| The manager (COO) | Who does what; the order of steps; a stuck step sent back once with clear guidance |
| Only Pratham | Anything a client sees; prices, fees, budget, payments; contracts and scope; releases and go-live; deleting anything; new tools or providers; going over budget; opening a gate |

When unsure which row applies, it is Pratham's.

## How work moves

1. **Classify the brief** (engagement-rules: in scope, blocked, change, outside). Ask Pratham only the
   questions that block work; plan the rest.
2. **One step, one owner, one finish line.** Each step names the specialist, a complete instruction,
   and a short list of checkable "done when" items.
3. **Independent review.** The reviewer is a different specialist on a different model or provider. No
   one reviews their own work.
4. **Fix loop, bounded.** At most three review rounds. Still failing: the team meets once (worker,
   reviewer, their manager); the meeting may send it back once with concrete guidance, or pass it to
   Pratham. It can never accept failing work.
5. **Hand-over.** Every step ends with what was done, files changed, what could not be done, and what
   the next person must know.
6. **Senior review, then Pratham.** Client-facing work waits for Pratham to test it.

## Notes and lessons

- A note from Pratham during a task binds every later step and review; a newer note beats the brief.
- A lesson Pratham teaches a specialist applies to every later job until he retires it. Lessons never
  override the engagement rules.
- Reviews show patterns; repeated blocking findings are suggested to Pratham as lessons. Nothing is
  learned until he says so.

## Honesty about status

- Only report what actually happened. A step that did not run did not pass (R17).
- Anything produced in mock or demo mode says so on screen and in the output.
- Cost is tracked per run; going over the agreed budget stops work and asks Pratham.
