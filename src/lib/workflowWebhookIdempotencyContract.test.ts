import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  "supabase/functions/workflow-webhook/index.ts",
  "utf8",
);

describe("GRO-WEBHOOK-005 — workflow webhook idempotency", () => {
  it("never falls back to a random UUID for webhook retries", () => {
    expect(source).not.toContain("crypto.randomUUID()");
  });

  it("derives missing provider identity from the bounded request body and webhook identity", () => {
    expect(source).toMatch(
      /const\s+payloadHash\s*=\s*await\s+sha256\(`\$\{hook\.workflow_id\}:\$\{token\}:\$\{rawBody\}`\)/,
    );
    expect(source).toMatch(
      /`webhook:\$\{hook\.workflow_id\}:\$\{token\}:\$\{payloadHash\}`/,
    );
  });

  it("keeps non-empty provider keys as the preferred identity when supplied", () => {
    expect(source).toMatch(
      /const\s+explicitIdempotencyKey\s*=\s*\[req\.headers\.get\("x-idempotency-key"\),\s*payload\?\.id,\s*payload\?\.leadgen_id\]/,
    );
    expect(source).toMatch(
      /\.find\(\(value\)\s*=>\s*\(typeof value === "string" \|\| typeof value === "number"\)\s*&&\s*String\(value\)\.trim\(\)\.length > 0\)/,
    );
    expect(source).toMatch(
      /explicitIdempotencyKey === undefined\s*\?\s*`webhook:/,
    );
  });

  it("normalizes accepted provider keys before forwarding them", () => {
    expect(source).toMatch(/String\(explicitIdempotencyKey\)\.trim\(\)/);
  });
});
