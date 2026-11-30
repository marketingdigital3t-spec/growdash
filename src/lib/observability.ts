/**
 * Observabilidade para Edge Functions críticas: correlation ID propagável,
 * logs estruturados e registro de alertas na tabela `alerts` do Supabase.
 */

/**
 * Gera um correlation ID para rastrear uma requisição através de múltiplas
 * Edge Functions e camadas do sistema. Formato: UUID v4.
 */
export function generateCorrelationId(): string {
  return crypto.randomUUID();
}

/**
 * Extrai o correlation ID dos headers da requisição, ou gera um novo se
 * ausente. Usado no ponto de entrada de cada Edge Function.
 */
export function extractCorrelationId(
  headers: Headers | Record<string, string | null | undefined>,
): string {
  let incoming: string | null | undefined;
  if (typeof (headers as Headers).get === "function") {
    incoming =
      (headers as Headers).get("x-correlation-id") ??
      (headers as Headers).get("X-Correlation-Id") ??
      (headers as Headers).get("x-request-id") ??
      (headers as Headers).get("X-Request-Id");
  } else {
    incoming =
      (headers as Record<string, string | null | undefined>)["x-correlation-id"] ??
      (headers as Record<string, string | null | undefined>)["X-Correlation-Id"] ??
      (headers as Record<string, string | null | undefined>)["x-request-id"] ??
      (headers as Record<string, string | null | undefined>)["X-Request-Id"];
  }
  if (typeof incoming === "string" && incoming.trim()) return incoming.trim();
  return generateCorrelationId();
}

/**
 * Adiciona headers de rastreamento a um fetch para propagar o correlation ID
 * entre Edge Functions.
 */
export function withCorrelationHeaders(
  headers: Record<string, string>,
  correlationId: string,
): Record<string, string> {
  return {
    ...headers,
    "x-correlation-id": correlationId,
    "x-request-id": correlationId,
  };
}

/**
 * Monta uma mensagem de log estruturada (JSON) para console das Edge Functions,
 * incluindo correlation ID para correlação entre logs.
 */
const SENSITIVE_KEY = /^(authorization|cookie|set-cookie|token|access[_-]?token|refresh[_-]?token|secret|password|passwd|api[_-]?key|client[_-]?secret|code|state|signed[_-]?request)$/i;
const SENSITIVE_QUERY = /^(authorization|cookie|set-cookie|token|access[_-]?token|refresh[_-]?token|secret|password|api[_-]?key|client[_-]?secret|code|state|signed[_-]?request)$/i;
const SENSITIVE_PAIR = /(["']?(?:authorization|cookie|set-cookie|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|api[_-]?key|client[_-]?secret|code|state|signed[_-]?request)["']?\s*[:=]\s*)(["']?)([^"'\s,;&}]+)\2/gi;
const URL_VALUE = /https?:\/\/[^\s"'<>]+/gi;

function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    for (const key of Array.from(url.searchParams.keys())) {
      if (SENSITIVE_QUERY.test(key)) url.searchParams.set(key, "[REDACTED]");
    }
    return url.toString();
  } catch {
    return value;
  }
}

function redactString(value: string): string {
  const output = value
    .replace(/(authorization\s*:\s*)Bearer\s+[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/Bearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(/(authorization\s*:\s*)\[REDACTED\]\s+[^\s,;]+/gi, "$1[REDACTED]")
    .replace(SENSITIVE_PAIR, "$1$2[REDACTED]$2");

  return output.replace(URL_VALUE, (url) => redactUrl(url));
}

function redactContext(value: unknown): unknown {
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map(redactContext);
  if (value && typeof value === "object") {
    const redacted: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      redacted[key] = SENSITIVE_KEY.test(key) ? "[REDACTED]" : redactContext(item);
    }
    return redacted;
  }
  return value;
}

export function structuredLog({
  level,
  message,
  correlationId,
  context,
}: {
  level: "info" | "warn" | "error";
  message: string;
  correlationId?: string | null;
  context?: Record<string, unknown>;
}) {
  const entry: Record<string, unknown> = {
    level,
    message,
    ts: new Date().toISOString(),
  };
  if (correlationId) entry.correlation_id = correlationId;
  if (context) entry.context = redactContext(context);
  console.log(JSON.stringify(entry));
}
