import { describe, expect, it } from "vitest";
import { resolveRange } from "./queries.ts";

const today = "2000-03-10";

describe("resolveRange", () => {
  it("아무것도 안 주면 오늘 포함 최근 7일", () => {
    expect(resolveRange({}, today)).toEqual({ from: "2000-03-04", to: "2000-03-10" });
  });

  it("to만 주면 그날까지 7일", () => {
    expect(resolveRange({ to: "2000-03-01" }, today)).toEqual({ from: "2000-02-24", to: "2000-03-01" });
  });

  it("from만 주면 오늘까지", () => {
    expect(resolveRange({ from: "2000-03-01" }, today)).toEqual({ from: "2000-03-01", to: "2000-03-10" });
  });

  it("90일까지는 허용하고 91일부터 거절한다", () => {
    expect(resolveRange({ from: "2000-01-01", to: "2000-03-30" }, today)).toEqual({
      from: "2000-01-01",
      to: "2000-03-30",
    });
    expect(() => resolveRange({ from: "2000-01-01", to: "2000-03-31" }, today)).toThrow(RangeError);
  });

  it("from이 to보다 늦거나 없는 날짜면 거절한다", () => {
    expect(() => resolveRange({ from: "2000-03-05", to: "2000-03-01" }, today)).toThrow(RangeError);
    expect(() => resolveRange({ from: "2000-02-30" }, today)).toThrow(RangeError);
  });
});
