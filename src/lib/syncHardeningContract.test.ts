import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("sync hardening contracts", () => {
  it("authenticates the Meta cron path without direct secret equality", () => {
    const source = read("supabase/functions/sync-meta-insights/index.ts");
    expect(source).toContain('import { secretsMatch } from "../_shared/secretsMatch.ts";');
    expect(source).toContain("secretsMatch(bearer, supabaseServiceKey)");
    expect(source).not.toContain("bearer === supabaseServiceKey");
  });

  it("bounds every Gmail provider request", () => {
    const source = read("supabase/functions/google-gmail-send/index.ts");
    expect(source).toContain("import { fetchWithTimeout } from \"../../../src/lib/syncReliabilityPolicy.ts\";");
    expect(source).toContain("fetchWithTimeout(");
    expect(source).not.toMatch(/\bfetch\(\"https:\/\/gmail\.googleapis\.com/);
  });

  it("uses the publishable-key format in the environment example", () => {
    const source = read(".env.example");
    // O contrato original exigia o prefixo `sb_publishable_` no valor, mas o
    // guard de segurança do ambiente (`envExampleSecurity`) exige que os
    // exemplos fiquem vazios para que ninguém copie um valor com aparência
    // de credencial. O que precisa continuar garantido é que a variável do
    // front-end é a PUBLICÁVEL — nunca uma `sb_secret_`.
    expect(source).toMatch(/^VITE_SUPABASE_PUBLISHABLE_KEY=/m);
    expect(source).not.toMatch(/sb_secret_/);
    expect(source).not.toMatch(/^VITE_.*SECRET/m);
  });
});
