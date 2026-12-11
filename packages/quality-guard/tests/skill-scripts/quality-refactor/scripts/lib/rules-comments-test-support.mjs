import { buildConfig } from "#quality-guard-config";
import { scanFile } from "#quality-guard-rules-file";

export function scan(lang, code, rule) {
  const file = {
    rel: "src/lib." + lang,
    lang,
    isTest: false,
    source: code,
    lines: code.split("\n"),
  };
  return scanFile(file, buildConfig()).violations.filter(
    (violation) => violation.rule === rule,
  );
}
