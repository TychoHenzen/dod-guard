// File reading for handoff-proof.mjs and the commands beside it. Every problem the caller can
// fix is a UsageError, which the entry points report as exit 2.
import { existsSync, readFileSync } from "node:fs";
import { isPlainObject } from "../../../lib/handoff-values.mjs";
import { decodeText, NOT_UTF8, TextEncodingError } from "../../../lib/read-text.mjs";

class UsageError extends Error {}

// Windows PowerShell 5.1 `>` writes UTF-16 with a byte-order mark; the shared
// decoder reads that and a UTF-8 mark. A file it cannot decode, such as UTF-16
// without a mark or Latin-1, is refused by name rather than read as text full
// of NUL characters that report present records as missing.
function readText(file, option) {
  let bytes;
  try {
    bytes = readFileSync(file);
  } catch {
    throw new UsageError(`cannot read --${option} ${file}`);
  }
  try {
    return decodeText(bytes);
  } catch (error) {
    if (error instanceof TextEncodingError) {
      throw new UsageError(`--${option} ${file} ${NOT_UTF8}`);
    }
    throw error;
  }
}

function readChildren(file) {
  if (file === undefined) return [];
  let children;
  try {
    children = JSON.parse(readText(file, "children"));
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError("--children file is not valid JSON");
  }
  if (!Array.isArray(children)) throw new UsageError("--children file must hold a JSON array");
  return children;
}

// The saved response of the protection's required_status_checks endpoint. A body that names no checks is
// still an object, and the proof stops on it as a base branch that requires none.
function readProtection(file) {
  const text = readText(file, "protection-file");
  let protection;
  try {
    protection = JSON.parse(text);
  } catch (error) {
    throw new UsageError("--protection-file is not valid JSON", { cause: error });
  }
  if (!isPlainObject(protection)) {
    throw new UsageError("--protection-file must hold a JSON object");
  }
  return protection;
}

function readCommentsFile(file) {
  let comments;
  try {
    comments = JSON.parse(readText(file, "comments-file"));
  } catch (error) {
    throw error instanceof UsageError ? error : new UsageError("--comments-file is not valid JSON", { cause: error });
  }
  if (!Array.isArray(comments)) {
    throw new UsageError("--comments-file must hold a JSON array");
  }
  return comments.flat(1);
}

// A Godot checkout holds a project.godot at its root. Only --root names a checkout, so no --root is no Godot.
function isGodotCheckout(root) {
  return root !== undefined && existsSync(`${root}/project.godot`);
}

export { isGodotCheckout, readChildren, readCommentsFile, readProtection, readText, UsageError };
