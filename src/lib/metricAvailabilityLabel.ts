import type { MetricAvailability } from "./metricAvailability";
import { isMetricAvailable } from "./metricAvailability";

export type MetricStatusLabel = "carregando" | "sincronizando" | "indisponível" | "disponível";

export interface MetricAvailabilityLabelResult {
  status: MetricStatusLabel;
  label: string;
  isAvailable: boolean;
}

/**
 * Centraliza a decisão de rótulo para métricas com MetricAvailability.
 *
 * Regras:
 * - loading  → "Carregando…"  (não é indisponível; aguarda dado)
 * - pending  → "Sincronizando…" (refresh em andamento sobre snapshot válido)
 * - indisponível (loading indisponível / unavailable / sem snapshot) → "Indisponível" (+ reason quando houver)
 * - disponível (fresh / stale / partial / empty_confirmed) → disponível, sem rótulo de erro
 *
 * Evita que o mesmo estado seja decidido de formas diferentes em cada componente.
 */
export function metricAvailabilityLabel(
  availability: MetricAvailability | null | undefined,
  { pending = false, reason }: { pending?: boolean; reason?: string | null } = {}
): MetricAvailabilityLabelResult {
  if (availability?.state === "loading") {
    return { status: "carregando", label: "Carregando…", isAvailable: false };
  }
  if (pending) {
    return { status: "sincronizando", label: "Sincronizando…", isAvailable: false };
  }
  if (!isMetricAvailable(availability)) {
    return {
      status: "indisponível",
      label: availability?.reason || reason || "Indisponível",
      isAvailable: false,
    };
  }
  return { status: "disponível", label: "", isAvailable: true };
}

/** Retorna somente o rótulo de texto (útil para interpolação em JSX). */
export function metricAvailabilityValueLabel(
  availability: MetricAvailability | null | undefined,
  options?: { pending?: boolean; reason?: string | null }
): string {
  return metricAvailabilityLabel(availability, options).label;
}
