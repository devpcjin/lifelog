# 체중 조회 get_weight

Claude가 MCP 도구 `get_weight(from?, to?)`로 잰 날(서울) 기준 하루 한 값의 체중을 읽어 추세를 분석한다. 범위를 생략하면 오늘(서울)까지 최근 30일, 최대 366일이며, 잘못된 범위는 도구 오류로 알려 준다. 재지 않은 날은 결과에 없다. claude.ai 커넥터는 HTTP `/mcp`(Bearer 키)로, Claude 데스크톱은 stdio 프로세스로 같은 도구를 부른다.

## Sub-features

- `getw-range` from/to 범위의 날짜별 `{date, weightKg, measuredAt}`을 날짜순으로 돌려준다. `measuredAt`은 서울 `YYYY-MM-DD HH:mm`.
- `getw-gaps` 기록이 없는 날은 빠진다. 값을 채워 넣지 않는다.
- `getw-default` 인자가 없으면 오늘까지 30일 범위를 돌려준다.
- `getw-invalid` from > to, 366일 초과는 `isError: true`와 이유를 돌려준다. 366일은 허용한다.
- `getw-auth` HTTP는 Bearer 키가 없거나 틀리면 401.
- `getw-stdio` Claude 데스크톱 경로에서 같은 결과.

## How to get to it (user POV)

- claude.ai 커스텀 커넥터 → `POST https://<기기>.<tailnet>.ts.net/mcp` (`Authorization: Bearer <MCP_API_KEY>`). Claude에게 "최근 한 달 체중 추세 봐 줘"라고 하면 이 도구를 부른다.
- Claude 데스크톱이 `examples/claude_desktop_config.json`대로 `node --env-file=.env src/mcp/stdio.ts`를 띄운다.
- 개발자가 `pnpm mcp:inspect` 또는 README의 curl 예시로 부른다.

## Driving it with verify.sh

Preconditions:

- `$V doctor` 통과(`get_sleep·get_weight 등록됨`).
- [체중 수집](./ingest-weight.md)의 레시피를 끝까지 돌려 2000-03-02(72.4), 2000-03-03(72.1), 오늘(71.9) 세 행이 있다.

- **범위 조회, HTTP (`getw-range`, `getw-gaps`).** `$V mcp get_weight '{"from":"2000-03-01","to":"2000-03-07"}' weight-range`. `HTTP 200`, `text`가 `{"from":"2000-03-01","to":"2000-03-07","weights":[{"date":"2000-03-02","weightKg":72.4,"measuredAt":"2000-03-02 07:12"},{"date":"2000-03-03","weightKg":72.1,"measuredAt":"2000-03-03 00:30"}]}`. 03-01, 03-04~07은 없다.
- **범위 조회, stdio (`getw-stdio`).** `$V stdio get_weight '{"from":"2000-03-01","to":"2000-03-07"}' weight-range`. 첫 줄 `serverInfo` `"name":"lifelog"`, 둘째 줄(`id":1`)의 `text`가 HTTP 결과와 같다.
- **기본 범위 (`getw-default`).** `$V mcp get_weight '{}' weight-default`. `to`가 오늘(서울), `from`이 29일 전, `weights`에 오늘 날짜의 `71.9` 한 행.
- **잘못된 범위 (`getw-invalid`).** `$V mcp get_weight '{"from":"2000-01-01","to":"2001-01-01"}' weight-too-long` → `"isError":true`, `조회 범위는 최대 366일입니다: 2000-01-01~2001-01-01`. 경계 확인은 `'{"from":"2000-01-01","to":"2000-12-31"}'`(윤년 366일) → 정상 결과. 역순은 `'{"from":"2000-03-08","to":"2000-03-01"}'` → `from(2000-03-08)이 to(2000-03-01)보다 늦습니다.`.
- **키 없음 (`getw-auth`).** `$V mcp get_weight '{}' weight-nokey --no-key`. `HTTP 401`, `{"error":"unauthorized"}`.

## Gotchas

- 도구 이름을 빼면 `mcp`/`stdio`는 `get_sleep`을 부른다. 체중은 반드시 첫 인자로 `get_weight`를 준다.
- 잘못된 범위는 HTTP 401/400이 아니라 **200 + `isError`**다. 상태 코드만 보고 통과시키지 않는다.
- `weightKg`는 JSON 숫자(`72.4`)다. DB의 `72.40`(numeric 문자열)이 그대로 나오면 drizzle `mode: "number"`가 빠진 것이다.
- 도구 설명(빈 날을 지어내지 말 것 등)은 `tools/list`로만 보인다. 원문을 남기려면 `doctor`와 같은 curl로 `tools/list`를 증거 디렉터리에 저장한다.
