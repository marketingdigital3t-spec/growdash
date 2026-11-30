import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// A Edge Function que falha no bundle falha silenciosamente nos testes:
// o Vite/vitest aceita import relativo sem extensao, mas o empacotador do
// Deno (usado por `supabase functions deploy`) nao resolve
// `from "./modulo"` quando o modulo e alcancado a partir de uma Edge
// Function.
//
// O sintoma real em producao foi:
//
//   Module not found "file:///.../src/lib/financialAmount"
//     at file:///.../src/lib/metaBalanceAmount.ts:1:35
//
// Este contrato percorre, a partir de cada `index.ts` de Edge Function, todos
// os imports relativos alcancaveis e exige que cada um resolva para um
// arquivo existente. Um import sem extensao que o Vite aceita e o Deno nao
// quebra aqui, antes do deploy.

const repoRoot = resolve(import.meta.dirname, "../..");
const functionsRoot = join(repoRoot, "supabase/functions");
const importPattern = /from\s+"(\.[^"]*?)"/g;

function edgeFunctionEntries(): string[] {
  const entries: string[] = [];
  for (const dir of readdirSync(functionsRoot)) {
    if (dir === "_shared") continue;
    const indexPath = join(functionsRoot, dir, "index.ts");
    if (existsSync(indexPath)) entries.push(indexPath);
  }
  return entries;
}

function readSource(path: string): string {
  return readFileSync(path, "utf8");
}

/** Resolve um specifier relativo como o empacotador do Deno faz. */
function resolveRelative(fromFile: string, specifier: string): string {
  const withExtension = specifier.endsWith(".ts") ? specifier : `${specifier}.ts`;
  return resolve(dirname(fromFile), withExtension);
}

describe("Edge Functions — imports alcançáveis resolvem no bundle do Deno", () => {
  it("existe pelo menos uma Edge Function para auditar", () => {
    expect(edgeFunctionEntries().length).toBeGreaterThan(50);
  });

  it("todo import relativo alcançável aponta para um arquivo existente", () => {
    const visited = new Set<string>();
    const queue = edgeFunctionEntries();
    const unresolved: string[] = [];

    while (queue.length) {
      const path = queue.pop()!;
      if (visited.has(path) || !existsSync(path)) continue;
      visited.add(path);

      const source = readSource(path);
      for (const match of source.matchAll(importPattern)) {
        const specifier = match[1];
        const target = resolveRelative(path, specifier);
        if (!existsSync(target)) {
          unresolved.push(`${relative(repoRoot, path)} -> ${specifier}`);
          continue;
        }
        if (statSync(target).isFile() && !visited.has(target)) queue.push(target);
      }
    }

    expect(
      unresolved,
      `Imports que o empacotador do Deno nao resolve:\n${unresolved.join("\n")}`,
    ).toEqual([]);
  });

  it("os módulos compartilhados com as Edge Functions usam extensao explicita", () => {
    // O padrao do repositorio e explicito: `from "./modulo.ts"`. Sem a
    // extensao, o Vite aceita e o Deno nao.
    const sharedModules = [
      "src/lib/metaBalanceAmount.ts",
      "src/lib/publicInvoiceAmount.ts",
      "src/lib/invoiceAmount.ts",
      "src/lib/syncExecutionStatus.ts",
      "src/lib/mcpWorkspaceScope.ts",
      "src/lib/resolveWorkspaceMembership.ts",
      "src/lib/salesScope.ts",
      "src/lib/rdFinancialGap.ts",
      "src/lib/rdActivitiesPagination.ts",
      "src/lib/syncErrorRedaction.ts",
      "src/lib/metaOauthCallbackErrors.ts",
    ];

    for (const relativePath of sharedModules) {
      const path = join(repoRoot, relativePath);
      if (!existsSync(path)) continue;
      const source = readSource(path);
      const withoutExtension = [...source.matchAll(/from\s+"(\.\/[A-Za-z0-9_]+)"/g)].map((m) => m[1]);
      expect(
        withoutExtension,
        `${relativePath} importa sem extensao .ts: ${withoutExtension.join(", ")}`,
      ).toEqual([]);
    }
  });
});
