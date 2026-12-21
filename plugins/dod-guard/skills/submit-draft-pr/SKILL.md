---
name: submit-draft-pr
description: Create or update the draft pull request for a pushed PBI branch using fresh acceptance and verification evidence. Use after next-ticket, not to implement, approve, or merge.
---

# Submit draft PR

Create or update the single draft PR for a pushed parent-PBI branch. Never change implementation scope, approve, mark ready, merge, close the PR, or close the parent issue.

Resolve the plugin root from this skill's directory; the target checkout may lack the shared standards. Read `standards/working-defaults.md` and `standards/github-request-discipline.md` there. Stricter rules below win. Every stop reports expected and observed identities.

## Preconditions

All must hold, in order, before any PR write.

1. Resolve repository, default branch, linked Project, and `In Progress` status (heading "Resolve the repository and Project"). Run `node <plugin-root>/skills/complete-pr/scripts/linked-project.mjs --repository=<owner/name>`. Stop on outcome `none`, `several`, or exit code 2. To read the Status option names, run `project-status.mjs --list-options` (see "ProjectV2 status writes" in `standards/github-request-discipline.md`); never write a reader.
2. Run `node <plugin-root>/skills/complete-pr/scripts/ticket-preconditions.mjs --repository=<owner/name> --issue=<parent> --expect-status="In Progress"` and stop on exit 1 or 2; it confirms the parent belongs to the repository, sits in that Project, and has Status `In Progress`.
3. Run `git status --short` and classify pending paths. A dirty worktree alone is not a blocker. Leave in-scope ordinary changes uncommitted until branch, PBI, and acceptance evidence are verified. Stop for secrets, destructive intent, unrelated changes, or inseparable work.
4. Confirm the branch is the PBI's `codex/<issue>-<slug>`, has an `origin` upstream, and has pushed commits ahead of the default branch.
5. Read the PBI and its linked sub-issues. Stop if a required acceptance criterion lacks evidence or a code-backed closed sub-issue lacks a pushed implementation commit. A PBI with no linked sub-issues is valid: it has no sub-issue to check, and the post-push proof runs without `--children`.
6. If in-scope changes were pending, run `git status --porcelain` and account for every `??` line, stage only reviewed paths by explicit path (never `git add -A` or `git add .`), commit, push, reread the head, and rerun required checks.

## Checks

Run the required pre-PR checks when fresh evidence is unavailable. Stop on any failed or unavailable check.

If root `package.json` defines `preflight:static-analysis`, always run `npm run preflight:static-analysis` after verifying the exact pushed head and before any PR write. A failed or unavailable preflight blocks PR writes. Inspect every reported path, commit and push only intended changes on the same branch, confirm the push as "Confirm every push" in `standards/working-defaults.md` says, reread the head, and rerun. Never stage preflight outputs automatically.

Follow the [command-composition contract](../../docs/command-composition.md) for shell choice, argument vectors, bounded output, and preflight failures.

## Head convergence

Run after the source-branch push and after PR create or update, before trusting checks or writing the handoff. Read read-only at most 12 times, one Bash call per read, with `sleep 5` before every read after the first (never a `sleep` of 30 seconds or more), until `git ls-remote origin refs/heads/<branch>`, the PR API head, and `refs/pull/<number>/head` name the expected SHA. Right after the push no PR exists, so read only the branch ref. Read `refs/pull/<number>/merge` parents only to corroborate it, never as CI or review evidence. Stop at once when a ref is missing, malformed, duplicated, forked, moved, or inconsistent; read again only when a value is stale. After the 12th read without a match, stop and report the expected SHA and the three observed SHAs, writing `missing` for a ref that does not exist. Never write hidden PR refs or call `update-branch`.

## Structured-work convergence

Before creating or updating the PR, apply the Convergence record in `standards/project-workflow.md`. An issue on the ordinary path, as "Choose the path" there defines it (no structured record and no step plan or handoff comment, so never a refined PBI), skips the rest of this section and "Early preflight checkpoint", and its body takes the ordinary form in "Create or update the draft". This gate never bypasses the stops for credentials, destructive action, authority, unrelated work, provider mismatch, or missing evidence.

For a structured PBI:

- Compare the branch against outcome, `requirements`, `clarifications`, `implementation-plan`, `task-list`, `lens-ownership`, acceptance criteria, and verification evidence. Map each task and sub-issue to evidence: a code-backed sub-issue to changed files and commits, an administrative one to verified remote-state evidence.
- Give `implementation`, `wiring/usability`, `quality`, and `reliability` each an owning slice or task with observable evidence. They are ownership labels only, with no fixed child count or category set.
- Require one durable parent `## Implementation handoff` comment from `next-ticket` holding the single `## Acceptance matrix`. When several comments by the authenticated user carry the heading, stop and resolve them with `node <plugin-root>/skills/next-ticket/scripts/handoff-select.mjs --comments-file=<comments.json> --author=<login> --output-dir=<dir>`, then use the kept comment. Consume its mappings. Each row must pass at the current head or be inapplicable with a reason. Passing tests alone are not convergence.
- Before consuming the handoff, read its branch's remote head. Remote SHA, checked-out HEAD, handoff commit, and branch names must match. Any mismatch makes it stale: stop, rerun the implementation handoff, and never copy stale evidence into Convergence.
- At that matched head, run the post-push proof on the saved issue body and the saved `## Implementation handoff` comment: `node <plugin-root>/skills/next-ticket/scripts/handoff-proof.mjs post-push --body-file=<path> --handoff-file=<path> --head-sha=<sha> [--children=<path>]`. Exit 1 is an actionable remainder with two causes, and each printed line tells which. A line that says `planned row`, or `is bound to <head>, expected <head>`, means the handoff was written against another issue body or head: stop, never copy stale evidence into Convergence, and report to the dispatcher that `dod-guard:next-ticket` owns the issue, because its Resume reads the handoff as `stale-handoff` and rebuilds it at this head with no new commit. Any other line (for example `has non-passing status failed`) is a failing or unproven row: write that row and its line to the issue as the remainder and route a fix, and do not rerun a handoff that is current. Exit 2 means the body or handoff could not be read or parsed; stop and report it the same way. A stop at either exit leaves the PR without a `## Preflight checkpoint`, and `dod-guard:complete-pr` then stops with "handoff has no ## Preflight checkpoint section". Say so in the stop report: once the proof passes, rerun this skill, and "Early preflight checkpoint" writes the record.
- If implementation is incomplete or contradicted, write the remainder to the issue and stop.

## Conflict with the default branch

Run this after the checks and before any PR write. Fetch the default branch once, then run `git merge-tree --write-tree --name-only origin/<default branch> HEAD`, which changes nothing. Exit 0 means no conflict, and this section ends. Exit 1 means the branch conflicts, which is not a stop. Any other exit is a stop that reports the command output.

On a conflict, create or update the draft as "Create or update the draft" says, with `- Remainder: merge conflict with <default branch>, triage pending` and `- Preflight checkpoint: none yet` in the Convergence block. Head convergence compares the three head refs only, because GitHub builds no merge ref for a conflicting pull request. Skip "Early preflight checkpoint" and write no `## Preflight checkpoint`, because the draft's checks may never start. Under "Pending exact-head CI", copy each line into the body but skip its run lookup, wait, dispatch and stop: GitHub starts no `pull_request` workflow on a conflicting pull request, and update mode reads each line again at the merged head. Never rebase, force-push, or triage here: this skill runs on the cheap tier. End by reporting the pull request URL, the head, and the conflicted paths, with the result `merge_conflict`. That is a finished draft, not a failed run. The dispatcher runs the triage on it as `standards/conflict-triage.md` ("Before the draft exists") says, which rebuilds a structured PBI's handoff at the pushed head before update mode resumes there.

## Early preflight checkpoint

After the draft exists, before `dod-guard:review-pr` or guarded `complete-pr`, write the one `## Preflight checkpoint` record into the `## Implementation handoff` comment, as `standards/project-workflow.md` defines it. A handoff without one is the normal input, because `dod-guard:next-ticket` writes none. If the handoff already holds one, replace it and never add a second. Edit the comment as `standards/github-request-discipline.md` says: read it with `--jq .body`, check that the first line is the heading, check the whole new comment with `node <plugin-root>/lib/github-text-check.mjs --kind=handoff --file=<path>` (an older handoff it refuses is rebuilt first, as `standards/github-request-discipline.md` says), send it with `-F body=@<file>`, and read it back. The checkpoint section is at most 3000 characters, which the proofs check. It holds these parts and nothing else: the base record lines `Base ref:`, `Base SHA:` and `Mergeability:`, one line for each dispatched run with its workflow and run ID, and one row for every required context, whose `ref` and `headSha` name the branch and PR head. Never create a local ledger.

1. Run head convergence at one exact pushed SHA.
2. Record the base record and one row per required context. The base record is three lines above the rows' block, as GitHub reports them for the pull request: `- Base ref: <base branch>`, `- Base SHA: <base tip SHA>` and `- Mergeability: <mergeable state and merge state>`. `handoff-proof.mjs finalization` names each of the three that is missing. Each row has the fields `context`, `provider`, `workflow`, `runId`, `ref`, `headSha`, and `state` (`present`, `pending`, `failed`, `skipped`, `unavailable`). The required contexts are the ones the base branch's protection requires. Read them with `gh api repos/{owner}/{repo}/branches/<base>/protection/required_status_checks`, the list that `complete-pr` compares the rows with, and take each `checks[].context` (the `contexts` list when `checks` is empty). Never take the list from `gh pr checks <number>`: it names only checks that already exist, so it leaves out a required job that GitHub has not started. When that read fails, stop, write no checkpoint, and report the read error. There is no fallback list. A workflow that protection does not list, such as CodeQL or GitGuardian, gets no row. A required check with no run at the head gets a `pending` row bound to the head with an empty run id and workflow. Its `provider` is empty too and its `ref` is the pull request's head ref. Do not wait for it to start and do not stop on it, because `dod-guard:complete-pr` refreshes a `pending` row bound to the head after it waits for the required checks. Build the rows of the contexts that have runs with the collapse command. For each of those contexts, read the `event` of each of its runs at the exact head (`gh api repos/{owner}/{repo}/actions/runs/<runId> --jq .event`), save one object per run, the row fields plus `event`, as a UTF-8 JSON array, and run `node <plugin-root>/skills/next-ticket/scripts/collapse-context-runs.mjs --runs-file=<runs.json>`. Leave a context with no run out of that file, because the command reads each object's `event` and stops on one without it. When no required context has a run at the head, skip the command, because an empty runs file makes it exit 1 with `no runs to collapse`, and write the `pending` rows alone. Runs of one workflow at one head from different events, such as CodeQL for `push` and for `pull_request`, collapse to one row that cites the `pull_request` run. On exit 0 write the printed rows and the `pending` rows together as one fenced `json` array, with one row for every required context. A context with a single run passes through whatever its event. Exit 1 (two runs of one event, several runs of one context with no `pull_request` run among them, or runs from different workflows, providers, or heads) and exit 2 stop. Missing, malformed, stale, duplicate, forked, or provider-mismatched evidence stops, but a required check with no run at the head is no missing evidence, because it has its `pending` row. In the edit that writes the rows, also remove a `preflight checkpoint is stale (...)` entry that a rebuild left on the comment's `Remainder:` line, and write `none` there when no other entry is left.
3. If a draft-skipped required workflow is dispatchable, read back readiness, then route exactly one dispatch (same repository, branch ref, workflow, exact head) through the existing guarded owner. Read back the run and record it on its own line above the rows' block. A second dispatch, unavailable provider, or failed readback stops with no review, merge, cleanup, or generated-ref change.
4. A row whose state is `failed` or `unavailable` stops the run. Record the row, name its context under `Remainder` in `## Convergence` (for example `- Remainder: quality-guard failed at <sha>`), do not create or update the review request, and route a fix stage (`dod-guard:fix-pr-review` for a review-caused failure, else a new `dod-guard:next-ticket` task). Rerun this section on the new head. A failing check that is not required, and that no pending exact-head CI line covers, is named in the report and never waited on; it stops nothing here.
5. Compare the recorded base and head with the current PR. Base advancement invalidates earlier acceptance: route one bounded branch synchronization through `complete-pr`, then rerun checks and acceptance proof at the final head.
6. Send a merge conflict to `standards/conflict-triage.md`, then converge on the new head. If triage cannot resolve it, or the branch moves unexpectedly, stop and report expected and observed refs and SHAs.

## Create or update the draft

Before any write, list the open PRs for the head with `gh api -X GET repos/{owner}/{repo}/pulls -f state=open -f head=<owner>:<branch> -f per_page=100` (the GitHub MCP list operation first), and read `number`, `draft`, `head.ref`, and `head.repo.full_name` of each. Stop and report every PR number with its draft state, and do not convert, close, merge, or edit any of them, when more than one is listed, the one listed is not a draft, or its head repo is not this repository. If none is listed, create one draft PR against the default branch. If one draft is listed, update its title and body, never a second PR. After a failed, timed-out, or ambiguous write, run the lookup again: update the PR if it lists one at the intended branch, and retry one identical creation once only if it lists no PR. Never alter a PR whose head no longer matches the verified branch.

Keep the body short: what changed and why, material verification results, the parent's acceptance checklist under `## Acceptance criteria` with each criterion copied in the issue's exact words and checked only where evidence exists and shows that the result meets the owner's request, `Closes #<issue-number>`, and this block, with the handoff linked and not restated. The body is under 4000 characters: one line per change and per check, with no logs or plans pasted. Save it and run `node <plugin-root>/lib/github-text-check.mjs --kind=prBody --file=<path>` before the write; on exit 1 write it again shorter.

The PR body always names the parent with `Closes #<issue-number>`. A pull request closes exactly one issue, so write one `Closes` line only. For a change that delivers several issues, open one pull request per issue. When one change has to deliver them all, keep the closing line of one issue and close the others by hand after the merge, with a comment that names the merge commit. The ordinary proof refuses a body that closes several. Never write "Part of" in its place. If the branch delivers less than the parent's scope, that is an incomplete implementation: write the remainder to the issue and stop, or split the undelivered scope into a new Backlog issue and narrow the parent before the draft is created.

```text
## Convergence
- Handoff: <link to the ## Implementation handoff comment> (head <sha>)
- Preflight checkpoint: same handoff record (head <sha>)
- Remainder: none
```

Replace `none` with each failed context, one per line, when a row did not pass.

On the ordinary path the block declares that path instead, with no link and no head:

```text
## Convergence
- Handoff: none, ordinary path
- Remainder: none
```

Read the owner's request before you check any criterion, as `standards/pbi-format.md` says under "Finding the owner's request". That standard makes the request the standard under "The owner's request is the standard": a criterion whose wording is met while the request is not stays unchecked, and the body says which words of the request are not met. When the request is not recorded, the body says `Owner's request: not recorded` and each criterion is checked on its own wording. When the request is about how something looks, the body's verification results name the rendered frame or the owner's check that shows it, because `dod-guard:review-pr` rules a criterion about a look `FINDING` when those results cite none.

`dod-guard:complete-pr` reads that declaration line as written, and requires the body's `## Acceptance criteria` to hold every criterion of the issue's own checklist, checked.

**Pending exact-head CI.** This skill owns each check that only the pull request's own CI can run, because `dod-guard:next-ticket` ends before a pull request exists. Copy into the PR body every `Pending exact-head CI` line under the issue's Verification, and every check the handoff names as pending exact-head CI. Once the draft exists, find the runs behind each line at the exact head (`gh run list --commit <head sha>`). Wait for one that is not terminal: a required context as "Wait for required checks" in `skills/complete-pr/SKILL.md` says, any other run with `gh run watch <run-id> --exit-status`, started detached the same way. When a line asks for a dispatch and the head has no such run, dispatch it once, with the guards of step 3 of "Early preflight checkpoint". Keep each copied line's text after the colon as the issue writes it, because `dod-guard:complete-pr` finds the copy by that text before it merges, and end the line with `run <run-id> passed at <head sha>`, once for each run when several back it. Then check, write and read back the body as above. A line with no passing run at the head (failed, skipped, still missing after the wait, or unreadable) stops this skill before review, whether or not its context is required: report the line and its runs.

Leave the Project item `In Progress`. Report the PR URL, head commit, and verification evidence, then stop.

## Update mode

Run this skill again on an existing draft whose head moved, for example after conflict triage. Create nothing: find the open PR for the head branch, then:

1. Run head convergence at the new pushed SHA, then the post-push proof from "Structured-work convergence" at that head. An exit-1 remainder stops and names each row id with its cause, as "Structured-work convergence" tells the two apart: a line that says `planned row`, or `is bound to <head>, expected <head>`, names a stale row, and any other line (for example `has non-passing status failed`) names a failing or unproven row. The proof does not read the `## Preflight checkpoint`, so rows still bound to the old head never stop this step; step 2 rewrites them.
2. Rewrite the `## Preflight checkpoint` for the new head by following "Early preflight checkpoint", replacing the record in the same comment.
3. Update the PR title and body as "Create or update the draft" says, with the Convergence block naming the new head and each pending exact-head CI line read again there. Report the PR URL, the new head, and the checkpoint head, then stop.

On the ordinary path, steps 1 and 2 do not apply. Run head convergence at the new pushed SHA, recheck each checked criterion at that head, uncheck any that no longer holds, then update the body. Report the PR URL and the new head, then stop.
