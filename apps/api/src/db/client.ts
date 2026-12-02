import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema.js";

export type Schema = typeof schema;
/** Any Postgres driver works (postgres-js in prod, PGlite in tests). */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

export function createDb(url: string): Db {
  // prepare:false works with Supabase/Supavisor transaction pooling.
  // DB_HOST (optional) overrides the host in the URL, so the host can change
  // without touching the secret connection string.
  const client = postgres(url, {
    prepare: false,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    ...(process.env.DB_HOST ? { host: process.env.DB_HOST } : {}),
  });
  return drizzlePg(client, { schema }) as unknown as Db;
}

export { schema };
