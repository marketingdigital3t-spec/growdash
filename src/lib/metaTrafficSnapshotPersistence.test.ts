import { describe, expect, it } from "vitest";
import {
  buildMetaTrafficSnapshotCacheKey,
  buildMetaTrafficSnapshotScopeKey,
  readMetaTrafficSnapshot,
  writeMetaTrafficSnapshot,
} from "./metaTrafficSnapshot";

const scope = {
  userId: "user-1",
  accountIds: ["account-2", "account-1"],
  campaignIds: ["campaign-2", "campaign-1"],
  startDate: "2026-11-01",
  endDate: "2026-11-30",
  timezone: "America/Sao_Paulo",
  attributionWindow: "7d_click",
  attributionWindowsByAccount: { "account-1": "7d_click", "account-2": "1d_click" },
};

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

describe("persistência do snapshot Meta", () => {
  it("grava e reidrata um snapshot para o escopo canônico idêntico", () => {
    const storage = createStorage();
    const scopeKey = buildMetaTrafficSnapshotScopeKey(scope);
    const cacheKey = buildMetaTrafficSnapshotCacheKey(scope);
    const metrics = { available: true, spend: 125.5, leads: 9 };

    writeMetaTrafficSnapshot(storage, cacheKey, scopeKey, metrics, true);

    expect(readMetaTrafficSnapshot<typeof metrics>(storage, cacheKey, scopeKey)).toEqual(metrics);
  });

  it("não reaproveita snapshot de usuário, conta, campanha ou período diferente", () => {
    const storage = createStorage();
    const scopeKey = buildMetaTrafficSnapshotScopeKey(scope);
    const cacheKey = buildMetaTrafficSnapshotCacheKey(scope);
    writeMetaTrafficSnapshot(storage, cacheKey, scopeKey, { available: true, spend: 125.5 }, true);

    expect(readMetaTrafficSnapshot(storage, cacheKey, buildMetaTrafficSnapshotScopeKey({ ...scope, userId: "user-2" }))).toBeUndefined();
    expect(readMetaTrafficSnapshot(storage, buildMetaTrafficSnapshotCacheKey({ ...scope, accountIds: ["account-3"] }), buildMetaTrafficSnapshotScopeKey({ ...scope, accountIds: ["account-3"] }))).toBeUndefined();
    expect(readMetaTrafficSnapshot(storage, cacheKey, buildMetaTrafficSnapshotScopeKey({ ...scope, campaignIds: ["campaign-3"] }))).toBeUndefined();
    expect(readMetaTrafficSnapshot(storage, cacheKey, buildMetaTrafficSnapshotScopeKey({ ...scope, endDate: "2026-12-01" }))).toBeUndefined();
  });

  it("mantém o último snapshot válido quando o retorno atual é vazio", () => {
    const storage = createStorage();
    const scopeKey = buildMetaTrafficSnapshotScopeKey(scope);
    const cacheKey = buildMetaTrafficSnapshotCacheKey(scope);
    const validSnapshot = { available: true, spend: 125.5 };
    writeMetaTrafficSnapshot(storage, cacheKey, scopeKey, validSnapshot, true);
    const beforeEmptyResponse = storage.getItem(cacheKey);
    writeMetaTrafficSnapshot(storage, cacheKey, scopeKey, { available: false, spend: 0 }, false);

    expect(storage.getItem(cacheKey)).toBe(beforeEmptyResponse);
    expect(readMetaTrafficSnapshot(storage, cacheKey, scopeKey)).toEqual(validSnapshot);
  });

  it("não hidrata snapshot com timestamp no futuro", () => {
    const storage = createStorage();
    const scopeKey = buildMetaTrafficSnapshotScopeKey(scope);
    const cacheKey = buildMetaTrafficSnapshotCacheKey(scope);
    storage.setItem(cacheKey, JSON.stringify({ scopeKey, savedAt: new Date(Date.now() + 60_000).toISOString(), value: { available: true, spend: 125.5 } }));

    expect(readMetaTrafficSnapshot(storage, cacheKey, scopeKey)).toBeUndefined();
  });
});
