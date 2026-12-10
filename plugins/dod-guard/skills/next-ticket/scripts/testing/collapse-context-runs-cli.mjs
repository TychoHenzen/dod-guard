// Runs the collapse-context-runs command over a runs file written to a temporary folder that the
// test removes when it ends, and returns its exit code and the text it printed.
// biome-ignore-all lint/correctness/noNodejsModules: temp files are part of the test harness
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runCli } from "../collapse-context-runs.mjs";

function sink() {
  const chunks = [];
  return { write: (text) => chunks.push(text), text: () => chunks.join("") };
}

// argv replaces the --runs-file option that names the written file.
export function execute(t, content, argv = null) {
  const dir = mkdtempSync(path.join(tmpdir(), "collapse-context-runs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "runs.json");
  writeFileSync(file, content);
  const stdout = sink();
  const stderr = sink();
  const code = runCli(argv ?? [`--runs-file=${file}`], { stdout, stderr });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
}
