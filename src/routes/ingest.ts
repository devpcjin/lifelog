import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { secretMatcher } from "../auth.ts";
import { db } from "../db/client.ts";
import { env } from "../env.ts";
import { SleepBody } from "../sleep/schema.ts";
import { saveSleep } from "../sleep/store.ts";
import { summarizeSleep } from "../sleep/summarize.ts";
import { seoulDateTime } from "../time.ts";

const isIngestKey = secretMatcher(env.INGEST_API_KEY);

const requireApiKey = createMiddleware(async (c, next) => {
  if (!isIngestKey(c.req.header("X-API-Key"))) {
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
});

export const ingest = new Hono();

ingest.use("*", requireApiKey, bodyLimit({ maxSize: 1024 * 1024 }));

ingest.post("/sleep", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const parsed = SleepBody.safeParse(body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return c.json({ error: "invalid_body", issues }, 400);
  }

  const { sessions, warnings } = summarizeSleep(parsed.data.segments);

  const { rawEventId: id, skipped } = await saveSleep(db, body, sessions);
  for (const s of skipped) {
    warnings.push(
      `이미 더 늦게 끝나는 기록이 있어 갱신하지 않음: ${s.wakeDate} 잠든 시각 ${seoulDateTime(s.sleepStart)}`,
    );
  }

  return c.json(
    {
      id,
      segmentCount: parsed.data.segments.length,
      sessions: sessions.map((s) => ({
        wakeDate: s.wakeDate,
        sleepStart: s.sleepStart,
        sleepEnd: s.sleepEnd,
        asleepMin: s.asleepMin,
      })),
      warnings,
    },
    201,
  );
});
