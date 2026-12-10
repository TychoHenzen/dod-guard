// The flags of resume-state.mjs, checked, and the tip they describe.
import { parseArgs } from "../../../lib/args.mjs";
import { pickTip } from "./resume-state-classify.mjs";

const OPTIONS = ["comments-file", "body-file", "author", "root", "default", "tip", "tip-date", "ahead"];
const LOCAL_OPTIONS = ["local-tip", "local-tip-date", "local-ahead", "unpushed", "behind"];
const flags = (names) => names.map((name) => `--${name}=<value>`).join(" ");
const USAGE = `usage: node resume-state.mjs ${flags(OPTIONS)} [--children=<value>] [${flags(LOCAL_OPTIONS)}]\n`;

const given = (options, name) => Boolean(options[name]) && options[name] !== "true";
const isCount = (value) => Number.isInteger(Number(value)) && Number(value) >= 0;
const isDate = (value) => !Number.isNaN(Date.parse(value));

function hasValidOrigin(options) {
  return OPTIONS.every((name) => given(options, name)) && isCount(options.ahead) && isDate(options["tip-date"]);
}

function hasValidLocal(options) {
  const counts = ["local-ahead", "unpushed", "behind"].every((name) => isCount(options[name]));
  return LOCAL_OPTIONS.every((name) => given(options, name)) && counts && isDate(options["local-tip-date"]);
}

const hasAnyLocal = (options) => LOCAL_OPTIONS.some((name) => given(options, name));
// --children is optional, but given bare it names no file.
const hasValidChildren = (options) => options.children === undefined || given(options, "children");

// The local flags come all or none, so with none given there is nothing local to check.
function isValid(options) {
  return hasValidOrigin(options) && hasValidChildren(options) && (!hasAnyLocal(options) || hasValidLocal(options));
}

function optionsOf(argv) {
  // parseArgs returns null for a bare word, and the empty set of flags that stands in for it fails every check.
  const options = parseArgs(argv) ?? {};
  if (!isValid(options)) {
    throw new Error("every option is required, the local ones all or none; counts are counts and dates dates");
  }
  return { options, hasLocal: hasAnyLocal(options) };
}

function workTip({ options, hasLocal }) {
  const origin = { tip: options.tip, tipDate: options["tip-date"], ahead: Number(options.ahead) };
  if (!hasLocal) {
    return origin;
  }
  const [tip, tipDate, ahead] = [options["local-tip"], options["local-tip-date"], Number(options["local-ahead"])];
  return pickTip(origin, { tip, tipDate, ahead, unpushed: Number(options.unpushed), behind: Number(options.behind) });
}

export { optionsOf, USAGE, workTip };
