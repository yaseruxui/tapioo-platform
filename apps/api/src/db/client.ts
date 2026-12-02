import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema.js";

export type Schema = typeof schema;
/** Any Postgres driver works (postgres-js in prod, PGlite in tests). */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

export function createDb(url: string): Db {
  // prepare:false works with Supabase/Supavisor transaction pooling.
  const client = postgres(url, { prepare: false, max: Number(process.env.DB_POOL_MAX ?? 10) });
  return drizzlePg(client, { schema }) as unknown as Db;
}

export { schema };
