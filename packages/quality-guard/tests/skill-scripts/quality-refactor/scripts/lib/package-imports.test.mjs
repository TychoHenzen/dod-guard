import assert from "node:assert/strict";
import test from "node:test";
import { importsIn } from "#quality-guard-package-imports";

const LINES = 40_000;
const LIMIT_MS = 2000;

function startsOf(source) {
  const starts = [0];
  for (const { index } of source.matchAll(/\n/g)) {
    starts.push(index + 1);
  }
  return starts;
}

const read = (source, code = source) =>
  importsIn({ source, code, starts: startsOf(source) });
const targets = (source) => read(source).map(({ target }) => target);

test("every import form gives its specifier", () => {
  const source = [
    'import "a";',
    "import x from 'b';",
    'import {\n  y,\n} from "c";',
    'export * from "d";',
    "const e = await import(`e`);",
    'const f = require(/* why */ "f");',
    'import g from /* why */ "g";',
  ].join("\n");
  assert.deepEqual(targets(source), ["a", "b", "c", "d", "e", "f", "g"]);
});

test("a computed specifier gives nothing", () => {
  assert.deepEqual(targets("import(`./${name}.js`);"), []);
});

test("an import the blanked code does not hold is left out", () => {
  const source = '// import a from "a";\nimport b from "b";';
  const code = `${" ".repeat(21)}\nimport b from    ;`;
  assert.deepEqual(read(source, code), [{ target: "b", line: 2 }]);
});

test("a large file without quotes or semicolons reads quickly", () => {
  const exports = "export const a = 1\n".repeat(LINES);
  const imports = 'import a from "a"\n'.repeat(LINES);
  const start = performance.now();
  assert.equal(read(exports).length, 0);
  assert.equal(read(imports).length, LINES);
  assert.ok(performance.now() - start < LIMIT_MS);
});
