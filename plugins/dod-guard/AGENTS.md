# dod-guard plugin

This directory is a code-free plugin. It ships skills and fourteen supporting
agent definitions. It has no package workspace, MCP server, or bundle.

## Delivery contract

- Resolve repository identity with the connected GitHub MCP operation. Use
  `gh repo view` only when MCP is unavailable.
- Select only the single open Project explicitly linked to that repository.
- Use `/add-backlog-idea` to split an unrefined brain dump into one Backlog
  issue per independently deliverable feature in its target repository.
  Backlog items are issues, not drafts. Use `/refine-backlog-item` to create a
  Todo PBI with observable acceptance criteria, ordinary independent sub-issues,
  and functional-slice children only when independent delivery warrants them.
  Research precedes priority, Fibonacci effort, and standard classification.
  Verify repository labels and their evidence before Todo; split Effort 13 epics.
- Use one `codex/<issue>-<slug>` branch and one draft pull request per issue.
- Use `/next-ticket` to execute a ready PBI. It maps every acceptance
  criterion to fresh evidence before commit and push. Use `/submit-draft-pr`
  after verification.
- Use `/review-pr` as the one independent review: it scans the changed files
  with quality-guard, shows findings the merge base already had as info only,
  runs four reviewer agents, and posts one comment-only
  GitHub review with a recommendation. It never changes the reviewed branch.
- Use `/fix-pr-review` to revalidate selected review findings, fix the
  actionable ones, and decline the rest with an evidence reply. It resolves
  each declined finding's thread itself, with no per-PR confirmation, routes a
  partly fixed or out-of-slice finding to an existing destination issue (it
  never creates one) before resolving its thread, and updates provider state
  for a fix only after the verified commit is pushed.
- Use `/complete-pr` as the final acceptance gate after implementation, review,
  remediation, and current-head checks. It owns guarded ready, REST merge,
  issue confirmation, and remote branch deletion; it verifies completion rather
  than waiting for a separate human-approval step. `/complete-pr` stops on any
  unresolved review thread before it marks the pull request ready, turns on
  auto-merge, or merges.
- Use `/goal-sdlc` to run that lifecycle across the linked Project queue, one
  parent PBI at a time.
- Use `/publish` for a completed marketplace release. Functional releases
  require a PBI and draft PR. Maintenance-only releases skip both and push a
  version-bumped fast-forward with `--force-with-lease` pinned to the saved
  `master` SHA after validation. Temporarily disable only admin enforcement if
  needed, then restore the complete saved protection immediately.
- Commit and push before closing code-backed sub-issues.
- Never approve, ready, merge, or close the agent's own pull request outside the
  `/complete-pr` verification gate.

The structured stage map and its issue handoff records live in
`standards/project-workflow.md`. Keep project principles in the repository's
existing `AGENTS.md` and `CLAUDE.md` instructions. Do not create a parallel
planning system or let structured work bypass the safety and authority stops.

All GitHub-facing skills also follow
`standards/github-request-discipline.md`. Resolve shared metadata once, reuse
the run snapshot, prefer narrow GitHub MCP operations or REST endpoints, and
reserve GraphQL only for a relationship or mutation without a connector or
REST equivalent.

## Validation

From the repository root:

```text
node scripts/ci/validate-plugins.mjs
npm run test:dod-guard-skills
```

Keep manifest skill and agent counts aligned with the directories that ship.
Every shipped skill reads `standards/working-defaults.md`. Skills and standards
are prose, so no test checks their wording as a whole. A few tests hold one fact
in them to the code. `lib/matrix-path-docs.test.mjs` fails when the refinement
documents leave out a row path that `lib/matrix-path-coverage.mjs` requires.

A skill's `description` decides whether a request reaches it. `evals/` holds
`claude plugin eval` trigger suites with a no-plugin baseline. After changing a
description, rerun that skill's cases and the overlap cases that name it, and
record the result. `evals/README.md` has the commands and the safety rules.
These runs cost money and need a signed-in CLI, so CI does not run them.
