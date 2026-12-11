import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildConfig } from "#quality-guard-config";
import { scan } from "#quality-scan-run";

export function run(source, files = {}, extension = ".ts") {
  const root = mkdtempSync(join(tmpdir(), "quality-comments-"));
  try {
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "src", `subject${extension}`), source);
    for (const [path, text] of Object.entries(files))
      writeFileSync(join(root, path), text);
    return scan(
      {
        paths: ["src"],
        root,
        excludes: [],
        testPaths: [],
        rules: ["comment-missing-reference"],
      },
      buildConfig(),
    ).violations;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
