ALTER TABLE "raw_events" ADD COLUMN "payload_md5" text GENERATED ALWAYS AS (md5(payload::text)) STORED;--> statement-breakpoint
-- 아래 unique 인덱스를 만들려면 이미 들어간 같은 수면 원문(같은 날 단축어를 두 번 실행한 경우)을 먼저 하나로 줄여야 한다.
-- 같은 원문 중 가장 먼저 받은 행(id가 가장 작은 행)을 남긴다. 사본을 가리키던 세션은 남길 행을 가리키게 바꾼 뒤 사본을 지운다.
UPDATE sleep_sessions s
SET raw_event_id = d.keep_id
FROM (
  SELECT id, min(id) OVER (PARTITION BY payload_md5) AS keep_id
  FROM raw_events
  WHERE kind = 'sleep'
) d
WHERE s.raw_event_id = d.id
  AND d.id <> d.keep_id;--> statement-breakpoint
DELETE FROM raw_events r
USING raw_events k
WHERE r.kind = 'sleep'
  AND k.kind = 'sleep'
  AND r.payload_md5 = k.payload_md5
  AND k.id < r.id;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_raw_events_sleep_payload_md5" ON "raw_events" USING btree ("payload_md5") WHERE kind = 'sleep';
