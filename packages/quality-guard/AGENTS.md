# AGENTS.md

Shared agent guidance for work in `packages/quality-guard`.

## What this package is

An advisory structural and test-quality diagnostic package with current-state
reports, plaintext readability checks, a pull-request gate, and an MCP server.
Quality Guard output is evidence for human review; the pull-request gate is the
one place it decides a merge, and it decides only on findings the pull request
adds to files it changed (medium or higher by default), plus a small quota of
pre-existing findings the pull request must remove from those files. It does
not persist a quality decision.

| Part | Where | Role |
|------|-------|------|
| Scanner | `skills/quality-refactor/scripts/` | Zero-dependency structural scanner. The single implementation. |
| Pull-request gate | `skills/quality-refactor/scripts/quality-pr-gate.mjs` | CI check. Scans the whole checkout at the merge base and at HEAD and compares the changed files. Fails on new medium/high findings, or when the pull request removes fewer than one medium/high (or three low) pre-existing findings. Writes one full report and one comment body. Runs in CI, never on writes. |
| Gate comment | `skills/quality-refactor/scripts/quality-pr-gate-comment.mjs` | Best-effort: posts the gate's comment body once per pull request and updates it on later pushes. |
| Script entrypoint | `scripts/quality-guard.mjs` | File-local feedback script. Not registered as a hook. |
| Reports | `src/` and `scripts/` | Current-state structural, test-quality, and readability evidence. |
| MCP server | `src/` | Three advisory tools: `quality_scan`, `quality_report`, and `quality_test_quality`. |

The scanner lives with the skill, not in `src/`, because it must run with no
build step and no dependencies. The gate and the server both reach into it
rather than reimplementing it. No package path creates or consumes
stored acceptance state.

## Supported contracts

The supported CLI paths are:

- `skills/quality-refactor/scripts/quality-scan.mjs` for structural diagnostics.
- `skills/quality-refactor/scripts/quality-pr-gate.mjs --base=<ref>` for the pull-request gate.
- `quality-guard report` for current-state report evidence.
- `quality-guard test-quality` for explicit Clean Code test evidence.
- `quality-guard readability --stdin` for complete plaintext supplied by an
  agent runtime.

The legacy `quality-guard check` and `quality-guard acknowledge` names remain
compatibility entry points where shipped callers still use them. They return
advisory JSON or a compatibility response only; they do not inspect staged or
committed trees, authorize a commit, or write persisted quality state. Do not
document them as acceptance commands or add new callers.

## Plaintext boundary

`quality-guard readability --stdin` reads the complete response from standard
input and invokes the optional Python `textstat` runtime. The policy and
result states live in `src/plaintext-readability.ts`; missing, timed-out,
unsupported, and malformed provider output is `unavailable` and exits 0. Plaintext
readability is not part of the pull-request gate. Do not merge the plaintext
result into structural findings or persisted quality state.

## Build and test

```bash
npm run build -w packages/quality-guard    # tsc
npm test -w packages/quality-guard         # tsc + dist tests + script tests + scanner tests
npm run bundle -w packages/quality-guard   # esbuild to dist/bundle.js
```

Three test roots run, and all three must stay wired in `package.json`:
`dist-test/tests/src/**/*.test.js`, `tests/scripts/*.test.mjs`, and
`tests/skill-scripts/quality-refactor/scripts/lib/*.test.mjs`.

Tests import package code through the `imports` map in `package.json`, so
an import with one name still fits the 80-column limit that Biome cannot
wrap. `#quality-guard-<name>` is `skills/quality-refactor/scripts/lib/<name>.mjs`,
`#quality-scan-<name>` is `skills/quality-refactor/scripts/quality-scan-<name>.mjs`,
and `#commit-gate/<name>` is `src/commit-gate/<name>.js`. That last one
resolves only for the TypeScript tests: `tsc` maps it to the `.ts` source,
and `prepare:test` copies `package.json` into `dist-test/`, where Node finds
the compiled file.

Production TypeScript remains in `src/`. Plain production scripts remain in
`scripts/` and `skills/`. Test sources and fixture code live under
`tests/`. The TypeScript test project writes to `dist-test/`, so test code
cannot enter the shipped `dist/` bundle or skill paths.

## Evidence boundaries

Structural, test-quality, coverage, audit, and readability results are
diagnostic evidence. They should be current and understandable. Only the
pull-request gate turns a result into a check, and only for findings the pull
request adds to files it changed, plus its pre-existing-cleanup quota. Findings
that were already there never block on their own and are listed in the gate
report. Do not create or consume
stored acceptance state as part of this package.

The cleanup quota counts every pre-existing finding in a changed file, not only
findings on changed lines. A comment-only edit to a file with old findings
therefore still owes the quota. The owner chose to keep it that way, so that
cleanup stays steady (#1500).

Correctness still matters. Build and test failures, plugin configuration,
workflow validation, lockfile drift, generated-file drift, bundle and package
integrity, and Biome errors remain authoritative repository checks. A missing,
timed-out, unsupported, or malformed optional diagnostic provider is reported
as unavailable and fails open; do not call unavailable evidence a pass.

## Cross-language boundary

`scripts/` is plain `.mjs` so that a command can run it without a build step.
`src/` is TypeScript. The structural scanner treats every supported language
the same way: one rule set, run against TypeScript/JavaScript, C#, Rust,
Python, Go, Java/Kotlin and C/C++ alike. The optional project linter,
`scripts/project-linter.mjs`, does not. ESLint and ruff check one file
directly, so they share the ten-second per-file timeout. Clippy
(`rust-linter.mjs`) and the `dotnet format` analyzers
(`csharp-linter.mjs`) have no single-file mode. Both always look at the
whole crate or solution, so both share a longer sixty-second timeout instead
(`linter-timeout.mjs`). Both fail open: a timeout, a missing `cargo` or
`dotnet` binary, or output that will not parse all come back as no findings,
never as a blocked write. Both also report only diagnostics the project's own
configuration rates as an error, the same restriction the ESLint branch
already applies to rules the repository turned on as errors.

## Rules that bite

- The pull-request gate fails closed. An internal error exits 2 and leaves the
  check red; it never reports a pass.
- The pull-request gate never runs `git worktree`. `lib/merge-base-tree.mjs`
  exports the merge base with `git read-tree` into a private `GIT_INDEX_FILE`
  and `git checkout-index --prefix`, so the gate also runs in a repository
  that forbids worktrees and never touches the caller's index. A worktree call
  would turn the check of such a repository red.
- The pull-request gate pairs merge-base and HEAD findings through
  `git diff --unified=0` (`lib/pr-gate-hunks.mjs`, `lib/pr-gate-pair.mjs`). A
  finding on a line git left unchanged pairs with the finding at that line's
  new position; findings on lines a hunk replaced pair inside that hunk,
  equal text first and then by measure; the rest are new or removed. A
  comment or duplicate block carries its length (`span`), so cutting or
  adding its first line still pairs it. Only findings on changed lines can be
  moved code. A block moves only whole and with equal text, any other finding
  outside every function only when its line text is unchanged, and a
  file-level finding never. Never pair findings by their order in the file:
  one line cut near the top shifts every later pair. A rule must report a
  line the diff can place, or join `FILE_LEVEL_RULES`.
- Per-file scans cannot decide `duplicate-block`, `dead-export` or
  `test-only-export`. Those need whole-project reachability, so a per-file run
  would call every export dead. `FILE_RULES` in
  `quality-guard-gate-scan.mjs` lists what a single-file scan may judge.
- `comment-bloat` and `comment-restates-code` judge a comment against the
  code under it, so `rules-comments.mjs` reads the blanked source, not the raw
  file. A blanked line is whitespace exactly where a comment was, which is how
  a standalone comment is told from a trailing one and how a block's subject
  is found. Hand it the raw source and every comment reads as code.
- `partial-type-length` is file-local but reads the scanned file's directory.
  A C# `partial` type split across hand-written siblings is measured as one
  class, so the scanner still sees a long class after its members are
  moved into another `partial` file. Generated `*.g.cs` and designer files
  are not counted, and neither is a sibling git ignores.
- `.quality-guard.json` `excludePaths` (a substring of "/" plus the
  repository-relative path) lists code that is not the repository's own.
  `registeredAttributes` lists C# attribute names, beyond the built-in
  `GlobalClass`, whose classes are built by reflection and so are never a
  `dead-export`. The scanner reads both keys itself, from `--root` or from
  `--settings-root` when given. A pull request is judged by the limits its
  merge base had: the gate and review-pr's `scan` pass `--settings-root`
  with the merge base's export, which moves the read of this file and of every
  line-width config (Biome, `.editorconfig`, ruff) to that folder, so a pull
  request cannot loosen its own rules or widen its own lines. A new setting
  the scanner reads from the tree must go through that one folder too. The
  gate exits 2 on an invalid file or on a HEAD scan of zero files, and lists
  changed files it skipped. The commit gate's
  TypeScript reader must accept and reject the same file; the parity test
  holds them together.
- `packageLayers` is the one setting the gate also reads at HEAD, through
  `--layers-root`. The merge base's declaration decides every dependency whose
  two packages it places (`lib/layer-placement.mjs`), and HEAD's decides the
  rest. Read it only from the merge base and no pull request can add a package.
  Read it only from HEAD and a pull request can move a package to excuse its own
  dependency. Both scans get HEAD's declaration, so first declaring the layers
  shows old violations as existing. The TypeScript reader imports the
  scanner's parser for this key.
- Inside a git repository the scan reads the checkout through one view, built
  once per scan (`lib/checkout-view.mjs`, from `lib/git-ignored.mjs`), that
  never returns an untracked file git ignores, because CI scans a fresh
  checkout that never holds them. The folder walk, the manifests, the sibling
  files of a C# partial type, the targets of `@see` and `@config` comments and
  the root entry-point files all read through it, and a new reader of
  scanned content must too. The line-width and `.quality-guard.json` config
  readers still read the disk directly. An untracked file git does not
  ignore is still scanned, and a path named on the command line is read even
  when git ignores it. Outside a git work tree a `.gitignore` changes
  nothing.
- Point `--root` at the repository, not at the target directory. Manifest
  files such as Godot scenes are collected from the root, and a scene that
  wires a class usually sits above the scanned subdirectory.
- Declare harness directories with `--test-path`. Without it the scanner
  reads test-support code as production code that only tests call.
- `rust-linter.mjs` and `csharp-linter.mjs` only run when the repository root
  has a `Cargo.toml` or a `.sln`/`.csproj`. Outside one they return no
  findings, the same as a timeout or a missing binary. A quiet write there is
  not proof the crate or solution is clean.
- The fixture corpus at
  `tests/skill-scripts/quality-refactor/scripts/lib/target/` holds one
  realistic file per supported language, checked by
  `language-fixtures.test.mjs`. It sits in a directory literally named
  `target` on purpose: that name is in the scanner's own `IGNORED_DIRS`
  (`config.mjs`), which is the only reason the corpus never trips the
  structural diagnostic. Rename the directory and it starts scanning
  deliberately bad fixture code as a real regression.
- The pull-request gate sources (`quality-pr-gate.mjs`, `lib/pr-gate-*.mjs`,
  `lib/finding-symbol.mjs` under `skills/quality-refactor/scripts/`) are in
  `biome.json` `formatter.includes` with a `lineWidth` of 80 override. Width 80
  is the scanner's own `line-length` limit, so the files that enforce the
  limit must meet it themselves, or the gate would report findings on its own
  code. The
  scanner takes a file's line-length width from Biome only when the file is in
  both `files.includes` and `formatter.includes`; a file in neither is judged
  at the default 80 and the preflight never reflows it. Add a new gate module
  under a name that matches the glob.
- The pull-request gate identifies a finding by rule, `symbol` (the innermost
  function around it, which the scanner stamps on per-file findings inside a
  function; file-length and project-level findings carry none) and the message
  with digits masked. Two findings of one rule and message in different
  functions are separate findings, so a move between functions is not hidden.

Use `apply_patch` for edits. Keep documentation and tests focused on the
current advisory/report-only contract; do not revive retired decision-ledger
language to explain a fixture or compatibility path.
