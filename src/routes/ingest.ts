import { createHash, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { db } from "../db/client.ts";
import { rawEvents } from "../db/schema.ts";
import { env } from "../env.ts";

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

// 단축어가 붙이는 source 같은 추가 키는 그대로 통과시킨다.
const SleepBody = z.looseObject({
  segments: z
    .array(
      z.looseObject({
        value: z.string(),
        start: z.iso.datetime({ offset: true }),
        end: z.iso.datetime({ offset: true }),
      }),
    )
    .min(1),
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

  // 원문 보존이 목적이라 파싱 결과가 아니라 받은 body를 그대로 저장한다.
  const [row] = await db
    .insert(rawEvents)
    .values({ kind: "sleep", payload: body })
    .returning({ id: rawEvents.id });

  return c.json({ id: row!.id, segmentCount: parsed.data.segments.length }, 201);
});
