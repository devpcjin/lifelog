import { z } from "zod";

// 범위는 daily_weights의 CHECK와 같다. 소수 셋째 자리부터는 DB(numeric(5,2))가 반올림한다.
export const WeightBody = z.looseObject({
  weightKg: z.number().min(20).max(300),
  // 생략하면 서버가 받은 시각으로 기록한다.
  measuredAt: z.iso.datetime({ offset: true }).optional(),
});
