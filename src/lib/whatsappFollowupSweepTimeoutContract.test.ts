import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("supabase/functions/whatsapp-followup-sweep/index.ts", "utf8");

describe("GRO-JOBS-004 — timeout de follow-up fica incerto", () => {
  it("não registra como failed um envio cuja resposta pode ter expirado", () => {
    const catchStart = source.lastIndexOf("} catch (error) {");
    const catchEnd = source.indexOf("\n    }", catchStart);
    const catchBlock = source.slice(catchStart, catchEnd);

    expect(catchStart).toBeGreaterThanOrEqual(0);
    expect(catchEnd).toBeGreaterThan(catchStart);
    expect(catchBlock).not.toMatch(/status:\s*["']failed["']/);
    expect(catchBlock).toMatch(/whatsapp_followups[\s\S]*?\.update/);
    expect(catchBlock).toMatch(/UNCERTAIN|uncertain/i);
    expect(catchBlock).toMatch(/error_message/);
  });

  it("preserva a incerteza devolvida pelo agente sem convertê-la em falha definitiva", () => {
    const responseStart = source.indexOf("if (response.ok");
    const failureStart = source.indexOf("} else {", responseStart);
    const responseBlock = source.slice(responseStart, failureStart);

    expect(responseStart).toBeGreaterThanOrEqual(0);
    expect(failureStart).toBeGreaterThan(responseStart);
    expect(responseBlock).toMatch(/payload\?\.status\s*===\s*["']uncertain["']/);
    expect(responseBlock).toMatch(/error_message:\s*`\[UNCERTAIN\]/);
    expect(responseBlock).not.toMatch(/status:\s*["']failed["']/);
  });
});
