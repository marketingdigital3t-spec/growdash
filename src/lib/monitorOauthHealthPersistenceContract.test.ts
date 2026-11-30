import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/monitor-oauth-health/index.ts", import.meta.url)),
  "utf8",
);

const accountLoop = source.match(/for \(const account of accounts \?\? \[\]\)[\s\S]*?\n {4}}\n\n {4}let integrationsQuery/)?.[0] ?? "";
const integrationLoop = source.match(/for \(const integration of integrations \?\? \[\]\)[\s\S]*?\n {4}}\n\n {4}const hasPersistenceFailure/)?.[0] ?? "";

describe("GRO-JOBS-006 — monitor-oauth-health confirma persistência", () => {
  it("marca falha retryable quando o health update da conta falha", () => {
    expect(accountLoop).toMatch(/const\s*\{\s*error:\s*accountUpdateError\s*\}\s*=\s*await accountUpdate/);
    expect(accountLoop).toMatch(/accountUpdateError[\s\S]*?persist_failed/);
  });

  it("não confirma evento de saúde da conta quando o insert falha", () => {
    expect(accountLoop).toMatch(/const\s*\{\s*error:\s*accountEventError\s*\}\s*=\s*await admin\.from\("oauth_health_events"\)\.insert/);
    expect(accountLoop).toMatch(/accountEventError[\s\S]*?persist_failed/);
  });

  it("marca falha retryable quando uma integração não persiste", () => {
    expect(integrationLoop).toMatch(/const\s*\{\s*error:\s*integrationUpdateError\s*\}\s*=\s*await integrationUpdate/);
    expect(integrationLoop).toMatch(/integrationUpdateError[\s\S]*?persist_failed/);
    expect(integrationLoop).toMatch(/const\s*\{\s*error:\s*integrationEventError\s*\}\s*=\s*await admin\.from\("oauth_health_events"\)\.insert/);
    expect(integrationLoop).toMatch(/integrationEventError[\s\S]*?persist_failed/);
  });

  it("devolve 503 quando há falha de persistência", () => {
    expect(source).toMatch(/const\s+hasPersistenceFailure\s*=\s*results\.some\([\s\S]*?persist_failed/);
    expect(source).toMatch(/return json\(\{[\s\S]*?partial:[\s\S]*?\},\s*hasPersistenceFailure\s*\?\s*503\s*:\s*200\)/);
  });
});
