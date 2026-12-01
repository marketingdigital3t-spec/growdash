import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../components/funnel-analysis/FunnelStageDistribution.tsx", import.meta.url),
  "utf8",
);

describe("FunnelStageDistribution — contrato de ausência de dados", () => {
  it("não exibe 'Indisponível' como valor visível", () => {
    expect(source).not.toMatch(/\bIndisponível\b/);
  });

  it("usa a mensagem padrão quando não há snapshot", () => {
    expect(source).toContain("Não há dados disponíveis ainda");
    expect(source).toMatch(/unavailable\s*\?\s*\(/);
  });
});
