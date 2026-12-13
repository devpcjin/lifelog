import { describe, expect, it } from "vitest";
import { describeWeight } from "./message.ts";

const day1 = { date: "2000-03-02", weightKg: 72.4 };

describe("describeWeight", () => {
  it("첫 기록", () => {
    expect(describeWeight({ date: "2000-03-02", weightKg: 72.4, replacedKg: null, previous: null })).toEqual({
      previous: null,
      message: "72.4kg 기록",
    });
  });

  it("어제보다 줄면 부동소수 오차 없이 차이를 보여 준다", () => {
    expect(describeWeight({ date: "2000-03-03", weightKg: 72.1, replacedKg: null, previous: day1 })).toEqual({
      previous: { ...day1, diffKg: -0.3 },
      message: "72.1kg (어제보다 -0.3kg)",
    });
  });

  it("며칠 만에 늘면 +와 일수를 붙인다", () => {
    expect(describeWeight({ date: "2000-03-05", weightKg: 72.9, replacedKg: null, previous: day1 }).message).toBe(
      "72.9kg (3일 전보다 +0.5kg)",
    );
  });

  it("변화가 없으면 같음", () => {
    expect(describeWeight({ date: "2000-03-03", weightKg: 72.4, replacedKg: null, previous: day1 }).message).toBe(
      "72.4kg (어제와 같음)",
    );
  });

  it("같은 날 다른 값으로 고치면 수정 문구", () => {
    expect(describeWeight({ date: "2000-03-02", weightKg: 72.4, replacedKg: 72.7, previous: null }).message).toBe(
      "72.4kg으로 수정 (72.7kg)",
    );
  });

  it("같은 값을 다시 보내면 수정이 아니다", () => {
    expect(describeWeight({ date: "2000-03-03", weightKg: 72.1, replacedKg: 72.1, previous: day1 }).message).toBe(
      "72.1kg (어제보다 -0.3kg)",
    );
  });
});
