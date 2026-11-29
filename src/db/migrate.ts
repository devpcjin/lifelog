import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, sql } from "./client.ts";

// drizzle-kit은 dev 의존성이라 배포 이미지에 없다. 런타임 migrator로 적용한다.
await migrate(db, { migrationsFolder: "./drizzle" });

// 읽기 전용 계정 비밀번호는 마이그레이션(저장소)에 넣을 수 없어서 .env 값으로 맞춘다.
const readonlyUrl = process.env.DATABASE_URL_READONLY;
if (readonlyUrl) {
  const password = decodeURIComponent(new URL(readonlyUrl).password);
  await sql`alter role lifelog_readonly password ${sql.unsafe(`'${password.replaceAll("'", "''")}'`)}`;
  console.log("lifelog_readonly password synced");
}

await sql.end();
console.log("migrations applied");
