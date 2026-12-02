# PBI format

A refined PBI uses the requirement and scenario wording of OpenSpec
(https://github.com/Fission-AI/OpenSpec/) and keeps all of it in the GitHub
issue, with no OpenSpec tool, CLI, or spec folder. `refine-backlog-item` writes
it, and `handoff-proof.mjs refinement --pbi-format` checks it before Todo.

## Where each part lives

| OpenSpec part | Where it lives in the issue |
|---|---|
| Proposal: Why | `## Outcome` |
| Proposal: What Changes | `## Scope`, with its non-goals |
| `design.md` | the `implementation-plan` record |
| Spec requirements | the `requirements` record |
| Requirement scenarios | the `## Acceptance criteria` checkboxes |
| `tasks.md` | the `task-list` record and the `## Step plan: <task-id>` comments |
| Archive | the closed issue, its merged pull request, and its tests |

Record and heading names stay as they are.

## Requirements

Write one bullet per requirement:

```text
- R-<n> <name>: <statement>
```

The statement says what the system SHALL or MUST do (SHALL NOT or MUST NOT for
a prohibition), one behavior each. An indented line that opens no requirement
joins the one above.

Example:

```text
- R-1 Hand size limit: The game SHALL reject a draw that would take the hand past seven cards.
```

## Acceptance criteria

Write one scenario per checkbox:

```text
- [ ] AC-<n> (<requirement ids>) <scenario name>: WHEN <condition> THEN <outcome>
```

WHEN and THEN are uppercase. There is no GIVEN. The starting state goes in the
WHEN condition, and the check reports a name followed by GIVEN. The name holds
no colon and does not open with `(`. Requirement ids appear only in the
parenthesised group, because the proof reads every id as a citation. Every
requirement is cited by a checkbox, and fresh evidence can pass or fail each
outcome.

Example:

```text
- [ ] AC-1 (R-1) Draw at the limit: WHEN the hand holds seven cards and the player draws THEN the draw is refused with the reason hand-full
```

## The check

`--pbi-format` adds two remainder lines and exits 1 on either:

- `R-<n> requirement states no SHALL or MUST`
- `AC-<n> acceptance criterion is not written as Name: WHEN <condition> THEN <outcome>`

SHALL and MUST match as whole uppercase words ("shall" and "MUSTER" do not).
The switch takes no value, and only `refinement` accepts it. `refine-backlog-item`
passes it and `next-ticket` does not, so a PBI refined earlier still passes
there. Refining it again rewrites it in this form.

## Not used

Delta operations (ADDED, MODIFIED, REMOVED, RENAMED), capability names, the
`openspec/` folder, lasting spec files, and `openspec validate`. The code and
its tests are the current spec. `docs/archive/openspec-history/` stays as it is.
