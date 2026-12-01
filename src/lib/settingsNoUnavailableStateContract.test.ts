import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../..");
const settingsFiles = [
  "src/components/settings/GoogleSheetsSalesIntegration.tsx",
  "src/components/settings/CRMLeadWebhookCard.tsx",
  "src/components/settings/SalesWebhookGatewayCard.tsx",
  "src/components/settings/SalesGoalSettingsCard.tsx",
  "src/components/settings/SmartAlertSettingsCard.tsx",
  "src/pages/Settings.tsx",
  "src/pages/Users.tsx",
];

const source = (file: string) => readFileSync(join(repoRoot, file), "utf8");

describe("contrato de estados da área de configurações", () => {
  it("não deixa valores proibidos em blocos de dados", () => {
    const presentation = settingsFiles.map(source).join("\n");
    expect(presentation).not.toContain("Indisponível");
    expect(presentation).not.toContain("Não foi possível carregar");
    expect(presentation).not.toContain("Não foi possível confirmar");
    expect(presentation).toContain("Não há dados disponíveis ainda");
  });

  it("mantém o snapshot de usuários quando a revalidação falha", () => {
    const users = source("src/pages/Users.tsx");
    expect(users).toContain("users.length > 0");
    expect(users).toContain("Dados podem estar desatualizados.");
    expect(users).toContain("O último cadastro salvo continua visível.");
    expect(users).toContain("withRequestTimeout");
  });

  it("preserva mensagens de erro de ações explícitas", () => {
    expect(source("src/components/settings/GoogleSheetsSalesIntegration.tsx")).toContain("Não foi possível salvar");
    expect(source("src/components/settings/SalesGoalSettingsCard.tsx")).toContain("Não foi possível salvar as metas");
    expect(source("src/components/settings/SalesWebhookGatewayCard.tsx")).toContain("Não foi possível criar o webhook");
    expect(source("src/components/settings/SmartAlertSettingsCard.tsx")).toContain("Não foi possível atualizar os alertas");
    expect(source("src/pages/Settings.tsx")).toContain("Não foi possível atualizar");
  });
});
