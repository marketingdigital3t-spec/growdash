import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../components/funnel-analysis/FunnelSalesAttribution.tsx", import.meta.url),
  "utf8",
);

describe("FunnelSalesAttribution — dados individuais do RD", () => {
  it("associa cada venda ao negócio RD e consome os campos persistidos", () => {
    expect(source).toContain("dealById.get(sale.rd_deal_id)");
    expect(source).toContain("deal.contact_name");
    expect(source).toContain("deal.contact_phone");
    expect(source).toContain("deal.contact_email");
    expect(source).toContain("deal.amount_total");
    expect(source).toContain("deal.closed_at");
  });

  it("mantém telefone e e-mail dentro de detalhes expansíveis", () => {
    expect(source).toMatch(/<details[\s\S]*?<summary[^>]*>[\s\S]*?Dados do lead[\s\S]*?<\/summary>[\s\S]*?deal\.contact_phone[\s\S]*?deal\.contact_email[\s\S]*?<\/details>/);
  });
});
