import { type ExtractTablesWithRelations, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import type * as schema from "../db/schema.ts";
import { rawEvents, sleepSessions } from "../db/schema.ts";
import type { SleepSession } from "./summarize.ts";

// 앱의 db와 트랜잭션(tx)을 모두 받는다. 테스트는 롤백할 트랜잭션 안에서 부른다.
type Db = PgDatabase<PostgresJsQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;

/**
 * 원문을 raw_events에 저장하고 세션을 sleep_sessions에 upsert한다 (한 트랜잭션).
 * 이미 더 늦게 끝나는 기록이 있는 세션은 덜 완전한 데이터로 보고 덮어쓰지 않으며, skipped로 돌려준다.
 */
export async function saveSleep(db: Db, payload: unknown, sessions: SleepSession[]) {
  return db.transaction(async (tx) => {
    // 원문 보존이 목적이라 파싱 결과가 아니라 받은 body를 그대로 저장한다.
    const [row] = await tx
      .insert(rawEvents)
      .values({ kind: "sleep", payload })
      .returning({ id: rawEvents.id });
    const rawEventId = row!.id;

    if (sessions.length === 0) return { rawEventId, skipped: [] };

    const written = await tx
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
      // excluded는 충돌해서 들어가지 못한 새 행, sleep_sessions는 이미 있던 행이다.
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
        // 단축어가 아직 동기화되지 않은 밤 일부만 보내도, 이미 저장된 온전한 밤을 줄이지 않는다.
        setWhere: sql`excluded.sleep_end >= sleep_sessions.sleep_end`,
      })
      // 새로 들어가거나 갱신된 행만 돌아온다. 조건 때문에 건너뛴 행은 빠진다.
      .returning({ sleepStart: sleepSessions.sleepStart });

    const writtenStarts = new Set(written.map((r) => r.sleepStart.getTime()));
    const skipped = sessions.filter((s) => !writtenStarts.has(s.sleepStart.getTime()));
    return { rawEventId, skipped };
  });
}
