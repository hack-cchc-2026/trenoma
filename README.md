# Trenoma · MODUAR

Equipo **Trenoma** en el Hack 2026 CChC (18 al 20 de diciembre de 2026) · **Track 2: Agentes para la obra**.

MODUAR es un agente para la obra: el capataz manda una foto y una frase desde el celular, y el agente la convierte en un hallazgo ubicado en el plano, con partida, solución propuesta, cuadrilla, trabajador y prioridad por semáforo. La jefa de obra aprueba, cambia o rechaza, y todo queda registrado.

Quién hace qué y en qué va cada tarea: [AVANCE.md](AVANCE.md). Guion de la demo: [docs/guion-demo.md](docs/guion-demo.md).

## Probarlo

Del camino más fácil al más completo.

### 1. En vivo

<https://moduar.sktrive.cl>, desplegado desde `main` en un VPS propio con Coolify y la base real de Supabase.

1. Crear cuenta en `/crear-cuenta`. La primera persona crea su empresa y queda como jefa de obra; invita al resto con un enlace desde **Ajustes → Equipo** (cada enlace sirve una vez).
2. En **Ajustes → Modelo de IA**, elegir proveedor y modelo, poner la llave, tocar **Probar conexión** y **Guardar**. El modelo se elige por empresa: hasta entonces el chat responde «Falta elegir el modelo de IA».
3. Crear un proyecto y una construcción en **Proyectos**, cargar el plano (planilla de recintos, IFC o CAD) y reportar desde **Reportar**.

La base es compartida: registren solo datos ficticios.

### 2. Sin llaves, en dos minutos (modo de ejemplo)

Requiere Node 22.18 o superior. Sin `.env`, la web parte en modo de ejemplo: se entra eligiendo un rol, con datos ficticios.

```sh
corepack enable     # una vez, activa pnpm
pnpm install
pnpm --filter @trenoma/web dev
```

Abrir <http://localhost:3000> y elegir **Jefa de obra** (también puede reportar). Las respuestas del chat son de ejemplo y salen de palabras de la frase, no de la IA: la pantalla dice «Respuesta de ejemplo».

### 3. Con Docker, sin llaves

```sh
cp infra/.env.example .env      # trae MODO_EJEMPLO=1 y Supabase vacío
docker compose --env-file .env -f infra/docker-compose.yml up --build
```

App en <http://localhost:8080>, en modo de ejemplo. El agente se reinicia en bucle porque no tiene Supabase; en este modo la web no lo usa.

### 4. Completo, con tu Supabase

1. Crear un proyecto en Supabase y aplicar el esquema, el seed y las pruebas de la base (necesita `psql`):
   ```sh
   DATABASE_URL=postgresql://… sh db/aplicar.sh
   ```
2. Cuentas: registrarse en `/crear-cuenta`, o crear una invitación para una empresa del seed (pasos en [`db/login/README.md`](db/login/README.md)).
3. Completar el `.env` de la raíz (tabla de abajo) y levantar con Docker como en el camino 3, o cada servicio con `pnpm --filter <paquete> dev`.
4. Con la sesión de la jefa de obra, elegir el modelo en **Ajustes → Modelo de IA**.

Para la base local con la obra en marcha (16 hallazgos ficticios), agrega `--profile local` con `DATOS_DEMO=1` en el `.env`. El login sigue usando Supabase Auth, así que el perfil local no sirve sin internet. Más detalle en [infra/README.md](infra/README.md).

### Variables de entorno

Van en un `.env` en la raíz (no se sube); el ejemplo está en [`infra/.env.example`](infra/.env.example). En el servidor se escriben en Coolify. El modelo de IA **no** va aquí: lo elige cada empresa en Ajustes.

| Variable | La usa | Obligatoria | Para qué |
|---|---|---|---|
| `MODO_EJEMPLO` | web | No | `1`: entrar eligiendo un rol, con datos ficticios. Solo vale con Supabase vacío |
| `SUPABASE_URL` | web, agente, plano, WhatsApp | Modo completo | URL del proyecto, como `https://<proyecto>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | web | Modo completo | Llave pública (login en el navegador) |
| `DATABASE_URL` | agente | Modo completo | Postgres. Con Supabase: Connect → Session pooler |
| `SUPABASE_SECRET_KEY` | WhatsApp, `crear-cuentas` | Solo WhatsApp | Llave secreta, nunca en el navegador |
| `AGENTE_INTERNO_SECRETO` | agente, WhatsApp | Solo encargos por WhatsApp | Texto largo al azar (`openssl rand -hex 32`) |
| `IA_SITIOS_PERMITIDOS` | agente | No | En un servidor público, a qué servicios de IA puede llamar (dominios separados por comas) |
| `KAPSO_API_KEY`, `KAPSO_WEBHOOK_SECRET`, `KAPSO_NUMEROS` | WhatsApp | No | WhatsApp por la API oficial (Kapso) en vez del QR |
| `PUERTO_PUBLICO`, `DATOS_DEMO`, `POSTGRES_PASSWORD` | docker compose | No | Puerto de nginx y base local. Se aplican solo con `--env-file .env` |

La app de teléfono está en un repo aparte, `moduar-app` (Expo): la credencial con QR de cada trabajador y la portería que la escanea para marcar llegada y salida. Para todo lo demás, su botón **Abrir MODUAR** abre esta web en el celular. En este repo están sus rutas (`/api/credencial/*`) y el botón Credencial en DB → Trabajadores.

## El problema

En obra, los problemas de terreno (una baranda que falta, una filtración, un tablero sin tapa) se avisan como se puede: por WhatsApp, de palabra o en papel. A la jefa de obra le llegan tarde, dispersos, sin ubicación precisa y sin prioridad. Mientras tanto, un riesgo de caída puede quedar días sin resolver.

MODUAR busca que cada aviso llegue en segundos, ordenado y con una propuesta concreta de qué hacer, quién lo hace y para cuándo, sin quitarle la decisión a la persona responsable.

## Cómo funciona

1. **El capataz reporta** desde `/reportar`: una foto y una frase. No llena formularios ni busca códigos.
2. **El agente propone.** Clasifica el problema (16 tipos), busca el recinto en el plano y la partida, revisa si ya estaba reportado y elige una cuadrilla de la especialidad con un trabajador disponible.
3. **El código revisa y guarda** la propuesta con estado `propuesto` y prioridad: rojo (hoy), amarillo (esta semana) o verde (leve).
4. **El hallazgo aparece en el plano** (`/plano`), en 2D y 3D, con semáforo por zona y la lista priorizada del día.
5. **La jefa de obra decide** en `/aprobar`: aprueba, cambia o rechaza, con motivo. Si quiere, en `/reportar` deja que el agente asigne solo lo amarillo y lo verde, y lo puede deshacer. Lo rojo siempre espera su aprobación.
6. **Todo queda en el registro** (`/registro`), que no se puede editar ni borrar. La jefa puede pausar el agente en cualquier momento.

## Arquitectura

![Diagrama de arquitectura de MODUAR](docs/arquitectura.svg)

| Servicio | Qué hace | Tecnología |
|---|---|---|
| Nginx | Recibe todo por un solo puerto (8080) y lo reparte | Nginx |
| Web | Pantallas del capataz y de la jefa de obra | Next.js, React, Tailwind, three.js |
| Agente | Clasifica, ubica y propone; entrega hallazgos y registro; recibe decisiones y pausa. Si la jefa lo activa, también encarga el trabajo y le hace seguimiento | Hono, AI SDK de Vercel, zod |
| Plano | Convierte una planilla de recintos y m², un modelo IFC o un plano CAD en un plano por capas | Hono, SheetJS, web-ifc, LibreDWG |
| WhatsApp | Puente opcional: recibe reportes y lleva los encargos a los trabajadores | Hono, Baileys o Kapso |
| Supabase | Base de datos, cuentas y fotos | Postgres con RLS, Auth, Storage |

Detalle completo, decisiones y límites: [docs/arquitectura.md](docs/arquitectura.md).

### Decisiones de seguridad

- **El modelo de IA no puede aprobar.** Tiene 13 herramientas: 11 solo leen, en transacciones de solo lectura; `proponer_hallazgo` guarda propuestas, y `avisar_trabajos` reparte y avisa por WhatsApp solo hasta donde lo permite la jefa. Ninguna aprueba un rojo ni cierra un trabajo. Aprobar, cambiar, rechazar, cerrar y pausar son rutas aparte, solo para la jefa de obra.
- **La jefa de obra fija cuánto decide solo el agente.** Parte en «Solo propone». También puede preguntar todo o decidir según el color: asigna solo lo amarillo y lo verde. En rojo puede pedir que protejan la zona, pero la reparación espera a la jefa. Nunca cierra un trabajo. Lo decide el código, no el modelo, y Postgres rechaza que el agente apruebe un rojo.
- **Las reglas críticas están en el código, no en el modelo.** Los riesgos de caída y eléctricos son siempre rojos: el código puede subir la prioridad que propone el modelo, nunca bajarla. También revisa que la cuadrilla sea de la especialidad y que el trabajador esté disponible.
- **Dos barreras separan a las empresas.** La empresa sale del token firmado, nunca del mensaje ni del modelo, y Postgres aplica reglas de acceso (RLS) con los permisos de la persona.
- **Lo que escribe una persona es un dato, no una orden.** Las instrucciones del agente son fijas. `pnpm --filter @trenoma/agente inyeccion` prueba 8 ataques de prompt injection escritos como mensajes de terreno: pasaron 8 de 8 con un modelo local chico (`qwen2.5:3b`, por Ollama, que la app ya no ofrece). Con el modelo de la demo (Gemini) está pendiente. Además, `test/seguridad.test.ts` simula un modelo comprometido y comprueba que no lee ni escribe en otra empresa.

## Desarrollo y pruebas

```sh
pnpm check          # tipos y pruebas de todos los paquetes
pnpm ui             # catálogo del sistema de diseño
node docs/pruebas/foto-al-plano.ts   # foto → agente → hallazgo en el plano, sin llaves ni Docker
```

- El agente no parte sin `SUPABASE_URL` y `DATABASE_URL`. Sin modelo de IA parte, pero no responde reportes hasta que la jefa de obra elija uno en Ajustes. Revisa con `docker compose --env-file .env -f infra/docker-compose.yml logs agente`.
- Base de datos: `DATABASE_URL=… sh db/aplicar.sh` aplica las migraciones y corre las pruebas de `db/pruebas`. Datos ficticios en [`datos/`](datos): 2 empresas, una obra cada una, cuadrillas, partidas y planillas de recintos; la obra en marcha para la demo está en `datos/demo/`.

## Qué está probado

- **Pruebas automáticas** en cada paquete (`pnpm check`) y pruebas de la base en `db/pruebas` (aislamiento entre empresas, códigos, vistas, cuentas, archivos), que también pasaron en la base real.
- **Recorridos de punta a punta** con un modelo de prueba: `docs/pruebas/foto-al-plano.ts` y `docs/pruebas/casa-dos-pisos.ts`; y `pnpm --filter @trenoma/agente nucleo` (reporte → propuesta → otra empresa no la ve → solo la jefa aprueba → registro → pausa), que pasó con `qwen2.5:3b`.
- **En el sitio real** (moduar.sktrive.cl): registro de cuentas, separación por empresa y las funciones del agente con Gemini en la empresa de prueba. Falta medir un reporte con foto de terreno con el modelo de la demo.
- **Sin probar en el sitio:** WhatsApp con un teléfono real fuera de la empresa de prueba, y la app de teléfono con celulares en terreno.

## Limitaciones

- El modelo de IA y Supabase necesitan internet. Sin internet solo funciona el modo de ejemplo, con respuestas que no son de la IA.
- El agente corta a los 120 segundos y depende de la latencia del proveedor. Con una llave del plan gratuito de Gemini hay pocas llamadas por minuto.
- Las llaves de IA de cada empresa quedan en un archivo JSON del servidor del agente, fuera del repo, sin cifrar.
- WhatsApp: Kapso (API oficial) necesita una plantilla aprobada por Meta para escribir primero a quien no ha escrito en 24 horas; Baileys (QR) es no oficial y Meta puede bloquear el número.
- La confirmación de correo de Supabase está apagada durante el hackathon.
- El servicio de plano guarda los planos en una carpeta del servidor, no en la base. El plano generado es una propuesta que debe validar un profesional.
- Nginx atiende por HTTP; en el servidor el HTTPS lo pone Coolify.
- **Licencia:** el repo es **GPL-3.0** ([LICENSE](LICENSE)), porque el lector de DWG de `services/plano` usa LibreDWG en WebAssembly (`@mlightcad/libredwg-web`), que es GPL-3.0.

Más detalle en [docs/arquitectura.md](docs/arquitectura.md#límites-de-hoy).

## Estructura

| Bloque | Carpeta | Paquete |
|---|---|---|
| WEB | [`apps/web`](apps/web) | `@trenoma/web` |
| AGENTE | [`services/agente`](services/agente) | `@trenoma/agente` |
| PLANO | [`services/plano`](services/plano) | `@trenoma/plano` |
| WHATSAPP | [`services/whatsapp`](services/whatsapp) | `@trenoma/whatsapp` |
| CONTRATOS | [`packages/contracts`](packages/contracts) | `@trenoma/contracts` |
| DISEÑO | [`packages/ui`](packages/ui) | `@trenoma/ui` |
| DATOS | [`db`](db), [`datos`](datos) | `@trenoma/login` (en `db/login`) |
| INFRA | [`infra`](infra) | |
| ENTREGA | [`docs`](docs), [`pitch`](pitch) | |

## Uso de IA

- **En el producto:** un modelo de lenguaje con visión y uso de herramientas (tool calling), a través del AI SDK de Vercel. La jefa de obra lo elige en **Ajustes**, con prueba de conexión: cualquier API compatible con la de OpenAI (OpenAI, Gemini, Groq, OpenRouter, DeepSeek) o Vercel AI Gateway. Las fotos y frases de los reportes se envían al proveedor elegido para analizarlas. La llave queda solo en el servidor del agente.
- **Servicios externos:** Supabase (Postgres, Auth y Storage), el proveedor de IA que elija cada empresa (en el sitio, Gemini u OpenRouter), Kapso y Baileys para WhatsApp, y un VPS propio con Coolify para el despliegue.
- **Para construirlo:** cada integrante trabajó con un agente de código (Claude Code), coordinados por [AVANCE.md](AVANCE.md) y las reglas de [CLAUDE.md](CLAUDE.md). Los commits hechos por agentes quedan a su nombre en el historial.

## Datos ficticios

Todos los datos del repo y del sitio son inventados: empresas (marcadas «ficticia»), obras, personas, RUT, celulares, correos, hallazgos y fotos. Ninguno viene de una obra real.

- Los RUT tienen dígito verificador válido para pasar la validación de la web, pero no corresponden a nadie.
- Los celulares del seed son `+56 9 0000 00xx`, que no existen. En la demo, los únicos celulares reales son los del equipo, cargados a mano el mismo día y fuera del repo.
- Las fotos de prueba no muestran caras, patentes ni nombres.
- Las cifras de la presentación vienen de estudios públicos y se citan con su fuente; MODUAR no se ha medido en una obra real.

## Trabajo previo declarado

Llegamos sin código. Antes del evento solo definimos la idea y el plan de trabajo por etapas. Todo el código del repo se escribió durante la hackathon. Los datos de obras, empresas y personas son ficticios.

## Equipo

- **Basti** · plano, visor 2D y 3D, chat de reporte
- **Eliezer** · infraestructura, base de datos y seguridad del agente
- **Miguel** · contratos, login, agente y pantalla de aprobación

## Demo

- Demo final de 5 minutos (láminas, guion, roles, preparación y video): [docs/demo-final.md](docs/demo-final.md) · manual de uso: [docs/manual-plataforma.md](docs/manual-plataforma.md).
- Detalle de cada pantalla, plan B y preguntas del jurado: [docs/guion-demo.md](docs/guion-demo.md).
- Base limpia para cada ensayo y para la demo: [`datos/demo/demo-limpia.sql`](datos/demo/demo-limpia.sql).
