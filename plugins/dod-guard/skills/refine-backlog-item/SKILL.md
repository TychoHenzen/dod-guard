---
name: refine-backlog-item
description: Research a backlog item and give it justified priority, Fibonacci effort, and classification labels before moving the refined PBI to Todo. Use before next-ticket, not for implementation.
---

# Refine a backlog item

Turn one existing Backlog or Todo issue into an implementation-ready parent PBI, in the issue's own target repository. Never create a branch, assign the PBI, set In Progress, implement code, or open a PR.

Never run `closure.mjs apply` without a `closure.mjs plan` output from the same snapshot that shows no holds. Never delete or rename repository labels. Never edit a PBI body outside the five sections and the records in Implementation notes.

Resolve the plugin root from this skill's directory. Read and apply `standards/working-defaults.md` and `standards/github-request-discipline.md`. Where this skill is stricter, it wins. After a failed or ambiguous write, read the resource back before you retry.

## Preconditions

1. Resolve the repository, linked Project, and Backlog and Todo statuses per the discipline standard ("Resolve the repository and Project"). Get the Project from `node <plugin-root>/skills/complete-pr/scripts/linked-project.mjs --repository=<owner/name>`. Stop on outcome `none` or `several`, or on exit 2.
2. Verify the issue is in the repository, is in that Project, and has Status `Backlog` or `Todo`. Drafts are not accepted.
   - A `Todo` parent is refined in place, for example after `select-next` reported it as `needs-refinement` (an unreadable body, or a refine request). Run the whole skill, leave its Status `Todo`, and skip step 6 of "Apply labels and verify".
   - Exception: a parent in `Todo` or `In Progress` after `dod-guard:next-ticket` stopped with `step-plan-missing`. Run only "Write the step plans", leave Status unchanged, and change nothing else. The stop also names a task whose accepted plan names a file a later commit removed or moved: post a new plan for that task as well.
3. Fetch all live labels with descriptions: GitHub MCP, else `gh api --paginate "repos/{owner}/{repo}/labels?per_page=100"`.
4. Check that each label below has exactly one exact-name match and a nonempty description. Otherwise stop before any mutation.
   - Priority: `Prio 1 - Emergency`, `Prio 2 - Urgent`, `Prio 3 - Standard`, `Prio 4 - Non-Urgent`, `Prio 5 - Planned`, `Prio 6 - Unknown`
   - Effort: `Effort 1 - Trivial`, `Effort 2 - Easy`, `Effort 3 - Medium`, `Effort 5 - Large`, `Effort 8 - Huge`, `Effort 13 - Epic`
   - Standard: `bug`, `documentation`, `duplicate`, `enhancement`, `good first issue`, `help wanted`, `invalid`, `question`, `wontfix`

Never create labels, duplicate labels, Project fields, or another estimation scale. On any missing or ambiguous value, stop and report it. Never infer product decisions.

## Research and discovery triage

Before you classify gaps or settle priority, effort, or direction, read the issue, repo instructions, affected code, callers, and existing tests (for docs or skill work: the affected instructions, entry points, and validation). Record absent coverage. Never assume it exists.

Run research as plan, investigate, judge, each stage given the Stage brief (`standards/model-routing.md`, "Stage brief"). The planner and judge run on `dod-guard:read-standard`, investigators on `dod-guard:read-cheap`. The planner writes questions from the issue, investigators answer each with cited evidence, the main thread verifies, and the judge decides triage, classification, and acceptance criteria. Verified citations become `research-source` entries. Batch the investigators and dispatch them as "Plan, investigate, judge" in `standards/model-routing.md` says: at most eight questions and 20 KB per report, and every independent batch in one message. When this session cannot dispatch those agents, or you run a stage on your own thread for another reason, run the stages in the same order and write one `discovery-triage` line that names each stage you ran on your own thread and why.

Then write a `discovery-triage` in the implementation notes. Put each unresolved point in one category: `user constraints or priorities`, `external facts or context`, `genuine tradeoff`, or `no gap`. A PBI may need several routes. Settle user constraints and external facts before any debate. On `no gap`, continue without a discovery workflow.

Run triage again after every interview, research, advisor, or debate round. Never turn a new gap into a silent assumption. Never ask dependent questions, or finalize labels or Todo, while a material answer is missing. Never ask the user for facts the repo, the web, or Context7 can establish.

- External facts: inspect code, callers, tests, and architecture first. Use the web or Context7 only for facts outside the repo or needing current evidence. Record each source and finding in `research-source`.
- User constraints, interactive: ask in ordinary conversation after research. Put all currently independent questions in one round, each with several concrete options and a marked recommended default. Hold dependent questions for a later round, and wait for the round's answers before using any answer-dependent option. Record the result as an `interview-contract` note.
- User constraints, active goal or non-interactive: invoke exactly one fresh `dod-guard:codex-advisor` instead of asking (it owns the model: `gpt-5.6-sol` at `max` reasoning effort, Codex fallback only). Brief it with only the batched independent questions, candidates and a recommended default, repo and PBI context, researched evidence, and the affected acceptance boundary and constraints. It gives advice only and cannot replace user authority. Never invoke another advisor to retry, vote, or refine. Record an `advisor-decision` note. If it cannot settle a user-authority question, fails, or returns something unusable, record an `unresolved-decision` (with the exact failure). Never depend on a provider-specific AskUserQuestion tool.
- Genuine tradeoff: debate one concrete decision, only after facts and user constraints are known. Use three to five named real experts whose documented positions match the competing concerns. Run at least two rounds (position, then challenge to the strongest opposing position), then a synthesis. Record the result as `debate-synthesis`, `accepted-option`, and `rejected-option` notes. Record a new tradeoff the debate exposes and continue the same decision. Keep raw scratch files outside the repository. Never turn expert speculation into a requirement.
- Unresolved items: keep the issue in Backlog when a material requirement cannot be stated without inventing it. Document the exact gap, fallback, impact, and next step. An unresolved item does not block Todo if the PBI is independently deliverable, outcome, scope, and criteria are coherent, and no requirement was invented.

## Find an open owner of the scope

Run this on a full refinement, once research names the files and symbols the fix would create, edit, move or delete, and before the judge settles scope or anything is written. Never run it in the step-plan-missing exception or a plan-defect fix.

Write the terms one per line to a UTF-8 file outside the checkout: each path relative to the checkout, and each function, type, command, flag or heading the fix adds, changes or removes. Run `node <skill-dir>/scripts/open-issue-owners.mjs --repository=<owner/name> --issue=<issue> --terms-file=<path>`. It lists open issues, never pull requests or this issue, whose title or body names a term. A path matches on its last two segments, in any case.

- Exit 0: record `scope-owners: none (<searched> open issues searched)` in `discovery-triage`.
- Exit 2: stop before any write and report the message. A failed search never counts as no owner.
- Exit 1: read the body of each listed issue.

An issue owns a term when its body plans or asks for a change to that file or symbol (Idea, Scope, Acceptance criteria or `implementation-plan`). Naming it as context, evidence or a non-goal is not ownership. This issue's own sub-issues and parent are never owners. Take one route per owner:

- (a) It asks for the same change: close this issue as a Duplicate under "Close instead of refining".
- (b) It owns part of the planned scope: drop that part, name it under Scope non-goals as owned by `#<owner>`, and plan no edit of it.
- (c) The remaining work needs the owner's change first: link the owner as a blocker. Read `repos/<owner/name>/issues/<issue>/dependencies/blocked_by` first. When the owner is absent, run `gh api --method POST repos/<owner/name>/issues/<issue>/dependencies/blocked_by -F issue_id=<the owner's numeric REST id>` with no `--jq`, then read it back. Never link an owner that this issue already blocks. Write no step that needs code only the owner adds. Record that gap as an unresolved item, so a Backlog issue stays in Backlog.

Record one `scope-owners` line per listed issue in `discovery-triage`: `#<n>: owner, route (a), (b) or (c)` or `#<n>: not owner, <why>`.

## Close instead of refining

The judge may find that the issue asks for nothing left to do. Close it instead of refining it only when the research cites evidence for one of these cases:

- **Done**: the default branch already does everything the issue asks. Cite the code, and a test or command whose output shows it.
- **Duplicate**: another open issue in the same repository asks for the same change. First add to that issue, as one comment, any detail this one has that it lacks.
- **Obsolete**: what the issue describes no longer exists at the default branch (the code, command, file, or feature it names is gone), so no change is left to make.

Never close for a product judgment such as "works as designed", "not worth it", or "out of scope". That is a user constraint and takes the routes above. Close only on a full refinement of an issue with no sub-issues, no linked pull request, and no `codex/<issue>-` branch, never in the step-plan-missing exception. Otherwise record the finding in `discovery-triage` and refine as usual.

This is the one close this skill makes by hand. The hierarchy close in "Effort 13 and splitting" still goes through `closure.mjs`. In order:

1. Post a comment headed `## Closed by refinement`: the case, the default branch and its SHA, and the evidence with file and line citations. For a duplicate, its first line under the heading is `Duplicate of #<number>`. Keep it under 3000 characters and check it with `node <plugin-root>/lib/github-text-check.mjs --kind=comment --file=<path>` before the post.
2. Close with `gh issue close <issue> --repo <owner>/<repo> --reason "not planned"`.
3. Read the item's Project Status. Unless it already reads `Done` (a Project automation may set it), set it with `project-status.mjs` as step 6 of "Apply labels and verify" does, with the Status field's `Done` option.
4. Read back state `CLOSED`, state reason `NOT_PLANNED`, and Status `Done`. The queues read a closed root as complete only when all three hold, and hold one that is closed but not Done. On any mismatch, report the partial state and stop.

Skip labels, body sections, and step plans. The final report names the case, the evidence, and for a duplicate the issue it duplicates.

## Refine requests

A refine request is an issue comment headed `## Refine again`, defined once in `lib/refine-request-record.mjs` under the plugin root, that asks for a refined issue to be refined again. select-next reports a Todo root with one as `needs-refinement`, with the request's reason. List, write and clear requests only with `node <skill-dir>/scripts/refine-request.mjs --action=<list|request|clear> --repository=<owner/name> --issue=<number>`, and read the JSON it prints. Exit 0 means the readback shows the requested state.

- Read: during research, run `--action=list` on the issue. Treat each request's reason as direction, and record it and what it changed in Implementation notes (`clarifications`, or `discovery-triage` without structured records).
- Clear: after step 5 of "Apply labels and verify" exits 0, and before any Status change, run `--action=clear --comments=<id>,<id>` with the comment ids you listed. Never clear a request you did not list. On a non-zero exit, stop before the Status change and report.
- Write: when the research shows that another open Backlog or Todo issue's refined scope changes once this issue is delivered, or a comment on this issue asks to re-read its scope after another open issue closes, run `--action=request --issue=<issue to re-read> --reason=<which issue, and what to re-read>`. When that issue must wait for the other's delivery, also run `gh api --method POST repos/<owner>/<repo>/issues/<waiting issue>/dependencies/blocked_by -F issue_id=<numeric REST id of the issue it waits for>`, then read `dependencies/blocked_by` back. Never write a free-text comment for this: the selector reads none. Write no request on an In Progress issue; record the effect in `discovery-triage`.

## Repository gate preflight

When the issue lists owner files, or the work edits files that the repository's PR gate scans, find the gate the repository itself runs. Read the repository instructions (`AGENTS.md`, `CLAUDE.md`) and the CI workflow that holds its required checks. Run the scanner that gate uses over the owner files, with the exact flags CI uses. A gate that diffs a base against HEAD sees only committed changes, so scan the files themselves rather than waiting for a diff. Never write another repository's command, patch or root into a plan.

Record in Implementation notes the exact command, the flags, the result, and any cleanup the gate's quota requires. Keep the command out of the step plans: it diffs committed work, and the worker that runs a plan never commits. `dod-guard:next-ticket` runs the recorded command on the committed head after each task commit and before the push. A finding the required gate would block on is planned cleanup before the item reaches Todo. When the repository documents no PR gate, record that and plan none. When the gate cannot run here, record the reason and the command that would run it.

For extraction or helper-splitting work, state the layer of each planned helper (domain, application, I/O boundary, or the repository's own layering) in Implementation notes.

## Choose labels

The live label descriptions are the classification contract. Pick exactly one priority and one effort label whose descriptions fit the researched impact, urgency, scope, dependencies, risk, and uncertainty. The scales are independent: never infer urgency from effort, or estimate from the title alone. Use `Prio 6 - Unknown` only when evidence supports no other priority, and say in the notes what information would let you reassess. Pick one or more standard labels, never the whole set. Stop if no label's description supports the classification. Priority and effort are labels in a repository whose Project has no Priority or Effort fields; never create those fields, and read them back as labels.

## Refine the PBI body

Give the parent issue `## Outcome` (the observable result), `## Scope` (included behavior and explicit non-goals), `## Implementation notes`, `## Acceptance criteria` (checkboxes with observable outcomes), and `## Verification` (checks that can prove each criterion). Write the acceptance checkboxes, and the requirements when there are any, as `standards/pbi-format.md` sets out. Open `## Outcome` with the owner's request as a blockquote, copied word for word from the issue as you found it, as that standard says under "The owner's request is the standard". When the issue has no such quote because an earlier refinement overwrote it, copy the request from the issue's first version, as that standard says under "Finding the owner's request". Every later stage holds the result to that quote, so write each criterion to say what the quote asks for, and never drop or reword the quote on a later refinement.

Implementation notes hold the triage and record summaries (one short entry each, fields per `standards/project-workflow.md`), code, caller, and test evidence, the priority and effort rationale tied to label descriptions, and the standard-label rationale. When a version bump is in scope, list its carriers by grepping the exact `"version"` key of the plugin manifests (`plugin.json`, `package.json`), never a bare version string, which also matches dependency ranges and lockfiles.

**Length.** Write the body to fit 8000 characters from the start, records included: one short entry per record, evidence cited as `file:line` rather than quoted, each point stated once, and no rationale paragraphs. Save it and run `node <plugin-root>/lib/github-text-check.mjs --kind=issueBody --file=<path>` before the write. On exit 1 nothing was written: write the body again shorter, never cut it off. The owner's quote is the one part that never gives way: shorten the other sections and the records first. When the quote alone leaves no room for them (the body still exceeds the cap with one line per section), stop and report that the owner's request exceeds the 8000-character body cap, and write nothing.

Ask only if the missing choice alters the wording of an acceptance checkbox. Otherwise record the assumption in `discovery-triage` and continue. A user-authority point still follows the routes in "Research and discovery triage". Never write a false choice as a requirement.

**Children.** Children are checklist work on the parent's one branch and one PR, never child branches or PRs. Reuse an existing child that owns a unit. Never duplicate one. Each new child gets minimal parent context, scope, criteria, and verification.

- Create a linked sub-issue only for a slice that can be completed, committed, and closed independently. Dependent steps stay in the parent. Add no administrative subtasks.
- Decompose by user action into at most 5 coherent slices, only down to what can be implemented, tested, and verified alone. A count above 5 means the scope is not one PR, so split it as "One parent, one closing PR" says. A cohesive feature may stay one checklist. Never add a child to fill a category list.
- Each slice leaves the system working with tests green. The first is the thinnest end-to-end path through the supported surface. Name a slice by the behavior it adds. One nameable only by position or layer is mis-cut.
- For repeated variants, the first slice introduces the shared boundary and converts one variant. The rest are local slices behind it.
- Keep a concept's validation and error behavior in its slice. A slice that replaces old structure also migrates callers and deletes obsolete parts. Add nothing for speculative variants.

**One parent, one closing PR.** A parent's scope must be what a single PR can fully deliver, because `dod-guard:complete-pr` finishes only a PR that closes its parent. Never refine a parent whose scope is meant for several PRs, and never plan a partial delivery. Split the scope into separately deliverable issues first.

Every structured PBI assesses four lenses: implementation; wiring and end-to-end usability (proof it is reachable from its intended UI or user-facing surface); refactoring and code quality; and failure and recovery reliability. Attach each lens to the child or parent-level task that owns it, with observable acceptance and verification. Lenses are not child categories. A sub-issue being refined into a PBI gets the same research, sections, and label rules.

**Feature records.** Read `standards/project-workflow.md` and `standards/pbi-format.md` from the plugin root. Never assume the target checkout has it. Keep these as distinct subsections of Implementation notes, with discovery markers as evidence inside them: `requirements`, `clarifications`, `implementation-plan`, `task-list`, `lens-ownership`, `acceptance-evidence`, `planned-acceptance-matrix`. Every refined PBI carries all seven, because step 5 of "Apply labels and verify" stops on each missing one, and its step plans make `dod-guard:complete-pr` sort it as structured. For a small, clear fix, keep each record to one short entry. Open every `requirements` bullet with an id token (`R-1`, `R-2`, and so on) and state in it what the system SHALL or MUST do. Write each acceptance checkbox as one named scenario that cites, after its `AC-n` id, the ids it proves, as in `- [ ] AC-1 (R-1, R-2) Name: WHEN <condition> THEN <outcome>`, with no requirement id outside that group. `handoff-proof.mjs refinement` reports a requirement that no criterion cites and a cited id that is not a requirement. With `--pbi-format` it also reports a requirement that states no SHALL or MUST and a checkbox that is not one named WHEN/THEN scenario.

- `acceptance-evidence` gives each acceptance checkbox id its evidence id. `planned-acceptance-matrix` plans every row before any proof runs.
- The task list names dependencies, marks a task `independent` only if it can be committed and closed separately, keeps order stable, and maps each task to a functional slice or to a parent-level task with `parentLevel: "convergence"`. A task with no sub-issue is never `independent`; the refinement proof reports it.
- `lens-ownership` says where each lens is covered, or why not. An entry stores no head: write no `headSha` or `head`, not even a placeholder, because the post-push proof binds each lens to the pushed head and `handoff-proof.mjs refinement` reports a stored one.
- Evidence ids are unique across every task, lens and row. A new convergence task that covers an existing lens takes over that `lens-ownership` entry; never list a lens twice.

**Acceptance rows.** Write each row so that fresh evidence can pass or fail it.

- The planned matrix needs a row for each of five paths: `identity/authorization`, `interactive-control`, `browser/e2e`, `data/error`, `recovery`. `handoff-proof.mjs refinement` reports `missing acceptance row for <path>` for each path with no row. One row covers one path, so a row that names several paths covers only one of them. Write each `path` exactly as spelled here, because a review lens's own rows must name its paths exactly. A path that does not apply to the work still gets its row, with status `inapplicable` and a `reason`.
- A probabilistic target (a rate, a drop chance, a share) is asserted analytically on the parameter that sets it. A test that samples asserts a band around the expected value that is at least 4 standard errors wide on each side, never the target itself. State the expected value and the standard error in the row. A floor of 0.90 on 400 samples with mean 0.923 and standard error 0.013 fails correct code at 0.895.
- A Godot project (`project.godot` at the checkout root) gets only rows that run headless: scripted input through scene handlers or `Input.ParseInputEvent`, plus state assertions such as visibility, mouse mode, loaded meshes or materials, and file outputs. A visual-quality judgement is an owner note in Implementation notes, never a gating row. Write that note in the owner's own words, and say in it what a player should see and from where. A state assertion can show that a change is wired in, but it cannot show how something looks, so never write a row that offers a loaded material, a mesh's size or a shader value as proof of a look. `handoff-proof.mjs refinement` reports a planned row whose `proof` or `expected` text asks for a window, screenshot, movie capture, or manual run.
- A row never waits for a pull request, because `dod-guard:next-ticket` proves every row before any pull request exists. A check that only the pull request's own CI can run (its CI run, its required checks at the exact head, a `full=true` dispatch on the branch) is neither a row nor a criterion. List it as one `Pending exact-head CI: <check>` line under Verification, outside the matrix. `dod-guard:submit-draft-pr` carries that line into the PR body and reads its run at the head before review. `handoff-proof.mjs refinement` reports a planned row whose `proof`, `expected` or `evidence` text names such a check.
- A criterion that excepts accepted residuals (findings another open issue takes over, as `standards/project-workflow.md` defines them) says so in its own text and gets `"acceptsResiduals": true` on its planned row. Record why in `clarifications`. Never list the findings in the criterion: the implementing session names their issues in the row's `deferredTo`.

**Re-refinement.** Compare existing discovery notes to current code, tests, sources, and decisions. Reuse current evidence, repeat only stale or newly triggered phases, and update summaries in place, and replace the prior priority and effort rationale rather than appending. Create no duplicate sub-issues or scale labels.

**Created issues.** Every issue this skill creates, a child or a split issue, has a target Status: `Todo` for a linked child, as step 4 of "Apply labels and verify" expects, and `Backlog` for a split issue. Add it to the Project by the add-item rules under "Write plan" in `standards/github-request-discipline.md`, where an item that already exists counts as success. Read its Status, and when it differs from the target, set the target with `project-status.mjs` as step 6 of "Apply labels and verify" does, passing that Status's option and the item id. Then read it back with `node <plugin-root>/skills/complete-pr/scripts/ticket-preconditions.mjs --repository=<owner/name> --issue=<n> --expect-status=<target>`. Exit 1 or 2 stops the refinement before the parent's Status change: report the issue, the failed check and its detail, and never report that issue as a Project item.

## Effort 13 and splitting

`Effort 13 - Epic` blocks the move to Todo. Keep the issue in Backlog and split it into independently deliverable linked issues (or explicitly linked replacements), each researched and estimated separately. Dependent subtasks do not clear the block. The original may reach Todo only if its remaining scope is independently deliverable and evidence supports a lower effort label.

Each replacement delivery root records the issues it replaces in one `supersedes` record under its Implementation notes (format in `standards/project-workflow.md`).

- An original that still owns delivery scope stays open. `dod-guard:complete-pr` closes it as `completed` once the delivery of every replacement naming it is verified, so an original split into several replacements closes when the last one lands.
- An original that is a pure hierarchy record (no linked PR, no unchecked criterion outside its sub-issues, every sub-issue settled or named by a replacement root's `supersedes`) closes now as `not_planned`, with an evidence comment. Run these in order, building the snapshot after the replacement roots carry their records:
  1. `node <plugin-root>/skills/complete-pr/scripts/closure.mjs snapshot --repository=<owner/name> --output=<file>`
  2. `node <plugin-root>/skills/complete-pr/scripts/closure.mjs plan --snapshot=<file> --hierarchy=<issue>`
  3. `node <plugin-root>/skills/complete-pr/scripts/closure.mjs apply --snapshot=<file> --hierarchy=<issue>`

If the snapshot exits non-zero, stop and report. Never plan or apply from an older file. If the plan shows any hold, report each hold with its reasons and do not run apply. Apply also closes every other issue the same plan admits, not only the hierarchy issue. Never close by hand.

## Write the step plans

Write one comment per task on the parent, headed `## Step plan: <task-id>`, with the id from the `task-list` record (`task-1` when there is no task list) and nothing after the id on that line, or no reader takes the comment as a plan. Write them on this thread at the standard tier, because `dod-guard:next-ticket` runs cheap and plans nothing.

Per step, give the file, the edit (symbol and intent), the test to add or change (name and assertion), the validation command, and the expected result. Also give the plan `File: <path>` lines, one per file the plan creates or changes, including every test, fixture, and caller of a changed contract, and one `Proxy check: <regex> in <path>` line per search for code the edits can affect, such as the callers of a changed symbol. The regex is a JavaScript regular expression matched per file with the multiline flag, and the path is a file or directory relative to the checkout. The refinement proof reports any hit of a proxy check that no `File:` line of the same plan names, so add the hit's file to the plan or narrow the check. Write a path that holds a space in double quotes or backticks, as in `File: "my tools/a.mjs"` and `Proxy check: alpha in "my tools"`. A path with no quotes ends at its first space, and only a note that starts with `(` may follow it, as in `File: docs/a.md (new)`; the refinement proof refuses any other text after such a path, such as `File: docs/old name.md` or `File: a.md and b.md`, and a quote with no closing mark, and shows the line. A note after a quoted path needs no parentheses. Each file still needs its own `File:` line. Start each `File:` and `Proxy check:` line at the beginning of its line, with no bullet or number: a bulleted one is not read as a plan line. Use fenced code blocks only, never indented ones, and give at most 5 steps per comment. A plan fits 6000 characters: give code only as a signature, an assertion, or a short change of a few lines, and never copy in a whole file, a long body, or a script. When a step must write a whole file or a long text, list what that text must contain as rules and give the task `Tier: standard`, so a standard model writes it. Save each plan and run `node <plugin-root>/lib/github-text-check.mjs --kind=stepPlan --file=<path>` before posting; on exit 1 write it again shorter. If a task needs more, split it in the `task-list` so each part has its own id and its own comment. A split part with no sub-issue is a parent-level task with `parentLevel: "convergence"`. The plan carries every design decision, so a cheap model chooses nothing. A control run is a proof an acceptance criterion depends on, such as a baseline or a negative control that must fail or differ before the change. Write each one as its own step with its own command and expected result, never folded into another step's validation.

**Tier line.** Give the plan of a task that restructures or splits code to clear scanner findings (extracting a helper, splitting a file or function, moving a symbol, or redesigning a signature so that a finding goes away) one plain line, `Tier: standard`, outside any fenced block and beside the `File:` lines. Give the same line to a task whose step writes a whole file or a long text from rules, as "Write the step plans" says. Write no `Tier:` line in any other plan, and no other value. `dod-guard:next-ticket` reads that exact line and implements the task on `dod-guard:stage-standard`; a plan without it runs on the cheap tier. A task that carries the cleanup recorded by the Repository gate preflight is the usual cause. The refinement proof does not read the line.

**Commit line.** Give every plan one plain line, `Commit: <subject>`, outside any fenced block and beside the `File:` lines. The subject is a commit subject of at most 72 characters in the repository's own style that names the task's outcome and the issue, such as `refactor: move tile loading out of Core (#476)`. The worker that runs a plan never commits: the thread that dispatched it commits the plan's `File:` paths under this subject. So a plan has no commit, staging, or push step, and no step whose validation needs a committed head, a clean tree, or the pushed branch, such as the PR gate that diffs a base against HEAD or a CI run dispatched on the branch. Record the PR gate command in Implementation notes, where `next-ticket` runs it on the committed head. Record a CI run of the pull request or the branch as a `Pending exact-head CI` line under Verification, outside the acceptance matrix. The refinement proof reports a plan with no `Commit:` line, and a `git add`, `git commit`, or `git push` inside a fenced block.

**Base line.** A new plan for a task whose issue branch already holds commits either builds on them or replaces them. When it builds on them, give it one plain line that starts `Base:` and names the branch's newest commit SHA, such as ``Base: branch `codex/498-shelf-level` at its newest commit `d4e41cc8`. Edit on top of it; rewrite no commit.`` When it replaces the branch's design, its `Base:` line, if any, names no commit of the branch. On resume, `dod-guard:next-ticket` restarts the branch from the default branch when a plan posted after the branch's newest commit replaces an earlier plan for a task whose `Commit:` subject a branch commit carries, unless that plan's `Base:` line names the newest commit. The refinement proof does not read the line.

**Plan completeness.** Search the checkout at the plan's base SHA, and give every hit its own `File:` line.

- A step that changes a signature or adds an interface member lists every caller and implementer, production and test, because every step must build clean. Add a `Proxy check:` line for the changed symbol.
- A step that changes or reads a group, signal, or public member lists every reader of it. A step that adds a collider lists every consumer that walks that node's collision shapes, such as footprint builders, raycasts, and overlap queries.
- A step that moves a file, by git mv, a script or a loop, needs a File line for each side: the old path
  and the new path, and a moved folder by its files. The build refuses a changed path no File line names
  and counts both sides of a rename. The refinement proof reports a literal git mv in a shell fence whose
  old or new path has no File line. It reads a quoted path with a space, as in `git mv "docs/old name.md" docs/new.md`, so give that
  side a quoted File line. It cannot read a move a script or loop makes, one after a cd in the same
  fence, or one whose path holds a variable, a wildcard, or a space escaped with a backslash, so check
  those sides yourself.
- A step that adds a service names its DI key and the file that registers it.
- Every new test case gets exact assertions, and every step states which tests fail before it and which pass after it.
- A test value shaped like a secret (a token, a password, a credential inside a URL) is built from parts in the plan, such as `["not", "a", "real", "token"].join("-")`, so a secret scanner does not flag the commit.
- The plan settles what a cheap model would otherwise guess: field or property, and the repository's naming rules.
- When the issue has blockers, read their merged code and check every plan target against it. Never plan against a blocker's issue text, or against a symbol that exists only in an open blocker.
- A validation that searches or reads files names the Grep, Glob, or Read tool with its pattern, path, and expected result, because `agents/stage-cheap.md` forbids `grep`, `cat`, `head`, `tail`, `sed`, `find`, `ls`, and `rg` in a shell. A plan that pipes through them makes the worker rewrite the check.

Before posting, check every target the plan names with Grep or Glob in the checkout: each file path exists or is marked as created by that step, each test file sits beside the code it covers, and each symbol is found in the file named. Correct a plan whose target is missing or misplaced, and list the targets checked in the final report.

**Signature dry run.** Before posting, scan the code each plan fixes with the repository's own gate scanner, so a plan its PR gate would block never reaches `next-ticket`. A plan that introduced an 8-parameter method once stopped `next-ticket` twice with `step-plan-missing`.

- Write scratch files outside the checkout, one per source file the plan creates or changes, under the same extension. Put each new or changed function, method, and constructor header in it with an empty body, parameter lists copied exactly as the plan states them. Wrap the members of a C# or Java file in their class. Put code the plan gives in the file as written.
- Find the scanner as the preflight found the gate: `quality-scan.mjs` sits beside `quality-pr-gate.mjs`. In a repository that does not hold it, take it from the installed quality-guard plugin as `review-pr` does, from the client's plugin list, and never guess a cache path. Run `node <scanner-dir>/quality-scan.mjs <scratch-dir> --root=<scratch-dir> --format=json --rules=<rules>`.
- Rules: `param-count,flag-parameter,output-parameter,unnamed-tuple,line-length` for headers alone; add `function-length,complexity,nesting-depth,else-branch` when the plan gives a body. `dead-export`, `test-only-export`, and `duplicate-block` need the whole project, so a scratch file cannot judge them and the PR gate keeps them.
- Read the `violations` array of the JSON. The scanner exits 0 even with findings, so the exit status proves nothing.
- The block level is the target's own: the `--block-on` its gate step in the CI workflow passes (`medium` when it passes none) and each `--rule-block-on` floor. When dod-guard is the target, that is its own `--block-on=high`; for any other target it is that target's level, not dod-guard's. A violation at or above it is a plan defect. Change the design in the plan (a parameter object, state held by the type, a split into helpers) and rescan until none remains. The gate identifies a finding by its rule plus function name, so keep the name of a function that already has a finding.
- Record the command, rules, level, and result in Implementation notes. When the scanner cannot run, record the reason and the command that would run it, and continue; never enable or install a plugin for it.

Post as the authenticated user. Write a plan for every task lacking a comment that the step-plan rule in `standards/project-workflow.md` accepts. A task that next-ticket's stop names as stale counts as lacking one. On re-refinement, replace a changed task's comment only, by posting a new comment (the newest accepted one wins). Never edit another user's comment. Read every comment back with its author before the Status changes, or before you report when Status stays. If a comment is missing or its author is not the authenticated user, repost that task's comment only. After two reposts that still read back wrong, stop before the Status change and report.

## Apply labels and verify

1. Read the current labels. Add the chosen ones through the GitHub MCP issue update, else `gh issue edit {issue-number} --repo {owner}/{repo}` with repeated `--add-label` and `--remove-label`.
2. In the same edit, remove every other priority or effort label, including stale `Prio <number>` and `Effort <number>` variants. Keep unrelated labels. Remove an obsolete standard label only when research shows it no longer applies.
3. Read back the body, labels, linked sub-issues, step-plan comments, and Project status. Confirm the sections, evidence, a step-plan comment per task, linked sub-issues, Status unchanged (`Backlog` for a Backlog parent, `Todo` for a Todo parent), exactly one label per scale plus a standard label, and effort below 13. An unknown priority must explain the missing evidence.
4. For a structured PBI also confirm that the seven records are coherent, each linked child matches one independently deliverable slice and is actionable and Todo, and each lens has an owner.
5. Save the readback body as a UTF-8 file and run `node <plugin-root>/skills/next-ticket/scripts/handoff-proof.mjs refinement --body-file=<path> [--children=<path>] --plans=<path> --root=<dir> --pbi-format`, passing `outcome: "verified"`. Save the newest accepted step plan comment of each task, each starting with its `## Step plan: <task-id>` heading, to one UTF-8 file for `--plans`, and pass the target checkout for `--root`. Exit 1 lists each proxy hit that no `File:` line names, a proxy check that searched no file, a malformed or invalid proxy check, a plan with no `File:` line, a plan over 6000 characters, a task id that appears twice, a task of the `task-list` record (`task-1` when there is none) that has no plan in the file, a `## Step plan:` heading with words after the task id (quoted in the report, because no reader takes it as a heading), a planned row that only a pull request's CI can pass, a Godot-project planned row that asks for a window, screenshot, movie capture, or manual run, a requirement that states no SHALL or MUST, and an acceptance checkbox that is not one named WHEN/THEN scenario; correct the plan by posting a new comment, or the row, requirement, or checkbox in the body, and rerun. Write and read back the step plan comments before this step, because the proof needs them. With children, `--children` is a JSON array of slice id and evidence per child. Exit 0 is ok, 1 is an actionable remainder, 2 is a missing or invalid record or argument (including a file that is neither UTF-8 nor UTF-16 with a BOM). On exit 1 or 2, correct the records and rerun. Stop on any actionable remainder.
6. Move to Todo only on exit 0 with outcome `verified`, using `node <plugin-root>/skills/complete-pr/scripts/project-status.mjs <owner> <project-number> <status-field-node-id> <todo-option-id> Todo <item-id>`; `Todo` is the Status to set and the readback target (see that script's `--help`). A parent already in `Todo` skips the move. Read back the final Project status: it must read `Todo`. Otherwise report the partial state and never claim readiness.

If an edit fails or a readback taken before the status change disagrees, stop before the status change, report the actual partial state, and never claim readiness.

Final report: PBI, priority, effort, standard labels, linked or replacement issues, refine requests cleared and written, and unresolved decisions. Then stop before implementation. Regression checks use [the refinement fixtures](fixtures.md).
