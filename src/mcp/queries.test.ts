import { describe, expect, it } from "vitest";
import { resolveRange, SLEEP_RANGE, WEIGHT_RANGE } from "./queries.ts";

const today = "2000-03-10";

describe("resolveRange (수면: 기본 7일, 최대 90일)", () => {
  it("아무것도 안 주면 오늘 포함 최근 7일", () => {
    expect(resolveRange({}, SLEEP_RANGE, today)).toEqual({ from: "2000-03-04", to: "2000-03-10" });
  });

  it("to만 주면 그날까지 7일", () => {
    expect(resolveRange({ to: "2000-03-01" }, SLEEP_RANGE, today)).toEqual({ from: "2000-02-24", to: "2000-03-01" });
  });

  it("from만 주면 오늘까지", () => {
    expect(resolveRange({ from: "2000-03-01" }, SLEEP_RANGE, today)).toEqual({ from: "2000-03-01", to: "2000-03-10" });
  });

  it("90일까지는 허용하고 91일부터 거절한다", () => {
    expect(resolveRange({ from: "2000-01-01", to: "2000-03-30" }, SLEEP_RANGE, today)).toEqual({
      from: "2000-01-01",
      to: "2000-03-30",
    });
    expect(() => resolveRange({ from: "2000-01-01", to: "2000-03-31" }, SLEEP_RANGE, today)).toThrow(RangeError);
  });

  it("from이 to보다 늦거나 없는 날짜면 거절한다", () => {
    expect(() => resolveRange({ from: "2000-03-05", to: "2000-03-01" }, SLEEP_RANGE, today)).toThrow(RangeError);
    expect(() => resolveRange({ from: "2000-02-30" }, SLEEP_RANGE, today)).toThrow(RangeError);
  });
});

describe("resolveRange (체중: 기본 30일, 최대 366일)", () => {
  it("아무것도 안 주면 오늘 포함 최근 30일", () => {
    expect(resolveRange({}, WEIGHT_RANGE, today)).toEqual({ from: "2000-02-10", to: "2000-03-10" });
  });

  it("366일까지는 허용하고 367일부터 거절한다", () => {
    // 2000년은 윤년이라 1월 1일부터 12월 31일까지가 366일이다.
    expect(resolveRange({ from: "2000-01-01", to: "2000-12-31" }, WEIGHT_RANGE, today)).toEqual({
      from: "2000-01-01",
      to: "2000-12-31",
    });
    expect(() => resolveRange({ from: "2000-01-01", to: "2001-01-01" }, WEIGHT_RANGE, today)).toThrow(RangeError);
  });
});
