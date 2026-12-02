# syntax=docker/dockerfile:1.7
# 판매자 웹 정적 이미지: expo export(web) 산출물을 nginx가 서빙한다. API 주소는 .env.production의 EXPO_PUBLIC_*가 빌드 때 번들에 들어간다.
ARG NODE_IMAGE=node:24-bookworm-slim
ARG NGINX_IMAGE=nginx:1.27-alpine

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1 EXPO_NO_TELEMETRY=1
RUN corepack enable
# .npmrc(node-linker=hoisted)가 없으면 Metro가 의존성을 못 찾는다
COPY package.json pnpm-lock.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY . .
# 로컬 점검용 주소. 비어 있으면 .env.production을 쓴다(빈 ENV로 덮지 않게 RUN 안에서 값이 있을 때만 export)
ARG API_BASE_URL=""
ARG WS_URL=""
# NODE_ENV는 이 단계에만: 설치 때 production이면 devDependencies(tailwindcss 등)가 빠진다
RUN if [ -n "$API_BASE_URL" ]; then export EXPO_PUBLIC_API_BASE_URL="$API_BASE_URL"; fi; \
    if [ -n "$WS_URL" ]; then export EXPO_PUBLIC_WS_URL="$WS_URL"; fi; \
    NODE_ENV=production pnpm exec expo export --platform web --output-dir dist && test -f dist/index.html

FROM ${NGINX_IMAGE} AS runtime
LABEL org.opencontainers.image.source="https://github.com/CaQuick/caquick-seller-fe"
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY infra/security-headers.inc /etc/nginx/conf.d/security-headers.inc
RUN rm -rf /usr/share/nginx/html && nginx -t
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=3s --retries=3 CMD wget -q --spider http://127.0.0.1/healthz || exit 1
