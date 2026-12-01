import type { PersistedSnapshot } from "./metaSnapshot";

export interface MetaTrafficSnapshotScope {
  userId?: string | null;
  accountIds: string[];
  campaignIds?: string[];
  startDate: string;
  endDate: string;
  timezone?: string | null;
  attributionWindow?: string | null;
  attributionWindowsByAccount?: Record<string, string>;
}

interface SnapshotStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const MAX_SNAPSHOT_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function canonicalScope(scope: MetaTrafficSnapshotScope) {
  return {
    userId: scope.userId || null,
    accounts: Array.from(new Set(scope.accountIds.filter(Boolean))).sort(),
    campaigns: Array.from(new Set((scope.campaignIds || []).filter(Boolean))).sort(),
    startDate: scope.startDate,
    endDate: scope.endDate,
    attributionWindow: scope.attributionWindow || null,
    attributionWindowsByAccount: Object.fromEntries(
      Object.entries(scope.attributionWindowsByAccount || {}).sort(([left], [right]) => left.localeCompare(right)),
    ),
    timezone: scope.timezone || null,
  };
}

export function buildMetaTrafficSnapshotScopeKey(scope: MetaTrafficSnapshotScope): string {
  return JSON.stringify(canonicalScope(scope));
}

export function buildMetaTrafficSnapshotCacheKey(scope: MetaTrafficSnapshotScope): string {
  if (!scope.userId) return "";
  return `growdash:meta-traffic-snapshot:${scope.userId}:${encodeURIComponent(buildMetaTrafficSnapshotScopeKey(scope))}`;
}

export function readMetaTrafficSnapshot<T>(
  storage: SnapshotStorage,
  cacheKey: string,
  scopeKey: string,
): T | undefined {
  if (!cacheKey) return undefined;
  try {
    const raw = storage.getItem(cacheKey);
    if (!raw) return undefined;
    const snapshot = JSON.parse(raw) as PersistedSnapshot<T>;
    if (!snapshot || snapshot.scopeKey !== scopeKey || snapshot.value == null) return undefined;
    const savedAt = new Date(snapshot.savedAt).getTime();
    const age = Date.now() - savedAt;
    if (!Number.isFinite(savedAt) || age < 0 || age > MAX_SNAPSHOT_AGE_MS) return undefined;
    return snapshot.value;
  } catch {
    return undefined;
  }
}

export function writeMetaTrafficSnapshot<T>(
  storage: SnapshotStorage,
  cacheKey: string,
  scopeKey: string,
  value: T,
  usable: boolean,
): void {
  if (!cacheKey || !usable) return;
  try {
    storage.setItem(cacheKey, JSON.stringify({ scopeKey, savedAt: new Date().toISOString(), value }));
  } catch {
    // Local persistence is display-only and must never interrupt the dashboard.
  }
}
