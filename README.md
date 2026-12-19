# Trenoma · MODUAR

Equipo **Trenoma** en el Hack 2026 CChC (18 al 20 de diciembre de 2026) · **Track 2: Agentes para la obra**.

MODUAR es un agente para la obra: el capataz manda una foto y una frase desde el celular, y el agente la convierte en un hallazgo ubicado en el plano, con partida, solución propuesta, cuadrilla, trabajador y prioridad por semáforo. La jefa de obra aprueba, cambia o rechaza, y todo queda registrado.

Quién hace qué y en qué va cada tarea: [AVANCE.md](AVANCE.md).

## El problema

En obra, los problemas de terreno (una baranda que falta, una filtración, un tablero sin tapa) se avisan como se puede: por WhatsApp, de palabra o en papel. A la jefa de obra le llegan tarde, dispersos, sin ubicación precisa y sin prioridad. Mientras tanto, un riesgo de caída puede quedar días sin resolver.

MODUAR busca que cada aviso llegue en segundos, ordenado y con una propuesta concreta de qué hacer, quién lo hace y para cuándo, sin quitarle la decisión a la persona responsable.

## Cómo funciona

1. **El capataz reporta** desde `/reportar`: una foto y una frase. No llena formularios ni busca códigos.
2. **El agente propone.** Clasifica el problema (16 tipos), busca el recinto en el plano y la partida, revisa si ya estaba reportado y elige una cuadrilla de la especialidad con un trabajador disponible.
3. **El código revisa y guarda** la propuesta con estado `propuesto` y prioridad: rojo (hoy), amarillo (esta semana) o verde (leve).
4. **El hallazgo aparece en el plano** (`/plano`), en 2D y 3D, con semáforo por zona y la lista priorizada del día.
5. **La jefa de obra decide** en `/aprobar`: aprueba, cambia o rechaza, con motivo.
6. **Todo queda en el registro** (`/registro`), que no se puede editar ni borrar. La jefa puede pausar el agente en cualquier momento.

## Arquitectura

![Diagrama de arquitectura de MODUAR](docs/arquitectura.svg)

| Servicio | Qué hace | Tecnología |
|---|---|---|
| Nginx | Recibe todo por un solo puerto (8080) y lo reparte | Nginx |
| Web | Pantallas del capataz y de la jefa de obra | Next.js, React, Tailwind, three.js |
| Agente | Clasifica, ubica y propone; entrega hallazgos y registro; recibe decisiones y pausa | Hono, AI SDK de Vercel, zod |
| Plano | Convierte la planilla de recintos y m² en un plano por capas | Hono, SheetJS |
| Supabase | Base de datos, cuentas y fotos | Postgres con RLS, Auth, Storage |

Detalle completo, decisiones y límites: [docs/arquitectura.md](docs/arquitectura.md).

### Decisiones de seguridad

- **El agente no puede aprobar.** Tiene cinco herramientas: cuatro leen y una guarda propuestas. Aprobar, cambiar, rechazar y pausar son rutas aparte, solo para la jefa de obra.
- **Las reglas críticas están en el código, no en el modelo.** Los riesgos de caída y eléctricos son siempre rojos: el código puede subir la prioridad que propone el modelo, nunca bajarla. También revisa que la cuadrilla sea de la especialidad y que el trabajador esté disponible.
- **Dos barreras separan a las empresas.** La empresa sale del token firmado, nunca del mensaje ni del modelo, y Postgres aplica reglas de acceso (RLS) con los permisos de la persona.
- **Lo que escribe una persona es un dato, no una orden.** Las instrucciones del agente son fijas. Probamos 8 ataques de prompt injection contra un modelo real (`pnpm --filter @trenoma/agente inyeccion`).

## Correrlo con Docker

Requiere Docker y un `.env` en la raíz con las llaves (se comparten por fuera del repo).

```sh
cp infra/.env.example .env      # una vez; completar las llaves
docker compose -f infra/docker-compose.yml up --build
```

- App: <http://localhost:8080>
- Con Postgres local en vez de Supabase: agrega `--profile local`.
- El agente no parte sin `SUPABASE_URL` y `DATABASE_URL`. Sin modelo de IA parte, pero no responde reportes hasta que se elija uno en el `.env` o en Ajustes. Revisa con `docker compose -f infra/docker-compose.yml logs agente`.

Más detalle en [infra/README.md](infra/README.md).

## Desarrollo local

Requiere Node 22.18 o superior.

```sh
corepack enable     # una vez, activa pnpm
pnpm install
pnpm check          # revisa todos los paquetes
pnpm --filter @trenoma/web dev
pnpm ui             # catálogo del sistema de diseño
```

Base de datos: `sh db/aplicar.sh` aplica las migraciones y corre las pruebas de `db/pruebas`. Datos ficticios en [`datos/`](datos): 2 empresas, una obra cada una, cuadrillas, partidas y planillas de recintos.

## Estructura

| Bloque | Carpeta | Paquete |
|---|---|---|
| WEB | [`apps/web`](apps/web) | `@trenoma/web` |
| AGENTE | [`services/agente`](services/agente) | `@trenoma/agente` |
| PLANO | [`services/plano`](services/plano) | `@trenoma/plano` |
| CONTRATOS | [`packages/contracts`](packages/contracts) | `@trenoma/contracts` |
| DISEÑO | [`packages/ui`](packages/ui) | `@trenoma/ui` |
| DATOS | [`db`](db), [`datos`](datos) | |
| INFRA | [`infra`](infra) | |
| ENTREGA | [`docs`](docs), [`pitch`](pitch) | |

## Uso de IA

- **En el producto:** un modelo de lenguaje con visión y uso de herramientas (tool calling), a través del AI SDK de Vercel. Para la demo corre de forma local con Ollama en un PC del equipo (RTX 5060), sin enviar fotos de obra a servicios externos. La jefa de obra puede cambiarlo en **Ajustes**: Ollama, cualquier API compatible con la de OpenAI o Vercel AI Gateway, con prueba de conexión. La llave queda solo en el servidor del agente.
- **Para construirlo:** cada integrante trabajó con un agente de código (Claude Code), coordinados por [AVANCE.md](AVANCE.md) y las reglas de [CLAUDE.md](CLAUDE.md). Los commits hechos por agentes quedan a su nombre en el historial.

## Trabajo previo declarado

Llegamos sin código. Antes del evento solo definimos la idea y el plan de trabajo por etapas. Todo el código del repo se escribió durante la hackathon. Los datos de obras, empresas y personas son ficticios.

## Equipo

- **Basti** · plano, visor 2D y 3D, chat de reporte
- **Eliezer** · infraestructura, base de datos y seguridad del agente
- **Miguel** · contratos, login, agente y pantalla de aprobación
