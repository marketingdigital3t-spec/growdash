import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeSyncScope } from "../../supabase/functions/_shared/syncExecution.ts";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261130120000_harden_sync_execution_scope.sql", import.meta.url),
  "utf8",
);

describe("sync execution scope contract", () => {
  it("persists only allowlisted fields and removes sensitive scope data", () => {
    const normalized = normalizeSyncScope({
      ad_account_ids: ["act_123", "  act_456  "],
      campaign_ids: ["cmp_1"],
      start_date: "2026-10-01",
      end_date: "2026-10-31",
      timezone: "America/Sao_Paulo",
      authorization: "Bearer [REDACTED]",
      cookie: "session=[REDACTED]",
      query: "?access_token=[REDACTED]&code=[REDACTED]",
      nested_payload: { token: "[REDACTED]", value: "must not persist" },
    });

    expect(normalized).toEqual({
      ad_account_ids: ["act_123", "act_456"],
      campaign_ids: ["cmp_1"],
      start_date: "2026-10-01",
      end_date: "2026-10-31",
      timezone: "America/Sao_Paulo",
    });
    expect(JSON.stringify(normalized)).not.toMatch(/authorization|cookie|access_token|code|token|nested_payload/i);
  });

  it("rejects sensitive keys nested inside objects and arrays at the database boundary", () => {
    expect(migration).toContain("WITH RECURSIVE nodes(value) AS");
    expect(migration).toContain("jsonb_array_elements");
    expect(migration).toContain("lower(trim(object_key.key))");
    expect(migration).toContain("sync_execution_runs_scope_object_check");
  });

  it("bounds scope values and ignores unknown keys", () => {
    const normalized = normalizeSyncScope({
      event_count: 42,
      event_types: ["leadgen", "messaging"],
      sync_mode: "recent_window",
      unknown: "discarded",
      oversized: "x".repeat(20_000),
      campaign_ids: Array.from({ length: 200 }, (_, index) => `cmp_${index}`),
    });

    expect(normalized).toEqual({
      event_count: 42,
      event_types: ["leadgen", "messaging"],
      sync_mode: "recent_window",
      campaign_ids: expect.arrayContaining(["cmp_0", "cmp_99"]),
    });
    expect(normalized.campaign_ids).toHaveLength(100);
    expect(normalized.campaign_ids[99]).toBe("cmp_99");
    expect(normalized).not.toHaveProperty("unknown");
    expect(normalized).not.toHaveProperty("oversized");
  });
});
