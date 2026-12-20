const PAGE = 1000;

type PageResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

/** PostgREST caps an unpaginated select at 1,000 rows. Walk `.range()` until a short page. */
export async function fetchAllPages<T>(
  run: (from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<{ rows: T[]; error: string | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await run(from, from + PAGE - 1);
    if (error) return { rows, error: error.message };
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return { rows, error: null };
}
