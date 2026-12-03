import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../components/funnel-analysis/FunnelStageDistribution.tsx", import.meta.url),
  "utf8",
);

describe("FunnelStageDistribution — gráfico de pizza da distribuição", () => {
  it("renderiza a pizza ao lado da tabela de etapas", () => {
    expect(source).toContain("PieChart");
    expect(source).toContain("<Pie");
    expect(source).toContain("ResponsiveContainer");
    // A pizza e a tabela dividem a linha: a tabela mantém a largura principal
    // e o gráfico ocupa a coluna estreita.
    expect(source).toContain("lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]");
  });

  it("usa a mesma cor de cada etapa que a tabela", () => {
    // A cor precisa vir do mesmo helper, senao o operador aprende duas
    // paletas diferentes para a mesma etapa.
    expect(source).toContain("fill: stageColor(s, i)");
    expect(source).toContain("<Cell key={entry.name} fill={entry.fill} />");
  });

  it("destaca o total no tooltip em vez de mostrar só o valor bruto", () => {
    expect(source).toContain("payload?.payload?.name");
    expect(source).toContain("toFixed(1)}%)");
  });
});
