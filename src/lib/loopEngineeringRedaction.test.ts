import { sanitizeOutput } from "./loopEngineeringRedaction";

describe("loop engineering redaction", () => {
  it("redacts authorization and secret values recursively", () => {
    const output = sanitizeOutput({
      headers: { Authorization: "Bearer super-secret", Cookie: "session=private" },
      access_token: "token-value",
      nested: [{ password: "pass-value", message: "safe" }],
      url: "https://example.test/hook?access_token=token-value&ok=1",
    });

    expect(JSON.stringify(output)).not.toContain("super-secret");
    expect(JSON.stringify(output)).not.toContain("private");
    expect(JSON.stringify(output)).not.toContain("token-value");
    expect(JSON.stringify(output)).not.toContain("pass-value");
    expect(output).toMatchObject({ nested: [{ message: "safe" }] });
  });

  it("preserves sensitive keys while redacting structured and schemeless values", () => {
    const output = sanitizeOutput({
      headers: { authorization: "Bearer auth-secret", "X-Api-Key": "header-secret" },
      camelCase: { apiKey: "camel-secret", refreshToken: "refresh-secret" },
      payload: '[{"access_token":"json-secret","safe":"kept"}]',
      url: "//provider.test/callback?access_token=query-secret&safe=1",
      multiline: "Authorization: Bearer line-secret\nCookie: session=line-cookie",
    });

    expect(output).toEqual({
      headers: { authorization: "[REDACTED]", "X-Api-Key": "[REDACTED]" },
      camelCase: { apiKey: "[REDACTED]", refreshToken: "[REDACTED]" },
      payload: '[{"access_token":"[REDACTED]","safe":"kept"}]',
      url: "//provider.test/callback?access_token=%5BREDACTED%5D&safe=1",
      multiline: "Authorization: Bearer [REDACTED]\nCookie: [REDACTED]",
    });
  });

  it("redacts sensitive values in embedded URLs and serialized log lines", () => {
    const output = sanitizeOutput(
      "POST https://provider.test/callback?client_secret=url-secret&key=query-secret&safe=ok " +
        'payload={"client_secret":"json-secret","cookie":"cookie-secret","session":"session-secret"} ' +
        "client_secret=text-secret key=text-key Cookie: session=cookie-line",
    );

    for (const secret of [
      "url-secret",
      "query-secret",
      "json-secret",
      "cookie-secret",
      "session-secret",
      "text-secret",
      "text-key",
      "cookie-line",
    ]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain("client_secret=[REDACTED]");
    expect(output).toContain("key=[REDACTED]");
    expect(output).toContain("Cookie: [REDACTED]");
    expect(output).toContain("safe=ok");
  });

  it("redacts camel-case and separator variants in embedded URLs and log lines", () => {
    const output = sanitizeOutput(
      "GET https://provider.test/callback?apiKey=query-api&client-secret=query-client&session=session-query&password=query-password " +
        "clientSecret=text-client apiKey=text-api refreshToken=text-refresh",
    );

    for (const secret of ["query-api", "query-client", "session-query", "query-password", "text-client", "text-api", "text-refresh"]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain("apiKey=[REDACTED]");
    expect(output).toContain("client-secret=%5BREDACTED%5D");
    expect(output).toContain("refreshToken=[REDACTED]");
  });
});
