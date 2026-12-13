// Holds the publish skill's release verification step, and its copy in USAGE.md, to the parameters
// of Invoke-ReleaseVerification, so a command that cannot run is caught here.
// biome-ignore-all lint/correctness/noNodejsModules: node:test reads the shipped skill and script files
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const SECTION_BREAK = /\r?\n## /u;
const WHITESPACE = /\s+/gu;
const COMMAND = /Invoke-ReleaseVerification[\s\S]*?\$verification \| ConvertTo-Json/u;
const PARAMETER = /\[string\]\$(\w+)/gu;

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

function procedure() {
  const section = read("../SKILL.md")
    .split(SECTION_BREAK)
    .find((part) => part.split("\n")[0].trim() === "Procedure");
  return section ?? "";
}

function mandatoryParameters() {
  const script = read("./release-verification.ps1");
  const start = script.indexOf("function Invoke-ReleaseVerification {");
  const block = script.slice(start, script.indexOf("[scriptblock]$InvokeCommand", start));
  return [...block.matchAll(PARAMETER)].map((match) => match[1]);
}

function verificationCommand(markdown) {
  return markdown.match(COMMAND)?.[0] ?? "";
}

test("E3: the verification command in the publish step and in USAGE.md names every parameter, the plugin among them", () => {
  const parameters = mandatoryParameters();
  assert.ok(parameters.includes("Plugin"), parameters.join(", "));
  for (const markdown of [procedure(), read("../../../USAGE.md")]) {
    const command = verificationCommand(markdown);
    assert.notEqual(command, "");
    assert.deepEqual(
      parameters.filter((name) => !command.includes(` -${name} `)),
      [],
    );
    assert.match(command, /-Plugin '<released-plugin>'/u);
  }
});

test("E3: the publish step runs the verification once for each plugin the release bumped", () => {
  const step = procedure().replace(WHITESPACE, " ");
  assert.match(step, /run the read-only verification once for each plugin the release bumped/u);
  assert.match(step, /`-Plugin` has no default, so a forgotten name stops the run/u);
});
