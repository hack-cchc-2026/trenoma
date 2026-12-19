# DATOS · db

Esquema de Supabase Postgres, RLS por `empresa_id`, login con roles y registro de acciones. Las migraciones se crean solo aquí.

## Archivos

- `migrations/0001_esquema.sql`: tablas, RLS, reglas del hallazgo y registro de acciones.
- `migrations/0002_storage_fotos.sql`: bucket privado `fotos` separado por empresa (solo Supabase).
- `local/00_supabase.sql`: roles y `auth.*` de Supabase para el Postgres local. **No correr en Supabase.**
- `pruebas/aislamiento.sql`: prueba de aislamiento entre empresas y de las reglas. Deshace todo al terminar.

## Aplicar

- **Supabase:** pegar `migrations/0001` y `0002`, en orden, en el SQL Editor (o `supabase db push`).
- **Local:** `docker compose -f infra/docker-compose.yml --profile local up db` carga `local/`, `migrations/` y `datos/*.sql`.
- **Probar:** `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/aislamiento.sql` → termina en `TODO OK`.

## Tablas y contratos

Sigue a `packages/contracts`: mismos nombres, enums e **ids de texto** (sirven los de
`@trenoma/contracts/ejemplos`, como `emp-andes` o `usr-carla`).

| Tabla | Contrato | Notas |
|---|---|---|
| `empresa`, `obra` | `Empresa`, `Obra` | `obra.agente_pausado` y `agente_motivo` → `EstadoAgente` (`activo = not agente_pausado`) |
| `usuario` | `Token` | `id` = `sub` del token |
| `recinto` | `FilaRecinto` | `codigo` único en la obra; `geometria` opcional para el plano |
| `partida`, `cuadrilla`, `trabajador` | `Partida`, `Cuadrilla`, `Trabajador` | `especialidad`; `trabajador.disponible` |
| `hallazgo` | `Hallazgo` | ver abajo |
| `registro` | `Registro` | `quien_tipo/id/nombre/rol` → `quien`; solo se agrega |

Cómo se arma un `Hallazgo` desde la fila:

- `zona` ← `recinto_id` + `punto` (`{x, y}`), con código, nombre y nivel del recinto.
- `partida` ← `partida_id`.
- `asignacion_propuesta` ← `cuadrilla_propuesta_id` + `trabajador_propuesto_id` (lo del agente; no cambia).
- `asignacion` ← `cuadrilla_id` + `trabajador_id` (lo que aprobó la jefa).
- `reportado_por` y `aprobado_por` ← ids de `usuario` (unir para el nombre).
- `motivo_decision`: motivo de cambiar o rechazar; la base lo copia a `registro.por_que`.

## El token

Lo emite Supabase Auth y lo arma `@trenoma/login` (`db/login`): empresa, rol y nombre van en
`app_metadata`, que solo se edita con la llave secreta. Las políticas lo leen así:

```json
{ "sub": "<id de Supabase Auth>", "role": "authenticated",
  "app_metadata": { "empresa_id": "emp-andes", "rol": "capataz", "nombre": "Pedro Soto" } }
```

- `empresa_id` manda: sin él no se ve nada.
- `rol` es el rol de obra; `role` es el rol de Postgres que usa Supabase (siempre `authenticated`).
- `usuario.id` debe ser el `sub` (id de Supabase Auth) de esa persona.
- `actor: "agente"` no va en el JWT: lo agrega el agente en su sesión de base de datos para
  que el registro diga `quien: { tipo: "agente" }`.

## Reglas que pone la base (no dependen del código)

- Cada usuario lee y escribe solo su empresa. Las llaves foráneas compuestas impiden mezclar
  ids de otra empresa (obra, cuadrilla, trabajador, recinto, partida) y exigen que el
  trabajador asignado sea de la cuadrilla asignada.
- **Proponer:** `capataz`, `prevencionista` o `jefa_obra`, a su propio nombre, en estado `propuesto`.
- **Decidir:** solo `jefa_obra`. Estados: `propuesto` → `aprobado` | `modificado` | `rechazado`;
  `aprobado` | `modificado` → `cerrado`. Otro cambio falla con `estado_invalido`.
  - `aprobado` copia la asignación propuesta (sin propuesta falla: hay que usar cambiar).
  - `modificado` y `rechazado` piden `motivo_decision`.
  - Se guardan solos `aprobado_por`, `aprobado_en` y `cerrado_en`, como pide el contrato.
- **Pausar el agente:** solo `jefa_obra`.
- **Registro:** proponer, aprobar, cambiar, rechazar, cerrar, pausar y reanudar se escriben
  solos, con la frase `que` ("cambió H-031 de rojo a amarillo"). A mano solo se puede agregar
  `generar_plano`, a nombre propio. Nadie lo edita ni lo borra.

## Para AGENTE y los servicios

El agente trabaja **con el token del usuario que reporta** (rol `authenticated`), nunca con
`service_role`: aunque un prompt injection lo engañe, la base no le deja leer ni escribir
otra empresa ni aprobar nada. `service_role` queda para el seed y tareas de sistema.

Con conexión directa a Postgres (sin PostgREST), cada transacción entra así:

```sql
begin;
select set_config('request.jwt.claims', '{"sub":"<sub>","role":"authenticated","actor":"agente","app_metadata":{"empresa_id":"emp-andes","rol":"capataz","nombre":"Pedro Soto"}}', true);
set local role authenticated;
-- consultas…
commit;
```
