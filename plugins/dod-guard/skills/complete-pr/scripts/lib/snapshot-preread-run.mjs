// Starts the closure snapshot's pre-read (snapshot-preread-cli.mjs) and waits for it. The pre-read only
// saves time: when it cannot run, or prints nothing that reads, the snapshot asks GitHub for every page
// itself, as it did before there was a pre-read.
// biome-ignore lint/correctness/noNodejsModules: The pre-read runs as a Node process of its own.
import { spawnSync } from "node:child_process";
// biome-ignore lint/correctness/noNodejsModules: The pre-read runs under the Node that runs this command.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: The pre-read command sits beside this module.
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("./snapshot-preread-cli.mjs", import.meta.url));
// The pre-read prints one URL and ETag per page, far below this.
const OUTPUT_MAX_BUFFER = 16 * 1024 * 1024;

// What a snapshot starts from when nothing was confirmed ahead of it.
export function nothingConfirmed() {
  return { confirmed: new Map(), requests: { charged: 0, notModified: 0 } };
}

function countOf(value) {
  return Number.isInteger(value) && value > 0 ? value : 0;
}

// `confirmed` maps each page the snapshot may read from the store to { etag, unchanged }, and
// `requests` counts what GitHub answered to the pre-read.
export function prereadConfirmed({ directory, repository, spawn = spawnSync }) {
  const args = [CLI, `--directory=${directory}`, `--repository=${repository}`];
  const result = spawn(process.execPath, args, { encoding: "utf8", windowsHide: true, maxBuffer: OUTPUT_MAX_BUFFER });
  try {
    const { confirmed, requests } = JSON.parse(result.stdout);
    return {
      confirmed: new Map(confirmed),
      requests: { charged: countOf(requests.charged), notModified: countOf(requests.notModified) },
    };
  } catch {
    return nothingConfirmed();
  }
}
