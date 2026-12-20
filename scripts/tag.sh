#!/usr/bin/env bash
# 사용법: pnpm tag <버전> [요약]   예) pnpm tag 0.3.1 "체중 알림 문구 수정"
# CHANGELOG.md의 해당 버전 절을 본문으로 하는 주석 태그 v<버전>을 만든다. 푸시는 하지 않는다.
#   제목: v<버전>: <요약>
#   본문: CHANGELOG의 "## [<버전>] - 날짜" 절을 일반 텍스트로 바꾼 것 ([추가], [변경] …)
# 이미 있는 태그면 같은 커밋·날짜·요약을 유지한 채 본문만 CHANGELOG로 다시 만든다.
set -euo pipefail

VERSION="${1:-}"
SUMMARY="${2:-}"
TAG="v$VERSION"

die() { echo "✗ $*" >&2; exit 1; }

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "버전을 x.y.z 형식으로 주세요: pnpm tag 0.3.1 \"요약\""

# "## [x.y.z]" 다음 줄부터 다음 버전 절이나 맨 아래 링크 정의([x]: url) 전까지. 앞뒤 빈 줄은 뺀다.
SECTION="$(awk -v v="$VERSION" '
  index($0, "## [" v "]") == 1 { on = 1; next }
  on && (/^## \[/ || /^\[[^]]+\]: /) { exit }
  on { print }
' CHANGELOG.md | sed -e '/./,$!d' | sed -e ':a' -e '/^\n*$/{$d;N;ba' -e '}')"
[[ -n "$SECTION" ]] || die "CHANGELOG.md에 \"## [$VERSION]\" 절이 없거나 비어 있습니다. [Unreleased]를 옮긴 뒤 다시 실행하세요."

# 태그 메시지는 마크다운이 렌더링되지 않는 일반 텍스트라 기호를 걷어 낸다. CHANGELOG 자체는 그대로 둔다.
# "### Added" → "[추가]" (바로 뒤 빈 줄도 뺀다), `코드`·**굵게** → 기호만 제거, [글](url) → 글 (url)
BODY="$(printf '%s\n' "$SECTION" | awk '
  BEGIN { ko["Added"]="추가"; ko["Changed"]="변경"; ko["Fixed"]="수정"; ko["Removed"]="제거"; ko["Deprecated"]="폐기"; ko["Security"]="보안" }
  /^### / { name = substr($0, 5); print "[" (name in ko ? ko[name] : name) "]"; skip = 1; next }
  skip && /^$/ { skip = 0; next }
  { skip = 0; print }
' | sed -E -e 's/`//g' -e 's/\*\*//g' -e 's/\[([^]]+)\]\(([^)]+)\)/\1 (\2)/g')"

if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  TARGET="$(git rev-list -n1 "$TAG")"
  if [[ "$(git cat-file -t "$TAG")" == tag ]]; then
    DATE="$(git tag -l --format='%(taggerdate:iso-strict)' "$TAG")"
    OLD_SUBJECT="$(git tag -l --format='%(contents:subject)' "$TAG")"
    [[ -n "$SUMMARY" ]] || SUMMARY="${OLD_SUBJECT#"$TAG: "}"
  else
    DATE="$(git log -1 --format=%cI "$TARGET")"
  fi
  [[ -n "$SUMMARY" ]] || die "$TAG에 요약이 없습니다. 두 번째 인자로 주세요."
  REPLACING=1
else
  # 새 태그는 지금 커밋에 붙인다. 버전 커밋이 끝난 깨끗한 상태여야 한다.
  [[ -z "$(git status --porcelain)" ]] || die "작업 트리가 깨끗하지 않습니다. 버전 커밋을 먼저 하세요."
  PKG_VERSION="$(node -p 'require("./package.json").version')"
  [[ "$PKG_VERSION" == "$VERSION" ]] || die "package.json 버전(${PKG_VERSION})과 태그 버전(${VERSION})이 다릅니다."
  [[ -n "$SUMMARY" ]] || die "요약을 두 번째 인자로 주세요: pnpm tag $VERSION \"한 줄 요약\""
  TARGET=HEAD
  DATE=""
  REPLACING=0
fi

# --cleanup=whitespace: 기본값(strip)은 '#'로 시작하는 줄을 지워서 "### Added"가 사라진다.
printf '%s: %s\n\n%s\n' "$TAG" "$SUMMARY" "$BODY" |
  GIT_COMMITTER_DATE="$DATE" git tag -a -f --cleanup=whitespace -F - "$TAG" "$TARGET" >/dev/null

echo "✓ $TAG → $(git rev-parse --short "$TARGET")"
git tag -l --format='%(contents)' "$TAG"
if [[ $REPLACING == 1 ]]; then
  echo "이미 있던 태그를 다시 만들었습니다. 원격에 반영: git push --force origin $TAG"
else
  echo "원격에 올리기: git push origin $TAG"
fi
