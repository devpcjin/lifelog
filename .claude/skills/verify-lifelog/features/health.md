# 헬스 체크

`GET /health`는 인증 없이 `{"ok":true,"version":"<package.json 버전>"}`을 돌려준다. 배포(`pnpm release`) 뒤 새 버전이 떴는지, compose 헬스체크가 앱이 살아 있는지 확인하는 경로다.

## Sub-features

- `health-ok` 200과 `ok: true`.
- `health-version` `version`이 `package.json`의 `version`과 같다.

## How to get to it (user POV)

- `curl http://hub:3000/health` (README NAS 배포 "확인" 절), `pnpm release`의 마지막 단계.
- compose `app` 서비스의 healthcheck(`wget -qO- http://127.0.0.1:3000/health`).

## Driving it with verify.sh

Preconditions:

- `$V doctor` 통과.

- **버전 확인 (`health-ok`, `health-version`).** `$V doctor`의 `ok   /health version <x> (작업 트리와 같음)` 줄. 원문까지 남기려면 `curl -sS 127.0.0.1:3900/health | tee "$($V evidence)/health.json"`.

## Gotchas

- 버전은 시작할 때 `package.json`에서 한 번 읽는다. 버전을 올린 뒤에는 `down` → `up`으로 다시 띄워야 반영된다.
- 개발 스택(:3000)의 `/health`는 오래된 이미지 버전을 돌려줄 수 있다. 검증은 :3900만 본다.
