import { describe, expect, it } from "vitest";
import { resolveMetaLoadingState } from "./metaLoading";
import { resolveMetaSnapshotDuringRefresh } from "./metaSnapshot";

/**
 * Contrato do deadline visual: passados 4500ms (META_VISUAL_DEADLINE_MS) o
 * estado de loading do núcleo precisa resolver, senão a tela fica em
 * "Sincronizando…" para sempre.
 */
describe("metaLoadingDeadline", () => {
  it("loading do núcleo resolve quando existe snapshot utilizável", () => {
    const state = resolveMetaLoadingState({
      insightsPending: true,
      accountsPending: false,
      coveragePending: true,
      actionsPending: true,
      breakdownsPending: true,
      hasUsableSnapshot: true,
    });
    // Com snapshot utilizável, o loading principal nunca bloqueia a pintura.
    expect(state.isLoading).toBe(false);
  });

  it("sem snapshot utilizável, o loading principal assume", () => {
    const state = resolveMetaLoadingState({
      insightsPending: true,
      accountsPending: false,
      coveragePending: false,
      actionsPending: false,
      breakdownsPending: false,
      hasUsableSnapshot: false,
    });
    expect(state.isLoading).toBe(true);
  });

  it("consultas auxiliares não seguram o loading principal", () => {
    const state = resolveMetaLoadingState({
      insightsPending: false,
      accountsPending: false,
      coveragePending: true,
      actionsPending: true,
      breakdownsPending: true,
      hasUsableSnapshot: false,
    });
    expect(state.isLoading).toBe(false);
    expect(state.auxiliaryLoading).toBe(true);
  });

  it("snapshot preservado durante refresh do mesmo escopo", () => {
    const resolution = resolveMetaSnapshotDuringRefresh({
      current: { value: 0 },
      previous: { value: 42 },
      isRefreshing: true,
      sameScope: true,
      previousUsable: true,
    });
    expect(resolution.preserved).toBe(true);
    expect(resolution.value).toEqual({ value: 42 });
  });

  it("troca de escopo não preserva snapshot anterior", () => {
    const resolution = resolveMetaSnapshotDuringRefresh({
      current: { value: 0 },
      previous: { value: 42 },
      isRefreshing: true,
      sameScope: false,
      previousUsable: true,
    });
    expect(resolution.preserved).toBe(false);
    expect(resolution.value).toEqual({ value: 0 });
  });
});
