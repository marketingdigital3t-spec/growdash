import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { redactSyncErrorMessage } from "./syncErrorRedaction";

const syncExecutionSource = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/_shared/syncExecution.ts", import.meta.url)),
  "utf8",
);

describe("sync error redaction", () => {
  it("redacts credentials in plain text, URLs, and nested JSON-shaped messages", () => {
    const message = redactSyncErrorMessage(
      new Error(
        'Authorization: Bearer auth-secret Cookie: session-secret https://provider.test/path?access_token=url-secret&safe=1 {"nested":{"refresh_token":"refresh-secret","api_key":"api-secret"}}',
      ),
    );

    expect(message).toContain("Authorization: Bearer [REDACTED]");
    expect(message).toContain("Cookie: [REDACTED]");
    expect(message).toContain("access_token=[REDACTED]");
    expect(message).toContain('"refresh_token":"[REDACTED]"');
    expect(message).toContain('"api_key":"[REDACTED]"');
    for (const secret of ["auth-secret", "session-secret", "url-secret", "refresh-secret", "api-secret"]) {
      expect(message).not.toContain(secret);
    }
  });

  it("redige antes de persistir, logar e enviar ao Sentry", () => {
    // O helper existe, mas so importa se o caminho de producao o usa: sem
    // isto, o credencial continuaria indo para o banco, para o log e para
    // o Sentry.
    expect(syncExecutionSource).toContain(
      'import { redactSyncErrorMessage } from "../../../src/lib/syncErrorRedaction.ts";',
    );

    // Persistencia em sync_execution_runs.
    expect(syncExecutionSource).toContain(
      "error_message: outcome.error ? redactSyncErrorMessage(outcome.error, 2_000) : null",
    );
    // Log de falha ao finalizar a execucao.
    expect(syncExecutionSource).toContain(
      'console.error("sync_execution_finish_failed", { sync_run_id: syncRunId, error: redactSyncErrorMessage(error, 500) })',
    );
    // Log de falha ao iniciar a execucao.
    expect(syncExecutionSource).toContain(
      'console.error("sync_execution_start_failed", { provider: context.provider, scope_key: context.scopeKey, error: redactSyncErrorMessage(error, 500) })',
    );
    // Evento do Sentry.
    expect(syncExecutionSource).toContain(
      "errorMessage: outcome.error ? redactSyncErrorMessage(outcome.error) : null",
    );

    // Nenhum caminho de erro pode persistir ou enviar a mensagem crua.
    expect(syncExecutionSource).not.toContain("error_message: outcome.error ? String(outcome.error)");
    expect(syncExecutionSource).not.toContain("errorMessage: outcome.error ? String(outcome.error)");
    expect(syncExecutionSource).not.toMatch(/console\.error\([^)]*error:\s*String\(error\)/);
  });
});
