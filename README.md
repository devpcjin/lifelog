# lifelog

Apple Health 데이터를 iOS 단축어로 받아 Postgres에 저장하고, MCP로 Claude에 제공하는 개인 서버.

## 로컬 실행

```sh
cp .env.example .env          # 비밀값 채우기 (openssl rand -hex 32)
pnpm install
docker compose up -d --wait postgres   # DB만 컨테이너로
pnpm db:migrate                        # 마이그레이션 적용 + 읽기 전용 계정 비밀번호 설정
pnpm dev                               # http://0.0.0.0:3000
```

앱까지 NAS와 같은 컨테이너 구성으로 띄우려면 `docker compose up --build` (`pnpm dev`와 3000 포트가 겹치니 하나만 띄운다).
맥에서는 `compose.override.yaml`이 자동으로 겹쳐져서 이미지를 직접 빌드하고 Postgres를 `127.0.0.1:5432`에 공개한다.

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
# → 201 {"id":1,"segmentCount":1,"sessions":[...],"warnings":[]}
```

아이폰에서 보낼 때는 아래 iOS 단축어를 쓴다.

## iOS 단축어

공유용 단축어: [수면 데이터 저장하기(공유)](https://www.icloud.com/shortcuts/cad97adb7d5342d299ddef7b2bb0e50e)

건강 앱에서 **최근 3일의 수면 샘플**을 읽어 `{"segments":[{value,start,end}]}`로 `POST /ingest/sleep`에 보낸다.
매일 보내면 구간이 겹치지만, 서버가 같은 구간을 중복 제거하고 `sleep_start` 기준으로 upsert하므로 행이 늘지 않는다.
조회 기간의 시작이 자정이라 가장 오래된 밤은 앞부분이 잘려 들어오는데, 서버가 이 잘린 세션을 건너뛰고(응답 `warnings`에 1건) 온전한 밤 2개만 반영한다.
하루 전송을 놓쳐도 다음 날 전송에 그 밤이 온전하게 다시 들어간다.

### 설정

공유본에는 주소와 키가 비어 있다. 가져온 뒤 노란 주석이 있는 동작에서 두 값을 채운다.

| 항목 | 값 |
|---|---|
| URL | `http://<서버>:3000/ingest/sleep` |
| `X-API-Key` 헤더 | 서버 `.env`의 `INGEST_API_KEY` |

- NAS로 보낼 때는 아이폰에서도 Tailscale을 켠다 (`hub`는 Tailscale MagicDNS 이름).
- 처음 실행할 때 건강 데이터 읽기 권한을 허용한다.
- 매일 자동으로 보내려면 단축어 앱 → 자동화 → "알람이 종료될 때" 또는 "특정 시간"에 이 단축어를 연결한다.
- 잘 들어갔는지는 응답의 `sessions`, 또는 MCP `get_sleep`으로 확인한다.

### 공유본 갱신

iCloud 링크는 공유한 시점의 사본이다. 단축어를 고치면 다시 공유해서 위 링크를 바꾸고, CHANGELOG에 적는다.
공유하기 전에 URL과 `X-API-Key` 값이 비어 있는지 꼭 확인한다.

## 체중

체중계에 올라간 뒤 단축어에 숫자를 입력하면 `POST /ingest/weight`로 보낸다.
서울 날짜 하나에 한 값만 남고, 같은 날 다시 보내면 마지막 값으로 바뀐다(오타를 고치려면 그날 다시 입력하면 된다).
보낸 원문은 매번 `raw_events`에 남는다.

```sh
curl -X POST localhost:3000/ingest/weight \
  -H "X-API-Key: $INGEST_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"weightKg":72.4,"measuredAt":"2000-01-02T07:10:00+09:00"}'
# → 201 {"id":1,"date":"2000-01-02","weightKg":72.4,"measuredAt":"2000-01-01T22:10:00.000Z","replacedKg":null,"previous":null,"message":"72.4kg 기록"}
```

| 필드 | 설명 |
|---|---|
| `weightKg` | 숫자, 20~300. 소수 둘째 자리까지 저장한다 |
| `measuredAt` | 선택. 오프셋이 붙은 ISO 8601 시각. 생략하면 서버가 받은 시각 |
| 응답 `replacedKg` | 이번 요청이 덮어쓴 같은 날의 값. 없으면 `null` |
| 응답 `previous` | 그 전 가장 최근 날의 `{date, weightKg, diffKg}`. `diffKg`는 이번 값 − 그날 값(소수 둘째 자리). 없으면 `null` |
| 응답 `message` | 단축어가 그대로 띄우는 알림 문구. `72.1kg (어제보다 -0.3kg)`, `72.4kg으로 수정 (72.7kg)`, `72.4kg 기록`(첫 기록) |

### iOS 단축어

공유용 단축어: [체중 기록하기(공유)](https://www.icloud.com/shortcuts/6e31574d2aab45e98b9725d9b1b9b94a)

체중을 숫자로 입력받아 현재 시각과 함께 `POST /ingest/weight`로 보내고, 응답의 `message`를 알림으로 띄운다.
문구는 서버(`src/weight/message.ts`)가 만들므로, 문구를 바꿔도 단축어를 다시 공유할 필요가 없다.
공유본에는 주소와 키가 비어 있다. 가져온 뒤 두 값을 채운다.

| 항목 | 값 |
|---|---|
| URL | `http://<서버>:3000/ingest/weight` |
| `X-API-Key` 헤더 | 서버 `.env`의 `INGEST_API_KEY` |

- NAS로 보낼 때는 아이폰에서도 Tailscale을 켠다.
- 응답에 `replacedKg`가 있으면 그날 이미 입력한 값을 바꾼 것이다.

### MCP

`get_weight(from?, to?)`가 잰 날(서울) 기준 하루 한 값을 날짜순으로 돌려준다.
생략하면 오늘까지 최근 30일, 최대 366일. 재지 않은 날은 결과에 없다.

```json
{"from":"2000-01-01","to":"2000-01-07","weights":[{"date":"2000-01-02","weightKg":72.4,"measuredAt":"2000-01-02 07:10"}]}
```

## MCP (Claude 데스크톱)

`src/mcp/stdio.ts`는 stdio MCP 서버이고, 도구는 `get_sleep(from?, to?)`와 `get_weight(from?, to?)`다.
DB에는 `sleep_sessions`, `daily_weights`만 읽을 수 있는 `lifelog_readonly` 계정(`DATABASE_URL_READONLY`)으로 접속한다.

### Inspector로 테스트

```sh
pnpm mcp:inspect   # 브라우저에서 Inspector UI가 열린다 → Connect → Tools → get_sleep
```

UI 없이 터미널에서 바로 호출하려면 `--cli`를 붙인다.

```sh
pnpm dlx @modelcontextprotocol/inspector --cli node --env-file=.env src/mcp/stdio.ts \
  --method tools/call --tool-name get_sleep --tool-arg from=2000-01-01 --tool-arg to=2000-01-07
```

### Claude 데스크톱 연결

`examples/claude_desktop_config.json`의 `mcpServers.lifelog`를
`~/Library/Application Support/Claude/claude_desktop_config.json`에 합치고 Claude 데스크톱을 다시 시작한다.
앱이 켜져 있는 동안 고치면 앱이 파일을 덮어쓸 수 있으니, ⌘Q로 종료한 뒤 편집한다.

예시의 경로는 자리 표시다. 세 경로를 모두 자기 경로로 바꾼다.

| 자리 표시 | 바꿀 값 |
|---|---|
| `/Users/YOU/.nvm/versions/node/v26.x.x/bin/node` | `which node`의 출력 |
| `/Users/YOU/path/to/lifelog` | 이 저장소의 절대 경로 (저장소에서 `pwd`) |

- 데스크톱 앱은 셸 PATH를 모르므로 `node`도 절대 경로로 적는다 (`which node`). nvm으로 Node를 바꾸면 이 경로도 바꾼다.
- 비밀값은 설정 파일에 넣지 않는다. `--env-file`로 프로젝트 `.env`를 읽는다.
- Node 26은 `.ts`를 바로 실행하므로 tsx 없이 띄운다.
- 로그는 stderr로만 나가고 `~/Library/Logs/Claude/mcp-server-lifelog.log`에서 볼 수 있다.

### HTTP MCP

같은 서버의 `/mcp`가 Streamable HTTP MCP다 (세션 없음, JSON 응답). `Authorization: Bearer $MCP_API_KEY`가 필요하다.

```sh
curl -X POST localhost:3000/mcp \
  -H "Authorization: Bearer $MCP_API_KEY" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_sleep","arguments":{}}}'
```

### Claude 커스텀 커넥터로 연결하기

claude.ai(웹·모바일)에서 NAS의 `/mcp`를 쓰려면 인터넷에서 HTTPS로 닿아야 한다.
Tailscale Funnel로 **`/mcp` 경로 하나만** 공개한다. `/ingest`, `/health`는 계속 tailnet 안에서만 닿는다.

1. Tailscale 관리 콘솔에서 이 tailnet의 HTTPS 인증서와 Funnel을 켠다 (NAS 기기에 `funnel` 권한).
2. NAS에서 Funnel을 연다.

   ```sh
   sudo tailscale funnel --bg --set-path /mcp http://127.0.0.1:3000/mcp
   sudo tailscale funnel status    # https://<기기>.<tailnet>.ts.net/mcp 가 보이면 성공
   ```

   시놀로지 패키지라 `tailscale`을 못 찾으면 `/var/packages/Tailscale/target/bin/tailscale`로 부른다.
   끄려면 `sudo tailscale funnel reset`.

3. claude.ai → 설정 → 커넥터 → **커스텀 커넥터 추가**

   | 항목 | 값 |
   |---|---|
   | URL | `https://<기기>.<tailnet>.ts.net/mcp` |
   | 인증 | 로그인 없음 |
   | 요청 헤더 | `Authorization: Bearer <MCP_API_KEY>` (NAS `.env`의 값) |

4. tailnet 밖(예: 휴대폰 데이터)에서 확인한다.

   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<기기>.<tailnet>.ts.net/mcp   # 401 (키 없음)
   curl -s -o /dev/null -w '%{http_code}\n' https://<기기>.<tailnet>.ts.net/health         # 404 (공개 안 됨)
   ```

**보호 계층**: 인터넷에 열리는 건 `/mcp` 하나지만, 거기에 닿아도 아래 세 겹을 차례로 지나야 한다.

| 계층 | 막는 것 |
|---|---|
| Funnel 경로 제한 | `/mcp` 외 경로(`/ingest`, `/health`)는 인터넷에서 아예 닿지 않는다 |
| Bearer 키 (`MCP_API_KEY`) | 키가 없거나 틀리면 401. 수집 키(`INGEST_API_KEY`)와 달라서 하나가 새도 다른 쪽은 안전하다 |
| 읽기 전용 DB 계정 (`lifelog_readonly`) | 키가 새더라도 `sleep_sessions`, `daily_weights` 조회만 된다. 원문(`raw_events`) 읽기와 모든 쓰기·스키마 변경은 DB가 거부한다 |

키가 샜다고 의심되면 NAS `.env`의 `MCP_API_KEY`를 새 값(`openssl rand -hex 32`)으로 바꾸고 `sudo docker compose up -d`로 app을 다시 띄운 뒤, 커넥터의 헤더도 바꾼다.

## NAS 배포

구성: `postgres`(NAS의 `127.0.0.1:5433`에만 공개, SSH 터널로 조회) → `migrate`(마이그레이션 후 종료) → `app`(:3000). NAS는 이미지를 빌드하지 않고 레지스트리에서 pull만 한다.

### 최초 1회

1. NAS에 폴더를 만들고 `compose.yaml`만 복사한다. **`compose.override.yaml`은 두지 않는다** (있으면 NAS에서 빌드를 시도한다).

   ```sh
   ssh hub 'mkdir -p /volume1/docker/lifelog'
   scp compose.yaml hub:/volume1/docker/lifelog/
   ```

2. NAS에 `.env`를 만든다. `.env.example`의 키를 채우고 `APP_VERSION`을 추가한다. 맥과 다른 비밀값을 쓰는 게 좋다.

   ```sh
   ssh hub 'cd /volume1/docker/lifelog && umask 077 && vi .env'
   ```

   `DATABASE_URL_READONLY`의 호스트는 `localhost` 그대로 둔다 (compose가 `postgres`로 덮어쓴다).

3. 맥에서 배포한다.

   ```sh
   pnpm release <버전>   # 예: pnpm release 0.2.2 (package.json의 version과 같게)
   ```

   amd64 이미지를 `hub:5050`에 올리고, NAS에서 `APP_VERSION` 갱신 → `compose pull` → `compose up -d` → `/health` 확인까지 한다.
   sudo 비밀번호를 한 번 묻는다.

4. 읽기 전용 계정은 따로 만들 필요가 없다. `migrate` 서비스가 마이그레이션(`drizzle/0002_readonly_role.sql`)으로 `lifelog_readonly`를 만들고, `.env`의 `DATABASE_URL_READONLY` 비밀번호로 맞춘다.

### 이후 배포

1. `package.json`의 `version`을 올리고, CHANGELOG의 [Unreleased]를 `## [<버전>] - 날짜`로 옮겨 커밋한다.
2. `pnpm tag <버전> "한 줄 요약"`으로 태그를 만든다. CHANGELOG의 그 버전 절이 태그 본문이 된다 (`git show v<버전>`으로 확인).
   절이 없거나 `package.json` 버전과 다르면 태그를 만들지 않는다.
3. `git push origin main v<버전>`
4. `pnpm release <버전>`. `migrate`가 매번 먼저 돌기 때문에 새 마이그레이션도 자동으로 적용된다.

### 확인

```sh
curl http://hub:3000/health                       # {"ok":true,"version":"..."}
ssh -t hub 'cd /volume1/docker/lifelog && sudo /usr/local/bin/docker compose ps -a'   # migrate는 Exited (0)이 정상
```
