# Conflict triage

When a PBI branch cannot take the default branch because of merge conflicts,
the delivery workflow triages the conflicts instead of stopping. This standard
owns the triage rules. `standards/model-routing.md` owns the tiers, the tier
agents, and how cheap-tier output is verified; this standard names only the
tier each stage uses. `dod-guard:complete-pr` owns the trigger.

## Trigger and owner

The triage runs when the `dod-guard:complete-pr` helper stops with
`merge_conflict` on an open pull request whose head is the trusted PBI head.
It also runs when `dod-guard:fix-pr-review` stops with `merge_conflict` before
its first edit. It also runs on the draft that `dod-guard:submit-draft-pr`
reports with `merge_conflict`, as "Before the draft exists" says. The trusted
head is the head that run revalidated, and the run's dispatcher runs the
triage as its own stage. It never runs for a fork head, a base other than the
default branch, or a pull request that is not open. The thread that runs
`dod-guard:complete-pr` owns the triage, unless that run is on the cheap
model: a cheap-model `dod-guard:complete-pr` run stops at `merge_conflict` and
reports the stop to its dispatcher, which runs the triage as its own stage.
When `dod-guard:goal-sdlc` runs it, that thread is the
`dod-guard:stage-standard` stage worker at the standard tier, as
"Who dispatches" in `standards/model-routing.md` says.

The git steps run through `scripts/conflict-triage.mjs` in the complete-pr
skill directory. Keep its state file and every input file in the caller's
scratch directory, outside the repository:

```text
node <complete-pr-dir>/scripts/conflict-triage.mjs start --state <file> --repository <owner/repository> --pull <number> --trusted-head <sha> --generators <file>
node <complete-pr-dir>/scripts/conflict-triage.mjs verify --state <file> --decisions <file>
node <complete-pr-dir>/scripts/conflict-triage.mjs regen-check --state <file> [--expect-clean]
node <complete-pr-dir>/scripts/conflict-triage.mjs commit --state <file> (--message <text> | --amend)
node <complete-pr-dir>/scripts/conflict-triage.mjs push --state <file>
node <complete-pr-dir>/scripts/conflict-triage.mjs abort --state <file>
node <complete-pr-dir>/scripts/conflict-triage.mjs record --state <file> [--decisions <file>] [--answers <file>] [--verification <file>] [--merge <sha>] [--stop <file>]
```

A result with a `stop` field is a stop under "Stop rules" below. `start`
writes the state file before it merges and saves its own stop there, so
`abort` and `record` work after any `start` stop. `record` takes the stop and
the merge SHA from the state file unless `--stop` or `--merge` names them.

## Before the draft exists

A branch that conflicts with the default branch before its draft exists is
not a stop. The triage needs an open pull request, so the draft comes first.

- A stage that merges the fetched default into the branch before any pull
  request exists runs `git merge --abort` on a conflict, checks that
  `git status --porcelain` is empty and the head is unchanged, and carries on
  to `dod-guard:submit-draft-pr`.
- `dod-guard:submit-draft-pr` finds the conflict with
  `git merge-tree --write-tree --name-only`, opens the draft on the unmerged
  head, writes no `## Preflight checkpoint`, names the conflict under
  `Remainder`, and ends with `merge_conflict`, which reports the pull request,
  the head and the conflicted paths. It runs on the cheap tier, so its
  dispatcher runs the triage on that draft as its own stage.
- After the push, a structured PBI's handoff is rebuilt at the new head as
  "After a push" says. Then the draft goes through `dod-guard:submit-draft-pr`
  update mode, which writes the checkpoint there.
- A failure that keeps the draft from being opened stays that stage's own
  stop, and its report adds the conflicted paths. When the triage stops, the
  repository owner decides as "Stop rules" says, the draft stays open and
  unmerged, and the run resumes as the bullet above says once a merge commit is
  pushed.

## Preconditions

Before any write, `start` checks that the pull request is open, its head is in
this repository, and its base is the default branch. The checkout must be on
the head branch at the trusted head, the pull request head must equal the
trusted head, no merge may be in progress, and the worktree must be clean.
Commit classified in-scope pending paths first, as `dod-guard:complete-pr`
says. Fetch the default branch once, immediately before `start`, so the base
commit is local and `origin/<default branch>` is current. `start` records the
pull request base SHA as this run's base. During the run, never fetch the
default branch again, rebase, or force-push. Before claiming the triage, check
that no other run holds the same pull request, branch, or stage.

`start` compares the pull request base SHA with the local
`origin/<default branch>` tip. It tests equality only, not ancestry, so it
trusts the fetch above. A different SHA stops with `base_stale`. A clone without
that tracking ref stops with `default_tip_unknown`. After `base_stale`, fetch
the default branch again if the fetch may be old. Then run
`gh pr edit <number> --base <default branch>`, read the pull request back until
its `base.sha` equals the tip, and run `start` again with a new state file.

## Generated paths

A path is generated only when the target repository's instructions declare its
generator. Read the declarations from the repository's `AGENTS.md` or
`CLAUDE.md` and pass them to `start` as a JSON list of
`{"paths": ["<glob>"], "command": "<generator command>"}`. `start` requires
the list; pass `[]` when the repository declares no generator. Never infer a
generator from a path name. A conflicted generated path is never hand-merged:
its decision is `regenerate`. A conflicted path that announces it is generated
but matches no declared generator stops the run. A merge may conflict in any
number of declared generated paths: they are left out of the 8 paths a triage
judges, and the record gives them one line together.

## Stages

`start` merges the recorded base with `git merge --no-ff --no-commit`, then
runs `git submodule update --recursive -q`, because the merge moves each
submodule pointer in the index but leaves the submodule's own checkout at the
trusted head's commit. The update moves every initialized submodule to the
commit the merge records, so a later `git add -A` over the whole tree cannot
stage the trusted head's pointer by mistake. The update never initializes a
submodule that the checkout left uninitialized. When git cannot move a
submodule, `start` aborts its merge and stops with `submodule_update_failed`
and git's reason. `start` then classifies each conflicted path as `source`,
`test`, or `generated`, and when `start` finishes without stopping, it saves
the submodule pointers that the merge recorded in the state file. A
`binary`, `modify-delete`, `unclassified`, or `undeclared-generated` path stops
the run before any stage below. A path is `unclassified` when its conflict is
neither a content conflict nor a modify-delete conflict. Examples are a path
that both sides deleted or renamed, and a symlink or submodule entry, since
neither holds text to merge.

1. **Plan** (standard tier, `dod-guard:read-standard`). For each conflicted path,
   return questions as text; the owning thread writes them to a scratch file
   outside the repository. Each question has an id, the paths and hunks, the
   intent sources to read, and a risk note.
   Intent sources are the PBI acceptance criteria, the pull request body, and
   the commit messages on each side.
2. **Investigate** (cheap tier, `dod-guard:read-cheap`). Only questions that
   need reads beyond the conflicted hunks go to investigators. Each answer
   cites a path and line and gives no verdict. A question the hunks answer
   goes straight to the judge. Verify the answers as
   `standards/model-routing.md` says before the judge reads them.
3. **Judge** (standard tier, `dod-guard:read-standard`). Return one decision per
   path: `take-branch`, `take-base`, `combine`, `regenerate`, or `stop`, each
   with its basis and question ids. State each basis once and cite it by id,
   because several paths usually rest on the same contract. A decision with no
   basis is `stop`. The owning thread writes the judgement to the decisions
   file that `verify` and `record` read, as one JSON object:
   `{"bases": [{"id": "B1", "text": "..."}], "decisions": [{"path": "...",
   "decision": "combine", "basis": "B1", "questionIds": ["Q1"]}]}`. A
   decision whose basis names no stated basis, or a basis with empty text,
   counts as no basis.
4. **Apply**. The owning thread first runs `apply-exact --state <file>
   --decisions <file>`. Git stages and checks the exact blob for each
   `take-branch` or `take-base` decision. Do not copy or edit those paths
   by hand. If the file needs edits from both sides, judge it as `combine`.
   Only `combine` paths go to the cheap-tier `dod-guard:stage-cheap` applier.
   Edit and stage those judged paths individually, never with `git add -A`. A test expectation
   changes only when the decision cites a clear contract that shows it is
   stale, under the stale-test rule in `standards/working-defaults.md`.
   After the judged paths are staged, run each declared generator whose paths
   conflicted, then run `regen-check`: every change must be a declared output.
   Stage the outputs, run the generator again, and run `regen-check
   --expect-clean`: the second run must change nothing.
5. **Verify** (the owning thread). Run `verify` with the decisions file. It
   checks that no path is unmerged, no conflict marker remains, `git diff
   --check` is clean, every decision is visible in the staged result, and
   every submodule pointer is the one the merge produced. No decision covers
   a submodule, so a pointer that differs, such as the trusted head's commit
   staged by a whole-tree add, is a problem to repair, never a resolution.
   Then run `commit`, which records the two-parent merge commit locally, and
   run the target repository's full validation set from its instructions on
   that commit.

Run each stage at its tier as `standards/model-routing.md` says, and name the
stage, tier, model, and effort in every progress message. One repair is
allowed when verification fails and a clear contract shows what is stale:
repair, stage, run `commit --amend`, and verify again. A second failure stops
the run. It is never escalated to another tier, because the stop guards git
state and push provenance.

## Stop rules

Stop without a push when:

- both sides change the same behavior and no intent source says which wins;
- a path is modified on one side and deleted on the other;
- a binary path conflicts;
- a generated path has no declared generator;
- more paths need judging than one record holds (12), or one of them is
  longer than 160 characters (`oversized_conflicts`, which `start` reports
  after it aborts its own merge); a declared generated path is not judged,
  so it does not count;
- a judged decision has no basis, or is `stop`;
- verification fails a second time;
- the pull request base SHA differs from the default branch tip (`base_stale`), or the clone has no tracking ref for it (`default_tip_unknown`);
- git cannot move a submodule to the commit the merge records
  (`submodule_update_failed`, which `start` reports after it aborts its own
  merge);
- the pull request head or base changes during the run.

On a stop, run `abort`. It runs `git merge --abort` only when `MERGE_HEAD` is
this run's recorded base, then moves each initialized submodule back to the
commit the trusted head records. When git refuses that move, for example
because a submodule holds its own edits, `abort` reports
`aborted-submodules-stale` and leaves those edits in place, and the owner
decides what to keep before running `git submodule update --recursive`. Never
run `git reset`, `git stash`, `git checkout --`, or a push to undo work. Report the paths, the reason, and the decision needed.
The remote pull request head stays unchanged.

A stop after `commit` leaves the merge commit on the local branch, and `abort`
cannot undo it. The commit stays, and the next `start` on that checkout stops
with `own_merge_pending`, naming the merge commit and its parents. The decision
needed: when the pull request head and base are unchanged and the full
validation set passes on that commit, run `push` with the same state file;
otherwise the repository owner returns the branch to the trusted head with
`git reset --keep <trusted head>`, which the triage itself never runs.

## Push provenance

`push` re-reads the pull request immediately before pushing. The head must
equal the trusted head and the base must equal the recorded base. The commit
must have exactly two parents: the trusted head, then the recorded base. It
pushes without force as a fast-forward and reads the remote head back, which
must equal the merge commit. A rejected push stops. Any other push failure is
read back and retried once with the identical command. Any mismatch stops with
the expected and observed SHAs.

## Record

`record` renders the `## Conflict triage` section. `--answers` holds a JSON
list of entries with `id`, `fact` and `citation`, and `--verification` a JSON
list of entries with `name` and `result`, each field a string. `record`
refuses any other shape with exit 2 and a message that names the expected
list.

An ordinary-path pull request has no handoff comment, and posting one would
move its issue to the structured path ("Choose the path" in
`standards/project-workflow.md`). Post its section as one pull request
comment that starts with `## Conflict triage`, and update that comment after
a second conflict merge instead of adding another. Check it with
`github-text-check --kind=comment` and write the named parts shorter when it
is over the cap. The rest of this section is for a structured PBI.

Add one `## Conflict triage` section to the PBI's single `## Implementation
handoff` comment, rendered by `record`. When the comment already holds one,
replace it and never add a second: a second conflict merge's record replaces the
first, whose merge commit stays in the branch history. A handoff rebuild copies
the section and the `## Preflight checkpoint` unchanged, and refuses two triage
sections. The section lists the base SHA, the merge SHA, the stop reason when
there is one, each basis once, one line per judged path with its class,
decision, basis id and question ids, one line for the generated paths
together, the investigator answers used, and the
verification results. Each count and line has a limit in `TRIAGE_LIMITS`
(`lib/triage-limits.mjs`): 3 bases, 4 answers, 5 verification results, and 240
characters per line. `record` refuses a record over any limit with exit 1 and
prints the problems: write the named parts shorter and rerun it, never cut
them. Write the section into the comment, check the whole comment with
`github-text-check --kind=handoff` as `standards/github-request-discipline.md`
says, and only then update the comment. Write no local ledger.

## After a push

After a verified push, `dod-guard:complete-pr` ends with `conflict-triaged` and does not
merge. The acceptance matrix and required checks are not current at the new
head. For a structured PBI, the thread that ran the triage first rebuilds the
handoff at the new head by step 1 of "Rebind the handoff" in
`skills/fix-pr-review/SKILL.md`, observing every row again there, because update
mode's post-push proof stops on rows bound to the old head. That step's rebuild
carries both the `## Preflight checkpoint` and the `## Conflict triage`
section. The PBI then re-enters `dod-guard:submit-draft-pr` convergence on the
new head. Its next owner is `dod-guard:fix-pr-review` again when its stop
started the triage, `dod-guard:review-pr` when the pull request has no review
yet, else `dod-guard:complete-pr`. A pull request gets one review: a merge
commit on a reviewed pull request gets fresh checks, never a second
`dod-guard:review-pr`. The triage posts no review request to Codex.
