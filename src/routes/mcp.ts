import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { secretMatcher } from "../auth.ts";
import { connectReadonly } from "../db/readonly.ts";
import { env } from "../env.ts";
import { createMcpServer } from "../mcp/server.ts";

const isMcpKey = secretMatcher(env.MCP_API_KEY);

const requireBearer = createMiddleware(async (c, next) => {
  const header = c.req.header("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : undefined;
  if (!isMcpKey(token)) {
    c.header("WWW-Authenticate", 'Bearer realm="lifelog"');
    return c.json({ error: "unauthorized" }, 401);
  }
  await next();
});

export const { sql: readonlySql, db: readonlyDb } = connectReadonly(env.DATABASE_URL_READONLY);

export const mcp = new Hono();

mcp.use("*", requireBearer, bodyLimit({ maxSize: 1024 * 1024 }));

// 세션 없는(stateless) 모드: 요청마다 서버와 전송을 새로 만들고 끝나면 버린다.
// 도구가 조회 하나뿐이라 세션 상태가 필요 없고, 메모리에 세션이 쌓이지 않는다.
mcp.all("/", async (c) => {
  const server = createMcpServer(readonlyDb);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true, // SSE 스트림 대신 JSON 한 번으로 응답한다
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(c.req.raw);
  } finally {
    void server.close();
  }
});
