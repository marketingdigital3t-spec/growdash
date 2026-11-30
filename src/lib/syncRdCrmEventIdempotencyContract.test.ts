import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { stableStringify } from "./loopEngineeringContract.ts";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/sync-rd-crm/index.ts", import.meta.url)),
  "utf8",
);

describe("GRO-RD-004 — sync-rd-crm reclama eventos RD antes dos efeitos lentos", () => {
  it("persiste uma chave idempotente por conexão/evento/deal antes do delete ou sync", () => {
    const eventBranchStart = source.indexOf('const eventName = String(');
    const slowEffectStart = source.indexOf("fetchWithTimeout(", eventBranchStart);
    const eventHandling = source.slice(eventBranchStart, slowEffectStart);

    expect(eventBranchStart).toBeGreaterThanOrEqual(0);
    expect(slowEffectStart).toBeGreaterThan(eventBranchStart);
    expect(eventHandling).toMatch(/transaction_uuid|provider[_-]?event|event[_-]?id/i);
    expect(eventHandling).toMatch(/payloadSha256/);
    expect(eventHandling).toMatch(/eventIdentity\s*=\s*providerEventId\s*\|\|\s*`payload:/);
    expect(eventHandling).toMatch(/idempotency_key/);
    expect(eventHandling).toMatch(/sync_event_outbox/);
    expect(eventHandling).toMatch(/onConflict/);
    expect(eventHandling).toMatch(/status:\s*["'](processing|pending|received)["']/);
    expect(eventHandling).toMatch(/updated_at\s*<=|staleBefore/);
  });

  it("permite reprocessar claims falhas ou vencidas por update condicional", () => {
    expect(source).toMatch(/RD_WEBHOOK_LEASE_MS/);
    expect(source).toMatch(/status\.eq\.failed,and\(status\.eq\.processing,updated_at\.lte\./);
    expect(source).toMatch(/attempts:\s*Number\(existingEvent\.attempts\s*\|\|\s*0\)\s*\+\s*1/);
  });

  it("não marca o evento como concluído antes dos efeitos persistirem", () => {
    expect(source).toMatch(/status:\s*["']sent["']/);
    expect(source).toMatch(/status:\s*["']failed["']/);
    expect(source).toMatch(/processed_at|last_error/);
    expect(source).toMatch(/await markRDWebhookEvent\(eventAdmin, eventRowId, "sent"\)/);
  });

  it("calcula a identidade do payload de forma independente da ordem das chaves", () => {
    // O hash do payload é a identidade do evento quando o RD não envia ID.
    // Se a serialização depender da ordem de inserção das chaves, a mesma
    // reentrega com as chaves reordenadas vira um "evento novo" e o efeito
    // é executado duas vezes.
    expect(source).toMatch(/stableStringify\(payload\)/);
    expect(source).not.toMatch(/sha256\(JSON\.stringify\(payload\)\)/);
  });

  it("a serialização estável produz a mesma string para payloads equivalentes", () => {
    const a = { event: "crm_deal_updated", deal_id: 42, nested: { x: 1, y: 2 } };
    const b = { nested: { y: 2, x: 1 }, deal_id: 42, event: "crm_deal_updated" };
    expect(stableStringify(a)).toBe(stableStringify(b));
    // Payloads realmente diferentes continuam diferentes.
    expect(stableStringify(a)).not.toBe(stableStringify({ ...a, deal_id: 43 }));
  });
});
