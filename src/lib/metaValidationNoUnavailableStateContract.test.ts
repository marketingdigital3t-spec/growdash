import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  resolve(import.meta.dirname, "../components/data-health/MetaValidationCard.tsx"),
  "utf8",
);

describe("contrato de dados da reconciliação Meta", () => {
  it("não expõe Indisponível como valor visível de métrica", () => {
    expect(source).not.toMatch(/:\s*"Indisponível(?: até confirmar[^\"]*)?"/);
    expect(source).not.toMatch(/>\s*Indisponível\s*</);
    expect(source).toContain("Não há dados disponíveis ainda");
  });
});
