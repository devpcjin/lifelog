import { z } from "zod";

const Env = z.object({
  POSTGRES_PASSWORD: z.string().min(1),
  DB_HOST: z.string().default("localhost"),
  DB_PORT: z.coerce.number().int().default(5432),
  INGEST_API_KEY: z.string().min(16),
  PORT: z.coerce.number().int().default(3000),
});

export const env = Env.parse(process.env);
