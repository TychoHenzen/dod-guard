import assert from "node:assert/strict";
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { createApi } from "../lib/api.mjs";
import { createQualityReportRefresher, readQualityReport } from "../lib/quality-report.mjs";

// npm test fails a run that leaves anything in its temp root, so every project folder is removed after the tests.
const projectFolders = [];
after(() => Promise.all(projectFolders.map((root) => rm(root, { recursive: true, force: true }))));

async function projectFolder(prefix) {
  const root = await mkdtemp(join(tmpdir(), prefix));
  projectFolders.push(root);
  return root;
}

test("reads the saved quality report without running a scanner", async () => {
  const root = await projectFolder("quality-dashboard-");
  await mkdir(join(root, ".quality"));
  const expected = { schemaVersion: 2, summaries: { overall: { fileCount: 1 } }, files: [] };
  await writeFile(join(root, ".quality", "quality-report.json"), JSON.stringify(expected));
  assert.deepEqual(await readQualityReport(root), expected);
});

test("rejects an unsupported report shape", async () => {
  const root = await projectFolder("quality-dashboard-");
  await mkdir(join(root, ".quality"));
  await writeFile(join(root, ".quality", "quality-report.json"), "{}");
  await assert.rejects(readQualityReport(root), /unsupported shape/);
});

test("refreshes the current project through the quality-guard report command", async () => {
  const root = await projectFolder("quality-dashboard-");
  const expected = { schemaVersion: 2, summaries: { overall: { fileCount: 2 } }, files: [], architecture: {} };
  let command;
  const refresh = createQualityReportRefresher({
    bundlePath: "quality-guard-bundle.js",
    run: async (...args) => {
      command = args;
      return { stdout: JSON.stringify(expected) };
    },
  });

  assert.deepEqual(await refresh(root), expected);
  assert.deepEqual(command[1], ["quality-guard-bundle.js", "report", `--root=${root}`]);
  assert.deepEqual(JSON.parse(await readFile(join(root, ".quality", "quality-report.json"), "utf8")), expected);
});

test("names the outdated quality-guard bundle when a refresh prints a schemaVersion 1 report", async () => {
  const root = await projectFolder("quality-dashboard-");
  const bundlePath = "C:/fixture/qg-schema-v1/dist/bundle.js";
  const legacy = { schemaVersion: 1, summaries: { overall: {} }, files: [] };
  const refresh = createQualityReportRefresher({
    bundlePath,
    run: async () => ({ stdout: JSON.stringify(legacy) }),
  });
  await assert.rejects(refresh(root), (error) => {
    assert.equal(error.status, 409);
    assert.ok(error.message.includes(bundlePath));
    assert.match(error.message, /outdated/);
    assert.doesNotMatch(error.message, /press Refresh/i);
    return true;
  });
  await assert.rejects(access(join(root, ".quality", "quality-report.json")), { code: "ENOENT" });
});

test("rejects a refreshed report with an unsupported shape", async () => {
  const root = await projectFolder("quality-dashboard-");
  const refresh = createQualityReportRefresher({
    bundlePath: "quality-guard-bundle.js",
    run: async () => ({ stdout: JSON.stringify({}) }),
  });
  await assert.rejects(refresh(root), /unsupported shape/);
});

test("routes a project refresh through the API method boundary", async () => {
  const root = await projectFolder("quality-dashboard-api-");
  await mkdir(join(root, ".quality"));
  await writeFile(
    join(root, ".quality", "quality-report.json"),
    JSON.stringify({ schemaVersion: 2, summaries: {}, files: [] }),
  );
  const calls = [];
  const handle = createApi({
    store: { get: () => ({ roots: [], projects: [{ name: "project", path: root }] }) },
    refreshQualityReport: async (path) => {
      calls.push(path);
      return { schemaVersion: 2, summaries: {}, files: [] };
    },
  });
  assert.deepEqual(await handle("POST", "/api/project/0/quality/refresh", new URLSearchParams(), {}), {
    schemaVersion: 2,
    summaries: {},
    files: [],
  });
  assert.deepEqual(calls, [root]);
});

test("asks for Refresh when the saved report predates schema version 2", async () => {
  const root = await projectFolder("quality-dashboard-");
  await mkdir(join(root, ".quality"));
  const legacy = { schemaVersion: 1, summaries: { overall: {} }, files: [] };
  await writeFile(join(root, ".quality", "quality-report.json"), JSON.stringify(legacy));
  const handle = createApi({ store: { get: () => ({ roots: [], projects: [{ name: "project", path: root }] }) } });
  await assert.rejects(
    handle("GET", "/api/project/0/quality", new URLSearchParams(), {}),
    (error) => error.status === 409 && /press Refresh/.test(error.message),
  );
});
