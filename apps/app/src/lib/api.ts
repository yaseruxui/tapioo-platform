import type { ApiError } from "@tapioo/shared";

/** Error thrown for any non-2xx API response, carrying the server's Arabic/English message. */
export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public body: ApiError["error"],
  ) {
    super(body.message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    credentials: "include",
    headers: init.body === undefined ? undefined : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const fallback: ApiError["error"] = { type: "server_error", code: "network", message: "تعذّر الاتصال بالسيرفر" };
    throw new ApiRequestError(res.status, (data as ApiError | null)?.error ?? fallback);
  }
  return data as T;
}
