#!/usr/bin/env bash
# lifelog 검증용 격리 인스턴스: 전용 Postgres 컨테이너 + 호스트 node 앱 프로세스.
# 개발 스택(lifelog-postgres :5432, lifelog-app :3000)과 .env는 건드리지 않는다.
set -euo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
SKILL_DIR="$ROOT/.claude/skills/verify-lifelog"
STATE="$ROOT/.verify/run"          # 인스턴스 상태 (down이 지운다)
EVID_BASE="$ROOT/.verify/evidence" # 증거 (down 후에도 남는다)
PG_PORT="${VERIFY_PG_PORT:-55432}"
APP_PORT="${VERIFY_APP_PORT:-3900}"

die() { echo "verify: $*" >&2; exit 1; }
load() {
  [[ -f "$STATE/env" ]] || die "실행 중인 검증 인스턴스가 없다. 먼저: $0 up"
  # shellcheck disable=SC1091
  source "$STATE/env"
}
seq_no() { # 증거 파일 순번
  local n; n=$(( $(cat "$STATE/seq" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$STATE/seq"; printf '%02d' "$n"
}
app_env() {
  env POSTGRES_PASSWORD="$PG_PASSWORD" DB_HOST=127.0.0.1 DB_PORT="$PG_PORT" \
    DATABASE_URL_READONLY="postgres://lifelog_readonly:$RO_PASSWORD@127.0.0.1:$PG_PORT/lifelog" \
    INGEST_API_KEY="$INGEST_API_KEY" MCP_API_KEY="$MCP_API_KEY" PORT="$APP_PORT" "$@"
}
port_free() { ! lsof -nP -iTCP:"$1" -sTCP:LISTEN -t >/dev/null 2>&1; }

cmd_up() {
  [[ -e "$STATE/env" ]] && die "이미 인스턴스가 있다 ($STATE). doctor로 확인하거나 down 후 다시 up."
  command -v docker >/dev/null || die "docker 없음"
  docker info >/dev/null 2>&1 || die "docker 데몬이 꺼져 있다 (OrbStack 실행)"
  port_free "$PG_PORT" || die "포트 $PG_PORT 사용 중. VERIFY_PG_PORT로 바꾼다."
  port_free "$APP_PORT" || die "포트 $APP_PORT 사용 중. VERIFY_APP_PORT로 바꾼다."

  local run_id; run_id="$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$STATE" "$EVID_BASE/$run_id"
  cat > "$STATE/env" <<ENV
RUN_ID=$run_id
EVID=$EVID_BASE/$run_id
PG_PORT=$PG_PORT
APP_PORT=$APP_PORT
CONTAINER=lifelog-verify-pg-$run_id
PG_PASSWORD=$(openssl rand -hex 16)
RO_PASSWORD=$(openssl rand -hex 16)
INGEST_API_KEY=$(openssl rand -hex 32)
MCP_API_KEY=$(openssl rand -hex 32)
ENV
  chmod 600 "$STATE/env"
  load

  echo "postgres 컨테이너 $CONTAINER (127.0.0.1:$PG_PORT)"
  # --rm: 멈추면 컨테이너와 익명 볼륨이 같이 지워진다. 데이터는 매번 빈 상태에서 시작한다.
  docker run -d --rm --name "$CONTAINER" --label lifelog-verify=1 \
    -e POSTGRES_USER=lifelog -e POSTGRES_PASSWORD="$PG_PASSWORD" -e POSTGRES_DB=lifelog \
    -p "127.0.0.1:$PG_PORT:5432" postgres:18-alpine -c shared_buffers=64MB >/dev/null

  # 초기화 중 임시 서버는 TCP를 열지 않으므로 TCP pg_isready가 통과하면 init이 끝난 것이다.
  local i
  for i in $(seq 60); do
    docker exec "$CONTAINER" pg_isready -h 127.0.0.1 -U lifelog -d lifelog >/dev/null 2>&1 && break
    sleep 1
  done
  docker exec "$CONTAINER" pg_isready -h 127.0.0.1 -U lifelog -d lifelog >/dev/null || die "postgres가 60초 안에 준비되지 않음"

  echo "마이그레이션"
  (cd "$ROOT" && app_env node src/db/migrate.ts) | tee "$EVID/00-migrate.log"

  echo "앱 (http://127.0.0.1:$APP_PORT)"
  # exec로 서브셸을 node로 바꿔서 $!가 node 자신의 pid가 되게 한다.
  (cd "$ROOT" && exec env POSTGRES_PASSWORD="$PG_PASSWORD" DB_HOST=127.0.0.1 DB_PORT="$PG_PORT" \
    DATABASE_URL_READONLY="postgres://lifelog_readonly:$RO_PASSWORD@127.0.0.1:$PG_PORT/lifelog" \
    INGEST_API_KEY="$INGEST_API_KEY" MCP_API_KEY="$MCP_API_KEY" PORT="$APP_PORT" \
    node src/index.ts > "$STATE/app.log" 2>&1) &
  echo $! > "$STATE/app.pid"
  for i in $(seq 30); do
    grep -q "listening on" "$STATE/app.log" 2>/dev/null && curl -fsS "127.0.0.1:$APP_PORT/health" >/dev/null 2>&1 && break
    sleep 0.5
  done
  grep -q "listening on" "$STATE/app.log" || { cat "$STATE/app.log" >&2; die "앱이 뜨지 않음 (위 로그)"; }
  cmd_doctor
  echo "READY run=$RUN_ID evidence=$EVID"
}

cmd_doctor() {
  load
  local ok=1 pid want got owner
  pid="$(cat "$STATE/app.pid" 2>/dev/null || true)"
  if [[ -n "$pid" ]] && ps -p "$pid" -o command= | grep -q "src/index.ts"; then echo "ok   앱 프로세스 pid=$pid"; else echo "FAIL 앱 프로세스 없음"; ok=0; fi
  owner="$(lsof -nP -iTCP:"$APP_PORT" -sTCP:LISTEN -t 2>/dev/null | head -1 || true)"
  if [[ -n "$pid" && "$owner" == "$pid" ]]; then echo "ok   포트 $APP_PORT 소유자 = 우리 프로세스"; else echo "FAIL 포트 $APP_PORT 소유자 '$owner' != '$pid'"; ok=0; fi
  if [[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null)" == true ]]; then echo "ok   컨테이너 $CONTAINER"; else echo "FAIL 컨테이너 $CONTAINER 없음"; ok=0; fi
  want="$(node -p 'require(process.argv[1]).version' "$ROOT/package.json")"
  got="$(curl -fsS "127.0.0.1:$APP_PORT/health" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).version)}catch{}})')"
  if [[ "$got" == "$want" ]]; then echo "ok   /health version $got (작업 트리와 같음)"; else echo "FAIL /health version '$got' != package.json '$want'"; ok=0; fi
  if curl -fsS -X POST "127.0.0.1:$APP_PORT/mcp" -H "Authorization: Bearer $MCP_API_KEY" \
      -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
      -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' 2>/dev/null | grep '"get_sleep"' | grep -q '"get_weight"'; then
    echo "ok   MCP 키 유효, get_sleep·get_weight 등록됨"; else echo "FAIL /mcp tools/list"; ok=0; fi
  [[ $ok == 1 ]] || die "doctor 실패. 로그: $STATE/app.log"
}

# ingest <sleep|weight> <fixture.json> [이름] [--no-key|--key <값>]
#   ingest <fixture> ...        → POST /ingest/sleep, 증거 NN-ingest-이름
#   ingest-weight <fixture> ... → POST /ingest/weight, 증거 NN-ingest-weight-이름
cmd_ingest() {
  load
  local kind="$1" file="$2" name="${3:-ingest}" key="$INGEST_API_KEY" n out prefix=ingest
  [[ "$kind" == sleep ]] || prefix="ingest-$kind"
  [[ -f "$file" ]] || file="$SKILL_DIR/fixtures/$file"
  [[ -f "$file" ]] || die "fixture 없음: $2"
  shift $(( $# < 3 ? $# : 3 ))
  case "${1:-}" in --no-key) key="";; --key) key="$2";; esac
  n="$(seq_no)"; out="$EVID/$n-$prefix-$name"
  cp "$file" "$out.req.json"
  curl -sS -o "$out.res.json" -w '%{http_code}\n' -X POST "127.0.0.1:$APP_PORT/ingest/$kind" \
    -H "X-API-Key: $key" -H 'Content-Type: application/json' --data-binary @"$file" > "$out.status"
  echo "HTTP $(cat "$out.status")"; cat "$out.res.json"; echo
}

# 첫 인자가 get_로 시작하면 도구 이름이다. 없으면 get_sleep (예전 호출 그대로).
# 결과는 TOOL 변수에, 남은 인자 수는 호출한 쪽이 shift한다.
tool_arg() { if [[ "${1:-}" == get_* ]]; then TOOL="$1"; return 0; fi; TOOL=get_sleep; return 1; }

# mcp [도구] '<arguments JSON>' [이름] [--no-key]   (HTTP /mcp, claude.ai 커넥터 경로)
cmd_mcp() {
  load
  tool_arg "$@" && shift
  local args="${1:-{\}}" name="${2:-mcp}" auth="Authorization: Bearer $MCP_API_KEY" n out
  [[ "${3:-}" == --no-key ]] && auth="X-No-Auth: 1"
  n="$(seq_no)"; out="$EVID/$n-mcp-$name"
  printf '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"%s","arguments":%s}}' "$TOOL" "$args" > "$out.req.json"
  curl -sS -o "$out.res.json" -w '%{http_code}\n' -X POST "127.0.0.1:$APP_PORT/mcp" -H "$auth" \
    -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
    --data-binary @"$out.req.json" > "$out.status"
  echo "HTTP $(cat "$out.status")"; cat "$out.res.json"; echo
}

# stdio [도구] '<arguments JSON>' [이름]   (Claude 데스크톱 경로: node src/mcp/stdio.ts)
cmd_stdio() {
  load
  tool_arg "$@" && shift
  local args="${1:-{\}}" name="${2:-stdio}" n out
  n="$(seq_no)"; out="$EVID/$n-stdio-$name"
  {
    echo '{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"verify","version":"0"}}}'
    echo '{"jsonrpc":"2.0","method":"notifications/initialized"}'
    printf '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"%s","arguments":%s}}\n' "$TOOL" "$args"
  } > "$out.req.jsonl"
  # 응답이 나오기 전에 stdin이 닫히면 서버가 종료되므로 잠깐 열어둔다.
  (cd "$ROOT" && { cat "$out.req.jsonl"; sleep 3; } | app_env node src/mcp/stdio.ts > "$out.res.jsonl" 2> "$out.stderr.log")
  cat "$out.res.jsonl"
}

# sql '<쿼리>' [이름] [--readonly]   (DB 상태 확인. --readonly면 lifelog_readonly 계정으로)
cmd_sql() {
  load
  local q="$1" name="${2:-sql}" user=lifelog n out
  [[ "${3:-}" == --readonly ]] && user=lifelog_readonly
  n="$(seq_no)"; out="$EVID/$n-sql-$name"
  echo "-- user=$user" > "$out.txt"; echo "$q" >> "$out.txt"
  docker exec "$CONTAINER" psql -U "$user" -d lifelog -v ON_ERROR_STOP=1 -c "$q" >> "$out.txt" 2>&1 && rc=0 || rc=$?
  echo "-- exit=$rc" >> "$out.txt"; cat "$out.txt"
}

cmd_down() {
  if [[ ! -f "$STATE/env" ]]; then echo "인스턴스 없음"; return 0; fi
  load
  local pid; pid="$(cat "$STATE/app.pid" 2>/dev/null || true)"
  # 우리가 띄운 pid만, 명령줄을 확인하고 끈다.
  if [[ -n "$pid" ]] && ps -p "$pid" -o command= 2>/dev/null | grep -q "src/index.ts"; then
    kill "$pid"; for _ in $(seq 20); do ps -p "$pid" >/dev/null || break; sleep 0.25; done
  fi
  cp "$STATE/app.log" "$EVID/app.log" 2>/dev/null || true
  docker stop "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$STATE"
  echo "정리 완료. 증거: $EVID"
}

case "${1:-}" in
  up) cmd_up;; doctor) cmd_doctor;; down) cmd_down;;
  ingest) shift; cmd_ingest sleep "$@";;
  ingest-weight) shift; cmd_ingest weight "$@";;
  mcp) shift; cmd_mcp "$@";;
  stdio) shift; cmd_stdio "$@";;
  sql) shift; cmd_sql "$@";;
  evidence) load; echo "$EVID";;
  *) echo "usage: $0 up|doctor|ingest <fixture> [name] [--no-key]|ingest-weight <fixture> [name] [--no-key]|mcp [tool] '<args>' [name] [--no-key]|stdio [tool] '<args>' [name]|sql '<q>' [name] [--readonly]|evidence|down" >&2; exit 2;;
esac
