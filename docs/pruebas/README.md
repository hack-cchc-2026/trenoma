# Pruebas de punta a punta

> Para la lista completa de pruebas antes de la demo (automáticas, modelo de IA, sitio real, WhatsApp, planos, empresas y ensayo), ver [`guia-general.md`](guia-general.md).

Para probar a mano, con frases y resultados esperados: [`guia-pruebas.md`](guia-pruebas.md).

## Ensayo de la demo (flujo-demo.ts)

`flujo-demo.ts` recorre la demo de [`demo-final.md`](../demo-final.md) con la base limpia (`datos/demo/demo-limpia.sql`): el capataz reporta la esquina del tabique saltada (Terminación dañada, verde, autonomía «Pregunta todo»), el agente de fondo elige a P. Salas y le pide el visto bueno a la jefa, la jefa aprueba con `OK H-003`, P. Salas termina con foto, la jefa cierra, y el registro y el aislamiento quedan revisados. Simula solo el modelo de IA y WhatsApp.

```sh
node docs/pruebas/flujo-demo.ts
```

## Casa real de 2 pisos (tarea 3.14)

`casa-dos-pisos.ts` prueba el agente completo con una casa de verdad: el modelo IFC "AC20-FZK-Haus" del KIT (Instituto de Tecnología de Karlsruhe), una casa abierta de referencia con planta baja y galería en el segundo piso. Sus 7 recintos (`IfcSpace`) se pasaron a `datos/planilla-casa-fzk.csv` con `ifc-a-planilla.py`. Los códigos y nombres se tradujeron a mano: Küche → C1-COC Cocina, Wohnen → C1-EST Estar, Flur → C1-PAS Pasillo, Buero → C1-OFI Oficina, Bad → C1-BAN Baño, Schlafzimmer → C1-DOR Dormitorio y Galerie → C2-GAL Galería.

1. **DATOS:** base PGlite con migraciones, seed y `datos/casa-fzk.sql` (obra Casa FZK de Andes Sur). Biobío Norte no ve sus recintos.
2. **PLANO:** la jefa sube la planilla y el plano sale con los pisos 1 y 2, con los mismos recintos que la base.
3. **AGENTE:** el capataz manda dos reportes por el chat:
   - con foto: «sale agua bajo el lavamanos del baño del primer piso» → Filtración en C1-BAN, partida sanitaria y un trabajador de la cuadrilla sanitaria;
   - solo texto: «cable pelado en la galería del segundo piso» → Cable expuesto en C2-GAL, eléctrica, rojo.
4. **Decisión:** el capataz no puede aprobar (403). La jefa aprueba el cable y sube la filtración a rojo (queda `modificado`).
5. **WEB:** cada hallazgo cae dentro de su recinto en su piso y no en el otro, con su semáforo en 2D y 3D.

```sh
node docs/pruebas/casa-dos-pisos.ts
```

Para regenerar la planilla desde el IFC (el archivo `.ifc` no se sube al repo; se descarga de la página de modelos IFC del KIT):

```sh
uvx --with ifcopenshell python -I docs/pruebas/ifc-a-planilla.py AC20-FZK-Haus.ifc planilla.csv
```

Para usar la casa en el Supabase o el docker compose: `psql "$DATABASE_URL" -f datos/casa-fzk.sql` y subir `datos/planilla-casa-fzk.csv` en el plano de la obra Casa FZK. El agente real (con llaves) se puede probar ahí con las mismas frases.

## Foto → agente → hallazgo en el plano (tarea 1.8)

`foto-al-plano.ts` hace el recorrido completo con los datos ficticios y el código real de cada bloque:

1. **PLANO:** genera el plano de Edificio Los Aromos desde `datos/planilla-los-aromos.csv` (`POST /api/plano/planilla`) y revisa que tenga los mismos recintos que la base.
2. **WEB:** arma el mensaje como lo manda `/reportar` (foto `foto-filtracion-d204.jpg` + frase + `metadata.foto_id`) y cambia la foto por `data:` con `fotosParaAgente`.
3. **AGENTE:** `POST /api/chat` con el token del capataz Pedro Soto. El agente busca recinto, partida y cuadrilla con sus herramientas y guarda el hallazgo con `proponer_hallazgo`. Llega la parte `data-hallazgo`.
4. **DATOS + AGENTE:** el hallazgo queda en la base con la ruta de la foto y a nombre del capataz. `pedirHallazgos` (lo que usa `/plano`) lo trae desde `GET /api/hallazgos` del agente; la otra empresa no ve la obra.
5. **WEB:** `hallazgosDelNivel`, `semaforoPorRecinto` y `escenaDelNivel` lo ubican en el piso 2, dentro de `D-204 · Baño`, con su semáforo en 2D y 3D.

### Correrla

Desde la raíz, después de `pnpm install`:

```sh
node docs/pruebas/foto-al-plano.ts
```

Usa una base en memoria (PGlite) con `db/migrations` y `datos/seed.sql`. No necesita Docker, llaves ni internet. Termina con `Listo: la foto llegó al plano como H-001 en D-204 · Baño.` o dice qué paso falló, y sale con código 1.

Con la base y el plano del docker compose (perfil `local`):

```sh
docker compose --env-file .env -f infra/docker-compose.yml --profile local up -d --build db plano nginx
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
