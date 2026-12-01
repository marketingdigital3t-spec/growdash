import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(import.meta.dirname, "../..");
const targetFiles = [
  "src/components/finance/InvoicePdfStudio.tsx",
  "src/components/finance/TrafficInvestmentPlanner.tsx",
  "src/pages/PublicInvoiceForm.tsx",
];

function sourceOf(path: string) {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("contrato de estados de dados da área financeira", () => {
  it("não deixa estado de bloco financeiro com mensagem de indisponibilidade", () => {
    const publicInvoice = sourceOf("src/pages/PublicInvoiceForm.tsx");
    const dataComponents = targetFiles
      .filter((path) => !path.endsWith("PublicInvoiceForm.tsx"))
      .map(sourceOf)
      .join("\n");

    expect(publicInvoice).not.toMatch(/Link indisponível/i);
    expect(dataComponents).not.toMatch(/>\s*Indisponível\s*</i);
    expect(dataComponents).not.toMatch(/:\s*["'`]Indisponível["'`]/i);
  });

  it("usa o texto permitido quando o formulário público não tem dados", () => {
    const source = sourceOf("src/pages/PublicInvoiceForm.tsx");

    expect(source).toContain("Não há dados disponíveis ainda");
    expect(source).not.toMatch(/Link indisponível/i);
  });

  it("mantém feedbacks de operações explícitas fora do contrato de dados", () => {
    const invoiceStudio = sourceOf("src/components/finance/InvoicePdfStudio.tsx");
    const planner = sourceOf("src/components/finance/TrafficInvestmentPlanner.tsx");

    expect(invoiceStudio).toContain('title: "Não foi possível gerar o PDF"');
    expect(planner).toContain('title: "Não foi possível excluir"');
  });
});
