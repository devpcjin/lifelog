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
import { WeightBody } from "../weight/schema.ts";
import { describeWeight } from "../weight/message.ts";
import { saveWeight } from "../weight/store.ts";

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

  const { rawEventId: id, duplicate, skipped, replaced } = await saveSleep(db, body, sessions);
  if (duplicate) warnings.push(`같은 원문이 이미 있어 원문은 새로 저장하지 않음 (기존 원문 id ${id})`);
  for (const { session: s, reason } of skipped) {
    const what =
      reason === "fragment"
        ? "더 일찍 잠든 같은 밤의 기록이 있어 앞부분이 잘린 세션으로 보고 저장하지 않음"
        : "이미 더 늦게 끝나는 기록이 있어 갱신하지 않음";
    warnings.push(`${what}: ${s.wakeDate} 잠든 시각 ${seoulDateTime(s.sleepStart)}`);
  }
  for (const r of replaced) {
    warnings.push(`앞부분이 잘린 기존 세션을 지우고 온전한 밤으로 바꿈: 잠든 시각 ${seoulDateTime(r.sleepStart)}`);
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

ingest.post("/weight", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const parsed = WeightBody.safeParse(body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return c.json({ error: "invalid_body", issues }, 400);
  }

  const { measuredAt } = parsed.data;
  const { rawEventId: id, ...saved } = await saveWeight(db, body, {
    weightKg: parsed.data.weightKg,
    measuredAt: measuredAt ? new Date(measuredAt) : new Date(),
  });
  return c.json({ id, ...saved, ...describeWeight(saved) }, 201);
});
