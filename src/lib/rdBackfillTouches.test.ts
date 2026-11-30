import { describe, expect, it } from "vitest";
import { buildTouchDeleteScope, matchCampaignId } from "../../supabase/functions/rd-backfill-touches/logic";

describe("RD backfill touch scope", () => {
  it("does not choose a campaign when partial matching is ambiguous", () => {
    expect(matchCampaignId([
      { id: "black", name: "Supreme Black" },
      { id: "blue", name: "Supreme Blue" },
    ], "Supreme")).toBeNull();
  });

  it("deletes touches only for the deal and ad account", () => {
    expect(buildTouchDeleteScope({ rdDealId: "deal-1", adAccountId: "account-1" }))
      .toEqual({ rd_deal_id: "deal-1", ad_account_id: "account-1" });
  });

  it("adds the RD connection to the delete scope when available", () => {
    expect(buildTouchDeleteScope({ rdDealId: "deal-1", adAccountId: "account-1", rdConnectionId: "connection-1" }))
      .toEqual({ rd_deal_id: "deal-1", ad_account_id: "account-1", rd_connection_id: "connection-1" });
  });
});
