import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveUtmAttribution } from "./utmSalesAttribution";

const component = readFileSync(
  new URL("../components/funnel-analysis/FunnelSalesAttribution.tsx", import.meta.url),
  "utf8",
);
const table = readFileSync(
  new URL("../components/funnel-analysis/FunnelMediaSalesTable.tsx", import.meta.url),
  "utf8",
);

describe("FunnelSalesAttribution reason and summary contract", () => {
  it("uses the attribution helper detail as the decision explanation", () => {
    // A resolucao por UTM e o rotulo de decisao vivem na tabela unificada.
    expect(table).toContain("resolveUtmAttribution(");
    expect(table).toContain("attributionDecisionLabel(attribution.reason)");
    expect(table).toContain("attribution.detail");
    expect(component).toContain("FunnelMediaSalesTable");

    expect(resolveUtmAttribution({}).detail).toBe("Sem UTM preenchido no RD para esta venda.");
    expect(resolveUtmAttribution({ utm_campaign: "Campanha livre" }).detail).toBe(
      "UTM preenchido no RD, mas sem correspondência na Meta.",
    );
  });

  it("shows the four summary metrics and tracked percentage in the block header", () => {
    for (const label of ["Investimento", "Leads", "Vendas", "Receita"]) {
      expect(component).toContain(label);
    }
    expect(component).toContain("Rastreamento");
    expect(component).toContain("trackingScore");
  });
});
