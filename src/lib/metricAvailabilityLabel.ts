import type { MetricAvailability } from "./metricAvailability";
import { isMetricAvailable } from "./metricAvailability";

export type MetricStatusLabel = "carregando" | "sincronizando" | "sem_dados" | "disponivel";

export interface MetricAvailabilityLabelResult {
  status: MetricStatusLabel;
  label: string;
  isAvailable: boolean;
}

/**
 * Centraliza a decisão de rótulo para métricas com MetricAvailability.
 *
 * Regra do produto: nenhum bloco pode ficar "Indisponível" nem em
 * carregamento eterno. O que o usuário vê é sempre uma destas três coisas:
 *
 * - refresh em andamento sobre um snapshot válido → "Sincronizando…"
 *   (o snapshot continua visível ao lado, com aviso de desatualização)
 * - sem snapshot algum → "Não há dados disponíveis ainda"
 * - snapshot válido (fresh/stale/partial/empty_confirmed) → o número
 *
 * A distinção entre "carregando" e "sincronizando" importa: o primeiro é o
 * primeiro carregamento da tela (ainda não há nada salvo para exibir), o
 * segundo é a revalidação de um snapshot já existente. Ambos terminam — não
 * existe estado de loading infinito.
 */
export function metricAvailabilityLabel(
  availability: MetricAvailability | null | undefined,
  { pending = false, reason }: { pending?: boolean; reason?: string | null } = {}
): MetricAvailabilityLabelResult {
  if (availability?.state === "loading") {
    return { status: "carregando", label: "Não há dados disponíveis ainda", isAvailable: false };
  }
  if (pending) {
    return { status: "sincronizando", label: "Sincronizando…", isAvailable: false };
  }
  if (!isMetricAvailable(availability)) {
    return {
      status: "sem_dados",
      label: "Não há dados disponíveis ainda",
      isAvailable: false,
    };
  }
  return { status: "disponivel", label: "", isAvailable: true };
}

/** Retorna somente o rótulo de texto (útil para interpolação em JSX). */
export function metricAvailabilityValueLabel(
  availability: MetricAvailability | null | undefined,
  options?: { pending?: boolean; reason?: string | null }
): string {
  return metricAvailabilityLabel(availability, options).label;
}
