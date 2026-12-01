import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolvePersistedSnapshot, type PersistedSnapshot } from "./metaSnapshot";
import { readLocalCache, writeLocalCache } from "./localCache";
import { resolveMetaLoadingState } from "./metaLoading";
import { withRequestTimeout } from "./resilience";

/**
 * Regressao: quando a API falha, a tela deve manter o ultimo snapshot persistido,
 * nunca exibir zero fabricado, respeitar o timeout de 15s (RD) e mostrar estado
 * vazio quando nao ha snapshot nem dados.
 *
 * Segue o padrao de FakeStorage de src/lib/localCache.test.ts (L14-46) para
 * simular localStorage sem renderizar React nem tocar o DOM.
 */

class FakeStorage {
  private data = new Map<string, string>();
  public full = false;

  get length() {
    return this.data.size;
  }

  key(index: number) {
    return Array.from(this.data.keys())[index] ?? null;
  }

  getItem(key: string) {
    return this.data.has(key) ? this.data.get(key)! : null;
  }

  setItem(key: string, value: string) {
    if (this.full) {
      const error = new Error("Failed to execute 'setItem' on 'Storage': Setting the value exceeded the quota.");
      error.name = "QuotaExceededError";
      throw error;
    }
    this.data.set(key, value);
  }

  removeItem(key: string) {
    this.data.delete(key);
  }

  clear() {
    this.data.clear();
  }
}

describe("regressao: falha de API preserva o ultimo snapshot e nunca fabrica zero", () => {
  let storage: FakeStorage;

  beforeEach(() => {
    storage = new FakeStorage();
    (globalThis as any).window = globalThis;
    Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as any).window;
  });

  // Bloco A - Falha da API exibe o ultimo snapshot (nao zero)
  it("exibe o ultimo snapshot persistido quando a API falha e nunca retorna zero fabricado", () => {
    const snapshot: PersistedSnapshot<{ leads: number; spend: number }> = {
      scopeKey: "user-1|account-1|2026-10-25",
      // Relativo ao momento do teste: um timestamp fixo no passado seria
      // corretamente rejeitado pela regra de expiracao do snapshot.
      savedAt: new Date().toISOString(),
      value: { leads: 46, spend: 1521.45 },
    };
    writeLocalCache("growdash:insights-snapshot:user-1:scope", snapshot);

    const persisted = readLocalCache<PersistedSnapshot<{ leads: number; spend: number }>>(
      "growdash:insights-snapshot:user-1:scope",
    );
    const recovered = resolvePersistedSnapshot(persisted, snapshot.scopeKey);

    expect(recovered).toEqual({ leads: 46, spend: 1521.45 });
    expect(recovered?.leads).not.toBe(0);
    expect(recovered?.spend).not.toBe(0);
  });

  // Bloco B - Timeout de 15s (RD)
  it("com timeout de 15s rejeita com 'Tempo de carregamento excedido.' e limpa o timer", async () => {
    vi.useFakeTimers();
    try {
      const lenta = new Promise<never>(() => {});
      const promise = withRequestTimeout(lenta, 15_000);
      vi.advanceTimersByTime(15_000);
      await expect(promise).rejects.toThrow("Tempo de carregamento excedido.");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  // Bloco C - Estado vazio quando nao ha snapshot nem dados
  it("sem snapshot e com API falhando indica estado vazio, nao zero", () => {
    const nada = readLocalCache<PersistedSnapshot<{ leads: number }>>("growdash:insights-snapshot:ausente");
    const recovered = resolvePersistedSnapshot(nada, "qualquer-escopo");

    expect(recovered).toBeUndefined();

    const loading = resolveMetaLoadingState({
      insightsPending: true,
      accountsPending: false,
      coveragePending: false,
      actionsPending: false,
      breakdownsPending: false,
      hasUsableSnapshot: false,
    });

    expect(loading.isLoading).toBe(true);
    expect(loading.auxiliaryLoading).toBe(false);
  });
});
