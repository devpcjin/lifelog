// MCP 도구가 쓰는 조회. stdio와 나중의 HTTP(/mcp)가 같이 쓰도록 DB 연결은 인자로 받는다.
import { asc, between } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../db/schema.ts";
import { dailyWeights, sleepSessions } from "../db/schema.ts";
import { seoulDate, seoulMinute } from "../time.ts";

export type Db = PostgresJsDatabase<typeof schema>;
export type DateRange = { from: string; to: string };

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export type RangeLimits = { defaultDays: number; maxDays: number };
export const SLEEP_RANGE: RangeLimits = { defaultDays: 7, maxDays: 90 };
// 체중은 추세를 보려고 부르므로 더 길게 본다.
export const WEIGHT_RANGE: RangeLimits = { defaultDays: 30, maxDays: 366 };

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// 2000-02-30처럼 형식만 맞는 날짜는 하루 더하기 0 결과가 달라진다.
const isRealDate = (date: string) => DATE_PATTERN.test(date) && addDays(date, 0) === date;

const daysBetween = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** to 기본값은 오늘(서울), from 기본값은 to 포함 최근 defaultDays일. 잘못된 범위는 RangeError. */
export function resolveRange(
  input: { from?: string; to?: string },
  { defaultDays, maxDays }: RangeLimits,
  today: string = seoulDate(Date.now()),
): DateRange {
  for (const [name, value] of Object.entries(input)) {
    if (value !== undefined && !isRealDate(value)) {
      throw new RangeError(`${name}는 YYYY-MM-DD 형식의 실제 날짜여야 합니다: ${value}`);
    }
  }

  const to = input.to ?? today;
  const from = input.from ?? addDays(to, -(defaultDays - 1));

  if (from > to) throw new RangeError(`from(${from})이 to(${to})보다 늦습니다.`);
  if (daysBetween(from, to) + 1 > maxDays) {
    throw new RangeError(`조회 범위는 최대 ${maxDays}일입니다: ${from}~${to}`);
  }
  return { from, to };
}

export async function getSleep(db: Db, { from, to }: DateRange) {
  const rows = await db
    .select()
    .from(sleepSessions)
    .where(between(sleepSessions.wakeDate, from, to))
    .orderBy(asc(sleepSessions.sleepStart));

  return rows.map((r) => ({
    wakeDate: r.wakeDate,
    sleepStart: seoulMinute(r.sleepStart),
    sleepEnd: seoulMinute(r.sleepEnd),
    asleepMin: r.asleepMin,
    coreMin: r.coreMin,
    deepMin: r.deepMin,
    remMin: r.remMin,
    awakeMin: r.awakeMin,
    awakeCount: r.awakeCount,
  }));
}

export async function getWeight(db: Db, { from, to }: DateRange) {
  const rows = await db
    .select()
    .from(dailyWeights)
    .where(between(dailyWeights.date, from, to))
    .orderBy(asc(dailyWeights.date));

  return rows.map((r) => ({ date: r.date, weightKg: r.weightKg, measuredAt: seoulMinute(r.measuredAt) }));
}
