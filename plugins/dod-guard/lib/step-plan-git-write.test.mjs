import assert from "node:assert/strict";
import test from "node:test";
import { parseStepPlans } from "./step-plan-parse.mjs";
import { proxyRemainder } from "./step-plan-proxy.mjs";

const FENCE = "```";
const REFUSAL = "the worker never commits, so drop the step and put the message on the plan's Commit line";

// The refinement proof's problems for a plan that has no other fault than what its one fenced block holds.
const remainder = (tag, lines) =>
  proxyRemainder(
    parseStepPlans(
      ["## Step plan: T1", "File: a.mjs", "Commit: fix: a (#1)", `${FENCE}${tag}`, ...lines, FENCE].join("\n"),
    ),
  );
const refused = (write, line) => `step plan T1 runs git ${write}; ${REFUSAL}: ${line.trim()}`;
// Pairs each case with the problems found, so a failed comparison names the lines.
const verdicts = (tag, cases) => cases.map((lines) => [lines, remainder(tag, lines)]);
const accepted = (cases) => cases.map((lines) => [lines, []]);

test("E1: a comment line that mentions git commit is verified", () => {
  const cases = [["# check the log (git commit comes later)"], ["  # git push comes later"]];

  assert.deepEqual(verdicts("bash", cases), accepted(cases));
});

test("E2: a comment at the end of a command is verified", () => {
  const cases = [["echo done # && git commit"], ["npm test; echo ok #; git push"]];

  assert.deepEqual(verdicts("bash", cases), accepted(cases));
});

test("E3: quoted text that mentions git push is verified, in single or double quotes", () => {
  const cases = [
    ["echo 'then; git push is not run here'"],
    ['echo "then; git push is not run here"'],
    ["echo 'a && git commit' | cat"],
  ];

  assert.deepEqual(verdicts("bash", cases), accepted(cases));
});

test("E4: quoted text that runs over two lines is verified", () => {
  const cases = [
    ["echo 'first line", "git commit comes later'"],
    ['echo "first line', 'git commit comes later"'],
    ["echo 'a", "b; git push", "c' && echo done"],
  ];

  assert.deepEqual(verdicts("bash", cases), accepted(cases));
});

test("E5: text that a command writes to a file through a here-document is verified", () => {
  const cases = [
    ["cat > notes.txt <<'EOT'", "git push comes later", "EOT"],
    ["cat > notes.txt <<EOT", "git push comes later", "EOT"],
    ['cat > notes.txt <<"EOT"', "git push comes later; git commit", "EOT"],
    ["cat > notes.txt <<-EOT", "\tgit push comes later", "\tEOT"],
    ["cat <<'ONE' > a.txt", "git add one", "ONE", "cat <<'TWO' > b.txt", "git commit two", "TWO"],
  ];

  assert.deepEqual(verdicts("bash", cases), accepted(cases));
});

test("a here-document ends at its delimiter, so a real command after it is still refused", () => {
  const lines = ["cat > notes.txt <<'EOT'", "git push comes later", "EOT", "git push origin HEAD"];

  assert.deepEqual(remainder("bash", lines), [refused("push", "git push origin HEAD")]);
});

test("Keeps: a git add, commit or push that the shell would run is refused with the same message", () => {
  const cases = [
    ["git add -A", "add"],
    ["  git commit -m done", "commit"],
    ["npm test && git push origin HEAD", "push"],
    ["npm test || git commit -m done", "commit"],
    ["git log | git add -", "add"],
    ["cd repo; git push", "push"],
    ["(cd repo && git commit -m done)", "commit"],
    ["$ git add x.mjs", "add"],
    ["git -C ../repo push", "push"],
    ["git -C ../repo -C sub commit -m done", "commit"],
    ['git commit -m "fix: a; b" && echo ok', "commit"],
  ];

  assert.deepEqual(
    cases.map(([line]) => [line, remainder("bash", [line])]),
    cases.map(([line, write]) => [line, [refused(write, line)]]),
  );
});

test("Keeps: a real command is refused when a comment or a string stands on the same or an earlier line", () => {
  const cases = [
    [["echo 'done' && git push # publish"], "push", 0],
    [['echo "it\'s done" && git commit -m done'], "commit", 0],
    [["# git add comes later", "git add x.mjs"], "add", 1],
    [["echo 'a; git push'", "git push"], "push", 1],
    [["echo 'first", "second' && git push"], "push", 1],
    [["git commit -m 'fix:", "second line'"], "commit", 0],
    [["echo done#1; git push"], "push", 0],
  ];

  assert.deepEqual(
    cases.map(([lines]) => [lines, remainder("bash", lines)]),
    cases.map(([lines, write, at]) => [lines, [refused(write, lines[at])]]),
  );
});

test("Keeps: a command inside $(...) in double quotes, bash -c text and a here-document for bash is refused", () => {
  const cases = [
    [['echo "$(git push)"'], "push", 0],
    [['echo "built: $(git -C repo add x.mjs; echo done)"'], "add", 0],
    [['bash -c "npm test && git commit -m done"'], "commit", 0],
    [["sh -c 'git push'"], "push", 0],
    [['bash -lc "git add x.mjs"'], "add", 0],
    [["bash <<'EOT'", "git push", "EOT"], "push", 1],
    [["cat <<EOT | bash", "npm test && git commit -m done", "EOT"], "commit", 1],
    [["bash -s <<EOT", "echo ok", "git add x.mjs", "EOT"], "add", 2],
  ];

  assert.deepEqual(
    cases.map(([lines]) => [lines, remainder("bash", lines)]),
    cases.map(([lines, write, at]) => [lines, [refused(write, lines[at])]]),
  );
});

test("reads text that only names a command as text in the same places", () => {
  const cases = [
    ["echo '$(git push)'"],
    ['echo "\\$(git push)"'],
    ["sh -c 'echo git push'"],
    ["bash script.sh 'git push'"],
    ["cat <<'EOT' | cat", "git push", "EOT"],
  ];

  assert.deepEqual(verdicts("bash", cases), accepted(cases));
});

test("reads comments and strings by the shell that the fence's tag names, and bash with no tag", () => {
  assert.deepEqual(remainder("cmd", ["REM check the log (git commit comes later)", ":: git push later"]), []);
  assert.deepEqual(remainder("bat", ["@rem git add comes later", 'echo "then && git push is not run"']), []);
  assert.deepEqual(remainder("cmd", ["echo done # && git commit"]), [refused("commit", "echo done # && git commit")]);
  assert.deepEqual(remainder("cmd", ["echo 'a && git push"]), [refused("push", "echo 'a && git push")]);
  assert.deepEqual(remainder("powershell", ["# git push comes later", "echo 'then; git push is not run'"]), []);
  assert.deepEqual(remainder("pwsh", ['Write-Host "$(git push)"']), [refused("push", 'Write-Host "$(git push)"')]);
  assert.deepEqual(remainder("powershell", ['Write-Host `"a`" && git push']), [
    refused("push", 'Write-Host `"a`" && git push'),
  ]);
  assert.deepEqual(remainder("", ["# check the log (git commit comes later)"]), []);
  assert.deepEqual(remainder("bash", ["REM done && git commit"]), [refused("commit", "REM done && git commit")]);
});

test("reads no git write from a block that is not shell, and keeps an open quote inside its own fence", () => {
  assert.deepEqual(remainder("js", ["git push", "run('git commit')"]), []);
  const text = [
    "## Step plan: T1",
    "File: a.mjs",
    "Commit: fix: a (#1)",
    `${FENCE}bash`,
    "echo 'left open",
    FENCE,
    `${FENCE}bash`,
    "git push",
    FENCE,
  ].join("\n");

  assert.deepEqual(proxyRemainder(parseStepPlans(text)), [refused("push", "git push")]);
});
