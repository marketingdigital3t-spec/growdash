import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { META_OAUTH_TOKEN_EXCHANGE_ERROR, metaOAuthTokenExchangeErrorMessage } from "./metaOauthCallbackErrors";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/meta-oauth-callback/index.ts", import.meta.url)),
  "utf8",
);

describe("meta-oauth-callback — erro da troca de token", () => {
  it("uses a fixed client message even when the provider error contains credentials", () => {
    const providerError = "invalid_grant token=secret-token&client_secret=secret-value";

    expect(metaOAuthTokenExchangeErrorMessage(providerError)).toBe(META_OAUTH_TOKEN_EXCHANGE_ERROR);
    expect(metaOAuthTokenExchangeErrorMessage(providerError)).not.toContain(providerError);
  });

  it("does not interpolate the provider error into the redirect", () => {
    expect(source).toContain("metaOAuthTokenExchangeErrorMessage(tokenResult?.error?.message)");
    expect(source).not.toMatch(/const detail = tokenResult\?\.error\?\.message/);
    expect(source).not.toMatch(/A Meta não aceitou a troca do código de autorização\.\$\{detail\}/);
  });
});
