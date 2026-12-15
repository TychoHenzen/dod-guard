import assert from "node:assert/strict";
import test from "node:test";
import { accepted, refused, remainder, verdicts } from "./harness/plan-block.mjs";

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

test("a << that shifts bits in arithmetic starts no here-document, so the lines after it are still read", () => {
  const lines = ["echo $((1<<2))", "(( flags <<= 1 ))", "git push"];

  assert.deepEqual(remainder("bash", lines), [refused("push", "git push")]);
});

test("reads text that only names a command as text in the same places", () => {
  const cases = [
    ["echo '$(git push)'"],
    ['echo "\\$(git push)"'],
    ["sh -c 'echo git push'"],
    ["bash script.sh 'git push'"],
    ['echo "a $(echo "b") c; git push is not run"'],
    ["cat <<'EOT' | cat", "git push", "EOT"],
  ];

  assert.deepEqual(verdicts("bash", cases), accepted(cases));
});
