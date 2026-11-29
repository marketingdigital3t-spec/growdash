import { describe, expect, it } from "vitest";
import { isRDOpportunityProfileDeal } from "./rdDealStage";

describe("classificação canônica de estágio RD para perfil", () => {
  it("inclui cliente ganho no conjunto de compradores", () => {
    expect(isRDOpportunityProfileDeal({ stage_bucket: "client", win: true, rd_stage_name: "Venda Realizada" })).toBe(true);
  });

  it("inclui oportunidade pelo nome canônico da etapa", () => {
    expect(isRDOpportunityProfileDeal({ stage_bucket: "sql", win: false, rd_stage_name: "Oportunidade" })).toBe(true);
  });
});
