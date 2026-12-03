import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../components/funnel-analysis/FunnelGrowthBlock.tsx", import.meta.url), "utf8");

describe("contrato do bloco de growth do funil", () => {
  it("remove o card que soma Meta e RD", () => {
    expect(source).not.toContain("Leads totais (Meta + RD)");
  });

  it("exibe leads Meta, vendas e a razão Meta por venda", () => {
    expect(source).toContain("Leads Meta");
    expect(source).toContain("resultado.sales");
    expect(source).toContain("resultado.leadsPerSale");
    expect(source).toContain("leads por venda");
  });

  it("mostra travessão e alerta quando snapshot Meta não existe", () => {
    expect(source).toContain('"—"');
    expect(source).toContain("Sem snapshot de leads da Meta");
    expect(source).not.toContain("Não há dados disponíveis ainda");
  });

  it("remove o caveat que substituía Meta pelo RD", () => {
    expect(source).not.toContain("o total considera apenas o RD Station");
  });
});
