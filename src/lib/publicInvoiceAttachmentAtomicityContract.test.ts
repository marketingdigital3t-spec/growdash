import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../pages/PublicInvoiceForm.tsx", import.meta.url), "utf8");

/**
 * Extrai o corpo de um bloco `catch (error) { ... }` percorrendo as chaves
 * e contando apenas as que abrem e fecham o bloco. O `try` interno tem o
 * proprio `catch {}`, entao casar por regex encerraria antes e leria um
 * trecho incompleto.
 */
function extractCatchBody(code: string): string {
  const start = code.indexOf("catch (error) {");
  if (start < 0) return "";
  const bodyStart = start + "catch (error) {".length;
  let depth = 1;
  for (let index = bodyStart; index < code.length; index += 1) {
    if (code[index] === "{") depth += 1;
    else if (code[index] === "}") {
      depth -= 1;
      if (depth === 0) return code.slice(bodyStart, index);
    }
  }
  return "";
}

describe("PublicInvoiceForm attachment atomicity", () => {
  it("removes an uploaded attachment when invoice submission fails", () => {
    const uploadStart = source.indexOf(".upload(attachmentPath");
    const rpcStart = source.indexOf('rpc("submit_public_finance_invoice_form"');
    const cleanupStart = source.indexOf(".remove([attachmentPath])");

    expect(uploadStart).toBeGreaterThan(-1);
    expect(rpcStart).toBeGreaterThan(uploadStart);
    expect(cleanupStart).toBeGreaterThan(rpcStart);

    const submissionBlock = source.slice(rpcStart, source.indexOf("onSuccess:", rpcStart));
    const failureHandler = extractCatchBody(submissionBlock);

    expect(failureHandler).toMatch(/if \(attachmentPath\)/);
    expect(failureHandler).toMatch(/remove\(\[attachmentPath\]\)/);
    expect(failureHandler).toMatch(/throw error;/);
    // A limpeza do anexo nao pode esconder a falha original: o erro do RPC
    // precisa ser propagado depois da tentativa de limpeza.
    expect(failureHandler.indexOf("remove([attachmentPath])")).toBeLessThan(
      failureHandler.indexOf("throw error;"),
    );
    expect(failureHandler).toMatch(/catch \{[\s\S]*cleanupFailed: true/);
  });
});
