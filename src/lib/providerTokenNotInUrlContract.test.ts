import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// GRO-INTEGRACOES-002
//
// Tokens de acesso no caminho ou na query string são capturados por qualquer
// proxy, log, trace ou histórico de requisição que registre a linha de
// requisição. Isso contorna a intenção de manter a credencial apenas no
// back end.
//
// As leituras de API passam a enviar o token no header `Authorization`.
// A única exceção é a troca de token de longa duração do Instagram Graph API,
// cujo contrato do fornecedor exige `client_secret` e `access_token` como
// query parameters — não existe alternativa por header ou body.

const socialSyncSource = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/social-sync-instagram/index.ts", import.meta.url)),
  "utf8",
);
const instagramCallbackSource = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/instagram-oauth-callback/index.ts", import.meta.url)),
  "utf8",
);
const hubspotCallbackSource = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/hubspot-oauth-callback/index.ts", import.meta.url)),
  "utf8",
);

describe("GRO-INTEGRACOES-002 — o token do Instagram não viaja na URL das leituras", () => {
  it("social-sync-instagram monta a query sem access_token", () => {
    expect(socialSyncSource).not.toMatch(/searchParams\.set\(\s*"access_token"/);
  });

  it("social-sync-instagram remove o access_token da URL de paginação do fornecedor", () => {
    // O `paging.next` do Instagram já vem com o token na query. Ele precisa
    // ser removido antes do fetch, porque o token vai no header.
    expect(socialSyncSource).toContain('request.searchParams.delete("access_token")');
  });

  it("social-sync-instagram envia o token no header Authorization", () => {
    expect(socialSyncSource).toContain("Authorization: `Bearer ${token}`");
  });

  it("instagram-oauth-callback envia o token no header Authorization na leitura do perfil", () => {
    expect(instagramCallbackSource).toContain("Authorization: `Bearer ${token}`");
  });

  it("instagram-oauth-callback não usa access_token na query da leitura do perfil", () => {
    const profileHelper = instagramCallbackSource.slice(
      instagramCallbackSource.indexOf("async function fetchProfile"),
      instagramCallbackSource.indexOf("const page ="),
    );
    expect(profileHelper).not.toContain('searchParams.set("access_token"');
  });

  it("instagram-oauth-callback documenta a exceção de contrato do fornecedor", () => {
    // A troca de token de longa duração exige query parameters por
    // contrato da API. A exceção precisa estar documentada, não ser
    // silenciosa.
    expect(instagramCallbackSource).toContain("ig_exchange_token");
    expect(instagramCallbackSource).toMatch(/query parameters/i);
  });
});

describe("GRO-INTEGRACOES-002 — o token do HubSpot não viaja na URL", () => {
  it("não usa o endpoint que embute o token no path", () => {
    expect(hubspotCallbackSource).not.toMatch(/oauth\/v1\/access-tokens\//);
  });

  it("identifica a conta pelo header Authorization", () => {
    expect(hubspotCallbackSource).toContain("Authorization: `Bearer ${token.access_token}`");
    expect(hubspotCallbackSource).toContain("https://api.hubapi.com/integrations/v1/me");
  });
});
