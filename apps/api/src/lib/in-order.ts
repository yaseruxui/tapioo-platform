/**
 * Runs queries one after another and returns their results like Promise.all.
 * Drizzle queries only start when awaited, so this keeps a single connection
 * from pipelining several statements, which hangs behind Supabase's transaction pooler.
 */
export async function inOrder<T extends readonly unknown[]>(
  queries: { [K in keyof T]: PromiseLike<T[K]> | (() => PromiseLike<T[K]>) },
): Promise<T> {
  const out: unknown[] = [];
  for (const q of queries as readonly (PromiseLike<unknown> | (() => PromiseLike<unknown>))[])
    out.push(await (typeof q === "function" ? q() : q));
  return out as unknown as T;
}
