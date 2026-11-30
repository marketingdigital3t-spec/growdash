import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/daily-reconciliation/index.ts", import.meta.url)),
  "utf8",
);

const runJob = source.match(/async function runJob\([\s\S]*?\n}\n\nDeno\.serve/)?.[0] ?? "";

describe("GRO-JOBS-005 — daily-reconciliation confirma persistência terminal", () => {
  it("não declara sucesso ou erro terminal quando o update de job_runs falha", () => {
    expect(runJob).toMatch(/\.update\(\{[\s\S]*?status:\s*"success"[\s\S]*?\}\)[\s\S]*?\.select\("id"\)[\s\S]*?\.maybeSingle\(\)/);
    expect(runJob).toMatch(/if\s*\(successUpdateError\s*\|\|\s*!successUpdate\)[\s\S]*?return\s*\{[^}]*pending/);
    expect(runJob).toMatch(/\.update\(\{[\s\S]*?status:\s*"error"[\s\S]*?\}\)[\s\S]*?\.select\("id"\)[\s\S]*?\.maybeSingle\(\)/);
    expect(runJob).toMatch(/if\s*\(errorUpdateError\s*\|\|\s*!errorUpdate\)[\s\S]*?return\s*\{[^}]*pending/);
  });
});
