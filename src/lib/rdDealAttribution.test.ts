import { describe, expect, it } from "vitest";
import { resolveRDDealAttribution } from "./rdDealAttribution";

describe("atribuição hierárquica do deal RD", () => {
  it("prioriza IDs persistidos sobre UTM divergente", () => {
    const result = resolveRDDealAttribution({
      meta_campaign_id: "camp-id",
      meta_adset_id: "set-id",
      meta_ad_id: "ad-id",
      utm_campaign: "camp-utm",
      utm_term: "set-utm",
      utm_content: "ad-utm",
    }, [{ campaign_id: "camp-id", adset_id: "set-id", ad_id: "ad-id", campaign_name: "Camp ID", adset_name: "Set ID", ad_name: "Ad ID" } as any]);
    expect(result).toMatchObject({ campaignId: "camp-id", adsetId: "set-id", adId: "ad-id", matchMethod: "id" });
  });
});
