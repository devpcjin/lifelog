import { describe, expect, it } from "vitest";
import { type Segment, summarizeSleep } from "./summarize.ts";

// 모든 데이터는 2000년 1월의 가짜 시각이다. 시각만 주면 +09:00(서울)로 붙인다.
const seg = (value: string, start: string, end: string): Segment => ({
  value,
  start: start.includes("+") || start.endsWith("Z") ? start : `${start}+09:00`,
  end: end.includes("+") || end.endsWith("Z") ? end : `${end}+09:00`,
});

describe("summarizeSleep", () => {
  it("자정을 넘긴 밤을 깬 날 기준으로 요약하고, 잠들기 전·깬 뒤 Awake는 뺀다", () => {
    const { sessions, warnings } = summarizeSleep([
      seg("InBed", "2000-01-01T22:50:00", "2000-01-02T07:10:00"),
      seg("Awake", "2000-01-01T23:00:00", "2000-01-01T23:10:00"), // 잠들기 전
      seg("Core", "2000-01-01T23:10:00", "2000-01-02T01:00:00"),
      seg("Deep", "2000-01-02T01:00:00", "2000-01-02T01:40:00"),
      seg("REM", "2000-01-02T01:40:00", "2000-01-02T02:10:00"),
      seg("Awake", "2000-01-02T02:10:00", "2000-01-02T02:15:00"),
      seg("Awake", "2000-01-02T02:15:00", "2000-01-02T02:20:00"), // 바로 앞 Awake와 붙어 있어 1회
      seg("Core", "2000-01-02T02:20:00", "2000-01-02T04:00:00"),
      seg("Awake", "2000-01-02T04:00:00", "2000-01-02T04:05:00"),
      seg("Core", "2000-01-02T04:05:00", "2000-01-02T06:50:00"),
      seg("Awake", "2000-01-02T06:50:00", "2000-01-02T07:05:00"), // 깬 뒤
    ]);

    expect(warnings).toEqual([]);
    expect(sessions).toEqual([
      {
        wakeDate: "2000-01-02",
        sleepStart: new Date("2000-01-01T23:10:00+09:00"),
        sleepEnd: new Date("2000-01-02T06:50:00+09:00"),
        coreMin: 110 + 100 + 165,
        deepMin: 40,
        remMin: 30,
        awakeMin: 15,
        awakeCount: 2,
        asleepMin: 375 + 40 + 30,
      },
    ]);
  });

  it("밤잠과 낮잠을 세션으로 나누고 둘 다 반환한다", () => {
    const { sessions } = summarizeSleep([
      seg("Core", "2000-01-02T00:30:00", "2000-01-02T07:00:00"),
      seg("Core", "2000-01-02T14:00:00", "2000-01-02T14:40:00"),
    ]);

    expect(sessions.map((s) => [s.wakeDate, s.asleepMin])).toEqual([
      ["2000-01-02", 390],
      ["2000-01-02", 40],
    ]);
  });

  it("공백이 정확히 3시간이면 나누고, 그보다 짧으면 한 세션으로 본다", () => {
    const at = (gapEnd: string) =>
      summarizeSleep([
        seg("Core", "2000-01-02T00:00:00", "2000-01-02T01:00:00"),
        seg("Core", gapEnd, "2000-01-02T05:00:00"),
      ]).sessions.length;

    expect(at("2000-01-02T04:00:00")).toBe(2);
    expect(at("2000-01-02T03:59:00")).toBe(1);
  });

  it("InBed 구간도 세션을 이어 붙이는 데 쓰인다", () => {
    const { sessions } = summarizeSleep([
      seg("InBed", "2000-01-02T00:00:00", "2000-01-02T08:00:00"),
      seg("Core", "2000-01-02T00:10:00", "2000-01-02T01:00:00"),
      seg("Core", "2000-01-02T06:00:00", "2000-01-02T07:00:00"),
    ]);

    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.coreMin).toBe(110);
  });

  it("단계 정보가 없는 밤(InBed·Asleep만)은 버린다", () => {
    const { sessions, warnings } = summarizeSleep([
      seg("InBed", "2000-01-01T23:00:00", "2000-01-02T07:00:00"),
      seg("Asleep", "2000-01-01T23:20:00", "2000-01-02T06:40:00"),
    ]);

    expect(sessions).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it("완전히 같은 구간은 한 번만 센다 (오프셋 표기가 달라도)", () => {
    const { sessions, warnings } = summarizeSleep([
      seg("Core", "2000-01-02T01:00:00", "2000-01-02T02:00:00"),
      seg("Core", "2000-01-02T01:00:00", "2000-01-02T02:00:00"),
      seg("Core", "2000-01-01T16:00:00Z", "2000-01-01T17:00:00Z"),
    ]);

    expect(warnings).toEqual([]);
    expect(sessions[0]!.coreMin).toBe(60);
  });

  it("값만 다르고 시각이 같은 구간은 중복이 아니라 겹침으로 경고한다", () => {
    const { sessions, warnings } = summarizeSleep([
      seg("Core", "2000-01-02T01:00:00", "2000-01-02T02:00:00"),
      seg("Deep", "2000-01-02T01:30:00", "2000-01-02T02:30:00"),
    ]);

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("겹치는 구간");
    expect(sessions[0]!.sleepEnd).toEqual(new Date("2000-01-02T02:30:00+09:00"));
  });

  it("InBed가 다른 구간을 감싸는 건 겹침으로 보지 않는다", () => {
    const { warnings } = summarizeSleep([
      seg("InBed", "2000-01-02T00:00:00", "2000-01-02T03:00:00"),
      seg("Core", "2000-01-02T00:10:00", "2000-01-02T02:00:00"),
    ]);

    expect(warnings).toEqual([]);
  });

  it("분은 초 단위로 합친 뒤 마지막에 반올림한다", () => {
    // 40초 × 3 = 120초 = 2분 (구간마다 반올림했다면 3분)
    const { sessions } = summarizeSleep([
      seg("Core", "2000-01-02T01:00:00", "2000-01-02T01:00:40"),
      seg("Core", "2000-01-02T01:10:00", "2000-01-02T01:10:40"),
      seg("Core", "2000-01-02T01:20:00", "2000-01-02T01:20:40"),
    ]);

    expect(sessions[0]!.coreMin).toBe(2);
  });

  it("wake_date는 UTC가 아니라 서울 날짜다", () => {
    const { sessions } = summarizeSleep([
      seg("Core", "2000-01-01T16:00:00Z", "2000-01-01T23:30:00Z"), // 서울 1/2 08:30
    ]);

    expect(sessions[0]!.wakeDate).toBe("2000-01-02");
  });

  it("입력 순서가 뒤섞여 있어도 시간순으로 처리한다", () => {
    const { sessions } = summarizeSleep([
      seg("REM", "2000-01-02T02:00:00", "2000-01-02T02:30:00"),
      seg("Core", "2000-01-02T01:00:00", "2000-01-02T02:00:00"),
    ]);

    expect(sessions[0]!.sleepStart).toEqual(new Date("2000-01-02T01:00:00+09:00"));
    expect(sessions[0]!.sleepEnd).toEqual(new Date("2000-01-02T02:30:00+09:00"));
  });
});
