# lifelog 검증 맵

lifelog의 사용자 동작을 검증하는 기준 문서다. 앱을 몰기 전에 이 색인을 읽고, 해당 feature 파일을 레시피로 쓴다.

## 기본 전제

- `V=.claude/skills/verify-lifelog/scripts/verify.sh`, 저장소 루트에서 실행.
- `$V up`으로 띄운 격리 인스턴스(127.0.0.1:3900, Postgres 127.0.0.1:55432)만 몬다. 개발 스택(:3000, :5432)은 절대 몰지 않는다.
- `$V doctor`가 다섯 줄 모두 `ok`여야 한다.
- DB는 매번 비어 있다. 레시피는 적힌 순서대로 앞 단계의 데이터를 쌓아 간다.

## 몰기 규칙

- 데이터는 `fixtures/`의 2000년 가짜 데이터만 쓴다. 실제 건강 데이터(`data/*.local.json`)는 쓰지 않는다.
- 명령은 적힌 그대로 쓴다. 증거 파일 이름이 되는 `[이름]` 인자는 바꿔도 된다.
- 시각: API 응답의 `sleepStart`/`sleepEnd`/`measuredAt`은 UTC ISO, MCP 응답은 서울 현지 `YYYY-MM-DD HH:mm`. `wakeDate`는 서울 기준 깬 날, 체중의 `date`는 서울 기준 잰 날.

## 증명과 건너뜀 보고

- 요청, 응답, HTTP 상태, 그리고 `sql`로 다시 읽은 DB 상태를 같이 남긴다.
- 쓰기를 증명할 때는 응답이 아니라 `sleep_sessions`/`daily_weights`/`raw_events`를 다시 읽은 결과가 증거다.
- 증거마다 feature ID와 진입점(HTTP `/ingest/sleep`, HTTP `/ingest/weight`, HTTP `/mcp`, stdio)을 적는다.
- 몰 수 없는 진입점은 시도한 명령과 충족 안 된 전제를 적어 보고한다. 다른 경로로 대신 확인하고 검증됐다고 하지 않는다.

## Feature 파일 형식

H1 제목, 사용자 관점 한 단락, 그리고 순서대로 네 개의 H2: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify.sh`, `Gotchas`.

## Features

- [수면 수집](./ingest-sleep.md): 단축어의 `POST /ingest/sleep`. 저장, 재전송, 일부만 담긴 밤, 앞부분이 잘린 밤, 인증, 본문 검증.
- [수면 조회 get_sleep](./get-sleep.md): MCP `get_sleep`의 HTTP `/mcp`와 stdio 두 진입점. 범위, 기본 범위, 잘못된 범위, 인증.
- [체중 수집](./ingest-weight.md): 단축어의 `POST /ingest/weight`. 저장, 같은 날 고치기, 재전송, 서울 날짜 경계, 시각 생략, 인증, 본문 검증.
- [체중 조회 get_weight](./get-weight.md): MCP `get_weight`의 HTTP `/mcp`와 stdio 두 진입점. 범위, 빈 날, 기본 범위, 잘못된 범위, 인증.
- [읽기 전용 경계](./readonly-boundary.md): MCP가 쓰는 `lifelog_readonly` 계정이 `sleep_sessions`, `daily_weights` 조회만 할 수 있는지.
- [헬스 체크](./health.md): `GET /health`의 버전 응답 (배포 확인 경로).
