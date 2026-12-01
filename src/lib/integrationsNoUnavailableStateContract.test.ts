import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../..");
const assignedFiles = [
  "src/growdash/IntegrationsPage.tsx",
  "src/growdash/TrafficPage.tsx",
  "src/growdash/automations/WorkflowEditor.tsx",
  "src/components/settings/MetaManualConnectionCard.tsx",
  "src/components/settings/RDIntegrationCard.tsx",
  "src/components/settings/RDHealthCheckCard.tsx",
  "src/components/settings/RDObservabilityCard.tsx",
  "src/components/settings/RDFunnelsSection.tsx",
];

function sourceFor(file: string) {
  return readFileSync(resolve(repoRoot, file), "utf8");
}

describe("contrato de estados das integrações e tráfego", () => {
  it("não usa Indisponível como valor ou texto de bloco de dados", () => {
    for (const file of assignedFiles) {
      const source = sourceFor(file);
      expect(source, file).not.toContain("Indisponível");
      expect(source, file).not.toContain("indisponível");
    }
  });

  it("usa o estado vazio permitido e o aviso de snapshot quando não há dado", () => {
    const traffic = sourceFor("src/growdash/TrafficPage.tsx");
    const integrations = sourceFor("src/growdash/IntegrationsPage.tsx");
    const health = sourceFor("src/components/settings/RDHealthCheckCard.tsx");
    const observability = sourceFor("src/components/settings/RDObservabilityCard.tsx");

    for (const source of [traffic, integrations, health, observability]) {
      expect(source).toContain("Não há dados disponíveis ainda");
    }
    expect(traffic).toContain("Dados podem estar desatualizados");
    expect(integrations).toContain("Dados já salvos permanecem visíveis");
    expect(traffic).toContain("último valor válido foi preservado");
  });

  it("preserva mensagens de ação explícita sem tratá-las como valor de dados", () => {
    expect(sourceFor("src/components/settings/MetaManualConnectionCard.tsx")).toContain(
      'title: "Não foi possível conectar"',
    );
    expect(sourceFor("src/components/settings/RDIntegrationCard.tsx")).toContain(
      'title: "Não foi possível alterar a permissão de escrita"',
    );
    expect(sourceFor("src/growdash/automations/WorkflowEditor.tsx")).toContain(
      '"Não foi possível carregar o histórico."',
    );
  });
});
