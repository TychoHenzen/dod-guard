import assert from "node:assert/strict";
import fsPromises, { mkdir, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import test from "node:test";
import { fixture, SAMPLE_GITHUB_TOKEN } from "./fixtures/inspector-fixtures.mjs";
import { inspectRepository } from "./inspect-repository.mjs";

// Stands in for the operating system's open-file limit, which a portable test cannot reach with real
// files: Windows stops at 8,192 handles and Linux usually allows far more. Past `limit` handles open at
// once, open() fails with EMFILE. `opened` counts every open() the scan made, so a mock that never
// reached the scan fails the test instead of passing it.
function limitOpenFiles(t, limit) {
  const realOpen = fsPromises.open;
  const stats = { holding: 0, opened: 0 };
  const limited = t.mock.method(fsPromises, "open", async (...args) => {
    if (stats.holding >= limit) throw Object.assign(new Error("EMFILE: too many open files"), { code: "EMFILE" });
    stats.holding += 1;
    stats.opened += 1;
    const handle = await realOpen(...args).catch((error) => {
      stats.holding -= 1;
      throw error;
    });
    const close = handle.close.bind(handle);
    handle.close = () =>
      close().finally(() => {
        stats.holding -= 1;
      });
    return handle;
  });
  syncBuiltinESMExports();
  t.after(() => {
    limited.mock.restore();
    syncBuiltinESMExports();
  });
  return stats;
}

test("reports likely credentials without returning their values", async (t) => {
  const root = await fixture(t, "credentials");
  await writeFile(path.join(root, ".env"), "TOKEN=secret\n");
  await writeFile(path.join(root, "config.txt"), `${SAMPLE_GITHUB_TOKEN}\n`);

  const report = await inspectRepository(root);

  assert.deepEqual(report.credentialFindings, [
    { file: ".env", line: null, signal: "secret-like-filename" },
    { file: "config.txt", line: 1, signal: "github-token" },
  ]);
  assert.doesNotMatch(JSON.stringify(report), new RegExp(SAMPLE_GITHUB_TOKEN));
});

test("skips the content scan for oversized and binary files but keeps filename findings", async (t) => {
  const root = await fixture(t, "credential-skips");
  const tokenLine = `${SAMPLE_GITHUB_TOKEN}\n`;
  await writeFile(path.join(root, "server.key"), tokenLine + "x".repeat(1024 * 1024));
  await writeFile(path.join(root, "data.txt"), `${tokenLine}\0`);
  await writeFile(path.join(root, "ok.txt"), tokenLine);

  const report = await inspectRepository(root);

  assert.deepEqual(report.credentialFindings, [
    { file: "ok.txt", line: 1, signal: "github-token" },
    { file: "server.key", line: null, signal: "secret-like-filename" },
  ]);
});

test("flags secret-like file names by pattern and ignores look-alikes and examples", async (t) => {
  const root = await fixture(t, "credential-names");
  const flagged = [".env.local", "credentials.json", "keys/server.KEY", "nested/id_ed25519", "secret", "secrets.yml"];
  const ignored = [".env.example", ".envrc", "id_rsa.pub", "keyring.txt", "secretary.txt"];
  for (const name of [...flagged, ...ignored]) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), "x\n");
  }

  const report = await inspectRepository(root);

  assert.deepEqual(report.credentialFindings.map((finding) => finding.file).sort(), [...flagged].sort());
  assert.ok(report.credentialFindings.every((finding) => finding.line === null));
  assert.ok(report.credentialFindings.every((finding) => finding.signal === "secret-like-filename"));
});

test("reports a token among more files than the open-file limit lets the scan hold at once", async (t) => {
  const root = await fixture(t, "credential-open-limit");
  const limit = 100;
  const stats = limitOpenFiles(t, limit);
  const names = Array.from({ length: limit * 4 }, (_, index) => `file-${String(index).padStart(3, "0")}.txt`);
  const tokenIndex = 123;
  await Promise.all(
    names.map((name, index) =>
      writeFile(path.join(root, name), index === tokenIndex ? `one\ntwo\n${SAMPLE_GITHUB_TOKEN}\n` : `file ${index}\n`),
    ),
  );

  const report = await inspectRepository(root);

  assert.equal(report.files.length, names.length);
  assert.equal(stats.opened, names.length);
  assert.deepEqual(report.credentialFindings, [{ file: names[tokenIndex], line: 3, signal: "github-token" }]);
  assert.doesNotMatch(JSON.stringify(report), new RegExp(SAMPLE_GITHUB_TOKEN));
});

test("lists findings sorted by file and then by line", async (t) => {
  const root = await fixture(t, "credential-order");
  // One entry per line: true puts the sample token on that line, false puts plain text there.
  const lines = (...tokenOnLine) =>
    tokenOnLine.map((hasToken) => (hasToken ? SAMPLE_GITHUB_TOKEN : "plain")).join("\n");
  // The file walk lists the directory "a" before "a-b.txt", so it yields a/x.txt first, while comparing
  // the full paths puts a-b.txt first. Only the sort can produce the expected order below.
  await mkdir(path.join(root, "a"), { recursive: true });
  await writeFile(path.join(root, "a", "x.txt"), lines(false, true));
  await writeFile(path.join(root, "a-b.txt"), lines(true, false, false, true));
  await writeFile(path.join(root, "b.txt"), lines(false, true));

  const report = await inspectRepository(root);

  assert.deepEqual(
    report.credentialFindings.map(({ file, line }) => `${file}:${line}`),
    ["a-b.txt:1", "a-b.txt:4", "a/x.txt:2", "b.txt:2"],
  );
});
