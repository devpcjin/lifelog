# 수면 조회 get_sleep

Claude가 MCP 도구 `get_sleep(from?, to?)`로 깬 날 기준 수면 세션을 읽는다. 범위를 생략하면 오늘(서울)까지 최근 7일, 최대 90일이며, 잘못된 범위는 도구 오류로 알려 준다. claude.ai 커넥터는 HTTP `/mcp`(Bearer 키)로, Claude 데스크톱은 stdio 프로세스로 같은 도구를 부른다.

## Sub-features

- `get-range` from/to 범위의 세션을 서울 시각 문자열과 단계별 분으로 돌려준다.
- `get-default` 인자가 없으면 오늘까지 7일 범위를 돌려준다.
- `get-invalid` from > to, 형식이 맞지 않는 날짜, 90일 초과는 `isError: true`와 이유를 돌려준다.
- `get-auth` HTTP는 Bearer 키가 없거나 틀리면 401과 `WWW-Authenticate`.
- `get-stdio` Claude 데스크톱 경로에서 같은 결과.

## How to get to it (user POV)

- claude.ai 커스텀 커넥터 → `POST https://<기기>.<tailnet>.ts.net/mcp` (`Authorization: Bearer <MCP_API_KEY>`).
- Claude 데스크톱이 `examples/claude_desktop_config.json`대로 `node --env-file=.env src/mcp/stdio.ts`를 띄운다.
- 개발자가 `pnpm mcp:inspect` 또는 README의 curl 예시로 부른다.

## Driving it with verify.sh

Preconditions:

- `$V doctor` 통과.
- [수면 수집](./ingest-sleep.md)의 레시피를 끝까지 돌려 2000-03-02, 2000-03-03 두 세션이 저장돼 있다. 없으면 `$V ingest full-night.json` 과 `$V ingest truncated-plus-next.json`을 먼저 보낸다.

- **범위 조회, HTTP (`get-range`).** `$V mcp '{"from":"2000-03-01","to":"2000-03-07"}' range`. `HTTP 200`, `result.content[0].text`에 `"sleepStart":"2000-03-01 23:10"`, `"asleepMin":460,"coreMin":350,"deepMin":60,"remMin":50,"awakeMin":10,"awakeCount":1`와 `"wakeDate":"2000-03-03"` 세션.
- **범위 조회, stdio (`get-stdio`).** `$V stdio '{"from":"2000-03-01","to":"2000-03-07"}' range`. 첫 줄 `serverInfo` `"name":"lifelog"`, 버전은 `package.json`과 같고, 둘째 줄(`id":1`)의 `text`가 HTTP 결과와 같다.
- **기본 범위 (`get-default`).** `$V mcp '{}' default`. `text`의 `to`가 오늘(서울), `from`이 6일 전, `sessions":[]`(가짜 데이터는 2000년이라).
- **잘못된 범위 (`get-invalid`).** `$V mcp '{"from":"2000-03-08","to":"2000-03-01"}' reversed`. `HTTP 200`, `"isError":true`, `from(2000-03-08)이 to(2000-03-01)보다 늦습니다.`. 90일 초과는 `'{"from":"2000-01-01","to":"2000-12-31"}'`, 없는 날짜는 `'{"from":"2000-02-30"}'`.
- **키 없음 (`get-auth`).** `$V mcp '{}' nokey --no-key`. `HTTP 401`, `{"error":"unauthorized"}`.

## Gotchas

- 잘못된 범위는 HTTP 401/400이 아니라 **200 + `isError`**다. 상태 코드만 보고 통과시키지 않는다.
- 형식이 아예 틀린 날짜(`"2000-3-1"`)는 도구 핸들러 전에 SDK 입력 스키마 검증에서 막힌다. 역시 `isError: true`지만 문구가 `MCP error -32602: Input validation error: ... must match pattern ... at from`이다. `2000-02-30`처럼 형식은 맞는 날짜가 `resolveRange` 경로(`from는 YYYY-MM-DD 형식의 실제 날짜여야 합니다`)다.
- `/mcp`는 `Accept: application/json, text/event-stream` 헤더가 없으면 거부한다. 스크립트가 넣어 주므로 손으로 curl할 때만 주의.
- stdio는 stdin이 닫히면 종료한다. 스크립트가 3초 열어 두는데, DB가 느려 둘째 줄이 비면 그게 원인이다.
- stdio의 `stderr.log`에 `lifelog MCP (stdio) ready`가 있어야 정상이다. stdout에 로그가 섞이면 프로토콜이 깨진 것이다.
