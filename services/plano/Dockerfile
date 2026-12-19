# Servicio de plano de MODUAR. Se construye desde la raíz del monorepo:
#   docker build -f services/plano/Dockerfile -t trenoma-plano .
#   docker run -p 4003:4003 -e SUPABASE_URL=https://<proyecto>.supabase.co trenoma-plano
FROM node:22-alpine
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contracts/package.json packages/contracts/
COPY db/login/package.json db/login/
COPY services/plano/package.json services/plano/
RUN pnpm install --frozen-lockfile --prod --filter @trenoma/plano...
COPY packages/contracts/src packages/contracts/src
COPY db/login/src db/login/src
COPY services/plano/src services/plano/src
# Planillas de las obras ficticias: el servicio carga sus planos al partir (src/semilla.ts).
COPY datos/*.csv datos/
# Carpeta para los planos CAD (CAD_DIRECTORIO). Un volumen nuevo montado aquí copia este dueño: sin esto
# queda de root y el usuario node no puede guardar.
RUN mkdir -p /datos-plano/cad && chown -R node:node /datos-plano
WORKDIR /repo/services/plano
ENV NODE_ENV=production PORT=4003
USER node
EXPOSE 4003
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:4003/salud || exit 1
# Node 22.18+ corre TypeScript directo (como el resto del monorepo).
CMD ["node", "src/servidor.ts"]
