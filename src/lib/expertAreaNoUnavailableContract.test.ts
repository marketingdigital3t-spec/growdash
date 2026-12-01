import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const files = [
  "src/components/expert/ExpertOperationsView.tsx",
  "src/pages/ExpertDashboard.tsx",
  "src/components/expert/ExpertSheetLinkDialog.tsx",
  "src/components/expert/ExpertClassDetailsDialog.tsx",
];

const root = fileURLToPath(new URL("../..", import.meta.url));

function withoutComments(source: string) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("contrato de estado de dados da área Expert", () => {
  it("não renderiza mensagens proibidas em blocos de dados", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const source = withoutComments(readFileSync(`${root}/${file}`, "utf8"));
      const lines = source.split("\n");
      lines.forEach((line, index) => {
        if (/Indisponível|indisponível/.test(line)) offenders.push(`${file}:${index + 1}`);
        const isExplicitActionToast = /Não foi possível/.test(line)
          && (/Não foi possível excluir a turma/.test(line) || /Não foi possível sincronizar/.test(line));
        if (/Não foi possível/.test(line) && !isExplicitActionToast) offenders.push(`${file}:${index + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("usa o texto de ausência de dados permitido nos fallbacks financeiros", () => {
    const operations = readFileSync(`${root}/src/components/expert/ExpertOperationsView.tsx`, "utf8");
    const details = readFileSync(`${root}/src/components/expert/ExpertClassDetailsDialog.tsx`, "utf8");
    expect(operations).toContain("Não há dados disponíveis ainda");
    expect(details).toContain("Não há dados disponíveis ainda");
  });
});
