import { push } from "../violations.mjs";
import { overridesContract } from "./state-support.mjs";

const CS_OUTPUT = new RegExp(
  String.raw`^(?:\[[^\]]*\]\s*)*(?:scoped\s+)?` +
    String.raw`(?:ref(?!\s+readonly\b)|out)\b`,
);
const RS_MUT_SELF =
  /^(?:mut\s+)?self\s*:\s*&\s*(?:'[A-Za-z_]\w*\s+)?mut\s+Self\b/;
const RS_MUT_REF =
  /^\s*(?:mut\s+)?[A-Za-z_]\w*\s*:\s*&\s*(?:'[A-Za-z_]\w*\s+)?mut\b/;
const CS_BOOL = new RegExp(
  String.raw`^(?:\[[^\]]*\]\s*)*(?:(?:this|scoped|ref|out|in)\s+)*` +
    String.raw`(?:bool|System\.Boolean)\s+\w+\s*$`,
);
const TS_BOOL = /^[A-Za-z_$][\w$]*\s*:\s*boolean\s*$/;
const RS_BOOL = /^(?:mut\s+)?[A-Za-z_]\w*\s*:\s*bool\s*$/;
// xUnit, NUnit and MSTest feed each row of data to these parameters.
const PARAMETERIZED_TEST = new RegExp(
  String.raw`[[,]\s*(?:[\w.]+\.)?(?:Theory|TestCase|TestCaseSource|` +
    String.raw`DataTestMethod|DataRow|InlineData|MemberData|ClassData)\b`,
);

function outputParameter(lang, param) {
  const value = param.trim();
  if (lang === "cs") return CS_OUTPUT.test(value);
  if (lang !== "rs" || RS_MUT_SELF.test(value)) return false;
  return RS_MUT_REF.test(value);
}

function booleanParameter(lang, param) {
  const value = param.trim();
  if (lang === "cs") return CS_BOOL.test(value);
  if (lang === "ts") return !/^this\s*:/.test(value) && TS_BOOL.test(value);
  return lang === "rs" && RS_BOOL.test(value);
}

// C# deconstruction requires `out` parameters by name: `Deconstruct`.
function outputsChosen(fn, code) {
  return fn.name !== "Deconstruct" && !overridesContract(fn, code);
}

function flagsChosen(fn, code) {
  if (PARAMETERIZED_TEST.test(fn.head ?? "")) return false;
  return !overridesContract(fn, code);
}

const SMELLS = [
  {
    rule: "output-parameter",
    matches: outputParameter,
    chosen: outputsChosen,
    message: "exposes an output parameter; return a value instead",
  },
  {
    rule: "flag-parameter",
    matches: booleanParameter,
    chosen: flagsChosen,
    message: "takes a boolean flag; split the behavior or name the policy",
  },
];

function report(input, smell) {
  push({
    out: input.out,
    file: input.file,
    line: input.fn.line,
    rule: smell.rule,
    severity: input.config.presence[smell.rule],
    message: `${input.fn.name}() ${smell.message}`,
    metric: 1,
  });
}

/**
 * Output and flag parameters, where the author chose the signature. An
 * override or a parameterized test's data row has its parameters fixed by
 * a base type or a test framework.
 */
export function checkFunctionSmells(input) {
  const { file, fn, code } = input;
  const active = SMELLS.filter((smell) => smell.chosen(fn, code));
  for (const param of fn.params) {
    for (const smell of active) {
      if (smell.matches(file.lang, param)) report(input, smell);
    }
  }
}
