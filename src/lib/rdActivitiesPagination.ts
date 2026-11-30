export type PagedResult<T> = {
  rows: T[];
  hasMore: boolean;
};

export type PagedWithDeadlineResult<T> = {
  rows: T[];
  nextPage: number | null;
  partial: boolean;
  reason: "deadline" | "repeated_page" | "max_pages" | null;
};

export async function listPagedWithDeadline<T>(input: {
  deadlineAt: number;
  initialPage: number;
  maxPages: number;
  fetchPage: (page: number, timeoutMs: number) => Promise<PagedResult<T>>;
  pageKey?: (rows: T[]) => string;
  now?: () => number;
}): Promise<PagedWithDeadlineResult<T>> {
  const now = input.now || (() => Date.now());
  const pageKey = input.pageKey || ((rows) => JSON.stringify(rows));
  const rows: T[] = [];
  const seenPages = new Set<string>();
  let page = Math.max(1, input.initialPage);

  for (let attempt = 0; attempt < Math.max(1, input.maxPages); attempt += 1) {
    const remaining = input.deadlineAt - now();
    if (remaining <= 0) return { rows, nextPage: page, partial: true, reason: "deadline" };
    let pageResult: PagedResult<T>;
    try {
      pageResult = await input.fetchPage(page, remaining);
    } catch (error) {
      if (now() >= input.deadlineAt) return { rows, nextPage: page, partial: true, reason: "deadline" };
      throw error;
    }
    const key = pageKey(pageResult.rows);
    if (seenPages.has(key)) return { rows, nextPage: page, partial: true, reason: "repeated_page" };
    seenPages.add(key);
    rows.push(...pageResult.rows);
    if (!pageResult.hasMore || pageResult.rows.length === 0) return { rows, nextPage: null, partial: false, reason: null };
    page += 1;
  }

  return { rows, nextPage: page, partial: true, reason: "max_pages" };
}
