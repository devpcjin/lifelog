import { z } from "zod";

const Env = z.object({
  POSTGRES_PASSWORD: z.string().min(1),
  DB_HOST: z.string().default("localhost"),
  DB_PORT: z.coerce.number().int().default(5432),
  DATABASE_URL_READONLY: z.url(),
  INGEST_API_KEY: z.string().min(16),
  // 수집 키가 새어도 데이터를 읽을 수는 없게 MCP 키는 따로 둔다.
  MCP_API_KEY: z.string().min(16),
  PORT: z.coerce.number().int().default(3000),
});

export const env = Env.parse(process.env);
