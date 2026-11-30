import { createClient } from "https://esm.sh/@supabase/supabase-js@2.97.0";
import { listAuthorizedRDConnections } from "../_shared/rdConnection.ts";
import { resolveMetaLookbackDateRange } from "../_shared/metaLookbackWindow.ts";
import { markDeferredMetaAccountCoverage, selectMetaAccountSyncBatch } from "../_shared/metaSyncBatch.ts";
import { finishSyncExecution, startSyncExecution } from "../_shared/syncExecution.ts";
import { buildLeadSyncWindow, remainingSyncTimeoutMs, selectRotatingRDSyncTargets } from "../../../src/lib/syncReliabilityPolicy.ts";
import { fetchSupabaseWithTimeout } from "../_shared/supabaseFetch.ts";
import { fetchWithTimeout } from "../../../src/lib/syncReliabilityPolicy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const META_ACCOUNT_BATCH_SIZE = 8;
const META_ACCOUNT_CONCURRENCY = 4;
// The Supabase gateway has a 150s idle limit. Four independent RD workers
// balance startup pressure while keeping the bounded batch within that limit.
const RD_CONNECTION_CONCURRENCY = 4;
const DAILY_SYNC_DEADLINE_MS = 140_000;

type FunctionResult = {
  ok: boolean;
  status: number;
  durationMs: number;
  body: Record<string, unknown>;
};

type RdTarget = {
  id: string;
  user_id: string;
  rd_connection_id: string;
  name: string;
  rd_funnel_id: string;
};

function saoPauloDate(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

type SyncWindow = {
  start: Date;
  end: Date;
  startDate: string;
  endDate: string;
  mode: "incremental" | "historical" | "manual";
};

function dateWindow(targetDate: string): SyncWindow {
  const start = new Date(`${targetDate}T00:00:00-03:00`);
  const end = new Date(`${targetDate}T23:59:59.999-03:00`);
  return { start, end, startDate: targetDate, endDate: targetDate, mode: "historical" };
}

function incrementalWindow(now: Date, previousEnd?: string | null): SyncWindow {
  const end = now;
  // Re-read a small overlap so a provider that updates a record at the edge of
  // a window cannot leave a gap. The upserts/deduplication make this safe.
  const parsedPrevious = previousEnd ? new Date(previousEnd) : null;
  const previousIsValid = parsedPrevious !== null && Number.isFinite(parsedPrevious.getTime());
  // O watermark anterior SEMPRE define o início da janela. Antes, um run
  // anterior mais velho que 5 minutos era descartado e a janela regridia para
  // "agora - 5min", o que perdia em silêncio todo o intervalo entre o último
  // window_end real e agora (por exemplo, depois de uma queda de 20 minutos).
  // Nenhum backfill cobria essa lacuna. Aqui o gap é preservado.
  const watermark = previousIsValid && parsedPrevious
    ? parsedPrevious
    : new Date(end.getTime() - 5 * 60_000);
  // Keep a small overlap around the five-minute cadence. Upserts make the
  // overlap idempotent and prevent edge events from being lost.
  const start = new Date(watermark.getTime() - 5 * 60_000);
  return {
    start,
    end,
    startDate: saoPauloDate(start),
    endDate: saoPauloDate(end),
    mode: "incremental",
  };
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00-03:00`));
}

// Scoped secret used by internal functions that authenticate with the cron
// secret instead of the master service role key. The database ledger is the
// source of truth; the environment variable is the fallback.
async function resolveInternalCronSecret(admin: { schema: (schema: string) => { from: (table: string) => any } }): Promise<string> {
  const { data } = await admin.schema("private").from("daily_incremental_sync_config").select("cron_secret").eq("singleton", true).maybeSingle();
  return String(data?.cron_secret || Deno.env.get("CRON_SECRET") || "");
}

async function callFunction(
  baseUrl: string,
  serviceKey: string,
  functionName: string,
  body: Record<string, unknown>,
  timeoutMs = 45_000,
  internalCronSecret = "",
  deadlineAt = Number.POSITIVE_INFINITY,
): Promise<FunctionResult> {
  const startedAt = Date.now();
  const effectiveTimeoutMs = remainingSyncTimeoutMs(deadlineAt, timeoutMs, startedAt);
  if (startedAt >= deadlineAt) {
    return {
      ok: false,
      status: 408,
      durationMs: 0,
      body: { error: "Ciclo de sincronização excedeu o deadline; execução adiada." },
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), effectiveTimeoutMs);
  try {
    const response = await fetchWithTimeout(`${baseUrl}/functions/v1/${functionName}`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${serviceKey}`,
        "apikey": serviceKey,
        "Content-Type": "application/json",
        // Internal functions that authenticate with the scoped cron secret
        // read it from this header. Sending it keeps the master service role
        // key out of the request path for those endpoints.
        ...(internalCronSecret ? { "x-cron-secret": internalCronSecret } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    }, effectiveTimeoutMs);
    const raw = await response.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = { response: raw.slice(0, 4000) };
    }
    const semanticFailure = parsed.success === false || parsed.ok === false || parsed.status === "partial" || parsed.status === "failed" || parsed.status === "blocked";
    return {
      // Some gateways normalize non-2xx function responses. Respect the
      // function's explicit success/ok contract as well as HTTP status.
      ok: response.ok && !semanticFailure,
      status: response.status,
      durationMs: Date.now() - startedAt,
      body: parsed,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      durationMs: Date.now() - startedAt,
      body: { error: error instanceof Error ? error.message : String(error) },
    };
  } finally {
    clearTimeout(timeout);
  }
}

function applyReportedFailure(result: FunctionResult, critical = true): FunctionResult {
  const body = result.body || {};
  const errors = Array.isArray(body.errors) ? body.errors : [];
  const failedAccounts = Number(body.failedAccounts ?? body.failed_accounts ?? 0);
  const skippedDisconnected = Number(body.skipped_disconnected ?? body.skippedDisconnected ?? 0);
  const accountErrors = Array.isArray(body.accounts)
    ? body.accounts.some((account: any) => Boolean(account?.error) || (Array.isArray(account?.errors) && account.errors.length > 0))
    : false;
  // skipped_disconnected is expected when the workspace retains historical
  // rows for disabled accounts. It is not a failure of the active-account
  // snapshot and must not make the five-minute run partial by itself.
  const hasReportedFailure = errors.length > 0 || failedAccounts > 0 || accountErrors;
  const nonSuccessStatus = critical
    ? ["partial", "failed", "blocked", "stale_snapshot"].includes(String(body.status || ""))
    : ["failed", "blocked", "stale_snapshot"].includes(String(body.status || ""));
  return hasReportedFailure || nonSuccessStatus ? { ...result, ok: false } : result;
}

type ValidSnapshot = {
  meta_insights: unknown;
  meta_leads: unknown;
  meta_hourly: unknown;
  rd: unknown;
  rd_metric_reconciliation: unknown;
  rd_resync: unknown;
  finished_at: string;
};

async function loadLastValidSnapshot(admin: any, targetDate?: string): Promise<ValidSnapshot | null> {
  // A failed/overlapping run must return the last terminal payload, not merely
  // claim that historical data was preserved. Keep the query best-effort so a
  // database hiccup cannot hide the original synchronization error.
  let query = admin
    .from("daily_incremental_sync_runs")
    .select("meta_insights,meta_leads,meta_hourly,rd,rd_metric_reconciliation,rd_resync,finished_at")
    .in("status", ["success", "partial"])
    .not("finished_at", "is", null)
    .order("finished_at", { ascending: false })
    .limit(1);
  if (targetDate) query = query.eq("target_date", targetDate);
  const { data, error } = await query.maybeSingle();
  return error || !data?.finished_at ? null : data as ValidSnapshot;
}

function snapshotResponse(snapshot: ValidSnapshot | null, reason: string): Record<string, unknown> {
  return {
    success: false,
    status: "stale_snapshot",
    reason,
    snapshot,
    last_snapshot: snapshot,
    last_valid_snapshot_at: snapshot?.finished_at ?? null,
    warning: snapshot
      ? "A sincronização não concluiu; exibindo o último snapshot válido."
      : "Não há dados disponíveis ainda",
  };
}

function aggregateMetaResults(
  results: Array<{ account_id: string; timezone: string; attribution_window: string; start_date: string; end_date: string; insights: FunctionResult; leads: FunctionResult; hourly: FunctionResult }>,
  key: "insights" | "leads" | "hourly",
): FunctionResult {
  const selected = results.map((result) => result[key]);
  const failed = selected.filter((result) => !result.ok);
  const errors = selected.flatMap((result) => {
    const values = [result.body?.error, result.body?.errors].filter(Boolean);
    return values.map((value) => typeof value === "string" ? value : JSON.stringify(value));
  });
  return {
    ok: selected.length > 0 && failed.length === 0,
    status: selected.length === 0 ? 204 : failed.length === selected.length ? 500 : failed.length > 0 ? 207 : 200,
    durationMs: selected.reduce((sum, result) => sum + result.durationMs, 0),
    body: {
      success: failed.length === 0,
      status: selected.length === 0 ? "skipped" : failed.length === 0 ? "success" : failed.length === selected.length ? "failed" : "partial",
      accounts: results.length,
      failed_accounts: failed.length,
      errors: errors.length ? errors : undefined,
      account_results: results.map((result) => ({
        account_id: result.account_id,
        requested_scope: {
          start_date: result.start_date,
          end_date: result.end_date,
          timezone: result.timezone,
          attribution_window: result.attribution_window,
        },
        ok: result[key].ok,
        status: result[key].body?.status,
        duration_ms: result[key].durationMs,
        error: result[key].body?.error || result[key].body?.errors,
      })),
    },
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
  deadlineAt = Number.POSITIVE_INFINITY,
): Promise<R[]> {
  const results: R[] = [];
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length && Date.now() < deadlineAt) {
      const index = nextIndex++;
      results[index] = await mapper(items[index]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results.filter((result): result is R => result !== undefined);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceKey, { global: { fetch: fetchSupabaseWithTimeout } });
  const authHeader = req.headers.get("Authorization") || "";
  const isService = authHeader === `Bearer ${serviceKey}`;
  const cronSecret = req.headers.get("x-cron-secret");

  if (!isService) {
    // Reject anonymous requests before touching Postgres. Besides avoiding an
    // unnecessary database round-trip, this keeps the public smoke endpoint
    // deterministic when the database is under load. Requests with a secret
    // still go through server-side verification below.
    if (!cronSecret) {
      return new Response(
        JSON.stringify({ error: "Unauthorized cron request" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
    const { data: secretIsValid, error: secretError } = await admin.rpc(
      "verify_daily_incremental_sync_secret",
      { candidate: cronSecret },
    );
    if (secretError || secretIsValid !== true) {
      return new Response(
        JSON.stringify({ error: "Unauthorized cron request" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
  }

  const requestBody = await req.json().catch(() => ({}));
  const deadlineAt = Date.now() + DAILY_SYNC_DEADLINE_MS;
  // Do not let a slow provider create an unbounded pile of overlapping runs.
  // Mark only genuinely stale rows as failed; a recent running row owns the
  // current watermark and must finish before another window starts.
  await admin
    .from("daily_incremental_sync_runs")
    .update({ status: "failed", finished_at: new Date().toISOString(), error_message: "Execução excedeu o tempo máximo e foi encerrada pelo próximo ciclo." })
    .eq("status", "running")
    .lt("started_at", new Date(Date.now() - 30 * 60_000).toISOString());
  const { data: activeRun } = await admin
    .from("daily_incremental_sync_runs")
    .select("id,started_at")
    .eq("status", "running")
    .gte("started_at", new Date(Date.now() - 30 * 60_000).toISOString())
    .limit(1)
    .maybeSingle();
  if (activeRun) {
    const snapshot = await loadLastValidSnapshot(admin);
    return new Response(JSON.stringify({ ...snapshotResponse(snapshot, "Já existe uma sincronização incremental em andamento."), runId: activeRun.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const requestedDate = requestBody?.targetDate ?? requestBody?.target_date;
  const now = new Date();
  let syncWindow: SyncWindow;
  if (isService && isIsoDate(requestedDate)) {
    syncWindow = dateWindow(requestedDate);
    syncWindow.mode = "manual";
  } else {
    const { data: previousRun } = await admin
      .from("daily_incremental_sync_runs")
      .select("window_end,finished_at")
      .in("status", ["success", "partial"])
      .not("window_end", "is", null)
      .not("finished_at", "is", null)
      .order("window_end", { ascending: false })
      .limit(1)
      .maybeSingle();
    syncWindow = incrementalWindow(now, previousRun?.window_end);
  }
  const targetDate = syncWindow.startDate;
  const triggerSource = isService ? "service_role" : "pg_cron";
  const startedAt = new Date().toISOString();

  const { data: run, error: runError } = await admin
    .from("daily_incremental_sync_runs")
    .insert({
      target_date: targetDate,
      window_start: syncWindow.start.toISOString(),
      window_end: syncWindow.end.toISOString(),
      sync_mode: syncWindow.mode,
      trigger_source: triggerSource,
      status: "running",
      started_at: startedAt,
    })
    .select("id")
    .single();

  if (runError) {
    if (runError.code === "23505") {
      const snapshot = await loadLastValidSnapshot(admin, targetDate);
      return new Response(JSON.stringify(snapshotResponse(snapshot, "Outra execução assumiu a janela incremental.")), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const snapshot = await loadLastValidSnapshot(admin, targetDate);
    return new Response(JSON.stringify(snapshotResponse(snapshot, runError.message)), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const syncRunId = await startSyncExecution(admin, {
    provider: "daily",
    triggerSource,
    scopeKey: `${targetDate}:${syncWindow.mode}`,
    scope: {
      target_date: targetDate,
      window_start: syncWindow.start.toISOString(),
      window_end: syncWindow.end.toISOString(),
      sync_mode: syncWindow.mode,
    },
  });

  try {
    // Process a rotating, bounded batch of authorized live connections. The
    // old all-accounts fan-out retried blocked/read-only rows, hit Edge rate
    // limits, and repeatedly timed out before later accounts got their leads.
    const { data: allConnectedMetaAccounts, error: metaAccountsError } = await admin
      .from("ad_accounts")
      .select("id,timezone_name,attribution_window,connection_status,oauth_health_status,last_sync_error_code,last_sync_attempt_at,last_sync_success_at")
      .in("connection_status", ["connected", "error", "unknown"]);
    if (metaAccountsError) throw metaAccountsError;
    const recoverableMetaAccounts = (allConnectedMetaAccounts || []).filter((account: any) =>
      account.connection_status === "connected"
      || (["error", "unknown"].includes(String(account.connection_status || ""))
        && ![10, 100, 190, 200].includes(Number(account.last_sync_error_code))),
    );

    const metaAccountBatch = selectMetaAccountSyncBatch(
      recoverableMetaAccounts as any[],
      META_ACCOUNT_BATCH_SIZE,
    );
    const metaAccounts = metaAccountBatch.selected;
    const metaAccountResults = await mapWithConcurrency(metaAccounts, META_ACCOUNT_CONCURRENCY, async (account: any) => {
      const timezone = String(account.timezone_name || "America/Sao_Paulo");
      const attributionWindow = String(account.attribution_window || "account_default");
      // The short worker watermark is not a Meta attribution window: provider
      // results can be revised days after delivery. Re-read each account's
      // inclusive civil dates covered by its configured attribution window.
      const accountDateRange = syncWindow.mode === "incremental"
        ? resolveMetaLookbackDateRange(now, timezone, attributionWindow)
        : { startDate: syncWindow.startDate, endDate: syncWindow.endDate };
      const campaignScope = "all-campaigns";
      const scopePayload = {
        ad_account_id: account.id,
        campaign_scope: campaignScope,
        start_date: accountDateRange.startDate,
        end_date: accountDateRange.endDate,
        timezone,
        attribution_window: attributionWindow,
        status: "running",
        last_started_at: startedAt,
        covered: false,
        last_error: null,
        updated_at: startedAt,
      };
      await admin.from("meta_sync_scope_state").upsert(scopePayload, {
        onConflict: "ad_account_id,campaign_scope,start_date,end_date,timezone,attribution_window",
      });

      const accountScope = { adAccountIds: [account.id] };
      const insights = applyReportedFailure(await callFunction(supabaseUrl, serviceKey, "sync-meta-insights", {
        ...accountScope,
        startDate: accountDateRange.startDate,
        endDate: accountDateRange.endDate,
        timezone,
        attributionWindow,
        incremental: true,
        includeBreakdowns: false,
        triggerSource: "five_minute_incremental",
      }, 45_000, "", deadlineAt));
      const leads = insights.ok
        ? applyReportedFailure(await callFunction(supabaseUrl, serviceKey, "sync-meta-leads", {
          ...accountScope,
          ...buildLeadSyncWindow(syncWindow),
          triggerSource: "five_minute_incremental",
        }, 45_000, "", deadlineAt), false)
        : { ok: false, status: 0, durationMs: 0, body: { error: "Insights parcial; leads preservados do último snapshot válido." } };
      const hourly = insights.ok
        ? applyReportedFailure(await callFunction(supabaseUrl, serviceKey, "sync-meta-hourly", {
          ...accountScope,
          startDate: accountDateRange.startDate,
          endDate: accountDateRange.endDate,
          timezone,
          attributionWindow,
          triggerSource: "five_minute_incremental",
        }, 45_000, "", deadlineAt), false)
        : { ok: false, status: 0, durationMs: 0, body: { error: "Insights parcial; hourly preservado do último snapshot válido." } };
      const accountOk = insights.ok;
      const accountErrors = [insights.body?.error, insights.body?.errors, leads.body?.error, leads.body?.errors, hourly.body?.error, hourly.body?.errors]
        .filter(Boolean).map((value) => typeof value === "string" ? value : JSON.stringify(value)).join("; ") || null;
      const finished = new Date().toISOString();
      await admin.from("meta_sync_scope_state").update({
        status: accountOk ? "success" : "partial",
        last_finished_at: finished,
        last_success_at: accountOk ? finished : undefined,
        last_valid_snapshot_at: accountOk ? finished : undefined,
        last_error: accountErrors,
        covered: accountOk,
        updated_at: finished,
      }).eq("ad_account_id", account.id).eq("campaign_scope", campaignScope)
        .eq("start_date", accountDateRange.startDate).eq("end_date", accountDateRange.endDate)
        .eq("timezone", timezone).eq("attribution_window", attributionWindow);
      return { account_id: account.id, timezone, attribution_window: attributionWindow, start_date: accountDateRange.startDate, end_date: accountDateRange.endDate, insights, leads, hourly };
    }, deadlineAt);
    const deferredMetaAccounts = metaAccounts.length - metaAccountResults.length;
    const metaInsights = aggregateMetaResults(metaAccountResults, "insights");
    const metaLeads = aggregateMetaResults(metaAccountResults, "leads");
    const metaHourly = aggregateMetaResults(metaAccountResults, "hourly");
    const connectedAccountsTotal = recoverableMetaAccounts.length;
    // Include selected accounts that could not start before the deadline in
    // coverage metadata; otherwise a deadline partial would claim zero
    // deferred accounts whenever the rotation batch itself was not full.
    const totalDeferredMetaAccounts = metaAccountBatch.deferred.length + deferredMetaAccounts;
    const metaInsightsWithCoverage = markDeferredMetaAccountCoverage(metaInsights, connectedAccountsTotal, metaAccountResults.length, totalDeferredMetaAccounts);
    const metaLeadsWithCoverage = markDeferredMetaAccountCoverage(metaLeads, connectedAccountsTotal, metaAccountResults.length, totalDeferredMetaAccounts);
    const metaHourlyWithCoverage = markDeferredMetaAccountCoverage(metaHourly, connectedAccountsTotal, metaAccountResults.length, totalDeferredMetaAccounts);

    const rdConnections = await listAuthorizedRDConnections(admin);
    const ownerIds = Array.from(new Set(rdConnections.map((row) => String(row.user_id))));
    let rdTargets: RdTarget[] = [];
    let duplicateMappingCount = 0;
    if (ownerIds.length) {
      const { data: funnels, error: funnelsError } = await admin
        .from("rd_funnels")
        .select("id,user_id,rd_connection_id,name,rd_funnel_id")
        .in("rd_connection_id", rdConnections.map((connection) => connection.id))
        .eq("is_active", true)
        .not("rd_funnel_id", "is", null);
      if (funnelsError) throw funnelsError;
      const candidates = (funnels ?? []) as RdTarget[];
      // Process every active local mapping. A duplicate external funnel ID is
      // an audit problem, but selecting one mapping based on local row counts
      // silently discarded an entire account/funnel from reconciliation.
      rdTargets = candidates;
      const duplicateTargets = candidates.filter((funnel, index) => candidates.some((other, otherIndex) => otherIndex < index && other.rd_connection_id === funnel.rd_connection_id && other.rd_funnel_id === funnel.rd_funnel_id));
      duplicateMappingCount = duplicateTargets.length;
      if (duplicateTargets.length > 0) {
        console.warn("Duplicate local RD funnel mappings detected", duplicateTargets.map((funnel) => ({ id: funnel.id, rd_funnel_id: funnel.rd_funnel_id, name: funnel.name })));
      }
    }

    // A connection can own many funnels. Running all of them in one request
    // made the five-minute worker exceed its gateway budget and caused the
    // next cycle to mark it failed. Rotate one funnel per connection; the
    // least-recently-attempted funnel gets the next turn and the cursor inside
    // rd-sync-deals resumes any unfinished provider page.
    const scopeStates = rdTargets.length
      ? await admin
        .from("rd_sync_scope_state")
        .select("funnel_id,last_attempt_at")
        .in("funnel_id", rdTargets.map((target) => target.id))
        .eq("start_date", syncWindow.startDate)
        .eq("end_date", syncWindow.endDate)
      : { data: [], error: null };
    if (scopeStates.error) throw scopeStates.error;
    const lastAttemptByFunnel = new Map<string, string | null>();
    for (const state of (scopeStates.data || []) as Array<{ funnel_id: string; last_attempt_at: string | null }>) {
      const previous = lastAttemptByFunnel.get(state.funnel_id);
      if (!previous || (state.last_attempt_at && state.last_attempt_at > previous)) {
        lastAttemptByFunnel.set(state.funnel_id, state.last_attempt_at);
      }
    }
    const rotatedRdTargets = selectRotatingRDSyncTargets(rdTargets, lastAttemptByFunnel);
    const deferredRdTargets = rdTargets.length - rotatedRdTargets.length;
    const targetsByConnection = Array.from(rotatedRdTargets.reduce((groups, target) => {
      const key = target.rd_connection_id || `legacy:${target.user_id}`;
      const group = groups.get(key) || [];
      group.push(target);
      groups.set(key, group);
      return groups;
    }, new Map<string, RdTarget[]>()).values());
    const syncTarget = async (funnel: RdTarget) => {
      const result = await callFunction(
        supabaseUrl,
        serviceKey,
        "rd-sync-deals",
        {
          funnel_id: funnel.id,
          service_user_id: funnel.user_id,
          cron_trigger: true,
          analytics_mode: true,
          start_date: syncWindow.startDate,
          end_date: syncWindow.endDate,
          trigger_source: "five_minute_incremental",
          rd_connection_id: funnel.rd_connection_id,
        },
        120_000,
        "",
        deadlineAt,
      );
      return {
        funnelId: funnel.id,
        funnelName: funnel.name,
        userId: funnel.user_id,
        ...result,
      };
    };
    // Funnels within one connection stay serialized. Independent RD
    // connections may progress in bounded parallel batches, keeping the
    // complete cycle below the pg_net five-minute response budget.
    const groupedResults = await mapWithConcurrency(
      targetsByConnection,
      RD_CONNECTION_CONCURRENCY,
      async (group) => {
        const results = [];
        for (const funnel of group) {
          if (Date.now() >= deadlineAt) break;
          results.push(await syncTarget(funnel));
        }
        return results;
      },
      deadlineAt,
    );
    const rdResults = groupedResults.flat();

    // Stage changes on existing deals arrive through the RD webhook. The
    // heavyweight open-deal reconciliation is intentionally opt-in so it
    // cannot block the five-minute watermark window or create overlapping runs.
    // It can still be requested explicitly by an authenticated service call.
    const runHeavyResync = requestBody?.include_resync === true && isService;
    const rdResync = runHeavyResync
      ? await callFunction(
        supabaseUrl,
        serviceKey,
        "rd-resync-cron",
        { trigger: "explicit_incremental_resync" },
        45_000,
        "",
        deadlineAt,
      )
      : {
        ok: true,
        status: 204,
        durationMs: 0,
        body: { skipped: "heavy_resync_requires_explicit_service_request" },
      };
    const rdFailed = rdResults.filter((result) => !result.ok);
    const internalCronSecret = await resolveInternalCronSecret(admin);
    const rdMetricReconciliation = await callFunction(
      supabaseUrl,
      serviceKey,
      "rd-reconcile-metrics",
      { run_id: run.id, trigger_source: "five_minute_incremental" },
      // Metrics reconciliation is auxiliary to the canonical snapshots. A
      // slow audit must not hold the whole five-minute worker past the
      // gateway's 150s idle limit; the next cycle can retry it safely.
      5_000,
      internalCronSecret,
      deadlineAt,
    );
    // Insights is the primary KPI snapshot. Leads/forms and hourly remain
    // observable auxiliary blocks and are retried without downgrading valid
    // daily investment/delivery data to a global partial state.
    const allSourcesHealthy = metaInsightsWithCoverage.ok && rdResync.ok && rdMetricReconciliation.ok && rdFailed.length === 0 && duplicateMappingCount === 0;
    const deadlineDeferred = deferredMetaAccounts > 0 || Date.now() >= deadlineAt;
    // A bounded cycle is intentionally partial while another RD funnel waits
    // its turn. It is observable without counting as a terminal failure.
    const allOk = allSourcesHealthy && deferredRdTargets === 0 && deferredMetaAccounts === 0 && !deadlineDeferred;
    const status = allOk ? "success" : "partial";
    const finishedAt = new Date().toISOString();

    const rdSummary = {
      requested: rdResults.length,
      succeeded: rdResults.length - rdFailed.length,
      failed: rdFailed.length,
      deferred: deferredRdTargets,
      selected: rotatedRdTargets.length,
      total_active: rdTargets.length,
      duplicate_mappings: duplicateMappingCount,
      results: rdResults,
    };
    const { error: runUpdateError } = await admin
      .from("daily_incremental_sync_runs")
      .update({
        status,
        finished_at: finishedAt,
        meta_insights: metaInsightsWithCoverage,
        meta_leads: metaLeadsWithCoverage,
        meta_hourly: metaHourlyWithCoverage,
        rd: rdSummary,
        rd_metric_reconciliation: rdMetricReconciliation,
        rd_resync: rdResync,
        error_message: allOk
          ? null
          : deadlineDeferred
            ? "Deadline do ciclo atingido; itens restantes foram adiados para a próxima rodada."
            : deferredRdTargets > 0 && allSourcesHealthy
              ? `Ciclo limitado: ${deferredRdTargets} funil(is) RD aguardam a próxima rodada.`
              : "Uma ou mais fontes concluíram com erro; consulte os detalhes da execução.",
      })
      // Fence a stale owner: once the next cycle closes this row, an older
      // invocation must not be able to overwrite its terminal state.
      .eq("id", run.id)
      .eq("status", "running");
    if (runUpdateError) throw runUpdateError;

    await finishSyncExecution(admin, syncRunId, {
      status,
      success: allOk,
      error: allOk ? null : deadlineDeferred
        ? "Deadline do ciclo atingido; itens restantes foram adiados para a próxima rodada."
        : deferredRdTargets > 0 && allSourcesHealthy
          ? `Ciclo limitado: ${deferredRdTargets} funil(is) RD aguardam a próxima rodada.`
          : "Uma ou mais fontes concluíram com erro; consulte os detalhes da execução.",

      warnings: [
        metaLeadsWithCoverage.body?.errors,
        metaHourlyWithCoverage.body?.errors,
        deferredMetaAccounts > 0 ? `${deferredMetaAccounts} conta(s) Meta adiadas para a próxima rodada.` : null,
        deferredRdTargets > 0 ? `${deferredRdTargets} funil(is) RD adiados para a próxima rodada.` : null,
        duplicateMappingCount > 0 ? `${duplicateMappingCount} mapeamento(s) RD duplicado(s).` : null,
      ].filter(Boolean),
      recordsUpserted: Number(metaInsightsWithCoverage.body?.upserted || 0) + Number(metaLeadsWithCoverage.body?.upserted || 0),
    });

    return new Response(
      JSON.stringify({
        success: allOk,
        status,
        sync_run_id: syncRunId,
        targetDate,
        windowStart: syncWindow.start.toISOString(),
        windowEnd: syncWindow.end.toISOString(),
        syncMode: syncWindow.mode,
        timezone: "America/Sao_Paulo",
        historicalDataPreserved: true,
        meta: { insights: metaInsightsWithCoverage, leads: metaLeadsWithCoverage },
        hourly: metaHourlyWithCoverage,
        rd: rdSummary,
        rdMetricReconciliation: rdMetricReconciliation,
        rdResync,
      }),
      {
        // Partial coverage is a valid structured result. Return it as JSON
        // with HTTP 200 so callers can read errors, coverage and snapshots.
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : (typeof error === "object" && error !== null
        ? JSON.stringify(error)
        : String(error));
    await admin
      .from("daily_incremental_sync_runs")
      .update({
        status: "failed",
        finished_at: new Date().toISOString(),
        error_message: message,
      })
      // Keep the failure path fenced as well; a stale invocation must not
      // resurrect or overwrite a row already closed by a newer cycle.
      .eq("id", run.id)
      .eq("status", "running");
    await finishSyncExecution(admin, syncRunId, { status: "failed", error: message });
    const snapshot = await loadLastValidSnapshot(admin, targetDate);

    return new Response(JSON.stringify({
      ...snapshotResponse(snapshot, message),
      targetDate,
      windowStart: syncWindow.start.toISOString(),
      windowEnd: syncWindow.end.toISOString(),
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
