import { buildConfig } from "#quality-guard-config";
import { lineIndex } from "#quality-guard-offsets";
import { scanFile } from "#quality-guard-rules-file";
import { checkReachability } from "#quality-guard-rules-project";

export function fileWithCode(rel, code, { isTest = false, lang = "ts" } = {}) {
  return { rel, lang, isTest, source: code, lines: code.split("\n") };
}

export function rustFile(rel, code) {
  return fileWithCode(rel, code, { lang: "rs" });
}

export function scansFor(files) {
  const scans = new Map();
  for (const file of files)
    scans.set(file.rel, { code: file.source, starts: lineIndex(file.source) });
  return scans;
}

export function rustScansFor(files, config = buildConfig()) {
  const scans = new Map();
  for (const file of files) scans.set(file.rel, scanFile(file, config));
  return scans;
}

export function testFile(rel, code, lang = "ts") {
  return fileWithCode(rel, code, { isTest: true, lang });
}

// Full scans, because the same-module rule reads each file's function list
// and interpolation captures, which scansFor leaves out. rustScansFor is a
// plain scanFile pass, so it serves every language. `settings` goes to
// buildConfig, for a repository's registeredAttributes.
export function reachabilityRulesFor(name, files, settings = {}) {
  const config = buildConfig(settings);
  const scans = rustScansFor(files, config);
  return checkReachability({ files, scans, config })
    .filter((violation) => violation.message.startsWith(`${name} `))
    .map((violation) => violation.rule);
}
