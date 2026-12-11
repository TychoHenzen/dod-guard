const AUTHORIZATION_SECRET = /\b(Authorization\s*:\s*(?:Bearer|Basic)\s+)[^\s"']+/gi;
const GITHUB_SECRET = /\b(gh[pousr]_)[A-Za-z0-9_]{8,}\b/g;
const QUERY_SECRET = /([?&](?:access_token|api[_-]?key|pat|sig|token)=)[^&#\s]+/gi;
const ENVIRONMENT_SECRET = /\b((?:GITHUB_TOKEN|GH_TOKEN)\s*=\s*)[^\s"']+/gi;

function redactString(value) {
  return value
    .replace(AUTHORIZATION_SECRET, "$1[REDACTED]")
    .replace(GITHUB_SECRET, "$1[REDACTED]")
    .replace(QUERY_SECRET, "$1[REDACTED]")
    .replace(ENVIRONMENT_SECRET, "$1[REDACTED]");
}

function redactSecrets(value) {
  if (typeof value === "string") {
    return redactString(value);
  }
  if (Array.isArray(value)) {
    return value.map(redactSecrets);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redactSecrets(item)]));
  }
  return value;
}

export { redactSecrets };
