import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  new URL("../../.github/workflows/loop-engineering.yml", import.meta.url),
  "utf8",
);
const script = readFileSync(
  new URL("../../scripts/wait-for-deployment.mjs", import.meta.url),
  "utf8",
);
const authSpec = readFileSync(
  new URL("../../tests/visual/auth-availability.spec.ts", import.meta.url),
  "utf8",
);

describe("gate de deploy — propagação antes do smoke", () => {
  it("espera a propagação do bundle antes de rodar o smoke de navegador", () => {
    // Sem essa espera, o smoke mede a janela de propagação do edge em vez do
    // código publicado: falha, reverte um deploy válido e acusa regressão
    // inexistente.
    const deployIndex = workflow.indexOf("Deploy Cloudflare Pages canary");
    const waitIndex = workflow.indexOf("Wait for Cloudflare Pages propagation");
    const smokeIndex = workflow.indexOf("Smoke authenticated production browser");

    expect(deployIndex).toBeGreaterThan(-1);
    expect(waitIndex).toBeGreaterThan(deployIndex);
    expect(smokeIndex).toBeGreaterThan(waitIndex);
    expect(workflow).toContain("scripts/wait-for-deployment.mjs");
    expect(workflow).toContain("--expect-asset");
  });

  it("o script de propagação prova o bundle novo pelo hash do arquivo", () => {
    // O HTML referencia o bundle por hash no nome; é a única prova de que o
    // deploy propagou para o domínio de produção.
    expect(script).toContain("assets/");
    expect(script).toContain("--expect-asset");
    expect(script).toContain("no-cache");
    expect(script).toContain("process.exit(0)");
    expect(script).toContain("process.exit(2)");
  });

  it("o teste de login distingue ambiente de regressão de código", () => {
    // O shell não inicializar é condição de propagação, não defeito do
    // código publicado — a mensagem precisa dizer isso.
    expect(authSpec).toContain("__GROWDASH_BOOTED__");
    expect(authSpec).toContain("growdashBooted");
    expect(authSpec).toContain("propagação do deploy");
  });
});
