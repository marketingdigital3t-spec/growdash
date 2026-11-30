-- ============================================================================
-- Migration: 20261130140000_reschedule_daily_incremental_sync_to_0300_utc.sql
--
-- Achado: GRO-JOBS-008
--
-- O job `growdash-daily-previous-day-sync` estava agendado para 06:00 UTC,
-- mas o contrato operacional do daily incremental sync e 03:00 UTC. Como o
-- pg_cron roda em UTC, 06:00 UTC corresponde a 03:00 em Sao Paulo — a
-- intencao original do comentario da migration, nao 03:00 UTC.
--
-- Estas migrations ja estavam aplicadas, entao editar o arquivo delas nao
-- altera o agendamento em producao: a correcao precisa de uma migration
-- nova que re-agende o job.
--
-- Decisao operacional: o requirement e 03:00 UTC. O schedule passa a
-- `0 3 * * *` e o job volta a ser reprocessado as 00:00 BRT (03:00 UTC),
-- antes do daily reconciliation das 07:00 UTC.
--
-- Schemas lidos/escritos:
--   - cron.job                          (read: jobid existente; unschedule)
--   - private.daily_incremental_sync_config (read: cron_secret da chamada)
-- ============================================================================

DO $$
DECLARE
  existing_job_id bigint;
BEGIN
  SELECT jobid
  INTO existing_job_id
  FROM cron.job
  WHERE jobname = 'growdash-daily-previous-day-sync'
  LIMIT 1;

  IF existing_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(existing_job_id);
  END IF;
END
$$;

-- pg_cron executa em UTC. O daily incremental sync roda as 03:00 UTC.
SELECT cron.schedule(
  'growdash-daily-previous-day-sync',
  '0 3 * * *',
  $cron$
    SELECT net.http_post(
      url := 'https://cixnvosxqlacjbpymjha.supabase.co/functions/v1/daily-incremental-sync',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (SELECT cron_secret FROM private.daily_incremental_sync_config WHERE singleton = true)
      ),
      body := jsonb_build_object(
        'trigger', 'pg_cron',
        'requested_at', now()
      )
    );
  $cron$
);
