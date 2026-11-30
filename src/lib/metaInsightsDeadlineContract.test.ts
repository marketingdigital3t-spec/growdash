import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/sync-meta-insights/index.ts", import.meta.url)),
  "utf8",
);

describe("GRO-META-003 — sync-meta-insights respeita deadline compartilhado", () => {
  it("cria um orçamento único por execução e o propaga por toda a cadeia de insights", () => {
    expect(source).toMatch(/const deadlineAt\s*=\s*Date\.now\(\)\s*\+/);
    expect(source).toMatch(/async function fetchMeta\([\s\S]*?deadlineAt/);
    expect(source).toMatch(/async function fetchMetaPaginated\([\s\S]*?deadlineAt/);
    expect(source).toMatch(/async function fetchMetaInsightsByAdaptiveRange\([\s\S]*?deadlineAt/);
    expect(source).toMatch(/async function fetchMetaInsightsByMonthlyChunks\([\s\S]*?deadlineAt/);
  });

  it("interrompe páginas, chunks e retries quando o orçamento acaba", () => {
    expect(source).toMatch(/Date\.now\(\)\s*>=\s*deadlineAt/);
    expect(source).toMatch(/remainingSyncTimeoutMs\(deadlineAt/);
    expect(source).toMatch(/Math\.min\([^\n]*deadlineAt\s*-\s*Date\.now\(\)/);
    expect(source).toMatch(/async function fetchMetaInsightsByMonthlyChunks\([\s\S]*?if \(Date\.now\(\) >= deadlineAt\)/);
  });

  it("propaga o mesmo deadline também para atividades, hidratação e breakdowns", () => {
    expect(source).toMatch(/fetchMeta\(activitiesUrl, 4, fastMode, deadlineAt\)/);
    expect(source).toMatch(/fetchMeta\([\s\S]*?detail\.error[\s\S]*?fastMode,\s*deadlineAt/);
    expect(source).toMatch(/fetchMetaPaginated\([\s\S]*?breakdown\.apiBreakdowns[\s\S]*?fastMode,\s*deadlineAt/);
  });
});
