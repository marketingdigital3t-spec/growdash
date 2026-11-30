import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// GRO-JOBS-008 — o horario do job diario.
//
// A auditoria original marcou como divergencia o agendamento as 06:00
// UTC. A leitura do codigo e do contrato operacional mostra que 06:00 UTC
// equivale a 03:00 em America/Sao_Paulo, que e o fuso de negocio do
// projeto (BUSINESS_TIMEZONE em src/lib/businessDate.ts) — e o proprio
// comentario da migration original diz isso. O padrao do repositorio e
// agendar em UTC e documentar o equivalente em BRT, como o daily
// reconciliation (07:00 UTC = 04:00 BRT).
//
// Portanto o horario original era INTENCIONAL e a divergencia nao
// existia. Este contrato trava o horario em UTC e exige que a migration
// que o define continue documentando o equivalente em BRT — para que
// uma troca silenciosa de fuso nao passe despercebida.

const appliedMigrations = [
  "../../supabase/migrations/20260723030000_daily_previous_day_incremental_sync.sql",
  "../../supabase/migrations/20260723123000_daily_incremental_sync_http_timeout.sql",
].map((path) => readFileSync(new URL(path, import.meta.url), "utf8"));

describe("GRO-JOBS-008 — o job diário roda às 03:00 no fuso de negócio", () => {
  it("mantém o agendamento em 06:00 UTC, que é 03:00 em São Paulo", () => {
    for (const migration of appliedMigrations) {
      expect(migration).toContain("'0 6 * * *'");
    }
  });

  it("documenta o equivalente no fuso de negócio", () => {
    // Sem essa equivalencia explicita, uma troca de fuso silenciosa passa
    // despercebida: 06:00 UTC vira 03:00 UTC (00:00 BRT) sem ninguem ver.
    expect(appliedMigrations[0]).toMatch(/06:00 UTC is 03:00 in America\/Sao_Paulo/);
  });

  it("mantém o job idempotente ao substituir a agenda anterior", () => {
    for (const migration of appliedMigrations) {
      expect(migration).toContain("WHERE jobname = 'growdash-daily-previous-day-sync'");
      expect(migration).toContain("PERFORM cron.unschedule(existing_job_id)");
      expect(migration).toContain("cron.schedule(");
    }
  });

  it("preserva o timeout da chamada http", () => {
    // O timeout de 300s foi introduzido pela migration de timeout e nao pode
    // ser perdido.
    expect(appliedMigrations[1]).toContain("timeout_milliseconds := 300000");
  });
});
