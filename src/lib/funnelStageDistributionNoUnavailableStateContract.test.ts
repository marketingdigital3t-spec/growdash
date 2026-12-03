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

  it("usa travessão quando não há snapshot", () => {
    expect(source).toContain("{unavailable ? (");
    expect(source).toContain("<span>—</span>");
    expect(source).not.toContain("Não há dados disponíveis ainda");
  });
});
