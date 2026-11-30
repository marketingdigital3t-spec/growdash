import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { remainingSyncTimeoutMs, SYNC_META_BALANCE_DEADLINE_MS } from "./syncReliabilityPolicy";

const source = readFileSync(new URL("../../supabase/functions/sync-meta-balance/index.ts", import.meta.url), "utf8");

describe("sync-meta-balance deadline contract", () => {
  it("uses one execution deadline and bounds each Meta request by its remaining budget", () => {
    expect(SYNC_META_BALANCE_DEADLINE_MS).toBeLessThanOrEqual(120_000);
    const deadlineAt = Date.parse("2026-10-26T19:00:08.000Z");
    expect(remainingSyncTimeoutMs(deadlineAt, 15_000, Date.parse("2026-10-26T19:00:00.000Z"))).toBe(8_000);
    expect(source).toMatch(/const deadlineAt = Date\.now\(\) \+ SYNC_META_BALANCE_DEADLINE_MS/);
    expect(source).toMatch(/remainingSyncTimeoutMs\(deadlineAt, 15_000\)/);
    expect(source).toMatch(/pending_account_ids: pendingAccountIds/);
    expect(source).toMatch(/processed,/);
  });

  it("marks accounts left behind by the deadline as retryable pending work", () => {
    expect(source).toMatch(/hasExceededSyncDeadline\(deadlineAt\)/);
    expect(source).toMatch(/connection_status: "unknown"/);
    expect(source).toMatch(/last_sync_error_code: SYNC_ERROR_CODES\.PROVIDER_TIMEOUT/);
    expect(source).toMatch(/retryable: deadlineExceeded/);
  });
});
