import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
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

  it("o componente do item 11 saiu do projeto", () => {
    // O item 11 nunca foi renderizado pela página. Sem consumidor, o arquivo
    // era só peso morto com numeração conflitante.
    expect(
      existsSync(
        resolve(process.cwd(), "src/components/funnel-analysis/FunnelOpportunityProfile.tsx"),
      ),
    ).toBe(false);
  });

  it("os gráficos de dia e hora, também órfãos, saíram do projeto", () => {
    // Ambos carregavam numeração que colidia com os itens reais da aba:
    // "9. Dias que mais convertem" e "10. Melhor período do dia" duplicavam
    // o Insights e as Vendas por campanha.
    expect(
      existsSync(
        resolve(process.cwd(), "src/components/funnel-analysis/FunnelWeekdayChart.tsx"),
      ),
    ).toBe(false);
    expect(
      existsSync(
        resolve(process.cwd(), "src/components/funnel-analysis/FunnelHourChart.tsx"),
      ),
    ).toBe(false);
  });

  it("mantém calor no item 5 e vendas no item 6", () => {
    expect(salesAttributionSource).toContain("6. Vendas e oportunidades por campanha");
    expect(heatmapSource).toContain("5. Melhor combinação de dia e horário");
  });
});
