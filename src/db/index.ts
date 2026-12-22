import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

function createDb(): DB {
  const url = process.env.DATABASE_URL;
  if (url) {
    return drizzleNeon(neon(url), { schema }) as unknown as DB;
  }
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Add your Neon connection string in Vercel project settings.");
  }
  // Local development without Neon: an embedded Postgres stored in ./.pglite (PGLITE_DIR points it at another copy)
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PGlite } = require("@electric-sql/pglite");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { drizzle } = require("drizzle-orm/pglite");
  return drizzle(new PGlite(process.env.PGLITE_DIR || "./.pglite"), { schema }) as DB;
}

const globalForDb = globalThis as unknown as { __db?: DB };

function getDb(): DB {
  return (globalForDb.__db ??= createDb());
}

/**
 * Connects on the first query, not on import. `next dev` loads page modules in helper
 * processes that never query; opening the local PGlite file there made several processes
 * fight over it (crashes, multi-second pages, a corrupted local database).
 */
export const db: DB = new Proxy({} as DB, {
  get(_, prop) {
    const real = getDb() as unknown as Record<PropertyKey, unknown>;
    const value = real[prop];
    return typeof value === "function" ? value.bind(real) : value;
  },
});
export { schema };
