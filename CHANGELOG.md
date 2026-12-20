# Changelog

이 프로젝트의 주요 변경 사항. 형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를,
버전은 [Semantic Versioning](https://semver.org/lang/ko/)을 따른다.
0.x 동안은 단축어·MCP 설정이나 `.env`를 고쳐야 하는 변경이면 부(minor), 그 외는 수(patch)를 올린다.

## [Unreleased]

## [0.4.0] - 2026-12-20

### Added

- `pnpm tag <버전> "요약"`: CHANGELOG의 해당 버전 절을 본문으로 하는 주석 태그 생성. 기존 태그 v0.1.0~v0.3.0도 이 형식으로 다시 만듦

### Changed

- iOS 수면 단축어의 조회 기간을 최근 2일 → 3일로 늘림 (코드 변경 없음). 밤 하나가 두 번 온전하게 들어가 끝부분 동기화가 늦거나 하루 전송을 놓쳐도 보정된다.
  README의 공유 단축어 링크를 새 버전으로 교체. 기존 단축어를 쓰면 새로 받거나 "건강 샘플 찾기"의 기간을 3일로 바꿔야 한다
- MCP `get_sleep` 도구 설명에 좋은 수면 판단 기준 추가 (30대 성인 남성 기준: 밤잠 7~9시간, 수면 효율 85% 이상과 계산식,
  단계 비율 Core 50~60%·Deep 10~20%·REM 20~25%, 하룻밤보다 2주 추세로 판단)
- 완전히 같은 수면 원문은 `raw_events`에 한 번만 저장한다. 같은 날 단축어를 두 번 실행해도 원문이 쌓이지 않고,
  세션 요약은 그대로 다시 계산하며 응답 `warnings`에 알린다. 체중은 `measuredAt` 없이 보내면 같은 원문이 다른 날 기록일 수 있어 대상이 아니다
- 마이그레이션 `0005_sleep_raw_events_dedup`: `raw_events.payload_md5` 생성 컬럼과 수면만 대상인 unique 인덱스.
  이미 들어간 같은 수면 원문은 가장 먼저 받은 행만 남기고, 세션 연결(`raw_event_id`)을 그 행으로 옮긴 뒤 지운다

## [0.3.0] - 2026-12-13

### Added

- 검증 스킬 `verify-lifelog` (`.claude/skills/`). 격리된 Postgres와 앱을 띄워 수집 API, MCP `get_sleep`(HTTP·stdio),
  읽기 전용 계정 권한을 가짜 데이터로 실제 호출하고 증거를 `.verify/evidence/`에 남긴다. 개발 스택과 `.env`는 쓰지 않는다
- `.gitignore`에 `.verify/` 추가
- 체중 기록 `POST /ingest/weight` (`{"weightKg","measuredAt"?}`). 서울 날짜 하나에 한 값(`daily_weights`)만 두고,
  같은 날 다시 보내면 마지막 값으로 바꾼다. 응답에 `replacedKg`(덮어쓴 값), `previous`(직전 날 값과 `diffKg`), 단축어가 그대로 띄우는 알림 문구 `message`
- MCP 도구 `get_weight(from?, to?)`. 기본 최근 30일, 최대 366일. `lifelog_readonly`에 `daily_weights` 조회 권한 추가
- 마이그레이션 `0004_daily_weights` (테이블 생성 + GRANT). 배포 때 `migrate` 서비스가 적용한다
- README에 체중 API·MCP 설명, curl 예시, 공유용 iOS 단축어 링크와 설정 방법
- 검증 스킬에 체중 수집·조회 레시피(`ingest-weight` 명령, `mcp`/`stdio`의 도구 이름 인자)

## [0.2.4] - 2026-12-02

### Fixed

- 단축어 조회 기간(최근 2일)이 자정에 걸려 앞부분이 잘린 밤이 같은 깬 날에 중복 세션으로 저장되던 문제.
  잠든 시각이 달라도 시간이 겹치면 같은 밤으로 보고 더 일찍 잠든 쪽만 남긴다.
  잘린 세션은 저장하지 않고, 이미 저장된 잘린 세션은 온전한 밤이 들어올 때 지운다. 둘 다 응답 `warnings`에 알린다
- 이미 들어간 잘린 세션은 마이그레이션 `0003_delete_truncated_sleep_sessions`가 배포 때 한 번 지운다 (`raw_events` 원문은 유지)

## [0.2.3] - 2026-11-29

### Added

- README에 공유용 iOS 단축어 링크와 설정 방법 (URL·API 키는 비워서 공유)
- README에 Claude 커스텀 커넥터 연결 방법 (Tailscale Funnel로 `/mcp`만 공개, 보호 계층 설명)
- MIT 라이선스

### Changed

- 수면 upsert는 새 세션의 `sleep_end`가 기존보다 이르면 갱신하지 않는다 (동기화가 덜 된 일부 데이터가 온전한 밤을 덮어쓰지 않게).
  건너뛴 세션은 응답 `warnings`에 알린다
- `pnpm release`의 헬스 체크가 실행 중 버전까지 비교한다. package.json 버전과 다르면 "옛 버전이 떠 있음"으로 실패
- 개발 도구 `sleep-check.ts`를 `src/scripts/`에서 `scripts/`로 이동 (`pnpm sleep:check`는 그대로)
- `CLAUDE.md`를 현재 스택·구조·배포 방식에 맞게 갱신
- Claude 데스크톱 설정 예시의 경로를 자리 표시(`/Users/YOU/...`)로 변경
- `.gitignore`에 `data/`, `.DS_Store`, `@eaDir/` 추가

### Removed

- 쓰지 않는 `db/init.sql` (스키마 기준은 `drizzle/` 마이그레이션)

## [0.2.2] - 2026-11-29

### Fixed

- `pnpm release`가 macOS 기본 bash(3.2)에서 `unbound variable`로 멈춰 NAS `.env`의 `APP_VERSION`을 갱신하지 못하던 문제
- NAS `.env`를 고치는 `sed -i`가 GNU/BSD sed 모두에서 동작하도록 수정

## [0.2.1] - 2026-11-29

### Changed

- NAS에서 DB를 직접 조회할 수 있도록 postgres를 `127.0.0.1:5433`에 공개 (SSH 터널로만 접근)

## [0.2.0] - 2026-11-29

### Added

- 컨테이너 배포: 멀티 스테이지 `Dockerfile`(non-root, prod 의존성만), 허용 목록 방식 `.dockerignore`
- `compose.yaml`(NAS용, 레지스트리 이미지 pull)과 `compose.override.yaml`(맥 개발용, 로컬 빌드)
- 일회성 `migrate` 서비스: 배포할 때마다 마이그레이션을 적용한 뒤 app이 뜬다
- `pnpm release <버전>`: amd64 이미지 빌드·푸시 → NAS `APP_VERSION` 갱신 → `compose pull && up -d` → `/health` 확인
- HTTP MCP 엔드포인트 `/mcp` (Streamable HTTP, 세션 없음, `Authorization: Bearer`)
- `/health` 응답에 `version`

### Changed

- **앱 시작에 `MCP_API_KEY`, `DATABASE_URL_READONLY`가 필수.** 기존 `.env`에 추가해야 한다
- `docker-compose.yaml` → `compose.yaml`로 이름 변경. NAS 구성에서 postgres 포트 비공개
- 컨테이너 안에서는 `DB_HOST`가 `DATABASE_URL_READONLY`의 호스트보다 우선한다

## [0.1.0] - 2026-11-29

### Added

- `POST /ingest/sleep`: iOS 단축어의 수면 구간을 `X-API-Key`로 받아 `raw_events`에 원문 저장
- 수면 요약(`summarizeSleep`): 3시간 공백으로 세션 분리, 낮잠 포함, 깬 날(Asia/Seoul) 기준 `wake_date`,
  잠들기 전·깬 뒤 Awake 제외, 겹침 경고. 원문 저장과 `sleep_sessions` upsert(`sleep_start` 기준)를 한 트랜잭션으로 처리
- stdio MCP 서버와 `get_sleep(from?, to?)` 도구 (기본 최근 7일, 최대 90일), Claude 데스크톱 설정 예시
- `sleep_sessions`만 조회할 수 있는 읽기 전용 계정 `lifelog_readonly`
- Drizzle 마이그레이션(`pnpm db:migrate`), vitest 테스트, 로컬 샘플 점검(`pnpm sleep:check`)

[Unreleased]: https://github.com/devpcjin/lifelog/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/devpcjin/lifelog/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/devpcjin/lifelog/compare/v0.2.4...v0.3.0
[0.2.4]: https://github.com/devpcjin/lifelog/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/devpcjin/lifelog/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/devpcjin/lifelog/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/devpcjin/lifelog/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/devpcjin/lifelog/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/devpcjin/lifelog/releases/tag/v0.1.0
