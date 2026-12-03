import type { Ai } from "./ai.js";
import type { Db } from "../db/client.js";
import type { SessionInfo } from "../auth/session.js";

/** Hono context variables shared by every route. */
export type AppEnv = {
  Variables: {
    db: Db;
    session: SessionInfo | null;
    secureCookies: boolean;
    /** Undefined until ANTHROPIC_API_KEY is set. */
    ai: Ai | undefined;
  };
};
