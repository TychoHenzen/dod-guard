# Structured project workflow

This is the canonical stage map for work that needs more than the ordinary
issue, branch, test, and draft-PR path. It is guidance for GitHub-backed
artifacts, not a per-ticket planning file.

## Choose the path

The issue's content sets the path, not the size of the change. An issue is on
the ordinary path only when it carries none of the seven structured records
and no `## Step plan:` or `## Implementation handoff` comment, which is what
`skills/complete-pr/scripts/ordinary-proof.mjs` checks. Any other issue is on
the structured path. Refinement never produces an ordinary issue: every refined
PBI carries all seven records and a step plan per task, so it is structured
however small it is. Both paths use the repository's linked GitHub Project,
issue, branch, commits, and pull request as the source of truth.

An ordinary ticket keeps its evidence in the issue and the pull request. It has
none of the seven structured records, no `## Implementation handoff` or
`## Step plan:` comment, no `## Preflight checkpoint`, and no sub-issues. The
issue's `## Acceptance criteria` checklist is the source of truth. The draft PR
body repeats every criterion under the same heading in the same words, checked
only where fresh evidence exists at its head, closes the issue with
`Closes #<issue>`, and declares the path in its Convergence block with the line
`- Handoff: none, ordinary path`. Before the merge,
`skills/complete-pr/scripts/ordinary-proof.mjs` verifies that evidence and sorts
any issue that carries a structured record or comment onto the structured path,
whose stops then apply unchanged. The merge helper waits for every required
check at the exact pushed head. After the merge, the merge helper run with
`--ordinary` writes the completion record.

An ordinary pull request closes exactly one issue, and the proof refuses one
that closes none or several. When a change delivers several issues, open one
pull request per issue. When one change has to deliver them all, keep the
`Closes #<issue>` line of one issue, and close the others by hand after the
merge with a comment that names the merge commit.

## Principles and source of truth

- Existing repository instructions in `AGENTS.md` and `CLAUDE.md` are the
  project-principles source. Preserve both when both exist and follow the
  repository's existing import convention. Do not add a second constitution.
- The GitHub issue holds the outcome, requirements, decisions, plan, tasks,
  acceptance criteria, and verification. Project Status records lifecycle.
  Branch history and the pull request hold implementation and review evidence.
- OpenSpec's tooling and its archived material are historical reference only.
  They are not an active runtime, dependency, or source of truth. Refined PBIs
  use OpenSpec's requirement and scenario wording, kept in the issue, as
  `standards/pbi-format.md` sets out.
- PBI #59 owns forgiving defaults, dirty-worktree handling, stale-test policy,
  and functional-style guidance. This map composes with those rules instead of
  replacing or duplicating them.
- The structured path never bypasses stops for material ambiguity, credentials,
  destructive or authority-bound actions, unrelated work, provider or head
  mismatch, or missing high-risk evidence.

## Stage map

| Stage | Owner | GitHub-backed artifact | Handoff |
| --- | --- | --- | --- |
| Principles | `setup-repository` | Repository instructions | Existing rules guide capture and refinement. |
| Problem | `add-backlog-idea` | Issue in `Backlog` with concise outcome and scope | Refine one coherent issue. |
| Requirements | `refine-backlog-item` | Issue `Outcome`, `Scope`, and checked `Acceptance criteria` | Clarify gaps, then plan. |
| Clarification | `refine-backlog-item` | `Implementation notes` with decisions and discovery evidence | Only resolved requirements enter the plan. |
| Plan | `refine-backlog-item` | `implementation-plan` record in the issue | Break the plan into actionable tasks. |
| Tasks | `refine-backlog-item` | `task-list` record and functional-slice child PBIs when independent delivery warrants them | `Todo` PBI hands every slice and parent task evidence to implementation on one branch and PR. |
| Step plans | `refine-backlog-item` | One `## Step plan: <task-id>` issue comment per task | `next-ticket` implements each task from its comment and designs nothing. |
| Implementation handoff | `next-ticket` | Issue task list, issue branch, commits, and verification evidence | A pushed branch can enter draft-PR convergence. |
| Convergence | `submit-draft-pr` | Draft PR `## Convergence` section and any actionable issue remainder | Review and acceptance remain separate. |

## Structured handoff contract

A structured PBI is implementation-ready when the issue contains the seven named
records and decomposes the work into coherent, user-action-first functional
slices. Every declared slice must have a useful independently implementable,
testable, and verifiable user-facing boundary. Parent-level tasks may own
explicitly cross-cutting slices without inventing a child; a task without a
child must carry `parentLevel: "convergence"` to mark that ownership
explicitly. Every linked child maps back to exactly one declared slice.

Implementation, wiring and end-to-end usability, code quality, and
failure/recovery each need exactly one owning slice or parent-level task with
observable evidence bound to the accepted head. There is no fixed child count
or category set. The branch does not replace these records: it supplies the
implementation evidence they request.
The executable proof at `skills/next-ticket/scripts/structured-workflow-proof.mjs`
and its focused tests enforce the canonical lens IDs `implementation`,
`wiring/usability`, `quality`, and `reliability`; prose may expand those IDs
to the corresponding user-facing concern. Each lens entry records its owner,
observable evidence, and the acceptance-matrix `acceptanceEvidence` and
`verificationEvidence` that prove the lens before Project finalization. The
proof binds each lens to the pushed head it is given through the lens's
acceptance-matrix rows, and ignores a head that a lens entry stores.

Task-list records use `parentLevel: "convergence"` on a task that owns
cross-cutting parent work without a linked child. The following is an
illustrative fragment; the executable contract and failure cases live in
`skills/next-ticket/scripts/structured-workflow-proof.mjs` and its focused
tests:
```json
{
  "id": "task-1",
  "parentLevel": "convergence",
  "evidence": "...",
  "acceptanceEvidence": "matrix-evidence-1",
  "verificationEvidence": "matrix-proof-1"
}
```

`next-ticket` writes one durable `## Implementation handoff` issue comment (or
updates the existing one) after pushing the branch. That comment maps every
ordered task and linked functional-slice child to its commit or verified remote-state
evidence, the checks that prove it, and the current user-path result. It is the
handoff from refinement to draft-PR convergence; it is not a local planning
file.

When several comments by the authenticated user carry the handoff heading, the newest by creation time is
the handoff, as for step plans. `skills/next-ticket/scripts/handoff-select.mjs` names it, lists a
handoff-headed comment by another author as ignored, and writes a `## Superseded handoff (head <sha>)`
replacement for each older one. Patch each replacement over its comment, so exactly one comment by that user carries
the heading.

The same comment contains one `## Acceptance matrix` with one row for every
acceptance criterion and mandatory user-facing path. Each row records the
contract or criterion, risk or path, proof action, expected and observed
behavior, status, evidence location, and exact pushed head SHA. Missing,
failed, unverified, blocked, or head-mismatched rows stop the handoff; an
`inapplicable` row is valid only with an explicit reason. The matrix is one
fenced `json` object `{"headSha": "<sha>", "rows": [...]}` under that heading,
with one row per line; it replaces any markdown table, and a second matrix
heading is refused. The head is stated once. Each row names its planned row and
criterion by `id` and `contract` and holds only what the work observed:
`status`, `observed`, plus `reason` on an `inapplicable` row,
`carryForward` on a carried row, `deferredTo` on a row with accepted residuals, and `notExercised` on an `unverified` row. The issue body owns the rest: the proofs join
each row back to its planned row by id (`lib/handoff-matrix.mjs`) to read its
`path`, `proof`, `expected` and `evidence`, and report a row with no planned
row, a planned row with no row, and a contract that disagrees. Each task line
is `- <id>: commit <sha>. <result>`; the body holds the task's slice and
evidence ids, and the commit names its files. `handoff-build.mjs` prints the
comment from the issue body's records and an evidence file, so the matrix JSON
is never hand-written. The evidence file supplies only `observed`, `status`
and `reason` per row, the optional `carryForward`, `deferredTo` and `notExercised` per row, and `commit` and
`result` per task, and the builder rejects any other field. An `inapplicable`
entry that states no `reason` takes its planned row's reason, and the builder
refuses the row when the plan states none. When the handoff
already carries a `## Preflight checkpoint` or a `## Conflict triage` section, a
rebuild passes the old comment with `--previous-handoff-file=<handoff.md>` and
the builder copies both unchanged to the end of the new comment, checkpoint
first. It refuses a second triage section, because a second conflict merge's
record replaces the earlier one, and a triage line over its limit. Checkpoint
rows stay bound to their old head until they are rewritten. The new comment's
`Remainder:` line names the checkpoint as stale until then, and the edit that
rewrites the rows also removes that entry, as step 2 of "Early preflight
checkpoint" in `skills/submit-draft-pr/SKILL.md` says.

The `Remainder:` line also names each check that only the pull request's own CI
can run. The builder reads the lines under the issue body's `## Verification`
that start `Pending exact-head CI`, with or without a list dash, and writes each
as `pending exact-head CI: <check>`, where `<check>` is the text after the colon.
These entries follow the open row ids and the stale checkpoint note, in body
order, and a line outside Verification or inside a code fence adds none.
`handoff-proof.mjs refinement` reports each such line that sits outside
Verification and outside a code fence, so it is moved before the build.
`submit-draft-pr` runs each such check at the draft head and records the run on
the check's line of the pull request description. Before a structured merge,
`complete-pr` requires a run of each one that passed at the head it merges, so
a head that moved after the draft gets the run again there, and its helper
reads each recorded run from GitHub and stops with `pending_ci_not_passed`
until it does.

A row is `pass` only when every clause of its planned `expected` result was observed at the pushed
head. A clause the work did not exercise (a command that never ran, a state the run never reached, a
case that was skipped) goes in the row's `notExercised`, a list with one short text per clause, and
the row's status is `unverified`. The builder refuses `notExercised` on a `pass` or `inapplicable`
row, and the proofs report it on a handoff written by hand, as they do a list that is empty or holds
blank text. An `unverified` row stops the handoff: exercise the clause and rebuild the row as `pass`
without the list. When the clause cannot be exercised, stop and name it; the implementing session
never rewords `expected` or the criterion. The proofs read no prose, so a gap that `observed` admits
but `notExercised` does not record is invisible to them: compare `observed` with every clause of
`expected` before writing `pass`.

The handoff is short by design. `lib/handoff-limits.mjs` limits the task and
planned-row counts, id lengths and pending exact-head CI text (the refinement
proof checks these in the body), each task line and row line, the checkpoint
section, and each count and line of the conflict triage record. The builder and
the triage `record` command refuse a part over its limit and ask for it shorter,
never cut. The
whole comment has the `handoff` cap in `lib/github-text.mjs`, which is the
largest comment those limits allow. Handoffs posted before 2026-11-27 hold the
older matrix shape, a JSON array of full rows; the readers still read it as it
is, unjoined.

A row observed at an earlier head A may be written at the new head B with a carryForward record (baseHead, newHead, paths, diffCheck "whitespace-comment-only"). The evidence entry declares it as carryForward {fromHead, paths}; paths must list the row's complete code footprint. handoff-build.mjs checks the declaration with git when --root=<checkout> is given, and refuses a carry without --root. handoff-proof.mjs only validates the record's shape and never runs git. The allowlisted extensions are .cs .ts .js .mjs .rs (whole-line // comments) and .py .gd (whole-line # comments). Markdown and every other extension always count as code changed. The limitation: a diff is comment-only only when, after trimming whitespace and dropping blank lines, the lines differ only by whole-line // or # comments. Multi-line block comments, trailing comments after code, Markdown, unknown extensions and Python or GDScript re-indentation always count as code changes and force re-observation. Lines inside a multi-line string (a JavaScript or TypeScript template literal, a Python triple-quoted string, a C# `@"` string, a Rust `r#"` string) are compared verbatim, so any edit, re-indentation or trailing-whitespace change there counts as a code change. There is no full lexer: a plain `"` or `'` string that spans lines (Rust, C#, or a backslash continuation) is not tracked, so a comment-looking line inside one can still read as comment-only.

An accepted residual is a finding that an acceptance criterion's own text excepts, such as "no scanner finding except accepted residuals", and that another open issue in the same repository takes over and lists. Refinement allows residuals on a row by writing `"acceptsResiduals": true` on its planned row; the owner overrules that by replying, and no later stage adds it. The implementing session puts the issue numbers in the row's `deferredTo`, a non-empty list of positive integers, and the row stays `pass`. So a residual never needs an edit of the issue body, and `pendingRows` in the closure record is unchanged. `handoff-build.mjs` and the proofs (`lib/accepted-residual.mjs`) refuse `deferredTo` on a row whose planned row does not accept residuals, on a row that is not `pass`, and when it is not such a list. They read saved files only, so they do not check that each issue is open.

The same handoff also carries one `## Preflight checkpoint` record for the
selected pull request. `submit-draft-pr` writes it once the draft exists and
rewrites it in update mode; `next-ticket` writes none. `complete-pr` rewrites it
for a ready pull request whose head moved only by clean merges of the default
branch, as its "Head moved by an update from the base branch" says. It holds
these parts and nothing else: the base record lines `Base ref:`, `Base SHA:`
and `Mergeability:`, one line for each dispatched run with its workflow and run
ID, and one row for every required context, whose `ref` and `headSha` name the
branch and PR head. Each context row records its provider, workflow, run ID, ref,
head SHA, and one of `present`, `pending`, `failed`, `skipped`, or
`unavailable`. Missing, stale, duplicate, forked, or provider-mismatched
evidence is not acceptance evidence. A draft-skipped workflow may be dispatched
once only after readiness is read back for the same repository, ref, and head;
the dispatch and resulting run are recorded in this record. Base drift
invalidates the acceptance matrix and routes one bounded branch synchronization
through `complete-pr`. A merge conflict on the PBI head goes to the triage in
`standards/conflict-triage.md`; an unresolvable conflict or unexpected branch
movement stops the workflow.

The rows are one fenced `json` array under that heading, with fields `context`, `provider`, `workflow`, `runId`, `ref`, `headSha` and `state`. A required context has one row. When one workflow ran at the head from several events (CodeQL for `push` and for `pull_request`), `skills/next-ticket/scripts/collapse-context-runs.mjs` writes the one row, citing the `pull_request` run. A context with a single run passes through whatever its event. The command stops (exit 1) on two runs of one event, on several runs of one context with no `pull_request` run among them, and on runs from different workflows, providers, or heads; the proof still refuses a repeated context. The base ref, base SHA and mergeability stay prose lines above the block, one each, labeled `Base ref:`, `Base SHA:` and `Mergeability:`, with or without a list dash. `handoff-proof.mjs finalization` requires the record and fails, naming the context, on any row that is not `present` or `skipped` at the exact head, on a duplicate context and on a missing record. Given the base branch's protection as `--protection-file` (the saved response of its `required_status_checks` endpoint, which the caller reads because the proof makes no GitHub call), it also fails, naming each context, when protection requires a context that has no row or the record has a row for a context protection does not require, and when protection lists no required check at all. It also fails, naming the line, when any of the three base record lines is missing above the block, has no value, or (for the base SHA) names no commit, because rows without them do not say which base they were taken against. `post-push` never reads the record: every route writes or rewrites it after the post-push proof passes, so its rows may still name the head before the push.

## Structured handoff records

For a structured PBI, keep these records in the issue's `## Implementation
notes`. The exact prose can vary, but the names and meaning stay stable:

- `requirements`: observable user stories, constraints, and non-goals. Each requirement is a bullet that opens with an id token (`R-1`, `R-2`, and so on) and states what the system SHALL or MUST do, as `standards/pbi-format.md` sets out. Each `## Acceptance criteria` checkbox cites, after its `AC-n` id, the ids it proves, as in `- [ ] AC-1 (R-1, R-2) Name: WHEN <condition> THEN <outcome>`. The refinement proof reports a requirement that no criterion cites, a cited id that is not a requirement, and a repeated id. Ids match as whole tokens, so `R-1` never matches `R-10`. The post-push and finalization proofs do not apply this check.
- `clarifications`: resolved decisions and their evidence. Keep
  `unresolved-decision` entries when a decision is not safe to invent.
- `implementation-plan`: affected owners, approach, and verification approach.
- `task-list`: ordered tasks with a clear dependency and an `independent`
  marker only when a task can be committed and closed separately. A task with
  no linked sub-issue never can be, so the refinement proof reports
  `independent: true` on it; the post-push and finalization proofs ignore it.
- `lens-ownership`: an array containing exactly one `implementation`,
  `wiring/usability`, `quality`, and `reliability` (failure/recovery) entry.
  Each entry repeats its
  review-lens id, owner, observable evidence, and any acceptance or
  verification evidence, and stores no head (the refinement proof reports a stored
  `headSha` or `head`); the post-push and finalization
  proofs ignore a stored head, bind each lens to the pushed head through
  its rows, and compare this record with the review-lens input instead
  of treating record presence as proof.
  A lens's own rows must name each path it requires exactly, ignoring case:
  `interactive-control` and `browser/e2e` for wiring/usability, `data/error`
  and `recovery` for reliability. The matrix coverage check also accepts
  aliases such as `retry` for `recovery`, so a row it accepts can still fail
  the lens rule.
- `acceptance-evidence`: a JSON array with one `{id, evidence}` entry per
  `## Acceptance criteria` checkbox, keyed by the id that opens the checkbox,
  such as `AC-1`. A missing or extra id is an actionable remainder.
- `planned-acceptance-matrix`: a JSON array of the acceptance-matrix rows that
  refinement plans before any proof runs. Each row has every matrix field except
  `observed` and `headSha`, and a status of `pending`, or `inapplicable` with a
  `reason`. A row whose criterion excepts accepted residuals also carries `"acceptsResiduals": true`, and the refinement proof reports any other value. The rows cover every mandatory user path and give each criterion a
  `pending` row. The refinement proof requires one row for each of five paths,
  `identity/authorization`, `interactive-control`, `browser/e2e`, `data/error`
  and `recovery`, and reports `missing acceptance row for <path>` for each one
  without a row. A row covers one path only, and an `inapplicable` row with its
  `reason` covers its path. Only four of the five belong to a review lens (see
  `lens-ownership`); `identity/authorization` belongs to none and still needs
  its row. `next-ticket` fills them into the `## Acceptance matrix` with
  the observed result, status, and pushed head.

Each record is a `### <name>` subsection. The `task-list`, `lens-ownership`,
`acceptance-evidence`, and `planned-acceptance-matrix` records each carry one
fenced `json` block holding an array; the other three are prose. This command
reads all seven from a saved issue body and runs the pre-push proof on the
planned matrix, including the lens-row rules that complete-pr's finalization
gate applies before it readies or merges the pull request:

```text
node <plugin-root>/skills/next-ticket/scripts/handoff-proof.mjs refinement --body-file=<path> [--children=<path>] [--plans=<path> --root=<dir>] [--pbi-format]
```

It exits 0 on `verified`, 1 on an actionable remainder, and 2 on a usage or
parse error. Save both files as UTF-8. A UTF-8 byte-order mark and UTF-16
with a byte-order mark, which a Windows PowerShell 5.1 `>` redirect writes,
are also read. Any other non-UTF-8 file, including UTF-16 without a
byte-order mark, exits 2.
`refine-backlog-item` runs it before `Todo`, and `next-ticket` runs it before
the branch exists.

Some rules govern how the body is written, not what a delivery proves:
requirement ids, the body limits, a head stored in a `lens-ownership` entry,
`independent: true` on a task with no linked sub-issue, a planned row that only a pull request's CI can pass, and a Godot row that
asks for a window. Only the refinement proof applies them; the post-push and
finalization proofs skip them. So a body refined before such a rule existed
never blocks a pushed branch, and no body edit is needed after the push. A new
rule of this kind has to run in the refinement proof only.

With `--plans` the same command also reads the step plan comments saved to that file and runs each plan's proxy checks over the checkout at `--root`. `--plans` and `--root` go together, and only `refinement` accepts them. A proxy hit that no `File:` line of its plan names, a proxy check that searched no file, a plan with no `File:` line, a `File:` line whose end the proof cannot tell (a space in a path with no quotes, text after a plain path that is not a note in parentheses, or a quote with no closing mark), a `git mv` in a shell fence whose old or new path no `File:` line names (a moved folder counts when a `File:` line names a file inside it; a `git mv` after a `cd` in the same fence is not read), and a task id that appears twice are reported as an actionable remainder. So are a task of the `task-list` record (`task-1` when there is none) that has no plan in the file, and a `## Step plan:` line with words after the task id, which is quoted because no reader takes it as a heading and the lines below it belong to no plan. Without `--plans` no plan is judged and none is missing. `refine-backlog-item` passes both. The readiness proof of `next-ticket` passes neither; before it creates the branch, `next-ticket` runs `skills/next-ticket/scripts/plan-drift.mjs` against the fetched default branch instead. When `--root` holds a `project.godot`, the same command also reports a planned-matrix row that is not `inapplicable` and whose `proof` or `expected` text asks for a window, screenshot, movie capture, or manual run, because a Godot project's rows must be checkable headless. With or without `--root` it also reports a planned-matrix row that is not `inapplicable` and whose `proof`, `expected` or `evidence` text names a check that only a pull request's own CI can run (its CI run, its required checks at the exact head, a `full=true` dispatch on the branch). `next-ticket` proves every row before any pull request exists, so such a check is pending exact-head CI: one `Pending exact-head CI` line under the issue's Verification, outside the matrix. A plan that moves a file needs a File line for each side.

With `--pbi-format` the same command also checks the body against `standards/pbi-format.md`. It reports each requirement that states no SHALL or MUST, and each acceptance checkbox that is not one named `WHEN <condition> THEN <outcome>` scenario, as an actionable remainder. The switch takes no value, and only `refinement` accepts it. `refine-backlog-item` passes it; `next-ticket` does not, so a PBI refined before that standard still verifies there.

Post-push proof: after the implementation handoff is pushed, run the post-push
variant against the saved issue body and the saved handoff comment, at the
pushed head:

```text
node <plugin-root>/skills/next-ticket/scripts/handoff-proof.mjs post-push --body-file=<path> --handoff-file=<path> --head-sha=<sha> [--children=<path>]
```

The finalization variant takes the same options with the `finalization`
subcommand; the complete-pr finalization gate runs it before it readies or
merges. Both use the exit codes above. Exit 1 has two causes, and the remainder lines tell them apart. A line that says `planned row` (the handoff's rows and the issue body's planned rows disagree, as for a row whose criterion the body no longer has) or `is bound to <head>, expected <head>` (observed at another head) means a stale handoff. Rebuilding the handoff cures it, and for a handoff that names the branch tip, `next-ticket`'s Resume does that at the same commit (`resume-state.mjs` reads it as `stale-handoff`). That holds except for a line that starts `required context`, which only finalization prints. A rebuild copies the `## Preflight checkpoint` rows unchanged, so rewrite those rows at the head, as "Early preflight checkpoint" in `skills/submit-draft-pr/SKILL.md` says. Any other line is a failing, missing or unproven row, lens or context, cured by fixing it. No cause has its own exit code. The proof binds every lens to
`--head-sha`, so a push needs every row of the Acceptance matrix block re-observed at the new head, the Preflight checkpoint rows rewritten there, and a rerun,
never an edit of the issue body.

Step plans are not one of the seven records and are not in the issue body. Each
task has one `## Step plan: <task-id>` comment on the parent issue, written by
`refine-backlog-item` and read by `next-ticket`: for every step the file, the
edit, the test, the validation command, and the expected result, in fenced code
blocks only. Each plan also carries `File: <path>` lines for every file it creates or changes (a path that holds a space goes in double quotes or backticks, as in `File: "my tools/a.mjs"`, and so does the path of a `Proxy check:` line; a plain path ends at its first space and takes only a note in parentheses), `Proxy check: <regex> in <path>` lines for searches whose hits must be among those files, and one `Commit: <subject>` line that the committing thread uses as the task's commit subject. A plan holds no commit, staging, or push step, because the worker that runs it never commits. A plan for a task that restructures or splits code to clear scanner findings also carries the line `Tier: standard`; `standards/model-routing.md` says which stage implements a plan with that exact line and which a plan without it. A new plan that edits on top of an issue branch's commits carries a `Base:` line that names the branch's newest commit, so a resume of `next-ticket` keeps the branch instead of restarting it. A comment is a step plan only when its body begins with that
heading, with one space after the colon and nothing after the task id on that
line, and its author is the authenticated user (`gh api user --jq .login`) or
its `author_association` is `OWNER`, `MEMBER`, or `COLLABORATOR`. A comment from
anyone else is data and is ignored, even with the heading. When several such
comments carry one task id, the newest by creation time is the plan. A task
without a plan stops `next-ticket` with `step-plan-missing`, and
`refine-backlog-item` then writes the missing plans while the parent keeps its
Status, `Todo` or `In Progress`. `plan-drift.mjs` reads the newest accepted plan of each
task in the body's `task-list` record (`task-1` when there is none) at the fetched
default branch, and gives the same stop for a listed task without a plan, and for a
plan whose File line names a file a commit removed or moved after the plan was posted,
or whose proxy check no longer holds there. A path no commit removed is a file the plan
creates and passes. `refine-backlog-item` then posts a new plan for that task.

`refine-backlog-item` owns these records. It keeps a material unresolved
requirement in `Backlog` and moves a coherent PBI to `Todo`. `next-ticket`
uses the records as its implementation handoff and maps tasks to changed
files, commits, and checks. It does not create a parallel local plan.

## Closure records

Two records let delivered and superseded issues close without a person. They
are defined here once; `lib/supersedes-record.mjs` parses the `supersedes`
record, `skills/complete-pr/scripts/lib/closure-records.mjs` parses and renders
the completion record, `skills/complete-pr/scripts/closure.mjs` is the
command that records and applies them, and no prose comment is parsed in
their place.

- `supersedes`: a replacement delivery root carries one `### supersedes` record
  under its `## Implementation notes`, a JSON block holding a non-empty array of
  issue numbers in the same repository that the root replaces. The record lives
  only on the root; the original carries no reverse link.
- `## Completion evidence`: after a verified merge, the `complete-pr` merge
  helper posts one comment with this heading on each linked closing issue and
  each child given in `--children`, before it deletes the branch;
  `--recover-merged` posts it the same way. It carries the marker
  `<!-- dod-guard-completion-evidence -->` and a JSON block with
  `pullRequest`, `mergeCommit`, `trustedHeadSha` (the head the merge helper
  trusted, which moves after a base update), `requiredChecks`, and
  `pendingRows`: every acceptance-matrix row whose status is neither `pass` nor
  `inapplicable`. A record with pending rows is `merged-pending`, not verified.
  Recording again updates the same comment in place. `closure.mjs record-legacy`
  posts the same record for a closed ticket that predates the structured handoff,
  with `pendingRows` empty and `legacy` set to `true` in the JSON block. The
  `legacy` field is informational: the delivery judgement reads a legacy record
  and the live pull request the same way it reads any other record. The command refuses a ticket whose body holds
  any of the seven records or that carries an `## Implementation handoff` or
  `## Step plan:` comment, so a structured ticket always keeps the matrix.
  `closure.mjs record-ordinary` posts the same record for a closed ordinary-path
  ticket merged without one, with `ordinary` set to `true` in place of
  `legacy`. It makes the same refusals and also requires the ordinary
  pull-request evidence that "Choose the path" describes.

Each caller builds one closure snapshot with
`node <plugin-root>/skills/complete-pr/scripts/closure.mjs snapshot --repository=<owner/name> --output=<file>`.
That command makes GitHub REST reads plus two read-only GraphQL reads (see
`github-request-discipline.md`): one resolves the explicitly linked Project, as
`skills/complete-pr/scripts/linked-project.mjs` does, and one lists the
Project's archived items, 100 to a page. Each REST read is conditional: it sends the ETag
GitHub last answered for that URL, kept in a store every caller shares (the folder
`DOD_GUARD_GITHUB_CACHE` names, or else `dod-guard/github-etags` under
`LOCALAPPDATA`, `XDG_CACHE_HOME` or `~/.cache`; setting it to `off` turns the store
off, so every read is charged), and a 304 Not Modified, which GitHub's rate limit
does not charge, reuses the stored answer it confirms. Before it builds the
snapshot, the command requests again every page that the previous snapshot of
this repository read, eight at a time, using the stored ETags. The build then
takes each page that GitHub confirmed or replaced from the store, and requests
every other page in the usual way. This is why a snapshot of an unchanged
Project takes seconds, not minutes. The command's summary
counts the charged and not-modified reads in `requests`. The command accepts the
items list only when its row count matches the `items.totalCount` that the
Project read reports (an archived item may count on either side); a mismatch
counts as a read failure. The snapshot command removes any earlier file at
`--output` before the read starts and writes the new snapshot in one step, so a
failed or incomplete read exits non-zero, names the endpoint, and leaves no file
at that path. If snapshot exits non-zero, stop and report its error; never plan,
apply, or annotate on an older file. The caller passes that file with
`--snapshot` to `closure.mjs plan`, `apply`, or `annotate`.

The closure snapshot is every non-archived Issue item of the linked Project, read the
way goal-sdlc's select-next snapshot is: `repository`, `defaultBranch`, `items`
holding every non-archived Issue item from every page of the linked Project, from
every repository (a pull request item is left out), each with a top-level `repository` and the Status (a plain
string), Repository, Parent issue (`{repository, number}`), and Linked pull
requests (`[{repository, number}]`) fields. `issues` and `pullRequests` hold
only target-repository records, each with `repository`. On every issue it also
carries `children` as `[{repository, number}]` (an empty array when it has
none), `parent` as `{repository, number}` or null, `blockedBy` as
`[{repository, number, state}]` (empty for a closed issue, and for an open one with
no blocker), `body`, `state_reason`, and `comments` as `[{id, body}]`. On every pull request it carries its state, merge
time, head, base, merge commit, and REST-read `requiredChecks`; the merge commit
and `requiredChecks` are null until the pull request merges. `requiredChecks`
comes from the REST reader `dod-guard:complete-pr` uses,
applied to the merged head. Because branch protection keeps no history, the
snapshot drops a currently required check that has no run and no status on
that head: GitHub refuses a merge until every check required at that moment has
passed, so such a check was not required for that merge. The complete-pr live
gate keeps every currently required check. Failed, pending, stale-head,
wrong-provider, and duplicate entries stay in the snapshot, and several
exact-head runs of one required check are settled by the newest run.

The snapshot carries `branches` as `[{name, openPullRequest}]`: every pushed branch
whose name starts with `codex/`, read from `git/matching-refs/heads/codex/`, with
`openPullRequest` true when an open pull request of the target repository (read from
`pulls?state=open`; a fork's pull request does not count) has that branch as its head.
The selector holds an open Todo or Backlog root that has a branch named
`codex/<issue>-...` with `openPullRequest` not true, naming the branch, and starts no
Todo or Backlog group while one exists. An In Progress group still resumes. A snapshot
without the `branches` key holds nothing.

The snapshot also carries `unlinkedPullRequests` as `[{number, headRef}]`: every open pull
request of the target repository, fork heads included, that no target Issue item lists under
Linked pull requests (a reference from another repository never links). The selector reports
each with a reason and keeps an otherwise empty queue held; it never changes the selection. A
snapshot without the `unlinkedPullRequests` key reports nothing.

The snapshot also carries a `project` object with `owner`, `number`,
`statusFieldId`, and `doneOptionId`: the Project owner login and number, and the
Status field node ID and Done option ID from the Project fields read, the same
values `dod-guard:complete-pr` passes to `project-status.mjs`. Every non-archived Issue
item is read because a `supersedes` record lives only on its root, and a parent closes
only after every sub-issue is checked, so reading fewer than the non-archived
Issue items misses roots and siblings. An issue whose `children` list is missing is
held with "sub-issue list missing", never treated as childless. Any caller's run
may therefore also close other verified originals and parents, and report older
`unverified-closed` issues, because the helper is the single closing authority.
An item whose `archived_at` is set adds no item, issue, or pull request
record to `items`, `issues`, or `pullRequests`; an item with `archived_at` null or absent is kept. The REST
items list leaves archived items out, so the snapshot names the repository's archived issues with one more
read-only GraphQL read and reads each one it needs by its item id. It needs an archived replacement root, an
archived Issue item whose body carries a `supersedes` record, unless every issue that record names is closed
and archived. It keeps that root, its sub-issues and their pull requests apart under `archivedReplacements`
(`items`, `issues`, `pullRequests`; the key is absent when there is none), and only the supersedes records
and the delivery of those roots are read from them. An archived replacement is therefore judged by its
delivery like any other root, whether a person or the Project's auto-archive workflow archived it. It still
holds the original it names until its delivery verifies, including a root closed as `not_planned` without
one, and it counts toward closing that original once it does, so nothing needs to stay unarchived.
`archivedClosedOriginals` lists the closed, archived issues that a record names: such an original has
nothing left to close and gets no hold, while an archived original that is still open is held with "issue
#N readback missing". The helper never closes, repairs, or reports an archived replacement itself. An
archived sub-issue has no record in the snapshot's own lists,
so its open parent is held with "child #N readback missing", and a closed issue
whose parent is archived holds that parent with "issue #P readback missing". The
helper closes neither parent until the archived item is unarchived; an open
parent can also be closed by hand. Historical closes also leave the
`unverified-closed` report once the Project's auto-archive workflow archives
them; there is no date cutoff.

The helper matches every Project item, issue, and pull request by
`owner/name#number`, never by number alone. A record from another repository
never takes part in a decision. A record without repository identity is a hold
that names "repository identity missing" and is never defaulted to the target
repository. A target issue whose sub-issue, parent, or linked pull request
belongs to another repository is held with a reason that names it as
`owner/name#N`. A Project Status that is present but cannot be read as a name
is a hold. Both select-next and the closure judgement classify through one pure
classifier, `lib/queue-classifier.mjs`, keyed the same way. A target issue with
a cross-repository relation therefore forms its own held group. It never joins a
same-numbered target group, and it holds no other group. A snapshot that cannot
be classified selects nothing and names its cause in `missingEvidence`. The
causes are a missing target repository identity, a record without repository
identity, a duplicated record, an item whose issue is missing, and a linked pull
request missing from `pullRequests`. `annotate` changes only target-repository
records, and only their `activeCheckpoint` and `trustedHeadSha`. It leaves every
relation as read, so select-next holds such a group and never selects it.

select-next also holds a Todo or Backlog group when any of its issues has a blocker
that is not closed and is not part of the group. The hold names the blocker as
`owner/name#N`. An open queue issue whose `blockedBy` list is missing is held with
"blocked_by relationship missing", and `closure.mjs snapshot` fails when a blocker
read fails. An In Progress delivery that resumes is never held by a blocker. The
closure judgement does not read `blockedBy`.

select-next holds an open issue that a target issue's `supersedes` record names,
in every status, with "issue #N is superseded by #R" until `closure.mjs` closes
it. A Todo root whose `supersedes` record cannot be read is `needs-refinement`,
with the record's error as its reason. select-next derives `activeCheckpoint` and
`trustedHeadSha` from the completion records itself, as `annotate` does.

A Todo root whose body `parseIssueBodyRecords` cannot read cleanly is classified
`needs-refinement`: not eligible, never selected, and counted as held work. A
missing or unreadable record, or acceptance ids that disagree with the Acceptance
criteria checkboxes, are its reasons. Only the Todo root's own body is read. A
Backlog root and a child body are not, and a blocker hold is reported first.
`refine-backlog-item` clears it in place and leaves the Status at Todo.

A refine request sends one refined Todo root back to refinement. It is an issue
comment on the root, and `lib/refine-request-record.mjs` is the one definition
that both writes and reads it: the heading `## Refine again`, a blank line, the
marker line `<!-- dod-guard-refine-again -->`, a blank line, and a line
`Reason: <what to re-read>`. It counts under the same prefix and author rules as
the parked record below. A Todo root with one is classified `needs-refinement`
with the reason `issue #N asks to be refined again: <Reason>`, after any blocker
hold; a Backlog or In Progress root is not read for it.
`refine-backlog-item/scripts/refine-request.mjs` lists, writes and clears
requests. Refinement reads them as direction and deletes the ones it listed once
its readback passes. The selector reads no free-text comment, because every
comment a session posts carries the owner's token.

A parked record holds one queue root out of selection for a cause no issue can
finish. It is an issue comment on the root, and `lib/parked-record.mjs` is the one
definition that both writes and reads it. Its body is the heading `## Parked`, a
blank line, the marker line `<!-- dod-guard-parked -->`, a blank line, a line
`Blocked: <what blocks the root>`, and a line `Unblocks when: <what releases it>`.

A comment counts only when its body begins with the heading, a blank line, and the
marker line, and its `author_association` is `OWNER`, `MEMBER`, or `COLLABORATOR`.
A comment that quotes the marker elsewhere, or comes from anyone else, does not park
the root. The closure snapshot keeps `author_association` on every comment it reads.
`lib/comment-record.mjs` holds the prefix match that closure records share, and
the trusted-author read that the parked record and the refine request share. A
record missing a field line still parks, and the field reads "not stated". Only the
root's comments are read, in every queue status, and the check runs after the
closed-issue and merged-delivery checks and before the resume check, so a parked
In Progress root is held. A merged delivery is judged by its completion evidence
and ignores the record. The hold reason reads
`issue #N is parked: <Blocked>; unblocks when: <Unblocks when>`. The group is
reported as `hold`. `goal-sdlc/scripts/park.mjs` writes and deletes the record;
deleting the comment releases the root.

Order comes from two places and a run must pick the right one. Work that needs
another issue finished first carries that issue as a `blocked_by` relationship,
which the selector reads. Work with no code dependency is ordered only by Project
order, the selector's default ranking within a status. Neither is a parked record.

A delivery is verified only when its completion record matches the live pull
request readback (merge commit, trusted head, default base, passing checks) and
the goal-sdlc queue decision classifies its group as `complete` with
`trustedHeadSha` and a finished checkpoint taken from the records. The closure
judgement classifies the root and its direct sub-issues with that same
classifier, even when the root has a parent of its own. It applies an overlay
taken from the root's completion record only: a sub-issue's checkpoint finishes
only when its own record names the same pull request with no pending row, and
only that pull request's head is trusted; values the snapshot itself carries
for `activeCheckpoint` and `trustedHeadSha` do not count. Comment text alone is
never trusted. An open issue that `supersedes` records name closes as
`completed` once the delivery of every root naming it is verified, so an issue
split into several replacements closes when the last one is delivered, and its
evidence comment names each root with its pull request and merge commit. Until
then the issue is held, and the hold names each root whose delivery is not
verified, including one closed as `not_planned` without a delivery. A
malformed, cross-repository, or duplicate record is a hold with a named reason
and no write. Such a record may still name an original, so an open original
whose number appears anywhere in its text is held too, and the hold names the
root whose record cannot be read. Every close posts one `## Closure evidence` comment
(marker `<!-- dod-guard-closure-evidence -->`) before the issue closes, so a
rerun never posts a second one.

A comment is a completion or closure evidence record only when its body begins
with the record heading, a blank line, and the marker line, followed by a line
break or the end of the body; CRLF line endings are normalized to LF before
this check. A comment that quotes a marker anywhere else, such as a handoff or
a review, is never edited, counted, or parsed as a record.

An issue this helper closed whose Project status is not Done is planned as a
status repair, so a rerun finishes a stopped Done write without a second
comment or close.

A closed issue with state reason `completed` whose own completion record verifies is planned the same way, even when a person or another run closed it. The delivery is judged as if every readable Project item already read Done, because the missing Done is the one defect the repair fixes; any other unmet condition keeps the issue out of the plan.

After any close, the helper walks to the closed issue's parent and closes it as
`completed` when every sub-issue is closed with verified evidence or every root
superseding it is verified, no linked pull request is open, and no unchecked
acceptance criterion outside a sub-issue remains. The walk stops at the first parent that
does not qualify, or after five levels. An issue that is already closed or Done
without verified evidence is reported as `unverified-closed` and is never
reopened or edited. An owner's hand close as `not_planned` (an abandon or a
fold) claims no delivery and is not reported when no `supersedes` record names
the issue and it carries no completion record, valid or malformed, and no
closure evidence comment. `apply` sets the Project item of any issue closed as
`not_planned` to Done when it reads as anything else, because that close owes no
delivery. The repair rechecks the live issue and stops if it is no longer closed
as `not_planned`. A `completed` hand close without evidence is still reported.
A parent still waits on such a sub-issue as before.

`refine-backlog-item` closes a pure hierarchy record as `not_planned`: an issue
with no linked pull request, no unchecked criterion outside its sub-issues, and
every sub-issue either settled or named by an existing root's `supersedes`
record. An original that still owns delivery scope stays open until the
delivery of every root naming it is verified. A hierarchy close of an open
issue with no sub-issues is held with "has no sub-issues", so a split issue is
never closed as `not_planned` before its replacements deliver.

### Explicit body-only completion

A chore delivered entirely in an issue body may use `closure.mjs plan` and
`apply` with `--body-evidence=<json>` and a fresh `--snapshot`. This is an
explicit completion request for one issue, not an inference from its chore kind,
its closed checkboxes, or an empty branch. Do not combine it with `--hierarchy`.
The caller must confirm no active worker owns the issue and independently judge
that the delivered issue body satisfies every acceptance criterion without any
repository change; a code change still needs the ordinary delivery path.

The evidence file contains `kind: "body-only"`, `repository`, `issue`,
`bodySha256` (SHA-256 of the exact GitHub issue-body readback in UTF-8),
`scopeExcerpt` (an exact part of the body establishing body-only scope), and
`criteria`, one row in the issue checklist's original order. Each row has
`criterion` (the exact checklist text), `reason` (the reviewer's concrete
acceptance ruling), and `excerpts` (one or more exact passages from the actual
delivered body, not the acceptance checklist). The caller must not invent or
copy the requested criterion as its proof. The helper validates citation and
identity; the reviewer judges whether the cited material actually delivers it.

The helper refuses a missing or stale readback, incomplete criteria, inconsistent
record, non-chore, blocked issue, sub-issue, parent, supersedes relationship or
linked pull request. Only an open In Progress standalone issue is admitted.
It writes a single closure evidence comment containing the body-only record,
re-reads the exact body and record before closing as `completed`, and rechecks the
closed issue and evidence before Project Done. A drift or failed close does not
write Done. An interrupted write resumes against the same valid record; a later
status repair rechecks the live body and record. No issue body is rewritten.

## Convergence record

Before a structured PBI gets a draft PR, `submit-draft-pr` compares the
implementation with the outcome, requirements, clarifications, plan, tasks,
lens ownership,
acceptance criteria, and verification evidence in the `## Implementation
handoff` comment. That comment is the one evidence record. The draft PR body
links it instead of restating it:

```text
## Convergence
- Handoff: <link to the ## Implementation handoff comment> (head <sha>)
- Preflight checkpoint: same handoff record (head <sha>)
- Remainder: none
```

Convergence is passing only when every named record exists and every declared
slice, task, and linked functional-slice child is mapped exactly once by the
implementation handoff. Each canonical review lens appears exactly once and
resolves to one task or slice owner; its evidence must be declared by that
owner and bound to the accepted head. Every declared evidence identifier is
unique; reuse the underlying commit or check with a distinct owner-specific
identifier rather than redeclaring one token. Every evidence reference resolves
to its owner. Every acceptance criterion and matrix row has fresh evidence at
the exact head. No item is
contradicted or unresolved. The
required-context and base/mergeability
checkpoint must also be stable at that exact head. `dod-guard:review-pr` then reviews
that head; neither record is copied into a second review
ledger.

An incomplete or contradicted result is not reported as complete. Write the
actionable remainder, with the next task and owner, to the PBI and stop before
creating or updating the draft PR. After a failed or ambiguous write, read back
that resource before retrying, as the shared GitHub standard requires. The
ordinary path bypasses these records and uses its direct issue,
commit, test, and review evidence instead, as "Choose the path" describes.
