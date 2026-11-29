import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { db } from "../db/client.ts";
import { rawEvents, sleepSessions } from "../db/schema.ts";
import { env } from "../env.ts";
import { SleepBody } from "../sleep/schema.ts";
import { summarizeSleep } from "../sleep/summarize.ts";

// 길이가 달라도 timingSafeEqual을 쓸 수 있게 해시로 길이를 맞춘다.
const digest = (s: string) => createHash("sha256").update(s).digest();
const expectedKey = digest(env.INGEST_API_KEY);

const requireApiKey = createMiddleware(async (c, next) => {
  const key = c.req.header("X-API-Key") ?? "";
  if (!timingSafeEqual(digest(key), expectedKey)) {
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

  // 원문과 요약이 항상 함께 남도록 한 트랜잭션으로 묶는다.
  const id = await db.transaction(async (tx) => {
    // 원문 보존이 목적이라 파싱 결과가 아니라 받은 body를 그대로 저장한다.
    const [row] = await tx
      .insert(rawEvents)
      .values({ kind: "sleep", payload: body })
      .returning({ id: rawEvents.id });
    const rawEventId = row!.id;

    if (sessions.length > 0) {
      await tx
        .insert(sleepSessions)
        .values(
          sessions.map((s) => ({
            wakeDate: s.wakeDate,
            sleepStart: s.sleepStart,
            sleepEnd: s.sleepEnd,
            coreMin: s.coreMin,
            deepMin: s.deepMin,
            remMin: s.remMin,
            awakeMin: s.awakeMin,
            awakeCount: s.awakeCount,
            rawEventId,
          })),
        )
        // excluded는 충돌해서 들어가지 못한 새 행을 가리킨다.
        .onConflictDoUpdate({
          target: sleepSessions.sleepStart,
          set: {
            wakeDate: sql`excluded.wake_date`,
            sleepEnd: sql`excluded.sleep_end`,
            coreMin: sql`excluded.core_min`,
            deepMin: sql`excluded.deep_min`,
            remMin: sql`excluded.rem_min`,
            awakeMin: sql`excluded.awake_min`,
            awakeCount: sql`excluded.awake_count`,
            rawEventId: sql`excluded.raw_event_id`,
            updatedAt: sql`now()`,
          },
        });
    }

    return rawEventId;
  });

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
