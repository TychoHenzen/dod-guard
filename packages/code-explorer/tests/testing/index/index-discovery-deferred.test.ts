import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { createServer } from "../../../src/index.js";
import { createNativeProjectRoot } from "../../../src/semantic/api/public-api.js";

/**
 * The stdio server builds this before it answers initialize, so a read here
 * makes the handshake wait on every file in the project (#1433).
 */
it("builds a server that reads no project file before its first code_search", async () => {
  const root = mkdtempSync(join(tmpdir(), "code-explorer-deferred-"));
  try {
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "Helper.ts"), "export const helper = 1;\n");
    writeFileSync(join(root, "src", "Other.ts"), "export const other = 1;\n");
    const native = createNativeProjectRoot(root);
    let reads = 0;
    const server = createServer({
      projectRoot: {
        ...native,
        protectedRead: (path) => {
          reads += 1;
          return native.protectedRead(path);
        },
      },
    });
    const status = await server.call("code_status", { action: "status" });
    assert.equal("code" in status, false);
    assert.equal(reads, 0);
    const search = await server.call("code_search", { query: "helper" });
    if ("code" in search) {
      throw new Error("expected discovery response");
    }
    assert.deepEqual(
      (search.data.candidates as { path: string }[]).map(({ path }) => path),
      ["src/Helper.ts"],
    );
    const afterFirstSearch = reads;
    assert.ok(afterFirstSearch > 0);
    await server.call("code_search", { query: "other" });
    assert.equal(reads, afterFirstSearch);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
