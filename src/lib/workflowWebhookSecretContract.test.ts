import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { secretsMatch } from "../../supabase/functions/_shared/secretsMatch";

const source = readFileSync(
  "supabase/functions/workflow-webhook/index.ts",
  "utf8",
);
const matcherSource = readFileSync(
  "supabase/functions/_shared/secretsMatch.ts",
  "utf8",
);

describe("GRO-EDGE-007 — workflow webhook secret comparison", () => {
  it("uses the shared constant-time secret matcher for the stored hash", () => {
    expect(source).toContain('import { secretsMatch } from "../_shared/secretsMatch.ts";');
    expect(source).toMatch(/secretsMatch\(await sha256\(supplied\), hook\.secret_hash\)/);
    expect(source).not.toMatch(/sha256\(supplied\)\s*!==\s*hook\.secret_hash/);
  });

  it("compares equal-length hashes after a differing prefix without short-circuiting", () => {
    expect(secretsMatch("a".repeat(64), "b" + "a".repeat(63))).toBe(false);
    expect(secretsMatch("a".repeat(64), "a".repeat(64))).toBe(true);
    expect(matcherSource).toMatch(/for \(let index = 0; index < a\.length; index \+= 1\)/);
    expect(matcherSource).toContain("difference |= a[index] ^ b[index]");
  });

  it("rejects missing, empty, and malformed-length values", () => {
    expect(secretsMatch(undefined, "a".repeat(64))).toBe(false);
    expect(secretsMatch("", "a".repeat(64))).toBe(false);
    expect(secretsMatch("a".repeat(63), "a".repeat(64))).toBe(false);
  });
});
