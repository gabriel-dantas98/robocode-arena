# Contexto: apps/game
# O resultado do build serve para qualquer processador: roda só no de quem monta, sem emulação.
FROM --platform=$BUILDPLATFORM oven/bun:1.4-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig.json vite.config.ts ./
COPY src ./src
RUN bun run build

FROM oven/bun:1.4-alpine
WORKDIR /app
ENV NODE_ENV=production GAME_PORT=7620
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
# O servidor não tem dependências de execução: só o código dele e o compartilhado.
COPY --from=build /app/src/server ./src/server
COPY --from=build /app/src/shared ./src/shared
USER bun
EXPOSE 7620
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:7620/api/game/health || exit 1
CMD ["bun", "src/server/index.ts"]
