import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { remainingSyncTimeoutMs } from "./syncReliabilityPolicy";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/rd-reconcile-metrics/index.ts", import.meta.url)),
  "utf8",
);

describe("GRO-EDGE-003 — reconciliação RD respeita deadline compartilhado", () => {
  it("limita cada chamada ao orçamento restante e abandona a paginação vencida", () => {
    expect(source).toContain("const deadlineAt");
    expect(source).toContain("remainingSyncTimeoutMs(deadlineAt");
    expect(source).toContain("if (Date.now() >= deadlineAt) return");
    expect(source).toContain(".abortSignal(abortSignal)");
    expect(source).toContain("remainingSyncTimeoutMs(deadlineAt, 30_000)");
    expect(source).toContain("authorizeCaller(req, abortController.signal)");
    expect(source).toContain(".abortSignal(abortSignal)");
    expect(source).toContain('insert(row).abortSignal(abortController.signal)');
  });

  it("nunca concede a uma chamada mais tempo que o deadline global", () => {
    expect(remainingSyncTimeoutMs(1_000, 30_000, 750)).toBe(250);
    expect(remainingSyncTimeoutMs(1_000, 30_000, 1_000)).toBe(1);
  });
});
