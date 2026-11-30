import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  "supabase/functions/whatsapp-webhook/index.ts",
  "utf8",
);

describe("GRO-WEBHOOK-003 — WhatsApp aguarda confirmação da automação", () => {
  it("trata resposta não-OK como falha retryable antes de confirmar o evento", () => {
    const downstreamStart = source.indexOf("for (const automation of matching)");
    const acknowledgeStart = source.indexOf(
      'admin.from("whatsapp_webhook_events").update({ status: "processed"',
    );
    const downstreamBlock = source.slice(downstreamStart, acknowledgeStart);

    expect(downstreamStart).toBeGreaterThanOrEqual(0);
    expect(acknowledgeStart).toBeGreaterThan(downstreamStart);
    expect(downstreamBlock).toMatch(/if\s*\(!response\.ok\)/);
    expect(downstreamBlock).toMatch(/status:\s*"failed"/);
    expect(downstreamBlock).toMatch(/processed_at:\s*null/);
    expect(downstreamBlock).toMatch(/return json\([\s\S]*?,\s*503\)/);
  });

  it("converte timeout da automação em falha persistida e resposta retryable", () => {
    const downstreamStart = source.indexOf("for (const automation of matching)");
    const acknowledgeStart = source.indexOf(
      'admin.from("whatsapp_webhook_events").update({ status: "processed"',
    );
    const downstreamBlock = source.slice(downstreamStart, acknowledgeStart);

    expect(downstreamBlock).toMatch(/try\s*\{/);
    expect(downstreamBlock).toMatch(/catch\s*\([^)]*\)/);
    expect(downstreamBlock).toMatch(/status:\s*"failed"/);
    expect(downstreamBlock).toMatch(/retryable:\s*true/);
  });

  it("mantém o evento retryable quando falta segredo para chamar automações", () => {
    const secretGuardStart = source.indexOf(
      "if (matching.length && internalSecret.length < 24)",
    );
    const dispatchStart = source.indexOf(
      "for (const automation of matching)",
      secretGuardStart,
    );
    const secretGuard = source.slice(secretGuardStart, dispatchStart);

    expect(secretGuardStart).toBeGreaterThanOrEqual(0);
    expect(dispatchStart).toBeGreaterThan(secretGuardStart);
    expect(secretGuard).toMatch(/status:\s*"failed"/);
    expect(secretGuard).toMatch(/processed_at:\s*null/);
    expect(secretGuard).toMatch(/retryable:\s*true/);
    expect(secretGuard).toMatch(/return json\([\s\S]*?,\s*503\)/);
    expect(secretGuard).not.toMatch(/continue/);
  });
});
