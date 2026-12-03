import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pageSource = readFileSync(new URL("../pages/FunnelAnalysis.tsx", import.meta.url), "utf8");
const bottlenecksSource = readFileSync(new URL("../components/funnel-analysis/FunnelBottlenecks.tsx", import.meta.url), "utf8");
const conversionSource = readFileSync(new URL("../components/funnel-analysis/FunnelStageConversion.tsx", import.meta.url), "utf8");
const cssSource = readFileSync(new URL("../index.css", import.meta.url), "utf8");

describe("contrato de altura alinhada dos itens 1 e 2 do funil", () => {
  it("estica os dois itens do grid em telas largas", () => {
    expect(pageSource).toContain("grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]");
    expect(pageSource).not.toContain("grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]");
  });

  it("mantém o card de gargalos preenchendo a altura da linha", () => {
    expect(bottlenecksSource).toContain('<Card className="gd-analysis-card bg-card/60 border-border/40 h-full flex flex-col">');
    expect(bottlenecksSource).toContain('<CardContent className="space-y-3 flex-1">');
  });

  it("mantém o card de conversão preenchendo a altura da linha", () => {
    expect(conversionSource).toContain('<Card className="gd-analysis-card bg-card/60 border-border/40 h-full flex flex-col">');
    expect(conversionSource).toContain('<CardContent className="pt-2 flex-1">');
  });

  it("o CSS da página não anula o alinhamento de altura", () => {
    // A regra que causava o vão vazio: `align-items: start` + `height: auto`
    // vencia o `items-stretch` do Tailwind e deixava o bloco mais curto com
    // buraco embaixo. A grade precisa esticar as duas colunas.
    expect(cssSource).toContain(".gd-funnel-analysis .gd-aligned-grid {\n  align-items: stretch;");
    expect(cssSource).not.toContain(".gd-funnel-analysis .gd-aligned-grid {\n  align-items: start;");
    expect(cssSource).not.toContain(".gd-funnel-analysis .gd-aligned-grid > * {\n  align-self: start;");
    expect(cssSource).not.toContain(".gd-funnel-analysis .gd-aligned-grid .gd-analysis-card {\n  height: auto !important;");
  });
});
