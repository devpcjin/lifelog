# 체중 수집

체중계에 올라간 뒤 iOS 단축어에 숫자를 입력하면 `{"weightKg", "measuredAt"}`이 `POST /ingest/weight`로 간다. 서버는 원문을 `raw_events`에 남기고, 서울 날짜 하나에 한 값만 `daily_weights`에 둔다. 같은 날 다시 보내면 마지막 값으로 바뀌어(오타 고치기, 재전송) 행이 늘지 않는다. 응답의 `message`(예: "72.1kg (어제보다 -0.3kg)")를 단축어가 그대로 알림으로 띄운다.

## Sub-features

- `weight-save` 첫 값을 저장하고 `date`(서울), `weightKg`, `measuredAt`(UTC ISO), `replacedKg: null`, `previous: null`을 돌려준다.
- `weight-replace` 같은 날 다른 값을 보내면 그 날의 값을 바꾸고 덮어쓴 값을 `replacedKg`로 알려 준다.
- `weight-resend` 같은 요청을 다시 보내면 원문은 새로 쌓이고 그 날의 행은 하나 그대로다.
- `weight-seoul-date` 서울 자정을 막 넘긴 시각(UTC로는 전날)은 서울 날짜로 저장되고, `previous`에 그 전 가장 최근 날의 값이 온다.
- `weight-default-time` `measuredAt`을 생략하면 서버가 받은 시각, 곧 오늘(서울)로 저장한다.
- `weight-message` `previous.diffKg`(소수 둘째 자리)와 `message`: 첫 기록 `N kg 기록`, 수정 `N kg으로 수정 (이전값kg)`, 재전송은 수정 문구가 아님, 그 외 `N kg (어제보다 ±D kg)`.
- `weight-auth` `X-API-Key`가 없거나 틀리면 401이고 아무것도 저장하지 않는다.
- `weight-validate` 숫자가 아닌 체중, 오프셋 없는 시각, 20~300kg 밖의 값은 400 `invalid_body`와 `issues`, JSON이 아니면 400 `invalid_json`. 아무것도 저장하지 않는다.

## How to get to it (user POV)

- 아이폰 단축어 "체중 기록하기"가 숫자를 묻고 `POST http://<서버>:3000/ingest/weight`에 `X-API-Key` 헤더로 보낸다 (README의 체중 절).
- 개발자가 README의 curl 예시로 같은 요청을 보낸다.

## Driving it with verify.sh

Preconditions:

- `$V doctor` 통과, DB는 `up` 직후의 빈 상태. 레시피는 아래 순서대로 데이터를 쌓는다.

- **첫 값 (`weight-save`).** `$V ingest-weight weight-day1.json first`. `HTTP 201`, `{"date":"2000-03-02","weightKg":72.7,"measuredAt":"2000-03-01T22:10:00.000Z","replacedKg":null,"previous":null,"message":"72.7kg 기록"}`.
- **같은 날 고치기 (`weight-replace`).** `$V ingest-weight weight-day1-fix.json fix`. `HTTP 201`, `"weightKg":72.4`, `"replacedKg":72.7`, `"previous":null`, `"message":"72.4kg으로 수정 (72.7kg)"`.
- **재전송 (`weight-resend`).** `$V ingest-weight weight-day1-fix.json resend`. `HTTP 201`, `"weightKg":72.4`, `"replacedKg":72.4`, `"message":"72.4kg 기록"` (값이 같아 수정 문구가 아니다).
- **자정 직후 (`weight-seoul-date`).** `$V ingest-weight weight-day2-after-midnight.json next-day`. `HTTP 201`, `"date":"2000-03-03"`, `"measuredAt":"2000-03-02T15:30:00.000Z"`, `"replacedKg":null`, `"previous":{"date":"2000-03-02","weightKg":72.4,"diffKg":-0.3}`, `"message":"72.1kg (어제보다 -0.3kg)"` (`weight-message`).
- **시각 생략 (`weight-default-time`).** `$V ingest-weight weight-no-time.json no-time`. `HTTP 201`, `date`가 오늘(서울), `measuredAt`이 방금 시각, `previous`가 `{"date":"2000-03-03","weightKg":72.1,"diffKg":-0.2}`, `message`의 일수는 2000년과 오늘 사이라 크다(`…일 전보다 -0.2kg`).
- **키 없음 (`weight-auth`).** `$V ingest-weight weight-day1.json nokey --no-key`. `HTTP 401`, `{"error":"unauthorized"}`.
- **잘못된 본문 (`weight-validate`).** `$V ingest-weight weight-invalid-body.json invalid`. `HTTP 400`, `issues`에 `{"path":"weightKg","message":"Invalid input: expected number, received string"}`와 `{"path":"measuredAt","message":"Invalid ISO datetime"}`. 범위 밖은 `$V ingest-weight weight-out-of-range.json range` → `{"path":"weightKg","message":"Too small: expected number to be >=20"}`. JSON이 아니면 `$V ingest-weight weight-not-json.json not-json` → `{"error":"invalid_json"}`.
- **저장 결과 증명.** `$V sql "select date, weight_kg, measured_at at time zone 'Asia/Seoul' as measured_kst, raw_event_id from daily_weights order by date" weights`. 정확히 세 행: `2000-03-02 | 72.40 | 2000-03-02 07:12:00`, `2000-03-03 | 72.10 | 2000-03-03 00:30:00`, 그리고 오늘 날짜의 `71.90`. 2000-03-02의 `raw_event_id`는 재전송한 원문이다.
- **원문 증명.** `$V sql "select id, kind, payload from raw_events order by id" raw`. 성공한 다섯 요청만 `weight` 다섯 행이고 `payload`는 보낸 본문 그대로(`"source":"verify"` 포함). 401·400 요청은 행을 남기지 않는다.

## Gotchas

- `replacedKg`는 "이번 요청이 덮어쓴 값"이라 재전송에서도 같은 값(72.4)이 온다. null이 아니라고 실패가 아니다.
- 응답의 `measuredAt`은 UTC ISO다. 서울 날짜는 `date`로, 서울 시각은 `sql`의 `at time zone 'Asia/Seoul'`로 본다.
- `weight-no-time.json`만 날짜가 2000년이 아니라 오늘이다(값은 가짜). 이 행 때문에 [get_weight](./get-weight.md)의 기본 범위 결과가 비지 않는다.
- `weightKg`가 문자열(`"72.4"`)이면 400이다. 단축어의 JSON 필드 형식을 "숫자"로 두지 않으면 이렇게 된다.
- `raw_events.id`는 identity라 롤백한 테스트(`pnpm test`를 이 DB에 대고 돌린 경우)가 쓴 번호를 건너뛴다. `id` 값 자체는 비교하지 않는다.
- 소수 셋째 자리부터는 `numeric(5,2)`가 반올림하고, 응답 `weightKg`도 반올림된 저장값이다.
