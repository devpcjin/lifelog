// 실제 Postgres에 대고 하루 한 값 upsert를 확인한다. 모든 쓰기는 트랜잭션 안에서 하고 마지막에 롤백해서 DB에 남기지 않는다.
// DB에 연결할 수 없거나(.env 없음, 컨테이너 꺼짐) daily_weights 마이그레이션이 아직 안 된 DB면 건너뛴다.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

try {
  process.loadEnvFile();
} catch {}

type Client = typeof import("../db/client.ts");
let client: Client | undefined;

beforeAll(async () => {
  try {
    client = await import("../db/client.ts");
    const [row] = await client.sql`select to_regclass('public.daily_weights') is not null as ready`;
    if (!row?.ready) client = undefined;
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

// 가짜 시각 (2000년 1월). 실제 데이터와도, 검증 스킬 fixtures(2000년 3월)와도 겹치지 않는다.
// 서울 2000-01-02 00:30은 UTC로는 1월 1일이다. 날짜는 서울 기준이어야 한다.
const morning = { weightKg: 72.7, measuredAt: "2000-01-02T00:30:00+09:00" };
const sameDayFix = { weightKg: 72.4, measuredAt: "2000-01-02T07:10:00+09:00" };
const nextDay = { weightKg: 72.1, measuredAt: "2000-01-03T07:05:00+09:00" };

const asInput = (b: { weightKg: number; measuredAt: string }) => ({ weightKg: b.weightKg, measuredAt: new Date(b.measuredAt) });

describe("saveWeight", () => {
  it("처음 넣으면 바꾼 값도 이전 날도 없고, 서울 날짜로 저장된다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveWeight } = await import("./store.ts");
    const { dailyWeights } = await import("../db/schema.ts");

    await inRollback(async (tx) => {
      const res = await saveWeight(tx, morning, asInput(morning));

      expect(res).toMatchObject({ date: "2000-01-02", weightKg: 72.7, replacedKg: null, previous: null });
      const rows = await tx.select().from(dailyWeights).where(eq(dailyWeights.date, "2000-01-02"));
      expect(rows).toEqual([
        expect.objectContaining({ weightKg: 72.7, measuredAt: new Date(morning.measuredAt), rawEventId: res.rawEventId }),
      ]);
    });
  });

  it("같은 날 다시 넣으면 값을 바꾸고 바뀐 값을 알려 준다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveWeight } = await import("./store.ts");
    const { dailyWeights } = await import("../db/schema.ts");

    await inRollback(async (tx) => {
      await saveWeight(tx, morning, asInput(morning));
      const res = await saveWeight(tx, sameDayFix, asInput(sameDayFix));

      expect(res).toMatchObject({ date: "2000-01-02", weightKg: 72.4, replacedKg: 72.7, previous: null });
      const rows = await tx.select().from(dailyWeights).where(eq(dailyWeights.date, "2000-01-02"));
      expect(rows).toEqual([
        expect.objectContaining({ weightKg: 72.4, measuredAt: new Date(sameDayFix.measuredAt), rawEventId: res.rawEventId }),
      ]);
    });
  });

  it("다음 날은 새 행이 되고 이전 날 값을 돌려준다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveWeight } = await import("./store.ts");

    await inRollback(async (tx) => {
      await saveWeight(tx, morning, asInput(morning));
      await saveWeight(tx, sameDayFix, asInput(sameDayFix));
      const res = await saveWeight(tx, nextDay, asInput(nextDay));

      expect(res).toMatchObject({
        date: "2000-01-03",
        weightKg: 72.1,
        replacedKg: null,
        previous: { date: "2000-01-02", weightKg: 72.4 },
      });
    });
  });

  it("같은 요청을 다시 보내도 행은 하나이고 원문은 따로 쌓인다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveWeight } = await import("./store.ts");
    const { dailyWeights, rawEvents } = await import("../db/schema.ts");

    await inRollback(async (tx) => {
      const first = await saveWeight(tx, nextDay, asInput(nextDay));
      const again = await saveWeight(tx, nextDay, asInput(nextDay));

      expect(again).toMatchObject({ date: "2000-01-03", weightKg: 72.1, replacedKg: 72.1 });
      const rows = await tx.select().from(dailyWeights).where(eq(dailyWeights.date, "2000-01-03"));
      expect(rows).toEqual([expect.objectContaining({ weightKg: 72.1, rawEventId: again.rawEventId })]);

      const raws = await tx.select().from(rawEvents).where(eq(rawEvents.kind, "weight"));
      expect(raws.map((r) => r.id)).toEqual(expect.arrayContaining([first.rawEventId, again.rawEventId]));
      expect(raws.find((r) => r.id === again.rawEventId)?.payload).toEqual(nextDay);
    });
  });

  it("소수 셋째 자리는 DB가 반올림한 값으로 돌려준다", async (ctx) => {
    if (!client) return ctx.skip();
    const { saveWeight } = await import("./store.ts");

    await inRollback(async (tx) => {
      const body = { weightKg: 72.456, measuredAt: "2000-01-04T07:00:00+09:00" };
      const res = await saveWeight(tx, body, asInput(body));
      expect(res.weightKg).toBe(72.46);
    });
  });
});
