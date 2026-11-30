import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/rd-resync-cron/index.ts", import.meta.url)),
  "utf8",
);

describe("GRO-JOBS-007 — rd-resync-cron retoma por cursor durável", () => {
  it("lê e ordena deterministicamente cada página do cursor salvo", () => {
    expect(source).toContain('.from("rd_sync_cursors")');
    expect(source).toContain('.order("rd_deal_id", { ascending: true })');
    expect(source).toContain("next_page");
    expect(source).toContain("(page - 1) * PAGE_SIZE");
  });

  it("avança o cursor somente após dispatch confirmado e usa CAS", () => {
    expect(source).toContain('.eq("next_page", page)');
    expect(source).toContain("if (!resp.ok) throw new Error");
    expect(source).toContain("next_page: page + 1");
    expect(source).toContain('.select("scope_key").maybeSingle()');
    expect(source).toContain("if (!advancedCursor) throw new Error");
    expect(source).toContain(".delete().eq(\"scope_key\", cursorKey)");
  });
});
