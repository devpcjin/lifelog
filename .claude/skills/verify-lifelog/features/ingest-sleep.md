# 수면 수집

iOS 단축어가 건강 앱의 최근 수면 구간을 `{"segments":[{value,start,end}]}`로 보내면, 서버가 원문을 `raw_events`에 남기고 구간을 밤(세션) 단위로 묶어 `sleep_sessions`에 깬 날 기준으로 저장한다. 같은 밤을 다시 보내도 행이 늘지 않고, 덜 담긴 데이터나 앞부분이 잘린 데이터가 온전한 밤을 덮어쓰지 않는다.

## Sub-features

- `ingest-save` 온전한 밤을 저장하고 세션 요약(깬 날, 잠든·깬 시각, 수면 분)을 돌려준다.
- `ingest-resend` 같은 데이터를 다시 보내면 원문은 새로 쌓이고 세션 행은 그대로 하나다.
- `ingest-partial` 같은 시각에 잠들었지만 더 일찍 끝나는(동기화 덜 된) 데이터는 저장된 밤을 줄이지 않고 경고한다.
- `ingest-truncated` 더 늦게 시작하는(조회 기간에 앞이 잘린) 같은 밤은 저장하지 않고 경고하며, 같은 요청의 다른 밤은 저장한다.
- `ingest-auth` `X-API-Key`가 없거나 틀리면 401이고 아무것도 저장하지 않는다.
- `ingest-validate` 형식이 틀린 본문은 400과 `issues`(경로, 메시지)를 돌려주고 아무것도 저장하지 않는다.

## How to get to it (user POV)

- 아이폰 단축어 "수면 데이터 저장하기"가 `POST http://<서버>:3000/ingest/sleep`에 `X-API-Key` 헤더로 보낸다 (README의 iOS 단축어 절).
- 개발자가 README의 curl 예시로 같은 요청을 보낸다.

## Driving it with verify.sh

Preconditions:

- `$V doctor` 통과, DB는 `up` 직후의 빈 상태.

- **온전한 밤 (`ingest-save`).** `$V ingest full-night.json full`. `HTTP 201`, `sessions`에 `wakeDate":"2000-03-02"`, `asleepMin":460` 하나, `warnings":[]`.
- **재전송 (`ingest-resend`).** `$V ingest full-night.json resend`. `HTTP 201`, 같은 세션, 경고 없음.
- **일부만 담긴 밤 (`ingest-partial`).** `$V ingest partial-night.json partial`. `HTTP 201`, `warnings`에 `이미 더 늦게 끝나는 기록이 있어 갱신하지 않음: 2000-03-02 잠든 시각 2000-03-01 23:10:00`.
- **앞이 잘린 밤 + 다음 밤 (`ingest-truncated`).** `$V ingest truncated-plus-next.json truncated`. `HTTP 201`, `sessions` 두 개, `warnings`에 `앞부분이 잘린 세션으로 보고 저장하지 않음: 2000-03-02 잠든 시각 2000-03-02 00:05:00`.
- **키 없음 (`ingest-auth`).** `$V ingest full-night.json nokey --no-key`. `HTTP 401`, `{"error":"unauthorized"}`.
- **잘못된 본문 (`ingest-validate`).** `$V ingest invalid-body.json invalid`. `HTTP 400`, `issues`에 `{"path":"segments.0.start","message":"Invalid ISO datetime"}`.
- **저장 결과 증명.** `$V sql "select wake_date, sleep_start at time zone 'Asia/Seoul' as start_kst, sleep_end at time zone 'Asia/Seoul' as end_kst, asleep_min, awake_min, awake_count, raw_event_id from sleep_sessions order by sleep_start" sessions`. 정확히 두 행: `2000-03-02 | 2000-03-01 23:10:00 | 2000-03-02 07:00:00 | 460 | 10 | 1`과 `2000-03-03 | 2000-03-02 23:30:00 | 2000-03-03 06:30:00 | 420 | 0 | 0`. 00:05 시작 행은 없어야 한다.
- **원문 증명.** `$V sql "select id, kind, jsonb_array_length(payload->'segments') segs from raw_events order by id" raw`. 성공한 네 요청만 `sleep` 네 행(5, 5, 2, 6구간). 401·400 요청은 행을 남기지 않는다.

## Gotchas

- 응답의 `sessions`는 이번 요청에서 **계산한** 세션이지 저장된 세션이 아니다. 건너뛴 세션도 들어 있으니 `warnings`와 `sql`로 저장 여부를 판단한다.
- 재전송은 같은 행을 upsert하므로 `raw_event_id`가 최신 원문으로 바뀐다(위 순서면 2). 행 수가 그대로인 게 증명이다.
- 응답의 `sleepStart`는 UTC(`2000-03-01T14:10:00.000Z` = 서울 23:10)다. 서울 시각으로 비교하려면 `sql`의 `at time zone 'Asia/Seoul'`를 쓴다.
- 세션은 구간 사이가 3시간 이상 벌어지면 나뉜다. 낮잠을 검증하려면 `nap.json`(2000-03-03 14:00, 40분)을 보낸다. 그 밤들과 겹치지 않아 별도 세션이 된다.
- 순서를 바꾸면 결과가 달라진다(예: 잘린 밤을 먼저 보내면 온전한 밤이 그것을 지우고 `replaced` 경고를 낸다). 그 경로를 검증하려면 `down` → `up`으로 빈 DB에서 시작한다.
