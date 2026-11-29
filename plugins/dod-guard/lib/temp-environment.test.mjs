import assert from "node:assert/strict";
import test from "node:test";
import { tempEnvironment } from "./temp-environment.test-support.mjs";

test("tempEnvironment copies only the temp variables that are set", () => {
  const env = { TEMP: "C:\\run", TMPDIR: "/tmp/run", PATH: "/bin", GH_TOKEN: "x" };
  assert.deepEqual(tempEnvironment(env), { TEMP: "C:\\run", TMPDIR: "/tmp/run" });
});
