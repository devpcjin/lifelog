import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { version } from "../version.ts";
import {
  type DateRange,
  type Db,
  DATE_PATTERN,
  getSleep,
  getWeight,
  type RangeLimits,
  resolveRange,
  SLEEP_RANGE,
  WEIGHT_RANGE,
} from "./queries.ts";

const GET_SLEEP_DESCRIPTION = `Apple Watch로 기록한 수면 세션을 깬 날(wake_date, Asia/Seoul) 기준으로 조회한다.
- from, to를 생략하면 오늘까지 최근 ${SLEEP_RANGE.defaultDays}일. 최대 ${SLEEP_RANGE.maxDays}일.
- 같은 날짜에 여러 세션이 있을 수 있고, 낮 시간대의 짧은 세션은 낮잠이다.
- 기록이 없는 날은 워치를 안 차고 잤을 수 있다. 잠을 안 잤다고 단정하지 않는다.
- sleepStart, sleepEnd는 서울 현지 시각. asleepMin = coreMin + deepMin + remMin. awakeMin, awakeCount는 잠든 뒤 깬 시간과 횟수.`;

const GET_WEIGHT_DESCRIPTION = `직접 재서 입력한 체중(kg)을 잰 날(date, Asia/Seoul) 기준으로 조회한다. 추세 분석용이다.
- from, to를 생략하면 오늘까지 최근 ${WEIGHT_RANGE.defaultDays}일. 최대 ${WEIGHT_RANGE.maxDays}일.
- 하루에 한 값이다. 같은 날 여러 번 입력했으면 마지막 값만 남는다.
- 기록이 없는 날은 재지 않은 날이다. 빈 날의 값을 지어내거나 보간해서 실제 기록처럼 말하지 않는다.
- measuredAt은 서울 현지 시각. 잰 시각(아침/저녁)에 따라 하루 안에서도 값이 달라질 수 있다.`;

const dateArg = (what: string, basis: string) =>
  z.string().regex(DATE_PATTERN).optional().describe(`${what} (YYYY-MM-DD, ${basis} 기준, 포함)`);

/** 범위를 풀어 조회하고 JSON 텍스트로 돌려준다. 잘못된 범위는 도구 오류로 알린다. */
async function rangeResult(
  input: { from?: string; to?: string },
  limits: RangeLimits,
  query: (range: DateRange) => Promise<object>,
) {
  let range;
  try {
    range = resolveRange(input, limits);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    return { isError: true, content: [{ type: "text" as const, text: e.message }] };
  }
  // 토큰을 아끼려고 들여쓰기 없는 JSON으로 보낸다.
  return { content: [{ type: "text" as const, text: JSON.stringify({ ...range, ...(await query(range)) }) }] };
}

/** 도구를 등록한 MCP 서버를 만든다. 전송 방식(stdio/HTTP)은 호출한 쪽이 붙인다. */
export function createMcpServer(db: Db) {
  // 버전은 package.json 하나만 고치면 되도록 거기서 읽는다.
  const server = new McpServer({ name: "lifelog", version });

  server.registerTool(
    "get_sleep",
    {
      title: "수면 기록 조회",
      description: GET_SLEEP_DESCRIPTION,
      inputSchema: { from: dateArg("시작일", "wake_date"), to: dateArg("종료일", "wake_date") },
      annotations: { readOnlyHint: true },
    },
    (input) => rangeResult(input, SLEEP_RANGE, async (range) => ({ sessions: await getSleep(db, range) })),
  );

  server.registerTool(
    "get_weight",
    {
      title: "체중 기록 조회",
      description: GET_WEIGHT_DESCRIPTION,
      inputSchema: { from: dateArg("시작일", "date"), to: dateArg("종료일", "date") },
      annotations: { readOnlyHint: true },
    },
    (input) => rangeResult(input, WEIGHT_RANGE, async (range) => ({ weights: await getWeight(db, range) })),
  );

  return server;
}
