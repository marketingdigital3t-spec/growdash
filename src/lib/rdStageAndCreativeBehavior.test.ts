import { describe, expect, it } from "vitest";
import type { RDDealLite } from "@/hooks/useRDDealsForPeriod";
import { classifyLead } from "@/hooks/useRDDealsForPeriod";
import { extractCreativeTokenFromMedium } from "./creativeTokenFromUtmMedium";

const deal = (overrides: Partial<RDDealLite> = {}): RDDealLite => ({
  id: "row-1",
  rd_deal_id: "deal-1",
  ad_account_id: "account-1",
  rd_funnel_id: "funnel-1",
  rd_stage_id: "stage-1",
  rd_stage_name: "Lead Novo",
  rd_stage_order: 1,
  stage_bucket: "lead",
  win: false,
  lost_reason: null,
  amount_total: 0,
  utm_source: "meta",
  utm_medium: null,
  utm_campaign: "Campanha",
  utm_content: null,
  utm_term: null,
  contact_name: null,
  contact_email: null,
  lead_state: null,
  lead_city: null,
  lead_created_at: "2026-11-01T12:00:00Z",
  stage_updated_at: null,
  closed_at: null,
  rd_product_name: null,
  deal_owner_name: null,
  first_touch_utm_campaign: null,
  last_touch_utm_campaign: null,
  rd_campaign_name: null,
  ...overrides,
});

describe("comportamentos de atribuição RD", () => {
  it("classifica Venda Realizada pelo nome canônico mesmo com stage_bucket divergente", () => {
    expect(classifyLead(deal({
      rd_stage_name: "Venda Realizada",
      stage_bucket: "lead",
      win: false,
    }))).toBe("won");
  });

  it("resolve o criativo AD## a partir de utm_medium quando não há utm_content", () => {
    const row = deal({ utm_content: null, utm_medium: "meta / AD12_REELS_2026 / placement" });
    expect(extractCreativeTokenFromMedium(row.utm_medium)).toBe("AD12_REELS_2026");
  });
});
