import { it } from "node:test";
import {
  assert,
  createBackendLaunchPolicy,
  identity,
  policyAllowlist,
} from "../testing/backend/backend-launch-policy-test-support.js";

it("rejects an allowlist mode without \
a verified C# analyzer-safe sentinel", async () => {
  const unsafe = policyAllowlist({
    language: "csharp",
    sentinel_passed: false,
  });
  assert.equal(unsafe[0].sentinel_passed, false);
  const launch = createBackendLaunchPolicy({
    project_root: "/project",
    allowlist: unsafe,
    inspect: async () => identity,
  });
  assert.deepEqual(await launch.prepare("csharp"), {
    status: "unavailable",
    code: "unsafe_backend_mode",
  });
  const safe = createBackendLaunchPolicy({
    project_root: "/project",
    allowlist: [
      {
        ...policyAllowlist()[0],
        language: "csharp",
        safe_initialization_options: {
          analyzers: false,
          source_generators: false,
        },
      },
    ],
    inspect: async () => identity,
  });
  assert.deepEqual(safe.safeOptions("csharp"), {
    analyzers: false,
    source_generators: false,
  });
  assert.equal((await safe.prepare("csharp")).status, "ready");
});

it("does not launch a mode whose sentinel proof is absent", async () => {
  const allowlist = policyAllowlist({
    sentinel_passed: false,
  });
  const launch = createBackendLaunchPolicy({
    project_root: "/project",
    allowlist,
    inspect: async () => identity,
  });
  assert.deepEqual(await launch.prepare("rust"), {
    status: "unavailable",
    code: "unsafe_backend_mode",
  });
});
