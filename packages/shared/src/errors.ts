/** API error shape shared by api and app (spec §2). */
export interface ApiError {
  error: {
    type: "validation_error" | "auth_error" | "permission_error" | "not_found" | "conflict" | "server_error";
    code: string;
    message: string;
    param?: string;
    details?: unknown;
  };
}
