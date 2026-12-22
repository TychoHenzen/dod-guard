# Rule Reference

One section per scanner rule: what it measures, why the bound is where it is,
how to fix it, and how it can be wrong. Refactoring names in *italics* are from
Fowler's catalog - see `catalog.md`.

The matrix below is the single source-and-disposition catalog for configured
rules. Thresholds are diagnostic starting points for review, not universal
Clean Code limits or correctness gates. A finding is evidence to inspect with
the surrounding design, tests, language, and repository conventions. The
scanner remains advisory when a source pattern cannot prove intent.

## Source and disposition matrix

| Rule | Source contract | Configured signal or disposition |
| --- | --- | --- |
| `line-length` | `formatting/vertical-structure.md`; `emergence/pragmatic-size.md` | Files are judged against the width W their repository declares in Biome (JS/TS), `.editorconfig` or ruff (Python): medium above W, high above the larger of W and 120. Without one, 80 / 120. Wrap or rename when it improves intent, not to satisfy a number blindly. |
| `file-length` | `classes/srp-and-class-size.md`; `emergence/pragmatic-size.md` | 100 preferred / 300 hard diagnostic signals; split at a real responsibility boundary. |
| `partial-type-length` | `classes/srp-and-class-size.md`; `successive-refinement/polymorphic-parsing-and-errors.md` | 100 preferred / 300 hard combined lines of a C# partial type split across hand-written files; a partial split is not a responsibility boundary. |
| `function-length` | `functions/small-and-focused.md`; `emergence/pragmatic-size.md` | 30 preferred / 60 hard diagnostic signals; extract a named concept when cohesion or verification suffers. |
| `complexity` | `functions/small-and-focused.md`; `smells-and-heuristics/structure-and-abstraction.md` | 5 preferred / 10 hard diagnostic signals; simplify paths when the function stops expressing one idea. |
| `param-count` | `functions/arguments.md` | 3 preferred / 7 hard diagnostic signals; introduce a parameter object or query when arguments form a clump. |
| `nesting-depth` | `functions/small-and-focused.md`; `smells-and-heuristics/structure-and-abstraction.md` | 3 preferred / 5 hard diagnostic signals; use guard clauses when depth obscures the main path. |
| `types-per-file` | `classes/srp-and-class-size.md`; `emergence/pragmatic-size.md` | More than 1 top-level type is a navigability signal; split only when the resulting ownership is clearer. |
| `duplicate-block` | `smells-and-heuristics/functions-and-duplication.md`; `emergence/duplication-and-reuse.md` | Six-line windows and two sites are search signals; retain coincidental duplication when sharing would couple unrelated concepts. |
| `comment-bloat` | `comments/intent-and-limits.md`; `comments/bad-comments.md` | 2x preferred / 4x hard comment-to-code ratios are review signals; retain context a reader cannot derive. |
| `else-branch` | `functions/polymorphism-and-names.md`; `dispositions.md` | Syntax-only preferred signal; a genuine two-way branch is legitimate and remains reviewable. Non-if `else` forms (Rust let-else, Python loop and try else, C/C++/C# `#else`, Kotlin `when` `else ->`) are quiet. |
| `unnamed-tuple` | `meaningful-names/intent-and-disinformation.md` | Declared tuples are naming signals; local destructuring is not a finding. |
| `dead-export` | `smells-and-heuristics/functions-and-duplication.md` | Reference-graph evidence, including uses elsewhere in the symbol's own module; reflection, dependency injection, dynamic imports, and manifests remain explicit review cases. |
| `unused-local` | `smells-and-heuristics/functions-and-duplication.md` | Static same-file reference evidence; dynamic TypeScript lookups, reflection, and string dispatch can still trigger a false positive and require human review. |
| `test-only-export` | `smells-and-heuristics/functions-and-duplication.md` | Test-only reachability is advisory because fixtures and production seams share the same graph shape. |
| `commented-out-code` | `comments/bad-comments.md` | Comment syntax is a removal signal; version control retains historical code. |
| `comment-restates-code` | `comments/bad-comments.md`; `comments/intent-and-limits.md` | Repeated intent is a review signal; keep a comment that explains a non-obvious constraint. |
| `comment-metadata` | `comments/bad-comments.md` | Stale author/history metadata is a review signal; keep current tool or protocol metadata when it is required. |
| `comment-placeholder` | `comments/bad-comments.md`; `comments/good-comments.md` | Empty placeholders are a review signal; replace them with an actionable issue or useful context. |
| `comment-missing-reference` | `comments/intent-and-limits.md` | An incomplete reference is a review signal; the scanner does not infer which external source was intended. |
| `output-parameter` | `functions/arguments.md` | Explicit output syntax is a design signal; caller-owned mutation or framework contracts may justify it. Overrides and C# `Deconstruct` are quiet. |
| `flag-parameter` | `functions/arguments.md` | Explicit boolean behavior switches are review signals; data booleans and one coherent operation may remain. Overrides and parameterized-test data columns are quiet. |
| `wildcard-import` | `smells-and-heuristics/overview.md`; `dispositions.md` | Retain only syntax-proven Python/Rust wildcard findings; quiet language forms without the same proof. Rust test-region wildcards are quiet. |
| `naming-encoding` | `meaningful-names/intent-and-disinformation.md` | Explicit `m_`/`f_` member prefixes are review signals; other naming policy stays language or repository-specific. |
| `build-entrypoint` | `smells-and-heuristics/comments-and-environment.md` | Missing root build command is a reproducibility signal; the scanner does not invent project commands. |
| `test-entrypoint` | `smells-and-heuristics/comments-and-environment.md` | Missing root test command is a reproducibility signal; the scanner does not infer a complete test workflow. |
| `todo-marker` | `comments/good-comments.md`; `comments/bad-comments.md` | Bare deferred-work markers are review signals; linked, current work items may be retained. |
| `stateless-method` | `classes/srp-and-class-size.md`; `emergence/pragmatic-size.md`; `dispositions.md` | Syntax-only candidate for a free function; ownership and framework intent are not inferred. Overrides, interface, `virtual` and `abstract` members are quiet, public C# methods of a type with a base list are quiet, and C# bare calls and writes of inherited members count as state. Bodiless TypeScript signatures are quiet; Python is unsupported. |
| `layer-direction` | `packageLayers` in `.quality-guard.json` | High. A package depends on a package in a higher layer. Silent without the setting. |
| `layer-cycle` | `packageLayers` in `.quality-guard.json` | High. Packages in one layer depend on each other in a loop. |
| `layer-undeclared` | `packageLayers` in `.quality-guard.json` | High. The setting and the packages do not match, so a dependency would go unjudged. |
| `package-bypass` | `packageLayers` in `.quality-guard.json` | High. npm source reaches a sibling package its `package.json` does not list. |
| `assumption-marker` | `comments/good-comments.md`; `comments/intent-and-limits.md` | Retired from generic scanning: `ASSUMPTION` has no source/use contract, so it is quiet rather than a policy finding. |
| `test-quality` | `smells-and-heuristics/test-strategy.md` | Separate report-only T1-T9 evidence path; manifests and coverage observations are diagnostic, never a commit gate. |

## Resolving authority sources

Each path in the matrix's **Source contract** column is relative to the
external Clean Code collection at
`<DOD_GUARD_KNOWLEDGE_BASE_DIR>/entries/clean-code/<source-path>`. Set
`DOD_GUARD_KNOWLEDGE_BASE_DIR` to the vault parent; the knowledge-base server
adds `entries` itself. For example, `functions/arguments.md` resolves to
`<DOD_GUARD_KNOWLEDGE_BASE_DIR>/entries/clean-code/functions/arguments.md`.
Do not resolve these paths against the installed Quality Guard plugin: the
plugin ships the policy synthesis, while the configured knowledge base owns
the source-linked entries.

---

## `dead-export` - exported, never referenced

**Detects:** a public symbol with zero references anywhere in the scan,
counting uses elsewhere in its own module (see "Uses inside its own module"
below). Entry-point files (`index`, `main`, `mod`, `lib`, `cli`, `program`,
`app`, `server`, `setup`, `conftest`, `__init__.py`) are exempt. An export
that only its own module uses is therefore not reported: it is live code that
happens to be exported, not dead code.

A public C# type marked `[GlobalClass]` counts as engine registration, so it is
not reported. A repository that builds more classes by attribute, such as a
dependency-injection container that finds every `[Service]` class, lists those
attribute names under `registeredAttributes` in `.quality-guard.json`
(`{"registeredAttributes": ["Service"]}`). Only the attribute sections directly
above the declaration count. A name matches its long form
(`[ServiceAttribute]`), a qualified form (`[Godot.Service]`,
`[global::Godot.GlobalClass]`), a `type:` target, arguments, generic
arguments, and a place in a combined list (`[Tool, Service]`). A longer name
such as `[ServiceX]`, a mention inside arguments such as `typeof(Service)` or
`[Tool(1, Service)]`, and an `assembly:` or `module:` target do not.

**Uses inside its own module.** In the file that declares the symbol, a whole-word
occurrence of its name (in code, or in a string interpolation capture) counts
as a production use unless it is one of these self-references or shadowed
names:

- (a) the declaration itself;
- (b) a name inside an `export { ... }` list;
- (c) a binding declaration of that name: `function`, `class`, `interface`,
  `type`, `enum`, `const`, `let`, `var`, `def`, `struct` or `record` followed
  by the name;
- (d) anything inside the symbol's own declaration: a function's extent from
  the function parser, a class, interface, enum, struct or record body from
  the type parser (an indented block for a Python `class`), or a `const`,
  `let`, `var` or `type` statement up to the end of its initializer;
- (e) anything inside a function from the function parser that has a
  parameter of that name, the parameter included, because there the name
  means the parameter.

So recursion, a constructor, a self-typed member, a same-named parameter and
an `export { f }` line leave a symbol unused, while a `main()` in the same file that calls it makes
it used. When the symbol's own declaration cannot be found, same-file
occurrences do not count at all, which keeps the earlier file-blind result
rather than guessing. This applies to every language except Rust, which has
its own same-file rule (below).

Known limits: rule (e) sees only parameters of functions the function parser
finds. Declarations, methods, assigned arrows (`const f = (name) => ...`),
`function` expressions, Python `def`, and C#, Java, Kotlin, C++, Go and Rust
functions are covered. A same-named binding still counts as a use when it is
a destructured parameter (`f({ name })`), a parenthesis-free arrow parameter
(`name => ...`), an arrow passed inline as an argument (`xs.map((name) =>
...)`), a `catch (name)` clause, a `for (const name of ...)` loop variable or
a Go receiver. A keyword-declared local of that name inside another function
(`const name = ...`) is also not a scope: rule (c) drops only its declaration,
and its later mentions count as uses. An interpolation capture records only its
line, so one on any line the declaration touches is treated as inside it. A
top-level comma in a `const` type annotation (`Record<string, X>`) ends the
statement extent early, so a self-reference after that comma counts as a use.

**Why hard:** dead code is read, maintained, refactored, and reasoned about by
every future reader, and pays back nothing. It also lies - a reader assumes an
export has callers and looks for them.

**Fix:** *Remove Dead Code*. Delete the symbol and its tests. If it is a public
API of a published package, that is the one real exception - mark it and move
on.

**Non-code references count.** A Godot node connects a script through a
`.tscn`, and a project file connects a class through a path. The scanner reads
these manifest files as reference evidence, so a `PlayerController` attached to
a scene node is live even though no code names it. A hit in a manifest counts
as a production reference, never a test reference, because scene and config
wiring is real usage. `MANIFEST_EXTS` in `scripts/lib/config.mjs` lists the
extensions. Manifests are collected from `--root`, not from the scanned target
paths, because the scene file that wires a script routinely sits above the
directory being scanned. Inside a git repository a manifest git ignores is
skipped, like any other ignored file, because CI's fresh checkout never holds
it.

Generic data formats are deliberately not manifest extensions. That covers
`.md`, `.json`, `.yaml`, `.xml` and `.toml`. A file that mentions a class name
is not usage, and counting it hides real dead code. Those formats are also the
shape most build artifacts, caches and audit reports take. Such files are
usually gitignored, so counting them made the same commit pass on a developer
machine and fail in CI.

**False positives:** symbols reached by reflection, dependency injection by
string name, or dynamic `import()`. Check before deleting a symbol whose name
appears in a decorator or in a file type the manifest list does not cover.

**Rust's own-file test module counts too.** A `#[cfg(test)]` module usually
sits in the same file as the code it tests. A reference from inside one is
test evidence, not production evidence, and a reference from outside one in
that same file is production evidence, the same as a reference from any other
file. For Rust only the declaration occurrence itself is excluded; the
self-reference rules (b) to (d) above do not apply. Because the test module
is counted, a `pub fn` referenced only by its file's own `#[cfg(test)]`
module reports as `test-only-export`, not `dead-export`.

---

## `unused-local` - private, never called in its own file

**Detects:** a free function in TypeScript/JavaScript or Rust that has no
export keyword and appears exactly once in its file - its own definition. Class
methods are excluded (they can be called through an instance from anywhere).

**Why hard:** in these languages a file is a module, so a non-exported symbol
that its own file never calls is unreachable by construction. This is not a
heuristic; it is a proof.

**Fix:** *Remove Dead Code*.

**False positives:** functions referenced only inside a plain string literal,
dynamic TypeScript/JavaScript lookup such as `globalThis["foo"]()`, reflection,
dependency injection, or other string-based dispatch can still be reported.
Review these cases before deleting a symbol; the scanner does not resolve
runtime name lookup.

**Rust is the opposite risk: a false negative, not a false positive.** Every
double-quoted Rust string, not only a `format!`/`println!` argument, is
scanned for `{identifier}` captures, because telling a format-macro argument
apart from an ordinary string would need a real parse of the call site. A
name that appears only inside some unrelated plain string, never actually
interpolated anywhere, reads as a reference and hides the symbol from this
rule. This can only suppress a real violation, never invent one, so it is
left as-is rather than fixed.

---

## `test-only-export` - production code that only tests use

**Detects:** an export with zero references from non-test files and at least
one from a test file. A use elsewhere in the export's own module is a
non-test reference, by the same rule and with the same self-reference
exclusions as `dead-export` ("Uses inside its own module"). A function that
its own file's `main()` calls is therefore production code even when only a
test imports it, while a symbol whose only same-file mentions are its own
recursion, constructor or `export { ... }` entry is still reported.

**Why it matters:** this is the most expensive kind of dead code, because it
comes with tests that make it look alive. The tests pass, the coverage number
is good, and none of it runs in production.

**Why this remains medium:** two different things look identical here. One is a
production symbol that only tests call. The other is a test-support symbol that
only tests are ever supposed to call. A fixture builder, a fake, or a scenario
harness has exactly the same reference graph as real dead code. When the rule
was an error it marked whole test harnesses for deletion. It now reports an
advisory finding for human review rather than deciding whether a commit passes.

**Declare your harness directories.** Pass `--test-path=<fragment>` once per
directory that holds test-support code the built-in patterns miss, for example
`--test-path=Scenario/`. A file whose relative path contains the fragment
counts as test code, so its exports are never subjects of this rule. The
built-in patterns already cover `test`, `tests`, `__tests__`, `testing`,
`fixtures`, `harness`, `mocks`, `stubs`, and the `.test.`, `.spec.` and
`.test-support.` name forms.

**Rust needs no `--test-path` for its own `#[cfg(test)]` module,** because
that module lives inside the same file as production code, not in a
separate test file or directory `--test-path` could point at. A `#[cfg(test)]`
or `#[cfg(all(test, ...))]` block is recognized directly: a reference from
inside one counts as test evidence for this rule, the same way a whole test
file's reference does everywhere else. See `dead-export` above for how Rust
counts the symbol's own file.

**Fix:** delete the symbol and its tests together. If the logic is genuinely
needed but only reachable through a larger unit, test it through that unit
instead. That is the test you actually wanted.

**Exception:** a symbol exported purely as a seam for dependency injection.
That is a real pattern. Note it and keep it.

---

## `duplicate-block` - the same six lines in two places

**Detects:** identical windows of six consecutive non-trivial lines, compared
after whitespace normalization, across all scanned files. Comment lines are
ignored, as are C# `using` directives (`using var` and `using (...)` statements
are not); a window needs at least four distinct lines so that repetitive data
tables do not register.

**Why this is a diagnostic signal:** the second occurrence is where duplication
can become a maintenance hazard, because now a fix can be applied to one and
not the other. The threshold points to a review; it does not prove that two
conceptually unrelated blocks must be merged.

**Fix:** *Extract Function*, then *Move Function* if the extracted function has
a natural home. If the two copies have small differences, *Parameterize
Function*. If they differ only in a flag, do **not** add a boolean parameter - see `else-branch` and *Remove Flag Argument*.

**When to leave it:** two blocks that are textually identical but conceptually
unrelated will diverge, and merging them creates coupling. This is a real case
and it is rarer than it feels. Note it explicitly rather than silently skipping.

---

## `commented-out-code` - a statement inside a comment

**Detects:** a non-doc comment whose text both starts like a statement
(`if`, `for`, `return`, `const`, `function`, `def`, `public`, `import`, ...) and
ends with a terminator (`; { } [ ] ) ,`). Doc comments are exempt so that prose
quoting code is not flagged.

**Why hard:** it is a note that says "this might come back" written to a place
nobody reads on purpose. Version control already stores it, with the commit
message explaining why it left.

**Fix:** delete it.

---

## `types-per-file` - one type per file

**Detects:** more than one top-level `class` / `interface` / `enum` / `type` /
`struct` / `trait` / `record` in one file. Nested types are not counted, and a
wrapping `namespace` / `mod` / `package` block does not count as nesting.

**Why this is a diagnostic signal:** the bound is 1, with no preferred tier,
because there is no "mostly one type." The rule points at navigability and
ownership; it does not prove that every related type must move to another file.
Keeping diffs, blame, and merge conflicts around one concept still depends on
the actual design boundary.

**Fix:** *Extract Class* into a new file named for the type. Put small related
types in a sibling directory, not a shared file. A discriminated-union member
set is the common objection - those still get one file each, plus one file for
the union.

**Note:** this rule is where LLM-written code fails most consistently, because
"these types are related" feels like a reason to co-locate. Relatedness is what
directories are for.

---

## `file-length` - 100 preferred, 300 hard

**Detects:** total lines, including blanks and comments. A file that ends with
a newline counts as `wc -l` counts it. A last line without a newline counts
too. `partial-type-length` counts each file the same way.

**Why these numbers:** 100 lines is a useful first review point and 300 is a
stronger signal that a reader may need search instead of a single mental model.
They are not a universal file-size law. A cohesive file can be better than a
split that creates two owners which must always change together.

**Fix:** the split has to follow a real seam - *Extract Class*, *Extract
Function* into a new module, or *Split Phase* when the file does two things in
sequence. If no seam exists, a long cohesive file is better than two files that
must always change together. Do not introduce partial classes solely to satisfy
numeric file or line limits. A partial class is appropriate only for a strong,
documented domain, framework, or ownership reason; otherwise say so and leave a
cohesive class alone. The scanner measures a split partial type as one unit
through `partial-type-length`, so moving members into another `partial` file
does not clear this finding.

---

## `partial-type-length` - 100 preferred, 300 hard, across files

**Detects:** a top-level C# `partial` type whose declarations sit in more than
one hand-written `.cs` file in the same directory and namespace. The metric is the combined
line count of every declaring file, reported on each of them. Compiler and
source-generator output (`*.g.cs`, `*.g.i.cs`, `*.Designer.cs`,
`*.generated.*`) is not counted, and a single `partial` declaration, such as a
Godot node script, is never a finding.

**Why this is a diagnostic signal:** a partial type is still one class. Its
fields, invariants, and reasons to change are shared by every file that
declares it, so splitting it by member group hides its size from `file-length`
without reducing what a reader must hold in mind.

**Fix:** treat it as a `file-length` finding on the whole class. Merge the
parts back, then *Extract Class* for each cohesive group of fields and the
methods that use them, *Move Function* for operations that belong to another
owner, or *Split Phase* when the class runs two stages in sequence. Keep a
split partial only for a documented framework, generator, or ownership reason.

---

## `function-length` - 30 preferred, 60 hard

**Detects:** lines from signature to closing brace (or dedent, in Python).

**Why this is a diagnostic signal:** it points at the *Long Method* smell. A
function longer than a screen may be harder to verify by reading, but the
number alone does not prove that extraction improves the design.

**Fix:** *Extract Function* - but extract a **concept**, not a line range. If
you cannot name the extracted function without referring to its position
("part two", "step three", "helper"), the split is in the wrong place.

---

## `complexity` - 5 preferred, 10 hard

**Detects:** cyclomatic complexity, counted as 1 plus each `if`, `for`,
`while`, `case`, `catch`, `&&`, `||`, ternary, and (in Rust) `match` arm. A
null fallback (`??`, `??=`) and a nullable type suffix (`int?`) add nothing.

**Why 10 is a stronger signal:** at complexity 10 a function has at least 10
independent paths, which is roughly where exhaustive testing often becomes
impractical and readers may start missing a branch. It is not a universal
correctness boundary.

**Why 5 is a preferred signal:** many functions that do one thing land at 1 -
4, so a function at 6 deserves review. It can still be one coherent operation.

**Fix, in order of preference:**

1. *Replace Nested Conditional with Guard Clauses* - usually the biggest win.
2. *Decompose Conditional* - name the condition, name the branches.
3. *Consolidate Conditional Expression* - merge conditions with the same result.
4. *Replace Conditional with Polymorphism* - for a switch on a type code.
5. *Extract Function* - last, because it moves complexity rather than removing
   it. Splitting a complexity-12 function into two complexity-6 functions that
   are always called in sequence is laundering, not simplification.

---

## `nesting-depth` - 3 preferred, 5 hard

**Detects:** maximum brace depth inside a function body. The function's own
braces do not count, so a statement directly in the body is at depth 0.

Python counts block levels instead, the same way: each `if`, `for`, `with`
or other block opened inside the body is one level. Only logical lines are
measured. A line that begins inside an open bracket, after a backslash, or
inside a multi-line string continues the statement above it and is skipped,
so a long call, a list of strings or a test's multi-line text adds nothing.
Levels come from the indentation stack, not from dividing by four, so
2-space and 4-space files count the same.

**Why this is a diagnostic signal:** each level is a condition the reader has
to hold. Depth 5 can mean five simultaneous conditions to understand the
innermost line, but the count alone does not establish a defect.

**Fix:** *Replace Nested Conditional with Guard Clauses*. Invert the condition,
return early, and let the happy path run at depth 1. This usually fixes
`else-branch` and `complexity` in the same edit.

---

## `param-count` - 3 preferred, 7 hard

**Detects:** declared parameters. `this` is not counted, and neither is a
Rust receiver in any of its forms: `self`, `mut self`, `&self`, `&mut self`,
and the same with an explicit lifetime (`&'a self`, `&'a mut self`). Only the
bare `self` form used to be excluded; a method taking `&self`, by far the
more common form in real Rust code, used to count its own receiver as a
declared parameter.

**Why 7 is a stronger signal:** it points at the *Long Parameter List* smell.
Past a handful, call sites can become positional puzzles and every insertion is
a breaking change no compiler catches when the types happen to match.

**Why 3 is a preferred signal:** most functions that need four arguments may be
being handed a *Data Clump* - a group of values that always travel together and
want to be a type.

**Fix:**

- *Introduce Parameter Object* for a data clump.
- *Preserve Whole Object* when you are passing three fields of the same object.
- *Replace Parameter with Query* when the callee can derive the value.
- *Remove Flag Argument* for booleans - a boolean parameter means the function
  is two functions.

---

## `output-parameter` - explicit output parameters

**Detects:** C# `ref` / `out` parameters and Rust parameters whose type is
directly `&mut T`. It does not infer output intent from names, containers,
mutation, call sites, or unsupported languages.

**Why hard:** an output parameter makes a function's result flow through a
second channel. Callers must allocate and pass a value before they can see
what the function produced.

**Fix:** return the produced value, or return a small named result type when
the operation has more than one result.

**False positives:** APIs that must mutate caller-owned state or satisfy an
external framework contract can keep the parameter. The scanner deliberately
leaves Python and TypeScript output idioms quiet because their syntax does not
prove output intent.

**Not reported:** an override or a C# explicit interface implementation,
which keeps the signature its base type declares (`JsonConverter.Read(ref
Utf8JsonReader reader, ...)`), and C# `Deconstruct`, which the language
requires to use `out`. `in` and `ref readonly` are inputs, not outputs. A
signature the author chose, such as `TryRead(string text, out int value)`,
is still reported.

---

## `flag-parameter` - explicit boolean flags

**Detects:** C# `bool` / `System.Boolean`, TypeScript `boolean`, and Rust
`bool` parameters when the type is explicitly declared. Inferred, generic,
union, nullable, optional, and default-valued forms are left quiet. C# `ref`,
`out`, and `in` modifiers do not suppress an explicit boolean type signal;
Rust reference types and TypeScript's fake `this` parameter remain quiet.

**Why hard:** a boolean argument usually selects between two behaviors, which
means the function has two responsibilities hidden behind one call shape.

**Fix:** split the behaviors into named functions, or replace the flag with a
policy type when the choice is an actual domain value.

**False positives:** a boolean that is data rather than a behavior switch can
be valid. Keep it when the two paths are genuinely one operation and the name
makes the policy obvious.

**Not reported:** an override, which keeps its base type's signature
(`Dispose(bool disposing)`), and a parameter of a parameterized test marked
`[Theory]`, `[InlineData]`, `[MemberData]`, `[ClassData]`, `[TestCase]`,
`[TestCaseSource]`, `[DataTestMethod]` or `[DataRow]`. Its bool is a column
of the test's data, not a switch the author can split. A test helper called
with a literal, such as `Run(bool verbose)`, is still reported.

---

## `wildcard-import` - explicit wildcard imports

**Detects:** Python `from module import *` and Rust `use path::*` declarations.
These are the only J1 forms with a syntax-proven wildcard boundary in the
generic scanner.

**Why hard:** wildcard imports hide the names a file depends on and make the
public namespace harder to review. Import explicit names instead.

**When quiet:** C# namespace `using`, TypeScript namespace imports and
`export *`, inherited or static constants, and enum-like declarations are not
reported. Those forms do not prove the corresponding Java-origin smell without
language-specific semantic evidence. A Rust `use path::*` inside a
`#[cfg(test)]` region (for example `use super::*;` in a test module) is quiet,
matching how per-function rules skip Rust test regions. The same import outside
a test region stays reported.

---

## `naming-encoding` - member type/scope prefixes

**Detects:** C#, TypeScript, Rust, and Python member declarations or `self`
assignments whose name begins with the explicit `m_` or `f_` prefixes named by
Clean Code's N6 guidance. This is review-level evidence, not a semantic naming
verdict.

**Why hard:** type and scope encodings make readers translate private shorthand
that modern tools already expose. Remove the prefix and keep the name focused
on intent.

**When quiet:** local variables, arbitrary abbreviations, generated/interop
paths, and project-specific naming conventions outside the two accepted prefixes
are not reported. N1-N5 and N7 remain semantic guidance rather than generic
findings.

---

## `unnamed-tuple` - tuple types

**Detects:** named and unnamed tuple types in supported type positions:
TypeScript `: [A, B]` and `[first: A, second: B]`; C# `(int, string)` and
`(int first, string second)` return types; Rust `-> (A, B)`; Python
`-> Tuple[A, B]`.

**Why this is a diagnostic signal:** `result.0` and `result[1]` carry no
meaning, so every call site re-derives what the fields are. Adding or
reordering a field silently breaks every destructuring that still compiles.

**Fix:** *Replace Primitive with Object* - declare a named type such as a
record, struct, class, or interface. Naming tuple elements does not exempt the
tuple. Local destructuring (`const [a, b] = ...`) is not flagged because it is
not a declared tuple type.

---

## `else-branch` - review guard clauses

**Detects:** an `else` that closes an `if` branch in a function body, including
`else if`. Each such `else` counts once: a Rust
`if a {..} else if b {..} else {..}` chain counts 2, while a Python
`if`/`elif`/`else` chain counts 1, because an `elif` is not counted on its own.
The Python conditional expression `a if c else b` is still counted, since it is
an if form.

**When quiet:** Rust let-else guards (`let Some(v) = o else { return 0; };`),
Python `for`, `while`, and `try` `else` clauses, C/C++/C# preprocessor `#else`,
Kotlin `when` arms (`else ->`), and the word `else` inside comments or strings
do not close an `if`, so they are not counted.

**Known limit:** a Python continuation line, either a backslash continuation or
a line inside brackets, that starts at or left of the indent of its `def` line
ends the function body early, so an `else` after it is not seen. The function
extent comes from the Python body parser, not from this rule.

**Why preferred, not hard:** an `else` is not wrong, but it is the single most
reliable marker of a function that could read top-to-bottom and does not. A
guard clause states a precondition and leaves; an `else` asks the reader to
carry both branches to the end of the function.

**Fix:** options to review, not mandatory rewrites: *Replace Nested Conditional
with Guard Clauses* handles the exceptional case first and returns. For an
`else if` chain dispatching on a type, *Replace Conditional with Polymorphism*
or a lookup table is the other option to review.

**When to keep it:** a genuine two-way branch where both sides are equally
"normal" and both produce a value. Ternaries and expression-position matches
are fine.

---

## `stateless-method` - a method that never touches state

**Detects:** a non-static method inside a class whose body references neither
`this`/`self` nor any field declared in that class. In Rust there is no class
body to check: a struct's fields live in the `struct`, and its methods live
in a separate `impl` block. This rule now follows that split, attributing an
`impl Type { ... }` block's methods to the matching `struct Type`'s fields in
the same file. Before this, no Rust `impl` block was ever attributed to a
type at all, so this rule never fired on Rust code, silently, for every file.
When a type's `impl` block is in the file but its `struct` is not, field
access cannot be proven either way, so the method is left unreported rather
than guessed at.

**Implicit calls:** in C#, Java/Kotlin and C++ a bare call such as `Check()`
reaches a sibling instance method through the implicit `this`, so a method
whose body makes one is not reported. A call on another object
(`other.Check()`), a call to a `static` sibling, a call to itself, and a name
that only appears in a comment or string do not count. TypeScript and Rust need
an explicit receiver, so a bare call there is not a call on the type.

**Inherited members (C#):** a class or record whose base list starts with a
base class reaches that class's members through the implicit `this`, and the
base class usually lives in another file or a library such as Godot. A bare
call (`QueueFree()`, `GetNode<Label>("t")`) or a statement-level write
(`Visible = false;`, `Priority += n;`, `Count++;`) of a PascalCase name that
the file does not declare as static or as a local function is taken as
inherited state, so the method is not reported. `base.X` counts in any C#
class. A first base entry named `I` plus a capital letter is taken as an
interface, so a class that only implements interfaces gains nothing, and a
struct or `record struct` never does. An object or `with` initializer
(`new Options { Limit = n }`) sets the new value's members, so its member
names do not count. The cost: a `using static` import called in a derived
class, such as gdUnit's `AssertThat`, looks the same as an inherited member,
so that method goes quiet. A bare read (`if (Visible)`, `GlobalPosition.X`)
cannot be told apart from a type name, so it still counts for nothing. Java's
`extends` has the same gap and is not handled.

**Base list (C#):** a public method of a class, record or struct whose name is
followed by a base list (`: IWalker`, `: Node`) is not reported. The interface
is usually declared in another file and C# makes an implicit implementation
public, so the scanner cannot see which public method implements it and takes
all of them as bound to the type. A single file cannot tell a base class from
an interface either, so a public method of a type that only extends a base
class is quiet too. The cost: a real stateless public method in such a type
goes unreported. A private, protected or unmarked method, a generic
constraint (`where T : IComparable<T>`), and any type with no base list keep
being reported. Other languages ignore a base list.

**Nested types (C#):** a method belongs to the innermost type around it, so a
nested test double such as `private sealed class Spawner : ISpawner` inside a
test class is judged by its own base list and primary-constructor parameters,
not the test class's. A name an enclosing type declares still counts as state
for the nested type, so a read of an outer constant does not become a finding.
Other languages keep the outermost type as the owner.

**C# declarations:** a call followed by `with { }`, `switch { }`, an
`is { }` pattern, or an object initializer belongs to an expression, not a
method. Before taking a header as a method, the scanner checks that the text
back to the previous `;`, `{` or `}` is a declaration head: attributes,
modifiers and a return type, or a constructor or finalizer of a type the file
declares. A record or a primary-constructor class is a type, not a method
named after it, and preprocessor lines such as `#region` are blanked first.
This governs every per-function rule, not only this one.

**When quiet:** an `override` (C++'s trailing `override` and Java's
`@Override` too), a C# explicit interface implementation, a `virtual` or
`abstract` member, and every member of an interface keep their place in the
type whatever they read, so none is reported. A local function is not a member
of the type: it is never reported, and a call to one is not a sibling call.
TypeScript and JavaScript method signatures without a body
(interface, type-literal, abstract, overload, and `declare` members) are not
functions, so they are never reported. A return-type annotation is never taken
as the body, so per-function metrics measure the real body. Python is
unsupported: the scanner builds no class spans for Python, so no Python method
is reported.

**Why preferred:** Meyers' guideline - prefer non-member non-friend functions.
A free function can only use the type's public surface, so it cannot become a
hidden dependency on internals, and it does not grow the class's interface. A
data type should hold data.

**Fix:** move it out of the class. C#: an extension method. TypeScript: an
exported function in the same module. Rust: a free function, or a separate
`impl` block that does not take `self`.

**False negatives:** field detection is per-language, and each shape still
has gaps. Java and a plain C# field need their own visibility modifier
(`private int balance;`) to be recognized at all. A C# auto-property
(`Foo { get; set; }`) or expression-bodied property (`Foo => expr;`) is
recognized as a field too, and so is a parameter of a record or a primary
constructor (`record struct Fluid(string Id)`, `class Store(int capacity)`). A
C++ field needs no modifier of its own - fields grouped under a
`private:`/`protected:`/`public:` section are recognized whichever section,
explicit or default, holds them - but a pointer or reference member written
with no space before its name (`int* p;`) is missed. A Rust struct field
needs no modifier either (`bar: i32,`, with or without `pub`). In every
class-based language here, a field inherited from a base type declared in
another file is missed when the method only reads it. C# bare calls and writes
of inherited members are covered above.

---

## `layer-direction`, `layer-cycle`, `layer-undeclared`, `package-bypass` - package layers

**Detects:** package dependencies that break the layers a repository declares.
List the layers in `.quality-guard.json`, bottom layer first:

~~~json
{
  "packageLayers": [
    { "name": "Foundations", "packages": ["App.Common"] },
    { "name": "Domain", "packages": ["App.Rules", "App.Storage"] },
    { "name": "Products", "packages": ["App.Desktop", "*.Tests"] }
  ]
}
~~~

A package may depend on its own layer and on every layer below it. A `*`
matches any text, and an exact name wins over a pattern. Without the setting
all four rules are silent, because layers computed from the graph would fit any
graph that has no loop.

| Rule | Reports |
| --- | --- |
| `layer-direction` | A dependency on a package in a higher layer. |
| `layer-cycle` | A dependency inside one layer that leads back to its own package. A loop across layers always holds a `layer-direction` finding. |
| `layer-undeclared` | A package in no layer, a dependency whose two ends the setting does not both place, a name in the setting that fits no package, a .NET reference with a wildcard or property the scan cannot resolve, or a `ProjectReference` in `Directory.Build.props` or `Directory.Build.targets`. |
| `package-bypass` | An npm import that reaches a sibling package by relative path, or by a name `package.json` does not list. |

**Where the graph comes from:** the manifests, never the import text.

- .NET: `ProjectReference` in `.csproj`, `.fsproj` and `.vbproj`. The package
  name is the file name.
- Cargo: `dependencies` and `build-dependencies`, also per target and through
  `workspace = true`, when they name a path. `dev-dependencies` do not count, because Cargo allows a
  loop through them.
- npm: all four dependency fields of every named `package.json`. A
  `package.json` that lists `workspaces` only groups packages and is skipped.

**In the pull-request gate:** the merge base's declaration decides every
dependency whose two packages it places, and HEAD's decides the rest. A pull
request can therefore add a package and place it at once, but cannot move a
package to excuse a dependency it adds. To change the layers, land the new
declaration first. Violations that were already there do not block when a
repository first declares its layers.

**Fix:** reverse the dependency with an interface in the lower layer, or move
the shared code down. For a loop, move what both packages need into a third
package, or merge the two.

**Not reported:** source files linked from another project with
`Compile Include`, references from an MSBuild file imported by name, crates
replaced through `[patch]`, Rust `#[path]` modules, and packages in other
languages. A declared package in an unread language is
reported as a name that fits no package.

**What it does not prove:** that each package has one job. A package that
everything uses may be a shared vocabulary or a junk drawer, and the graph looks
the same.

---

## `configurable-data` - Clean Code G35

**Detects:** a configuration-looking parameter with a literal default inside a
file matched by a configured lowLevelPathGroups entry. The current proxy
recognizes names such as timeout, retry, limit, path, url, mode, capacity, and
enabled, and only numeric, string, or boolean/null-like literal defaults. The
finding is review evidence, not proof that the value is owned at the wrong
abstraction level.

Configure the ownership boundary explicitly:

~~~json
{
  "pathGroups": { "infrastructure": ["src/infra/**"] },
  "lowLevelPathGroups": ["infrastructure"]
}
~~~

**Fix:** review whether the default belongs at an entry point or policy owner,
then pass the selected value into the lower-level operation.

**Not reported:** files outside configured low-level groups, tests, generated
files, non-configuration parameter names, computed defaults, and Rust
functions. Rust has no ordinary default-parameter syntax, so this exact proxy
is intentionally inapplicable there rather than guessing that Option, Default,
constants, environment reads, or builders mean the same thing.

**False positives:** a low-level function may intentionally own a fallback or
the configured path group may be broader than its real ownership boundary.
Use the finding to review intent; it is never a fail-closed semantic violation.

---

## `transitive-navigation` - Clean Code G36

**Detects:** an explicit this/self receiver followed by at least two simple
zero-argument member calls, such as
this.client.get().store().save(). The rule reports a review candidate with the
receiver, ordered hops, method, and source line; it does not claim that every
chain violates the Law of Demeter.

**Fix:** review whether the operation belongs behind an immediate collaborator,
facade, or aggregate method so the caller does not know the non-immediate
collaborator path.

**Not reported:** local-variable roots, optional or indexed access,
argument-bearing or dynamic calls, declarations, tests, generated files, and
chains whose receiver or hop names contain a configured fluent marker. The
default markers are builder, fluent, pipeline, and query; add repository-specific
markers with fluentMarkers when a legitimate fluent API uses another name.

**False positives:** naming cannot prove that a chain is harmful, and a
two-hop chain may still be a legitimate value transformation. Keep the
finding review-only and treat unsupported syntax as silent rather than
guessing.

---

## `build-entrypoint` - Clean Code E1

**Detects:** a root `package.json` without a `build` script.

**Why:** `npm run build` is one explicit command a contributor can run after
checkout. A project that needs readers to reconstruct its build sequence has no
reliable build entry point.

**Fix:** add a root `build` script that owns the complete build. Cargo and one
.NET project root already have `cargo build` and `dotnet build <project>`; a
Python root needs a `[build-system]` declaration. Multiple root .NET projects
need one selected solution. Unknown layouts produce explicit E1/E2 findings at
the repository root; the scanner does not invent commands.

---

## `test-entrypoint` - Clean Code E2

**Detects:** a root `package.json` without a `test` script.

**Why:** `npm test` is one explicit command for the repository test suite. A
test workflow that must be assembled from local knowledge cannot be verified
consistently.

**Fix:** add a root `test` script that runs the complete suite. Cargo and one
.NET project root already have `cargo test` and `dotnet test <project>`; a
Python root needs `[tool.pytest]` configuration. Multiple root .NET projects
need one selected solution. Unknown layouts produce explicit E1/E2 findings at
the repository root rather than guessed commands.

---

## `line-length` - longer than the formatter width W

**Detects:** characters per line (`text.length`, with no tab expansion and no
grapheme-aware width), judged against a width W:

- medium when the line is longer than W;
- high when it is longer than the larger of W and 120.

The message is `line is N chars (width W)`. Each finding also carries a
`widthSource` field: the Biome config that decided W, relative to `--root`
with forward slashes, or `default` for the fallback. The source stays out of
the message on purpose. The pull-request gate identifies a finding by rule,
`symbol` and message (digit runs normalized). `symbol` is an optional field
of a finding: the name of the innermost function around it. The scanner adds
it to every per-file finding inside a function, and `file-length` and the
project-level rules omit it, so the gate key uses an empty symbol for them. A config path in the message would re-pair every long line as resolved
plus new whenever the deciding config moved between the base and the head, and
the new high copy would block.

**Where W comes from.** For `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`,
`.mjs` and `.cjs` files, W is the line width the repository's Biome formatter
applies to that file. The scanner reads the config itself (it never runs
Biome), following the layering Biome 2.5.3 was observed to use:

- The governing config is the nearest `biome.json` or `biome.jsonc`, searched
  from the file's directory up to `--root` inclusive and never above it.
  `biome.json` wins when a directory has both. The pull-request gate's base
  side therefore reads the exported base tree's own config.
- A nested config with `"extends": "//"` is layered over the next config up.
  A nested config with no `extends` below another config is one Biome
  refuses, so its files fall back, unless it sets `"root": false`, in which
  case it stands alone.
- The file must be matched by `files.includes` and by `formatter.includes`
  (a missing list matches everything). Patterns apply in order and the last
  match decides; a leading `!` or `!!` excludes; a pattern that matches one
  of the file's ancestor directories matches the file. Under `extends`, the
  two configs' lists concatenate, ancestor first, and are all read relative
  to the nested config's directory; the ancestor's own `files.includes` also
  has to admit the file from the ancestor's directory.
- Settings layer in this order, later winning: ancestor settings, nested
  settings, the ancestor's matching `overrides`, then the nested config's
  matching `overrides` (override globs are also read from the nested
  config's directory). Within a layer, `javascript.formatter.lineWidth` beats
  `formatter.lineWidth`.
- A config that applies but sets no width gives W = 80, Biome's default, with
  that config as the `widthSource`.

**Fallback.** A file with no width from Biome, `.editorconfig` or ruff (both
below) uses medium above 80 and high above 120, with `widthSource` `default`
and `(width 80)` in the message. Biome gives a JS/TS file no width when:

- no Biome config sits at or below `--root` on its path, or the file is
  outside `--root`;
- Biome would not format it (an include list leaves it out);
- the last layer to set `formatter.enabled` or
  `javascript.formatter.enabled` sets it to `false`;
- a config in its chain uses an `extends` other than `"//"`, or extends
  `"//"` with no usable config above it at or below `--root`;
- an include list anywhere in the chain, including an override that does not
  match the file, uses glob syntax beyond `*`, `**` and literal segments;
- a `lineWidth` anywhere in the chain is not an integer from 1 to 320;
- the governing config, or the config it extends, will not parse as JSON or
  JSONC, or cannot be read.

None of these throws or writes to stderr; a fixed config takes effect on the
next scan. Configs are cached for one scan only.

In this repository, packages with a `lineWidth` 80 override in `biome.json`
are judged at 80, most other JS/TS at 120, and paths Biome does not format
(for example `packages/quality-guard/skills/`) fall back. The CI gate passes the
checkout directory as the scan `--root`, so the root `biome.json` and each
package override are visible there and widths resolve per path as above.

**Why the formatter width:** the formatter already decides how long a line in
that file may be. Judging the file against a different, fixed number reports
lines the formatter itself produced, which can only be declined. Lines over
120 stay high wherever W is 120 or less, so a `--block-on=high` gate sees the
same high findings as before; a W above 120 deliberately raises the high bound
to W.

**Why 80 / 120 as the fallback:** side-by-side diffs, split editor panes, and
terminal review often assume 80, and a line past it may be doing two things.
Past 120, wrapping is often unavoidable somewhere. Both still point to review
rather than proving that a line is incorrect or that reformatting alone is
useful.

**`.editorconfig` width.** An `.editorconfig` `max_line_length` is a width
source. Precedence: the Biome formatter width for a file Biome formats (above);
otherwise the nearest `.editorconfig` that sets `max_line_length` for the file;
otherwise, for a Python file, the ruff width; otherwise the 80/120 default. A
value of `off` or an invalid value falls back to the next level. Biome's own
`formatter.useEditorconfig` option is not consulted.

**Ruff width.** For a `.py` file, W is `line-length` from the nearest ruff
config, searched from the file's directory up to `--root` inclusive:

- In one directory `.ruff.toml` beats `ruff.toml`, which beats
  `pyproject.toml`.
- The setting is the top-level `line-length` of a ruff file, or the
  `line-length` of `[tool.ruff]` in `pyproject.toml`. A `pyproject.toml` with
  no `tool.ruff` table is skipped.
- The nearest ruff config decides alone. If it sets no positive integer
  `line-length`, or cannot be read, the file uses the 80/120 default.
- `extend` is not followed, and the lint-only `max-line-length` is not read.

**Not width sources:** black, rustfmt and prettier configs are not read.

**Fix:** *Extract Variable* for a long expression - the name is documentation.
Break long parameter lists one per line. Never fix this by reformatting alone
in a file you have not otherwise touched, and never before wave 6.

---

## `comment-bloat` - a comment that outweighs its own declaration

**Detects:** a block of standalone comment lines with five or more lines that
hold words. It fires when that count is more than twice (preferred) or four
times (hard) the lines of code below it. A line holding only comment markers,
a doc-comment delimiter (`/**`, ` */`, a bare `///`), or XML doc markup
(`<summary>`, `</summary>`) does not count, so the same prose weighs the same
in every comment style. `<param name="x">Whether to wrap.</param>` counts for
its words. Doc comments are judged like any other comment: five lines of prose
over a one-line member are still reported. The subject is the run of code lines under the block. That run
stops at the first blank line, or at a line that only closes a bracket.

**Why the ratio and not the length:** ten lines over a forty-line function is
an explanation. Ten lines over a one-line field is an essay. Length alone
would punish the first and miss the point of the second. The ratio remains a
review signal, not a ban on long explanations.

**Why preferred:** the comment is read every time the code is. The reader
pays for it every time. Some blocks recount the bug that prompted the line,
name the value it used to hold, or walk through an experiment. Git already
records all of that, so the toll may buy nothing; inspect intent before
deleting context.

**Fix:** keep the sentence that gives a reason a reader could not derive.
Delete the history, the changelog, and the rejected alternative. Delete the
walkthrough of what the code plainly does. Move a measurement table into the
test that produced it. An explanation that truly needs the length is a signal.
Name the code under it better, or split it.

**Not reported:** a comment with no code under it - a file header, a licence,
a section banner - and a comment above a `package`, `import` or `use` line.
Neither has a declaration to be measured against.

---

## `comment-restates-code` - a comment that says the name again

**Detects:** a comment of one or two lines. It fires when three quarters or
more of the comment's content words also appear in the three code lines below
it. Both sides are split on camelCase and snake_case, then stemmed.
`/** Parse a markdown file from disk. */` over `parseMarkdown(filePath)`
matches.

**Why preferred:** the declaration already states the what, and it cannot go
stale. A comment that repeats it adds a second copy that can. It also trains
the reader to skip comments in this file, including the ones that matter.

**Fix:** delete it, or replace it with the why - the constraint, the reason
for this value, the caller this shape exists for. If nothing can be said, the
name is the documentation and no comment is needed.

---

## `todo-marker` - TODO / FIXME / HACK / XXX

**Detects:** those words in any comment.

**Why preferred:** a marker is a decision deferred to a reader who has less
context than the author did. Most are never resolved.

**Fix:** do it now if it is small, file an issue and reference it by URL if it
is not, or delete the marker if it no longer applies. A marker with a ticket
link is legitimate; a bare `// TODO: handle this` is not.

---

## `test-quality` - explicit T1-T9 evidence

`quality-guard test-quality` is a report-only evidence pass for Clean Code
Chapter 17's T1-T9 test guidance. It does not infer test intent, domain
boundaries, bug scope, runtime failure clusters, or acceptable timing from
source syntax. A `.quality/test-quality.json` manifest must declare behavior and
boundary IDs with input/expected oracles, active tests, optional coverage
observations, explicit uncovered behavior links, bug links, failure signatures,
and timing budgets before the related signal is meaningful.

The pass reports missing behavior tests (T1), missing per-source coverage
evidence (T2), missing trivial documentary tests (T3), ambiguity skips (T4),
missing declared boundary tests (T5), missing tests for linked bug behavior
(T6), repeated runtime failure clusters (T7), explicitly linked uncovered
regions overlapping a failure (T8), and tests over an environment-specific
budget (T9). Every finding carries severity `medium` on the shared
high/medium/low scale. Findings are report-only advisory evidence with a
remediation, never deterministic commit failures.

Coverage is a gap signal. A percentage does not prove behavior quality, and a
missing provider report is `unavailable`, not zero. The manifest normalizes
C#, Python, TypeScript, and Rust language names so the metrics remain
comparable without pretending their providers or test runners are identical.
