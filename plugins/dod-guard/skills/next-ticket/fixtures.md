# Next-ticket resume and worker fixtures

These are manual behavioral fixtures for the instruction-only parts of the
skill, plus the `resume-state.mjs` command they call. Run the skill against each
situation and compare its decisions and mutations with the expected result. Use
a disposable issue and branch for GitHub writes. Record observed results
separately from these expectations. `restart-branch.mjs` has its own tests in
`scripts/restart-branch.test.mjs`.

## Shared setup

The issue is open and In Progress. The branch `codex/<issue>-<slug>` exists on
origin. The author login is the authenticated user. Tip date is the committer
date of `origin/<branch>`. Ahead is the commit count of
`origin/<default>..origin/<branch>`. When the branch also exists locally, the
skill passes the local tip, its date and ahead count, plus the unpushed count
`origin/<branch>..<branch>` and the behind count `<branch>..origin/<branch>`.
It passes the checkout as `--root` and the default branch as `--default`, so
the command can read the subjects of the classified tip's commits since
`origin/<default>` and after its newest restart commit. It passes the issue
body as read back from GitHub as `--body-file`, so the command can run the
post-push proof on a handoff that names the tip. Each step plan below
names a `Commit:` subject, and each task's commit carries its plan's subject.

## Resume classification

| Case | Input | Expected `resume-state.mjs` output | Expected skill action |
|---|---|---|---|
| Live handoff | The newest handoff by the author states a `headSha` that is a prefix of the tip, and the post-push proof passes on it at the tip. Step plans may also exist. | `live-handoff` | Stop `resume-live-handoff`. Report that `dod-guard:submit-draft-pr` owns the issue. Change nothing. |
| Live handoff with a failing row | The handoff names the tip, and the post-push proof reports only `R4 has non-passing status failed`. | `live-handoff` | Stop `resume-live-handoff`. `dod-guard:submit-draft-pr` writes the row to the issue and routes a fix. Change nothing. |
| Row planned after the push | The handoff names the tip, and refinement then added criterion AC-6 with planned row R11 to the body. | `stale-handoff`, remainder `planned row R11 has no acceptance matrix row` and `acceptance matrix: missing passing acceptance row for AC-6` | Observe every planned row at the tip, rebuild the handoff there with `--previous-handoff-file`, update the one comment, and run post-push at the tip, which exits 0. Commit and push nothing. Stop `resume-handoff-rebuilt`: `dod-guard:submit-draft-pr` owns the issue. |
| Row at an older head | The handoff names the tip, but its row R4 is bound to an older commit. | `stale-handoff`, remainder `acceptance matrix: R4 is bound to head <older>, expected <tip>` | Rebuild as in the case above, with every row observed at the tip. |
| Failing row beside a stale line | The handoff names the tip, holds R4 failed, and lacks R11, which the body planned after the push. | `stale-handoff` | Rebuild as above. Post-push then exits 1 on R4: stop as "Evidence records" says. The next resume reads `live-handoff`. |
| Stale handoff, local branch behind | The handoff names the origin tip and is stale. The local branch is one commit behind it (`--unpushed=0 --behind=1`). | `stale-handoff` at the origin tip | Switch, fast-forward with `git merge --ff-only origin/<branch>`, and confirm `git rev-parse HEAD` equals the tip before observing any row. A HEAD that still differs stops the rebuild. |
| Stale handoff and a replaced plan | A stale handoff names the tip, and step plan 6 replaced plan 5 after the tip. | `stale-handoff` | Rebuild. Never restart the branch. |
| Handoff at an older head | The handoff names a commit that is not the tip. | `resumable` | Continue on the branch. |
| Superseded | Step plan 5 predates the tip and plan 6 for the same task postdates it. The branch holds a commit whose subject is the plans' `Commit:` line, and plan 6 has no `Base:` line naming the tip. Ahead is 3. | `superseded`, reason names comment 6 and that commit's subject | Post one `## Superseded branch` comment with the `Branch:` and `Reason:` lines and read it back. Run `restart-branch.mjs`. It commits the default branch's tree with the superseded tip and `origin/<default>` as parents, so `git merge-base --is-ancestor origin/<default> HEAD` exits 0. Push it as a fast-forward. Delete, reset, and force-push nothing. |
| Replaced plan for a task with no commit | The branch holds the commits of T1 to T3. Only T4's plan was posted again after the tip, and no commit carries T4's subject, though T3's commit changed a file T4's plan names. | `resumable` | Continue. The work for T1 to T3 stays on the branch. |
| Replacement that builds on the tip | Plan 6 replaces plan 5 for a task whose commit the branch holds, after the tip, and its `Base:` line names the tip's SHA. | `resumable` | Continue, and implement plan 6 on top of the branch's commits. |
| First plan for a missing task | Only one plan exists for a task, dated after the tip. | `resumable` | Continue. A first plan is not a replacement. |
| No work on the branch | A replacement plan postdates the tip and ahead is 0. | `resumable` | Continue. There is nothing to supersede. |
| Unpushed superseded work | Origin ahead is 0. The local branch holds 2 unpushed commits, one of them the task's commit, and plan 6 for the same task as plan 5 postdates the local tip. | `superseded`, reason names comment 6 and the local tip | Restart as in the Superseded case. The superseded commits stay in history and are pushed under the restart commit. |
| Diverged branch | The local branch holds unpushed commits and lacks commits that origin has. | exit 2, `have diverged` | Report the failure. Do not guess a tip. |
| Replacement by a stranger | The newer plan comes from a login with association NONE. | `resumable` | Continue. Only the author or an OWNER, MEMBER, or COLLABORATOR counts. |
| Restart rerun | The superseded case, after the restart commit is pushed. | `resumable` | Continue. The restart commit postdates every plan, so the next resume does not restart again. |
| Replaced again after a restart | The task's only commit with its subject predates the restart commit, and a plan for the task is posted again after the restart. | `resumable` | Continue. A commit before the newest restart holds no work on the branch. |
| Dirty restart | The restore leaves a difference from the default branch. | not applicable | `restart-branch.mjs` exits 1 with `restart-not-clean` after it restores the superseded tip's files, so `git status --porcelain` is empty. Stop and report. Commit nothing. |
| Restart on another branch | The checked-out branch is the default branch or another issue's `codex/` branch. | not applicable | `restart-branch.mjs` exits 2 before it restores anything. Report it. Commit nothing. |
| Usage error | `--ahead=-1`, or a comments file that is not a JSON array. | exit 2 with the usage line | Report the failure. Do not guess a state. |

## Plan drift

The `plan-drift.mjs` command checks the newest accepted plan of each task in the issue body's `task-list` record at `origin/<default>` after the fetch.

| Case | Input | Expected `plan-drift.mjs` output | Expected skill action |
|---|---|---|---|
| Moved file | a File line names a file a commit on the default branch moved after the plan was posted | exit 1, remainder `step plan <task> names <path>, which a commit after the plan removed or moved off the default branch` | Stop `step-plan-missing`, name the task, change nothing. |
| File to be created | a File line names a path no commit removed | exit 0, `verified` | Continue to action 1. |
| Replaced plan | a newer accepted plan for the stale task names the new path | exit 0 | Continue. |
| Proxy check lost its files | a proxy scope no longer exists at the ref | exit 1, remainder ends "searched no file" | Stop `step-plan-missing`. |
| Branch exists | a `codex/<issue>-*` branch exists (Resume or Adopt) | not run | Skip the command. |
| Behind or dirty checkout | the main checkout is behind `origin/<default>` or has pending changes | the same output as a clean checkout | None. |
| Dropped task | a stale accepted plan for a task the `task-list` record no longer holds | exit 0 | Continue. |
| Listed task without a plan | a listed task with no accepted comment, or only one headed with extra words such as `## Step plan: task-1 (v2)` | exit 1, remainder `step plan <task> has no accepted comment headed '## Step plan: <task>'` | Stop `step-plan-missing`. |
| Submodule | a proxy scope covers a submodule | the submodule's files at the recorded commit are searched | None. |
| Submodule commit absent | the checkout does not hold a submodule's recorded commit | exit 1, remainder holds "was not searched: commit" | Initialize or fetch the submodule and rerun once. |
| Usage error | a missing option, an unknown ref, or an unreadable `task-list` record | exit 2 | Report the message. |

## Worker identity

| Case | Input | Expected result |
|---|---|---|
| Own worker listed | `ListAgents` shows the worker dispatched for task-2 and no other agent. | The owner matches it by task id and continues. It does not treat the shared sender address as a second writer. |
| Dispatcher listed | `ListAgents` shows the owner's dispatcher and the owner. | Neither counts as a peer. Work continues with exclusive write access. |
| Unexplained writer | `ListAgents` shows a running agent that is neither the owner, its dispatcher, nor a worker dispatched for a task. | Report that agent by id to the dispatcher. Change nothing. |
| Stale background wait | An agent reports that it waits on its own background work. | Treat it as live. List running agents, stop it with `TaskStop`, confirm it is gone, then dispatch a replacement. |
