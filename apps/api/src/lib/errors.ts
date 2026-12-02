import type { ApiError } from "@tapioo/shared";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public type: ApiError["error"]["type"],
    public code: string,
    message: string,
    public param?: string,
  ) {
    super(message);
  }
}

export const notFound = (what = "المورد") => new HttpError(404, "not_found", "not_found", `${what} غير موجود`);
export const forbidden = () => new HttpError(403, "permission_error", "forbidden", "ليس لديك صلاحية لهذا الإجراء");

/** Every error leaves the API as { error: { type, code, message, param, details } }. */
export function toErrorResponse(err: unknown, c: Context) {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const body: ApiError = {
      error: {
        type: "validation_error",
        code: "invalid_input",
        message: first?.message ?? "البيانات المدخلة غير صحيحة",
        param: first?.path.join("."),
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    };
    return c.json(body, 422);
  }
  if (err instanceof HttpError) {
    const body: ApiError = { error: { type: err.type, code: err.code, message: err.message, param: err.param } };
    return c.json(body, err.status);
  }
  console.error(err);
  const body: ApiError = { error: { type: "server_error", code: "internal", message: "حدث خطأ غير متوقع، حاول مرة أخرى" } };
  return c.json(body, 500);
}
