import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../..");
const files = [
  "src/components/auth/AuthenticatorMfaCard.tsx",
  "src/components/auth/MfaChallengeGate.tsx",
  "src/components/drive/GoogleDriveModal.tsx",
  "src/components/agents/AgentChatDock.tsx",
  "src/components/GrowdashFlow/GrowdashFlowCanvas.tsx",
  "src/components/resilience/RouteErrorBoundary.tsx",
];
const source = (file: string) => readFileSync(join(repoRoot, file), "utf8");

describe("contrato de estados da área auth, Drive e fluxo", () => {
  it("não deixa mensagens proibidas nos valores principais de dados", () => {
    const presentation = files.map(source).join("\n");
    const dataPresentation = presentation
      .split("\n")
      .filter((line) => !line.includes("toast") && !line.includes("mfaCheckErrorMessage") && !line.includes("mfaVerifyErrorMessage"))
      .join("\n");
    expect(dataPresentation).not.toMatch(/\bIndisponível\b/);
    expect(dataPresentation).not.toContain("Não foi possível carregar");
    expect(dataPresentation).not.toContain("Não foi possível confirmar");
    expect(dataPresentation).toContain("Não há dados disponíveis ainda");
  });

  it("preserva mensagens de operações explícitas", () => {
    expect(source("src/components/auth/AuthenticatorMfaCard.tsx")).toContain("Não foi possível verificar o 2FA");
    expect(source("src/components/auth/AuthenticatorMfaCard.tsx")).toContain("Não foi possível remover o 2FA");
    expect(source("src/components/GrowdashFlow/GrowdashFlowCanvas.tsx")).toContain("Não foi possível salvar");
  });
});
