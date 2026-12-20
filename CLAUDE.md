# lifelog

Apple Health 데이터를 iOS 단축어로 받아 Postgres에 저장하고, MCP로 Claude에 제공하는 개인 서버.
최종 배포 대상은 램 2GB NAS(Docker Compose)라서 의존성과 메모리 사용을 최소화한다.

## 스택
- TypeScript, Node.js 26 LTS, Hono(@hono/node-server), Zod, pnpm
- PostgreSQL 18 + Drizzle ORM(postgres.js 드라이버), 마이그레이션은 drizzle-kit
- MCP: @modelcontextprotocol/sdk. HTTP `/mcp`(NAS)와 stdio(로컬 Claude 데스크톱)가 `src/mcp/server.ts`를 같이 쓴다
- 테스트: vitest
- 패키지 하나짜리 구조 (모노레포 아님), 수집 API와 MCP는 한 프로세스

## 구조
- `src/` 앱 코드 (이미지에 들어감). `routes/` HTTP 계층, `mcp/` MCP 도구·조회, `sleep/` 수면 도메인, `db/` 연결·스키마
- `scripts/` 개발·운영 도구 (이미지에 안 들어감)
- `drizzle/` 마이그레이션. `compose.yaml`은 NAS용, `compose.override.yaml`은 맥 개발용

## 배포
- `pnpm release <버전>`: amd64 이미지를 hub:5050에 올리고 NAS(/volume1/docker/lifelog)의 APP_VERSION을 바꿔 다시 띄운다. Tailscale 필요
- NAS의 `.env`와 `compose.yaml`은 release가 옮기지 않는다. 새 환경변수나 compose 변경은 직접 반영해야 한다

## 규칙
- 비밀값은 .env에서만 읽는다. .env.example에 키 이름만 추가한다.
- 실제 건강 데이터를 저장소에 넣지 않는다. 테스트 데이터는 시각을 바꾼 가짜 데이터로 만든다.
- 시간은 timestamptz, 날짜 경계는 Asia/Seoul, 수면은 "깬 날" 기준.
- 원문은 raw_events(kind, payload jsonb)에 먼저 저장하고, 정리 테이블은 원문에서 계산한다.
- 스키마는 src/db/schema.ts가 기준이다. 변경은 drizzle-kit 마이그레이션(drizzle/)으로만 한다.
- 커밋은 요청할 때만 한다. 커밋 메시지와 PR에 AI 관련 내용(Co-Authored-By 등)을 넣지 않는다.
- 버전은 SemVer + git 태그(vX.Y.Z). 변경 사항은 CHANGELOG.md의 [Unreleased]에 쌓고 버전을 찍을 때 옮긴다.
  태그는 `pnpm tag <버전> "요약"`으로만 만든다 (CHANGELOG의 해당 절이 태그 본문이 되는 주석 태그).
- 나는 Postgres와 Docker를 배우는 중이다. SQL이나 설정을 바꾸면 무엇을 왜 바꿨는지 짧게 설명한다.
