# Registry 화면(Next) 이미지. 빌드 맥락은 frontend/ 폴더다(루트 docker-compose.yml 의 build: ./frontend).
# 지키는 것: 기반 이미지는 다이제스트 고정 · pnpm 판 고정 · 잠금이 없거나 낡으면 실패(대체 설치 없음) · 비루트 실행.
#
# 판을 고른 까닭:
#  - package.json 에 packageManager 칸이 없어 여기서 판을 못 박는다. 11.17.0 은 잠금 파일(v9)을 만든 판이다.
#  - pnpm 11 은 node 22.13 이상이 필요하다. 시험한 판이 node 24 라 24 로 둔다. 바꾸려면 NODE_IMAGE 와 PNPM_VERSION 을 같이 본다.
#  - pnpm-workspace.yaml 의 allowBuilds · overrides 가 잠금 파일과 맞아야 --frozen-lockfile 이 통과한다. 그래서 이 파일을 복사한다.
ARG NODE_IMAGE=node:24.22.1-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c

FROM ${NODE_IMAGE} AS build
ARG PNPM_VERSION=11.17.0
ENV CI=true \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare "pnpm@${PNPM_VERSION}" --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/next.config.mjs ./next.config.mjs
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/public ./public
# 서버 코드가 실행 때 process.cwd()/dev-data 를 읽는다(개발 시드 AAS · 견본 CSV).
COPY --from=build --chown=node:node /app/dev-data ./dev-data
COPY --from=build --chown=node:node /app/.next ./.next
USER node
EXPOSE 3000
# `pnpm start` 는 실행 때 pnpm 을 또 받아야 해서 쓰지 않는다. 같은 일을 next 로 바로 한다.
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]
