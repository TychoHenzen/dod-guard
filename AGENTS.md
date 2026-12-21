# dod-guard monorepo

npm workspaces monorepo with three MCP plugins, one CLI workspace, and three
code-free plugins.

| Path | Purpose |
|---|---|
| `packages/quality-guard` | Structural scanner, fail-open advisory hook, report tools, and quality-refactor skill. |
| `packages/code-explorer` | Read-only source navigation MCP server. |
| `packages/knowledge-base` | Persistent Markdown-backed knowledge retrieval MCP server. |
| `packages/fossil` | Git-history and workspace-debris CLI. |
| `plugins/dod-guard` | GitHub issue delivery and repository-maintenance skills. |
| `plugins/natural-output-style` | Natural and Neurodivergent output styles. |
| `plugins/readability-gate` | Stop hook that checks each final message reads on its own. |
| `tools/openspec-dashboard` | Compatibility path for the read-only quality-report dashboard. |

Read a package's own `AGENTS.md` before changing it.

## Development commands

Run from the monorepo root:

```text
npm run clean
npm run build
npm run bundle
npm run preflight:static-analysis
npm test
node scripts/ci/validate-plugins.mjs
npm run biome:check
```

`npm run clean` deletes the tracked `packages/*/dist` bundles, and `npm run build`
does not rebuild them. Run `npm run bundle` right after the build, so the
preflight finds a clean tree.

Mutation testing with `npx stryker run` needs the compiled tests first. Per
package, run `npm run build -w <package>`, `npm run build:test -w <package>`
and `npm run prepare:test -w <package> --if-present`, in that order.
`stryker.config.json` sets no `buildCommand` because Stryker runs it after it
mutates the compiled files, which would overwrite them. `scripts/micro-mutations.mjs`
runs the same three steps itself.

`npm run biome:check` and the static-analysis preflight run the same Biome
check on every file that `biome.json` includes and Git does not ignore, so one
commit gets one warning count. A bare `biome check` also counts Git-ignored
copies of the source.

Commands that cross PowerShell, native executables, or an explicitly selected
POSIX shell follow [`docs/command-composition.md`](docs/command-composition.md).

Tracked bundles live at `packages/*/dist/bundle.js`. Regenerate and commit them
on the feature branch. CI reproduces generated files and fails on drift.
The bundle build escapes every non-ASCII character, and `scripts/ci/ascii-only.test.mjs` fails on a tracked bundle that holds one.

Declared generated paths and their generators. Never hand-merge these files;
regenerate them:

- `packages/*/dist/bundle.js`: `npm run bundle`
- `.codex/agents/*.toml`: `node plugins/dod-guard/lib/convert-claude-agents.mjs --source=plugins/dod-guard/agents --output=.codex/agents`
  (add `--check` to report drift)

`npm run preflight:static-analysis` reproduces the static-analysis generation,
report-only diagnostics, formatting, and strict Biome check. It requires a clean checkout and
leaves changes unstaged. If it reports changed paths, review each one, keep
only intended generated changes, commit and push them on the same branch, then
rerun the preflight on the new head.

Quality Guard structural, test-quality, coverage, audit, and readability results
are diagnostic evidence. They do not accept commits or merges and do not write
persisted quality state. The one exception is the required `quality-guard`
pull-request gate (`quality-pr-gate.mjs`): it is the only Quality Guard result
that fails a pull request. Build/test, plugin configuration, workflow validation,
lockfile, generated-file, bundle/package-integrity, and Biome-error checks retain
correctness authority. The dependency audit report (critical, high, and moderate
production advisories) appears in the preflight output and in the static-analysis
job step summary on the CI run page; it is report-only and never gates a merge.

## GitHub delivery

Per-task requirements live in GitHub Issues. Acceptance criteria that complete
independently are sub-issues. Use the single open GitHub Project explicitly
linked to the current repository.

One parent issue maps to one `codex/<issue>-<slug>` branch and one draft pull
request. Close a code-backed sub-issue only after its commit is pushed. Keep the
parent issue and Project item In Progress until a human merges the pull request.

Agents may create and update the pull request. Before merging, they must invoke
`/complete-pr` as the final acceptance gate: verify the current head, linked
child acceptance, review remediation, required checks, and cleanup conditions.
That command owns the guarded ready, REST merge, issue confirmation, and branch
deletion flow; it is a verification gate, not a separate human-approval stop.

Functional changes to `master` require a pull request and these current checks.
An explicitly invoked maintenance-only `/publish` may push a version-bumped
commit directly to `master` without a PBI or PR. Require its parent to equal
the saved `master` SHA and use `--force-with-lease` pinned to that SHA. This is
still a fast-forward, and the lease rejects any intervening update. Require
`allow_force_pushes` to be enabled. Temporarily disable only admin enforcement,
restore every saved protection setting immediately, and wait for all required
checks before refreshing plugin caches. Other users remain subject to the
branch rules:

- `build-test`
- `plugin-config`
- `static-analysis`
- `package-integrity`
- `quality-guard`

CI has read-only repository permission. It does not commit formatting, bundles,
or diagnostic reports.

Do not add arbitrary wall-clock timeouts that kill long-running agents,
advisors, reviewers, or delivery tasks. Wait for authoritative terminal state;
retain only provider/resource safety limits or an explicit user cancellation.
An active command-session handle is authoritative in-progress state: wait or
poll that same handle to a terminal result before retrying or launching another
copy, preserve the exact command and session evidence, and treat missing
intermediate output as non-failure. Only explicit cancellation or confirmed
session failure permits a retry; record the command and handle, terminate only
the invocation-owned process or session when cancellation is required, and
confirm it stopped before resuming.

## Plugin structure

Code plugins live under `packages/` and contain `package.json`, plugin metadata,
and a tracked bundle. Code-free plugins live under `plugins/` and ship content
directly. The root `.claude-plugin/marketplace.json` lists every plugin. Codex resolves this repository's marketplace from that same file, as the first of its candidate paths that exists here (`.agents/plugins/marketplace.json` and `.agents/plugins/api_marketplace.json` come first and do not exist). Add no other marketplace file.

`scripts/ci/validate-plugins.mjs` checks manifest agreement, frontmatter,
tracked files, JSON syntax, descriptions, and credential leaks.

## Quality dashboard

Run `quality-dashboard.cmd`. It reads `.quality/quality-report.json` from each
registered project. Refresh runs the bundled quality-guard report command and
replaces that project's saved report. Other report views only read saved data.

## Release boundary

Nothing publishes to npm. Functional changes use a reviewed pull request and
green CI. A maintenance-only `/publish` release can skip the PBI and PR, use
the bounded force-with-lease fast-forward to `master`, and refresh the consuming
plugin cache after CI passes. Do not copy bundles into runtime caches.
