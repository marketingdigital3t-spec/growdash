import { describe, expect, it, vi } from "vitest";
import { fetchWithRetry } from "../../supabase/functions/_shared/aiSafety";

describe("fetchWithRetry deadline contract", () => {
  it("shares one monotonic deadline across attempts and caps the final backoff", async () => {
    let now = 0;
    const fetchImpl = vi.fn().mockResolvedValue(new Response("busy", { status: 503 }));
    const sleep = vi.fn(async (ms: number) => {
      now += ms;
    });

    await expect(fetchWithRetry("https://provider.test", {}, {
      fetchImpl,
      sleep,
      now: () => now,
      timeoutMs: 100,
      maxAttempts: 5,
      baseDelayMs: 60,
    })).rejects.toMatchObject({
      code: "AI_PROVIDER_DEADLINE_EXCEEDED",
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenNthCalledWith(1, 60);
    expect(sleep).toHaveBeenNthCalledWith(2, 40);
  });

  it("does not return a response that resolves after the shared deadline", async () => {
    let now = 0;
    const fetchImpl = vi.fn().mockImplementation(async () => {
      now = 101;
      return new Response("ok", { status: 200 });
    });

    await expect(fetchWithRetry("https://provider.test", {}, {
      fetchImpl,
      sleep: vi.fn().mockResolvedValue(undefined),
      now: () => now,
      timeoutMs: 100,
      maxAttempts: 1,
    })).rejects.toMatchObject({
      code: "AI_PROVIDER_DEADLINE_EXCEEDED",
    });
  });

  it("classifies a provider timeout separately from a network failure", async () => {
    const timeoutError = new DOMException("The operation was aborted", "AbortError");
    const timeoutFetch = vi.fn().mockRejectedValue(timeoutError);
    const timeoutSleep = vi.fn().mockResolvedValue(undefined);

    await expect(fetchWithRetry("https://provider.test", {}, {
      fetchImpl: timeoutFetch,
      sleep: timeoutSleep,
      timeoutMs: 100,
      maxAttempts: 1,
    })).rejects.toMatchObject({ code: "AI_PROVIDER_TIMEOUT" });

    const networkFetch = vi.fn().mockRejectedValue(new TypeError("network down"));
    await expect(fetchWithRetry("https://provider.test", {}, {
      fetchImpl: networkFetch,
      sleep: timeoutSleep,
      timeoutMs: 100,
      maxAttempts: 1,
    })).rejects.toMatchObject({ code: "AI_PROVIDER_NETWORK" });
  });
});
