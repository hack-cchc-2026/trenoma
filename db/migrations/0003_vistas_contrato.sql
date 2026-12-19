-- MODUAR · vistas con la forma exacta de los contratos (tarea 2.5).
-- Cada vista entrega una columna `dato` (jsonb) que pasa tal cual por el zod de
-- @trenoma/contracts, más columnas planas para filtrar y ordenar sin abrir el JSON.
--
-- security_invoker = true: la vista corre con los permisos de quien consulta, así que
-- RLS por empresa_id se aplica igual que en las tablas. Nadie ve otra empresa por aquí.
--
-- Uso desde AGENTE o WEB (con el token del usuario):
--   select dato from hallazgo_contrato where obra_id = $1 order by orden;   -- listarHallazgos
--   select dato from registro_contrato where obra_id = $1 order by cuando desc; -- listarRegistro
--   select dato from estado_agente     where obra_id = $1;                   -- verAgente

-- ─── Hallazgo ────────────────────────────────────────────────────────────────

create or replace function app.asignacion(p_cuadrilla text, p_trabajador text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when p_cuadrilla is null then null else jsonb_build_object(
    'cuadrilla', (select jsonb_build_object('id', c.id, 'nombre', c.nombre)
                    from public.cuadrilla c where c.id = p_cuadrilla),
    'trabajador', (select jsonb_build_object('id', t.id, 'nombre', t.nombre)
                     from public.trabajador t where t.id = p_trabajador)
  ) end
$$;

create or replace function app.persona(p_usuario text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', u.id, 'nombre', u.nombre)
    from public.usuario u where u.id = p_usuario
$$;

create or replace view public.hallazgo_contrato with (security_invoker = true) as
select
  h.id,
  h.empresa_id,
  h.obra_id,
  h.estado,
  h.prioridad,
  h.creado_en,
  -- Lista priorizada del día: abiertos primero, luego rojo > amarillo > verde, luego antiguos.
  row_number() over (
    partition by h.obra_id
    order by (h.estado in ('rechazado', 'cerrado')), h.prioridad, h.creado_en
  ) as orden,
  jsonb_build_object(
    'id', h.id,
    'empresa_id', h.empresa_id,
    'obra_id', h.obra_id,
    'codigo', h.codigo,
    'texto', h.texto,
    'foto_url', h.foto_url,
    'zona', case when r.id is null then null else jsonb_build_object(
      'recinto_id', r.id, 'codigo', r.codigo, 'nombre', r.nombre, 'nivel', r.nivel,
      'punto', h.punto) end,
    'tipo', h.tipo,
    'partida', case when p.id is null then null else jsonb_build_object(
      'id', p.id, 'codigo', p.codigo, 'nombre', p.nombre) end,
    'prioridad', h.prioridad,
    'solucion_propuesta', h.solucion_propuesta,
    'asignacion_propuesta', app.asignacion(h.cuadrilla_propuesta_id, h.trabajador_propuesto_id),
    'asignacion', app.asignacion(h.cuadrilla_id, h.trabajador_id),
    'estado', h.estado,
    'reportado_por', app.persona(h.reportado_por),
    'creado_en', h.creado_en,
    'aprobado_por', app.persona(h.aprobado_por),
    'aprobado_en', h.aprobado_en,
    'cerrado_en', h.cerrado_en
  ) as dato
from public.hallazgo h
left join public.recinto r on r.id = h.recinto_id
left join public.partida p on p.id = h.partida_id;

-- ─── Registro ────────────────────────────────────────────────────────────────

create or replace view public.registro_contrato with (security_invoker = true) as
select
  g.id,
  g.empresa_id,
  g.obra_id,
  g.hallazgo_id,
  g.accion,
  g.cuando,
  jsonb_build_object(
    'id', g.id,
    'empresa_id', g.empresa_id,
    'obra_id', g.obra_id,
    'hallazgo_id', g.hallazgo_id,
    'quien', case g.quien_tipo
      when 'agente' then jsonb_build_object('tipo', 'agente')
      else jsonb_build_object('tipo', 'persona', 'id', g.quien_id,
                              'nombre', g.quien_nombre, 'rol', g.quien_rol) end,
    'accion', g.accion,
    'que', g.que,
    'cuando', g.cuando,
    'por_que', g.por_que
  ) as dato
from public.registro g;

-- ─── Estado del agente (botón de pausa) ──────────────────────────────────────
-- Pausar o reanudar: `update obra set agente_pausado = …, agente_motivo = … where id = …`
-- con el token de la jefa de obra. RLS (obra_pausar) y el trigger del registro hacen el resto.

create or replace view public.estado_agente with (security_invoker = true) as
select
  o.id as obra_id,
  o.empresa_id,
  o.agente_motivo as motivo,
  jsonb_build_object('activo', not o.agente_pausado) as dato
from public.obra o;

-- ─── Permisos ────────────────────────────────────────────────────────────────

revoke all on public.hallazgo_contrato, public.registro_contrato, public.estado_agente from anon;
grant select on public.hallazgo_contrato, public.registro_contrato, public.estado_agente
  to authenticated, service_role;
grant execute on function app.asignacion(text, text), app.persona(text) to authenticated, service_role;
