import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = (relativePath: string) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");

const instagramCallback = source("../../supabase/functions/instagram-oauth-callback/index.ts");
const metaCallback = source("../../supabase/functions/meta-oauth-callback/index.ts");

describe("OAuth callbacks — exposição de erros", () => {
  it("não reflete mensagem bruta de exception no Instagram", () => {
    expect(instagramCallback).not.toMatch(/return page\("error", `Falha ao concluir a conexão: \$\{message\}`\)/);
    expect(instagramCallback).not.toMatch(/console\.error\("instagram-oauth-callback", error\)/);
    expect(instagramCallback).toMatch(/console\.error\("instagram-oauth-callback", error instanceof Error \? error\.name : "unknown"\)/);
  });

  it("não reflete mensagem bruta do fornecedor na resposta do Instagram", () => {
    expect(instagramCallback).not.toMatch(/return page\("error", instagramError\((short|profile),/);
  });

  it("não reflete mensagem bruta do fornecedor na resposta ou logs da Meta", () => {
    expect(metaCallback).not.toMatch(/resultPage\("error", `[^`]*\$\{[^}]*error/);
    expect(metaCallback).not.toMatch(/resultPage\("error", tokenInspection\.errorMessage/);
    expect(metaCallback).toContain("metaOAuthTokenExchangeErrorMessage");
    expect(metaCallback).not.toMatch(/console\.(?:warn|error)\([^\n]*,\s*(?:direct\.error|page\.error|error)\s*\)/);
    expect(metaCallback).toMatch(/console\.error\("meta-oauth-callback", error instanceof Error \? error\.name : "unknown"\)/);
  });

  it("inclui identificador de correlação sanitizado nas falhas OAuth", () => {
    expect(instagramCallback).toMatch(/correlation/i);
    expect(metaCallback).toMatch(/correlation/i);
    expect(instagramCallback).toMatch(/crypto\.randomUUID\(\)/);
    expect(metaCallback).toMatch(/crypto\.randomUUID\(\)/);
  });
});
