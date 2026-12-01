import { describe, expect, it } from "vitest";
import { syncErrorToast, isReauthError } from "./syncErrorToast";

describe("syncErrorToast", () => {
  it("compõe título 'Não foi possível {action}' e usa a mensagem do erro como descrição", () => {
    const result = syncErrorToast(new Error("token expirado"), {
      provider: "Meta",
      action: "sincronizar campanhas",
    });
    expect(result).toEqual({
      title: "Não foi possível sincronizar campanhas",
      description: "token expirado",
      variant: "destructive",
    });
  });

  it("RD Station → título default 'sincronizar o RD'", () => {
    const result = syncErrorToast(new Error("falha de rede"), { provider: "RD Station" });
    expect(result.title).toBe("Não foi possível sincronizar o RD");
    expect(result.description).toBe("falha de rede");
  });

  it("Meta sem action → título default 'conectar a conta Meta'", () => {
    const result = syncErrorToast(new Error("x"), { provider: "Meta" });
    expect(result.title).toBe("Não foi possível conectar a conta Meta");
  });

  it("erro de reautenticação → orienta reconexão em Integrações", () => {
    const error = Object.assign(new Error("token expirado"), { details: { needsReauth: true } });
    const result = syncErrorToast(error, { provider: "Meta", action: "sincronizar" });
    expect(result.title).toBe("Reconecte a conta Meta");
    expect(result.description).toContain("Integrações");
  });

  it("aceita título e descrição customizados", () => {
    const result = syncErrorToast(new Error("qualquer erro"), {
      provider: "Meta",
      title: "Falha de conexão",
      description: "Verifique o token",
    });
    expect(result).toEqual({
      title: "Falha de conexão",
      description: "Verifique o token",
      variant: "destructive",
    });
  });

  it("erro sem mensagem → descrição padrão", () => {
    const result = syncErrorToast({}, { provider: "Meta" });
    expect(result.description).toBe("Tente novamente em alguns instantes.");
  });
});

describe("isReauthError", () => {
  it("detecta needsReauth, 401 e código 190", () => {
    expect(isReauthError({ details: { needsReauth: true } })).toBe(true);
    expect(isReauthError({ status: 401 })).toBe(true);
    expect(isReauthError({ code: 190 })).toBe(true);
    expect(isReauthError(new Error("HTTP 401"))).toBe(true);
  });

  it("não confunde erro comum com reautenticação", () => {
    expect(isReauthError(new Error("timeout"))).toBe(false);
    expect(isReauthError(null)).toBe(false);
  });
});
