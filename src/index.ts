import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { sql } from "./db/client.ts";
import { env } from "./env.ts";
import { ingest } from "./routes/ingest.ts";

const app = new Hono();

app.get("/health", (c) => c.json({ ok: true }));
app.route("/ingest", ingest);

// 같은 와이파이의 아이폰에서 접근할 수 있게 모든 인터페이스에서 리슨한다.
const server = serve({ fetch: app.fetch, hostname: "0.0.0.0", port: env.PORT }, (info) => {
  console.log(`listening on http://${info.address}:${info.port}`);
});

// docker stop이 보내는 SIGTERM에 DB 연결을 정리하고 종료한다.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close();
    void sql.end().then(() => process.exit(0));
  });
}
