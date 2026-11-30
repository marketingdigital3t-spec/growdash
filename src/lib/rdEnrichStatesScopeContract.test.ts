import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../../supabase/functions/rd-enrich-states/index.ts", import.meta.url),
  "utf8",
);

describe("rd-enrich-states sales scope", () => {
  it("scopes every sales lead-state update to connection, deal, and user", () => {
    const updates = [...source.matchAll(/admin\.from\("sales"\)\.update\([\s\S]*?\.is\("lead_state", null\);/g)]
      .map((match) => match[0]);

    expect(updates).toHaveLength(3);
    for (const update of updates) {
      expect(update).toContain('.eq("rd_connection_id", d.rd_connection_id)');
      expect(update).toContain('.eq("rd_deal_id", d.rd_deal_id)');
      expect(update).toContain('.eq("user_id", userId)');
    }
  });
});
