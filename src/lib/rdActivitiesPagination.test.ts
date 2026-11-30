import { describe, expect, it, vi } from "vitest";
import { listPagedWithDeadline } from "./rdActivitiesPagination";

describe("paginação de atividades RD", () => {
  it("interrompe páginas lentas dentro do deadline e devolve cursor retomável", async () => {
    let calls = 0;
    const result = await listPagedWithDeadline({
      deadlineAt: Date.now() + 25,
      initialPage: 1,
      maxPages: 100,
      fetchPage: async (page) => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { rows: [{ id: page }], hasMore: true };
      },
    });

    expect(calls).toBeLessThan(4);
    expect(result.partial).toBe(true);
    expect(result.nextPage).toBe(calls + 1);
    expect(result.reason).toBe("deadline");
  });

  it("para quando o provedor repete uma página e preserva o cursor", async () => {
    const fetchPage = vi.fn(async () => ({ rows: [{ id: "same" }], hasMore: true }));
    const result = await listPagedWithDeadline({
      deadlineAt: Date.now() + 1_000,
      initialPage: 1,
      maxPages: 100,
      fetchPage,
    });

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.partial).toBe(true);
    expect(result.nextPage).toBe(2);
    expect(result.reason).toBe("repeated_page");
  });

  it("continua quando uma página cheia sinaliza que há mais dados", async () => {
    const fetchPage = vi.fn()
      .mockResolvedValueOnce({ rows: [{ id: 1 }, { id: 2 }], hasMore: true })
      .mockResolvedValueOnce({ rows: [{ id: 3 }], hasMore: false });
    const result = await listPagedWithDeadline({
      deadlineAt: Date.now() + 1_000,
      initialPage: 1,
      maxPages: 100,
      fetchPage,
    });

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.rows).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(result.partial).toBe(false);
  });

  it("limita a retomada a 100 páginas", async () => {
    const fetchPage = vi.fn(async (page: number) => ({ rows: [{ id: page }], hasMore: true }));
    const result = await listPagedWithDeadline({
      deadlineAt: Date.now() + 1_000,
      initialPage: 1,
      maxPages: 100,
      fetchPage,
    });

    expect(fetchPage).toHaveBeenCalledTimes(100);
    expect(result.rows).toHaveLength(100);
    expect(result.partial).toBe(true);
    expect(result.nextPage).toBe(101);
    expect(result.reason).toBe("max_pages");
  });
});
