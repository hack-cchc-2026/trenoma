# DATOS · db

Esquema de Supabase Postgres, RLS por `empresa_id`, login con roles y registro de acciones. Las migraciones se crean solo aquí.

## Archivos

- `migrations/0001_esquema.sql`: tablas, RLS, reglas del hallazgo y registro de acciones.
- `migrations/0002_storage_fotos.sql`: bucket privado `fotos` separado por empresa (solo Supabase).
- `migrations/0003_vistas_contrato.sql`: vistas que entregan `Hallazgo`, `Registro` y `EstadoAgente` listos (ver abajo).
- `migrations/0004_codigo_hallazgo.sql`: si un hallazgo llega sin `codigo`, la base pone el siguiente de la obra (`H-001`, `H-002`…).
- `migrations/0005_search_path.sql`: `search_path` fijo en las funciones de `app` (aviso del revisor de Supabase).
- `migrations/0006_nivel_servicio.sql`: vencimiento y estado de servicio del semáforo en `hallazgo_contrato` (ver abajo).
- `migrations/0007_proyectos.sql`: proyectos de cada empresa; una construcción es una `obra` con `proyecto_id`. Crean proyectos y construcciones la jefa de obra y el administrador de contrato. Las obras que ya existían quedan en "Proyecto principal" (el seed las pasa a su proyecto real).
- `migrations/0008_cuentas.sql`: cuentas, invitaciones, roles y accesos (3.20): `usuario.activo` y `administra`, `invitacion`, y `copiar_obra_de_ejemplo` para empresas nuevas.
- `migrations/0009_archivos.sql`: archivos por persona y compartidos, bucket privado `archivos` (solo Supabase) y ficha del trabajador (RUT, cargo, teléfono, fecha de ingreso).
- `migrations/0010_agente_vivo.sql`: lo que necesita el agente para coordinar (3.28): cuánto decide solo en cada obra (`obra.autonomia`, parte en `apagado`), asistencia, encargos con su foto, mensajes y pasos. El agente entra con su propia identidad y la base limita lo que puede hacer.
- `migrations/0011_credencial.sql`: credencial del trabajador en la app de teléfono (3.29). El código y la llave se guardan como huella, y la clave del QR no la puede leer ninguna persona.
- `migrations/0012_candados.sql`: candados de la revisión del 19-dic: nadie escribe el registro a mano (se quita `generar_plano`), en un hallazgo solo se pueden editar estado, prioridad, asignación, motivo y ubicación (no `creado_en`, la frase, la foto ni la propuesta), quien responde por la autonomía es siempre una jefa de obra activa y solo cambia con la autonomía, y `search_path` fijo en `app.gestiona_proyectos()`.
- `local/00_supabase.sql`: roles y `auth.*` de Supabase para el Postgres local. **No correr en Supabase.**
- `pruebas/aislamiento.sql`: prueba de aislamiento entre empresas y de las reglas. Deshace todo al terminar.
- `pruebas/vistas.sql`: prueba de las vistas de 0003 e imprime muestras JSON. Deshace todo al terminar.
- `pruebas/codigo.sql`: prueba del correlativo de 0004. Deshace todo al terminar.
- `pruebas/servicio.sql`: prueba del nivel de servicio de 0006, con horas fijas. Deshace todo al terminar.
- `pruebas/proyectos.sql`: proyectos y construcciones por empresa: quién crea, sin mezclar empresas. Deshace todo al terminar.
- `pruebas/agente_vivo.sql`: prueba de 0010: qué puede y qué no puede hacer el agente en cada nivel, y que nadie se haga pasar por él. Deshace todo al terminar.
- `pruebas/credencial.sql`: prueba de 0011: quién crea, qué se puede leer, un solo uso, vencimiento y aislamiento. Deshace todo al terminar.
- `pruebas/cuentas.sql`: prueba de 0008: registro, invitaciones, roles y accesos. Deshace todo al terminar.
- `pruebas/archivos.sql`: prueba de 0009: archivos por persona, compartidos y ficha del trabajador. Deshace todo al terminar.
- `pruebas/candados.sql`: prueba de 0012: el registro no se escribe a mano, las columnas del hallazgo que no cambian y el responsable de la autonomía. Deshace todo al terminar.
- `aplicar.sh`: carga migraciones y seed y corre las pruebas.

## Aplicar

- **Supabase:** `DATABASE_URL=… sh db/aplicar.sh` (o pegar `migrations/*.sql` en orden en el SQL Editor y después `datos/seed.sql`).
- **Local:** `docker compose -f infra/docker-compose.yml --profile local up db` carga `local/`, `migrations/`, `datos/seed.sql`, el resto de `datos/*.sql` y, con `DATOS_DEMO=1`, `datos/demo/*.sql`.
- **Probar:** `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/<prueba>.sql` → termina en `TODO OK`. `aplicar.sh` corre todas.
- **Base que ya existe (Supabase real):** `aplicar.sh` es para una base vacía. En una base con datos, pega en el SQL Editor solo las migraciones que falten, en orden, y después `datos/seed.sql` (se puede repetir).

### ¿Qué migraciones tiene la base?

No hay tabla de migraciones: se revisa por lo que cada una deja. Pegar en el SQL Editor; cada columna en `true` es una migración aplicada:

```sql
select
  to_regclass('public.proyecto') is not null as "0007",
  to_regclass('public.invitacion') is not null as "0008",
  to_regclass('public.archivo') is not null as "0009",
  to_regclass('public.encargo') is not null as "0010",
  to_regclass('public.credencial') is not null as "0011",
  not exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'registro_generar_plano') as "0012";
```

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

## Vistas listas para la API (0003)

En vez de armar los objetos anidados a mano, lee la columna `dato`: ya tiene la forma del
contrato y pasa por su zod. Las vistas usan `security_invoker`, así que RLS por empresa
se aplica igual (con el token del usuario solo ve su empresa).

| Ruta del contrato | Consulta |
|---|---|
| `listarHallazgos` | `select dato from hallazgo_contrato where obra_id = $1 order by orden` |
| `listarRegistro` | `select dato from registro_contrato where obra_id = $1 order by cuando desc` |
| `verAgente` | `select dato from estado_agente where obra_id = $1` |
| `pausarAgente` | `update obra set agente_pausado = not $activo, agente_motivo = $motivo where id = $1`, y luego `verAgente` |

- `orden` es la lista priorizada del día: abiertos primero, luego rojo, amarillo y verde,
  y dentro de eso los más antiguos.
- `vence_en` y `servicio` (0006) son el nivel de servicio: rojo vence al terminar el día del
  reporte (hora de Chile), amarillo a los 7 días y verde a los 30. `servicio` es `a_tiempo`,
  `por_vencer` (quedan < 2 h en rojo o < 1 día en amarillo y verde), `vencido`, `cumplido`,
  `atrasado` o `null` si se rechazó. No van dentro de `dato` porque el contrato `Hallazgo` no los
  tiene: léelos como columnas, `select dato, vence_en, servicio from hallazgo_contrato …`.
- Con supabase-js: `supabase.from("hallazgo_contrato").select("dato").eq("obra_id", id).order("orden")`.
- Pausar: si quien llama no es `jefa_obra`, el `update` no toca ninguna fila (RLS); el
  registro de `pausar_agente`/`reanudar_agente` lo escribe la base sola.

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
  `aprobado` | `modificado` → `cerrado`, o de vuelta a `propuesto` (deshacer, 0010). Otro cambio falla con `estado_invalido`.
  - `aprobado` copia la asignación propuesta (sin propuesta falla: hay que usar cambiar).
  - `modificado` y `rechazado` piden `motivo_decision`.
  - Se guardan solos `aprobado_por`, `aprobado_en` y `cerrado_en`, como pide el contrato.
- **Pausar el agente** y cambiar cuánto decide solo: solo `jefa_obra`. Quien responde por lo que asigna el agente (`obra.autonomia_por`) es la jefa que cambió la autonomía; no se edita aparte (0012).
- **El agente** aprueba solo con `por_color`, sin pausa y solo amarillo o verde. Nunca rechaza ni cierra.
- **Registro:** proponer, aprobar, cambiar, rechazar, cerrar, pausar y reanudar se escriben
  solos, con la frase `que` ("cambió H-031 de rojo a amarillo"). Nadie lo escribe a mano (0012
  quitó `generar_plano`), lo edita ni lo borra.
- **Columnas fijas del hallazgo (0012):** con el token de una persona o del agente solo se actualizan
  `estado`, `prioridad`, `cuadrilla_id`, `trabajador_id`, `motivo_decision`, `recinto_id`, `punto`,
  `partida_id` y `manual`. Lo demás lo pone la base o queda como se reportó.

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
