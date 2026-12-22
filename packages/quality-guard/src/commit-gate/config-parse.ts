import {
  type PackageLayer,
  parsePackageLayers,
} from "#quality-guard-layer-declaration";
import { ConfigError } from "./config-error.js";
import { pathList, positiveInteger } from "./config-parse-paths.js";
import { keysOnly, parseHistory, record } from "./config-parse-support.js";

export { keysOnly, parseHistory, record } from "./config-parse-support.js";

export function parseGroups(value: unknown): Record<string, string[]> {
  if (value === undefined) return {};
  const groups = record(value, "pathGroups");
  const result: Record<string, string[]> = {};
  for (const [name, patterns] of Object.entries(groups)) {
    if (!name.trim())
      throw new ConfigError("pathGroups contains an empty group name");
    result[name] = pathList(patterns, `pathGroups.${name}`);
  }
  return result;
}

export function parseLayers(value: unknown): PackageLayer[] {
  try {
    return parsePackageLayers(value);
  } catch (error) {
    throw new ConfigError(
      error instanceof Error ? error.message : String(error),
    );
  }
}

export function parseScalar(
  value: unknown,
  fallback: number,
  location: string,
): number {
  return value === undefined ? fallback : positiveInteger(value, location);
}
export function parseStrings(
  value: unknown,
  fallback: string[],
  location: string,
): string[] {
  return value === undefined ? [...fallback] : pathList(value, location);
}

// Same rule as the scanner script's reader (lib/exclusion-config.mjs): a plain
// C# identifier, so "Service" or "ServiceAttribute", never "Godot.Service".
const ATTRIBUTE_NAME = /^[A-Za-z_]\w*$/;

export function parseAttributeNames(value: unknown): string[] {
  if (value === undefined) {
    return [];
  }
  if (
    !Array.isArray(value) ||
    value.some((item) => typeof item !== "string" || !ATTRIBUTE_NAME.test(item))
  ) {
    throw new ConfigError(
      "registeredAttributes must be an array of attribute names",
    );
  }
  return [...(value as string[])];
}
