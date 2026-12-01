export type SyncErrorOptions = {
  /** Nome do provedor para compor o título (ex.: "Meta", "RD Station"). */
  provider: string;
  /** Ação que falhou, usada no título quando não há erro de reautenticação. */
  action?: string;
  /** Título customizado, quando fornecido substitui o padrão. */
  title?: string;
  /** Descrição customizada, quando fornecida substitui a extraída do erro. */
  description?: string;
};

export type SyncErrorToast = {
  title: string;
  description: string;
  variant: "destructive";
};

/**
 * Normaliza a mensagem de erro de sincronização / ação externa.
 *
 * - 401 / needsReauth → orienta a reconexão via Integrações → Tráfego pago.
 * - Caso contrário → título "Não foi possível {action}" com a mensagem real
 *   do erro (não um fallback genérico).
 *
 * É uma função pura para poder ser usada dentro de callbacks como `onError`,
 * onde hooks não podem ser chamados.
 */
export function syncErrorToast(error: unknown, options: SyncErrorOptions): SyncErrorToast {
  const { provider, action, title: customTitle, description: customDescription } = options;
  const needsReauth = isReauthError(error);
  const title = customTitle
    ?? (needsReauth ? `Reconecte a conta ${provider}` : `Não foi possível ${action ?? actionDefault(provider)}`);
  const description = customDescription
    ?? (needsReauth
      ? `${errorMessage(error)} Abra Integrações → Tráfego pago e reconecte a conta.`
      : errorMessage(error));
  return { title, description, variant: "destructive" };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return "Tente novamente em alguns instantes.";
}

/** 401 ou needsReauth exigem reconexão do provider, não uma nova tentativa. */
export function isReauthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { status?: unknown; details?: { needsReauth?: unknown }; code?: unknown };
  if (candidate.details?.needsReauth === true) return true;
  if (Number(candidate.status) === 401) return true;
  if (Number(candidate.code) === 190) return true;
  // Only an explicit HTTP 401 in the message is a reauthentication signal.
  // A free-text mention of an expired token is ambiguous and must not stop
  // the user from retrying a transient provider failure.
  return /\b(?:http\s*)?401\b|needs[_ ]reauth/i.test(errorMessage(error));
}

function actionDefault(provider: string): string {
  const p = provider.toLocaleLowerCase("pt-BR");
  if (/meta/.test(p)) return "conectar a conta Meta";
  if (/rd/.test(p) || /station/.test(p)) return "sincronizar o RD";
  return "executar a ação";
}
