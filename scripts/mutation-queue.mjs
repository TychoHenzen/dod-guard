#!/usr/bin/env node

// mutation-queue.mjs - Turn mutation survivors into a test-integrity work queue.
//
// micro-mutations.mjs records every mutant the test suite failed to kill in
// .data/micro-mutations/survivors/<name>.json, against dist-test paths.
// It records each survivor's source line, and this script ranks the files by
// how little their tests verify. The result is a queue the
// /test-integrity-checker skill reads as its target list.
//
// A surviving mutant is direct evidence of the pattern that skill hunts: the
// production code changed and every test still passed.
//
// Usage:
//   node scripts/mutation-queue.mjs            # write queue.json, print table
//   node scripts/mutation-queue.mjs --top=5    # limit the printed table

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = join(ROOT, ".data", "micro-mutations");
const SURVIVORS_DIR = join(DATA_DIR, "survivors");
const QUEUE_FILE = join(DATA_DIR, "queue.json");
// The report format micro-mutations.mjs writes. Older ones hold wrong lines.
const REPORT_FORMAT = 2;

const topArg = process.argv.find((a) => a.startsWith("--top="));
const TOP = topArg ? Number(topArg.split("=")[1]) : 10;

// ── Queue construction ──────────────────────────────────────────────────

// Where a package mirrors its source tree below tests/.
const TEST_MIRRORS = ["src/", "testing/", ""];
const TEST_FILE = /\.(test|cases)\.ts$/;
const RELATIVE_IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["'](\.[^"']+)["']/g;
const importCache = new Map();

/** True when `testPath` mirrors a source file, so it is that file's test. */
function mirrorsSource(testsDir, testPath) {
  const inTests = testPath.slice(testsDir.length + 1);
  const below = inTests.replace(/^(src|testing)\//, "");
  const source = below.replace(/\.test\.ts$/, ".ts");
  return existsSync(join(ROOT, dirname(testsDir), "src", source));
}

/** The files a test file imports by a relative path, as source paths. */
function importsOf(testPath) {
  if (!importCache.has(testPath)) {
    const text = readFileSync(join(ROOT, testPath), "utf-8");
    const targets = [...text.matchAll(RELATIVE_IMPORT)].map(([, specifier]) =>
      posix.join(posix.dirname(testPath), specifier).replace(/\.js$/, ".ts"),
    );
    importCache.set(testPath, new Set(targets));
  }
  return importCache.get(testPath);
}

/** Every test file below a package's tests folder, in path order. */
function testFilesIn(testsDir) {
  if (!existsSync(join(ROOT, testsDir))) return [];
  return readdirSync(join(ROOT, testsDir), { recursive: true })
    .map((entry) => `${testsDir}/${entry.replaceAll("\\", "/")}`)
    .filter((path) => TEST_FILE.test(path))
    .sort();
}

/**
 * Locate a source file's test, or null when none is found. A test named after
 * the source wins if it imports the source, then any test that imports it. A
 * same-named test that only runs the source some other way comes last, and
 * never one that mirrors a different source file.
 */
function testFileFor(srcPath) {
  const [root, pkg, , ...parts] = srcPath.split("/");
  const testsDir = `${root}/${pkg}/tests`;
  const wanted = parts.join("/").replace(/\.ts$/, ".test.ts");
  const mirrored = TEST_MIRRORS.map((dir) => `${testsDir}/${dir}${wanted}`);
  const all = testFilesIn(testsDir);
  const sameName = (path) =>
    basename(path) === basename(wanted) && !mirrorsSource(testsDir, path);
  const named = [
    ...mirrored.filter((path) => existsSync(join(ROOT, path))),
    ...all.filter(sameName),
  ];
  const imports = (path) => importsOf(path).has(srcPath);
  return named.find(imports) ?? all.find(imports) ?? named[0] ?? null;
}

/**
 * Rank key: how much of the file's behavior the tests fail to pin.
 * A file whose tests kill nothing scores its full survivor count. A file with
 * a strong suite scores a fraction of it. Higher means more suspect.
 */
function suspicionScore(summary) {
  const tested = summary.killed + summary.survived;
  if (tested === 0) return 0;
  const killRate = summary.killed / tested;
  return Math.round(summary.survived * (1 - killRate));
}

/** Add one survivor to the per-line tally. */
function recordHotspot(byLine, srcLine, mutant) {
  if (!byLine.has(srcLine)) {
    byLine.set(srcLine, { line: srcLine, count: 0, mutators: new Set() });
  }
  const entry = byLine.get(srcLine);
  entry.count += 1;
  entry.mutators.add(mutant.mutator ?? "unknown");
}

/**
 * Group survivors by source line, keeping the mutator names seen at each.
 * A survivor with no source line had no readable source map when it was
 * recorded, so it is counted as unmapped rather than guessed at.
 */
function clusterByLine(survivors) {
  const byLine = new Map();
  let unmapped = 0;
  for (const mutant of survivors) {
    if (!mutant.src_line) {
      unmapped += 1;
      continue;
    }
    recordHotspot(byLine, mutant.src_line, mutant);
  }
  const hotspots = [...byLine.values()]
    .sort((a, b) => b.count - a.count)
    .map((e) => ({ line: e.line, count: e.count, mutators: [...e.mutators].sort() }));
  return { hotspots, unmapped };
}

function buildEntry(reportPath) {
  const report = JSON.parse(readFileSync(reportPath, "utf-8"));
  const srcPath = report.source;
  if (!existsSync(join(ROOT, srcPath))) return null; // source was deleted
  const survivors = report.survivors ?? [];
  const { hotspots, unmapped } =
    report.format === REPORT_FORMAT
      ? clusterByLine(survivors)
      : { hotspots: [], unmapped: survivors.length };
  return {
    source: srcPath,
    test: testFileFor(srcPath),
    date: report.date,
    summary: report.summary,
    score: suspicionScore(report.summary),
    // Most lines missing means the report has to be produced again.
    stale: survivors.length > 0 && unmapped > survivors.length / 2,
    unmapped,
    hotspots: hotspots.slice(0, 12),
  };
}

function buildQueue() {
  if (!existsSync(SURVIVORS_DIR)) return [];
  const entries = [];
  for (const name of readdirSync(SURVIVORS_DIR)) {
    if (!name.endsWith(".json")) continue;
    const entry = buildEntry(join(SURVIVORS_DIR, name));
    if (entry) entries.push(entry);
  }
  return entries.sort((a, b) => b.score - a.score);
}

// ── Reporting ───────────────────────────────────────────────────────────

function killRateText(summary) {
  const tested = summary.killed + summary.survived;
  if (tested === 0) return "n/a";
  return `${Math.round((summary.killed / tested) * 100)}%`;
}

/** Print the file's test and the source lines where mutants survived. */
function printDetail(entry) {
  if (entry.test) console.log(`       test: ${entry.test}`);
  const lines = entry.hotspots.map((spot) => `${spot.line} (${spot.count})`);
  if (lines.length > 0) console.log(`       lines: ${lines.join(", ")}`);
}

/** Render the warning flags for one queue entry, or an empty string. */
function flagText(entry) {
  const flags = [];
  if (!entry.test) flags.push("NO TEST FILE");
  if (entry.stale) flags.push("STALE");
  return flags.length > 0 ? `  (${flags.join(", ")})` : "";
}

function printTable(queue) {
  console.log(`\nTest-integrity queue - ${queue.length} files with surviving mutants\n`);
  console.log("score  kill%  survived  file");
  for (const entry of queue.slice(0, TOP)) {
    const score = String(entry.score).padStart(5);
    const rate = killRateText(entry.summary).padStart(6);
    const survived = String(entry.summary.survived).padStart(9);
    const flags = flagText(entry);
    console.log(`${score} ${rate} ${survived}  ${entry.source}${flags}`);
    printDetail(entry);
  }
  if (queue.length > TOP) console.log(`  ... ${queue.length - TOP} more in ${QUEUE_FILE}`);
}

function main() {
  const queue = buildQueue();
  if (queue.length === 0) {
    console.log("No survivor reports found. Run scripts/micro-mutations.mjs first.");
    return;
  }
  writeFileSync(QUEUE_FILE, JSON.stringify({ generated: new Date().toISOString(), queue }, null, 2));
  printTable(queue);
  console.log(`\nQueue written to ${QUEUE_FILE}`);
  console.log("Audit the top entry with: /dod-guard:test-integrity-checker");
}

main();
