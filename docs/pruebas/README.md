# Pruebas de punta a punta

## Foto → agente → hallazgo en el plano (tarea 1.8)

`foto-al-plano.ts` hace el recorrido completo con los datos ficticios y el código real de cada bloque:

1. **PLANO:** genera el plano de Edificio Los Aromos desde `datos/planilla-los-aromos.csv` (`POST /api/plano/planilla`) y revisa que tenga los mismos recintos que la base.
2. **WEB:** arma el mensaje como lo manda `/reportar` (foto `foto-filtracion-d304.jpg` + frase + `metadata.foto_id`) y cambia la foto por `data:` con `fotosParaAgente`.
3. **AGENTE:** `POST /api/chat` con el token del capataz Pedro Soto. El agente busca recinto, partida y cuadrilla con sus herramientas y guarda el hallazgo con `proponer_hallazgo`. Llega la parte `data-hallazgo`.
4. **DATOS + AGENTE:** el hallazgo queda en la base con la ruta de la foto y a nombre del capataz. `pedirHallazgos` (lo que usa `/plano`) lo trae desde `GET /api/hallazgos` del agente; la otra empresa no ve la obra.
5. **WEB:** `hallazgosDelNivel`, `semaforoPorRecinto` y `escenaDelNivel` lo ubican en el piso 3, dentro de `D-304 · Baño`, con su semáforo en 2D y 3D.

### Correrla

Desde la raíz, después de `pnpm install`:

```sh
node docs/pruebas/foto-al-plano.ts
```

Usa una base en memoria (PGlite) con `db/migrations` y `datos/seed.sql`. No necesita Docker, llaves ni internet. Termina con `Listo: la foto llegó al plano como H-001 en D-304 · Baño.` o dice qué paso falló, y sale con código 1.

Con la base y el plano del docker compose (perfil `local`):

```sh
docker compose -f infra/docker-compose.yml --profile local up -d --build db plano nginx
DATABASE_URL=postgresql://postgres:moduar-local@127.0.0.1:54322/moduar \
PLANO_URL=http://localhost:8080 \
PLANO_SUPABASE_URL=http://host.docker.internal:54399 \
PUERTO_AUTH_PRUEBA=54399 \
node docs/pruebas/foto-al-plano.ts
```

Para esto el contenedor del plano necesita `SUPABASE_URL=http://host.docker.internal:54399` y `extra_hosts: ["host.docker.internal:host-gateway"]` (con un archivo `-f` extra, sin tocar el compose). Cada corrida suma un hallazgo en esa base. Con `PLANO_YA_CARGADO=1` no sube la planilla y usa el plano que el servicio cargó al partir.

### Qué se simula

- **Modelo de IA:** un modelo de prueba que revisa que le llegó la foto, llama a las herramientas y propone con lo que ellas devuelven. Mide que el recorrido funcione, no qué tan bien clasifica: eso es `pnpm --filter @trenoma/agente evaluar` con las llaves de 0.2.
- **Supabase Auth:** la prueba firma los tokens con una clave local y la publica como JWKS. Plano y agente los validan con el mismo `crearAutorizador` de `@trenoma/login`.
- **La pantalla:** se usan las funciones del visor y del chat, sin navegador.
