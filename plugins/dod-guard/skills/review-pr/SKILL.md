---
name: review-pr
description: Review a GitHub pull request and post one comment-only review with GH-<id> findings and a merge recommendation. Use when the user asks to review, critique, or check a pull request by number or URL, or asks whether one is ready to merge. Prefer it over a generic code review for any GitHub pull request. Loads the linked PBI first, then runs the quality-guard scanner and four reviewer agents.
argument-hint: "[PR URL or number; default: the open PR for the current branch]"
---

# Review PR

Review the files a PR changes, adding what the scanner cannot judge: correctness, PBI acceptance, wiring, and failure handling. Post one comment-only review. Never edit files, approve, mark ready, merge, or close anything. `dod-guard:fix-pr-review` owns fixes.

## Ground rules

- Read `standards/working-defaults.md` and `standards/github-request-discipline.md`. Stricter rules here win. Resolve the repository per "Resolve the repository and Project" in the second one.
- Pass every script flag as its own native argument, per the [command-composition contract](../../docs/command-composition.md).
- Read files with the Read tool, search with Grep and Glob, and list a directory with Glob. A shell `grep`, `cat`, `head`, `tail`, `sed`, `find` or `ls` run as the first command can be blocked by a hook and fail, so use a shell only for the commands this skill names.
- Resume from files, never from memory. When your brief names the scratch directory of an earlier owner of this same review and its name carries this PR and head, trust its files: rerun steps 1 to 4, which are deterministic, reuse `plan.json` when it exists, run `pending` at Investigate and dispatch only the batches it lists, and at Judge dispatch only the lenses without a valid `judge-<lens>.json`. Never reuse a directory whose name carries another head.
- Use one scratch directory outside the repository, named `review-pr-<pr-number>-<first 12 characters of the head SHA>` under the session scratchpad, else the OS temp directory, once step 1 has fixed the head. Create it when it is absent. When it already exists and your brief names it as the earlier owner's directory, resume from it under the rule above. When it already exists and your brief does not name it, stop and report its path: never reuse it silently and never delete it, because its files may belong to a run you cannot vouch for. Save every file this review writes in it: reviews, slots, scan, violations, plan, batches, answers, briefs, results, merge, payload, comments. The planner, the four lens judges and the merge pass are read-only and create no file, so the main thread writes the plan, results and merge files from their returned text. Only an investigator batch writes a file: the one answers file its brief names, in the answers directory. After posting, delete only the files this review wrote in that directory, including those an earlier owner of a resumed run wrote under its name, and then the directory, and never delete a path outside it or a file the review did not write. Leave any other file in place and name it in the report.
- `<skill-dir>` is `${CLAUDE_PLUGIN_ROOT}/skills/review-pr` in Claude Code and this file's directory in Codex.
- "Stop" means: post nothing, name the cause, name the one next action for the user or dispatcher when this skill gives one, and report to the dispatcher, which does not rerun the review stage. Never run that action yourself; a new review runs only when the user asks.

## 1. Resolve the PR and PBI

1. Take a PR URL or number. With none, use the open PR whose head is the current branch. Stop if there is none.
2. Require local HEAD to equal the PR head SHA and `git status --porcelain` to print nothing, because the scanner and reviewers read the working tree. Never switch branches, stash, or create a worktree. Otherwise stop:
   - HEAD differs: name both SHAs and report `gh pr checkout <n>` (the PR number) for the user to run from a clean tree.
   - Pending paths: list them and report that the user must commit or discard them first; suggest no stash.
3. Load the parent PBI, with its acceptance criteria and sub-issues, from the PR's closing issue or the issue in the branch name `codex/<issue>-<slug>`. Stop and name the missing PBI if none resolves.

## 2. One review per PR

```
gh api --paginate --slurp "repos/{owner}/{repo}/pulls/{n}/reviews?per_page=100"
node "<skill-dir>/scripts/review-findings.mjs" existing --reviews=<reviews.json>
```

Save the reviews first. If the result is `found: true`, report that review's recommendation, `headSha`, and `url`, then stop. The one exception is a review this run posted at the reviewed head: the readback that step 6 requires after a failed or ambiguous post, and a rerun of step 6 after a stop between the review post and its whole-file comments. A found review whose `headSha` equals the reviewed head is the posted review, so continue at "Post the whole-file comments" in step 6 with its `reviewId`, using the run's saved `<file-comments.json>`, and make no second POST. A found review at any other head still stops the run. Later commits, including fix-pr-review remediation, never start another review unless the user asks.

## 3. Diff and slots

```
git diff --unified=0 --no-ext-diff --no-color --src-prefix=a/ --dst-prefix=b/ <merge-base> HEAD
gh api "repos/{owner}/{repo}/issues/{n}"
gh api --paginate --slurp "repos/{owner}/{repo}/issues/{n}/sub_issues?per_page=100"
node "<skill-dir>/scripts/review-findings.mjs" slots --diff=<unified0.diff> --pbi=<pbi.json> --sub-issues=<sub-issues.json> --out=<slots.json>
```

Diff against the merge base with the PR base branch. The explicit prefixes override user git config. Scripts read changed files, added lines and removed lines from this diff alone.

Slots are `file:<path>` per changed file with an added line, then per deleted file, whose slot text ends in `(deleted)`, then per file that changes without an added line, in diff order, whose slot text says what changed: `(only removes lines)`, `(renamed from <old path>)`, `(copied from <old path>)`, `(mode changed from <old> to <new>)`, `(added, no lines to show)` for an added image or empty file, or `(changed, no lines to show)` for a replaced image; there is no text to read on such a slot, so the planner asks what the change could break, such as whether anything still uses a renamed file's old path. Then `criterion:<n>` per checkbox under `## Acceptance criteria` (checked or not), and `sub-issue:<owner/name>#<number>` per linked sub-issue. A PBI without sub-issues is valid. Slots are fixed: the planner cannot add, drop, or rename one. Generated files (paths with a `dist`, `dist-test`, or `node_modules` segment) and `.uid` or `.import` sidecars are skipped before slots are numbered; a diff with only such files, or with no changed file, stops with "The diff names no changed files". Stop on a script error.

## 4. Scan

```
claude plugin list --json        (Claude Code)
codex plugin list --json         (Codex)
node "<skill-dir>/scripts/review-findings.mjs" scan --client=<claude|codex> --registry=<plugins.json> --root=<repository> --out=<scan.json> --base=<full 40-character merge-base SHA>
node "<skill-dir>/scripts/review-findings.mjs" violations --scan=<scan.json> --diff=<unified0.diff> --out=<violations.json>
```

Save the client's plugin list and check its exit status. Write it from a POSIX shell (`claude plugin list --json > plugins.json`), or in PowerShell with `claude plugin list --json | Out-File -Encoding utf8 plugins.json`. `scan` also reads the UTF-8 BOM and UTF-16 BOM that Windows PowerShell 5.1 `>` writes, and refuses any other encoding with the file path in its message. `scan` finds the installed quality-guard from it. Stop if quality-guard is missing or the scan fails. When the Claude list shows it disabled or absent, the scan error ends with the one command to run, `claude plugin enable <id>` or `claude plugin install quality-guard@<marketplace>`: report that command verbatim for the user or dispatcher to run, and never enable or install the plugin yourself. When the installed quality-guard is older than the version `scan` needs (`NEEDED_SCANNER_VERSION` in `scripts/lib/scanner-version.mjs`), `scan` stops before it scans and names the installed version, the needed version, and for Claude the command `claude plugin update <id>`: report that message verbatim and never update the plugin yourself. A change that makes the review pass the scanner a newer option raises that version in the same pull request, and CI's plugin configuration check fails until quality-guard's own version is at least as high. Never guess a cache path. The scan covers the whole repository, since a changed-files-only scan would call every export dead. It skips the checkout's gitignored paths, so build output such as `dist-test/` is never judged.

`scan` then applies the repository's own gate floors and prints what they removed. The scanner reads line widths (Biome, `.editorconfig`, ruff) itself, from the merge base's tree, so `scan` leaves `line-length` findings as the CI gate sees them and a pull request that raises a width cannot hide a long line. Each `--rule-block-on=<rule>:<severity>` flag that a `.github/workflows/*.yml` step running `quality-pr-gate.mjs` passes removes that rule's findings below the severity; comment lines are ignored. The gate's global `--block-on` is not applied. The scan also honors excludePaths and registeredAttributes from the merge base's .quality-guard.json, the same file the CI gate reads, so both judge one scope and a pull request that edits that file cannot hide findings from its own review. Never pass gate flags to `scan`: it takes only `--client`, `--registry`, `--root` (the repository), `--out`, and `--base`, and reads the rest from the repository.

`--base` is required: pass it the full SHA of the merge base the diff uses, because `scan` stops with usage without it. `scan` then scans that commit too and compares the two scans with the installed quality-guard's own PR gate code, so a finding counts as added by the pull request exactly when the gate's comparison says so. The scope stays the whole repository: a gate that judges only part of it, through `--root`, never sees findings outside that part. Each finding the merge base already had gets `"existing": true`, including one in a renamed file and one that moved from another changed file, and the mark carries into `violations.json`. A matched finding that got worse (higher severity or a larger measure, such as a longer function) is not marked and counts as the pull request's own. `scan` prints the counts as `baseline`: `base`, `existing`, and `fresh`. A quality-guard too old to have the PR gate stops the scan with the file it lacks; report that the user should update quality-guard.

Structural rules cover each whole changed file, but a finding the merge base already had is info only (step 6). Line-level rules (`line-length`, comment rules) cover only added lines. `violations` numbers S1..Sn only the in-scope findings not marked `existing`.

## 5. Plan, investigate, verify, judge, merge

Follow the plan/investigate/judge split in `standards/model-routing.md`. In Claude Code, use the Agent tool at each stage's model and effort. In Codex, use the `dod_guard_*` agents in `.codex/agents/`. If they are missing, spawn an explorer with the full definition from `<plugin-root>/agents/` and record the stage as "requested, not pinned".

Every stage's brief carries the owner's request verbatim. Read it as `standards/pbi-format.md` says under "Finding the owner's request". When it is not recorded, the brief says `Owner's request: not recorded`, and the feature reviewer rules on the criteria alone and says so in each ruling. Besides the request, the planner and the judges share one brief: PR number and URL, base and head SHAs, slots file, diff path, violations file, PBI criteria and sub-issues verbatim, the pull request body's verification results verbatim, and the governing AGENTS.md and CLAUDE.md paths. The verification results are where a rendered frame or an owner check is recorded, so a judge can cite one. An investigator's brief is the one that "Investigate" describes. The criteria are the refiner's reading of that request, as `standards/pbi-format.md` explains under "The owner's request is the standard". So the planner writes each criterion slot's question to ask what the final code does about the thing the request asks for, and the judges decide whether the pull request delivers the request.

### Plan

One foreground `dod-guard:read-standard` planner returns a JSON array with one entry per slot, copying slot ids exactly. Each entry has `slot` and either `questions` or `excluded`, never both.

- A question has `id` (unique across lenses), `lens`, `question`, `files` (never empty), and `risk`, a text that names the targeted risk. `check-plan` refuses a question without `risk`.
- A question is neutral. It asks what the code, test or document shows and names no suspected defect, expected answer or verdict. Its `risk` names the failure the question probes, never a conclusion about it.
- For each parser, regular expression or matcher the pull request changes, add one neutral question for `review-pr-reliability`: which inputs does it accept and reject at its edges? Give that question `"edge": true` and put it on the slot of the file that holds the parser, expression or matcher. Edge questions come on top of the sizing below and do not count toward the 2-question limit, so their slot takes questions, never an exclusion.
- A slot holds at most 2 questions, and a question is at most 240 characters, except a scanner check question, which holds every violation of its file. Besides edge questions, the one exception to the 2-question limit is a plan with fewer slots than half the lenses, such as a diff that only trims kept files, with one criterion: its slots may hold as many questions as covering every lens needs.
- Sizing: with at most 3 file slots, ask one question per lens in total, placed on the slot that lens most concerns, and give every other slot one exclusion with its reason; otherwise ask at most 2 per slot.
- An exclusion is one object, `"excluded": { "lens": "review-pr-hygiene", "reason": "..." }`, never an array. It takes the whole slot out of investigation, and its `lens` names the one judge that rules on the slot, `FINDING` when the reason does not hold; no other lens sees the slot. A criterion that read-only review cannot settle, such as CI on the merge commit or a marketplace refresh, gets one exclusion with that reason for `review-pr-feature`, never placeholder questions: an `unanswered` question never counts as passing.
- The lenses are `review-pr-feature` (F), `review-pr-design` (D), `review-pr-reliability` (R), and `review-pr-hygiene` (H). Write each in `lens` as shown. The build also accepts the `dod-guard:` prefix the Agent tool takes and reads it as the bare name; it refuses any other name. Each lens needs at least one question or exclusion in the plan, not one on every slot.
- For a file slot with an in-scope `high` violation in `violations.json`, ask exactly one scanner check question, with a `scanner` array naming every S id of that file. Ask none for a file whose violations are all `medium` or `low`: they are kept as actionable minor findings without a scanner check. It asks whether the violation shows at the reviewed head, whether the repository itself excludes the path, and whether the rule's own condition holds; generated paths are already skipped. The build refuses a question whose `scanner` is not an array of S ids, sits in a slot that is not a file slot, or names an unknown S id or one from another file. It also refuses two scanner questions in one file slot and a question that omits an S id of its file. Put each covered violation's rule, line, and message text in the question itself, so an investigator never needs the scanner output.

After the planner returns, run: `node "<skill-dir>/scripts/review-findings.mjs" check-plan --slots=<slots.json> --violations=<violations.json> --plan=<plan.json>`. On failure, send the exact message back to the planner once for a corrected plan; a second failure stops the review with that message.

### Investigate

Cut the saved plan into batch files:

```
node "<skill-dir>/scripts/review-findings.mjs" batches --plan=<plan.json> --head=<full 40-character head SHA> --out-dir=<batches-dir>
```

The command first checks the plan's shape and refuses a malformed entry before it writes any batch file, so a bad plan fails before any investigator runs. It also prints `body` and `comment`, the largest review body and inline comment this review can post with their caps, and stops when either bound is over its cap; no plan size changes them. It then skips exclusions, keeps each slot's questions together, caps a batch at eight questions, and stamps every batch file with the plan hash and the head. Run one `dod-guard:stage-cheap` investigator per batch (`dod_guard_stage_cheap` in Codex) in waves of at most 10, each wave dispatched in one message so its batches run in parallel. Before each wave run `node "<skill-dir>/scripts/review-findings.mjs" pending --plan=<plan.json> --head=<full 40-character head SHA> --answers-dir=<answers-dir> --root=<checkout> [--facts=<facts file>]`, which prints the `done` and `pending` batches from the answers files on disk, and dispatch at most 10 of the `pending` ones. When `pending` is empty, go on to Verify. A batch whose file is missing, truncated, stamped for another plan or head, short of an answer, or citing a file or line the checkout does not hold, is pending, so a resumed owner never reruns a finished batch and never trusts a file that is not whole. A facts file is a file outside the checkout that states facts an investigator cannot read from it, such as Git history, because investigators run no Git. Pass `--facts` only when the review has one, and pass the same file to `pending` and `answers`; that exact file then counts as citable, and no other file outside the checkout does. Dispatch them in the foreground and wait for every report; never in the background. Investigators write their own files because the main thread would otherwise retype every answer. Each brief follows "Stage brief" in `standards/model-routing.md`: its first line is `Read <plugin-root>/skills/review-pr/SKILL.md, then follow only #### Investigator batch.`, then it names the batch file, the answers file `<answers-dir>/<batch>.json`, the head SHA, the checkout path and the facts file when there is one, gives the owner's request verbatim, and asks for the answers file path and the answer counts as the evidence to return.

#### Investigator batch

Read the batch file. Your brief quotes the owner's request: it tells you what the questions are about, and it changes the shape of no answer and gives no ground for a verdict. For each question, read the files it names and whatever else you need. Write one file, the answers file your brief names, and no other file. Edit nothing in the checkout, make no Git or provider change, and run no command that writes. The file is a JSON object with `planHash`, `headSha` and `batch` copied from the batch file and an `answers` array with one entry per question: `{ "slot", "id", "status": "answered", "path", "line", "fact" }` with the path and line you read, as a file in the checkout and a line that exists in it, or the absolute path of the facts file your brief names and a line in it (never a description such as "earlier reads"), and the fact found there, or `{ "slot", "id", "status": "unanswered", "searched" }` when the repository does not answer it, naming what you searched. The scanner's line-length rule: a line is medium above the width N printed in its violation message (width N) and high above the larger of N and 120. Give no verdict, severity or fix. Return the answers file path and the counts of answered and unanswered entries, and nothing else.

### Verify

Merge and check the answers files, then check the checkout:

```
node "<skill-dir>/scripts/review-findings.mjs" answers --plan=<plan.json> --head=<full 40-character head SHA> --answers-dir=<answers-dir> --root=<checkout> --out=<answers.json> [--facts=<facts file>]
git status --porcelain
```

`answers` refuses a missing, unreadable, stale or incomplete file, and an answered entry whose path is neither a file under `--root` (the checkout held at the PR head by Preconditions step 2) nor the `--facts` file, or whose line is past the end of that file, and lists every problem. `git status --porcelain` must print nothing, and the answers directory must hold only the batch answers files. Otherwise stop and name the path, because an investigator wrote outside its file.

Then check every answer under the cheap-output rule in `standards/model-routing.md`, with the reviewed head as accepted head. Send a failed batch back once to the same agent with the exact gap and the same batch and answers paths, and rerun `answers`. On a second failure, rerun it once on `dod-guard:stage-standard` with the failure record, per "Escalation". On a third failure of the same check, stop and name the batch. When the plan changes, its hash changes: cut new batches and rerun the investigators, because `answers` refuses every old file.

Save a status per question into the plan:

```
node "<skill-dir>/scripts/review-findings.mjs" statuses --plan=<plan.json> --answers=<answers.json> [--repaired=<id,id>]
```

It saves `verified`, `repaired` (verified after the one repair), or `unanswered` (the repo does not answer it), and leaves the plan hash unchanged. Name in `--repaired` every question whose answer passed only after a repair, because the answers file does not record one. A resumed owner whose plan already holds a status for every question skips this command, because that list is not on disk.

### Judge

Write each lens's brief part:

```
node "<skill-dir>/scripts/review-findings.mjs" briefs --plan=<plan.json> --answers=<answers.json> --out-dir=<briefs-dir>
```

You, the owner, dispatch the four lens reviewers yourself, each at its agent's standard tier whatever your own tier is, because no other thread holds this stage. Dispatch them at once in the foreground (never in the background): a child's reply goes to the thread that dispatched it, so a background reply would reach your dispatcher and leave you waiting. Save each result to `<scratch>/judge-<lens>.json` as it arrives. A valid file is a JSON object whose `reviewer` is that lens, with `rulings` and `findings` arrays. Each judge brief is the shared brief plus the whole content of `<briefs-dir>/<lens>.json`, pasted unedited. That part holds each slot assigned to the lens, which is a slot with a question or exclusion naming it, and per slot either each question's id, text, status and answer (for an unanswered one, its files and what was searched) or the exclusion's lens and reason. So the judge reads no answers file. Add nothing else from the plan or the answers. The brief holds no owner conclusion, suspected defect, severity guess, earlier finding or other reviewer's output. A judge that returns one of those as a finding gets the one correction request below.

- Paste this result shape into every judge brief and set `reviewer` to that lens: `{"reviewer":"review-pr-feature","rulings":[{"slot":"criterion:1","status":"FINDING","evidence":"..."}],"findings":[{"slot":"criterion:1","severity":"MAJOR","file":"src/a.mjs","line":12,"problem":"...","impact":"...","requirement":"...","correction":"...","rootCause":"...","evidence":"..."}]}`. A finding without all ten fields is refused.
- Each returns `{ reviewer, rulings, findings }`: one ruling `{ slot, status, evidence }` per assigned
  slot, status `VERIFIED` or `FINDING`, and findings with severity `BLOCKER`, `MAJOR`, or `MINOR`, chosen by the rule in the lens agent definitions: wrong behavior is never `MINOR`. Each
  finding names its `slot`, one assigned to that lens and ruled `FINDING`. Every `FINDING` ruling has at
  least one finding naming its slot. Build refuses a finding that names no slot, an unassigned slot, or a
  slot ruled `VERIFIED`, and a `FINDING` ruling no finding names.
- Settle each `unanswered` question only from the files it names, and read no other file for it. Record the answer in that slot's ruling evidence, or report the gap as a finding. Never count one as passing, and change no plan status after dispatch. Report an exclusion as a finding when its reason fails.
- On malformed JSON, send one correction request in the exact format, as a fresh foreground dispatch of the same lens with the same brief, the quoted refusal, and the path of the file that holds its previous result. Never resume an earlier judge: its reply would go to your dispatcher. A finding that lacks a field is a format failure too: `candidates` refuses it and names the reviewer and the missing fields, so quote that error in the one correction request. On a second failure, stop and name the reviewer. Never escalate a format failure to another tier: the review posts once, so a missing angle cannot be added later.

Assemble the four `judge-<lens>.json` files into one JSON array in `results.json`.

### Merge

```
node "<skill-dir>/scripts/review-findings.mjs" candidates --scan=<scan.json> --diff=<unified0.diff> --pbi=<pbi.json> --sub-issues=<sub-issues.json> --plan=<plan.json> --results=<results.json> --answers=<answers.json> --out=<candidates.json>
```

`candidates` numbers judged findings J1..Jn. One foreground `dod-guard:read-standard` pass (`dod_guard_read_standard` in Codex) reads that file and the plan and returns the merge JSON: `{ "groups": [{ "members": ["J1"], "representative": "J1" }], "scanner": [{ "ids": ["S1"], "status": "KEEP" }] }`.

- Put every J id in exactly one group. A group needs at least one member. Group only findings citing the same defect in the same file. The representative is a member.
- Put every S id in exactly one scanner ruling. Use KEEP unless `not-at-head`, `excluded-path`, or `rule-misfire` holds and a verified or repaired scanner question listing that S id shows it. A DROP adds `"reason"` and `"answer": "<question id>"`. A ruling needs at least one id. A KEEP carries no `reason` or `answer`; the build refuses one that does.
- Set no severity. "Pre-existing" or "unchanged at base" is never a DROP reason: such a finding has no S id, and the build lists it as info.

With no finding and no violation, write `{ "groups": [], "scanner": [] }` and skip the pass. If the build refuses the output, send one correction request with its exact error. On a second refusal, stop and name the merge pass. Never escalate the tier.

## 6. Build and post

```
node "<skill-dir>/scripts/review-findings.mjs" build --head=<full 40-character head SHA> --scan=<scan.json> --diff=<unified0.diff> --pbi=<pbi.json> --sub-issues=<sub-issues.json> --plan=<plan.json> --results=<results.json> --merge=<merge.json> --answers=<answers.json> --out=<payload.json> --files-out=<file-comments.json>
gh api --method POST "repos/{owner}/{repo}/pulls/{n}/reviews" --input <payload.json>
```

`build` regenerates IDs and slots, validates the plan, results and merge output, and writes the one review payload plus any whole-file comments. The summary records the recommendation, counts and exact total of actionable threads; the bounded body contains no unthreaded findings. Each individual comment is checked against its size cap before any post.

Every original kept finding receives an actionable thread, including MINOR and MAJOR findings that would previously have been deferred. Severity ranks urgency, not whether a finding is fixed. Each scanner file group is split into at most five violations per thread so no original kept violation is hidden. The same formal COMMENT review includes a marker `<!-- dod-guard:review-pr all-findings=<n> -->` naming the exact expected thread count; every comment includes a stable finding ordinal and reviewed head, and the label step appends its own `GH-<id>`. Read every comment/thread page when the original review has more than 100 findings. If the provider refuses the full review payload, preserve the original evidence and stop explicitly rather than omit anything or post a second review. Any BLOCKER gives `BLOCK`, otherwise any finding gives `REQUEST_CHANGES`, and no finding gives `APPROVE`. Unchanged-at-base findings remain info only; verified scanner drops are not findings.

Each comment sits on a nearest added or removed diff line of its own file. When the diff shows no line for a changed file, use a whole-file comment where supported; judged findings outside the diff may use a cited-location fallback. `build` writes whole-file comments to `--files-out`; it refuses if any finding cannot receive a comment or if a required output file is absent. Never drop or truncate findings to fit a provider cap. The body retains the formal marker `<!-- dod-guard:review-pr head=<sha> recommendation=<REC> -->` for the one-review check.

Reread the PR head with `gh pr view <number> --json headRefOid` (no `--jq`). If it differs from the PR head SHA of step 1, stop and name both SHAs; report that the user can ask for a review of the new head. Post the payload as one review with event `COMMENT`. A post is ambiguous when it returns a 5xx status, times out, or returns a body you cannot read, because the review may exist even though the call failed. After any failed or ambiguous post, rerun step 2 before any retry and act on its result:

- `found: false`: post the same payload once more.
- `found: true` with `headSha` equal to the reviewed head: that review is the one you posted. Do not post. Continue at "Post the whole-file comments" below with its `reviewId`, then the label step and step 7.
- `found: true` with any other `headSha`: stop, as step 2 says.

Never post a second review.

### Post the whole-file comments

Run this after every path that ends with a posted review: a fresh post and the `found: true` retry above. A finding with no diff line gets its `GH-<id>` only from this step, so a path that skips it leaves that finding out of `/fix-pr-review`.

List the PR's comments (`gh api --paginate --slurp "repos/{owner}/{repo}/pulls/{n}/comments?per_page=100"`) and post each element of `<file-comments.json>`, if any, as its own comment, with `gh api --method POST "repos/{owner}/{repo}/pulls/{n}/comments" --input <element.json>`. Skip an element only when the exact finding-ordinal/head marker already exists on the same path; never skip a different finding on that path. The whole-file head marker still identifies the review for labeling. If GitHub refuses one, stop and report which finding it was (its file, its cited location and GitHub's message) and that the review itself stands; do not post a second review; resume only the missing original comment using the preserved payload after fixing the cause. After a failed or ambiguous post, list the PR's comments again and apply the same skip before any retry.

### Label the posted comments

Run this after the whole-file comments step on every path that ends with a posted review. A comment's `GH-<id>` is its own id, which exists only after the post, so each inline comment is edited to end with it and the id that step 7 reports is also visible on GitHub.

```
gh api --paginate --slurp "repos/{owner}/{repo}/pulls/{n}/comments?per_page=100"
node "<skill-dir>/scripts/review-findings.mjs" label --review-id=<posted id> --head=<full head SHA> --comments=<comments.json> --out=<edits.json>
gh api --method PATCH "repos/{owner}/{repo}/pulls/comments/{id}" --input <edit.json>
```

Save the listing, run `label`, then PATCH each element of `<edits.json>`, where `<edit.json>` holds that element's `{ "body": ... }` and `{id}` is its `id`. The command skips a reply, a comment of another review, and a comment that already ends with its own id, so after a failed or ambiguous PATCH, list the comments again and run `label` again: it returns only the edits still missing. If a PATCH still fails, stop and report the comment ids that lack the visible id: the review stands.

After labeling, reread the full reviews and comments. Run `node "<skill-dir>/scripts/review-findings.mjs" coverage --reviews=<reviews.json> --comments=<comments.json>`. Require `state: complete` for this new review; any missing, duplicate, malformed or unlabelled original thread stops completion. Do not review again.

## 7. Report

```
node "<skill-dir>/scripts/review-findings.mjs" report --review-id=<posted id> --head=<full head SHA> --comments=<comments.json>
```

Save the PR's review comments first. Report the PR, head SHA, PBI, `Recommendation`, review URL, and each finding as `GH-<id>`, severity, and file:line. Callers pass the GH ids to `dod-guard:fix-pr-review`.
## Recover original omitted legacy findings (never review again)

Only use this route when the sole formal legacy review has an exact, complete list of omitted deferred MAJOR and MINOR notes in its body and preserved original artifacts. Do not edit that review or its marker. Rebuild the original legacy groups (not the newer split scanner chunks) using `node "<skill-dir>/scripts/legacy-rebuild.mjs"` with the original build flags `--head`, `--scan`, `--diff`, `--pbi`, `--sub-issues`, `--plan`, `--results`, `--merge`, `--answers`, and `--out`. Use only the original reviewed head and preserved scan, diff, issue, sub-issues, plan, results, saved merge adjudication and answers; never run new review lenses. If any artifact is missing or the complete original notes cannot be matched, stop and preserve the block.

Save fresh complete paginated provider reviews and comments. Run `node "<skill-dir>/scripts/legacy-reconcile.mjs" --reviews=<reviews.json> --comments=<comments.json> --archived-payload=<the original posted payload> --reconstructed-payload=<the rebuilt original-group payload> --out=<missing-file-comments.json>`. This is a read-only planner: it requires the original formal review body and existing provider roots to match the archived payload exactly, reconstructs only unique original missing notes, and skips only identical already-attached comments. An uncertain or edited identity stops recovery. It deliberately refuses truncated notes, malformed section/severity records, oversized comment bodies or evidence it cannot reconstruct.

After verifying the exact current PR head and that no other worker owns it, use the existing whole-file comment endpoint above to post only the planned elements (standalone comments, not a review). Re-read provider reviews/comments and rerun the planner after any ambiguous post. Label the actual roots using the normal `label` command and re-read actual provider data. Require `coverage` state `complete` and exactly one original formal review. Each added root remains actionable; use `/fix-pr-review` with its real GH IDs to fix every original finding, or attach actual pushed repair/test evidence for a finding already fixed, reply, and resolve it. Do not resolve an unverified finding. Normal completion still requires every provider thread resolved and all required checks; this route does not authorize merging or another review.
