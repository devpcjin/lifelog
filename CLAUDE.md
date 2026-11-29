# lifelog

Apple Health 데이터를 iOS 단축어로 받아 Postgres에 저장하고, MCP로 Claude에 제공하는 개인 서버.
최종 배포 대상은 램 2GB NAS(Docker Compose)라서 의존성과 메모리 사용을 최소화한다.

## 스택
- TypeScript, Node.js, Hono(@hono/node-server), Zod
- PostgreSQL 18 + Drizzle ORM(postgres.js 드라이버), 마이그레이션은 drizzle-kit
- 패키지 하나짜리 구조 (모노레포 아님), 수집 API와 MCP는 한 프로세스

## 규칙
- 비밀값은 .env에서만 읽는다. .env.example에 키 이름만 추가한다.
- 실제 건강 데이터를 저장소에 넣지 않는다. 테스트 데이터는 시각을 바꾼 가짜 데이터로 만든다.
- 시간은 timestamptz, 날짜 경계는 Asia/Seoul, 수면은 "깬 날" 기준.
- 원문은 raw_events(kind, payload jsonb)에 먼저 저장하고, 정리 테이블은 원문에서 계산한다.
- 기존 스키마는 db/init.sql 참고. 스키마 변경은 drizzle-kit 마이그레이션으로만 한다.
- 나는 Postgres와 Docker를 배우는 중이다. SQL이나 설정을 바꾸면 무엇을 왜 바꿨는지 짧게 설명한다.