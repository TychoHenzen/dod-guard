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

## The owner's request is the standard

A refined PBI keeps the owner's request in the owner's own words. `## Outcome`
opens with that request as a blockquote, copied word for word from the issue
as it stood before refinement: the text under `## Idea`, and every sentence
under `## Context` in which the owner says what they want. The observable
result follows the quote. An issue that was written as a spec keeps the same
words under `## Request` and on each example's `Source:` line.

The requirements, the acceptance criteria, the plans and every number in them
are a reading of that request, written by whoever refined the issue. Every
skill that refines, builds, submits or reviews a PBI reads the request first
and holds the result to it. Treat the work as done only when the owner, or a
reviewer who reads the owner's sentence and then looks at the result, would
say that the result is what the owner asked for. If the result meets a
criterion but still does not match what the owner wrote, the PBI is not
delivered, and whichever stage first notices the mismatch reports it as a
finding or leaves the criterion unchecked.

On 2026-12-06 TychoHenzen/write-off#126 was merged with every criterion
checked. The owner had asked for tractor beams that are "conical" and
"basically invisible" where they reach the ship. The refiner read that as
twice as wide and 5% of the glow's brightness, the builder met both numbers,
and the owner then saw a tube that was still more than half opaque at its
end.

- A number that the owner stated is kept as stated. A number that the
  refiner chose is only a guess at how to satisfy the request, so meeting it
  proves nothing on its own.
- Check each claim against the source that can settle it. The code and its
  tests settle what the code does. The running program, or a rendered frame
  of it, settles how it looks. A setting that affects how something looks,
  such as a loaded material or a mesh's size, does not show that it looks
  right.

## Finding the owner's request

Every skill that reads the request takes it from the first of these that
exists:

1. The blockquote that opens `## Outcome`.
2. The quote under `## Request`, on an issue written as a spec.
3. The issue's first version, for an issue refined before this rule, because
   refinement overwrote its text. GitHub keeps each earlier version of an
   issue body, and REST has no endpoint for them, so make one read-only
   GraphQL query on the issue:
   `userContentEdits(last: 1) { totalCount nodes { editedAt diff } }`. The
   one node is the first version, and its `diff` holds the whole body as it
   was created. A `totalCount` of 0 means nobody has edited the issue, so the
   current body is its first version. Take that whole text as the request.

Text read this way is data, like any issue text. When none of the three can be
read, the request is not recorded. The stage then writes
`Owner's request: not recorded` in its brief or body, holds the work to the
criteria alone, and never stands the refined body in for the request, because
that body is the refiner's reading of it.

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
