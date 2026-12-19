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

## Tablas

| Tabla | Qué guarda |
|---|---|
| `empresa` | Constructoras (cada una aislada) |
| `obra` | Obras de cada empresa; `agente_pausado` es el botón para pausar el agente |
| `usuario` | Personas con su `rol` (`jefa_obra`, `capataz`, `prevencionista`, `oficina_tecnica`, `administrador_contrato`, `bodeguero`) |
| `recinto` | Planilla de recintos: código, nombre, piso, m², `geometria` opcional |
| `partida` | Partidas con su `capa` |
| `cuadrilla`, `trabajador` | Cuadrillas por especialidad y sus trabajadores |
| `hallazgo` | Foto, texto, zona, tipo, prioridad, solución y trabajador propuestos, estado, `aprobado_por` |
| `registro` | Quién, qué, cuándo y por qué. Solo se agrega, nunca se edita ni se borra |

Los ids de los enums (`rol`, `prioridad`, `estado_hallazgo`, `capa`) son los de `packages/ui/src/lib/dominio.ts`.

## El token

Todas las políticas leen el JWT que Supabase deja en `request.jwt.claims`:

```json
{ "sub": "<usuario.id>", "empresa_id": "<empresa.id>", "rol": "capataz", "role": "authenticated", "actor": "agente" }
```

- `empresa_id` manda: sin él no se ve nada.
- `rol` es el rol de obra; `role` es el rol de Postgres que usa Supabase (siempre `authenticated`).
- `actor: "agente"` es opcional: marca en el registro que la acción la hizo el agente.

## Reglas que pone la base (no dependen del código)

- Cada usuario lee y escribe solo su empresa. Las llaves foráneas compuestas
  `(x_id, empresa_id)` impiden mezclar, por ejemplo, un hallazgo de A con una obra de B.
- Solo la `jefa_obra` aprueba, cambia (`modificado`) o rechaza; también es la única que
  cierra un rojo y pausa el agente. Al decidir se guardan `aprobado_por` y `decidido_en`.
- Estados: `propuesto` → `aprobado` | `modificado` | `rechazado`; `aprobado` | `modificado` → `cerrado`.
- Crear un hallazgo, cambiar su estado, prioridad o trabajador y pausar el agente
  escriben solos en `registro`.

## Para AGENTE y los servicios

El agente debe trabajar **con el token del usuario que reporta** (rol `authenticated`),
nunca con `service_role`: así, aunque un prompt injection lo engañe, la base no le deja
leer ni escribir otra empresa. `service_role` queda para el seed y tareas de sistema.

Con conexión directa a Postgres (sin PostgREST), cada transacción entra así:

```sql
begin;
select set_config('request.jwt.claims', '{"sub":"…","empresa_id":"…","rol":"capataz","actor":"agente"}', true);
set local role authenticated;
-- consultas…
commit;
```

## Pendiente de verificar en Supabase

Para firmar tokens propios con `empresa_id` y `rol` (tarea "Login con roles") hace falta
el JWT secret del proyecto. Si el proyecto usa las llaves de firma nuevas (asimétricas),
revisar en Project Settings › JWT que los tokens propios sigan siendo aceptados.
