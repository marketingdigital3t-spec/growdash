import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { remainingSyncTimeoutMs } from "./syncReliabilityPolicy";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/daily-incremental-sync/index.ts", import.meta.url)),
  "utf8",
);

describe("GRO-JOBS-001 — daily-incremental-sync impede finalização por owner stale", () => {
  it("fecha a execução com CAS em status running", () => {
    expect(source).toContain('.eq("id", run.id)\n      .eq("status", "running")');
    expect(source).toMatch(/catch \(error\)[\s\S]*?\.eq\("id", run\.id\)[\s\S]*?\.eq\("status", "running"\)/);
  });

  it("mantém a guarda de concorrência sem inventar lease fora do schema", () => {
    expect(source).toContain('.eq("status", "running")');
    expect(source).toContain('.lt("started_at", new Date(Date.now() - 30 * 60_000).toISOString())');
    expect(source).not.toMatch(/lease_token|fencing_token|owner_token/);
  });
});

describe("GRO-JOBS-002 — daily-incremental-sync respeita deadline do ciclo", () => {
  it("cria um deadline único e limita chamadas ao orçamento restante", () => {
    expect(source).toContain("const deadlineAt");
    expect(source).toContain("remainingSyncTimeoutMs(deadlineAt");
    expect(source).toContain("deadlineAt");
    expect(source).toMatch(/callFunction\([\s\S]*deadlineAt/);
  });

  it("não inicia outro item depois do deadline e conserva estado pendente", () => {
    expect(source).toContain("Date.now() >= deadlineAt");
    expect(source).toContain("deferredMetaAccounts");
    expect(source).toContain("deferredRdTargets");
    expect(source).toContain("const status = allOk ? \"success\" : \"partial\"");
    expect(source).toContain("const totalDeferredMetaAccounts = metaAccountBatch.deferred.length + deferredMetaAccounts");
    expect(source).toContain("markDeferredMetaAccountCoverage(metaInsights, connectedAccountsTotal, metaAccountResults.length, totalDeferredMetaAccounts)");
    expect(source).toContain("conta(s) Meta adiadas para a próxima rodada.");
  });

  it("nunca concede a uma chamada mais tempo que o deadline global", () => {
    expect(remainingSyncTimeoutMs(1_000, 30_000, 750)).toBe(250);
    expect(remainingSyncTimeoutMs(1_000, 30_000, 1_000)).toBe(1);
  });

  it("retorna snapshot terminal válido com status stale em falha ou concorrência", () => {
    expect(source).toContain("async function loadLastValidSnapshot(admin: any, targetDate?: string)");
    expect(source).toContain('.in("status", ["success", "partial"])');
    expect(source).toContain("last_valid_snapshot_at: snapshot?.finished_at ?? null");
    expect(source).toMatch(/if \(activeRun\)[\s\S]*?loadLastValidSnapshot\(admin\)[\s\S]*?snapshotResponse\(snapshot/);
    expect(source).toMatch(/runError\.code === "23505"[\s\S]*?loadLastValidSnapshot\(admin, targetDate\)[\s\S]*?snapshotResponse\(snapshot/);
    expect(source).toMatch(/catch \(error\)[\s\S]*?loadLastValidSnapshot\(admin, targetDate\)[\s\S]*?snapshotResponse\(snapshot/);
    expect(source).toContain('"Não há dados disponíveis ainda"');
    expect(source).toContain('status: "stale_snapshot"');
  });
});
