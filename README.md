# lifelog

Apple Health 데이터를 iOS 단축어로 받아 Postgres에 저장하고, MCP로 Claude에 제공하는 개인 서버.

## 로컬 실행

```sh
cp .env.example .env          # 비밀값 채우기 (openssl rand -hex 32)
pnpm install
docker compose up -d --wait   # Postgres
pnpm db:migrate               # 마이그레이션 적용 + 읽기 전용 계정 비밀번호 설정
pnpm dev                      # http://0.0.0.0:3000
```

```sh
pnpm test          # 수면 요약 단위 테스트
pnpm sleep:check   # data/sleep-sample.local.json(커밋 안 됨)을 요약해 표로 출력
```

스키마를 바꾸면 `src/db/schema.ts`를 고친 뒤 `pnpm db:generate`로 마이그레이션을 만들고 `pnpm db:migrate`로 적용한다.

## curl 테스트

```sh
curl localhost:3000/health

curl -X POST localhost:3000/ingest/sleep \
  -H "X-API-Key: $INGEST_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"segments":[{"value":"Core","start":"2000-01-01T23:10:00+09:00","end":"2000-01-02T01:00:00+09:00"}]}'
# → 201 {"id":1,"segmentCount":1,"sessions":[...],"warnings":[]}
```

아이폰에서는 `localhost` 대신 Mac의 와이파이 IP(`ipconfig getifaddr en0`)를 쓴다.

## MCP (Claude 데스크톱)

`src/mcp/stdio.ts`는 stdio MCP 서버이고, 도구는 `get_sleep(from?, to?)` 하나다.
DB에는 `sleep_sessions`만 읽을 수 있는 `lifelog_readonly` 계정(`DATABASE_URL_READONLY`)으로 접속한다.

### Inspector로 테스트

```sh
pnpm mcp:inspect   # 브라우저에서 Inspector UI가 열린다 → Connect → Tools → get_sleep
```

UI 없이 터미널에서 바로 호출하려면 `--cli`를 붙인다.

```sh
pnpm dlx @modelcontextprotocol/inspector --cli node --env-file=.env src/mcp/stdio.ts \
  --method tools/call --tool-name get_sleep --tool-arg from=2000-01-01 --tool-arg to=2000-01-07
```

### Claude 데스크톱 연결

`examples/claude_desktop_config.json`의 `mcpServers.lifelog`를
`~/Library/Application Support/Claude/claude_desktop_config.json`에 합치고 Claude 데스크톱을 다시 시작한다.

- 데스크톱 앱은 셸 PATH를 모르므로 `node`도 절대 경로로 적는다 (`which node`). nvm으로 Node를 바꾸면 이 경로도 바꾼다.
- 비밀값은 설정 파일에 넣지 않는다. `--env-file`로 프로젝트 `.env`를 읽는다.
- Node 26은 `.ts`를 바로 실행하므로 tsx 없이 띄운다.
- 로그는 stderr로만 나가고 `~/Library/Logs/Claude/mcp-server-lifelog.log`에서 볼 수 있다.
