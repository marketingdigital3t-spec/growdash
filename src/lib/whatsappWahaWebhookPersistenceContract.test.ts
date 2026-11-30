import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  "supabase/functions/whatsapp-waha-webhook/index.ts",
  "utf8",
);

describe("GRO-WHATSAPP-001 — o webhook só confirma efeitos persistidos", () => {
  it("verifica a persistência das follow-ups antes de continuar", () => {
    expect(source).toMatch(
      /const\s+\{\s*error:\s*followupError\s*\}\s*=\s*await scheduleWhatsAppFollowups\(/,
    );
    expect(source).toMatch(/if\s*\(followupError\)[\s\S]*?return json\([\s\S]*?,\s*503\)/);
  });

  it("transforma falha de downstream em resposta retryable e evento não processado", () => {
    const downstreamStart = source.indexOf("for (const automation of");
    const acknowledgeStart = source.indexOf(
      'admin.from("whatsapp_webhook_events").update({ status: "processed"',
    );
    const downstreamBlock = source.slice(downstreamStart, acknowledgeStart);

    expect(downstreamStart).toBeGreaterThanOrEqual(0);
    expect(acknowledgeStart).toBeGreaterThan(downstreamStart);
    expect(downstreamBlock).toMatch(/if\s*\(!response\.ok\)/);
    expect(downstreamBlock).toMatch(/status:\s*"failed"/);
    expect(downstreamBlock).toMatch(/return json\([\s\S]*?,\s*503\)/);
  });

  it("verifica todos os writes críticos antes de devolver sucesso", () => {
    const completionStart = source.indexOf(
      'const { error: numberUpdateError } = await admin.from("whatsapp_numbers")',
    );
    const successStart = source.lastIndexOf("return json({ received: true, conversation_id");
    const completionBlock = source.slice(completionStart, successStart);

    expect(completionStart).toBeGreaterThanOrEqual(0);
    expect(completionBlock).toMatch(
      /const\s+\{\s*error:\s*numberUpdateError\s*\}\s*=\s*await admin\.from\("whatsapp_numbers"\)/,
    );
    expect(completionBlock).toMatch(/if\s*\(numberUpdateError\)[\s\S]*?status:\s*"failed"[\s\S]*?return json\([\s\S]*?,\s*503\)/);
    expect(completionBlock.indexOf("numberUpdateError")).toBeLessThan(
      completionBlock.indexOf('status: "processed"'),
    );
    expect(completionBlock).toMatch(/if\s*\(eventProcessedError\)[\s\S]*?return json\([\s\S]*?,\s*503\)/);
  });
});
