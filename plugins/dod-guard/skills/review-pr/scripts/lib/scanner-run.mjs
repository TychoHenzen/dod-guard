import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import process from "node:process";

// The scanner shares the descriptor, so its position is past the report; read
// from offset 0 instead.
function readDescriptor(fd) {
  const buffer = Buffer.alloc(fstatSync(fd).size);
  readSync(fd, buffer, 0, buffer.length, 0);
  return buffer.toString("utf8");
}

// The whole-repository report runs to megabytes, so the scanner writes straight
// to the descriptor instead of through a pipe. The scanner leaves out what git
// ignores, so no ignored path is passed here. `settingsRoot` is the folder
// whose .quality-guard.json and line-width configs the scan reads, for a scan
// whose own tree must not set its limits. Without one the scan reads `root`.
function runScanner({ scanner, root, fd, settingsRoot }) {
  const args = [scanner, ".", `--root=${root}`, "--format=json"];
  if (settingsRoot !== undefined) {
    args.push(`--settings-root=${settingsRoot}`);
  }
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: ["ignore", fd, "pipe"],
    shell: false,
  });
  if (result.error) {
    throw new Error(`quality-scan failed (${result.status}): ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`quality-scan failed (${result.status}): ${result.stderr}`);
  }
}

// Scans `root` into the file at `path` and returns the parsed report.
function scanToFile(scanner, root, path) {
  const fd = openSync(path, "w+");
  try {
    runScanner({ scanner, root, fd });
    return JSON.parse(readDescriptor(fd));
  } finally {
    closeSync(fd);
  }
}

export { readDescriptor, runScanner, scanToFile };
