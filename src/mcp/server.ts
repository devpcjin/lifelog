import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import pkg from "../../package.json" with { type: "json" };
import { type Db, DATE_PATTERN, getSleep, MAX_RANGE_DAYS, resolveRange } from "./queries.ts";

const GET_SLEEP_DESCRIPTION = `Apple Watch로 기록한 수면 세션을 깬 날(wake_date, Asia/Seoul) 기준으로 조회한다.
- from, to를 생략하면 오늘까지 최근 7일. 최대 ${MAX_RANGE_DAYS}일.
- 같은 날짜에 여러 세션이 있을 수 있고, 낮 시간대의 짧은 세션은 낮잠이다.
- 기록이 없는 날은 워치를 안 차고 잤을 수 있다. 잠을 안 잤다고 단정하지 않는다.
- sleepStart, sleepEnd는 서울 현지 시각. asleepMin = coreMin + deepMin + remMin. awakeMin, awakeCount는 잠든 뒤 깬 시간과 횟수.`;

const dateArg = (what: string) =>
  z.string().regex(DATE_PATTERN).optional().describe(`${what} (YYYY-MM-DD, wake_date 기준, 포함)`);

/** 도구를 등록한 MCP 서버를 만든다. 전송 방식(stdio/HTTP)은 호출한 쪽이 붙인다. */
export function createMcpServer(db: Db) {
  // 버전은 package.json 하나만 고치면 되도록 거기서 읽는다.
  const server = new McpServer({ name: "lifelog", version: pkg.version });

  server.registerTool(
    "get_sleep",
    {
      title: "수면 기록 조회",
      description: GET_SLEEP_DESCRIPTION,
      inputSchema: { from: dateArg("시작일"), to: dateArg("종료일") },
      annotations: { readOnlyHint: true },
    },
    async (input) => {
      let range;
      try {
        range = resolveRange(input);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        return { isError: true, content: [{ type: "text", text: e.message }] };
      }

      const sessions = await getSleep(db, range);
      // 토큰을 아끼려고 들여쓰기 없는 JSON으로 보낸다.
      return { content: [{ type: "text", text: JSON.stringify({ ...range, sessions }) }] };
    },
  );

  return server;
}
