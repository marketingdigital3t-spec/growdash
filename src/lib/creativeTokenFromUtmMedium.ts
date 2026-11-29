const CREATIVE_TOKEN_PATTERN = /\bAD\d+_[A-Z0-9_]+\b/i;

/** Extracts the first recognizable RD creative token from utm_medium. */
export function extractCreativeTokenFromMedium(utmMedium: string | null | undefined): string {
  const match = typeof utmMedium === "string" ? utmMedium.match(CREATIVE_TOKEN_PATTERN) : null;
  return match ? match[0].toUpperCase() : "";
}
