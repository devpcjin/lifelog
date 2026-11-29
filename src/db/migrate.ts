import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, sql } from "./client.ts";

// drizzle-kit은 dev 의존성이라 배포 이미지에 없다. 런타임 migrator로 적용한다.
await migrate(db, { migrationsFolder: "./drizzle" });
await sql.end();
console.log("migrations applied");
