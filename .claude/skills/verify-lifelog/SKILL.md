---
name: verify-lifelog
description: lifelog 서버(수집 API POST /ingest/sleep·/ingest/weight, MCP get_sleep·get_weight의 HTTP /mcp와 stdio)를 격리된 Postgres와 함께 실제로 띄워 사용자 경로대로 호출하고 증거를 남긴다. 수집·요약·저장·MCP 조회·인증·읽기 전용 계정 동작을 바꾼 뒤 "실제로 되는지" 증명할 때, 또는 앱을 띄워 확인해 달라는 요청에 쓴다.
---

# verify-lifelog

lifelog의 사용자는 사람이 아니라 클라이언트다. iOS 단축어가 `POST /ingest/sleep`으로 수면 구간을, `POST /ingest/weight`로 체중을 보내고, Claude가 MCP 도구 `get_sleep`, `get_weight`로 읽는다(claude.ai 커넥터는 HTTP `/mcp`, Claude 데스크톱은 `src/mcp/stdio.ts`). 이 스킬은 그 두 클라이언트 역할을 curl과 JSON-RPC로 그대로 흉내 낸다.

모든 조작은 `scripts/verify.sh` 하나로 한다. 저장소 루트에서 실행한다.

```sh
V=.claude/skills/verify-lifelog/scripts/verify.sh
```

## 절대 규칙

- **개발 스택을 건드리지 않는다.** `lifelog-postgres`(:5432)와 `lifelog-app`(:3000)에는 실제 건강 데이터가 있다. 거기에 요청을 보내거나, `.env` 키를 쓰거나, 그 DB에 쓰지 않는다. 검증 인스턴스는 자기 컨테이너(`lifelog-verify-pg-<run>`, 127.0.0.1:55432)와 자기 node 프로세스(:3900), 매번 새로 만든 키를 쓴다.
- **가짜 데이터만 보낸다.** `fixtures/`의 2000년 날짜 데이터나 같은 방식으로 만든 데이터만 쓴다. `data/*.local.json`은 실제 데이터라 읽지도 보내지도 않는다.
- **인스턴스는 한 번에 하나.** `up`은 `.verify/run/`이 있으면 거부한다. 다른 에이전트가 띄운 인스턴스를 같이 몰지 않는다. 남은 게 있으면 `doctor`로 확인하고, 내 것이 아니면 사용자에게 묻는다.

## Launch

```sh
$V up
```

빈 DB에서 시작한다: `postgres:18-alpine` 컨테이너(`--rm`, 익명 볼륨) → `node src/db/migrate.ts`(마이그레이션 + `lifelog_readonly` 비밀번호 설정) → `node src/index.ts` 백그라운드 실행 → `doctor`.
준비 완료 신호는 마지막 줄 `READY run=<id> evidence=<경로>`다. Postgres 준비는 컨테이너 안에서 TCP `pg_isready`로 판단한다(이미지의 초기화용 임시 서버는 TCP를 열지 않으므로, 통과하면 init이 끝난 것). 앱은 `listening on` 로그와 `/health` 응답으로 판단한다.

포트가 겹치면 `VERIFY_PG_PORT=... VERIFY_APP_PORT=... $V up`. 이 값은 `.verify/run/env`에 저장되어 이후 명령이 따라간다.

작업 트리의 소스(`src/`)를 node 26으로 바로 실행한다(빌드 없음). Docker 이미지(`Dockerfile`, `dist/`) 경로는 검증하지 않는다. 이미지 자체를 바꿨다면 별도로 `docker compose up --build`를 써야 하는데, 그건 개발 스택과 포트·컨테이너 이름이 겹치므로 사용자에게 먼저 묻는다.

## Doctor

```sh
$V doctor
```

읽기 전용이다. 다섯 줄이 모두 `ok`여야 몰 가치가 있다: 앱 pid가 `src/index.ts`인지, 포트 3900의 리스너가 그 pid인지, 컨테이너가 떠 있는지, `/health` 버전이 `package.json`과 같은지, MCP 키로 `tools/list`에 `get_sleep`과 `get_weight`가 있는지. 뭔가 이상하면 먼저 이걸 돌린다. 실패하면 `.verify/run/app.log`를 본다.

## Drive

| 명령 | 사용자 경로 | 증거 파일 |
|---|---|---|
| `$V ingest <fixture> [이름] [--no-key]` | 단축어가 `POST /ingest/sleep` (X-API-Key) | `NN-ingest-이름.{req.json,res.json,status}` |
| `$V ingest-weight <fixture> [이름] [--no-key]` | 단축어가 `POST /ingest/weight` (X-API-Key) | `NN-ingest-weight-이름.{req.json,res.json,status}` |
| `$V mcp [도구] '<인자 JSON>' [이름] [--no-key]` | claude.ai 커넥터가 `POST /mcp` tools/call (Bearer). 도구를 빼면 `get_sleep` | `NN-mcp-이름.{req.json,res.json,status}` |
| `$V stdio [도구] '<인자 JSON>' [이름]` | Claude 데스크톱이 띄우는 `node src/mcp/stdio.ts` (initialize → tools/call) | `NN-stdio-이름.{req.jsonl,res.jsonl,stderr.log}` |
| `$V sql '<쿼리>' [이름] [--readonly]` | 저장 결과 확인 (부수 효과) / 읽기 전용 계정 권한 | `NN-sql-이름.txt` (쿼리, 출력, exit) |
| `$V evidence` | 이번 실행의 증거 디렉터리 경로 출력 | |

`<fixture>`는 `fixtures/` 안의 파일 이름이나 임의 경로다. 새 시나리오가 필요하면 `fixtures/`에 같은 형식(수면 `{"segments":[{value,start,end}]}`, 체중 `weight-*.json`의 `{"weightKg","measuredAt"}`, 2000년, `+09:00`)으로 추가한다.

`[도구]`는 `get_`로 시작하는 첫 인자다(`$V mcp get_weight '{}' default`). 인자 JSON은 `{`로 시작하므로 헷갈리지 않는다.

기능별 레시피와 기대 결과는 `features/README.md`에서 시작한다. 바꾼 기능에 해당하는 feature 파일의 모든 진입점을 몬다.

## Evidence

증거는 `.verify/evidence/<run-id>/`에 순번대로 쌓이고 `down` 뒤에도 남는다(`.gitignore`에 들어 있음). `down`은 앱 로그를 `app.log`로 거기에 복사한다.

증명 기준:
- 실제 사용자 경로로 부른다. `saveSleep` 같은 내부 함수 직접 호출이나 vitest는 증명이 아니다(그건 `pnpm test`의 몫).
  다만 개발 DB에 아직 없는 테이블의 DB 테스트는 떠 있는 검증 인스턴스에 대고 돌린다: `source .verify/run/env` 뒤 `POSTGRES_PASSWORD=$PG_PASSWORD DB_HOST=127.0.0.1 DB_PORT=$PG_PORT pnpm test`. 테스트는 롤백하지만 날짜가 fixtures와 겹치면 결과가 달라지므로 데이터를 넣기 전에 돌린다.
- 응답만 보지 않는다. 수집이면 `sleep_sessions`/`daily_weights`와 `raw_events`를 `sql`로 다시 읽어 부수 효과를 확인한다. 조회면 같은 데이터를 HTTP와 stdio 두 경로에서 다 확인한다.
- 실패 경로도 증거다: 401(키 없음), 400(잘못된 본문), `isError`(잘못된 범위).
- 목(mock)은 쓰지 않는다. 진짜 Postgres 18, 진짜 마이그레이션, 진짜 읽기 전용 계정이다.
- 보고할 때 feature ID, 사용한 진입점, 증거 파일 이름을 같이 적는다.

## Cleanup

```sh
$V down
```

`.verify/run/app.pid`의 pid를, 명령줄이 `src/index.ts`인지 확인한 뒤에만 끈다(프로세스 이름으로 죽이지 않는다). 컨테이너를 멈추면 `--rm`이라 볼륨까지 사라진다. `.verify/run/`을 지우고, `.verify/evidence/`는 남긴다. 실패한 시도 뒤에도 항상 `down`을 돌린다.

`up`이 중간에 실패해 상태가 꼬였으면: `source .verify/run/env`로 `$CONTAINER`를 얻어 `docker stop "$CONTAINER"`, `app.pid`의 프로세스가 `node src/index.ts`이면 kill, 그다음 `rm -rf .verify/run`. 남은 검증 컨테이너는 `docker ps --filter label=lifelog-verify=1`로 찾는다.

## Helpers

`scripts/verify.sh` (실행 가능). 인자 없이 부르면 사용법을 출력한다. 비밀값은 `up`이 `openssl rand`로 만들어 `.verify/run/env`(600)에 두고, `.env`는 읽지 않는다.
