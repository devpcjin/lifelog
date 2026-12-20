// 실제 Postgres에 대고 upsert 조건을 확인한다. 모든 쓰기는 트랜잭션 안에서 하고 마지막에 롤백해서 DB에 남기지 않는다.
// DB에 연결할 수 없으면(.env 없음, 컨테이너 꺼짐) 건너뛴다.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Segment, summarizeSleep } from "./summarize.ts";

try {
  process.loadEnvFile();
} catch {}

type Client = typeof import("../db/client.ts");
let client: Client | undefined;

beforeAll(async () => {
  try {
    client = await import("../db/client.ts");
    await client.sql`select 1`;
  } catch {
    client = undefined;
  }
});

afterAll(async () => {
  await client?.sql.end();
});

class Rollback extends Error {}

/** fn을 트랜잭션 안에서 실행하고 항상 롤백한다. */
async function inRollback(fn: (tx: Parameters<Parameters<Client["db"]["transaction"]>[0]>[0]) => Promise<void>) {
  await client!.db
    .transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e;
    });
}

// 가짜 시각 (2000년). 실제 데이터의 sleep_start와 겹치지 않는다.
const seg = (value: string, start: string, end: string): Segment => ({
  value,
  start: `${start}+09:00`,
  end: `${end}+09:00`,
});
const fullNight = [
  seg("Core", "2000-03-01T23:10:00", "2000-03-02T01:00:00"),
  seg("Deep", "2000-03-02T01:00:00", "2000-03-02T02:00:00"),
  seg("Core", "2000-03-02T02:00:00", "2000-03-02T07:00:00"),
];
// 워치 동기화가 덜 된 상태: 잠든 시각은 같고 새벽 2시까지만 있다.
const partialNight = fullNight.slice(0, 2);
// 단축어 조회 기간이 자정에서 시작해 앞부분이 잘린 상태: 깬 시각은 같고 잠든 시각만 늦다.
const truncatedNight = [seg("Core", "2000-03-02T00:05:00", "2000-03-02T01:00:00"), ...fullNight.slice(1)];
// 같은 기간에 있는 다음 날 밤. 잘린 밤과 함께 보내도 이건 저장돼야 한다.
const nextNight = [seg("Core", "2000-03-02T23:30:00", "2000-03-03T06:30:00")];

describe("saveSleep", () => {
  it("일부만 담긴 데이터를 나중에 보내도 저장된 밤이 줄지 않는다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveSleep } = await import("./store.ts");
    const { sleepSessions } = await import("../db/schema.ts");
    const full = summarizeSleep(fullNight).sessions;
    const partial = summarizeSleep(partialNight).sessions;

    await inRollback(async (tx) => {
      const first = await saveSleep(tx, { segments: fullNight }, full);
      const second = await saveSleep(tx, { segments: partialNight }, partial);

      expect(first.skipped).toEqual([]);
      expect(second.skipped).toEqual([{ session: partial[0], reason: "shorter" }]);

      const rows = await tx.select().from(sleepSessions).where(eq(sleepSessions.sleepStart, full[0]!.sleepStart));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        sleepEnd: full[0]!.sleepEnd,
        asleepMin: full[0]!.asleepMin,
        rawEventId: first.rawEventId, // 원문 연결도 처음 것을 유지
      });
    });
  });

  it("같거나 더 늦게 끝나는 데이터는 갱신한다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveSleep } = await import("./store.ts");
    const { sleepSessions } = await import("../db/schema.ts");
    const partial = summarizeSleep(partialNight).sessions;
    const full = summarizeSleep(fullNight).sessions;

    await inRollback(async (tx) => {
      await saveSleep(tx, { segments: partialNight }, partial);
      const longer = await saveSleep(tx, { segments: fullNight }, full);
      const same = await saveSleep(tx, { segments: fullNight }, full);

      expect(longer.skipped).toEqual([]);
      expect(same.skipped).toEqual([]);

      const [row] = await tx.select().from(sleepSessions).where(eq(sleepSessions.sleepStart, full[0]!.sleepStart));
      expect(row).toMatchObject({ sleepEnd: full[0]!.sleepEnd, rawEventId: same.rawEventId });
    });
  });

  it("앞부분이 잘린 밤은 기존의 온전한 밤 옆에 새로 들어가지 않는다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveSleep } = await import("./store.ts");
    const { sleepSessions } = await import("../db/schema.ts");
    const full = summarizeSleep(fullNight).sessions;
    const later = summarizeSleep([...truncatedNight, ...nextNight]).sessions;
    expect(later).toHaveLength(2);

    await inRollback(async (tx) => {
      const first = await saveSleep(tx, { segments: fullNight }, full);
      const second = await saveSleep(tx, { segments: [...truncatedNight, ...nextNight] }, later);

      expect(second.skipped).toEqual([{ session: later[0], reason: "fragment" }]);
      expect(second.replaced).toEqual([]);

      const rows = await tx.select().from(sleepSessions).where(eq(sleepSessions.wakeDate, full[0]!.wakeDate));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ sleepStart: full[0]!.sleepStart, rawEventId: first.rawEventId });

      const [next] = await tx.select().from(sleepSessions).where(eq(sleepSessions.sleepStart, later[1]!.sleepStart));
      expect(next).toMatchObject({ rawEventId: second.rawEventId });
    });
  });

  it("잘린 밤이 먼저 저장돼 있으면 온전한 밤이 들어올 때 지운다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveSleep } = await import("./store.ts");
    const { sleepSessions } = await import("../db/schema.ts");
    const truncated = summarizeSleep(truncatedNight).sessions;
    const full = summarizeSleep(fullNight).sessions;

    await inRollback(async (tx) => {
      await saveSleep(tx, { segments: truncatedNight }, truncated);
      const second = await saveSleep(tx, { segments: fullNight }, full);

      expect(second.skipped).toEqual([]);
      expect(second.replaced).toEqual([
        { sleepStart: truncated[0]!.sleepStart, sleepEnd: truncated[0]!.sleepEnd },
      ]);

      const rows = await tx.select().from(sleepSessions).where(eq(sleepSessions.wakeDate, full[0]!.wakeDate));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ sleepStart: full[0]!.sleepStart, rawEventId: second.rawEventId });
    });
  });

  it("완전히 같은 원문은 한 번만 저장하고 세션은 그 원문을 가리킨다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveSleep } = await import("./store.ts");
    const { rawEvents, sleepSessions } = await import("../db/schema.ts");
    const full = summarizeSleep(fullNight).sessions;
    // 키 순서만 다른 같은 내용. jsonb가 정규화하므로 같은 원문으로 본다.
    const reordered = { segments: fullNight.map(({ value, start, end }) => ({ end, start, value })) };

    await inRollback(async (tx) => {
      const first = await saveSleep(tx, { segments: fullNight }, full);
      const again = await saveSleep(tx, reordered, full);
      const partial = await saveSleep(tx, { segments: partialNight }, summarizeSleep(partialNight).sessions);

      expect(first.duplicate).toBe(false);
      expect(again).toMatchObject({ duplicate: true, rawEventId: first.rawEventId, skipped: [] });
      expect(partial.duplicate).toBe(false); // 내용이 조금이라도 다르면 새로 저장

      const [{ payloadMd5 }] = await tx.select().from(rawEvents).where(eq(rawEvents.id, first.rawEventId));
      const same = await tx.select().from(rawEvents).where(eq(rawEvents.payloadMd5, payloadMd5!));
      expect(same).toHaveLength(1);

      const [row] = await tx.select().from(sleepSessions).where(eq(sleepSessions.sleepStart, full[0]!.sleepStart));
      expect(row).toMatchObject({ rawEventId: first.rawEventId });
    });
  });
});
