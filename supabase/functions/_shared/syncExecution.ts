import { classifySyncErrorCode, classifySyncStatus, SYNC_CONTRACT_VERSION, type SyncProvider } from "../../../src/lib/syncContract.ts";
import { SYNC_EXECUTION_MAX_AGE_MS, classifyAbandonedExecution } from "../../../src/lib/syncReliabilityPolicy.ts";
import { aggregateSyncStatus } from "../../../src/lib/syncExecutionStatus.ts";
import { redactSyncErrorMessage } from "../../../src/lib/syncErrorRedaction.ts";
import { captureSyncSentryEvent } from "./sentrySync.ts";

export type SyncExecutionContext = {
  userId?: string | null;
  provider: SyncProvider;
  triggerSource: string;
  scopeKey: string;
  scope?: Record<string, unknown>;
  codeVersion?: string | null;
};

const SYNC_SCOPE_ARRAY_KEYS = new Set(["ad_account_ids", "campaign_ids", "event_types"]);
const SYNC_SCOPE_STRING_KEYS = new Set([
  "start_date",
  "end_date",
  "recent_start_at",
  "recent_end_at",
  "target_date",
  "window_start",
  "window_end",
  "attribution_window",
  "timezone",
  "sync_mode",
]);
const SYNC_SCOPE_NUMBER_KEYS = new Set(["event_count"]);
const SYNC_SCOPE_MAX_STRING_LENGTH = 128;
const SYNC_SCOPE_MAX_ARRAY_ITEMS = 100;

export function normalizeSyncScope(scope: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(scope || {})) {
    if (SYNC_SCOPE_ARRAY_KEYS.has(key) && Array.isArray(value)) {
      normalized[key] = value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim().slice(0, SYNC_SCOPE_MAX_STRING_LENGTH))
        .filter(Boolean)
        .slice(0, SYNC_SCOPE_MAX_ARRAY_ITEMS);
      continue;
    }
    if (SYNC_SCOPE_STRING_KEYS.has(key) && typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed && trimmed.length <= SYNC_SCOPE_MAX_STRING_LENGTH) normalized[key] = trimmed;
      continue;
    }
    if (SYNC_SCOPE_NUMBER_KEYS.has(key) && typeof value === "number" && Number.isFinite(value)) {
      normalized[key] = Math.max(0, Math.min(100_000, Math.trunc(value)));
    }
  }
  return normalized;
}

async function closeAbandonedSyncExecutions(admin: any) {
  const cutoff = new Date(Date.now() - SYNC_EXECUTION_MAX_AGE_MS).toISOString();
  const { data: abandoned, error } = await admin
    .from("sync_execution_runs")
    .select("id,last_valid_snapshot_at,started_at")
    .eq("status", "running")
    .lt("started_at", cutoff)
    .limit(100);
  if (error) throw error;
  for (const run of abandoned || []) {
    const outcome = classifyAbandonedExecution(run.last_valid_snapshot_at);
    await admin
      .from("sync_execution_runs")
      .update({
        status: outcome.status,
        finished_at: new Date().toISOString(),
        error_code: outcome.errorCode,
        error_message: "Execução excedeu o prazo máximo; snapshot anterior preservado quando disponível.",
        warnings: ["Execução encerrada automaticamente após exceder o prazo máximo."],
      })
      .eq("id", run.id)
      .eq("status", "running");
  }
}

export async function startSyncExecution(admin: any, context: SyncExecutionContext): Promise<string | null> {
  try {
    await closeAbandonedSyncExecutions(admin);
    const { data, error } = await admin.from("sync_execution_runs").insert({
      user_id: context.userId || null,
      provider: context.provider,
      trigger_source: context.triggerSource,
      scope_key: context.scopeKey,
      scope: normalizeSyncScope(context.scope),
      contract_version: SYNC_CONTRACT_VERSION,
      code_version: context.codeVersion || Deno.env.get("GIT_SHA") || null,
      status: "running",
    }).select("id").single();
    if (error) throw error;
    return data?.id ? String(data.id) : null;
  } catch (error) {
    console.error("sync_execution_start_failed", { provider: context.provider, scope_key: context.scopeKey, error: redactSyncErrorMessage(error, 500) });
    await captureSyncSentryEvent({
      provider: context.provider,
      status: "failed",
      errorCode: classifySyncErrorCode(error),
      errorMessage: redactSyncErrorMessage(error),
      triggerSource: context.triggerSource,
      scopeKey: context.scopeKey,
      codeVersion: context.codeVersion || Deno.env.get("GIT_SHA"),
    });
    return null;
  }
}

export async function finishSyncExecution(admin: any, syncRunId: string | null, outcome: {
  status?: string | null;
  success?: boolean | null;
  error?: unknown;
  warnings?: unknown;
  lastValidSnapshotAt?: string | null;
  retryCount?: number;
  recordsRead?: number;
  recordsUpserted?: number;
}) {
  if (!syncRunId) return;
  const status = classifySyncStatus(outcome);
  const errorCode = outcome.error ? classifySyncErrorCode(outcome.error) : null;
  let executionContext: any = null;
  try {
    const { data } = await admin.from("sync_execution_runs").select("provider,trigger_source,scope_key,code_version,started_at").eq("id", syncRunId).maybeSingle();
    executionContext = data || null;
  } catch {
    // The terminal update remains authoritative even if context enrichment is unavailable.
  }
  console.log("sync_execution_finished", {
    sync_run_id: syncRunId,
    status,
    error_code: errorCode,
    contract_version: SYNC_CONTRACT_VERSION,
    retry_count: Number(outcome.retryCount || 0),
    records_read: Number(outcome.recordsRead || 0),
    records_upserted: Number(outcome.recordsUpserted || 0),
  });
  try {
    const { error } = await admin.from("sync_execution_runs").update({
      status,
      finished_at: new Date().toISOString(),
      last_valid_snapshot_at: outcome.lastValidSnapshotAt || null,
      retry_count: Math.max(0, Number(outcome.retryCount || 0)),
      records_read: Math.max(0, Number(outcome.recordsRead || 0)),
      records_upserted: Math.max(0, Number(outcome.recordsUpserted || 0)),
      error_code: errorCode,
      error_message: outcome.error ? redactSyncErrorMessage(outcome.error, 2_000) : null,
      warnings: Array.isArray(outcome.warnings) ? outcome.warnings.slice(0, 50) : outcome.warnings ? [outcome.warnings] : [],
    }).eq("id", syncRunId);
    if (error) throw error;
  } catch (error) {
    console.error("sync_execution_finish_failed", { sync_run_id: syncRunId, error: redactSyncErrorMessage(error, 500) });
  }
  if (status !== "success") {
    await captureSyncSentryEvent({
      syncRunId,
      provider: executionContext?.provider || "unknown",
      status,
      errorCode,
      errorMessage: outcome.error ? redactSyncErrorMessage(outcome.error) : null,
      triggerSource: executionContext?.trigger_source || null,
      scopeKey: executionContext?.scope_key || null,
      codeVersion: executionContext?.code_version || Deno.env.get("GIT_SHA"),
      durationMs: executionContext?.started_at ? Math.max(0, Date.now() - new Date(executionContext.started_at).getTime()) : null,
      retryCount: outcome.retryCount,
      recordsRead: outcome.recordsRead,
      recordsUpserted: outcome.recordsUpserted,
    });
  }
}

export { aggregateSyncStatus } from "../../../src/lib/syncExecutionStatus.ts";
