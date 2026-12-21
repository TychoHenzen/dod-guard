# GitHub request discipline

All GitHub-facing skills use this policy. The connected GitHub MCP connector is
the preferred transport when it is available. Otherwise use `gh api` with the
same request shape. The stage workers that `goal-sdlc` dispatches hold no MCP
connector, so they use `gh api`.

MCP does not create a new GitHub quota. It reduces waste only when the skill
uses narrow operations, reuses a run snapshot, and avoids duplicate calls.

## Transport decision

Every GitHub operation has one primary connector/MCP attempt. A healthy result
stays on MCP; do not call REST in parallel or as a speculative duplicate. The
only alternate-transport decisions are:

- An explicit MCP rate-limit result (`transport: mcp`, `category: mcp_rate_limit`;
  generic `rate_limit` input is normalized to this transport-specific category)
  or a supported MCP transport-unavailable result selects the same authenticated
  REST operation once. Pass the original repository, Project, issue, pull
  request, field, option, item, branch, and pagination identity unchanged.
- Record the redacted primary failure and named REST endpoint. Do not retry the
  exhausted MCP operation, add a routine GraphQL request, or infer a resource
  from a title or stale snapshot.
- Authentication, permission, malformed, timeout, unsupported, and provider
  failures stop. A REST rate limit also stops; it never selects GraphQL or a
  second REST mutation. A bare 401/403 is not a rate limit.
- If no equivalent REST operation exists, stop with the redacted primary
  evidence unless the operation is a documented capability-only GraphQL
  exception: draft-to-ready (`markPullRequestReadyForReview`, because REST has
  no supported draft field) or a selected review-thread operation. Draft-to-ready
  must verify `isDraft: false`; selected review-thread operations require an
  explicit REST/connector 404/405 and selected-thread readback. REST exposes no
  review-thread IDs, so without a connector thread operation one field-limited,
  paginated `reviewThreads` read may map selected comments to their threads,
  as `fix-pr-review` defines. complete-pr's unresolved-review-thread check is a
  third exception: one field-limited, cursor-paginated, read-only
  `reviewThreads` read of the pull request, because REST exposes no thread
  resolution state. It runs before any ready, auto-merge, CI dispatch, or merge
  mutation and again before each merge request, and it stops with
  `review-threads-unavailable` on a failed, malformed, or incompletely paginated
  read. The fourth exception is the linked-Project read of step 3 under
  "Resolve the repository and Project": one read-only `repository.projectsV2`
  query made by `skills/complete-pr/scripts/linked-project.mjs`, because REST
  has no endpoint for a repository's explicit Project link. It reads at most
  100 links and exits 2 on a failed, malformed, or incompletely paginated
  read. The same read also asks each Project for
  `items(first: 1) { totalCount }`, which the closure snapshot compares with
  the whole-Project items list; it adds no other query. The fifth exception is
  the single-issue Project item read made by
  `skills/complete-pr/scripts/ticket-preconditions.mjs`: one read-only
  `repository.issue.projectItems` query, because the REST Project items list
  returns unstable partial pages. It exits 2 on a failed, malformed, or
  incomplete read. The sixth exception is setup-repository's Status options
  write: one `updateProjectV2Field` mutation made by
  `skills/setup-repository/scripts/status-options.mjs`, because the REST
  ProjectsV2 fields API cannot change a field. It runs only during setup, on a
  new, empty, user-owned linked Project. It sends the full four-option list
  with every existing option id, because the mutation replaces the list. It
  never retries, and it reads back once through `listStatusOptions`, the
  reader behind `project-status.mjs --list-options`. It never changes a
  populated Project. All six exceptions preserve redacted transport evidence,
  stop on failure or ambiguity, and never serve as quota fallbacks.

The executable boundary is `<plugin-root>/lib/transport-policy.mjs`: call the
primary once, provide one named REST handler only for a supported operation, and
let `TransportStopError` carry the redacted stop evidence. The REST equivalents
used by the affected workflows are repository metadata (`GET /repos/{repository}`),
issue (`GET/PATCH /repos/{repository}/issues/{issueNumber}`), pull request
(`GET /repos/{repository}/pulls/{pullNumber}`), review comments, Project and
Project-item endpoints, branch refs, checks/workflow runs, labels, contents, and
branch protection. Writes still use the read-before-write and readback rules
below.

For a mutation, an explicit MCP/connector result such as an interactive form or
`awaiting_user_submission` is a no-op until a readback proves that the exact
resource did not change. Only then may the same request go through its one
authenticated REST handler, followed by one exact readback proving the desired
state. This fallback is allowed once for the issue, Project/status, or pull
request mutation path; authentication, permission, malformed, timeout,
provider, and REST-rate-limit failures remain fail-closed. A missing or
contradictory no-op readback never selects REST.

## Resolve the repository and Project

Every GitHub-facing skill resolves these values once, keeps them in the run
snapshot, and never reuses a repository, Project, field, option, or user id
from an earlier run.

1. Repository: use the GitHub MCP repository metadata operation. If MCP is
   unavailable, run `gh repo view --json nameWithOwner,defaultBranchRef,url`.
   Use `nameWithOwner` as the identity; do not parse the `origin` URL. Stop if
   there is no GitHub remote or no default branch.
2. Access: verify the connected identity can read and write the repository and
   its Project. Without MCP, run `gh auth status` and require the `repo` and
   `project` scopes. Stop if access is missing.
3. Project: read the repository's explicitly linked Projects once and keep
   only open ones. Use the typed connector when it exposes that link;
   otherwise run
   `node <plugin-root>/skills/complete-pr/scripts/linked-project.mjs --repository=<owner/name>`.
   Both read the same explicit link. The command prints JSON: exit 0 is
   outcome `resolved` with the Project's `ownerLogin`, `ownerType`,
   `basePath`, `number`, `title`, and `id`; exit 1 is outcome `none` or
   `several` with each open linked Project's owner, number, and title; exit 2
   is a usage, read, or response failure, which stops with its message and
   allows no other read in its place. Exactly one open Project must remain.
   With `none`, stop and explain that an administrator must link a Project to
   the repository. With `several`, stop and list each owner, number, and
   title; never pick one by name. This explicit link is the only supported
   repository-to-Project mapping, for personal and organization Projects
   alike.
4. Status: find exactly one `Status` field and, case-insensitively, exactly one
   option for each status the skill needs. Stop if any is absent or ambiguous.

## Read plan

1. Resolve the repository once. Retain its `nameWithOwner`, default branch,
   stable id, URL, and authenticated user in the run snapshot.
2. Build one snapshot for each workflow. Request only fields required by the
   current stage and reuse those values in later stages.
3. Prefer narrow connector operations: `github_get_repo` for repository
   metadata, `github_get_pr_info` for pull request metadata,
   `github_fetch_issue` for issue state and body, and
   `github_list_pull_request_review_threads` for review threads. Fetch a diff,
   patch, comments, or full pull request only when the current stage needs it.
4. Use one bounded search or list request for candidates. Do not repeat the
   same search with different field selections.
5. For Project v2, use one snapshot operation for the linked Project, its fields
   and options, and the item data required by the current stage. Prefer the
   typed connector; otherwise use the REST ProjectsV2 endpoints. Reuse every
   live id.

## ProjectV2 status writes

- A numeric Project number is the REST path identifier. Resolve the live
  Project, Status field, item ids, and scalar single-select option ids from the
  same REST snapshot before writing.
- Pass each item's numeric REST item `id` (from the add response or the
  membership read), the Status-field id from that snapshot, and the scalar
  single-select option id for the requested value.
- For one issue, `skills/complete-pr/scripts/ticket-preconditions.mjs` prints
  that id as `itemId` in its `ready` report, so no caller pages the items list
  for it.
- To read the Status option names and ids, run
  `node <plugin-root>/skills/complete-pr/scripts/project-status.mjs --list-options <owner> <project-number> <status-field-id>`.
  Write no ad hoc reader: the runner already flattens every REST name spelling.
- `project-status.mjs` reads a numeric item id through the single-item endpoint
  `users/{owner}/projectsV2/{number}/items/{id}`, within its bounded attempts,
  because that endpoint sees a newly added item before the items list does. A
  `PVTI_` global node id can only be found through the items list, which can
  lag behind a newly added item, so use it only for an item that is already
  listed.
- Run status mutations sequentially. For a structured parent, write every child
  before the parent, then read each item back the same way before the next
  mutation. A missing or unexpected readback stops the sequence.
- The shared `skills/complete-pr/scripts/project-status.mjs` runner performs
  this resolution and readback without invoking Git or inspecting worktrees.

## Short text

The owner reads GitHub on a phone. Write every posted text short from the
start; never write it long and then cut it.

- Save each text you post (a comment, a reply, an issue or pull request body)
  to a file and check it first:
  `node <plugin-root>/lib/github-text-check.mjs --kind=<kind> --file=<path>`.
  The kinds and their caps are `comment` 3000, `issueBody` 8000, `stepPlan`
  6000, `prBody` 4000, `reviewBody` 8000, `reviewComment` 2000 for a review
  thread or a reply in one, and `handoff` 18000 for the whole
  `## Implementation handoff` comment. Post only on exit 0. Exit 1 means
  nothing was posted: write the text again shorter, never cut it off.
- The check also refuses text that holds UTF-8 read as cp1252 (a misread
  accent, dash, quote or emoji) and names the line.
- Read GitHub JSON and every saved text as UTF-8. In Python pass
  `encoding="utf-8"` to `open()`, because its Windows default is cp1252.
- State each point once and cite `file:line` instead of quoting code. List
  findings, decisions, and what changed. Leave out the plan you followed, the
  checks that passed, and a transcript of the questions asked: a later step
  that needs that detail reads it from the run's files or a linked file.
- A script that writes GitHub text checks it with `lib/github-text.mjs`.
- The `## Implementation handoff` comment is a machine-read record. Every part
  of it has a limit in `lib/handoff-limits.mjs`, and the writers refuse a part
  over its limit, so write each task result and each row observation as one or
  two sentences. Check the whole comment with `--kind=handoff` before every
  PATCH that changes it by hand: the checkpoint write and refresh, the triage
  record, and a rebind. A handoff posted before 2026-11-27 holds the older,
  longer shape and can be over the cap. When the check refuses one, rebuild it
  in the compact shape first, as step 1 of "Rebind the handoff" in
  `skills/fix-pr-review/SKILL.md` says, at the head its rows were observed at,
  then make the edit on the rebuilt text.

## Write plan

- Prefer typed connector mutations. Otherwise use REST `gh api` for REST-capable
  writes.
- Read the target immediately before each write. If the desired state is already
  present, record the no-op and issue no mutation; otherwise issue exactly one
  mutation for that state change and preserve the live ids from the read.
- For create-like writes, read the exact resource or Project membership first.
  Create only when it is absent. If a create fails or is ambiguous, read back
  before any retry; an existing resource is success, an unresolved readback
  stops, and no duplicate create is allowed.
- Read Project membership before adding an issue or pull request. The
  repository's auto-add may or may not have fired already; an existing item is
  success, and no add is sent.
- For every `add_project_item` operation, set `item_type` explicitly:
  `issue` for issue items and `pull_request` for pull requests. If the
  operation returns `missing required parameter: item_type`, read back the
  Project before retrying once with the matching type. Do not retry if the item
  already exists.
- Over REST, add with `POST {users|orgs}/{owner}/projectsV2/{number}/items`
  and `-f type=Issue|PullRequest -F id=<numeric REST id>`, taking
  `{users|orgs}/{owner}` from the linked-project command's `basePath`. The `id`
  is the issue's or pull request's numeric REST `id`, not its `node_id` and not
  its number. A 422 `Content already exists` means the item is present: read
  membership back and count it as success.
- Pass the item id from a successful add, or from the membership read, to
  `skills/complete-pr/scripts/project-status.mjs`. Pass the Project item's
  numeric REST `id`, not its `node_id`, as "ProjectV2 status writes" explains.
- Never put `-q` or `--jq` on a write. A jq error after a request that succeeded
  looks like a failed write and invites a duplicate. Send a body with
  `--input <file>` or `-F body=@<file>`, then read the resource back. After posting
  a comment, read the comments back and confirm exactly one carries the posted
  heading before any retry. With zero, repost once and read again. With two or
  more, keep the earliest, report the duplicates, and post nothing more. That
  holds for every heading except the two below, so an accidental double post of
  any other comment is still reported. Under each of the two, a newer comment
  replaces an older one on purpose:
  - `## Step plan: <task-id>`: a plan posted again for the same task is a
    deliberate replacement. As the step plan rule in
    `standards/project-workflow.md` says, the newest one by creation time is the
    plan, so keep the newest and report no duplicate. Confirm the newest carries
    the text just posted; when it does not, repost once and read again.
  - `## Implementation handoff`: the newest one by the authenticated user, by creation
    time, is the current record, never the earliest, and `skills/next-ticket/scripts/handoff-select.mjs` writes the demoted text of each older one for a `PATCH`.
- To edit a comment, first save its text: `gh api repos/<owner>/<repo>/issues/comments/<id> --jq .body`
  written to a UTF-8 file (from Windows PowerShell 5.1 use the Write tool or `Out-File -Encoding utf8`,
  never `>`). Without `--jq .body` the response is the JSON object, and sending that file back
  replaces the comment with the object. Never send a file read without `--jq .body`: check that
  its first line is the comment heading and not `{`, change the file, send it with
  `--method PATCH -F body=@<file>` (no `--jq` on the write; `--input` sends the file as the raw
  request body, so it is for a JSON body only), then read the comment back with `--jq .body` and
  confirm the heading and the change.
- Re-read only the mutated resource for safety. Do not rebuild the whole
  repository, issue, or Project hierarchy after every write.
- Keep GitHub writes sequential. Bound read concurrency.
- After a failed, timed-out, or ambiguous write, read back that resource before
  retrying or issuing another mutation. A desired readback confirms success;
  an absent or different readback permits at most the one planned mutation and
  then stops if its result remains unresolved. Resume only from observed state;
  retry one identical transient provider failure at most once.
- On primary exhaustion, stop and report the reset time. On a secondary limit,
  honor `Retry-After` or the reset time, then use exponential backoff.
- Use pagination only when one page cannot satisfy the request. Request up to
  100 items per page and stop when the known target set is complete.

## CLI fallback

Scripts that cannot call MCP use narrow `gh api` REST endpoints. Keep GraphQL
only for a capability with no connector or REST equivalent, limited to the
documented exceptions: draft-to-ready via
`markPullRequestReadyForReview` when REST has no supported draft field,
selected review-thread operations after connector/REST review-comment
operations have been attempted and the selected thread has been read back,
complete-pr's unresolved-review-thread check (a field-limited,
cursor-paginated, read-only `reviewThreads` read, because REST exposes no
thread resolution state), the step 3 linked-Project read (one read-only
`repository.projectsV2` query made by
`skills/complete-pr/scripts/linked-project.mjs`, because REST has no endpoint
for a repository's explicit Project link), the closure snapshot's archived
items read (one read-only, cursor-paginated
`projectV2.items(archivedStates: [ARCHIVED])` query made by
`skills/complete-pr/scripts/lib/snapshot-archived-list.mjs`, because the REST
items list leaves archived items out), the single-issue Project item
read (one read-only `repository.issue.projectItems` query made by
`skills/complete-pr/scripts/ticket-preconditions.mjs`, because the REST Project
items list returns unstable partial pages and cannot say reliably that an
issue is absent), the first-version read of an issue body (one read-only
`userContentEdits(last: 1)` query on the issue, because REST has no endpoint
for an issue's edit history), and setup-repository's Status options write (one
`updateProjectV2Field` mutation made by
`skills/setup-repository/scripts/status-options.mjs` on a new, empty,
user-owned Project, because REST cannot change a Project field). Do not
use any of these exceptions
for rate limits or other transport stops, and do not use `gh pr view --json`
for repeated metadata reads when the REST endpoint provides the required
fields.
