import { readFileSync } from "node:fs";

// src/와 빌드된 dist/ 모두 package.json 바로 아래에 있어서 같은 상대 경로로 찾을 수 있다.
// (JSON import는 tsc가 dist 밖의 파일이라 거부해서 직접 읽는다.)
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

export const version = pkg.version;
