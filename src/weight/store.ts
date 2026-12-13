import { type ExtractTablesWithRelations, desc, eq, lt, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import type * as schema from "../db/schema.ts";
import { dailyWeights, rawEvents } from "../db/schema.ts";
import { seoulDate } from "../time.ts";

// 앱의 db와 트랜잭션(tx)을 모두 받는다. 테스트는 롤백할 트랜잭션 안에서 부른다.
type Db = PgDatabase<PostgresJsQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;

export type Weight = { weightKg: number; measuredAt: Date };

/**
 * 원문을 raw_events에 저장하고 체중을 daily_weights에 upsert한다 (한 트랜잭션).
 * 하루(서울)에 한 값만 남기고, 같은 날 다시 보내면 마지막에 받은 값으로 바꾼다 (오타 고치기, 재전송).
 * - replacedKg: 이번 요청이 덮어쓴 같은 날의 값
 * - previous: 그 전 가장 최근 날의 값. 단축어가 변화량을 보여 줄 때 쓴다.
 */
export async function saveWeight(db: Db, payload: unknown, { weightKg, measuredAt }: Weight) {
  const date = seoulDate(measuredAt);
  return db.transaction(async (tx) => {
    // 원문 보존이 목적이라 파싱 결과가 아니라 받은 body를 그대로 저장한다.
    const [row] = await tx
      .insert(rawEvents)
      .values({ kind: "weight", payload })
      .returning({ id: rawEvents.id });
    const rawEventId = row!.id;

    const [same] = await tx
      .select({ weightKg: dailyWeights.weightKg })
      .from(dailyWeights)
      .where(eq(dailyWeights.date, date));
    const [previous] = await tx
      .select({ date: dailyWeights.date, weightKg: dailyWeights.weightKg })
      .from(dailyWeights)
      .where(lt(dailyWeights.date, date))
      .orderBy(desc(dailyWeights.date))
      .limit(1);

    // numeric(5,2)가 반올림한 값을 돌려받아 응답과 저장값이 같게 한다.
    const [saved] = await tx
      .insert(dailyWeights)
      .values({ date, weightKg, measuredAt, rawEventId })
      .onConflictDoUpdate({
        target: dailyWeights.date,
        set: { weightKg, measuredAt, rawEventId, updatedAt: sql`now()` },
      })
      .returning({ weightKg: dailyWeights.weightKg });

    return {
      rawEventId,
      date,
      weightKg: saved!.weightKg,
      measuredAt,
      replacedKg: same?.weightKg ?? null,
      previous: previous ?? null,
    };
  });
}
