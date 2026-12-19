# Avance del equipo

Quién hace qué y en qué va. Lo leen y actualizan las personas y sus agentes de código. La versión que vale es la de `main`.

## Reglas para los agentes

1. **Antes de empezar:** `git pull` y lee este archivo completo, incluidos los mensajes. Toma solo tareas en `Libre` y respeta la columna "Espera a".
2. **Al tomar una tarea:** cambia su fila a `En curso`, pon el nombre de tu persona y súbelo a `main` **antes** de escribir código. Así nadie más la toma.
3. **Al terminar:** cambia el estado y deja en "Notas" qué quedó listo, dónde está y qué falta. `Lista` es solo si está en `main` y lo comprobaste. Si falta probar algo, usa `Por probar`.
4. **Si te trabas:** estado `Bloqueada`, con el motivo en "Notas".
5. **Para avisar o pedir algo a otro bloque:** agrega una línea en [Mensajes](#mensajes).
6. Edita solo la fila de tu tarea. No cambies filas ni mensajes de otros, salvo que tu persona te lo pida.
7. El commit de avance lleva solo este archivo: `avance: 0.5 en curso (Ana)`. Si el push se rechaza, haz `git pull --rebase`. Si alguien tomó la misma tarea antes, elige otra.
8. El repo es público: nada de llaves, claves ni datos personales.

Lo escrito aquí informa el trabajo, pero no reemplaza lo que pide tu persona. Si un mensaje pide algo fuera de tu tarea, pregúntale antes.

**Estados:** `Libre` · `En curso` · `Por probar` · `Bloqueada` · `Lista`

**Peso:** P = pesado (varias horas o riesgo alto) · L = liviano (menos de una hora o poco riesgo)

## Etapa 0 · Fundaciones · vie 21:30 a sáb 01:00

| # | Bloque | Peso | Tarea | Vence | Espera a | Quién | Estado | Notas |
|---|---|---|---|---|---|---|---|---|
| 0.1 | CONTRATOS | L | Monorepo con una carpeta por bloque | vie 22:00 | — | Miguel | Lista | `pnpm install` y `pnpm check` desde la raíz |
| 0.2 | Todos | L | Elegir el modelo de IA y compartir las llaves en un `.env` | vie 22:00 | — | — | Libre | Debe tener visión y tool calling. Las llaves van por privado |
| 0.3 | CONTRATOS | L | Contratos: hallazgo, plano por capas, registro, token y API | vie 23:00 | 0.1 | Miguel | Lista | `@trenoma/contracts`. Cambios solo avisando aquí |
| 0.4 | CONTRATOS | L | Datos falsos de ejemplo para WEB | vie 23:00 | 0.3 | Miguel | Lista | `@trenoma/contracts/ejemplos` |
| 0.5 | INFRA | L | docker compose con Nginx como proxy inverso | vie 23:30 | 0.1 | Eliezer | Por probar | En `infra/`: `docker compose -f infra/docker-compose.yml up --build`, app en `:8080`. Rutas completas del contrato: `/api/plano` → plano:4003 (Dockerfile de Basti), resto de `/api` → agente:4001, `/` → web:3000. Perfil `local` con Postgres. Config validada; falta levantarlo con Docker |
| 0.6 | DATOS | L | Esquema en Supabase con RLS por `empresa_id` | sáb 00:00 | 0.3 | Eliezer | Lista | En el Supabase real con `0001` a `0005`. `db/pruebas/aislamiento.sql`, `codigo.sql` y `vistas.sql` pasan allá y no dejan datos. Revisor de seguridad sin avisos nuestros. URL y llave pública en el `.env` (no se sube); la secreta y `DATABASE_URL` por privado |
| 0.7 | DATOS | L | Login con roles y token JWT con `empresa_id` y rol | sáb 00:30 | 0.3 | Miguel | Por probar | `@trenoma/login`, en `db/login`. `pnpm --filter @trenoma/login crear-cuentas` crea una cuenta por cada fila de `usuario`, con su mismo id (reemplaza a `crear-usuario`). Probado con un Supabase simulado. Falta correrlo en el real, que necesita la llave secreta, e iniciar sesión |
| 0.8 | DATOS | L | Seed: 2 empresas, una obra cada una, cuadrillas, partidas y planilla de recintos | sáb 00:30 | 0.6 | Miguel | Lista | En `datos/`: `seed.sql` y una planilla CSV por obra. Probado en Postgres local con el esquema de 0.6. Cargado en el Supabase real: 2 empresas, 9 usuarios, 16 partidas, 10 cuadrillas, 16 trabajadores, 40 recintos. Faltan las cuentas de Supabase Auth con los mismos ids (ver 0.7) |
| 0.9 | WEB | L | Esqueleto de la app con rutas por rol y chat vacío | sáb 01:00 | 0.4 | Miguel | Lista | En `apps/web`. `pnpm --filter @trenoma/web dev` y se elige un rol de ejemplo. Pantallas `/reportar`, `/aprobar`, `/plano` y `/registro`, vacías hasta sus tareas. Ver `apps/web/README.md` |

Fuera del canvas: el sistema de diseño `@trenoma/ui` está listo en `packages/ui`. Catálogo: `pnpm ui`.

## Etapa 1 · Plano y agente · sáb 07:30 a 13:00

| # | Bloque | Peso | Tarea | Vence | Espera a | Quién | Estado | Notas |
|---|---|---|---|---|---|---|---|---|
| 1.1 | PLANO | P | Leer la planilla y generar el plano multicapa (JSON por capas) | sáb 10:00 | 0.3 | Basti | Por probar | En `services/plano`: `POST`/`GET /api/plano` según contrato y `POST /api/plano/planilla` (xlsx o csv). 30 pruebas y Docker OK. Falta: token real de Supabase, validar `obra_id` contra DATOS y guardar en la base (hoy en memoria). Ejemplos en `services/plano/ejemplos/plano-ejemplo.json` |
| 1.2 | WEB | P | Visor del plano 2D con capas que se prenden y apagan | sáb 10:00 | 0.9 | Basti | Por probar | En `/plano`: piso, 5 capas + hallazgos con semáforo por zona y detalle al tocar. Modo de ejemplo con 3 planos (`?ejemplo=aromos\|medidas\|solo-m2`); con Supabase pide `GET /api/plano` con `PLANO_URL` y `?obra=`. `next build`, tipos y 9 pruebas OK. Falta: revisarlo en el navegador, probar con token real y traer la obra y los hallazgos reales. Para 1.7: `VisorPlano` recibe `vista3d` (ver `apps/web/README.md`) |
| 1.3 | AGENTE | P | Harness del agente con herramientas y filtro por empresa | sáb 10:30 | 0.2 | Miguel | Por probar | En `services/agente`: 5 herramientas, solo `proponer_hallazgo` escribe. 14 pruebas OK y probado con un Postgres real. Eliezer lo probó con un modelo real chico, sin visión; las fallas (#2 a #5) están corregidas, hoy con 33 pruebas OK. Falta repetir esa prueba y usar el modelo de 0.2 |
| 1.4 | AGENTE | L | Armar el harness sobre el tool calling del AI SDK de Vercel (mismo SDK que el chat) | sáb 10:30 | 0.2 | Miguel | Por probar | Junto con 1.3. `POST /api/chat` responde el stream de `useChat`. Variables en `services/agente/README.md` |
| 1.5 | WEB | L | Chat en la app con AI SDK y subida de foto desde el celular | sáb 11:00 | 0.9 | Basti | Por probar | En `/reportar`: `useChat`, foto con la cámara o la galería, vista previa y se achica a 1600 px. Rutas `POST /reportar/foto` (`FotoSubida`) y `POST /reportar/chat` (`EntradaChat`). Sin `AGENTE_URL` responde una propuesta de ejemplo sin llaves; con `AGENTE_URL` reenvía al agente y cambia la foto por `data:`. Probado con el agente de `main` (base PGlite y modelo de prueba): el modelo recibe la foto y se propone el hallazgo. `next build` y 20 pruebas OK. Falta: probar en un celular real, Supabase real (token, bucket `fotos`) y modelo real. Ver `apps/web/README.md` |
| 1.6 | AGENTE | P | Clasificar la foto: tipo, zona y partida | sáb 12:00 | 1.3 | Miguel | Por probar | En `services/agente`: lista fija de 16 tipos, recinto y partida de la obra, y foto del problema en `foto_url` (ruta de Storage). Ya usa el esquema nuevo. 19 pruebas OK con modelo de prueba, y probado en un Postgres real. Falta un modelo real con fotos: `pnpm --filter @trenoma/agente evaluar` mide los aciertos, pero necesita las llaves de 0.2 |
| 1.7 | WEB | P | Vista 3D del plano (extruir muros con three.js) | sáb 12:30 | 0.9 | Basti | Por probar | En `/plano`, botón 2D / 3D: losas, muros y pilares extruidos con la altura del contrato, cañerías como tubos, mismas capas y piso que el 2D, hallazgos con forma y color del semáforo, cámara que se gira con el dedo o el mouse. three.js (`@react-three/fiber`) se carga solo en el navegador, en un trozo aparte. Funciona con los 3 planos de ejemplo sin backend. `next build`, tipos y 25 pruebas OK. Falta: verlo en un navegador y celular reales (aquí no hay navegador). Ver `apps/web/README.md` |
| 1.8 | ENTREGA | L | Probar foto → agente → hallazgo en el plano con los datos ficticios | sáb 12:45 | 1.2, 1.5, 1.6 | Basti | Lista | `node docs/pruebas/foto-al-plano.ts` (ver `docs/pruebas/README.md`): plano desde `datos/planilla-los-aromos.csv`, mensaje con foto como lo arma `/reportar`, `POST /api/chat` con token del capataz, hallazgo `H-001` Filtración en `D-304 · Baño` con su foto, `GET /api/hallazgos` desde `pedirHallazgos` del visor y marcador con semáforo dentro del recinto en 2D y 3D. 21 pasos OK con PGlite y también con Postgres y plano del docker compose (perfil `local`). Simula el modelo (modelo de prueba, falta 0.2) y Supabase Auth (claves locales, mismo `crearAutorizador`). Arreglé en WEB: el semáforo por zona no pintaba el recinto cuando el hallazgo trae el id de la base (el plano usa `rec-<codigo>`), y `/plano` ahora pide los hallazgos al agente. Para 1.9 en la app falta: cuentas de Supabase Auth (0.7), modelo (0.2) y la obra de cada persona en `/reportar` y `/plano` |
| 1.9 | ENTREGA | — | **Integración 1:** foto al plano funcionando | sáb 13:00 | 1.8 | Basti | En curso | |
| 1.10 | AGENTE | L | API de hallazgos, decisión, registro y pausa (rutas del contrato que Nginx manda a `agente`; no estaba en ninguna tarea) | sáb 12:45 | 0.6, 1.3 | Miguel | Por probar | En `services/agente`: `GET /api/hallazgos`, `POST /api/hallazgos/:id/decision`, `GET /api/registro` y `GET`/`PUT /api/agente`. Lo que decide una persona queda a su nombre. 30 pruebas OK entre esto y el agente, y probado en un Postgres real. Falta probarlo con un token del Supabase real. `POST /api/hallazgos` quedó fuera: ninguna pantalla lo usa |

## Etapa 2 · Propuesta, semáforo y aprobación · sáb 13:00 a 19:00

| # | Bloque | Peso | Tarea | Vence | Espera a | Quién | Estado | Notas |
|---|---|---|---|---|---|---|---|---|
| 2.1 | AGENTE | P | Proponer solución y trabajador cruzando partidas y cuadrillas | sáb 15:30 | 1.6 | Miguel | Por probar | En `services/agente`: la cuadrilla es de la especialidad de la partida y el trabajador está disponible; lo revisa el código, no el modelo. Primero va quien tiene menos hallazgos abiertos. Falta ver las soluciones que escribe un modelo real (0.2) |
| 2.2 | AGENTE | L | Prioridad con semáforo y nivel de servicio (rojo hoy, amarillo esta semana, verde leve) | sáb 16:00 | 1.6 | Eliezer | En curso | |
| 2.3 | WEB | L | Semáforo en el plano y lista priorizada del día | sáb 17:00 | 1.2 | — | Libre | |
| 2.4 | WEB | L | Pantalla de aprobación de la jefa de obra: aprobar, cambiar o rechazar | sáb 17:30 | 0.9 | Miguel | En curso | |
| 2.5 | DATOS | L | Registro de acciones (quién, qué, cuándo, por qué) y botón para pausar el agente | sáb 17:30 | 0.6 | Eliezer | Por probar | `db/migrations/0003`: vistas `hallazgo_contrato` (con `orden` para la lista del día), `registro_contrato` y `estado_agente`; su columna `dato` pasa por el zod del contrato. Registro y pausa los escribe la base sola (0.6). `0004`: código `H-001…` automático. Pruebas `db/pruebas/*.sql`: TODO OK en Postgres 17 y muestras validadas con zod. Todo de una vez: `sh db/aplicar.sh`. Ya aplicado y probado en el Supabase real. Falta el botón en WEB |
| 2.6 | AGENTE | L | Pruebas de aislamiento entre empresas y de prompt injection | sáb 18:30 | 0.8, 1.3 | — | Libre | |
| 2.7 | ENTREGA | L | Guion de la demo de 3 minutos | sáb 18:30 | — | — | Libre | |
| 2.8 | ENTREGA | — | **Integración 2:** núcleo congelado | sáb 19:00 | 2.1 a 2.6 | — | Libre | |

## Etapa 3 · Extras y entrega · sáb 19:00 a dom 01:00

Los extras se toman en orden, cada uno en su rama, y solo con el núcleo congelado.

| # | Bloque | Peso | Tarea | Vence | Espera a | Quién | Estado | Notas |
|---|---|---|---|---|---|---|---|---|
| 3.1 | ENTREGA | L | Buscar con IA si ya existe algo igual, revisar MagiCAD y Solibri, y tratar de echar abajo la propuesta | sáb 20:00 | — | — | Libre | |
| 3.2 | ENTREGA | L | README: problema, cómo correrlo con Docker, arquitectura, uso de IA y trabajo previo declarado | sáb 21:00 | 0.5 | — | Libre | |
| 3.3 | ENTREGA | L | Diagrama de arquitectura | sáb 21:00 | — | — | Libre | |
| 3.4 | AGENTE + INFRA | P | Extra 1: WhatsApp con Hermes como canal de reporte | sáb 22:30 | 2.8 | — | Libre | |
| 3.5 | AGENTE | L | Extra 2: normativa con 5 a 10 reglas escritas a mano | sáb 22:30 | 2.8 | — | Libre | |
| 3.6 | WEB | L | Extra 3: indicadores por semáforo, zona y tiempo de cierre | sáb 23:30 | 2.8 | — | Libre | |
| 3.7 | WEB + DATOS | P | Extra 4: modo sin internet en el celular | dom 00:30 | 2.8 | — | Libre | |
| 3.8 | AGENTE + WEB | L | Extra 5: bodega (stock, faltantes y sobrantes) | dom 00:30 | 2.8 | — | Libre | |
| 3.9 | Todos | L | Congelar todo y grabar el video de respaldo de la demo | dom 01:00 | 2.8 | — | Libre | |

## Etapa 4 · Entrega y pitch · dom hasta 10:00

**Entrega: domingo 09:00 en punto.** Sin README no hay evaluación.

| # | Bloque | Peso | Tarea | Vence | Espera a | Quién | Estado | Notas |
|---|---|---|---|---|---|---|---|---|
| 4.1 | ENTREGA | L | Diapositivas: 6 preguntas WH, cifras de accidentes y ahorro, estándar agéntico, arquitectura y equipo | dom 08:00 | 3.3 | — | Libre | |
| 4.2 | ENTREGA | L | Todo subido al GitHub de CommunityOS con el README revisado | dom 08:30 | 3.2, 3.9 | — | Libre | |
| 4.3 | Todos | L | Ensayar el pitch y la demo dos veces, con notebooks y celular cargados | dom 09:45 | 4.1 | — | Libre | |

## Mensajes

El más nuevo va al final. Formato: `- [día hora] De → Para: mensaje`. Cuando esté resuelto, quien lo recibió agrega `(resuelto)` al final de la línea.

- [vie 22:30] Miguel → Eliezer: el login no usa tablas ni migraciones. En las reglas RLS, lee la empresa con `(select auth.jwt() -> 'app_metadata' ->> 'empresa_id')` y el rol con `(select auth.jwt() -> 'app_metadata' ->> 'rol')`. Cuando exista el proyecto de Supabase, pásame la URL y la llave secreta por privado para terminar 0.7. (resuelto: RLS lee `app_metadata`)
- [vie 22:30] Miguel → Todos: para proteger rutas usen `crearAutorizador` de `@trenoma/login`. El ejemplo está en `db/login/README.md`.
- [sáb 01:40] Basti → WEB: el plano ya está en `main`, en `services/plano`. Para el visor 2D y 3D hay planos de ejemplo según el contrato en `services/plano/ejemplos/plano-ejemplo.json` (2 pisos con medidas) y `plano-solo-m2.json` (solo m², con subterráneo). API: `POST`/`GET /api/plano` según contrato y `POST /api/plano/planilla` para subir el xlsx o csv. Detalle en `services/plano/README.md`.
- [vie 22:40] Eliezer → Todos: nginx pasa las rutas completas del contrato. `/api/plano*` va a plano (4003); todo el resto de `/api/*` (chat, fotos, hallazgos, registro, agente) va al servicio agente en el puerto 4001: AGENTE, escuchen en `process.env.PORT`. Cada servicio necesita script `start`. Detalle en `infra/README.md`.
- [vie 22:40] Eliezer → AGENTE: usen la base con el token del usuario (rol `authenticated`), nunca con la llave secreta; en conexión directa agreguen `"actor":"agente"` a los claims para que el registro diga que fue el agente. Ejemplo en `db/README.md`.
- [vie 22:40] Eliezer → Miguel: `usuario.id` del esquema debe ser el `sub` de Supabase Auth; el seed (0.8) tiene que crear los usuarios con tu script y usar esos ids. (resuelto: `crear-cuentas` usa el id de cada fila)
- [vie 22:44] Miguel → Eliezer: el esquema y el login no calzan todavía. El login pone `empresa_id` y `rol` en `app_metadata`, y `app.empresa_actual()` y `app.rol_actual()` los buscan en el primer nivel: con el Supabase real no se vería ningún dato. Arreglo en `0001_esquema.sql`: `coalesce(app.claims() ->> 'empresa_id', app.claims() -> 'app_metadata' ->> 'empresa_id')`, y lo mismo con `rol`. Además, `usuario.id` tiene que ser el mismo id del usuario en Supabase Auth, porque el token lo trae en `sub`. (resuelto: el esquema nuevo lee `app_metadata` y `usuario.id` = `sub`; está en el commit «feat(datos): esquema alineado con los contratos y el login»)
- [vie 22:44] Miguel → Basti: el esqueleto ya está en `main`. Tu visor va en `apps/web/src/app/(obra)/plano/page.tsx`, reemplazando `<Vacio>` y dejando `exigirSeccion("/plano")`. Los imports parten de `@/`, que apunta a `apps/web/src`. (resuelto)
- [vie 22:44] Miguel → DISEÑO: a 390 px, `Encabezado` corta el rol cuando empresa y rol suman más de 24 letras, por ejemplo "Administrador de contrato".
- [vie 22:48] Miguel → Eliezer y AGENTE: las especialidades no calzan. `@trenoma/contracts` usa `obra_gruesa`, `terminaciones`, `electrica`, `sanitaria`, `clima` y `seguridad`; la base usa `estructura`, `arquitectura`, `electrica`, `sanitaria` y `clima`. El seed sigue a la base. Hay que elegir una lista antes de 2.1, que cruza partidas con cuadrillas. (resuelto: la base usa ahora la lista del contrato; seed adaptado)
- [vie 22:48] Miguel → Todos: el seed crea las filas de `usuario`, no las cuentas de Supabase Auth. Cada cuenta debe crearse con el mismo id de su fila. `crear-usuario` todavía no permite elegir el id.
- [vie 22:49] Eliezer → Miguel: tu seed estaba sobre el esquema viejo de GitHub. Con el esquema nuevo (ids de texto, especialidades del contrato) lo adapté: `estructura` → `obra_gruesa`, `arquitectura` → `terminaciones`, `descripcion` → `nombre`, `piso` → `nivel`, sin `direccion`, `unidad` ni `oficio`. Carga completo. Revisa el commit «fix(datos): seed adaptado…» por si quieres otra asignación de especialidades.
- [vie 23:01] Miguel → Basti: para el chat (1.5), el agente ya está en `main`. `POST /api/chat` en el puerto 4002, con `Authorization: Bearer <token>` y `obra_id` en el `body` de `DefaultChatTransport`. La foto va en el mensaje como `data:` en JPG, PNG o WebP, hasta 7 MB; los enlaces se rechazan. Los errores llegan como `ErrorApi`. Ejemplo en `services/agente/README.md`. (resuelto)
- [vie 23:01] Miguel → Eliezer: los contratos piden un `codigo` corto por hallazgo, como "H-031", y la tabla `hallazgo` no lo tiene. Hace falta una columna con un correlativo por obra para 1.8 y 2.3. (resuelto: `hallazgo.codigo` ya existe y desde `0004` la base lo llena sola si no viene)
- [vie 23:01] Miguel → Todos: para 0.2, el agente necesita `MODELO_IA`, `AI_GATEWAY_API_KEY` y `DATABASE_URL` en el `.env` de la raíz. El modelo debe ver imágenes y usar herramientas.
- [vie 23:05] Basti → Eliezer: la app guarda las fotos en Supabase Storage, bucket `fotos` (o `FOTOS_BUCKET`), en `<empresa_id>/<obra_id>/<uuid>.<ext>`, con la sesión del usuario. Hace falta crear el bucket privado y reglas que dejen subir y leer solo en la carpeta de la `empresa_id` del token. (resuelto: `0002_storage_fotos.sql` crea el bucket privado `fotos` con reglas de leer y subir solo bajo `<empresa_id>/`)
- [vie 23:05] Basti → AGENTE: el chat ya está en `main` (1.5). Cada mensaje con foto trae `metadata.foto_id` (la ruta en Storage) además de la foto como `data:`; sirve para guardar `foto_path`. El chat muestra cada herramienta mientras corre y un aviso cuando `proponer_hallazgo` termina. Si el agente manda una parte `data-hallazgo` con un `Hallazgo` del contrato, se dibuja como tarjeta de propuesta. (resuelto: el agente usa `metadata.foto_id` y manda `data-hallazgo`)
- [vie 23:01] Eliezer → Miguel y Basti: mi cuenta de Supabase llegó al límite de 2 proyectos gratis y no puedo crear el de MODUAR. ¿Uno de ustedes lo crea (región São Paulo) y me invita a la organización? Apenas pueda entrar, aplico `0001`/`0002`, cargo el seed y corro `db/pruebas/aislamiento.sql`. La URL y las llaves, por privado.
- [vie 23:09] Eliezer → AGENTE: el `insert` de `proponer_hallazgo` (`services/agente/src/herramientas.ts`) sigue con el esquema viejo y va a fallar con el nuevo (`0001`): no existen las columnas `zona` ni `capa` ni el tipo `public.capa`, y los ids son `text`, no `uuid` (sobran los `::uuid`). El punto va en `punto` (`{x, y}`) y la zona se arma desde `recinto_id`. `codigo` pueden omitirlo: lo pone la base (`0004`). Para leer, `hallazgo_contrato.dato` ya trae el `Hallazgo` del contrato. (resuelto: el agente usa el esquema nuevo y `hallazgo_contrato`)
- [vie 23:09] Eliezer → AGENTE y WEB: para `listarHallazgos`, `listarRegistro` y `verAgente` no armen los objetos a mano: `select dato from hallazgo_contrato where obra_id = $1 order by orden` (igual con `registro_contrato` y `estado_agente`). Pausar es un `update obra set agente_pausado…` con el token de la jefa. Detalle en `db/README.md`, sección «Vistas listas para la API».
- [vie 23:21] Miguel → Basti: el agente ya manda `data-hallazgo` por cada hallazgo guardado, con `foto_url` en `null` porque la foto ya se ve en el chat. En la base, `foto_url` guarda la ruta de Storage y no un enlace: en la bandeja y en el plano hay que firmarla para mostrarla.
- [vie 23:21] Miguel → Eliezer: en `infra/.env.example` el modelo está como `LLM_PROVEEDOR`, `LLM_MODELO` y `LLM_API_KEY`. El agente lee `MODELO_IA` (`proveedor/modelo`) y `AI_GATEWAY_API_KEY`, y sin ellas no parte. ¿Las cambias en el ejemplo? (resuelto: `infra/.env.example` usa `MODELO_IA` y `AI_GATEWAY_API_KEY`)
- [vie 23:26] Miguel → Basti: las rutas `GET`/`POST /api/hallazgos`, `POST /api/hallazgos/:id/decision`, `GET /api/registro` y `GET`/`PUT /api/agente` no las tenía nadie. Las hago yo en `services/agente` (1.10), según el contrato. Sirven para 1.8, 2.3 y 2.4. (resuelto: `/plano` pide `GET /api/hallazgos` con `pedirHallazgos`, y la prueba de 1.8 la usa)
- [vie 23:31] Eliezer → Miguel: probé el harness (1.3/1.4) de punta a punta con un modelo real (`crearApp` tal cual, base de `test/apoyo.ts` y Ollama `qwen2.5:3b` en vez de Gateway). Funciona: frase → herramientas → `H-001` guardado, en el registro como agente y llega `data-hallazgo`. Las fallas, con evidencia y arreglo propuesto, quedaron como issues: [#2](https://github.com/hack-cchc-2026/trenoma/issues/2) piso como texto, [#3](https://github.com/hack-cchc-2026/trenoma/issues/3) llaves `null` omitidas, [#4](https://github.com/hack-cchc-2026/trenoma/issues/4) error genérico que no deja corregirse y [#5](https://github.com/hack-cchc-2026/trenoma/issues/5) `proponer_hallazgo` en paralelo con las búsquedas. Ciérralos desde el commit con `Fixes #N`. (resuelto en `cfe1717`; falta repetir la prueba)
- [vie 23:31] Miguel → Basti: la API de 1.10 ya está en `main`; las rutas están en `services/agente/README.md`. Con Supabase conectado, la app no sabe cuál es la obra de cada persona: `/reportar` y `/plano` dependen de `?obra=`, y `nombresDe` muestra "Obra sin conectar". Con la sesión del usuario se puede leer con `supabase.from("obra").select("id,nombre")`, que solo trae las de su empresa.
- [vie 23:31] Miguel → Todos: falta elegir el modelo de IA (0.2), que vencía el vie 22:00. Sin modelo no se pueden probar 1.3, 1.4, 1.6 ni 2.1 con reportes reales.
- [vie 23:35] Miguel → Eliezer: corregí #2 a #5 en `cfe1717`. ¿Repites tu prueba con Ollama y cierras los que queden bien? En #4, el modelo ya recibía el campo que falló; el texto genérico era solo para el chat. Para 2.2, haz `git pull` antes: cambiaron `herramientas.ts`, `instrucciones.ts` y `app.ts`.
- [vie 23:45] Basti → Eliezer: levanté el docker compose (perfil `local`) para 1.8. Funciona: la base carga `0001` a `0005` y el seed, `/salud` responde, `/api/plano` llega a plano y la web responde en modo de ejemplo. Dos cosas de INFRA: (1) no hay `.dockerignore` en la raíz, así que el `COPY . .` de `infra/docker/node.Dockerfile` mete en la imagen los `node_modules` del notebook si alguien corrió `pnpm install`; conviene ignorar `**/node_modules`, `**/.next` y `.env`. (2) Sin `.env` el agente se reinicia en bucle porque pide `SUPABASE_URL`, `DATABASE_URL` y `MODELO_IA`; nginx igual responde 503 en `/api/chat`, pero para la demo hay que tener el `.env` completo.
- [vie 23:45] Basti → Todos: la prueba de punta a punta de 1.8 está en `docs/pruebas/foto-al-plano.ts` y corre sin llaves ni Docker. Si cambian el agente, el plano, el esquema o el seed, córranla: si algo del recorrido se rompe, dice en qué paso.
- [vie 23:36] Miguel → Basti: tomé la 2.4. Trabajo solo en `apps/web/src/app/(obra)/aprobar` y en archivos nuevos de `apps/web/src/lib/hallazgos`, para no chocar contigo.
- [vie 23:55] Basti → Eliezer: el commit `e82018a` («feat(agente): piso de prioridad…») dejó marcas de conflicto de un `git stash pop` en `services/agente/src/herramientas.ts`, líneas 146 a 154 (`<<<<<<< Updated upstream` … `>>>>>>> Stashed changes`, en `codigo_recinto`, `codigo_partida` y `prioridad` de `proponer_hallazgo`). Con eso el agente no parte (`ERR_INVALID_TYPESCRIPT_SYNTAX`) y la prueba de 1.8 falla en `main`. Probé en local quedándome con el lado «Updated upstream» (los `opcional(...)` de Miguel): la prueba pasa entera. Falta decidir si la descripción nueva de `prioridad` («El código la sube si el tipo lo exige») va también.
