-- MODUAR · nivel de servicio del semáforo (tarea 2.2).
-- rojo = hoy · amarillo = esta semana · verde = leve. Cada hallazgo tiene un vencimiento según su
-- prioridad vigente, contado desde que se reportó, y un estado de servicio para la lista del día
-- (2.3) y los indicadores (3.6). Mismos plazos que services/agente/src/prioridad.ts.
--
--   rojo      vence al terminar el día en que se reportó (hora de Chile)
--   amarillo  vence 7 días después del reporte
--   verde     vence 30 días después del reporte
--
-- servicio:
--   a_tiempo   abierto y con tiempo
--   por_vencer abierto y le quedan menos de 2 horas (rojo) o menos de 1 día (amarillo y verde)
--   vencido    abierto y pasó el plazo
--   cumplido   cerrado dentro del plazo
--   atrasado   cerrado después del plazo
--   null       rechazado (no hay trabajo que hacer)

create or replace function app.vence_en(p_prioridad public.prioridad, p_desde timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  select case p_prioridad
    when 'rojo'     then (((p_desde at time zone 'America/Santiago')::date + 1)::timestamp) at time zone 'America/Santiago'
    when 'amarillo' then p_desde + interval '7 days'
    when 'verde'    then p_desde + interval '30 days'
  end
$$;

create or replace function app.servicio(
  p_prioridad public.prioridad, p_estado public.estado_hallazgo,
  p_vence timestamptz, p_cerrado timestamptz, p_ahora timestamptz default now()
) returns text language sql stable set search_path = '' as $$
  select case
    when p_estado = 'rechazado' then null
    when p_estado = 'cerrado' then case when p_cerrado <= p_vence then 'cumplido' else 'atrasado' end
    when p_ahora > p_vence then 'vencido'
    when p_vence - p_ahora < case when p_prioridad = 'rojo' then interval '2 hours' else interval '1 day' end then 'por_vencer'
    else 'a_tiempo'
  end
$$;

-- Mismas columnas que en 0003, en el mismo orden, más vence_en y servicio al final.
create or replace view public.hallazgo_contrato with (security_invoker = true) as
select
  h.id,
  h.empresa_id,
  h.obra_id,
  h.estado,
  h.prioridad,
  h.creado_en,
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
  ) as dato,
  app.vence_en(h.prioridad, h.creado_en) as vence_en,
  app.servicio(h.prioridad, h.estado, app.vence_en(h.prioridad, h.creado_en), h.cerrado_en) as servicio
from public.hallazgo h
left join public.recinto r on r.id = h.recinto_id
left join public.partida p on p.id = h.partida_id;

grant execute on function app.vence_en(public.prioridad, timestamptz),
  app.servicio(public.prioridad, public.estado_hallazgo, timestamptz, timestamptz, timestamptz)
  to authenticated, service_role;
