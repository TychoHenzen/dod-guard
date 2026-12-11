// Runs the text check CLI on a saved text, for the tests of the checks it applies.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../github-text-check.mjs", import.meta.url));

function checkText(kind, text) {
  const dir = mkdtempSync(join(tmpdir(), "github-text-"));
  try {
    const file = join(dir, "text.md");
    writeFileSync(file, text);
    const result = spawnSync(process.execPath, [CLI, `--kind=${kind}`, `--file=${file}`], { encoding: "utf8" });
    return { status: result.status, out: JSON.parse(result.stdout) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export { CLI, checkText };
