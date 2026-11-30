import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("supabase/functions/whatsapp-followup-sweep/index.ts", "utf8");

describe("GRO-WHATSAPP-005 — whatsapp-followup-sweep reconcilia pós-envio", () => {
  it("não confirma o follow-up enviado sem confirmar o update de persistência", () => {
    const successStart = source.indexOf("if (response.ok");
    const failureStart = source.indexOf("} else {", successStart);
    const successBlock = source.slice(successStart, failureStart);

    expect(successStart).toBeGreaterThanOrEqual(0);
    expect(failureStart).toBeGreaterThan(successStart);
    expect(successBlock).toMatch(/const\s+\{\s*data:\s*[^,]+,\s*error:\s*[^}]+\}\s*=\s*await[\s\S]*?whatsapp_followups[\s\S]*?\.update/);
    expect(successBlock).toMatch(/if\s*\([^)]*Error[^)]*\|\|[^)]*!/);
    expect(successBlock).toMatch(/uncertain|reconciliation/);
  });

  it("trata falha no claim e não a descarta silenciosamente", () => {
    const claimStart = source.indexOf("const claimed = await");
    const conversationStart = source.indexOf("const { data: conversation", claimStart);
    const claimBlock = source.slice(claimStart, conversationStart);

    expect(claimStart).toBeGreaterThanOrEqual(0);
    expect(claimBlock).toMatch(/claimed\.error/);
    expect(claimBlock).toMatch(/results\.push/);
  });
});
