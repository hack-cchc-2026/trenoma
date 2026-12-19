# syntax=docker/dockerfile:1
# Imagen única para cualquier paquete Node del monorepo (web, agente, plano).
# Se construye desde la raíz del repo y elige el paquete con el argumento PAQUETE:
#   docker build -f infra/docker/node.Dockerfile --build-arg PAQUETE=@trenoma/agente .
# Cada paquete necesita un script "start" que escuche en $PORT.
# Node 22.18+ ejecuta TypeScript directo (node src/index.ts), sin compilar.

FROM node:22-alpine

RUN npm install -g pnpm@10.28.0
WORKDIR /repo

ARG PAQUETE
RUN test -n "$PAQUETE" || (echo "Falta --build-arg PAQUETE=@trenoma/<bloque>" && exit 1)

# Primero solo el lockfile: la descarga de dependencias queda en caché
# mientras no cambie pnpm-lock.yaml.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store pnpm fetch

COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "${PAQUETE}..."

# Si el paquete tiene "build" (Next.js), se compila aquí.
RUN pnpm --filter "${PAQUETE}" run --if-present build

ENV NODE_ENV=production \
    PAQUETE=${PAQUETE}

CMD ["sh", "-c", "exec pnpm --filter \"$PAQUETE\" start"]
