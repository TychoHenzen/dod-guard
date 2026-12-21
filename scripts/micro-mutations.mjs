#!/usr/bin/env node

// micro-mutations.mjs — Incremental mutation testing via Stryker + node --test
//
// Picks N files via weighted random selection (staleness×0.50 + size×0.30 +
// churn×0.20 + dirty×0.15), runs Stryker scoped to each, updates state JSON
// and generates a human-readable markdown report. Designed for daily CI cron
// runs. Tracks SHA-256 fingerprints to detect dirty files (modified since
// last mutation run). --all mode selects every eligible file regardless of
// test history.
//
// Usage:
//   node scripts/micro-mutations.mjs [--dry-run] [--init-state] [--all] [--dirty] [--incremental]
//   MICRO_MUTATION_COUNT=3 node scripts/micro-mutations.mjs
//   node scripts/micro-mutations.mjs --all    # full sweep: all eligible files
//   node scripts/micro-mutations.mjs --dirty  # CI daily: only dirty files
//   node scripts/micro-mutations.mjs --incremental  # Stryker incremental: only re-test surviving mutants
//
// Fingerprint note: fingerprints are SHA-256 of SOURCE (.ts) files only, not test files.
// Test-only edits never trigger a dirty flag — dirty means the production source changed.
// This is intentional: the file's mutation surface doesn't change when only tests change.

import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// ── Paths (relative to repo root) ───────────────────────────────────────

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = join(ROOT, ".data", "micro-mutations");
const SURVIVORS_DIR = join(DATA_DIR, "survivors");
// mutation-queue.mjs trusts the source lines of this report format only.
const REPORT_FORMAT = 2;
const STATE_FILE = join(DATA_DIR, "state.json");
const REPORT_FILE = join(DATA_DIR, "REPORT.md");
const STRIKER_CONFIG = "stryker.config.json";
const STRIKER_JSON = join(ROOT, "reports", "mutation", "mutation.json");

// ── Configuration ───────────────────────────────────────────────────────

const COUNT = parseInt(process.env.MICRO_MUTATION_COUNT || "3", 10);
const W_STALENESS = parseFloat(process.env.STALENESS_WEIGHT || "0.50");
const W_SIZE = parseFloat(process.env.SIZE_WEIGHT || "0.30");
const W_CHURN = parseFloat(process.env.CHURN_WEIGHT || "0.20");
const W_DIRTY = parseFloat(process.env.DIRTY_WEIGHT || "0.15");
const DRY_RUN = process.argv.includes("--dry-run");
const INIT_STATE = process.argv.includes("--init-state");
const ALL_MODE = process.argv.includes("--all");
const DIRTY_MODE = process.argv.includes("--dirty");
const INCREMENTAL = process.argv.includes("--incremental");

// Files excluded from mutation testing
const EXCLUDE_PATTERNS = [
  "*.test.ts",
  "*.d.ts",
  "types.ts",
  "constants.ts",
  "schemas.ts",
];

// Stryker mutates and runs the test project, which `build` alone leaves out.
const TEST_BUILD_SCRIPTS = [
  "build",
  "build:test",
  "prepare:test --if-present",
];

// Sentinel fingerprint: never-tested files are dirty by definition
const ZERO_FINGERPRINT = "0000000000000000000000000000000000000000000000000000000000000000";

// ── Helpers ─────────────────────────────────────────────────────────────

function nowISO() {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
}

function globToRegex(pattern) {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`);
}

// ── Fingerprint (SHA-256 of source file) ────────────────────────────────

function computeFingerprint(filePath) {
  try {
    const content = readFileSync(join(ROOT, filePath), "utf-8");
    return createHash("sha256").update(content).digest("hex");
  } catch {
    return null;
  }
}

// ── Source map utilities ──────────────────────────────────────────────────

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Decode one source map segment into its signed Base64 VLQ integers. */
function decodeVlq(segment) {
  const values = [];
  let shift = 0;
  let value = 0;
  for (const char of segment) {
    const digit = B64.indexOf(char);
    if (digit < 0) return values;
    value += (digit & 31) << shift;
    if ((digit & 32) !== 0) {
      shift += 5;
      continue;
    }
    values.push((value & 1) === 1 ? -(value >> 1) : value >> 1);
    shift = 0;
    value = 0;
  }
  return values;
}

/**
 * List the mapped positions of each compiled line, in line order. The list is
 * empty when the file has no source map.
 */
function sourcePositions(distFile) {
  const mapPath = resolve(ROOT, `${distFile}.map`);
  if (!existsSync(mapPath)) return [];
  try {
    const map = JSON.parse(readFileSync(mapPath, "utf-8"));
    return positionsFromMappings(map.mappings);
  } catch (err) {
    // A bad map must not discard a finished run. Its survivors stay unmapped.
    console.log(`  unreadable source map ${mapPath}: ${err.message}`);
    return [];
  }
}

function positionsFromMappings(mappings) {
  let sourceLine = 0;
  return mappings.split(";").map((line) => {
    let column = 0;
    const positions = [];
    for (const segment of line.split(",")) {
      // Each number is the change from the segment before. The column starts
      // again on every line, and the source line carries across all of them.
      const [columnStep = 0, , lineStep] = decodeVlq(segment);
      column += columnStep;
      if (lineStep === undefined) continue;
      sourceLine += lineStep;
      positions.push({ column, line: sourceLine + 1 });
    }
    return positions;
  });
}

// Stryker counts from 1, and source maps count from 0. The column matters,
// because tsc can join several source lines into one compiled line.
function sourceLineAt(positions, start) {
  const onLine = positions[start?.line - 1] ?? [];
  const covering = onLine.findLast((mapped) => mapped.column < start.column);
  return (covering ?? onLine[0])?.line;
}

// ── Survivor extraction from Stryker JSON ────────────────────────────────

function loadStrykerJson() {
  try {
    if (existsSync(STRIKER_JSON)) {
      return JSON.parse(readFileSync(STRIKER_JSON, "utf-8"));
    }
  } catch {
    // JSON may be invalid or not exist
  }
  return null;
}

function toSurvivor(filePath, mutant, positions) {
  const start = mutant.location?.start;
  return {
    file: filePath,
    id: mutant.id,
    mutator: mutant.mutatorName,
    replacement: mutant.replacement?.slice(0, 120),
    // Where Stryker mutated the compiled JS, and the source line it came from.
    dist_line: start?.line,
    dist_col: start?.column,
    src_line: sourceLineAt(positions, start),
  };
}

function extractSurvivors(strykerJson) {
  const files = Object.entries(strykerJson?.files ?? {});
  return files.flatMap(([filePath, fileData]) => {
    const positions = sourcePositions(filePath);
    return (fileData.mutants ?? [])
      .filter((mutant) => mutant.status === "Survived")
      .map((mutant) => toSurvivor(filePath, mutant, positions));
  });
}

// ASSUMPTION: no source path holds a "+", so two sources never share a report.
function survivorFile(srcPath) {
  const slug = srcPath.replace(/\.ts$/, "").replaceAll("/", "+");
  return join(SURVIVORS_DIR, `${slug}.json`);
}

function reportedSource(reportFile) {
  try {
    return JSON.parse(readFileSync(reportFile, "utf-8")).source;
  } catch {
    return undefined; // no report, or one that names no source
  }
}

/** Remove a source file's earlier report before a newer result replaces it. */
function dropSurvivors(srcPath) {
  rmSync(survivorFile(srcPath), { force: true });
  // Reports were once named by basename alone, which other sources share.
  const slug = basename(srcPath, ".ts").replace(/[^a-zA-Z0-9_-]/g, "_");
  const legacy = join(SURVIVORS_DIR, `${slug}.json`);
  if (reportedSource(legacy) === srcPath) rmSync(legacy, { force: true });
}

function saveSurvivors(srcPath, survivors, result) {
  mkdirSync(SURVIVORS_DIR, { recursive: true });
  dropSurvivors(srcPath);
  const outFile = survivorFile(srcPath);

  const data = {
    format: REPORT_FORMAT,
    source: srcPath,
    date: new Date().toISOString(),
    summary: {
      total: result.total,
      killed: result.caught,
      survived: result.missed,
      timeout: result.timeout,
      unviable: result.unviable,
    },
    survivors,
  };

  writeFileSync(outFile, JSON.stringify(data, null, 2), "utf-8");
  console.log(`  → ${survivors.length} survivors saved to ${outFile}`);
}

/** Keep a file's report in step with its latest finished run. */
function recordSurvivors(srcPath, survivors, result) {
  if (survivors?.length > 0) {
    saveSurvivors(srcPath, survivors, result);
    return;
  }
  const finished = result.status === "ok" || result.status === "no_mutants";
  if (finished && result.missed === 0) dropSurvivors(srcPath);
}

// ── Stryker output parser ────────────────────────────────────────────────
// Stryker v9 table format:
//   -----------|------------------|----------|-----------|------------|----------|----------|
//              | % Mutation score |          |           |            |          |          |
//   File       |  total | covered | # killed | # timeout | # survived | # no cov | # errors |
//   -----------|--------|---------|----------|-----------|------------|----------|----------|
//   All files  |  63.64 |   70.00 |       28 |         0 |         12 |        4 |        0 |
// Note: "total" is the % score, not mutant count. Total mutants = killed + survived + timeout + no_cov.

function parseStrykerRow(output) {
  const lines = output.split(/\r?\n/);
  // Find the row with "# survived" — this is the third header row
  const hi = lines.findIndex((l) => l.includes("|") && /#\s*survived/i.test(l));
  if (hi === -1) return null;

  const headerCols = lines[hi].split("|").map((c) => c.trim().toLowerCase());
  const idxKilled = headerCols.findIndex((c) => c === "# killed");
  const idxTimeout = headerCols.findIndex((c) => c === "# timeout");
  const idxSurvived = headerCols.findIndex((c) => c === "# survived");
  const idxNoCov = headerCols.findIndex((c) => c === "# no cov");

  // Find the "All files" summary row
  const dl = lines.find(
    (l) => l.includes("|") && l.trim().toLowerCase().startsWith("all files"),
  );
  if (!dl) return null;
  const cells = dl.split("|").map((c) => c.trim());

  const get = (idx) => {
    if (idx < 0 || idx >= cells.length) return 0;
    return parseInt(cells[idx], 10) || 0;
  };

  const killed = get(idxKilled);
  const survived = get(idxSurvived);
  const timeout = get(idxTimeout);
  const unviable = get(idxNoCov);

  return {
    total: killed + survived + timeout + unviable,
    killed,
    survived,
    timeout,
    unviable,
  };
}

// ── State management ────────────────────────────────────────────────────

function defaultState() {
  return {
    files: {},
    cumulative: {
      total_mutants: 0,
      caught: 0,
      missed: 0,
      timeout: 0,
      unviable: 0,
      error: 0,
      runs: 0,
      files_tested: 0,
    },
    runs: [],
  };
}

function loadState() {
  try {
    if (existsSync(STATE_FILE)) {
      const raw = readFileSync(STATE_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      return {
        files: parsed.files || {},
        cumulative: {
          total_mutants: parsed.cumulative?.total_mutants ?? 0,
          caught: parsed.cumulative?.caught ?? 0,
          missed: parsed.cumulative?.missed ?? 0,
          timeout: parsed.cumulative?.timeout ?? 0,
          unviable: parsed.cumulative?.unviable ?? 0,
          error: parsed.cumulative?.error ?? 0,
          runs: parsed.cumulative?.runs ?? 0,
          files_tested: parsed.cumulative?.files_tested ?? 0,
        },
        runs: Array.isArray(parsed.runs) ? parsed.runs : [],
      };
    }
  } catch (err) {
    console.error(
      "micro-mutations: failed to load state, starting fresh",
      { err: err instanceof Error ? err.message : String(err) },
    );
  }
  return defaultState();
}

function saveState(state) {
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf-8");
}

// ── File discovery ──────────────────────────────────────────────────────

function scanEligibleFiles() {
  const result = [];
  try {
    // Use git ls-files for cross-platform portability. A plain `*` also matches
    // "/", which would pick up the helpers under tests/src.
    const srcFiles = execSync(
      'git ls-files ":(glob)packages/*/src/**/*.ts"',
      { cwd: ROOT, encoding: "utf-8" },
    )
      .trim()
      .split("\n")
      .filter(Boolean);

    const excludeRes = EXCLUDE_PATTERNS.map(globToRegex);

    for (const f of srcFiles) {
      const base = basename(f);
      if (excludeRes.some((re) => re.test(base))) continue;
      if (f.includes("/skills/") || f.includes("/standards/")) continue;
      result.push(f);
    }
  } catch (err) {
    console.error("micro-mutations: file scan failed", {
      err: err instanceof Error ? err.message : String(err),
    });
  }
  return dropConfigExclusions(result);
}

// `--mutate` replaces the config's list, so its exclusions apply here.
// ASSUMPTION: each exclusion is an exact path, not a glob.
function dropConfigExclusions(sources) {
  const configPath = join(ROOT, STRIKER_CONFIG);
  const { mutate } = JSON.parse(readFileSync(configPath, "utf-8"));
  return sources.filter((s) => !mutate.includes(`!${srcToCompiled(s)}`));
}

function countLines(filePath) {
  try {
    const content = readFileSync(join(ROOT, filePath), "utf-8");
    return content.split("\n").filter((l) => l.trim() !== "").length;
  } catch {
    return 0;
  }
}

// ── Git churn ───────────────────────────────────────────────────────────

function buildChurnMap(days = 90) {
  const churn = {};
  try {
    const since = new Date();
    since.setDate(since.getDate() - days);
    const sinceStr = since.toISOString().slice(0, 10);
    const output = execSync(
      `git log --since=${sinceStr} --format= --name-only -- packages/`,
      { cwd: ROOT, encoding: "utf-8" },
    );
    for (const line of output.trim().split("\n")) {
      const p = line.replace(/\\/g, "/").trim();
      if (p && p.endsWith(".ts")) {
        churn[p] = (churn[p] || 0) + 1;
      }
    }
  } catch (err) {
    console.error("micro-mutations: churn map failed", {
      err: err instanceof Error ? err.message : String(err),
    });
  }
  return churn;
}

// ── Selection algorithm ─────────────────────────────────────────────────

function computeScore(fileInfo, nowStr) {
  const stalenessDays = fileInfo.last_tested
    ? Math.min(daysBetween(fileInfo.last_tested, nowStr), 90)
    : 90;
  const stalenessNorm = stalenessDays / 90.0;

  const lines = fileInfo.lines > 0 ? fileInfo.lines : 1;
  const sizeNorm = Math.min(Math.log2(lines) / 11.0, 1.0);

  const churn90d = fileInfo.recent_commits || 0;
  const churnNorm = Math.min(churn90d / 10.0, 1.0);

  // Dirty bonus: file modified since last mutation run
  const dirty = fileInfo.dirty ? 1.0 : 0.0;

  const score =
    stalenessNorm * W_STALENESS +
    sizeNorm * W_SIZE +
    churnNorm * W_CHURN +
    dirty * W_DIRTY;

  return { score, stalenessDays, lines, churn90d, dirty: !!fileInfo.dirty };
}

function selectFiles(state, nowStr, count) {
  const eligible = scanEligibleFiles();
  const churnMap = buildChurnMap();

  for (const f of eligible) {
    if (!state.files[f]) {
      state.files[f] = {
        last_tested: null,
        last_result: null,
        lines: countLines(f),
        error_count: 0,
        recent_commits: churnMap[f] || 0,
        fingerprint: ZERO_FINGERPRINT,
      };
    } else {
      state.files[f].lines = countLines(f);
      state.files[f].recent_commits = churnMap[f] || 0;
    }
  }

  // Check fingerprints for ALL eligible files every run.
  // Zero-fingerprint (never tested) == dirty by definition.
  // Non-zero fingerprint: compare current SHA-256 against stored.
  for (const f of eligible) {
    const info = state.files[f];
    const current = computeFingerprint(f);
    if (!info.fingerprint || info.fingerprint === ZERO_FINGERPRINT) {
      // Never tested, or pre-fingerprint era — dirty by definition
      info.fingerprint = ZERO_FINGERPRINT;
      info.dirty = true;
    } else {
      // Has real stored fingerprint — compare against current source
      info.dirty = current !== null && current !== info.fingerprint;
    }
  }

  for (const key of Object.keys(state.files)) {
    if (!eligible.includes(key)) {
      delete state.files[key];
    }
  }

  const scored = Object.entries(state.files).map(([path, info]) => ({
    path,
    ...computeScore(info, nowStr),
  }));
  scored.sort((a, b) => b.score - a.score);

  // ── --all / --dirty modes: select files by flag ───────────────────────
  // --all: every eligible file. --dirty: only files with changed fingerprint.
  // Both flags respect COUNT if set (MICRO_MUTATION_COUNT env var).
  if (ALL_MODE || DIRTY_MODE) {
    let candidates = [...scored];
    const modeLabel = ALL_MODE ? "--all" : "--dirty";

    if (DIRTY_MODE) {
      candidates = candidates.filter((s) => s.dirty);
      if (candidates.length === 0) {
        console.log("--dirty: no dirty files, nothing to do.");
        return [];
      }
    }

    // If COUNT is set to a positive value, limit candidates (sorted by score desc)
    if (COUNT > 0 && COUNT < candidates.length) {
      console.log(`${modeLabel}: limiting to top ${COUNT} of ${candidates.length} candidates`);
      candidates = candidates.slice(0, COUNT);
    }

    const dirtyCount = candidates.filter((s) => s.dirty).length;
    console.log(`${modeLabel}: ${candidates.length} files (${dirtyCount} dirty)`);
    for (const s of candidates.slice(0, 10)) {
      console.log(
        `  ${(s.score * 100).toFixed(1)}%  ${s.path}  (stale=${s.stalenessDays}d, lines=${s.lines}, churn=${s.churn90d}, dirty=${s.dirty})`,
      );
    }
    if (candidates.length > 10) {
      console.log(`  ... and ${candidates.length - 10} more`);
    }
    return candidates.map((s) => s.path);
  }

  console.log("Top 10 priority files:");
  for (const s of scored.slice(0, 10)) {
    console.log(
      `  ${(s.score * 100).toFixed(1)}%  ${s.path}  (stale=${s.stalenessDays}d, lines=${s.lines}, churn=${s.churn90d}, dirty=${s.dirty})`,
    );
  }

  // Weighted random selection without replacement
  const selected = [];
  const remaining = [...scored];

  for (let i = 0; i < Math.min(count, remaining.length); i++) {
    const totalWeight = remaining.reduce((sum, f) => sum + f.score, 0);
    if (totalWeight <= 0) {
      const idx = Math.floor(Math.random() * remaining.length);
      selected.push(remaining[idx].path);
      remaining.splice(idx, 1);
      continue;
    }

    const draw = Math.random() * totalWeight;
    let cumulative = 0;
    for (let j = 0; j < remaining.length; j++) {
      cumulative += remaining[j].score;
      if (cumulative >= draw) {
        selected.push(remaining[j].path);
        remaining.splice(j, 1);
        break;
      }
    }
  }

  return selected;
}

// ── Stryker execution ───────────────────────────────────────────────────

// The tests import the copy that tsconfig.test.json compiles into
// dist-test/src, so a mutant in any other copy is never run.
function srcToCompiled(srcPath) {
  return srcPath
    .replace(/\\/g, "/")
    .replace(/\/src\//, "/dist-test/src/")
    .replace(/\.ts$/, ".js");
}

/**
 * Write a run-scoped Stryker config next to the state file.
 * Copies stryker.config.json and narrows tap.testFiles to the mutated
 * package's tests, so a broken test in another package cannot block the run.
 * Test names do not follow source names, so a narrower scope would drop tests
 * that cover the source. Returns the path to pass to `stryker run`.
 */
function writeScopedConfig(pkg) {
  const base = JSON.parse(readFileSync(join(ROOT, STRIKER_CONFIG), "utf-8"));
  const testFiles = [`${pkg}/dist-test/tests/**/*.test.js`];
  base.tap = { ...base.tap, testFiles };
  const outPath = join(DATA_DIR, "stryker.run.json");
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(outPath, JSON.stringify(base, null, 2));
  return ".data/micro-mutations/stryker.run.json";
}

function pkgFromPath(srcPath) {
  const parts = srcPath.split(/[\\/]/);
  if (parts[0] === "packages" && parts[1]) {
    return `packages/${parts[1]}`;
  }
  return "";
}

function runMutation(srcPath) {
  const compiledPath = srcToCompiled(srcPath);
  const pkg = pkgFromPath(srcPath);

  console.log(`\n=== MUTATING: ${srcPath} (${compiledPath}) ===`);

  // The test build emits only what the tests import.
  if (!existsSync(join(ROOT, compiledPath))) {
    const msg = `compiled file not found: ${compiledPath}`;
    console.log(`  → ${msg}`);
    return {
      output: msg,
      result: {
        total: 0, caught: 0, missed: 0, timeout: 0, unviable: 0,
        status: "error", error: msg,
      },
    };
  }

  if (DRY_RUN) {
    console.log("  DRY_RUN: would run stryker");
    return {
      output: "DRY_RUN",
      result: {
        total: 0, caught: 0, missed: 0, timeout: 0, unviable: 0,
        status: "ok", error: null,
      },
    };
  }

  console.log("  running Stryker...");
  try {
    // Clear stale JSON report before run
    try { execSync(`rm -f "${STRIKER_JSON}"`, { cwd: ROOT, stdio: "pipe" }); } catch { /* ok */ }

    // Build Stryker CLI args
    const incFlag = INCREMENTAL
      ? " --incremental --incrementalFile .data/micro-mutations/stryker-incremental.json"
      : "";

    // Stryker exposes no CLI override for plugin options, so `--tap.testFiles`
    // is rejected as an unknown option. Scope the run by writing a config file
    // that copies the base config and narrows tap.testFiles instead.
    const configPath = writeScopedConfig(pkg);

    const strykerCmd = [
      "npx stryker run",
      configPath,
      `--mutate "${compiledPath}"`,
      "--concurrency 2",
      "--reporters clear-text,json",
      incFlag,
    ].filter(Boolean).join(" ");

    console.log(`  cmd: ${strykerCmd.slice(0, 250)}`);
    // No outer time limit: Stryker bounds its dry run and each mutant, and
    // killing the shell would leave its workers running.
    const strykerOut = execSync(
      strykerCmd,
      { cwd: ROOT, encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] },
    );

    if (
      strykerOut.includes("No mutants to test") ||
      strykerOut.includes("Found 0 mutants")
    ) {
      console.log("  → 0 mutants found");
      return {
        output: strykerOut,
        result: {
          total: 0, caught: 0, missed: 0, timeout: 0, unviable: 0,
          status: "no_mutants", error: null,
        },
      };
    }

    const parsed = parseStrykerRow(strykerOut);
    if (!parsed) {
      console.log("  → could not parse Stryker output");
      const tail = strykerOut.split("\n").slice(-20).join("\n");
      console.log("  Last 20 lines of output:", tail);
      return {
        output: strykerOut,
        result: {
          total: 0, caught: 0, missed: 0, timeout: 0, unviable: 0,
          status: "parse_error", error: "could not parse Stryker output",
        },
      };
    }

    console.log(
      `  → ${parsed.total} mutants: ${parsed.killed} killed, ${parsed.survived} survived, ${parsed.timeout} timeout, ${parsed.unviable} no-cov`,
    );

    // Extract survivor details from Stryker JSON report
    const json = loadStrykerJson();
    const survivors = json ? extractSurvivors(json) : [];

    return {
      output: strykerOut,
      result: {
        total: parsed.total,
        caught: parsed.killed,
        missed: parsed.survived,
        timeout: parsed.timeout,
        unviable: parsed.unviable,
        status: "ok",
        error: null,
      },
      survivors,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Capture stderr — Stryker writes crash details (unhandled rejections, etc.) there
    const stderrStr = (err && typeof err === "object" && "stderr" in err) ? String(err.stderr) : "";
    const stderrTail = stderrStr ? stderrStr.split("\n").slice(-10).join("\n") : "";
    console.log("  → Stryker failed:", msg.slice(0, 300));
    if (stderrTail) console.log("  Stryker stderr tail:\n", stderrTail);
    return {
      output: stderrTail || msg,
      result: {
        total: 0, caught: 0, missed: 0, timeout: 0, unviable: 0,
        status: "error", error: msg.slice(0, 300),
      },
    };
  }
}

// ── Markdown report generator ───────────────────────────────────────────

function statusIcon(r) {
  if (!r) return "⬜";
  switch (r.status) {
    case "ok":
      // ✅ only when 100% kill rate (zero survivors AND at least one killed)
      return r.missed === 0 && r.caught > 0 ? "✅" : "⚠️";
    case "no_mutants":
      return "➖";
    case "error":
    case "parse_error":
      return "❌";
    default:
      return "⬜";
  }
}

function generateMarkdown(state, nowStr, commit) {
  const lines = [];
  const c = state.cumulative;
  const catchRate =
    c.total_mutants > 0
      ? ((c.caught / c.total_mutants) * 100).toFixed(1)
      : "N/A";

  lines.push(
    "# Micro-Mutation Report",
    "",
    `**Generated**: ${nowStr} | **Commit**: \`${commit.slice(0, 7)}\``,
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "|--------|-------|",
    `| Total mutants | ${c.total_mutants} |`,
    `| Killed | ${c.caught} |`,
    `| Missed | ${c.missed} |`,
    `| Timeout | ${c.timeout} |`,
    `| No coverage | ${c.unviable} |`,
    `| Catch rate | ${catchRate}% |`,
    `| Runs | ${c.runs} |`,
    `| Files tested | ${c.files_tested} |`,
    "",
  );

  if (state.runs.length > 0) {
    const last = state.runs[state.runs.length - 1];
    lines.push(
      `**Last run**: ${last.date} — \`${last.file}\` → ${last.result?.status || "unknown"}`,
    );
    lines.push("");
  }

  // File inventory table
  lines.push(
    "## File Inventory",
    "",
    "| Prio | File | Lines | Churn | Stale | Dirty | Last Tested | Result | Status |",
    "|------|------|-------|-------|-------|-------|-------------|--------|--------|",
  );

  const scored = Object.entries(state.files).map(([path, info]) => ({
    path,
    ...computeScore(info, nowStr),
    info,
  }));
  scored.sort((a, b) => b.score - a.score);

  for (const s of scored) {
    const lr = s.info.last_result;
    const prio = `${(s.score * 100).toFixed(0)}%`;
    const lrSummary = lr
      ? lr.status === "no_mutants"
        ? "0 mutants"
        : `${lr.caught}/${lr.total} killed`
      : "—";
    const lrDate = s.info.last_tested || "—";
    const dirtyMark = s.info.dirty ? "🟡" : "—";
    lines.push(
      `| ${prio} | ${s.path} | ${s.lines} | ${s.churn90d} | ${s.stalenessDays}d | ${dirtyMark} | ${lrDate} | ${lrSummary} | ${statusIcon(lr)} |`,
    );
  }
  lines.push("");

  // Recent runs
  if (state.runs.length > 0) {
    lines.push(
      "## Recent Runs",
      "",
      "| Date | Commit | File | Mutants | Killed | Missed | Status |",
      "|------|--------|------|---------|--------|--------|--------|",
    );
    for (const run of state.runs.slice(-30).reverse()) {
      const r = run.result;
      const total = r ? `${r.total}` : "—";
      const killed = r ? `${r.caught}` : "—";
      const missed = r ? `${r.missed}` : "—";
      lines.push(
        `| ${run.date} | \`${run.commit.slice(0, 7)}\` | ${run.file} | ${total} | ${killed} | ${missed} | ${r?.status || "—"} |`,
      );
    }
    lines.push("");
  }

  // Survivor data
  const survDir = join(DATA_DIR, "survivors");
  if (existsSync(survDir)) {
    const survFiles = readdirSync(survDir).filter((f) => f.endsWith(".json"));
    if (survFiles.length > 0) {
      lines.push(
        "## Survivor Reports",
        "",
        "Per-file survivor JSON with mutator type, line number, and replacement.",
        "Use these to identify weak tests and add targeted assertions.",
        "",
        "| File | Survivors | Source |",
        "|------|-----------|--------|",
      );
      for (const sf of survFiles.sort()) {
        try {
          const data = JSON.parse(readFileSync(join(survDir, sf), "utf-8"));
          lines.push(
            `| [${sf}](.data/micro-mutations/survivors/${sf}) | ${data.survivors?.length || 0} | ${data.source || "—"} |`,
          );
        } catch {
          // skip corrupt files
        }
      }
      lines.push("");
    }
  }

  // Exclusions
  lines.push(
    "## Exclusions",
    "",
    ...EXCLUDE_PATTERNS.map((p) => `- \`${p}\``),
    "— plus `skills/`, `standards/`, `dist/`, `node_modules/` directories",
    "",
    "<!-- Generated by scripts/micro-mutations.mjs -->",
  );

  return lines.join("\n");
}

// ── Main ────────────────────────────────────────────────────────────────

function getCommitSha() {
  try {
    return execSync("git rev-parse HEAD", { cwd: ROOT, encoding: "utf-8" }).trim();
  } catch {
    return "unknown";
  }
}

function main() {
  const nowStr = nowISO();
  const commit = getCommitSha();

  console.log(
    `micro-mutations.mjs — ${nowStr} — commit ${commit.slice(0, 7)}`,
  );
  console.log(
    `count=${COUNT}, staleness=${W_STALENESS}, size=${W_SIZE}, churn=${W_CHURN}, dirty=${W_DIRTY}`,
  );
  console.log(`dry-run=${DRY_RUN}, init-state=${INIT_STATE}, all=${ALL_MODE}, dirty=${DIRTY_MODE}`);

  const state = loadState();

  if (INIT_STATE) {
    console.log("Initializing state (scanning files)...");
    const eligible = scanEligibleFiles();
    const churnMap = buildChurnMap();
    for (const f of eligible) {
      state.files[f] = {
        last_tested: null,
        last_result: null,
        lines: countLines(f),
        error_count: 0,
        recent_commits: churnMap[f] || 0,
        fingerprint: ZERO_FINGERPRINT,
      };
    }
    saveState(state);
    console.log(`State initialized with ${Object.keys(state.files).length} files.`);
    const report = generateMarkdown(state, nowStr, commit);
    writeFileSync(REPORT_FILE, report, "utf-8");
    console.log(`Initial report saved to ${REPORT_FILE}`);
    return;
  }

  if (COUNT <= 0 && !ALL_MODE && !DIRTY_MODE) {
    console.log("MICRO_MUTATION_COUNT=0, --all/--dirty not set, nothing to do.");
    return;
  }

  const selected = selectFiles(state, nowStr, COUNT);
  console.log(`\nSelected ${selected.length} file(s) for mutation:`);
  for (const f of selected) {
    console.log(`  - ${f}`);
  }

  // Track built packages to avoid redundant builds
  const builtPkgs = new Set();

  for (let i = 0; i < selected.length; i++) {
    const srcPath = selected[i];
    console.log(`\n[${i + 1}/${selected.length}] ${srcPath}`);

    // Build package once per package
    const pkg = pkgFromPath(srcPath);
    if (pkg && !builtPkgs.has(pkg) && !DRY_RUN) {
      console.log(`  building: ${pkg}`);
      try {
        for (const script of TEST_BUILD_SCRIPTS) {
          execSync(`npm run ${script} -w ${pkg}`, {
            cwd: ROOT,
            encoding: "utf-8",
            stdio: "pipe",
          });
        }
        builtPkgs.add(pkg);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.log(`  build failed: ${msg.slice(0, 200)}`);
        const info = state.files[srcPath];
        if (info) {
          info.last_tested = nowStr;
          info.last_result = {
            total: 0, caught: 0, missed: 0, timeout: 0, unviable: 0,
            status: "error", error: `build failed: ${msg.slice(0, 200)}`,
          };
          info.error_count += 1;
          info.fingerprint = ZERO_FINGERPRINT;
        }
        state.cumulative.error += 1;
        state.cumulative.runs += 1;
        state.runs.push({
          date: nowStr, commit, file: srcPath,
          result: info?.last_result || { status: "error" },
        });
        continue;
      }
    }

    const { result, survivors: fileSurvivors } = runMutation(srcPath);

    if (!DRY_RUN) {
      // Save per-file survivor report for actionable fix data
      recordSurvivors(srcPath, fileSurvivors, result);
      const info = state.files[srcPath];
      if (info) {
        info.last_tested = nowStr;
        info.last_result = result;
        if (result?.status === "error" || result?.status === "parse_error") {
          info.error_count += 1;
        }
        // Store fingerprint of the source file at test time
        if (result?.status === "ok" || result?.status === "no_mutants") {
          info.fingerprint = computeFingerprint(srcPath);
          info.dirty = false;
        }
      }

      if (result) {
        state.cumulative.total_mutants += result.total;
        state.cumulative.caught += result.caught;
        state.cumulative.missed += result.missed;
        state.cumulative.timeout += result.timeout;
        state.cumulative.unviable += result.unviable;
        if (result.status === "error" || result.status === "parse_error") {
          state.cumulative.error += 1;
        }
      }
      state.cumulative.runs += 1;
      state.cumulative.files_tested += 1;

      state.runs.push({ date: nowStr, commit, file: srcPath, result });
      if (state.runs.length > 100) state.runs = state.runs.slice(-100);
    }

    // Undo what the build rewrote in tracked dist files
    if (!DRY_RUN && pkg) {
      try {
        execSync(`git checkout -- ${pkg}/dist/`, {
          cwd: ROOT,
          encoding: "utf-8",
          stdio: "pipe",
        });
      } catch {
        // Non-fatal
      }
    }
  }

  saveState(state);
  console.log(`\nState saved to ${STATE_FILE}`);

  const report = generateMarkdown(state, nowStr, commit);
  writeFileSync(REPORT_FILE, report, "utf-8");
  console.log(`Report saved to ${REPORT_FILE}`);

  const c = state.cumulative;
  const catchRate =
    c.total_mutants > 0
      ? ((c.caught / c.total_mutants) * 100).toFixed(1)
      : "N/A";
  console.log(
    `\nDone. Cumulative: ${c.total_mutants} mutants | ${c.caught} killed | ${c.missed} missed | ${catchRate}% catch rate | ${c.runs} runs`,
  );
}

main();
