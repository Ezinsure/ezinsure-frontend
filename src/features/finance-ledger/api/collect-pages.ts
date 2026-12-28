import type { Paginated } from '../domain/common';

/** Follow list pages until every row is loaded. Used when a payout must show its full set. */
export async function collectAllPages<T>(
  fetchPage: (page: number) => Promise<Paginated<T>>,
): Promise<Paginated<T>> {
  const first = await fetchPage(1);
  const rows = [...first.data];
  const total = first.meta.total || rows.length;
  const totalPages = Math.max(1, first.meta.totalPages || 1);
  for (let page = 2; page <= totalPages && rows.length < total; page += 1) {
    const next = await fetchPage(page);
    rows.push(...next.data);
  }
  return {
    data: rows,
    meta: {
      page: 1,
      pageSize: Math.max(rows.length, 1),
      total: first.meta.total || rows.length,
      totalPages: 1,
    },
  };
}
