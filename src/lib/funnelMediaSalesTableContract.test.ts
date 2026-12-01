import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { attributionDecisionLabel, resolveUtmAttribution } from "./utmSalesAttribution";

const componentSource = readFileSync(
  resolve(process.cwd(), "src/components/funnel-analysis/FunnelSalesAttribution.tsx"),
  "utf8",
);
const tableSource = readFileSync(
  resolve(process.cwd(), "src/components/funnel-analysis/FunnelMediaSalesTable.tsx"),
  "utf8",
);

describe("contrato da tabela unificada de mídia e vendas", () => {
  it("usa as colunas UTM e consome resolveUtmAttribution", () => {
    // A tabela unificada vive em FunnelMediaSalesTable; o componente pai
    // apenas monta os dados e a renderiza.
    expect(tableSource).toContain("resolveUtmAttribution(");
    expect(tableSource).toContain("attributionDecisionLabel(");
    expect(componentSource).toContain("FunnelMediaSalesTable");
    for (const column of ["Campanha", "Conjunto", "Anúncio", "Leads", "Vendas", "Receita", "Ticket", "% rastreada", "Decisão"]) {
      expect(tableSource).toContain(column);
    }
  });

  it("inclui vendas confirmadas cujo vínculo RD não foi carregado", () => {
    expect(tableSource).toContain('(!item.rd_deal_id || !dealIds.has(item.rd_deal_id))');
    expect(tableSource).toContain('status === "confirmed"');
  });

  it("preserva os UTMs originais e o rótulo de decisão", () => {
    const resolved = resolveUtmAttribution({
      utm_campaign: "[GTM] 25/11 | LEAD | C",
      utm_term: "Conjunto prospecting",
      utm_medium: "Vídeo depoimento",
    });

    expect(resolved.utmCampaign).toBe("[GTM] 25/11 | LEAD | C");
    expect(resolved.utmTerm).toBe("Conjunto prospecting");
    expect(resolved.utmMedium).toBe("Vídeo depoimento");
    expect(attributionDecisionLabel(resolved.reason)).toBe("UTM sem correspondência");
  });
});
