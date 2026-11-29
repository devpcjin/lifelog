import { z } from "zod";

// 단축어가 붙이는 source 같은 추가 키는 그대로 통과시킨다.
export const SleepBody = z.looseObject({
  segments: z
    .array(
      z.looseObject({
        value: z.string(),
        start: z.iso.datetime({ offset: true }),
        end: z.iso.datetime({ offset: true }),
      }),
    )
    .min(1),
});
