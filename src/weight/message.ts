// 단축어가 응답을 그대로 알림으로 띄운다. 문구를 바꿀 때 단축어를 다시 공유하지 않도록 서버에서 만든다.

export type Saved = {
  date: string;
  weightKg: number;
  replacedKg: number | null;
  previous: { date: string; weightKg: number } | null;
};

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
// 72.1 - 72.4가 -0.30000000000000426이 되지 않게 저장 단위(소수 둘째 자리)로 맞춘다.
const round2 = (n: number) => Math.round(n * 100) / 100;

/** 직전 날 대비 변화량(diffKg)과 알림 문구를 붙인다. */
export function describeWeight({ date, weightKg, replacedKg, previous }: Saved) {
  const prev = previous && { ...previous, diffKg: round2(weightKg - previous.weightKg) };

  let message: string;
  // 재전송은 같은 값을 덮어쓰므로 수정이 아니다.
  if (replacedKg !== null && replacedKg !== weightKg) {
    message = `${weightKg}kg으로 수정 (${replacedKg}kg)`;
  } else if (!prev) {
    message = `${weightKg}kg 기록`;
  } else {
    const days = daysBetween(prev.date, date);
    const when = days === 1 ? "어제" : `${days}일 전`;
    const sign = prev.diffKg > 0 ? "+" : "";
    message =
      prev.diffKg === 0 ? `${weightKg}kg (${when}와 같음)` : `${weightKg}kg (${when}보다 ${sign}${prev.diffKg}kg)`;
  }

  return { previous: prev, message };
}
