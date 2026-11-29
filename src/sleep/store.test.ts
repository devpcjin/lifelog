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
      expect(second.skipped).toEqual(partial);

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
});
