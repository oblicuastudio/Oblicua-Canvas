# syntax=docker/dockerfile:1
#
# Imagen del servidor de sincronización de Oblicua Canvas.
# El contexto es la raíz del monorepo (necesita el lockfile y el workspace):
#
#   docker build -f apps/sync-server/Dockerfile -t oblicua-canvas-sync .
#   docker run -d -p 8787:8787 -e OBLICUA_SYNC_SECRET=<secreto largo> -v oblicua-canvas-data:/data oblicua-canvas-sync
#
# Las exclusiones del contexto están en Dockerfile.dockerignore (al lado de este archivo).

# --- Dependencias de producción, solo las de este paquete ---
FROM node:26-alpine AS deps
# Node 25+ ya no trae Corepack: pnpm se instala con npm, con la misma versión que el repo.
RUN npm install --global pnpm@12.16.1
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/sync-server/package.json apps/sync-server/
# El MCP (ADR 0071) usa estos paquetes del repositorio.
COPY packages/format/package.json packages/format/
COPY packages/core/package.json packages/core/
COPY packages/sync/package.json packages/sync/
COPY packages/mcp/package.json packages/mcp/
COPY packages/layout/package.json packages/layout/
RUN pnpm install --frozen-lockfile --prod --filter @oblicua-canvas/sync-server...

# --- Imagen final ---
FROM node:26-alpine
ENV NODE_ENV=production \
    PORT=8787 \
    OBLICUA_SYNC_DATA=/data
WORKDIR /app/apps/sync-server
COPY --from=deps --chown=node:node /app /app
COPY --chown=node:node apps/sync-server/src ./src
COPY --chown=node:node packages/format/src /app/packages/format/src
COPY --chown=node:node packages/core/src /app/packages/core/src
COPY --chown=node:node packages/sync/src /app/packages/sync/src
COPY --chown=node:node packages/mcp/src /app/packages/mcp/src
COPY --chown=node:node packages/layout/src /app/packages/layout/src
# Las salas se guardan en /data: se monta como volumen para que sobrevivan al contenedor.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/health" || exit 1
# Node ejecuta TypeScript directamente (sin paso de compilación) y responde a SIGTERM guardando todo.
CMD ["node", "--import", "./src/resolve-ts.ts", "src/node.ts"]
