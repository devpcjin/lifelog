import { defineConfig } from "drizzle-kit";

// generate만 쓰므로 DB 접속 정보는 필요 없다. 적용은 pnpm db:migrate(src/db/migrate.ts).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
