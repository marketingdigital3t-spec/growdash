import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../..");
const campaignFiles = [
  "src/components/campaigns/TrafficAIAnalysis.tsx",
  "src/components/campaigns/MetaTableControls.tsx",
  "src/components/campaigns/MetaEntityEditor.tsx",
  "src/components/campaigns/MetaCampaignDuplicator.tsx",
  "src/components/campaigns/MetaCampaignCreator.tsx",
  "src/components/campaigns/CampaignDetailSheet.tsx",
];

const sourceOf = (file: string) => readFileSync(join(repoRoot, file), "utf8");

describe("contrato de estados de dados da área de campanhas", () => {
  it("não deixa mensagens proibidas em valores principais de dados", () => {
    const detail = sourceOf("src/components/campaigns/CampaignDetailSheet.tsx");

    expect(detail).not.toMatch(/<[^>]+>\s*Indisponível\s*<\/[^>]+>/i);
    expect(detail).not.toMatch(/<[^>]+>\s*Não foi possível(?: confirmar| carregar)[^<]*<\/[^>]+>/i);
    expect(detail).toContain("Não há dados disponíveis ainda");
    expect(detail).toContain("Dados podem estar desatualizados.");
  });

  it("mantém feedbacks de ações explícitas nos editores e controles", () => {
    const sources = campaignFiles.map(sourceOf).join("\n");

    expect(sources).toContain("Não foi possível concluir a alteração.");
    expect(sources).toContain("Não foi possível duplicar a campanha.");
    expect(sources).toContain("Não foi possível criar a campanha.");
    expect(sources).toContain("Não foi possível salvar");
  });
});
