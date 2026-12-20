import { type ExtractTablesWithRelations, and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import type * as schema from "../db/schema.ts";
import { rawEvents, sleepSessions } from "../db/schema.ts";
import type { SleepSession } from "./summarize.ts";

// 앱의 db와 트랜잭션(tx)을 모두 받는다. 테스트는 롤백할 트랜잭션 안에서 부른다.
type Db = PgDatabase<PostgresJsQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;

/**
 * - shorter: 같은 잠든 시각에 더 늦게 끝나는 기록이 이미 있다 (동기화가 덜 된 일부 데이터)
 * - fragment: 더 일찍 잠든 기록이 이 세션과 시간이 겹친다 (단축어 조회 기간의 시작에서 앞부분이 잘린 밤)
 */
export type SkipReason = "shorter" | "fragment";
export type Skipped = { session: SleepSession; reason: SkipReason };
export type Replaced = { sleepStart: Date; sleepEnd: Date };

const overlaps = (a: { sleepStart: Date; sleepEnd: Date }, b: { sleepStart: Date; sleepEnd: Date }) =>
  a.sleepStart < b.sleepEnd && b.sleepStart < a.sleepEnd;

/**
 * 원문을 raw_events에 저장하고 세션을 sleep_sessions에 upsert한다 (한 트랜잭션).
 *
 * 세션은 3시간 이상 비어야 나뉘므로, 잠든 시각이 다른데 시간이 겹치는 두 세션은 같은 밤이다.
 * 그중 더 일찍 잠든 쪽이 온전한 밤이라 보고 그것만 남긴다.
 * - 새 세션이 잘린 쪽이면 저장하지 않고 skipped(fragment)로 돌려준다.
 * - 이미 저장된 행이 잘린 쪽이면 지우고 replaced로 돌려준다.
 * 같은 잠든 시각의 기록이 이미 더 늦게 끝나면 덮어쓰지 않고 skipped(shorter)로 돌려준다.
 * 완전히 같은 원문이 이미 있으면 원문은 새로 저장하지 않고 duplicate로 알린다 (rawEventId는 기존 행).
 */
export async function saveSleep(db: Db, payload: unknown, sessions: SleepSession[]) {
  return db.transaction(async (tx) => {
    // 원문 보존이 목적이라 파싱 결과가 아니라 받은 body를 그대로 저장한다.
    // 완전히 같은 원문이 이미 있으면 새로 쌓지 않고 그 행을 쓴다. 요약은 아래에서 똑같이 다시 계산한다.
    const [inserted] = await tx
      .insert(rawEvents)
      .values({ kind: "sleep", payload })
      .onConflictDoNothing({ target: rawEvents.payloadMd5, where: sql`kind = 'sleep'` })
      .returning({ id: rawEvents.id });
    const duplicate = !inserted;
    const [row] = inserted
      ? [inserted]
      : await tx
          .select({ id: rawEvents.id })
          .from(rawEvents)
          .where(and(eq(rawEvents.kind, "sleep"), sql`${rawEvents.payloadMd5} = md5(${JSON.stringify(payload)}::jsonb::text)`));
    const rawEventId = row!.id;

    const skipped: Skipped[] = [];
    const replaced: Replaced[] = [];
    if (sessions.length === 0) return { rawEventId, duplicate, skipped, replaced };

    // 보낸 세션 전체 범위와 겹치는 기존 행을 한 번에 읽어 온다. 며칠치라 몇 행 안 된다.
    const minStart = new Date(Math.min(...sessions.map((s) => s.sleepStart.getTime())));
    const maxEnd = new Date(Math.max(...sessions.map((s) => s.sleepEnd.getTime())));
    const existing = await tx
      .select({ id: sleepSessions.id, sleepStart: sleepSessions.sleepStart, sleepEnd: sleepSessions.sleepEnd })
      .from(sleepSessions)
      .where(and(lt(sleepSessions.sleepStart, maxEnd), gt(sleepSessions.sleepEnd, minStart)));

    const toWrite: SleepSession[] = [];
    const toDelete = new Map<number, Replaced>();
    for (const s of sessions) {
      const others = existing.filter((e) => e.sleepStart.getTime() !== s.sleepStart.getTime() && overlaps(e, s));
      if (others.some((e) => e.sleepStart < s.sleepStart)) {
        skipped.push({ session: s, reason: "fragment" });
        continue;
      }
      for (const e of others) toDelete.set(e.id, { sleepStart: e.sleepStart, sleepEnd: e.sleepEnd });
      toWrite.push(s);
    }

    if (toDelete.size > 0) {
      await tx.delete(sleepSessions).where(inArray(sleepSessions.id, [...toDelete.keys()]));
      replaced.push(...toDelete.values());
    }
    if (toWrite.length === 0) return { rawEventId, duplicate, skipped, replaced };

    const written = await tx
      .insert(sleepSessions)
      .values(
        toWrite.map((s) => ({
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
    for (const s of toWrite) {
      if (!writtenStarts.has(s.sleepStart.getTime())) skipped.push({ session: s, reason: "shorter" });
    }
    return { rawEventId, duplicate, skipped, replaced };
  });
}
