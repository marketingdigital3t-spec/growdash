import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const pageSource = readFileSync(
  resolve(process.cwd(), "src/pages/FunnelAnalysis.tsx"),
  "utf8",
);
const mediaOverviewSource = readFileSync(
  resolve(process.cwd(), "src/components/funnel-analysis/FunnelMediaOverview.tsx"),
  "utf8",
);

describe("unificação de mídia e vendas no funil", () => {
  it("usa a tabela unificada sem renderizar o bloco separado de mídia", () => {
    expect(pageSource).not.toContain("FunnelMediaOverview");
    expect(pageSource).toContain("<FunnelSalesAttribution");
    expect(mediaOverviewSource).not.toContain("FunnelMediaSalesTable");
  });

  it("preserva o mapa de calor ao separar a tabela unificada", () => {
    expect(pageSource).toContain("<FunnelConversionHeatmap");
  });

  it("preserva FunnelMediaOverview para uso futuro ou em outras páginas", () => {
    expect(mediaOverviewSource).toContain("export function FunnelMediaOverview");
  });
});
