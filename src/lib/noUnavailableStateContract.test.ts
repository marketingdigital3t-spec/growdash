import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Regra do produto: NENHUM bloco pode exibir "Indisponível" nem ficar em
// carregamento eterno. Sem snapshot, o texto é "Não há dados disponíveis
// ainda"; com snapshot válido, o valor continua visível.
//
// A auditoria encontrou o mesmo texto em componentes diferentes. Um teste
// por componente não impede a reintrodução no próximo; este varre a
// camada de apresentação e falha se a mensagem proibida voltar.

const repoRoot = resolve(import.meta.dirname, "../..");
const scanRoots = ["src/components", "src/pages", "src/growdash"];

/** Arquivos que apresentam dados ao usuário (não testes, não tipos). */
function presentationFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry === "__snapshots__") continue;
      presentationFiles(full, acc);
      continue;
    }
    if (!/\.tsx?$/.test(entry)) continue;
    if (/\.test\.tsx?$/.test(entry)) continue;
    if (/\.d\.ts$/.test(entry)) continue;
    acc.push(full);
  }
  return acc;
}

/**
 * Texto de DADOS proibido: é o valor principal de um card, bloco ou tabela.
 *
 * "Não foi possível" em toast, exceção ou validação de ação explícita é
 * feedback operacional válido e permanece permitido — o que é proibido é o
 * bloco de dados responder "Indisponível" ao usuário.
 */
function forbiddenDataValue(source: string): string[] {
  const found: string[] = [];
  const forbidden = ["Indisponível"];
  for (const needle of forbidden) {
    let index = source.indexOf(needle);
    while (index !== -1) {
      const lineStart = source.lastIndexOf("\n", index) + 1;
      const lineEnd = source.indexOf("\n", index);
      const line = source.slice(lineStart, lineEnd === -1 ? source.length : lineEnd);
      // Comentário explica a regra sem aparecer na interface.
      const isComment = /^\s*(\/\/|\*|\/\*)/.test(line);
      if (!isComment) found.push(`${needle} @ ${line.trim().slice(0, 120)}`);
      index = source.indexOf(needle, index + needle.length);
    }
  }
  return found;
}

/** Remove comentários de linha e de bloco para checar só o código executável. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*(\/\/|\*|\/\*)/gm, "");
}

describe("nenhum bloco pode exibir 'Indisponível'", () => {
  it("varre a camada de apresentação e não encontra a mensagem proibida", () => {
    const offenders: string[] = [];
    for (const root of scanRoots) {
      const dir = join(repoRoot, root);
      for (const file of presentationFiles(dir)) {
        const source = readFileSync(file, "utf8");
        for (const hit of forbiddenDataValue(source)) {
          offenders.push(`${relative(repoRoot, file)}: ${hit}`);
        }
      }
    }
    expect(
      offenders,
      `Mensagens proibidas na camada de apresentação:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });

  it("o texto de ausência de dados é o permitido em todo o caminho", () => {
    const labelSource = readFileSync(join(repoRoot, "src/lib/metricAvailabilityLabel.ts"), "utf8");
    const availabilitySource = readFileSync(join(repoRoot, "src/lib/metricAvailability.ts"), "utf8");
    for (const source of [labelSource, availabilitySource]) {
      // A regra pode ser explicada em comentário; o que não pode é o texto
      // voltar a ser exibido ao usuário.
      expect(stripComments(source)).toContain("—");
      expect(stripComments(source)).not.toContain("Não há dados disponíveis ainda");
      expect(stripComments(source)).not.toContain("Indisponível");
      expect(stripComments(source)).not.toContain("Carregando…");
    }
  });

  it("o indicador de carregamento tem prazo e encerra sozinho", () => {
    const source = readFileSync(
      join(repoRoot, "src/components/dashboard/MetricLoadingIndicator.tsx"),
      "utf8",
    );
    // Um spinner sem prazo é loading eterno.
    expect(source).toContain("METRIC_LOADING_DEADLINE_MS");
    expect(source).toMatch(/setTimeout\(/);
    expect(source).toContain("clearTimeout");
    expect(source).toContain("Não há dados disponíveis ainda");
  });
});
