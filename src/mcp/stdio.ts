// Claude 데스크톱이 프로세스로 띄우는 로컬 MCP 서버 (로컬 개발용). NAS에서는 HTTP /mcp를 쓴다.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { connectReadonly } from "../db/readonly.ts";
import { createMcpServer } from "./server.ts";

// stdout은 MCP 프로토콜 전용이라, 라이브러리가 찍는 로그까지 모두 stderr로 돌린다.
// (import는 이보다 먼저 실행되지만, 위 모듈들은 불러올 때 로그를 찍지 않는다.)
console.log = console.info = console.debug = console.error;

const url = z.url().parse(process.env.DATABASE_URL_READONLY, {
  error: () => "DATABASE_URL_READONLY가 없거나 URL 형식이 아닙니다 (.env 확인)",
});

// 요청이 순서대로 오니 연결은 하나면 된다.
const { sql, db } = connectReadonly(url, { onnotice: (n) => console.error("[pg]", n.message) });
const server = createMcpServer(db);

await server.connect(new StdioServerTransport());
console.error("lifelog MCP (stdio) ready");

// Claude 데스크톱이 stdin을 닫거나 종료 신호를 보내면 DB 연결을 정리한다.
const shutdown = () => void sql.end().then(() => process.exit(0));
process.stdin.on("close", shutdown);
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
