-- 데이터 정리 (스키마 변경 없음). 0.2.3까지 단축어 조회 기간이 자정에 걸려 앞부분이 잘린 밤이
-- 온전한 밤과 별개의 행으로 들어갔다. 잠든 시각은 늦고 시간은 겹치는 행(b)이 잘린 쪽이라 지운다.
-- 낮잠 같은 별개 세션은 3시간 이상 떨어져 있어 겹치지 않으므로 지워지지 않는다. raw_events 원문은 남는다.
DELETE FROM sleep_sessions b
USING sleep_sessions a
WHERE a.sleep_start < b.sleep_start
  AND b.sleep_start < a.sleep_end;
