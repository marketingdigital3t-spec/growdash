import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// O bloco "Leads Meta" da Análise de Funis aparecia como "Indisponível"
// porque o snapshot Meta vivia apenas em memória (useRef). Um reload ou uma
// falha de API deixava o bloco sem valor algum.
//
// O contrato: o snapshot Meta é persistido em disco, escopado pelo escopo
// completo de analytics, e hidratado de volta quando a leitura atual falha.

const hookSource = readFileSync(
  fileURLToPath(new URL("../hooks/useMetaTrafficMetrics.ts", import.meta.url)),
  "utf8",
);

describe("snapshot Meta persiste em disco e é reidratado", () => {
  it("lê e grava o snapshot no localStorage", () => {
    expect(hookSource).toContain("readLocalCache");
    expect(hookSource).toContain("writeLocalCache");
  });

  it("hidrata o snapshot persistido do mesmo escopo", () => {
    expect(hookSource).toContain("resolvePersistedSnapshot");
    // O snapshot persistido entra como `previous` para que o valor continue
    // visível durante a revalidação.
    expect(hookSource).toMatch(/previous:\s*previousSnapshot\?\.scopeKey\s*===\s*snapshotScopeKey[\s\S]{0,200}persistedSnapshot/);
  });

  it("persiste apenas snapshot confirmado e utilizável", () => {
    // Um retorno vazio do provedor não pode apagar o último valor válido.
    expect(hookSource).toMatch(
      /if \(computedData\.available \|\| computedData\.metricAvailability\.spend\?\.available\)[\s\S]{0,600}writeLocalCache\(/,
    );
  });

  it("a chave do cache carrega o escopo completo de analytics", () => {
    // Escopo incompleto poderia servir o snapshot de outra conta/período.
    expect(hookSource).toContain("snapshotScopeKey");
    const scopeBlock = hookSource.slice(
      hookSource.indexOf("const snapshotScopeKey"),
      hookSource.indexOf("const snapshotScopeKey") + 700,
    );
    for (const campo of ["accounts", "campaigns", "startDate", "endDate", "attributionWindow", "timezone"]) {
      expect(scopeBlock).toContain(campo);
    }
  });
});
