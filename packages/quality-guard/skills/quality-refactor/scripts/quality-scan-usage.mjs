import { ALL_RULES } from "./lib/config.mjs";

export const USAGE = `quality-scan [paths...] [options]

  Inside a git repository, a folder walk skips the untracked files git
  ignores, as a fresh checkout lacks them. A path named here is scanned
  even when git ignores it.

  --format=text|json|units   text (default), raw violations, or per-file
                             work units
  --rules=a,b,c              only run these rules (default: all)
  --exclude=<fragment>       skip paths whose "/" + relative path contains
                             this fragment (repeatable)
  --test-path=<fragment>     treat paths containing this fragment as test code
                             (repeatable)
  --registered-attribute=<Name>
                             a C# attribute whose classes something builds by
                             reflection, so they are never dead exports
                             (repeatable; GlobalClass is built in)
  --root=<dir>               anchor for relative paths (default: cwd)
  --settings-root=<dir>      read .quality-guard.json and the line-width configs
                             (Biome, .editorconfig, ruff) from this folder
                             instead of <root>; the gate and review-pr pass
                             the merge base's export, so a pull request cannot
                             change the limits that judge it
  --layers-root=<dir>        read the proposed packageLayers from this folder
                             (default: <root>). <settings-root> decides every
                             dependency whose two packages it places, and this
                             file decides the rest, so a pull request can place
                             a package it adds
  --no-config                ignore .quality-guard.json (in <settings-root>
                             when given, else <root>)
  --top=N                    text mode: show N worst files (default 15)

Rules: ${ALL_RULES.join(", ")}`;
