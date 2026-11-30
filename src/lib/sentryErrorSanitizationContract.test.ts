import { describe, expect, it } from "vitest";
import { sanitizeSentryErrorMessage } from "../../supabase/functions/_shared/sentrySync";

describe("Sentry error sanitization contract", () => {
  it.each([
    ["Authorization: Bearer header-secret", "Authorization: [REDACTED]"],
    ["Cookie: session=secret-cookie; theme=dark", "Cookie: [REDACTED]"],
    ["Set-Cookie: session=secret-cookie; Path=/", "Set-Cookie: [REDACTED]"],
    ["https://example.test/callback?api_key=query-secret&state=oauth-state&ok=1", "https://example.test/callback?api_key=[REDACTED]&state=[REDACTED]&ok=1"],
    ["api_key=plain-secret client_secret:another-secret code=auth-code state=csrf-state signed_request=signed-value", "api_key=[REDACTED] client_secret:[REDACTED] code=[REDACTED] state=[REDACTED] signed_request=[REDACTED]"],
    ["https://example.test/callback?client_secret=encoded%2Dsecret", "https://example.test/callback?client_secret=[REDACTED]"],
    ["https://user:password@example.test/callback#access_token=fragment-secret&ok=1", "https://redacteduser:redactedpassword@example.test/callback#access_token=[REDACTED]&ok=1"],
  ])("redacts sensitive values in %s", (input, expected) => {
    const output = sanitizeSentryErrorMessage(input, 1_000);
    expect(output).toBe(expected);
    expect(output).not.toContain("header-secret");
    expect(output).not.toContain("query-secret");
    expect(output).not.toContain("oauth-state");
    expect(output).not.toContain("auth-code");
    expect(output).not.toContain("fragment-secret");
    expect(output).not.toContain("user:password");
    expect(output).not.toContain("https://user");
  });

  it("redacts sensitive fields recursively when the error is JSON", () => {
    const output = sanitizeSentryErrorMessage({
      headers: { Authorization: "Bearer nested-secret", Cookie: "sid=nested-cookie" },
      query: { api_key: "nested-api-key", state: "nested-state" },
      safe: "kept",
    });

    expect(output).toBe(JSON.stringify({
      headers: { Authorization: "[REDACTED]", Cookie: "[REDACTED]" },
      query: { api_key: "[REDACTED]", state: "[REDACTED]" },
      safe: "kept",
    }));
    expect(output).not.toMatch(/nested-(secret|cookie|api-key|state)/);
  });

  it("applies the size limit after redaction", () => {
    expect(sanitizeSentryErrorMessage("a".repeat(200), 100)).toHaveLength(100);
    expect(sanitizeSentryErrorMessage(`Bearer ${"secret-value".repeat(20)}`, 100)).toBe("Bearer [REDACTED]");
  });
});
