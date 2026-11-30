import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isAssuranceLevelSufficient } from "../../supabase/functions/_shared/requireAal2.ts";

const adminCreateUserSource = readFileSync(
  new URL("../../supabase/functions/admin-create-user/index.ts", import.meta.url),
  "utf8",
);

type JwtClaims = { aal?: string; amr?: Array<{ method?: string }> };

function syntheticJwt(claims: JwtClaims) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none", typ: "JWT" })}.${encode(claims)}.synthetic-signature`;
}

describe("server-side AAL2 policy", () => {
  it("enforces AAL2 in admin-create-user before constructing the service-role client", () => {
    const identityCheck = adminCreateUserSource.indexOf("userClient.auth.getUser()");
    const aal2Gate = adminCreateUserSource.indexOf("requireAal2(userClient, token)");
    const serviceRoleClient = adminCreateUserSource.indexOf("createClient(url, serviceRole)");

    expect(identityCheck).toBeGreaterThanOrEqual(0);
    expect(aal2Gate).toBeGreaterThan(identityCheck);
    expect(serviceRoleClient).toBeGreaterThan(aal2Gate);
  });

  it("accepts only sessions proven at the second assurance level", () => {
    const claims = (jwt: string) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()) as JwtClaims;

    expect(isAssuranceLevelSufficient(claims(syntheticJwt({ aal: "aal1", amr: [{ method: "password" }] })))).toBe(false);
    expect(isAssuranceLevelSufficient(claims(syntheticJwt({ aal: "aal2", amr: [{ method: "totp" }] })))).toBe(true);
    expect(isAssuranceLevelSufficient(claims(syntheticJwt({ amr: [{ method: "password" }] })))).toBe(false);
    expect(isAssuranceLevelSufficient(claims(syntheticJwt({ aal: "aal1", amr: [{ method: "totp" }] })))).toBe(false);
    expect(isAssuranceLevelSufficient(claims(syntheticJwt({ amr: [{ method: "totp" }] })))).toBe(true);
  });
});
