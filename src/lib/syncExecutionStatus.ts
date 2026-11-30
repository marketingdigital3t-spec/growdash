import type { SyncStatus } from "./syncContract.ts";

const KNOWN_STATUSES = new Set<Exclude<SyncStatus, "running">>([
  "success",
  "partial",
  "stale",
  "failed",
  "blocked",
]);

export function aggregateSyncStatus(statuses: Array<string | null | undefined>): Exclude<SyncStatus, "running"> {
  const normalized = statuses.map((status) => String(status || "").toLowerCase());
  if (normalized.includes("blocked")) return "blocked";
  if (normalized.includes("failed") || normalized.includes("error")) return "failed";
  if (normalized.length === 0 || normalized.some((status) => !KNOWN_STATUSES.has(status as Exclude<SyncStatus, "running">) && status !== "stale_snapshot")) return "failed";
  if (normalized.includes("partial")) return "partial";
  if (normalized.includes("stale") || normalized.includes("stale_snapshot")) return "stale";
  return "success";
}
