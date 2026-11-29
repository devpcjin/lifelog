#!/usr/bin/env bash
# 사용법: pnpm release <버전>   예) pnpm release 0.2.0
# 이미지를 amd64로 빌드해 NAS 레지스트리에 올리고, NAS에서 그 버전으로 다시 띄운다.
set -euo pipefail

VERSION="${1:-}"
REGISTRY="${REGISTRY:-hub:5050}"
NAS_HOST="${NAS_HOST:-hub}"
NAS_DIR="${NAS_DIR:-/volume1/docker/lifelog}"
# 시놀로지에서 sudo는 PATH가 짧아 docker를 못 찾을 수 있어 절대 경로로 부른다.
NAS_DOCKER="${NAS_DOCKER:-/usr/local/bin/docker}"
IMAGE="$REGISTRY/lifelog-app:$VERSION"

die() { echo "✗ $*" >&2; exit 1; }
confirm() { read -r -p "$1 [y/N] " answer; [[ "$answer" =~ ^[yY]$ ]]; }

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "버전을 x.y.z 형식으로 주세요: pnpm release 0.2.0"

# 커밋 안 된 변경이 이미지에 섞이면 그 버전을 git에서 재현할 수 없다.
if [[ -n "$(git status --porcelain)" ]]; then
  echo "⚠ git 작업 트리가 깨끗하지 않습니다. 커밋 안 된 변경이 이미지에 들어갑니다:"
  git status --short
  confirm "그래도 계속할까요?" || exit 1
fi

PKG_VERSION="$(node -p 'require("./package.json").version')"
if [[ "$PKG_VERSION" != "$VERSION" ]]; then
  echo "⚠ package.json 버전(${PKG_VERSION})과 배포 버전(${VERSION})이 다릅니다. /health와 MCP는 ${PKG_VERSION}으로 보고합니다."
  confirm "그래도 계속할까요?" || exit 1
fi

echo "▶ 빌드 & 푸시: $IMAGE"
docker buildx build --platform linux/amd64 -t "$IMAGE" --push .

# 변수 바로 뒤에 한글이 오면 macOS bash 3.2가 한글 바이트까지 변수 이름으로 읽어서, 한글 앞 변수는 ${}로 감싼다.
echo "▶ NAS(${NAS_HOST})에서 ${VERSION}으로 갱신 (sudo 비밀번호를 물어봅니다)"
# NAS의 .env에 APP_VERSION 줄이 있으면 바꾸고, 없으면 추가한다.
ssh -t "$NAS_HOST" "set -e
  cd '$NAS_DIR'
  if grep -q '^APP_VERSION=' .env; then sed -i.bak 's/^APP_VERSION=.*/APP_VERSION=$VERSION/' .env && rm .env.bak; else echo 'APP_VERSION=$VERSION' >> .env; fi
  sudo $NAS_DOCKER compose pull
  sudo $NAS_DOCKER compose up -d"

# 응답만 오는지가 아니라, 새로 빌드한 이미지(package.json 버전)가 떴는지까지 본다.
# 컨테이너를 바꾸는 사이에는 응답이 없거나 늦을 수 있어 몇 번 다시 묻는다.
HEALTH_URL="http://$NAS_HOST:3000/health"
echo "▶ 헬스 체크: $HEALTH_URL (기대 버전 ${PKG_VERSION})"
RUNNING=""
for _ in $(seq 1 10); do
  if BODY="$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null)"; then
    RUNNING="$(node -p 'JSON.parse(process.argv[1]).version ?? ""' "$BODY" 2>/dev/null || true)"
    [[ "$RUNNING" == "$PKG_VERSION" ]] && break
  fi
  sleep 3
done

[[ -n "$RUNNING" ]] || die "헬스 체크 응답 없음: $HEALTH_URL (NAS에서 compose ps, compose logs app 확인)"
[[ "$RUNNING" == "$PKG_VERSION" ]] || die "옛 버전이 떠 있음: 실행 중 ${RUNNING}, 기대 ${PKG_VERSION} (compose pull이 새 이미지를 받았는지 확인)"
echo "✓ ${VERSION} 배포 완료 (실행 중 버전 ${RUNNING})"
