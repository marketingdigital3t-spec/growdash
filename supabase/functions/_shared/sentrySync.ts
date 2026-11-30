type SentryContext = {
  syncRunId?: string | null;
  provider: string;
  status: string;
  errorCode?: string | null;
  errorMessage?: string | null;
  triggerSource?: string | null;
  scopeKey?: string | null;
  codeVersion?: string | null;
  durationMs?: number | null;
  retryCount?: number | null;
  recordsRead?: number | null;
  recordsUpserted?: number | null;
};

const SENSITIVE_FIELD = /^(?:authorization|cookie|set-cookie|access[_-]?token|refresh[_-]?token|api[_-]?key|client[_-]?secret|code|state|signed_request|token|key|secret|password)$/i;

function redactSentryString(value: string) {
  return value
    .replace(/https?:\/\/[^\s]+/gi, (match) => {
      try {
        const url = new URL(match);
        if (url.username) url.username = "redacteduser";
        if (url.password) url.password = "redactedpassword";
        for (const key of [...url.searchParams.keys()]) {
          if (SENSITIVE_FIELD.test(key)) url.searchParams.set(key, "[REDACTED]");
        }
        if (url.hash) {
          const fragment = new URLSearchParams(url.hash.slice(1));
          for (const key of [...fragment.keys()]) {
            if (SENSITIVE_FIELD.test(key)) fragment.set(key, "[REDACTED]");
          }
          url.hash = fragment.toString();
        }
        return url.toString();
      } catch {
        return match;
      }
    })
    .replace(/(?:authorization)\s*:\s*[^,;\n]+/gi, "Authorization: [REDACTED]")
    .replace(/(?:set-cookie|cookie)\s*:\s*[^\n]+/gi, (match) => `${match.slice(0, match.indexOf(":") + 1)} [REDACTED]`)
    .replace(/([?&](?:access[_-]?token|refresh[_-]?token|api[_-]?key|client[_-]?secret|code|state|signed_request|token|key|secret)=)[^&\s#]+/gi, "$1[REDACTED]")
    .replace(/(\b(?:access[_-]?token|refresh[_-]?token|api[_-]?key|client[_-]?secret|signed_request|code|state|token|key|secret|password)\s*[=:]\s*)[^\s,;&]+/gi, "$1[REDACTED]")
    .replace(/\bBearer\s+[^\s]+/gi, "Bearer [REDACTED]")
    .replace(/(?<![/:])(?<![\w])([\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/g, "[REDACTED_EMAIL]");
}

function redactSentryValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "string") return redactSentryString(value);
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[REDACTED]";
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => redactSentryValue(item, seen));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    SENSITIVE_FIELD.test(key) ? "[REDACTED]" : redactSentryValue(item, seen),
  ]));
}

export function sanitizeSentryErrorMessage(value: unknown, maxLength = 1_000) {
  const source = value instanceof Error ? value.message : value;
  const redacted = typeof source === "string" ? redactSentryString(source) : redactSentryValue(source);
  const serialized = typeof redacted === "string" ? redacted : JSON.stringify(redacted) ?? "";
  return serialized.slice(0, Math.max(100, maxLength));
}

export function parseSentryDsn(value: string) {
  try {
    const url = new URL(value);
    const projectId = url.pathname.replace(/^\/+/, "").split("/")[0];
    if (url.protocol !== "https:" || !url.username || !projectId) return null;
    return {
      publicKey: decodeURIComponent(url.username),
      projectId,
      endpoint: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

function eventId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Sends only structured metadata; a Sentry outage never changes sync state. */
export async function captureSyncSentryEvent(context: SentryContext): Promise<void> {
  const dsn = parseSentryDsn(Deno.env.get("SENTRY_DSN") || "");
  if (!dsn) return;
  const event = {
    event_id: eventId(),
    timestamp: Date.now() / 1000,
    platform: "other",
    level: ["failed", "blocked"].includes(context.status) ? "error" : "warning",
    message: `Growdash sync ${context.status}`,
    release: context.codeVersion || Deno.env.get("SENTRY_RELEASE") || Deno.env.get("GIT_SHA") || undefined,
    environment: Deno.env.get("SENTRY_ENVIRONMENT") || "production",
    tags: {
      sync_run_id: context.syncRunId || "unknown",
      provider: context.provider,
      status: context.status,
      error_code: context.errorCode || "none",
      trigger_source: context.triggerSource || "unknown",
      scope_key: context.scopeKey || "unknown",
    },
    extra: {
      duration_ms: context.durationMs ?? null,
      retry_count: context.retryCount ?? 0,
      records_read: context.recordsRead ?? 0,
      records_upserted: context.recordsUpserted ?? 0,
      error_message: context.errorMessage ? sanitizeSentryErrorMessage(context.errorMessage) : null,
      error_message_present: Boolean(context.errorMessage),
    },
  };
  const header = {
    event_id: event.event_id,
    sent_at: new Date().toISOString(),
    sdk: { name: "growdash-sync", version: "sync-v1" },
  };
  const body = `${JSON.stringify(header)}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}\n`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 800);
  try {
    const response = await fetch(`${dsn.endpoint}?sentry_version=7&sentry_key=${encodeURIComponent(dsn.publicKey)}&sentry_client=growdash-sync`, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope" },
      body,
      signal: controller.signal,
    });
    if (!response.ok) return;
  } catch {
    // Observability is non-blocking by contract.
  } finally {
    clearTimeout(timeout);
  }
}
