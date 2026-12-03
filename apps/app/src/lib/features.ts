import { queryOptions } from "@tanstack/react-query";
import { api } from "./api";

/** Optional services switched on in the server settings. */
export const featuresQuery = queryOptions({ queryKey: ["features"], queryFn: () => api<{ ai: boolean; email: boolean }>("/meta/features"), staleTime: 10 * 60_000 });
