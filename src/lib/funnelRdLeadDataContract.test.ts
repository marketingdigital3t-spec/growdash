import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../components/funnel-analysis/FunnelSalesAttribution.tsx", import.meta.url),
  "utf8",
);
// A tabela unificada (com os dados individuais do RD) vive em
// FunnelMediaSalesTable; o componente pai monta os dados e a renderiza.
const table = readFileSync(
  new URL("../components/funnel-analysis/FunnelMediaSalesTable.tsx", import.meta.url),
  "utf8",
);

describe("FunnelSalesAttribution — dados individuais do RD", () => {
  it("associa cada venda ao negócio RD e consome os campos persistidos", () => {
    expect(source).toContain("dealById.get(sale.rd_deal_id)");
    expect(table).toContain("deal.contact_name");
    expect(table).toContain("deal.contact_phone");
    expect(table).toContain("deal.contact_email");
    expect(table).toContain("deal.amount_total");
    expect(table).toContain("deal.closed_at");
  });

  it("mantém telefone e e-mail dentro de detalhes expansíveis", () => {
    // Na tabela unificada os campos do negócio são mapeados para lead.name /
    // lead.phone / lead.email e renderizados dentro do <details>.
    expect(table).toContain("phone: deal.contact_phone");
    expect(table).toContain("email: deal.contact_email");
    expect(table).toMatch(/<details[\s\S]*?<summary[^>]*>[\s\S]*?Dados do lead[\s\S]*?<\/summary>[\s\S]*?lead\.phone[\s\S]*?lead\.email[\s\S]*?<\/details>/);
  });
});
