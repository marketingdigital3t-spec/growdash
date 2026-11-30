export const META_OAUTH_TOKEN_EXCHANGE_ERROR = "A Meta não aceitou a troca do código de autorização.";

export function metaOAuthTokenExchangeErrorMessage(_providerMessage?: unknown): string {
  return META_OAUTH_TOKEN_EXCHANGE_ERROR;
}
