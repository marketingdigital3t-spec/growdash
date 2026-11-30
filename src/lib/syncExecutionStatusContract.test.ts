import { describe, expect, it } from "vitest";
import { aggregateSyncStatus } from "./syncExecutionStatus.ts";

describe("aggregateSyncStatus", () => {
  it("does not report success when there is no status evidence", () => {
    expect(aggregateSyncStatus([])).toBe("failed");
    expect(aggregateSyncStatus([null, undefined, ""])).toBe("failed");
  });

  it("does not report success for an unknown provider status", () => {
    expect(aggregateSyncStatus(["provider_pending"])).toBe("failed");
  });

  it("preserves an explicit failure over successful statuses", () => {
    expect(aggregateSyncStatus(["success", "failed"])).toBe("failed");
    expect(aggregateSyncStatus(["success", "partial"])).toBe("partial");
  });

  it("does not downgrade an unknown status to a partial or stale result", () => {
    expect(aggregateSyncStatus(["partial", "provider_pending"])).toBe("failed");
    expect(aggregateSyncStatus(["stale_snapshot", "provider_pending"])).toBe("failed");
  });

  it("recognizes the legacy stale snapshot alias when all statuses are known", () => {
    expect(aggregateSyncStatus(["success", "stale_snapshot"])).toBe("stale");
  });
});
