import { describe, expect, it } from "vitest";
import {
  SYNC_EXECUTION_MAX_AGE_MS,
  META_AD_CATALOG_PAGE_SIZE,
  SYNC_LEAD_RUN_BUDGET_MS,
  SYNC_META_BALANCE_DEADLINE_MS,
  hasExceededSyncDeadline,
  classifyAbandonedExecution,
  fetchWithTimeout,
  buildLeadSyncWindow,
  leadSyncExecutionPolicy,
  isMetaApplicationRateLimitError,
  leadSyncCooldownMs,
  shouldThrottleLeadSync,
  selectRotatingRDSyncTargets,
  remainingSyncTimeoutMs,
} from "./syncReliabilityPolicy";

describe("sync reliability policy", () => {
  it("marks an abandoned run stale only when a valid snapshot exists", () => {
    expect(classifyAbandonedExecution("2026-10-26T15:00:00.000Z")).toEqual({
      status: "stale",
      errorCode: "PROVIDER_TIMEOUT",
    });
    expect(classifyAbandonedExecution(null)).toEqual({
      status: "failed",
      errorCode: "PROVIDER_TIMEOUT",
    });
    expect(SYNC_EXECUTION_MAX_AGE_MS).toBeGreaterThanOrEqual(5 * 60_000);
    expect(META_AD_CATALOG_PAGE_SIZE).toBeGreaterThanOrEqual(500);
    expect(SYNC_LEAD_RUN_BUDGET_MS).toBeLessThanOrEqual(120_000);
    expect(SYNC_META_BALANCE_DEADLINE_MS).toBeLessThanOrEqual(120_000);
    expect(hasExceededSyncDeadline(Date.now() - 1)).toBe(true);
    expect(hasExceededSyncDeadline(Date.now() + 60_000)).toBe(false);
  });

  it("aborts a provider request that exceeds its deadline", async () => {
    const result = await fetchWithTimeout(
      "https://provider.test/slow",
      {},
      5,
      async (_input, init) => await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }),
    ).catch((error) => error);

    expect(result).toBeInstanceOf(DOMException);
    expect(result.name).toBe("AbortError");
  });

  it("caps provider calls by the remaining sync deadline", () => {
    expect(remainingSyncTimeoutMs(Date.parse("2026-10-26T19:00:08.000Z"), 12_000, Date.parse("2026-10-26T19:00:00.000Z"))).toBe(8_000);
    expect(remainingSyncTimeoutMs(Date.parse("2026-10-26T18:59:59.000Z"), 12_000, Date.parse("2026-10-26T19:00:00.000Z"))).toBe(1);
  });

  it("keeps recent lead sync bounded and leaves subscriptions to the durable path", () => {
    expect(leadSyncExecutionPolicy(true)).toEqual({
      catalogMaxPages: 1,
      refreshSubscriptions: false,
      deliveryFields: "combined",
    });
    expect(leadSyncExecutionPolicy(false)).toEqual({
      catalogMaxPages: Number.POSITIVE_INFINITY,
      refreshSubscriptions: true,
      deliveryFields: "isolated",
    });
    expect(leadSyncExecutionPolicy(false, "five_minute_incremental")).toEqual({
      catalogMaxPages: 1,
      refreshSubscriptions: false,
      deliveryFields: "combined",
    });
  });

  it("uses the short watermark for incremental lead polling", () => {
    const start = new Date("2026-10-26T18:55:00.000Z");
    const end = new Date("2026-10-26T19:00:00.000Z");
    expect(buildLeadSyncWindow({
      mode: "incremental",
      start,
      end,
      startDate: "2026-10-26",
      endDate: "2026-10-26",
    })).toEqual({
      recentStartAt: start.toISOString(),
      recentEndAt: end.toISOString(),
    });
    expect(buildLeadSyncWindow({
      mode: "historical",
      start,
      end,
      startDate: "2026-10-26",
      endDate: "2026-10-26",
    })).toEqual({
      startDate: "2026-10-26",
      endDate: "2026-10-26",
    });
  });

  it("throttles automatic lead polling after a recent attempt", () => {
    const now = Date.parse("2026-10-26T19:00:00.000Z");
    expect(shouldThrottleLeadSync("2026-10-26T18:57:00.000Z", now)).toBe(true);
    expect(shouldThrottleLeadSync("2026-10-26T18:54:59.999Z", now)).toBe(false);
    expect(shouldThrottleLeadSync(null, now)).toBe(false);
  });

  it("backs off longer after Meta application quota errors", () => {
    expect(isMetaApplicationRateLimitError("(#4) Application request limit reached")).toBe(true);
    expect(isMetaApplicationRateLimitError("Unsupported get request")).toBe(false);
    expect(leadSyncCooldownMs("form f1: (#4) Application request limit reached")).toBe(15 * 60_000);
  });

  it("rotates one least-recently-attempted RD funnel per connection", () => {
    const targets = [
      { id: "a", rd_connection_id: "connection-1" },
      { id: "b", rd_connection_id: "connection-1" },
      { id: "c", rd_connection_id: "connection-2" },
      { id: "d", rd_connection_id: "connection-2" },
    ];
    const attempts = new Map([
      ["a", "2026-10-26T20:00:00.000Z"],
      ["b", "2026-10-26T19:00:00.000Z"],
      ["c", null],
      ["d", "2026-10-26T18:00:00.000Z"],
    ]);
    expect(selectRotatingRDSyncTargets(targets, attempts).map((target) => target.id)).toEqual(["b", "c"]);
  });
});
