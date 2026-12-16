// Callers must apply a stable sort ending with a unique key before paging.
export async function reportPages<T>(query: {
  range: (from: number, to: number) => PromiseLike<{data: T[] | null; error: {message: string} | null}>
}) {
  const rows: T[] = [];
  const size = 500;
  for (;;) {
    const { data, error } = await query.range(rows.length, rows.length + size - 1);
    if (error) return { data: null, error };
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < size) break;
  }
  return {data: rows, error: null};
}
