import { seoulDate, seoulDateTime } from "../time.ts";

export type Segment = { value: string; start: string; end: string };

export type SleepSession = {
  wakeDate: string;
  sleepStart: Date;
  sleepEnd: Date;
  coreMin: number;
  deepMin: number;
  remMin: number;
  awakeMin: number;
  awakeCount: number;
  asleepMin: number;
};

export type SummarizeResult = { sessions: SleepSession[]; warnings: string[] };

const SESSION_GAP_MS = 3 * 60 * 60 * 1000;
const STAGES = new Set(["Core", "Deep", "REM"]);
const AWAKE = "Awake";

type Interval = { value: string; start: number; end: number };

const seconds = (ms: number) => ms / 1000;
const toMinutes = (sec: number) => Math.round(sec / 60);
const describe = (i: Interval) => `${i.value} ${seoulDateTime(i.start)}~${seoulDateTime(i.end)}`;

export function summarizeSleep(segments: readonly Segment[]): SummarizeResult {
  const warnings: string[] = [];
  const intervals = dedupeAndSort(segments, warnings);
  warnOverlaps(intervals, warnings);

  const sessions = splitSessions(intervals)
    .map(summarizeSession)
    .filter((s): s is SleepSession => s !== null);

  return { sessions, warnings };
}

function dedupeAndSort(segments: readonly Segment[], warnings: string[]): Interval[] {
  const seen = new Set<string>();
  const intervals: Interval[] = [];

  for (const s of segments) {
    const interval = { value: s.value, start: Date.parse(s.start), end: Date.parse(s.end) };
    if (!(interval.end > interval.start)) {
      warnings.push(`길이가 0 이하인 구간을 건너뜀: ${s.value} ${s.start}~${s.end}`);
      continue;
    }
    // 같은 시각을 다른 오프셋으로 적어도 같은 구간으로 본다.
    const key = `${interval.value}|${interval.start}|${interval.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    intervals.push(interval);
  }

  return intervals.sort((a, b) => a.start - b.start || a.end - b.end);
}

// InBed처럼 원래 다른 구간을 감싸는 값은 제외하고, 수면 단계와 Awake끼리만 본다.
function warnOverlaps(intervals: Interval[], warnings: string[]) {
  let last: Interval | undefined;
  for (const cur of intervals) {
    if (!STAGES.has(cur.value) && cur.value !== AWAKE) continue;
    if (last && cur.start < last.end) {
      warnings.push(`겹치는 구간: ${describe(last)} / ${describe(cur)}`);
    }
    if (!last || cur.end > last.end) last = cur;
  }
}

function splitSessions(intervals: Interval[]): Interval[][] {
  const groups: Interval[][] = [];
  let groupEnd = -Infinity;

  for (const cur of intervals) {
    if (cur.start - groupEnd >= SESSION_GAP_MS) groups.push([]);
    groups.at(-1)!.push(cur);
    groupEnd = Math.max(groupEnd, cur.end);
  }

  return groups;
}

function summarizeSession(group: Interval[]): SleepSession | null {
  const sleep = group.filter((i) => STAGES.has(i.value));
  if (sleep.length === 0) return null;

  const sleepStart = sleep[0]!.start;
  const sleepEnd = Math.max(...sleep.map((i) => i.end));

  const stageSec = { Core: 0, Deep: 0, REM: 0 } as Record<string, number>;
  for (const i of sleep) stageSec[i.value]! += seconds(i.end - i.start);

  // 잠들기 전·깬 뒤 Awake는 잘라내고, 맞닿거나 겹친 Awake는 한 번으로 센다.
  let awakeSec = 0;
  let awakeCount = 0;
  let awakeEnd = -Infinity;
  for (const i of group) {
    if (i.value !== AWAKE) continue;
    const start = Math.max(i.start, sleepStart);
    const end = Math.min(i.end, sleepEnd);
    if (end <= start) continue;
    awakeSec += seconds(end - start);
    if (start > awakeEnd) awakeCount++;
    awakeEnd = Math.max(awakeEnd, end);
  }

  const coreMin = toMinutes(stageSec.Core!);
  const deepMin = toMinutes(stageSec.Deep!);
  const remMin = toMinutes(stageSec.REM!);

  return {
    wakeDate: seoulDate(sleepEnd),
    sleepStart: new Date(sleepStart),
    sleepEnd: new Date(sleepEnd),
    coreMin,
    deepMin,
    remMin,
    awakeMin: toMinutes(awakeSec),
    awakeCount,
    // DB의 generated column과 같은 식으로 계산한다.
    asleepMin: coreMin + deepMin + remMin,
  };
}
