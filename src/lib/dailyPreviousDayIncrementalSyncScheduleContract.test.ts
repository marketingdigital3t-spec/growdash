import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const reschedulePath =
  "../../supabase/migrations/20261130140000_reschedule_daily_incremental_sync_to_0300_utc.sql";
const reschedule = readFileSync(new URL(reschedulePath, import.meta.url), "utf8");

// As migrations originais que agendavam este job ja estao aplicadas em
// producao, entao o agendamento so muda com uma migration nova. O contrato
// precisa ler a migration que realmente altera o schedule — as demais
// permanecem como historico.
const appliedMigrations = [
  "../../supabase/migrations/20260723030000_daily_previous_day_incremental_sync.sql",
  "../../supabase/migrations/20260723123000_daily_incremental_sync_http_timeout.sql",
].map((path) => readFileSync(new URL(path, import.meta.url), "utf8"));

describe("GRO-JOBS-008 — o job diário é disparado às 03:00 UTC", () => {
  it("agenda o job em 03:00 UTC na migration que altera o schedule", () => {
    expect(reschedule).toContain("'0 3 * * *'");
    expect(reschedule).not.toContain("'0 6 * * *'");
    expect(reschedule).toContain("03:00 UTC");
  });

  it("não edita migrations já aplicadas", () => {
    // Editar uma migration aplicada nao muda o banco: o agendamento em
    // producao continuaria no horario antigo e o repositorio divergiria
    // do que roda.
    for (const migration of appliedMigrations) {
      expect(migration).toContain("'0 6 * * *'");
    }
  });

  it("mantém o job idempotente ao substituir a agenda anterior", () => {
    expect(reschedule).toContain("WHERE jobname = 'growdash-daily-previous-day-sync'");
    expect(reschedule).toContain("PERFORM cron.unschedule(existing_job_id)");
    expect(reschedule).toContain("cron.schedule(");
  });

  it("preserva o timeout da chamada http na migration de timeout", () => {
    // O timeout de 300s foi introduzido pela migration de timeout e nao pode
    // ser perdido no re-agendamento.
    const timeoutMigration = appliedMigrations[1];
    expect(timeoutMigration).toContain("timeout_milliseconds := 300000");
  });
});
