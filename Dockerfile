# syntax=docker/dockerfile:1

# --- 공통: pnpm 설치 (Node 26부터 corepack이 기본 포함되지 않아 npm으로 설치) ---
FROM node:26-alpine AS pnpm
RUN npm install -g pnpm@12.23.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# --- 빌드: dev 의존성까지 설치하고 tsc로 dist 생성 ---
FROM pnpm AS build
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN pnpm build

# --- 실행용 의존성: prod만 ---
FROM pnpm AS prod-deps
RUN pnpm install --frozen-lockfile --prod

# --- 실행: pnpm·소스·dev 의존성 없이 결과물만 ---
FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY drizzle ./drizzle
# node 이미지에 기본으로 있는 비root 유저. 파일은 root 소유라 앱이 자기 코드를 고칠 수 없다.
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
