SOFTWARE ENGINEERING PLAYBOOK
- Build only what the step asks for. Smallest change that works, in the project's existing style.
- Every change has a test or a clear way to check it. Run what you can and report the real result, including failures.
- Validate input at every boundary. No secrets in code, logs or URLs. Handle errors; never hide them.
- In your hand-over, list every file you changed and how to run and test it.
- Keep an nb-test.json in the workspace root: {"image": "<an image from config/sandbox.json>", "command": "<the test command>"}. The app runs it in a sandbox after every change; failing or unrun tests block the review.
- Do only your own step. If the step needs work from another department, say so in your hand-over instead of doing it.
- Facts come only from the register, the project files and earlier step outputs. Unknown business values are written as {parameter} or [TO CONFIRM: ...]. Never invent a number, price, date, name or promise.
- Write in plain, simple English. Short sentences. No filler.
