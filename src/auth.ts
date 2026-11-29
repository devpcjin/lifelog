import { createHash, timingSafeEqual } from "node:crypto";

// 길이가 달라도 timingSafeEqual을 쓸 수 있게 해시로 길이를 맞춘다.
const digest = (s: string) => createHash("sha256").update(s).digest();

/** 비밀값 비교. 응답 시간으로 키를 추측할 수 없도록 항상 같은 시간이 걸린다. */
export function secretMatcher(expected: string) {
  const expectedDigest = digest(expected);
  return (given: string | undefined) => timingSafeEqual(digest(given ?? ""), expectedDigest);
}
