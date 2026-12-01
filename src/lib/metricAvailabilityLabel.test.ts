import { describe, expect, it } from "vitest";
import {
  metricAvailabilityLabel,
  metricAvailabilityValueLabel,
  type MetricAvailabilityLabelResult,
} from "./metricAvailabilityLabel";

describe("metricAvailabilityLabel", () => {
  it("loading → carregando, não disponível", () => {
    const r: MetricAvailabilityLabelResult = metricAvailabilityLabel({ state: "loading" });
    expect(r.status).toBe("carregando");
    expect(r.label).toBe("Não há dados disponíveis ainda");
    expect(r.isAvailable).toBe(false);
  });

  it("pending → sincronizando, não disponível", () => {
    const r = metricAvailabilityLabel({ state: "stale" }, { pending: true });
    expect(r.status).toBe("sincronizando");
    expect(r.label).toBe("Sincronizando…");
    expect(r.isAvailable).toBe(false);
  });

  it("unavailable → sem_dados, nunca 'Indisponível'", () => {
    const r = metricAvailabilityLabel({ state: "unavailable", reason: "RD indisponível" });
    expect(r.status).toBe("sem_dados");
    expect(r.label).toBe("Não há dados disponíveis ainda");
    expect(r.isAvailable).toBe(false);
    expect(r.label).not.toContain("Indisponível");
  });

  it("disponível → não tem rótulo de erro", () => {
    for (const state of ["fresh", "stale", "partial", "empty_confirmed"] as const) {
      const r = metricAvailabilityLabel({ state });
      expect(r.status).toBe("disponivel");
      expect(r.label).toBe("");
      expect(r.isAvailable).toBe(true);
    }
  });

  it("null/undefined → sem_dados", () => {
    expect(metricAvailabilityLabel(null).status).toBe("sem_dados");
    expect(metricAvailabilityLabel(undefined).status).toBe("sem_dados");
    expect(metricAvailabilityLabel(null).isAvailable).toBe(false);
  });

  it("value label helper retorna apenas o texto", () => {
    expect(metricAvailabilityValueLabel({ state: "loading" })).toBe("Não há dados disponíveis ainda");
    expect(metricAvailabilityValueLabel({ state: "fresh" })).toBe("");
  });
});
