import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";

/**
 * Limite visual do indicador de carregamento.
 *
 * O primeiro carregamento de uma métrica não pode deixar a tela em
 * spinner eterno: se a requisição não resolve dentro deste prazo, o
 * indicador para e o bloco passa a exibir "Não há dados disponíveis
 * ainda". O prazo é do mesmo porte do deadline visual usado nas demais
 * telas (`SYNC_UI_DEADLINE_MS`), para que a experiência seja uniforme.
 */
export const METRIC_LOADING_DEADLINE_MS = 4_500;

/** Texto exibido quando o carregamento estoura o prazo visual. */
export const METRIC_LOADING_TIMEOUT_LABEL = "Não há dados disponíveis ainda";

/**
 * Estado de carregamento compacto para o valor da métrica.
 *
 * `timedOut` encerra o indicador e revela o texto de ausência de dados,
 * garantindo que nenhuma métrica fique girando indefinidamente.
 */
export function MetricLoadingIndicator({
  label = "Carregando métrica",
  timeoutLabel = METRIC_LOADING_TIMEOUT_LABEL,
  deadlineMs = METRIC_LOADING_DEADLINE_MS,
}: {
  label?: string;
  timeoutLabel?: string;
  deadlineMs?: number;
}) {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    setTimedOut(false);
    const timer = window.setTimeout(() => setTimedOut(true), deadlineMs);
    return () => window.clearTimeout(timer);
  }, [deadlineMs]);

  if (timedOut) {
    return (
      <span className="text-[11px] font-medium text-muted-foreground" role="status">
        {timeoutLabel}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5" role="status" aria-label={label}>
      <LoaderCircle className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
