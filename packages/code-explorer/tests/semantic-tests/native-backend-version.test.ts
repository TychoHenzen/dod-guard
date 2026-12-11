import assert from "node:assert/strict";
import process from "node:process";
import { it } from "node:test";
import { probeVersion } from "../../src/semantic/adapters/native-backend-version.js";

it("runs the --version probe without blocking the event loop", async () => {
  const order: string[] = [];
  const probing = probeVersion("rust", process.execPath, []).then(
    (version) => {
      order.push("probe");
      return version;
    },
  );
  setImmediate(() => order.push("event loop"));
  assert.equal(await probing, process.versions.node);
  // A synchronous probe finishes its child before the immediate can run.
  assert.deepEqual(order, ["event loop", "probe"]);
});

it("reads no version from an executable that cannot start", async () => {
  const missing = `${process.execPath}.missing`;
  assert.equal(await probeVersion("rust", missing, []), undefined);
});
