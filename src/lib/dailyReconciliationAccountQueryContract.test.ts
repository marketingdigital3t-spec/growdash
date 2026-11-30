import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/daily-reconciliation/index.ts", import.meta.url)),
  "utf8",
);

const retryJobStart = source.indexOf('runJob("meta-sync-retry"');
const retryJob = source.slice(retryJobStart, source.indexOf("\n  }));", retryJobStart));

describe("GRO-JOBS-003 — daily-reconciliation não descarta falha ao listar ad_accounts", () => {
  it("propaga especificamente o erro da consulta e não trata ausência de resultado como zero candidates", () => {
    expect(retryJob).toMatch(
      /const\s*\{\s*data:\s*accounts,\s*error:\s*accountsError\s*\}\s*=\s*await admin[\s\S]*?if\s*\(accountsError\)\s*throw\s+new\s+Error\(/,
    );
    expect(retryJob).toContain("candidates: accounts.length");
    expect(retryJob).not.toMatch(/candidates:\s*accounts\?\.length\s*\?\?\s*0/);
  });
});
