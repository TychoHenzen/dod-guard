import assert from "node:assert/strict";
import test from "node:test";
import { refused, remainder } from "./harness/plan-block.mjs";
import { parseStepPlans } from "./step-plan-parse.mjs";
import { proxyRemainder } from "./step-plan-proxy.mjs";

// A case is [lines, the write the proof names, the index of the line it stands on].
const found = (cases) => cases.map(([lines]) => [lines, remainder("bash", lines)]);
const expected = (cases) => cases.map(([lines, write, at]) => [lines, [refused(write, lines[at])]]);

test("Keeps: a git add, commit or push that the shell would run is refused with the same message", () => {
  const cases = [
    ["git add -A", "add"],
    ["  git commit -m done", "commit"],
    ["npm test && git push origin HEAD", "push"],
    ["npm test || git commit -m done", "commit"],
    ["git log | git add -", "add"],
    ["cd repo; git push", "push"],
    ["(cd repo && git commit -m done)", "commit"],
    ["(git push)", "push"],
    ["echo $(git push)", "push"],
    ["$ git add x.mjs", "add"],
    ["git -C ../repo push", "push"],
    ["git -C ../repo -C sub commit -m done", "commit"],
    ['git commit -m "fix: a; b" && echo ok', "commit"],
  ].map(([line, write]) => [[line], write, 0]);

  assert.deepEqual(found(cases), expected(cases));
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

  assert.deepEqual(found(cases), expected(cases));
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

  assert.deepEqual(found(cases), expected(cases));
});

test("Keeps: a command after a quote inside $(...), and bash behind sudo, env or docker, is still refused", () => {
  const cases = [
    [['echo "$(git -C "$dir" push)"'], "push", 0],
    [['echo "$(echo "a" && git push)"'], "push", 0],
    [['x="$(git -C "$d" add -A)"'], "add", 0],
    [["echo \"$(echo ')' && git push)\""], "push", 0],
    [["sudo bash <<EOT", "git push", "EOT"], "push", 1],
    [["env bash <<EOT", "git commit -m done", "EOT"], "commit", 1],
    [["docker exec -i c bash <<EOT", "git add x.mjs", "EOT"], "add", 1],
    [["cat <<EOT | sudo sh", "git push", "EOT"], "push", 1],
    [["sudo bash -c 'git push'"], "push", 0],
    [['env sh -c "git commit -m done"'], "commit", 0],
  ];

  assert.deepEqual(found(cases), expected(cases));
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
  const fence = "```";
  const text = ["## Step plan: T1", "File: a.mjs", "Commit: fix: a (#1)"]
    .concat([`${fence}bash`, "echo 'left open", fence, `${fence}bash`, "git push", fence])
    .join("\n");

  assert.deepEqual(proxyRemainder(parseStepPlans(text)), [refused("push", "git push")]);
});
