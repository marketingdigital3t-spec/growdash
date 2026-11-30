const SENSITIVE_KEY = /authorization|cookie|token|secret|password|passwd|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|session/i;
const SENSITIVE_QUERY = /^(access[_-]?token|refresh[_-]?token|token|code|secret|client[_-]?secret|clientSecret|api[_-]?key|apiKey|apikey|key|signature|session|cookie|password|passwd)$/i;

function redactUrl(value: string): string {
  const protocolRelative = value.startsWith("//");
  let url: URL;
  try {
    url = new URL(value, protocolRelative ? "http://redaction.invalid" : undefined);
  } catch {
    return value;
  }
  for (const key of Array.from(url.searchParams.keys())) {
    if (SENSITIVE_QUERY.test(key)) url.searchParams.set(key, "[REDACTED]");
  }
  if (protocolRelative) return `//${url.host}${url.pathname}${url.search}${url.hash}`;
  return url.toString();
}

function redactString(value: string): string {
  let output = value
    .replace(/(authorization\s*:\s*)Bearer\s+[^\s,;]+/gi, "$1Bearer [REDACTED]")
    .replace(/(cookie\s*:\s*)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+(?!\[REDACTED\])[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(/((?:cookie|session|password|passwd|secret|client[_-]?secret|clientSecret|token|access[_-]?token|accessToken|refresh[_-]?token|refreshToken|api[_-]?key|apiKey|key)\s*[:=]\s*)([^\s,;&]+)/gi, "$1[REDACTED]")
    .replace(/(["'](?:authorization|cookie|session|password|passwd|secret|client[_-]?secret|clientSecret|token|access[_-]?token|accessToken|refresh[_-]?token|refreshToken|api[_-]?key|apiKey|key)["']\s*:\s*)["'][^"']*["']/gi, "$1\"[REDACTED]\"");

  try {
    const parsed = JSON.parse(output) as unknown;
    if (parsed && typeof parsed === "object") return JSON.stringify(sanitizeOutput(parsed));
  } catch {
    // Continue with plain text and URL redaction.
  }

  return output
    .replace(/\b(?:client[_-]?secret|clientSecret|access[_-]?token|accessToken|refresh[_-]?token|refreshToken|token|secret|api[_-]?key|apiKey|apikey|key|signature)=([^&\s]+)/gi, (match) => {
      const separator = match.indexOf("=");
      return `${match.slice(0, separator)}=[REDACTED]`;
    })
    .replace(/(?:https?:)?\/\/[^\s"']+/gi, (match) => redactUrl(match));
}

export function sanitizeOutput<T>(value: T): T {
  if (typeof value === "string") return redactString(value) as T;
  if (Array.isArray(value)) return value.map((item) => sanitizeOutput(item)) as T;
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      result[key] = SENSITIVE_KEY.test(key) ? "[REDACTED]" : sanitizeOutput(item);
    }
    return result as T;
  }
  return value;
}
