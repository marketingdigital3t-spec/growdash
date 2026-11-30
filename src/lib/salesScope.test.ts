import { describe, expect, it } from "vitest";
import { resolveAuthorizedFunnelIds, resolveSalesScope } from "./salesScope";

describe("resolveAuthorizedFunnelIds", () => {
  it("autoriza funil RD-only pela conexão e rejeita funil sem vínculo", () => {
    const authorizedIds = resolveAuthorizedFunnelIds({
      funnels: [
        { id: "rd-only", ad_account_id: null, rd_connection_id: "connection-a" },
        { id: "unlinked", ad_account_id: null, rd_connection_id: null },
      ],
      connectionIds: new Set(["connection-a"]),
      workspaceAccountIds: new Set(),
    });

    expect(authorizedIds).toEqual(new Set(["rd-only"]));
  });
});

describe("resolveSalesScope", () => {
  it("exclui venda de outro workspace com o mesmo funil e sem conta", () => {
    const sales = [
      { id: "sale-a", workspace_id: "workspace-a", rd_funnel_id: "funnel-shared", ad_account_id: null },
      { id: "sale-b", workspace_id: "workspace-b", rd_funnel_id: "funnel-shared", ad_account_id: null },
    ];

    expect(resolveSalesScope({ workspaceId: "workspace-a", funnelIds: ["funnel-shared"], sales })).toEqual([sales[0]]);
  });

  it("mantém venda legada do workspace ativo com o funil autorizado", () => {
    const sales = [
      { id: "legacy-sale", workspace_id: "workspace-a", rd_funnel_id: "funnel-a", ad_account_id: null },
      { id: "other-sale", workspace_id: "workspace-b", rd_funnel_id: "funnel-a", ad_account_id: null },
    ];

    expect(resolveSalesScope({ workspaceId: "workspace-a", funnelIds: ["funnel-a"], sales })).toEqual([sales[0]]);
  });
});
