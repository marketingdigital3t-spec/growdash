type AssuranceClaims = {
  aal?: unknown;
  amr?: unknown;
};

type ClaimsClient = {
  auth: {
    getClaims: (jwt: string) => Promise<{ data: { claims?: AssuranceClaims } | null; error: unknown } | { data: null; error: unknown }>;
  };
};

export function isAssuranceLevelSufficient(claims: AssuranceClaims | null | undefined) {
  if (!claims) return false;
  if (claims.aal) return claims.aal === "aal2";
  return Array.isArray(claims.amr) && claims.amr.some((method) => (
    typeof method === "object" && method !== null && "method" in method && (method as { method?: unknown }).method === "totp"
  ));
}

export async function requireAal2(client: ClaimsClient, jwt: string) {
  const { data, error } = await client.auth.getClaims(jwt);
  if (error || !data?.claims || !isAssuranceLevelSufficient(data.claims)) return false;
  return true;
}
