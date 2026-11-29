import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

/**
 * sleep_sessions만 select할 수 있는 lifelog_readonly 계정으로 연결한다 (MCP용).
 * DB_HOST/DB_PORT가 있으면 URL의 호스트보다 우선한다. 컨테이너에서는 compose가 DB_HOST=postgres를 넣어서,
 * 맥과 NAS가 같은 DATABASE_URL_READONLY(localhost)를 그대로 쓸 수 있다.
 */
export function connectReadonly(url: string, options: postgres.Options<{}> = {}) {
  const host = process.env.DB_HOST;
  const port = process.env.DB_PORT ? Number(process.env.DB_PORT) : undefined;
  const sql = postgres(url, { max: 1, ...(host && { host }), ...(port && { port }), ...options });
  return { sql, db: drizzle(sql, { schema }) };
}
