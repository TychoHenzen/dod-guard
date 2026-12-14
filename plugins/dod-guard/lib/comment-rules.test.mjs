import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { firstLine, HANDOFF_HEADING, headedBody, isBy, isHandoff, isTrustedAuthor } from "./comment-rules.mjs";

const PLUGIN_ROOT = fileURLToPath(new URL("..", import.meta.url));
const SUPPORT_FILE = /(\.test\.mjs|\.test-support\.mjs)$|[\\/](harness|testing|fixtures)[\\/]/u;
// The plugin ships far more scripts than this, so a smaller count means the scan read the wrong folder.
const MIN_SCRIPTS = 100;

function productionSources() {
  return readdirSync(PLUGIN_ROOT, { recursive: true })
    .filter((name) => name.endsWith(".mjs") && !SUPPORT_FILE.test(name))
    .map((name) => ({ name: name.replaceAll("\\", "/"), text: readFileSync(join(PLUGIN_ROOT, name), "utf8") }));
}

test("only OWNER, MEMBER and COLLABORATOR are trusted, and a missing association is not", () => {
  // biome-ignore lint/style/useNamingConvention: GitHub's comment shape uses snake_case keys.
  const by = (role) => ({ author_association: role });
  for (const role of ["OWNER", "MEMBER", "COLLABORATOR"]) {
    assert.equal(isTrustedAuthor(by(role)), true, role);
  }
  for (const role of ["NONE", "CONTRIBUTOR", "FIRST_TIMER", "owner", undefined]) {
    assert.equal(isTrustedAuthor(by(role)), false, String(role));
  }
  assert.equal(isTrustedAuthor(undefined), false);
});

test("the author match ignores case and rejects a comment with no author", () => {
  assert.equal(isBy({ user: { login: "TychoHenzen" } }, "tychohenzen"), true);
  assert.equal(isBy({ user: { login: "someone" } }, "tychohenzen"), false);
  assert.equal(isBy({}, "tychohenzen"), false);
});

test("a heading is read from the first written character, whatever the line break", () => {
  assert.equal(headedBody({ body: "\n  ## Heading  \nrest" }), "## Heading  \nrest");
  assert.equal(firstLine({ body: "\n  ## Heading  \r\nrest" }), "## Heading");
  assert.equal(firstLine({}), "");
});

test("a handoff is a comment whose first line is exactly the handoff heading", () => {
  assert.equal(HANDOFF_HEADING, "## Implementation handoff");
  assert.equal(isHandoff({ body: `  ${HANDOFF_HEADING}  \r\n\nbody` }), true);
  assert.equal(isHandoff({ body: `note\n${HANDOFF_HEADING}\n` }), false);
  assert.equal(isHandoff({ body: `${HANDOFF_HEADING} (old)\n` }), false);
  assert.equal(isHandoff(undefined), false);
});

test("the trusted roles and the handoff heading are written once outside test files", () => {
  const sources = productionSources();
  assert.ok(sources.length > MIN_SCRIPTS, "the scan must find the plugin's scripts");
  for (const literal of ['"COLLABORATOR"', '"## Implementation handoff"']) {
    const holders = sources.filter(({ text }) => text.includes(literal)).map(({ name }) => name);
    assert.deepEqual(holders, ["lib/comment-rules.mjs"], literal);
  }
});
