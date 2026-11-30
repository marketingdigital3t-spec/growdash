import { describe, expect, it } from "vitest";
import { scanBackendSources } from "../../scripts/loop-engineering.mjs";

describe("loop engineering backend scan", () => {
  it("blocks when source enumeration fails instead of reporting an empty scan", async () => {
    const findings = await scanBackendSources({
      enumerateFiles: async () => {
        throw new Error("git ls-files failed: Authorization: Bearer secret-value");
      },
      readSource: async () => "",
    });

    expect(findings).toEqual([
      expect.objectContaining({
        category: "runtime",
        severity: "high",
        releaseDecision: "blocked",
        evidence: expect.objectContaining({
          stderr: expect.stringContaining("Bearer [REDACTED]"),
        }),
      }),
    ]);
  });

  it("scans every enumerated source and preserves findings after one read failure", async () => {
    const findings = await scanBackendSources({
      enumerateFiles: async () => ["supabase/functions/unreadable/index.ts", "supabase/functions/readable/index.ts"],
      readSource: async (file) => {
        if (file.includes("unreadable")) throw new Error("permission denied: access_token=secret-value");
        return `Deno.serve(async () => {\n  const { data: rows } = await admin.from("leads");\n  return Response.json(rows || []);\n});`;
      },
    });

    expect(findings).toHaveLength(2);
    expect(findings[0]).toEqual(expect.objectContaining({ severity: "high", releaseDecision: "blocked" }));
    expect(findings[0].evidence.stderr).toContain("token=[REDACTED]");
    expect(findings[1]).toEqual(expect.objectContaining({ category: "data_availability", severity: "high", releaseDecision: "blocked" }));
  });

  it("blocks when an enumerated source cannot be read", async () => {
    const findings = await scanBackendSources({
      enumerateFiles: async () => ["supabase/functions/example/index.ts"],
      readSource: async () => {
        throw new Error("permission denied: access_token=secret-value");
      },
    });

    expect(findings).toEqual([
      expect.objectContaining({
        category: "runtime",
        severity: "high",
        releaseDecision: "blocked",
        evidence: expect.objectContaining({
          stderr: expect.stringContaining("token=[REDACTED]"),
        }),
      }),
    ]);
  });
});
