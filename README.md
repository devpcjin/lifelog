# lifelog

Apple Health 데이터를 iOS 단축어로 받아 Postgres에 저장하는 개인 서버.

## 로컬 실행

```sh
cp .env.example .env          # POSTGRES_PASSWORD, INGEST_API_KEY 채우기 (키: openssl rand -hex 32)
pnpm install
docker compose up -d --wait   # Postgres
pnpm db:migrate               # drizzle/ 마이그레이션 적용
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
# → 201 {"id":1,"segmentCount":1}
```

아이폰에서는 `localhost` 대신 Mac의 와이파이 IP(`ipconfig getifaddr en0`)를 쓴다.
