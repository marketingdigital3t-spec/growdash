import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  "supabase/functions/whatsapp-waha-webhook/index.ts",
  "utf8",
);

describe("GRO-WHATSAPP-004 — eventos Waha têm namespace por sessão", () => {
  it("inclui a sessão no external_event_id antes da inserção", () => {
    expect(source).toMatch(
      /const\s+eventId\s*=\s*[^;]*`waha:\$\{sessionName\}:\$\{[^}]+\}`/,
    );
    expect(source).toMatch(
      /external_event_id:\s*eventId/,
    );
  });

  it("mantém o hash do payload como fallback para eventos sem ID", () => {
    expect(source).toMatch(/const\s+providerEventId\s*=\s*String\(payload\.id/);
    expect(source).toMatch(/providerEventId\s*\?\s*`waha:\$\{sessionName\}:\$\{providerEventId\}`\s*:\s*`waha:\$\{sessionName\}:\$\{payloadHash\}`/);
  });
});
