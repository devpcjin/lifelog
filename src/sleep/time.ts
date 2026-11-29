const TIME_ZONE = "Asia/Seoul";

// en-CA는 YYYY-MM-DD, sv-SE는 YYYY-MM-DD HH:mm:ss 형태로 포맷된다.
const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const dateTimeFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  dateStyle: "short",
  timeStyle: "medium",
});

const minuteFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  dateStyle: "short",
  timeStyle: "short",
});

export const seoulDate = (d: Date | number) => dateFormat.format(d);
export const seoulDateTime = (d: Date | number) => dateTimeFormat.format(d);
// YYYY-MM-DD HH:mm. MCP 응답처럼 초가 필요 없는 곳에서 쓴다.
export const seoulMinute = (d: Date | number) => minuteFormat.format(d);
