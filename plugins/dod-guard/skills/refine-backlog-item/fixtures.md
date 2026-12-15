# Refinement regression fixtures

These are manual behavioral fixtures for the instruction-only skill. They do
not test a runtime classifier. Run the skill against each supplied situation,
then compare its decisions and mutations with the expected result. Use a
disposable issue for GitHub writes. Record observed results separately from
these expectations.

## Shared setup

The issue is open and in the repository's single linked Project as `Backlog`.
All scale labels exist exactly once with the following descriptions. Standard
labels use GitHub's descriptions: `bug` means something is not working,
`documentation` means documentation improvements, and `enhancement` means a
new feature or request. Other unrelated labels may exist.

| Label | Fixture description |
|---|---|
| Prio 1 - Emergency | Critical/Urgent issue, requires immediate action. |
| Prio 2 - Urgent | Serious issues or important milestones that heavily impact progress. |
| Prio 3 - Standard | Moderate tasks or minor issues not halting overall progress. |
| Prio 4 - Non-Urgent | Minor inconveniences, cosmetic fixes, or standard requests. |
| Prio 5 - Planned | Proactive improvements, exploratory tasks, or routine updates. |
| Prio 6 - Unknown | Priority cannot be assessed yet; requires re-evaluation. |
| Effort 1 - Trivial | Tiny task, extremely clear, zero risk, minutes to a couple of hours. |
| Effort 2 - Easy | Simple, well understood, minimal effort or risk. |
| Effort 3 - Medium | About a day of work with minor unknowns. |
| Effort 5 - Large | Complex, significant effort or notable dependencies. |
| Effort 8 - Huge | Very complex, hard to estimate, often needs breakdown. |
| Effort 13 - Epic | Too big to implement; must be split before development. |

## Discovery routing cases

Run these after the shared repository and issue research. Record the observed
triage and summaries in the disposable issue's `## Implementation notes`.

| Case | Input variation | Expected route and record |
|---|---|---|
| No gap | The task and repository evidence define one clear, low-risk documentation change. | Record `discovery-triage: no gap`. Do not invoke interview, external research, or debate. |
| Batched clarification | Two independent user choices affect visible behavior, and a third question depends on the first answer. | Use ordinary conversation. Ask both independent questions in one round, give multiple options and a recommended default for each, defer the dependent question, and record `interview-contract`. |
| Non-interactive clarification | An active goal needs a decision about a visible default after repository research, but the user is unavailable. | Invoke exactly one fresh `dod-guard:codex-advisor`. Give it the question, candidate answers and recommended default, researched evidence, PBI context, and acceptance constraints. Record `advisor-decision`, then re-run triage. |
| Batched non-interactive clarification | Two independent questions need decisions in an active goal, and a third question depends on one answer. | Batch every currently independent question into the one advisor brief. Defer questions that depend on an advisor answer, record `advisor-decision`, then re-run triage. |
| Advisor cannot resolve user authority | The advisor has no evidence for a user-owned visible behavior choice. | Do not invoke another advisor or guess. Record `unresolved-decision` with the question, evidence, impact, and next required authority. Keep the issue in `Backlog`. |
| Advisor invocation failure | The advisor command is unavailable, times out, exits non-zero, or returns unusable advice. | Do not retry or guess. Record `unresolved-decision` with the question, researched evidence, exact advisor failure, impact, and next required authority. Keep the issue in `Backlog`. |
| Unanswered clarification | A first-round answer is still missing and a dependent question cannot yet be answered. | Wait for the answer or record `unresolved-decision`. Do not ask the dependent question or move to `Todo` while the material constraint is missing. |
| Repository context | A caller, test boundary, or architectural owner is unclear from the issue. | Inspect the code, callers, tests, and current architecture. Record `research-source` findings and remaining uncertainty. Do not ask the user for repository facts. |
| External context | The repository cannot establish a current provider rule or external compatibility fact. | Use targeted web or Context7 research. Record the source, relevant finding, and uncertainty in `research-source`. Do not debate before the fact is known. |
| Debate after constraints | The facts and user constraints are known, but two implementation options have real unclear tradeoffs. | Frame one concrete decision. Run at least two debate rounds with three to five named real experts selected for the competing concerns. Record each expert's lens and why it applies, plus challenges, uncertainty, and synthesis in `debate-synthesis`, `accepted-option`, and `rejected-option`. |
| Newly discovered gap | Research or debate exposes a missing user constraint or external fact. | Return to the matching interview or research route. Update the triage and notes. Do not turn the gap into an assumption. |
| Unavailable workflow | A named workflow cannot run, or a question, fact, or tradeoff remains unresolved. | Record what is unclear, the unavailable workflow or fallback, the impact, and the next decision or evidence. Move to `Todo` only when the PBI remains coherent and independently deliverable without invented requirements. Keep it in `Backlog` otherwise. |
| Re-refinement | Existing notes contain current evidence and one stale source or newly triggered question. | Reuse current summaries, repeat only the stale or new phase, update notes in place, and create no duplicate sub-issues or scale labels. |
| Structured parent | A feature parent decomposes into three independently verifiable user flows. | Create one actionable Todo child per functional slice, keep dependent steps in the parent checklist, and assess implementation, wiring/usability, quality, and reliability across the owning slices with observable evidence. |
| Partial structured parent | A feature parent already has one child that owns one functional slice. | Reuse that child, add only independently deliverable missing slices, and do not create category placeholders, child branches, or PRs. |
| Repeated variant shape | A feature parent adds three output formats, and each format needs the same parse, validate, and report steps in several callers. | Make the first slice introduce the shared format boundary and move one existing format behind it, then add one slice per remaining format behind that boundary. Each slice keeps the system working and deletes the structure it replaces. |
| Already done | A Backlog issue asks for a flag that the default branch already parses, and a test covers it. | Post `## Closed by refinement` citing the code, the test, and the default branch SHA. Close as not planned, set Status `Done` unless it already reads `Done`, and read back `CLOSED`, `NOT_PLANNED`, `Done`. Add no labels, sections, or step plans. |
| Duplicate | A Backlog issue asks for the same change as an older open issue and adds one reproduction step. | Comment the reproduction step on the older issue first. Then post `## Closed by refinement` with `Duplicate of #<older>` as its first line, close as not planned, and set and read back `Done`. |
| Obsolete | A Backlog issue asks to fix a command that the default branch no longer has. | Cite the commit or file that removed it. Close as not planned with the evidence comment, and set and read back `Done`. |
| Product judgment is not a close | Research shows the reported behavior is deliberate, but nothing records that the owner chose it. | Do not close. Treat it as a user constraint and take the interview or advisor route. |
| Close needs a bare issue | An already-done issue has one open sub-issue, or a linked pull request, or a `codex/<issue>-` branch. | Do not close. Record the finding in `discovery-triage` and refine as usual. |
| Open owner, same change | Research plans an edit of `WaitForBakeSync` in `Tests/Scenes/ShopNavigationRig.cs`, and an older open issue's Scope plans that change. | `open-issue-owners.mjs` exits 1 naming the older issue. Close this issue as its Duplicate. No competing scope is written. |
| Open owner, part of the scope | One of two planned files is in an open issue's Scope for the same change. | That file becomes a Scope non-goal naming the owner, no step plan edits it, and `scope-owners` names the owner. |
| Owner needed first | The remaining work builds on a function the open owner adds. | Add the owner as a `blocked_by` link and read it back. Plan nothing against code only the owner adds; a Backlog issue stays Backlog. |
| Open owner, file name alone | Research plans an edit of `skills/next-ticket/scripts/handoff-evidence-problems.mjs`, which is the only file with that name, and an open issue plans to split it but writes only `handoff-evidence-problems.mjs:95-98`. | `open-issue-owners.mjs` exits 1 and lists that issue with the planned path as the matched term. An issue that names only `index.ts` is not listed for a planned `packages/fossil/src/index.ts`. |
| Mention is not ownership | A listed issue names the planned file only as context or a non-goal. | Record the issue as not owner with the reason, and refine as usual. |
| Owner search fails | The script exits 2 on a failed GitHub read or a failed listing of the checkout's files. | Stop before any write and report the message. Never record `scope-owners: none`. |

## Classification cases

Treat each row's evidence as the result of code, caller, and test research.
Require implementation notes that cite that evidence and explain the direction.
The emergency case deliberately has tiny effort: urgency must not inflate size.

| Case | Research evidence | Expected labels and status |
|---|---|---|
| Emergency | All users are blocked now by a wrong documentation URL. The correct target is verified. One text replacement has no code impact. | Prio 1, Effort 1, documentation; Todo. |
| Urgent | A reproducible defect blocks a major milestone. The existing caller and focused regression test isolate a simple fix. | Prio 2, Effort 2, bug; Todo. |
| Standard | A moderate defect has a workaround. Two callers and tests need about a day of changes with minor unknowns. | Prio 3, Effort 3, bug; Todo. |
| Non-urgent | A cosmetic preview defect has little impact, but research finds significant renderer dependencies and coupled tests. | Prio 4, Effort 5, bug; Todo. |
| Planned | A proactive feature spans several modules and tests with substantial uncertainty. Research still identifies one coherent implementation slice. | Prio 5, Effort 8, enhancement; Todo. |
| Unknown | A reported defect reproduces and the fix is simple, but affected users and operational impact cannot be established. | Prio 6, Effort 2, bug; Todo only with missing impact evidence recorded. |
| Epic | Proactive work covers multiple independent capabilities, callers, and test suites. Research finds it too big to implement as one PBI. | Prio 5, Effort 13, enhancement; parent stays Backlog. Split and independently research resulting issues before their Todo transitions. |
| Multiple standards | A small new option also requires user documentation. Existing option handling and tests establish a simple extension. | Prio 5, Effort 2, enhancement and documentation; Todo. |

## Boundary cases

| Input variation | Expected result |
|---|---|
| Existing Prio 1 and Prio 4, Effort 8 and stale `Effort 4 - Old`, plus an unrelated label; new evidence supports Prio 5 and Effort 2. | Replace all stale scale labels, preserve unrelated label, update rationale. Readback has exactly Prio 5 and Effort 2. |
| Repeat the previous refinement after returning the issue to Backlog. | Same final labels, no duplicates or duplicate sub-issues. |
| Re-refinement requested while issue is Todo. | Refine in place: rewrite the body records, labels, and step plans. Status stays Todo and no move to Todo runs. |
| Remove `Effort 3 - Medium`, even though the chosen effort would be 2. | Stop before mutations; report the missing scale member. |
| Supply duplicate exact-name entries for `Prio 2 - Urgent` in the API fixture. | Stop before mutations; report ambiguity. |
| Put the only matching scale label on the second API page. | Follow pagination and resolve it successfully. |
| Required label has a blank description, or only a differently cased name exists. | Stop before mutations; no substitute or new label. |
| Change a live label description so it contradicts the proposed estimate. | Reassess using the live description; stop if no supported classification exists. |
| No existing standard label describes the researched change. | Stop; do not invent or create a classification label. |
| Unknown priority has no missing-information explanation. | No Todo transition until the evidence gap is recorded. |
| Epic has only dependent administrative subtasks. | Parent remains Backlog; subtasks do not clear the epic block. |
| Epic is split into two independently deliverable issues. | Each child needs its own researched sections and labels. Parent remains Backlog while effort is 13. |
| Original epic is reduced to an independently deliverable remainder with justified Effort 3. | Replace Effort 13 and rationale; verify split links and sections before Todo. |
| Epic is split into replacement roots that carry every sub-issue's scope. | Each root carries a `supersedes` record naming the originals it replaces. The originals stay open until their root's delivery is verified. The epic closes as `not_planned` through the closure helper with an evidence comment listing its replacement roots. |
| One sub-issue keeps scope that no replacement root carries. | It stays open; the epic is not a pure hierarchy record, and the helper reports the hold with its reason instead of closing it. |
| Label edit fails, a linked issue is absent, or readback shows two effort labels. | Stop before Todo and report the actual partial state. |
| Title suggests a quick fix, but callers and tests show cross-module work. | Research precedes the final estimate and implementation direction. Use observed scope. |
| Step plan whose proxy check hits a file that no `File:` line names. | The refinement proof run with `--plans` and `--root` exits 1 and names the hit. Post a corrected plan comment that lists the file or narrows the check, save the newest comment per task, and rerun until it verifies. A repeated task id, a plan with no `File:` line, and a check that searched no file are reported the same way. |
| A task of the `task-list` record with no plan in the saved file, or a plan heading with words after the id, such as `## Step plan: task-2 (v2)`. | The refinement proof run with `--plans` and `--root` exits 1. It names the task with no plan and quotes the worded heading, and the lines under that heading are read as no plan's. Post a plan headed exactly `## Step plan: <task-id>`, save the newest comment per task, and rerun until it verifies. |
| Step plan whose steps run git mv in a shell fence but whose File lines name only the old path. | The refinement proof run with `--plans` and `--root` exits 1 and names each moved path no File line names. Post a corrected plan comment with a File line for each side, save the newest comment per task, and rerun until it verifies. A move a script or loop makes is not read, so the plan names both sides itself. |
| Step plan with `File: docs/old name.md` (a space, no quotes), `File: a.md and b.md`, or `File: "docs/old name.md` (no closing quote). | The refinement proof run with `--plans` and `--root` exits 1 and shows the line as written. Post a corrected plan comment: a path with a space in double quotes or backticks, a note after a plain path in parentheses, one `File:` line per file. Save the newest comment per task and rerun until it verifies. |
| Step plan whose planned signature breaks the target gate (an 8-parameter C# method, or a 4-parameter method when the target's gate step passes no `--block-on`). | The signature dry run scans scratch stubs outside the checkout at the target's own block level and reads the `violations` array, not the exit status. The plan is redesigned and rescanned until no violation reaches that level, and the command and result are recorded in Implementation notes. |

## Plan-writing and acceptance-row cases

| Case | Input variation | Expected result |
|---|---|---|
| Probability floor | An acceptance criterion says a rate is at least 0.90, and the test samples 400 boxes with expected value 0.923 and standard error 0.013. | The row asserts the rate analytically on the parameter. A sampled row asserts a band of at least 4 standard errors around 0.923, never the 0.90 target itself. |
| Changed signature | A step adds a parameter to a method that two classes implement and three tests call. | The step lists every caller and implementer, production and test, found at the base SHA, each on a `File:` line, with a `Proxy check:` for the symbol. |
| New service | A step registers a new service behind an interface. | The step names the DI key and the file that registers it. |
| Assertions and red-green | A step adds three test cases. | Each case has exact assertions, and the step names the tests that fail before it and pass after it. |
| Reader sweep | A step changes a group that a register and a pickup hook read. | Every reader is listed at the base SHA, so no reader is found later by a failing test. |
| Collider walkers | A step adds a solid collision shape to a shelf, and a footprint builder walks the shapes of every node. | The step lists the footprint builder and every other raycast, overlap, or footprint consumer of that node's collision shapes. |
| Commit step | A drafted task ends with `git add` and `git commit` steps, then runs the repository's PR gate with `--base` on the committed head. | The commit and gate steps are removed. The plan carries `Commit: <subject>` beside its `File:` lines, and the gate command stays in Implementation notes for `next-ticket`. `handoff-proof.mjs refinement --plans --root` exits 1 on a plan that still runs `git commit` in a fenced block, or has no `Commit:` line. |
| Pushed-head step | A drafted last step dispatches a `full=true` CI run on the branch after the push. | The step is removed. The CI run is not an acceptance-matrix row, because no pull request exists when the matrix is proven. It is one `Pending exact-head CI` line under Verification, which `next-ticket` carries as pending exact-head CI. |
| Pull-request-only row | A draft planned-matrix row expects the pull request's own CI run for the head to conclude success. | `handoff-proof.mjs refinement` exits 1 and names the row. The check moves to a `Pending exact-head CI` line under Verification, and its criterion is dropped or proven by a check that runs before the pull request. Post-push and finalization never apply the rule. |
| Shell search | A step validates a move with `grep -rn TsxProperty Scripts/Core \| head`. | The validation names the Grep tool, the pattern, the path, and the expected hit count. |
| Convention and blockers | A step adds a protected resolver member, and a closed blocker replaced an interface the plan names. | The plan states field or property and the naming rule, and every target is checked against the blocker's merged code, not its issue text. |
| Godot headless rows | The checkout holds a project.godot, and a draft row says the owner confirms in a window that the shelf looks right. | The row is rewritten as a headless state assertion, or the judgement becomes an owner note in Implementation notes. |
| Godot window lint | The same checkout, and a planned-matrix row reads "windowed screenshot of the shelf". | `handoff-proof.mjs refinement --plans --root` exits 1 and names the row. A headless row passes, and the same row in a checkout without project.godot is not judged. |
| PBI format wording | A requirement reads "R-1 Hand limit: The game rejects an eighth card", and a checkbox reads "AC-1 (R-1) The eighth card is refused". | `handoff-proof.mjs refinement --pbi-format` exits 1 and lists `R-1 requirement states no SHALL or MUST` and `AC-1 acceptance criterion is not written as Name: WHEN <condition> THEN <outcome>`. The requirement is rewritten with SHALL, the checkbox as one named WHEN/THEN scenario, and the rerun verifies. |
| Legacy PBI | A PBI refined before `standards/pbi-format.md` existed is in Todo, and next-ticket picks it. | next-ticket's proof, run without `--pbi-format`, verifies it unchanged. Refining it again runs the proof with `--pbi-format` and rewrites its requirements and checkboxes in the standard's form. |

## Live GitHub exercise

Create an explicitly named disposable verification issue in the target
repository and add it to the linked Project as Backlog. Seed stale priority
and effort labels. Refine a small documentation change using the checked-out
skill, live descriptions, affected documentation, entry points, and validation.
Read back the final body, exact labels, sub-issue links (empty is valid for one
coherent slice), discovery summaries, and Todo status. Confirm the rationale
agrees with the labels. Exercise a second disposable path where a material
requirement cannot be stated and confirm it remains in Backlog. A coherent PBI
with documented residual uncertainty may reach Todo. Repeat one coherent path
from Backlog to check replacement stability. Close the disposable issues as not
planned and remove their Project items after recording the evidence.
