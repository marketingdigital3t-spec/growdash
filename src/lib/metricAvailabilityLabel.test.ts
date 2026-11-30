import { describe, expect, it } from "vitest";
import {
  metricAvailabilityLabel,
  metricAvailabilityValueLabel,
  type MetricAvailabilityLabelResult,
} from "./metricAvailabilityLabel";
import type { MetricAvailability } from "./metricAvailability";

describe("metricAvailabilityLabel", () => {
  it("loading → carregando, não disponível", () => {
    const r: MetricAvailabilityLabelResult = metricAvailabilityLabel({ state: "loading" });
    expect(r.status).toBe("carregando");
    expect(r.label).toBe("Carregando…");
    expect(r.isAvailable).toBe(false);
  });

  it("pending → sincronizando, não disponível", () => {
    const r = metricAvailabilityLabel({ state: "stale" }, { pending: true });
    expect(r.status).toBe("sincronizando");
    expect(r.label).toBe("Sincronizando…");
    expect(r.isAvailable).toBe(false);
  });

  it("unavailable com reason → usa o reason", () => {
    const r = metricAvailabilityLabel({ state: "unavailable", reason: "RD indisponível" });
    expect(r.status).toBe("indisponível");
    expect(r.label).toBe("RD indisponível");
    expect(r.isAvailable).toBe(false);
  });

  it("unavailable sem reason → 'Indisponível'", () => {
    const r = metricAvailabilityLabel({ state: "unavailable" });
    expect(r.label).toBe("Indisponível");
    expect(r.isAvailable).toBe(false);
  });

  it("disponível → não tem rótulo de erro", () => {
    for (const state of ["fresh", "stale", "partial", "empty_confirmed"] as const) {
      const r = metricAvailabilityLabel({ state });
      expect(r.status).toBe("disponível");
      expect(r.label).toBe("");
      expect(r.isAvailable).toBe(true);
    }
  });

  it("null/undefined → indisponível", () => {
    expect(metricAvailabilityLabel(null).label).toBe("Indisponível");
    expect(metricAvailabilityLabel(undefined).label).toBe("Indisponível");
    expect(metricAvailabilityLabel(null).isAvailable).toBe(false);
  });

  it("value label helper retorna apenas o texto", () => {
    expect(metricAvailabilityValueLabel({ state: "loading" })).toBe("Carregando…");
    expect(metricAvailabilityValueLabel({ state: "fresh" })).toBe("");
  });
});
