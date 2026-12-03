import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const pageSource = readFileSync(
  resolve(process.cwd(), "src/pages/FunnelAnalysis.tsx"),
  "utf8",
);
const salesAttributionSource = readFileSync(
  resolve(process.cwd(), "src/components/funnel-analysis/FunnelSalesAttribution.tsx"),
  "utf8",
);
const heatmapSource = readFileSync(
  resolve(process.cwd(), "src/components/funnel-analysis/FunnelConversionHeatmap.tsx"),
  "utf8",
);

const opportunityProfileImport = /import\s+\{\s*FunnelOpportunityProfile\s*\}\s+from\s+["'][^"']*FunnelOpportunityProfile["'];/;

describe("contrato de remoção do item 11 do funil", () => {
  it("não importa nem renderiza FunnelOpportunityProfile na página", () => {
    expect(pageSource).not.toMatch(opportunityProfileImport);
    expect(pageSource).not.toContain("<FunnelOpportunityProfile");
  });

  it("mantém calor no item 5 e vendas no item 6", () => {
    expect(salesAttributionSource).toContain("6. Vendas e oportunidades por campanha");
    expect(heatmapSource).toContain("5. Melhor combinação de dia e horário");
  });
});
