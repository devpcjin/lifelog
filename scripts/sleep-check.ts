// 로컬 샘플 파일을 summarizeSleep에 넣어 결과를 표로 본다. DB에는 쓰지 않는다.
import { readFileSync } from "node:fs";
import { SleepBody } from "../src/sleep/schema.ts";
import { summarizeSleep } from "../src/sleep/summarize.ts";
import { seoulDateTime } from "../src/time.ts";

const path = process.argv[2] ?? "data/sleep-sample.local.json";
const body = SleepBody.parse(JSON.parse(readFileSync(path, "utf8")));
const { sessions, warnings } = summarizeSleep(body.segments);

console.log(`${path}: 구간 ${body.segments.length}개 → 세션 ${sessions.length}개`);
console.table(
  sessions.map((s) => ({
    wake_date: s.wakeDate,
    sleep_start: seoulDateTime(s.sleepStart),
    sleep_end: seoulDateTime(s.sleepEnd),
    core: s.coreMin,
    deep: s.deepMin,
    rem: s.remMin,
    asleep: s.asleepMin,
    awake: s.awakeMin,
    awake_n: s.awakeCount,
  })),
);
console.log(warnings.length ? `경고 ${warnings.length}개:\n- ${warnings.join("\n- ")}` : "경고 없음");
