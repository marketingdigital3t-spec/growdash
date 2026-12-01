import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const files = [
  "KanbanPage.tsx", "CrmPage.tsx", "BusinessPage.tsx", "ModulePage.tsx",
  "CommercialPage.tsx", "ProfilePage.tsx", "FinancePage.tsx", "QuadroPage.tsx",
  "StrategyPage.tsx", "TrafficAgentPage.tsx", "IntelligenceCenterPage.tsx",
].map((name) => resolve(root, "src/growdash", name));

function withoutComments(source: string) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function isActionFeedback(line: string) {
  return /toast\s*\(|toast\.error|onError:|throw new Error|const message =/.test(line)
    || /\"Não foi possível (?:importar|atualizar|concluir|criar|renomear|excluir|mover|salvar|enviar)/.test(line);
}

describe("contrato de disponibilidade da área Growdash principal", () => {
  it("não apresenta mensagens proibidas como conteúdo de dados", () => {
    const forbidden = [/Indisponível/i, /Não foi possível confirmar/i, /Não foi possível carregar/i, /Não foi possível consultar/i];
    const violations = files.flatMap((file) => {
      const source = withoutComments(readFileSync(file, "utf8"));
      return source.split("\n").flatMap((line, index) => forbidden.some((pattern) => pattern.test(line)) && !isActionFeedback(line)
        ? [`${file}:${index + 1}: ${line.trim()}`]
        : []);
    });
    expect(violations).toEqual([]);
  });
});
