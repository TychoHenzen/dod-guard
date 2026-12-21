// The scripts that stand in for the package build and for Stryker in the
// throwaway repository of mutation-repository.mjs.

export const pkg = "packages/code-explorer";

// Writes each file named by its arguments, standing in for a build step.
// Its map sends compiled line 1 to source line 3. Compiled line 2 starts on
// source line 8, and from column 6 on it holds source line 9. A map-override
// file at the repository root replaces the map's text.
export const touch = `
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
const override = "../../map-override";
const map = existsSync(override) ? readFileSync(override) : JSON.stringify({ mappings: "AAEA;AAKA,KACA" });
for (const file of process.argv.slice(2)) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "export {};\\n");
  writeFileSync(file + ".map", map);
}
`;

// Records what it was asked to mutate and test, reports one survivor at column 7
// of compiled line 2, then prints Stryker's table. An all-killed file at the
// repository root leaves no survivor.
export const stryker = `
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const mutate = args[args.indexOf("--mutate") + 1];
const survivor = { status: "Survived", location: { start: { line: 2, column: 7 } } };
const mutants = existsSync("all-killed") ? [] : [survivor];
mkdirSync("reports/mutation", { recursive: true });
writeFileSync("reports/mutation/mutation.json", JSON.stringify({ files: { [mutate]: { mutants } } }));
writeFileSync("stryker-call.json", JSON.stringify({
  mutate,
  testFiles: JSON.parse(readFileSync(args[1], "utf-8")).tap.testFiles,
  prepared: existsSync("${pkg}/dist-test/prepared"),
}));
console.log("File      | # killed | # timeout | # survived | # no cov |");
console.log("All files |        1 |         0 |          " + mutants.length + " |        0 |");
`;
