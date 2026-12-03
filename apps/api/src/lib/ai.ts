import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { HttpError } from "./errors.js";

/** One structured request: the model must answer with JSON matching `schema`. */
export interface AiRequest<T> {
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  /** Low for short rewrites (replies, translation), medium for reports. */
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}

/** What routes use. Tests pass a fake; production builds one from ANTHROPIC_API_KEY. */
export interface Ai {
  json<T>(req: AiRequest<T>): Promise<T>;
}

export const AI_MODEL = "claude-opus-5-5";

/** Without a key, every AI feature answers "not connected" instead of failing. */
export function aiFromEnv(env: Record<string, string | undefined>): Ai | undefined {
  if (!env.ANTHROPIC_API_KEY) return undefined;
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 120_000 });
  return {
    async json<T>({ schema, system, prompt, effort = "low", maxTokens = 16000 }: AiRequest<T>): Promise<T> {
      try {
        const res = await client.beta.messages.parse({
          model: AI_MODEL,
          max_tokens: maxTokens,
          // If a safety classifier declines, the API retries on the model it picks instead of failing.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system,
          messages: [{ role: "user", content: prompt }],
          output_config: { effort, format: betaZodOutputFormat(schema) },
        });
        if (res.stop_reason === "refusal") throw aiFailed("refused");
        if (res.stop_reason === "max_tokens" || !res.parsed_output) throw aiFailed("incomplete");
        return res.parsed_output as T;
      } catch (e) {
        if (e instanceof HttpError) throw e;
        console.error("ai request", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
        throw aiFailed(e instanceof Anthropic.RateLimitError ? "busy" : "error");
      }
    },
  };
}

const aiFailed = (why: string) => new HttpError(502, "server_error", "ai_failed", "تعذّر إكمال طلب الذكاء الاصطناعي الآن، حاول مرة أخرى بعد قليل.", why);

export function requireAi(ai: Ai | undefined): Ai {
  if (!ai) throw new HttpError(503, "server_error", "ai_not_configured", "ميزات الذكاء الاصطناعي غير مفعّلة بعد. أضف مفتاح الذكاء الاصطناعي في إعدادات الخادم.");
  return ai;
}
