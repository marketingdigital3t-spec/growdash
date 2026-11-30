import { readFileSync } from "node:fs";

describe("meta webhook pending-event replay", () => {
  const source = readFileSync("supabase/functions/meta-webhook/index.ts", "utf8");

  it("reads the existing event after a uniqueness conflict", () => {
    expect(source).toMatch(/if \(error && !\/duplicate\|unique\/i\.test\(error\.message\)\) throw error;/);
    expect(source).toContain('select("id,processed_at,attempts")');
    expect(source).toContain('.eq("provider_event_id", event.provider_event_id)');
    expect(source).toContain('.eq("event_type", event.event_type)');
    expect(source).toContain('.eq("attempts", Number(existing.data.attempts || 0))');
    expect(source).toContain('.is("processed_at", null)');
  });

  it("does not treat a persisted pending event as a terminal duplicate", () => {
    expect(source).toMatch(/processed_at/);
    expect(source).not.toContain("if (!data) continue;");
  });
});
