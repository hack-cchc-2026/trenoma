# INFRA · infra

docker compose con Nginx como proxy inverso. Todo entra por un solo puerto (8080).

## Correrlo

Desde la raíz del repo:

```sh
cp infra/.env.example .env                       # una vez; recién copiado queda en modo de ejemplo
docker compose --env-file .env -f infra/docker-compose.yml up --build
```

- `--env-file .env` hace que `PUERTO_PUBLICO`, `POSTGRES_PASSWORD` y `DATOS_DEMO` del `.env` de la raíz se apliquen.
  Sin él, Compose las busca en `infra/.env` y usa los valores por defecto (puerto 8080, base local sin la obra en
  marcha). Las demás variables llegan igual a los contenedores por `env_file`.
- App: <http://localhost:8080> · Salud de nginx: <http://localhost:8080/salud> · `docker compose ... ps` muestra la
  salud de web, agente y plano.
- **Sin llaves:** el `.env.example` trae `MODO_EJEMPLO=1` y Supabase vacío: se entra eligiendo un
  rol, con datos ficticios. El agente se reinicia en bucle sin sus llaves (sale `unhealthy`); en este modo la app no lo usa.
- Con Postgres local en vez de la base de Supabase, para probar el esquema y RLS:
  `docker compose --env-file .env -f infra/docker-compose.yml --profile local up --build`.
  **No sirve sin internet:** el login sigue en Supabase Auth, y agente y plano validan los tokens contra
  `SUPABASE_URL`, así que hace falta un Supabase con cuentas cuyos ids calcen con `usuario` de la base local.
  Sin internet, usar el modo de ejemplo.
  Queda en `localhost:54322` (usuario `postgres`, clave `moduar-local`).
  Para cargar de nuevo el esquema: `... --profile local down -v` y volver a levantar.
- **Para la demo el `.env` tiene que estar completo.** El agente no parte sin `SUPABASE_URL` y
  `DATABASE_URL`: se reinicia en bucle y nginx devuelve 503 en `/api/chat`. El modelo de IA no va en
  el `.env`: hasta que la jefa de obra elija uno en Ajustes, el chat responde "Falta elegir el
  modelo de IA". Revisa con
  `docker compose --env-file .env -f infra/docker-compose.yml logs agente`.
- Lo que la jefa de obra elige en Ajustes queda en el volumen `agente-datos`
  (`IA_CONFIG_ARCHIVO=/datos-agente/ia.json`). `down -v` lo borra y cada empresa tiene que
  elegirlo de nuevo.

## En un servidor con Coolify

`infra/coolify.yml` levanta nginx, web, agente, plano y el puente de WhatsApp sin publicar puertos: el dominio y el HTTPS los pone Coolify.

1. Aplicación nueva desde el repo, tipo Docker Compose, con `/infra/coolify.yml`.
2. Variables en Coolify: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `DATABASE_URL` (en Supabase: Connect, Session
   pooler). El modelo de IA no va en Coolify: cada empresa lo elige en Ajustes.
3. Dominio en el servicio `nginx`, puerto 80.

- Coolify entrega todas las variables a todos los servicios. El archivo tapa en cada uno las que no le tocan, así la
  clave de la base llega solo al agente. Una variable secreta nueva hay que taparla también ahí.
- **WhatsApp** queda en espera hasta que estén `SUPABASE_SECRET_KEY` y `WHATSAPP_URL=http://whatsapp:4004` en Coolify.
  Después de desplegar, cada empresa vincula su número con un QR en Ajustes. Las sesiones y los números
  quedan en el volumen `whatsapp-datos`. Pasos completos en `services/whatsapp/README.md`.
- **Encargos por WhatsApp (3.28):** crea `AGENTE_INTERNO_SECRETO` en Coolify con un texto largo al azar (por ejemplo
  `openssl rand -hex 32`). Lo usan solo el agente y el puente para hablarse. Antes de desplegar, aplica `db/migrations/0010_agente_vivo.sql`.
- `IA_SITIOS_PERMITIDOS` limita a qué servicios de IA puede llamar el agente: OpenAI, Groq, OpenRouter, DeepSeek, Gemini (`generativelanguage.googleapis.com`) y Xiaomi MiMo (`api.xiaomimimo.com`). Para cambiar la lista, define la variable en Coolify (dominios separados por comas) y vuelve a desplegar.

## Rutas

Las rutas pasan **completas**, tal como están en `packages/contracts` (`API.*.ruta`):

| Ruta pública | Servicio | Puerto interno |
|---|---|---|
| `/api/plano`, `/api/plano/*` | plano (`@trenoma/plano`, su propio `services/plano/Dockerfile`) | 4003 |
| `/api/*` (chat, fotos, hallazgos, registro, agente) | agente (`@trenoma/agente`) | 4001 |
| `/` | web (`@trenoma/web`) | 3000 |
| `/salud` | nginx | |

Entre servicios se usan las URLs internas (`AGENTE_URL=http://agente:4001`,
`PLANO_URL=http://plano:4003`); el navegador usa siempre `/api/...`.

El agente no tiene buffer en nginx (streaming del AI SDK) y aguanta 5 minutos por
respuesta. Nginx acepta cuerpos de hasta 20 MB (fotos de hasta 7 MB en el agente, planos CAD de hasta 15 MB en
plano, con holgura para el multipart) y hasta 105 MB en `/api/plano` (modelos IFC de hasta 100 MB). Cada servicio
pone su propio tope y responde el error en español; si nginx corta antes, responde un 413 en JSON con el mismo formato.

## Lo que cada bloque necesita para entrar al compose

1. Un script `start` en su `package.json` que escuche en `process.env.PORT`
   y en `0.0.0.0`. Los servicios en TypeScript pueden usar `"start": "node src/index.ts"`
   (Node 22.18+ corre TypeScript directo).
2. WEB además: `"build": "next build"` y `"start": "next start"`.
3. Ideal: responder `GET /salud` con 200.
4. Dependencias en su propio `package.json` (la imagen instala solo el paquete y lo
   que importa del workspace).

Si un servicio todavía no existe o se cae, nginx igual arranca y esa ruta responde
`503 {"error":"servicio_no_disponible"}`.

## Archivos

- `docker-compose.yml`: nginx, web, agente, plano y `db` (perfil `local`).
- `coolify.yml` y `nginx/Dockerfile`: lo mismo para un servidor con Coolify.
- `nginx/nginx.conf`: proxy inverso.
- `docker/node.Dockerfile`: imagen para web y agente (`--build-arg PAQUETE`). Un bloque con
  Dockerfile propio (como plano) usa el suyo.
- `db/init.sh`: carga en el Postgres local `db/local/*.sql`, `db/migrations/*.sql` y
  `datos/*.sql` (primero `seed.sql`), en ese orden. Con `DATOS_DEMO=1` carga también `datos/demo/*.sql`.
- `.env.example`: variables que usan los servicios.
- `docker/node.Dockerfile.dockerignore`: lo que no entra a la imagen (BuildKit lo usa por ir junto
  al Dockerfile). `.dockerignore` en la raíz es el respaldo para Docker sin BuildKit: así nunca
  entran los `node_modules` del notebook ni el `.env`.
