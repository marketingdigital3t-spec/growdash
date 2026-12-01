import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../..");
const brandFiles = [
  "src/components/brands/BrandStrategyDiagnostic.tsx",
  "src/components/brands/ExpertQuestionnairePanel.tsx",
  "src/pages/PublicExpertQuestionnaire.tsx",
  "src/pages/PublicBrandDiagnosticForm.tsx",
];

const source = (file: string) => readFileSync(join(repoRoot, file), "utf8");

describe("contrato de estados da área de marcas", () => {
  it("não exibe mensagens proibidas como estado principal de dados", () => {
    const presentation = brandFiles.map(source).join("\n");

    expect(presentation).not.toMatch(/Link indisponível/i);
    expect(presentation).not.toMatch(/Não foi possível carregar/i);
    expect(presentation).not.toMatch(/Não foi possível confirmar/i);
    expect(presentation).toContain("Não há dados disponíveis ainda");
  });

  it("encerra carregamento de formulários públicos com timeout", () => {
    expect(source("src/pages/PublicExpertQuestionnaire.tsx")).toContain("withRequestTimeout");
    expect(source("src/pages/PublicBrandDiagnosticForm.tsx")).toContain("withRequestTimeout");
  });

  it("preserva mensagens de ações explícitas", () => {
    expect(source("src/components/brands/BrandStrategyDiagnostic.tsx")).toContain("Não foi possível salvar a estratégia");
    expect(source("src/components/brands/BrandStrategyDiagnostic.tsx")).toContain("Não foi possível criar o link");
    expect(source("src/components/brands/ExpertQuestionnairePanel.tsx")).toContain("Não foi possível gerar o link");
    expect(source("src/pages/PublicExpertQuestionnaire.tsx")).toContain("Não foi possível enviar agora");
    expect(source("src/pages/PublicBrandDiagnosticForm.tsx")).toContain("Não foi possível enviar agora");
  });
});
