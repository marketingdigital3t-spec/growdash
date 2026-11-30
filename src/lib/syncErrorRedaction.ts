const SENSITIVE_QUERY = /([?&](?:access_token|refresh_token|token|api_key|key|secret)=)[^&\s]+/gi;
const SENSITIVE_ASSIGNMENT = /((?:access[_-]?token|refresh[_-]?token|api[_-]?key|token|secret|password)\s*[=:]\s*)(["']?)[^\s,;&}"']+\2/gi;
const SENSITIVE_JSON = /(["'](?:access[_-]?token|refresh[_-]?token|api[_-]?key|token|secret|password)["']\s*:\s*)(["'])[^"']*\2/gi;

export function redactSyncErrorMessage(value: unknown, maxLength = 2_000): string {
  const raw = String(value instanceof Error ? value.message : value ?? "");
  const redacted = raw
    .replace(/(Authorization\s*:\s*Bearer\s+)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/(Cookie\s*:\s*)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(SENSITIVE_QUERY, "$1[REDACTED]")
    .replace(SENSITIVE_JSON, "$1\"[REDACTED]\"")
    .replace(SENSITIVE_ASSIGNMENT, "$1[REDACTED]");
  return redacted.slice(0, Math.max(100, maxLength));
}
