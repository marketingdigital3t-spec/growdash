import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/sync-rd-crm/index.ts", import.meta.url)),
  "utf8",
);

describe("GRO-RD-003 — delete do webhook RD só confirma persistência", () => {
  it("captura o resultado do delete, verifica erro e exige retorno afetado", () => {
    const branchStart = source.indexOf('if (eventName === "crm_deal_deleted")');
    const deleteStart = source.indexOf('.from("rd_deals")', branchStart);
    const deleteEnd = source.indexOf("    const pipeline", branchStart);
    const deleteBlock = source.slice(deleteStart, deleteEnd);
    const branch = source.slice(branchStart, deleteEnd);

    expect(deleteStart).toBeGreaterThanOrEqual(0);

    expect(branchStart).toBeGreaterThanOrEqual(0);
    expect(branch).toMatch(/const\s+\{\s*data:\s*deletedDeals,\s*error:\s*deleteError\s*\}\s*=\s*await admin\.from\("rd_deals"\)/s);
    expect(deleteBlock).toMatch(/\.select\("id"\)/);
    expect(branch).toMatch(/if\s*\(deleteError\)\s+throw deleteError/);
    expect(branch).toMatch(/if\s*\(!deletedDeals\?\.length\)/);
    expect(branch).toMatch(/markRDWebhookEvent\(eventAdmin, eventRowId, "failed", message\)/);
    expect(branch).toMatch(/status:\s*"pending"/);
    expect(branch).toMatch(/return json\([^;]+,\s*202\)/s);
  });
});
