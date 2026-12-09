import "server-only";
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import pg from "pg";

// The Amplify Gen 3 managed Postgres. Server code connects through @aws-amplifygen3/db-js, which signs a short-lived
// AWS Sign-In token for the branch's Postgres relay (deployed: AMPLIFY_BACKEND_BRANCH_ARN and AMPLIFY_DATABASE_*;
// `local run`: the loopback AMPLIFY_BACKEND_URL). It logs in as the table owner, so row level security does not
// filter it: every caller check happens in the API routes before a query runs. Never import this from browser code.

export const hasDb = () =>
  Boolean(process.env.AMPLIFY_BACKEND_BRANCH_ARN || /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(process.env.AMPLIFY_BACKEND_URL ?? ""));

export type Db = Pick<pg.PoolClient, "query">;

let pool: Promise<pg.Pool> | undefined;

function getPool(): Promise<pg.Pool> {
  pool ??= createDatabaseConnector()
    .pgConfig()
    .then((cfg) => {
      const p = new pg.Pool({ ...cfg, max: 4 });
      p.on("error", (e) => console.error("[db] idle client error:", e.message));
      return p;
    })
    .catch((e: unknown) => {
      pool = undefined; // try again on the next request
      throw e;
    });
  return pool;
}

/** One query on a pooled connection. */
export async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const p = await getPool();
  return (await p.query<T>(text, params)).rows;
}

/** Run `fn` in one transaction; it rolls back if `fn` throws. */
export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await (await getPool()).connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
