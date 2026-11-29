import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env.ts";
import * as schema from "./schema.ts";

// 개인 서버라 동시 요청이 적다. 연결 수를 작게 잡아 NAS 메모리를 아낀다.
export const sql = postgres({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: "lifelog",
  password: env.POSTGRES_PASSWORD,
  database: "lifelog",
  max: 3,
});

export const db = drizzle(sql, { schema });
