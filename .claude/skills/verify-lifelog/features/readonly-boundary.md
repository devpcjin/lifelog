# 읽기 전용 경계

MCP는 `lifelog_readonly` 계정으로 DB에 붙는다. MCP 키가 새더라도 `sleep_sessions`, `daily_weights` 조회만 되고, 원문(`raw_events`) 읽기와 모든 쓰기는 DB가 거부해야 한다 (README "보호 계층"의 세 번째 겹).

## Sub-features

- `ro-select` `sleep_sessions` 조회는 된다.
- `ro-select-weight` `daily_weights` 조회는 된다 (마이그레이션 `0004_daily_weights`의 GRANT).
- `ro-no-raw` `raw_events` 조회는 `permission denied`.
- `ro-no-write` `sleep_sessions`, `daily_weights`에 대한 insert/update/delete는 `permission denied`.
- `ro-password` 마이그레이션이 `DATABASE_URL_READONLY`의 비밀번호로 계정을 맞춰, MCP가 그 URL로 붙는다.

## How to get to it (user POV)

- 사용자가 직접 닿는 경로는 MCP `get_sleep`, `get_weight`뿐이다. 이 기능은 그 경로 뒤의 DB 권한이고, 공격자 관점에서는 "새 키로 무엇을 할 수 있나"다.
- 마이그레이션(`pnpm db:migrate`, NAS의 `migrate` 서비스)이 계정을 만들고 비밀번호를 맞춘다.

## Driving it with verify.sh

Preconditions:

- `$V doctor` 통과. 세션이 한 개 이상 있으면 결과가 더 분명하다(`$V ingest full-night.json`).

- **비밀번호 설정 (`ro-password`).** `$V up`의 출력과 증거 `00-migrate.log`에 `lifelog_readonly password synced`. `doctor`의 `MCP 키 유효, get_sleep 등록됨`과 `get_sleep` 범위 조회 성공이 그 비밀번호로 붙었다는 증명이다.
- **조회 허용 (`ro-select`).** `$V sql "select count(*) from sleep_sessions" ro-ok --readonly`. `exit=0`과 행 수.
- **체중 조회 허용 (`ro-select-weight`).** `$V sql "select count(*) from daily_weights" ro-weights --readonly`. `exit=0`과 행 수. 이 GRANT가 빠지면 `get_weight`가 `permission denied for table daily_weights`로 실패한다.
- **원문 거부 (`ro-no-raw`).** `$V sql "select count(*) from raw_events" ro-raw --readonly`. `ERROR:  permission denied for table raw_events`, `exit=1`.
- **쓰기 거부 (`ro-no-write`).** `$V sql "delete from sleep_sessions" ro-delete --readonly`. `ERROR:  permission denied for table sleep_sessions`, `exit=1`. 이어서 `$V sql "select count(*) from sleep_sessions" ro-after`가 이전과 같은 수. 체중도 같다: `$V sql "delete from daily_weights" ro-weights-delete --readonly` → `ERROR:  permission denied for table daily_weights`.

## Gotchas

- `--readonly`의 `psql`은 컨테이너 안 유닉스 소켓(trust 인증)으로 붙어서 **비밀번호를 확인하지 않는다.** 권한(GRANT) 검증일 뿐이다. 비밀번호 경로의 증명은 MCP 호출 성공이다.
- 새 테이블을 만들면 기본적으로 `lifelog_readonly`에게 권한이 없다. MCP가 새 테이블을 읽어야 하면 마이그레이션에 GRANT가 필요하고, 이 맵에도 해당 `ro-select` 줄을 추가한다.
