import { sql } from "drizzle-orm";
import { bigint, check, date, index, integer, jsonb, numeric, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const rawEvents = pgTable(
  "raw_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_raw_events_kind_received_at").on(t.kind, t.receivedAt)],
);

export const sleepSessions = pgTable(
  "sleep_sessions",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    // 낮잠 때문에 하루에 세션이 여러 개일 수 있어 PK가 아니다.
    wakeDate: date("wake_date").notNull(),
    // 같은 밤을 다시 보내면 이 값으로 upsert한다.
    sleepStart: timestamp("sleep_start", { withTimezone: true }).notNull().unique(),
    sleepEnd: timestamp("sleep_end", { withTimezone: true }).notNull(),
    coreMin: integer("core_min").notNull().default(0),
    deepMin: integer("deep_min").notNull().default(0),
    remMin: integer("rem_min").notNull().default(0),
    awakeMin: integer("awake_min").notNull().default(0),
    awakeCount: integer("awake_count").notNull().default(0),
    asleepMin: integer("asleep_min").generatedAlwaysAs(sql`core_min + deep_min + rem_min`),
    rawEventId: bigint("raw_event_id", { mode: "number" })
      .notNull()
      .references(() => rawEvents.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // 처음 스키마(이름 없는 check)에 Postgres가 자동으로 붙였던 이름을 그대로 쓴다.
  (t) => [
    check("sleep_sessions_check", sql`${t.sleepEnd} > ${t.sleepStart}`),
    index("idx_sleep_sessions_wake_date").on(t.wakeDate),
  ],
);

export const dailyWeights = pgTable(
  "daily_weights",
  {
    // 서울 기준 잰 날. 같은 날 다시 보내면 이 값으로 upsert한다 (마지막에 받은 값이 남는다).
    date: date("date").primaryKey(),
    weightKg: numeric("weight_kg", { precision: 5, scale: 2, mode: "number" }).notNull(),
    measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
    rawEventId: bigint("raw_event_id", { mode: "number" })
      .notNull()
      .references(() => rawEvents.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("daily_weights_weight_kg_check", sql`${t.weightKg} between 20 and 300`)],
);
