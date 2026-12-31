---
name: complete-pr
description: Complete a verified open pull request through guarded REST merge, required checks, linked-issue confirmation, and remote branch deletion.
---

# Complete PR

Invoking this skill is the final acceptance gate for the current PR, not a separate human-approval step. The caller must have verified the head, linked child acceptance, review remediation, required checks, and cleanup first. Do not infer the gate from comments, passing checks, or earlier commands.

Apply `standards/working-defaults.md` and `standards/github-request-discipline.md` from the plugin root; stricter rules here win. Follow the [command-composition contract](../../docs/command-composition.md).

`<skill-dir>` is `${CLAUDE_PLUGIN_ROOT}/skills/complete-pr` in Claude Code, and the directory holding this SKILL.md in Codex. `<plugin-root>` is the plugin root two directories above it. Resolve both once, before the first command below, and confirm the script exists there.

## Resolve the pull request

1. Confirm the cwd is inside a Git checkout of the target repository. Run `git status --short`. The helper enforces this before any GitHub request: from a directory that is not such a checkout, such as the plugin cache, it stops with `not_a_checkout` or `wrong_checkout` and changes nothing. Pass `--repo-dir <checkout>` to run it against a checkout from elsewhere.
2. Classify pending paths without changing them. Preserve changes that clearly belong to the accepted PBI. Stop for secrets, destructive intent, or unrelated or indistinguishable work.
3. Run `gh auth status` and require `repo` access.
4. Resolve the repository and default branch with the GitHub MCP repository operation, or `gh repo view --json nameWithOwner,defaultBranchRef,url` without MCP.
5. Resolve the single open PR for the current branch, or use the number given. Accept a draft or ready PR only if its head is in this repository and its base is the default branch.
6. Read the PR, linked issue, review result, and latest verification evidence. Stop if the PR no longer carries the accepted PBI's work or its head lacks verification evidence. A head that moved after the one review still counts as reviewed (step 7). A structured head whose checkpoint names an earlier commit is not a stop here: "Head moved by an update from the base branch" judges it.
7. If pending changes clearly belong to the accepted PBI, stage only those reviewed paths, commit, push, and reread head and evidence. Then stop unless the new head has fresh verification evidence. A pull request gets one review: a head that moved after it (a review fix, a check repair, a conflict merge, a branch sync) is still the reviewed code and needs fresh checks, never a fresh review.

## Explicit squash exception

The default is a merge commit. Only when the owner explicitly requests a squash for this exact repository, PR and accepted head, add --squash with --squash-title, --squash-body and --exclude-ancestor to the same guarded helper invocation below. Require the exact clean title/body and the specific earlier source commit to exclude; do not copy previous commit messages or the PR body. The named source commit must not already be in the protected base. Do not infer this option from a PR comment, label, repository setting, or a request to fix code. It retains all ordinary or structured gates and the one original review. The head must include the current base; the helper verifies the squash commit has only that base parent, exactly the accepted delivery tree and clean message, excludes the named source commit, is reachable from protected base, and matches merged PR readback before closure and cleanup. An ambiguous result stops; never fall back to another merge method or retry a merge that may already have landed. A guarded branch sync invalidates the accepted head; obtain fresh verification and authority for squash on the new exact head. Do not use --squash with merged recovery. Squash can intentionally leave a local branch that git branch -d refuses to remove; do not force-delete it.

## Choose the route

Sort the ticket before "Preflight checkpoint", at the verified head. The ordinary path is defined in "Choose the path" of `standards/project-workflow.md`.

```text
node <skill-dir>/scripts/ordinary-proof.mjs --repository=<owner/repository> --pull=<pull-request-number> --head-sha=<verified-head-sha>
```

- Exit 0, outcome `ordinary`: the ticket is on the ordinary path. Skip "Structured finalization proof" and "Pending exact-head CI", and of "Preflight checkpoint" keep only its draft-skipped recovery. An ordinary ticket has no handoff, so a conflict triage record goes in a pull request comment, as "Record" in `standards/conflict-triage.md` says. The helper waits for every required check at the exact pushed head before it merges. Continue at "Review threads".
- Exit 3, outcome `structured`: the issue carries a structured record or comment, listed under `markers`. Run every other section as written, starting with "Preflight checkpoint".
- Exit 1, outcome `refused`: stop with the printed `reasons` before any ready, auto-merge, CI dispatch, or merge. Fix a gap in the pull request body, such as an unchecked or missing criterion, only when that criterion has fresh evidence at the verified head, then rerun the proof.
- Exit 2: a usage error or a failed read. Stop and report it.

Rerun the proof whenever the verified head changes.

## Preflight checkpoint

Only the draft-skipped recovery below applies to the ordinary route. On the structured route, read the `## Preflight checkpoint` from the implementation handoff (format in `standards/project-workflow.md`). Before any ready transition, branch update, merge, or cleanup, require the exact head, base ref and SHA, mergeability, and a complete row for every required provider context. Stop with expected and observed values on missing, pending, failed, unavailable, stale, duplicate, forked, or provider-mismatched evidence, never inferred from a passing aggregate. An exact-head `skipped` context counts as passing. `handoff-proof.mjs finalization` applies this row check to the saved handoff before the helper runs, and names each of the base ref, base SHA and mergeability lines that the record lacks above its rows. It also compares the rows with the base branch's protection, saved from the same endpoint as `--protection-file`, and names each required context that has no row and each row for a context that protection does not list. The helper reads the authoritative list at run time from the base branch's protection (`gh api repos/{owner}/{repo}/branches/<base>/protection/required_status_checks`), so the handoff needs a row for each context that list names, and a context present on only one side is a mismatch.

A `pending` row bound to the verified head is a snapshot that submit-draft-pr took while CI was still running, not a stop. When every row is bound to the verified head and some are `pending`, refresh them before the row check. Wait as "Wait for required checks" below says. Then rewrite the rows at the head that wait ended on by steps 1 and 2 of "Early preflight checkpoint" in `skills/submit-draft-pr/SKILL.md`, edit the handoff comment in place as that section says, and read it back. Apply the row check to the refreshed record. A refreshed row that is `failed` stops with `required_check_failed` naming its context. Rows bound to another head are never refreshed here: "Head moved by an update from the base branch" rebinds them or stops.

To recover a draft-skipped workflow, verify draft readiness at the same ref and head, dispatch once through the existing guarded workflow owner, and read back run, workflow, ref, and head before waiting. Never dispatch a second run. If the head already has a failed ci.yml run, rerun it with `gh run rerun <run-id> --failed`. A dispatched `ci.yml` run does not run `quality-guard`, whose job runs only on a `pull_request` event, so dispatch never recovers that context: report it and end the run.

Compare the merge ref's first parent with the current base branch tip, and record in the checkpoint whether the base advanced after the required checks started. A base advance invalidates the handoff and acceptance matrix. A head that fix-pr-review moved is rebound by fix-pr-review (its "Rebind the handoff" section), not by this skill. Bounded branch synchronization (below) is the only recovery, and it needs fresh acceptance and required-check proof at the final head. On an unresolvable conflict, unexpected branch movement, failed readback, or a second dispatch, stop before any merge, cleanup, force-push, or generated-ref mutation.

## Head moved by an update from the base branch

On the structured route, when the checkpoint rows name a commit other than the verified head, someone may have pressed "Update branch" on the pull request page after the handoff was written. Before the row check, run `git fetch origin <default-branch> <head-branch>`, then:

```text
node <skill-dir>/scripts/base-merge-chain.mjs --handoff-file=<handoff> --head-sha=<verified-head-sha> --base-ref=origin/<default-branch>
```

- Exit 0, outcome `base-merges`: each commit after the checkpoint's is a merge of it, or of an earlier such merge, with a default-branch commit, and its files equal git's own conflict-free merge of its parents, so it changes none of the pull request's own work. Report the printed `message`. Then rebind the handoff at the verified head, the same rebind a branch this skill synced gets: steps 1 to 3 of "Rebind the handoff" in `skills/fix-pr-review/SKILL.md`, where step 2 waits for the required checks there and every task keeps its commit. Apply the row check to the rebound record and go on. Never turn the pull request back into a draft, and never use the Update mode of `dod-guard:submit-draft-pr` here, which stays for drafts.
- Exit 1, outcome `refused`: the head moved by new work, a merge that edits the pull request's own files or resolves a conflict, a merge of another branch, or a rewrite. Stop before any ready, auto-merge, CI dispatch, or merge, and report the printed `reasons`.
- Exit 3, outcome `unmoved`: the checkpoint already names the verified head. Go on with the row check.
- Exit 2: a usage error, an unreadable handoff, or a commit the checkout lacks. Stop and report it.

## Wait for required checks

Wait at one fixed head with the wait script. Every 30 seconds it reads the base branch's required checks, the check runs at that head (never a newer commit), the head's workflow runs and the jobs of each open run. It can run far longer than one foreground call, so start it detached as "Run the helper" starts the helper:

```text
node <plugin-root>/skills/complete-pr/scripts/run-detached.mjs start <state-dir> -- node <plugin-root>/skills/complete-pr/scripts/wait-required-checks.mjs --repo=<owner/repository> --head-sha=<head> --queue-limit-minutes=30
```

Then call `node <plugin-root>/skills/complete-pr/scripts/run-detached.mjs wait <state-dir> --seconds 240` until it prints `exited`. Wait on the same state directory, never start a second copy, and never kill it. The report's `exitCode` is the script's and its `stdout` holds one JSON object. Exit 2 is a usage error or a failed read: stop and report its `stderr`. A run that reads `queued` for 30 minutes or less, and a run with no jobs and no required check run yet, are waited on: the script prints nothing until its `result` is one of these.

- `finished` (exit 0): every required context at the head is terminal, and `checks` holds each conclusion.
- `glitched_job`: job `jobId` of run `runId` has a `conclusion` and every step `completed` while its `status` reads `in_progress`, on two reads in a row. That is a provider glitch: rerun that one job once with `gh run rerun <runId> --job <jobId>`, start the wait again, and name both runs in the report. A second glitch on the same context stops like `stopped`.
- `stuck_in_queue`: run `runId` still reads `queued` and its `createdAt` is more than 30 minutes old, with or without jobs. It is stuck in GitHub's queue, and waiting does not start it. Require that `git branch --show-current` prints the pull request's head branch and `git rev-parse HEAD` the waited head; otherwise stop and report both. Run `git commit --allow-empty -m "ci: retrigger checks stuck in queue on <short-head> (#<issue>)"` with the attribution line your brief gives, verbatim, push, and confirm the push as "Confirm every push" in `standards/working-defaults.md` says. The commit keeps the tree (`git rev-parse "HEAD^{tree}" "HEAD~1^{tree}"` prints one SHA twice), so it needs no review and every observed result still holds. On a structured parent, rebind the handoff to the new head by steps 1 to 4 of "Rebind the handoff" in `skills/fix-pr-review/SKILL.md`, keeping every task's commit and every row's observed value; its step 2 waits at the new head. On an ordinary parent, start the wait again at the new head. Name the stuck run, its `createdAt` and the new head in the report. Push at most one such commit per run: a run stuck again at the new head stops with both runs named.
- `stopped`: the base branch requires no check, a required check is in a state no wait can change, or a required check never ran while nothing at the head was queued or running for 30 minutes. Any other non-terminal state stops with the observed states: report the `reason`, `message`, `checks` and `runs`.

Never dispatch a second workflow run for a head.

When a check ran more than once on the head, the wait script and the helper take its newest run that was not skipped. A skipped result counts as passing only when every run of that check was skipped, so a later run that skips a job never hides that job's failure. The helper also stops, naming the check, when every skip of a required check came from a hand-started (`workflow_dispatch`) `ci.yml` run, because a skip there can be the event and not the workflow's choice; a skip by a `pull_request` run still counts as passing.

## Bounded branch synchronization

The helper runs this once when GitHub reports the pull request as BEHIND. It also runs it before a merge when the base branch requires branches to be up to date (the `strict` flag of its required status checks) and GitHub's compare of the base branch tip with the trusted head counts a base commit the head lacks, because GitHub reports one merge state and UNSTABLE or CLEAN can hide BEHIND. Without that rule, only a BEHIND state starts it. Nothing else may update the branch. It reads the base branch tip, calls update-branch pinned to the trusted head, then waits for the pull request head to become a merge commit whose two parents are exactly the previous head and that base tip. Any other new head stops with `untrusted_base_update`, and a head that does not move in time stops with `base_update_timeout`. GitHub recomputes `refs/pull/<n>/merge` after the head moves, so the wait also polls again while only that ref lags, within `headPollLimit`; a merge ref that still does not name the new head when the wait ends stops with `head_merge_ref_mismatch`. The helper then stops with `branch_synced` and merges nothing, because the new head carries no handoff evidence. The stop report names the previous and the synced head. On the structured route, rebind the handoff to the synced head (`dod-guard:fix-pr-review`, "Rebind the handoff") and rerun the required checks, the review-thread read, and the finalization proof at it. On the ordinary route, rerun the required checks, the review-thread read, and the ordinary proof at it. Then run the helper again with `--pushed-head <synced head>` and the same route flag. A conflict goes to "Triage a merge conflict". Never rebase, force-push, or update the branch by hand.

## Review threads

After the head converges and before any mutation, read every review thread. Every unresolved thread counts, whatever its author or outdated state.

- Unresolved threads stop the run with `unresolved-review-threads`. Name each thread's URL and path.
- Once no unresolved threads remain, require the original formal review's exact numbered finding coverage. Missing, duplicate or unlabelled original threads and legacy bodies admitting unthreaded findings stop with `incomplete-review-findings`; never obtain a second formal review. Legacy fully threaded reviews remain valid.
- A failed, malformed, or incompletely paginated read stops with `review-threads-unavailable` before ready, auto-merge, CI dispatch, or merge.
- The remedy is `dod-guard:fix-pr-review` or resolving the thread, then rerunning this skill. A thread that fix-pr-review reported as `unrouted` has no destination issue yet: name an open one and rerun fix-pr-review, or resolve the thread by hand.

Reread them before each merge request and stop the same way.

## Structured finalization proof

Apply this section unless the ordinary proof verified the ticket (exit 0 in "Choose the route"). A ticket the proof sorted structured runs it even when some of the seven records are missing, and the gate then stops and names them.

1. Read the parent body and the issue's comments to UTF-8 files. Get the body with `gh api repos/<owner>/<repo>/issues/<n> --jq .body`, and save the comments from `gh api -X GET --paginate --slurp repos/<owner>/<repo>/issues/<n>/comments` as <comments.json>. Run `node <plugin-root>/skills/next-ticket/scripts/handoff-select.mjs --comments-file=<comments.json> --author=<login> --output-dir=<dir>`, with the login from `gh api user --jq .login`. `PATCH` each listed superseded comment with `gh api --method PATCH repos/<owner>/<repo>/issues/comments/<id> -F body=@<file>`, read the comments back with the same paginated command, `gh api -X GET --paginate --slurp repos/<owner>/<repo>/issues/<n>/comments`, saved as a second UTF-8 file so a long issue is read to its last page, and save the body of the kept comment as the handoff file. Stop unless exactly one comment by that login carries the heading after the readback. Exit status 1 or 2 from the command also stops.
2. Read the PR head SHA. If the handoff's checkpoint holds `pending` rows at that head, refresh them as "Preflight checkpoint" says and save the read-back comment as the handoff file.
3. Save the base branch's required checks. Read the base branch name with `gh pr view <n> --repo <owner>/<repo> --json baseRefName --jq .baseRefName`, then save the output of `gh api repos/<owner>/<repo>/branches/<base>/protection/required_status_checks` as <protection.json>, a UTF-8 file. A failed read stops the run and reports the read error, and a 404 means the base branch has no protection, which is `missing_required_checks` below. Never take the list from `gh pr checks`, and never from the checkpoint rows, because the gate compares the rows with this list.
4. Run the finalization gate:

```text
node <plugin-root>/skills/next-ticket/scripts/handoff-proof.mjs finalization --body-file=<body> --handoff-file=<handoff> --head-sha=<verified-head-sha> --protection-file=<protection.json> [--children=<path>]
```

Exit 0 with `verified` continues. Exit 1 or 2 stops with the printed remainder before any ready, auto-merge, CI dispatch, or merge. The remainder names each required check that has no row in the checkpoint and each row for a check the base branch does not require, and it stops on a base branch whose protection lists no required checks. The `--head-sha` must equal the `--pushed-head` passed to the helper in "Run the helper"; a mismatch stops the run.

## Pending exact-head CI

Apply this section on the structured route, after "Structured finalization proof" and before "Run the helper". Each check that an issue the pull request closes lists on a `Pending exact-head CI` line under its Verification needs a run that passed at the verified head. A head that moved after the draft, through a review fix, a conflict merge or a branch sync, needs that run again here. "Pending exact-head CI" in `skills/submit-draft-pr/SKILL.md` ran each check at the draft head and ended the check's copied line in the pull request description with `run <run-id> passed at <head sha>`.

1. Read the description and find the copy of each pending line: its text after the colon starts with the issue line's text.
2. A copy that records a run passed at the verified head needs nothing more, so a head that did not move gets no second run.
3. For any other check, report that it has no passing run at the verified head, then run it there as that submit-draft-pr section says: wait for its run at the exact head, and when the line asks for a dispatch and the head has no such run, dispatch it once with the guards of step 3 of "Early preflight checkpoint". Once the run passed, replace the line's old record with `run <run-id> passed at <verified head sha>`, then check, write and read back the description as "Create or update the draft" says.
4. A run that fails, a run still missing after the wait, and a check this run cannot start stop before the helper. Report the check and the verified head. Nothing merges.

The helper reads each recorded run from GitHub at the head it merges, so this section cannot be skipped: it stops with `pending_ci_not_passed` while a check has no line in the description, no run recorded at that head, or a recorded run that did not conclude `success` there. A recorded run must also be of the workflow file the check names, such as `ci.yml`, and started by a `workflow_dispatch` when the check asks for a dispatch, so the pull request's own run of that file does not stand in for the dispatch.

## Run the helper

Pass repository and PR number as separate native arguments. Keep a non-zero preflight result.

```text
node <skill-dir>/scripts/complete-pr.mjs <owner/repository> <pull-request-number> --pushed-head <verified-head-sha> (--handoff-file <handoff> [--children <n,...>] | --ordinary | --no-linked-issue) [--repo-dir <checkout>]
```

Pass exactly one route. On the structured route, pass `--handoff-file` with the handoff file that "Structured finalization proof" saved (after any refresh), and `--children` listing each linked child the parent finalizes; leave `--children` out for a parent with no children, because an empty list is a usage error (exit 2). On the ordinary route, pass `--ordinary`. Any other mix is a usage error (exit 2). The helper reads the handoff (UTF-8, or UTF-16 with a BOM) before any GitHub request. After the linked-issue confirmation and before the branch cleanup, it posts the `## Completion evidence` record on each linked closing issue of the pull request's own repository and each listed child, and returns them as `completion.records`. A closing issue in another repository, such as `Closes owner/other#84`, gets no record and no Project check: the result leaves it out of `linkedIssues` and names it in `skippedIssues` as `owner/other#84`, because a record from another repository never takes part in a decision. The helper never reads that issue, so neither its state nor access to its repository stops a merge, and it is not the closing issue that `missing_linked_issue` asks for.

On the structured route the helper also reads, after every required check has passed, a passing run at the head being merged for each pending exact-head CI check, as "Pending exact-head CI" says. Then it corrects the pull request description, just before it merges, so it follows "Create or update the draft" in `skills/submit-draft-pr/SKILL.md` at the head being merged. It checks each criterion of the parent issue's checklist only where the handoff matrix passes it at that head, names that head in `## Convergence` with one `Checks at <head>` line for the required checks, and rewrites a name of an older head as `an earlier commit`, because a check that ran there did not run on the merged head. It writes only on a difference and reads the write back, so do not rewrite the description by hand for this. The ordinary route and `--no-linked-issue` leave the description as it is.

On the `--ordinary` route the helper stops with `several_linked_issues` before the merge when the pull request closes several issues of its own repository, counted from its body and commit messages, the same refusal `ordinary-proof.mjs` gives.

The helper can wait about 30 minutes. For a foreground limit shorter than that, start it with `node <skill-dir>/scripts/run-detached.mjs start <state-dir> -- node <skill-dir>/scripts/complete-pr.mjs ...`, then call `node <skill-dir>/scripts/run-detached.mjs wait <state-dir> --seconds 240` until it prints `exited`; its exitCode is the helper's. Wait on the same state directory, never start a second copy, never kill it. On a stop the helper also writes `{ok:false, code, message, recovery}` to stdout.

Pass the exact pushed head SHA already verified. The helper never adopts a mutable provider head as its first acceptance signal. It readies the draft, dispatches `ci.yml` only when the head has neither a listed `ci.yml` run nor a `ci.yml` check run, waits for every required check, merges through REST with the expected head SHA, confirms the linked issue, and deletes the remote branch. Local cleanup touches only the current checkout, and only when it is clean and fast-forwardable; report any preserved checkout state or local ref, and never touch another checkout. A clean checkout already on the default branch is fast-forwarded to origin: `local.currentCheckout` reads `fast_forwarded`, or `fast_forward_refused` when git cannot. After it moves that checkout, it runs `git submodule update --recursive -q`, so each initialized submodule sits at the commit the new HEAD records and an uninitialized one stays uninitialized. When git cannot move a submodule, the result's `local.staleSubmodules` holds git's reason. Report it, because a whole-tree `git add -A` in that checkout would record the old submodule pointer. A successful workflow run alone is not acceptance.

- `merge_conflict`: see "Triage a merge conflict".
- `handoff_unreadable`: the helper could not read the handoff file or its acceptance matrix, and nothing changed. Fix or refetch the handoff, then rerun.
- `pending_ci_not_passed`: a check listed as pending exact-head CI has no passing run at the head being merged, and nothing merged. The message names each check and why. Run it at that head as "Pending exact-head CI" says, then rerun the helper.
- `description_not_corrected`: the description could not be brought up to date, and nothing merged. The message names the cause. When the handoff matrix is for another head, rebind the handoff (`dod-guard:fix-pr-review`, "Rebind the handoff"). When the corrected text is over its cap, shorten the description. Then rerun this skill. On any other cause, such as a refused edit or a differing readback, report it and end the run.
- `completion_record_failed`: the PR merged, but a completion record could not be written. Never rerun the helper. Fix the named cause, run "Finalize the parent unit", then the "Recover a merged PR" dry run and recovery with the same route flag.
- `missing_linked_issue`: the PR closes no issue of its own repository. The helper stops before any ready, auto-merge, CI, or merge step. For a PBI PR, add `Closes #<parent>` to the PR body, or split the undelivered scope into its own issue and narrow the parent so this PR delivers all of it, then rerun. There is no partial-delivery mode: a PR closes its parent.
- `--no-linked-issue`: only for a PR the user deliberately opened without a backlog issue (a one-off doc or tooling change). The helper then merges and cleans up a PR that closes no issue and returns an empty `linkedIssues`; a PR that does link issues still gets them confirmed closed. Never pass it for a `next-ticket`, `quick-pbi` or `goal-sdlc` PR, and never to get past `missing_linked_issue` on one: that stop means the PR body lost its `Closes #<parent>`.
- `duplicate_ci_workflow_run`: follow the printed recovery (rerun the failed run), then rerun this skill. A run that failed at startup (`startup_failure`) and ran no jobs never causes this stop beside another run of the same event, because the helper sets it aside and the other run decides alone.
- `required_check_skipped_by_dispatch`: the message names each required check whose only results at the head are skips from a hand-started `ci.yml` run, so it never ran there. Dispatch cannot recover it, because the job runs only on a `pull_request` event: report the named checks and end the run. Nothing merged and no second run starts.
- `ci_workflow_run_timeout`: the exact-head ci.yml run stayed pending, or none appeared, within the helper's short wait. The message can also say the head already has ci.yml check runs that the run list does not show yet; the helper then started no run, so do not start one. Wait at the same head as "Wait for required checks" says, then rerun this skill from "Resolve the pull request" at the head that wait ended on.
- `missing_required_checks`: the base branch reports no required checks at all (branch protection absent or empty), so no head can satisfy it and waiting on the head cannot help. Report it and end the run. Repairing protection is the owner's decision; this skill never weakens it.
- `unknown_check_state`: a required context returned no run or an unsupported state on the exact head. If the workflow was draft-skipped, use the dispatch recovery in "Preflight checkpoint" once, read back run, workflow, ref, and head, and rerun this skill. Otherwise report it and end the run.
- `base_branch_missing`: the default branch has no remote ref, so the helper can neither compare the head with its tip nor guard an update against it. The helper takes no base argument and requires the pull request base to be the default branch, so read the default branch's remote ref, report what you observe, and end the run.
- `linked_issue_open`: the PR merged but a linked closing issue is still open after the helper's bounded poll (GitHub did not auto-close it). Never rerun the helper. Read the live pull request and require MERGED, then close the issue by hand as `completed` with a comment citing the merge commit, only when a standing user instruction or the repository instructions in force allow closing issues and the run can cite that source in the comment. Otherwise report the stop and ask the user. After a hand close, run "Finalize the parent unit" so the Project reads `Done`, then run the "Recover a merged PR" dry run and recovery with the same route flag; the recovery writes the record. The closure plan does not cover this: it closes an open issue only under its own rules (see `lib/closure-plan.mjs` and `lib/closure-walk.mjs`), and a completion record alone is not one of them.
- Every other stop, including `required_check_failed` and `merge_timeout`: report it and end the run.

Never use `--admin`, force-push, weaken repository protections, or delete a ref whose SHA differs from the merged PR head.

## Recover a merged PR

Use recovery when a prior run merged the PR but stopped before cleanup; check live state first. It accepts only a merged PR with complete required checks, closed linked issues, and `Done` Project status. A merged PR that closes no issue passes only with `--no-linked-issue`, under the same rule as in "Run the helper". It deletes the remote head only if it still points at the merged head.

If the helper exits unexpectedly after the merge step (stderr `complete-pr failed [<code>]`, or no result), never rerun it. Read the live pull request state. If it is not MERGED, report the observed state and restart from "Resolve the pull request". If it is MERGED, run "Finalize the parent unit" first, because recovery requires every linked issue closed and `Done` in the Project and the helper sets no Project status, then run the dry run below, then the real recovery. A PR that ran with `--no-linked-issue` and closes no issue has no parent unit: go straight to the dry run, passing `--no-linked-issue` again.

```text
node <skill-dir>/scripts/complete-pr.mjs <owner/repository> <pull-request-number> --recover-merged --dry-run (--handoff-file <handoff> [--children <n,...>] | --ordinary | --no-linked-issue)
node <skill-dir>/scripts/complete-pr.mjs <owner/repository> <pull-request-number> --recover-merged (--handoff-file <handoff> [--children <n,...>] | --ordinary | --no-linked-issue)
```

A dry run deletes, switches and fast-forwards nothing. Recovery posts the completion records before the branch cleanup, as the helper does, while a dry run posts none and reports `completion.dryRun`.

## Triage a merge conflict

When the helper stops with `merge_conflict` on the trusted PBI head, triage per `standards/conflict-triage.md`, which owns the preconditions, stages, stop rules, and record.

- After a verified push, end with `conflict-triaged` and do not merge. The new head needs `dod-guard:submit-draft-pr` convergence before this skill runs again, and no second review.
- If the triage stops, report it and leave the head unchanged.
- On `base_stale`, fetch the default branch again if the fetch before `start` may be old, then refresh the base with `gh pr edit <number> --base <default branch>` as `standards/conflict-triage.md` says, then start the triage again. On `default_tip_unknown`, fetch the default branch first.
- A run on the cheap model must not triage. It reports the stop with trusted head and PR number and leaves the head unchanged. Its dispatcher runs the triage.

## Finalize the parent unit

Start only after the helper returns a verified merge result. Never alter unrelated Project items. When a run with `--no-linked-issue` returns an empty `linkedIssues`, there is no parent unit: skip this section and "Check the records and close replaced issues", and report the merge and branch cleanup.

1. Read the linked parent PBI, its linked children, and their one shared Project. For a structured parent, each child must match one independently delivered and verified functional slice. No fixed child count or category set applies.
2. Finalize every linked child and every parent-level task owning implementation, wiring and end-to-end usability, code quality, or failure/recovery.
3. Resolve the Project number, item IDs, Status-field ID, and `Done` option ID once.
4. For a structured parent, rerun the same finalization command with the same `--head-sha` it passed before the merge, the pushed head every row binds to, never the merge commit, and stop on a non-zero exit.

The gate calls `evaluateConvergence` from `next-ticket/scripts/structured-workflow-proof.mjs`. It needs `records`, `tasks`, `children`, `reviewLenses`, `acceptance`, `acceptanceMatrix`, and the exact pushed `headSha`, with `outcome: "verified"`. Any other outcome stops finalization, and Project readback never replaces it. Each parent-level task owning a review lens needs `acceptanceEvidence` and `verificationEvidence` in the durable handoff, even with no child commit. Lens `wiring/usability` binds to `interactive-control` and `browser/e2e` rows, and `reliability` to `data/error` and `recovery` rows. One row cannot cover several lenses.

5. For each code-backed child, verify its pushed commit is in the verified merge. Close a still-open child only after that check.
6. Run the status runner with child item IDs first and the parent last.

```text
node <plugin-root>/skills/complete-pr/scripts/project-status.mjs <owner> <project-number> <status-field-node-id> <done-option-id> Done <child-item-id> ... <parent-item-id>
```

The fifth argument (`Done` here) is the Status name to set and the readback target, not a precondition; an item already at it prints `changed: false` and gets no write. `--help` prints this contract.

Prefer numeric REST ids: a `PVTI_` id comes only from the items list, which can lag. The runner refuses two IDs for one item.

7. If a parent or child is still Backlog, Todo, or In Progress, repair it and read it back before reporting completion.

Never set `Done` on a parent or child whose pushed commit is not in the merged head, and never close a child before step 5's check. No code enforces step 5, so this check is the only gate.

## Check the records and close replaced issues

The helper or the recovery already posted the `## Completion evidence` records. Report the delivery complete only when `completion.records` lists every linked closing issue and finalized child. A child missing from it is recorded by hand with `closure.mjs record --repository=<owner/repository> --result=<helper result saved as UTF-8> --handoff-file=<handoff> --children=<n>`. Then run the snapshot, plan and apply commands below.

**Legacy delivery.** A closed ticket that predates the structured handoff (none of the seven records in its body, no `## Implementation handoff` comment) may record its merged pull request, accepted head and merge commit alone with the command below. The owner allowed this evidence in TychoHenzen/dod-guard#1116. The command refuses, naming the reason and writing nothing, for a structured ticket, an open issue, an unmerged or wrong-base pull request, a body with no closing keyword for the issue, incomplete required checks, or an existing non-legacy completion record. A required check with no run or status on the merged head counts only when it had not run before the merge, so a pull request merged before the first required check existed is recorded, and one whose head lacks a check that had already run is refused. "Had not run" is judged on the 20 newest base-branch commits up to the pull request's base SHA, by their check runs and commit statuses, and a snapshot spends at most 120 gh reads on that scan across all its pull requests. A check seen in no commit of that window counts as not yet existing, while a scan that runs out of reads keeps the check missing and refuses. It never covers children.

```text
node <skill-dir>/scripts/closure.mjs record-legacy --repository=<owner/repository> --pull=<n> --issue=<n>
```

**Ordinary delivery.** The helper's `--ordinary` route writes this record after the merge. `record-ordinary` stays for an ordinary ticket merged without one, under the same refusals: it applies every record-legacy refusal. It also refuses a merged pull request whose body no longer declares the ordinary path or checks every criterion of the issue's own checklist, and an issue that has sub-issues. It writes the record with `ordinary` set to `true`.

```text
node <skill-dir>/scripts/closure.mjs record-ordinary --repository=<owner/repository> --pull=<n> --issue=<n>
```

After either command, run the snapshot, plan and apply commands below; a legacy or ordinary record is judged by the same live readback as any other.

```text
node <skill-dir>/scripts/closure.mjs snapshot --repository=<owner/repository> --output=<file>
node <skill-dir>/scripts/closure.mjs plan --snapshot=<file>
node <skill-dir>/scripts/closure.mjs apply --snapshot=<file>
```

Run `snapshot`, `plan`, and `apply` one at a time and check each exit status before the next. Never chain them. `snapshot` reads every Project item and can run for several minutes. When your foreground limit is shorter, start it with `node <skill-dir>/scripts/run-detached.mjs start <state-dir> -- node <skill-dir>/scripts/closure.mjs snapshot ...` and wait on that state directory as "Run the helper" says; its exitCode is the snapshot's. If any of them exits non-zero, stop and report its error. Never plan or apply on an older file: `plan` and `apply` read only the snapshot file, so a snapshot taken after a failed record write gives a `completion evidence missing` hold with exit 0, not an error. The snapshot, holds such as `child #N readback missing` and `issue #P readback missing`, and `unverified-closed` scope are defined in `standards/project-workflow.md`. `plan` is read-only. `apply` closes each planned issue with its `state_reason` (`completed` or `not_planned`). It stops with the observed partial state on a readback disagreement, and a rerun finishes the rest. Report each hold with its reason.

When the merged PR closes a child of an open epic, the helper closes only the child. The epic stays open and `plan` and `apply` list it under `holds` with the sub-issues that are still open; that hold is expected, so report it and do not close the epic by hand. Read `holdSummary` first, then the full `holds` list only for an issue you act on. `apply` prints `applied` and `repaired` before the plan.

When a merged PR's issue is closed as completed and its own completion record verifies (acceptance rows done, required checks passed, merge commit matching), `apply` sets the Project item to Done even if Finalize step 6 never ran. This is the backstop for a stopped finalization: it lists the issue under `repaired`, never posts a second comment, and refuses when the live issue was reopened or its close reason is no longer `completed`. A completed close with no record stays reported and is left to this skill.

## Close delivered issues for goal-sdlc

When `dod-guard:goal-sdlc` delegates its start-of-run cleanup, run only this section. Resolve no PR and merge nothing. Use goal-sdlc's snapshot or run `closure.mjs snapshot`; if snapshot exits non-zero, stop and report its error, and never plan or apply on an older file. Then plan and apply; apply also sets Project `Done`, including on an issue already closed whose status write stopped. Report closes, status repairs, holds, `unverified-closed` reports, and any stop. Make no other issue or Project write.

## Result

Report the PR, heads, merge commit, issue state, branch deletion, Project readback, records, and closures.
