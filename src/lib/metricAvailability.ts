export type MetricAvailabilityState = "loading" | "fresh" | "stale" | "partial" | "unavailable" | "empty_confirmed";

export interface MetricAvailability {
  state: MetricAvailabilityState;
  reason?: string | null;
  updatedAt?: string | null;
}

export function isMetricAvailable(availability: MetricAvailability | null | undefined) {
  return availability?.state === "fresh"
    || availability?.state === "stale"
    || availability?.state === "partial"
    || availability?.state === "empty_confirmed";
}

/**
 * Formata o valor de uma métrica respeitando a disponibilidade.
 *
 * Nenhum bloco pode exibir "Indisponível" nem ficar em carregamento
 * eterno: sem snapshot, o texto é "Não há dados disponíveis ainda"; durante
 * a revalidação de um snapshot existente, o valor continua sendo exibido.
 */
export function displayMetricValue<T>(
  value: number,
  availability: MetricAvailability | null | undefined,
  formatter: (value: number) => T,
): T | string {
  if (availability?.state === "loading") return "Não há dados disponíveis ainda";
  if (!isMetricAvailable(availability)) return "Não há dados disponíveis ainda";
  return formatter(value);
}
