import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema.js";

export type Schema = typeof schema;
/** Any Postgres driver works (postgres-js in prod, PGlite in tests). */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

export function createDb(url: string): Db {
  const client = postgres(url, { prepare: false, max: 10 });
  return drizzlePg(client, { schema }) as unknown as Db;
}

export { schema };
