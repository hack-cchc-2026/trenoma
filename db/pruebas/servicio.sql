-- Prueba del nivel de servicio (0006). Deshace todo al terminar.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/servicio.sql

begin;

do $$
declare
  t timestamptz := '2026-12-19 10:00:00-03';  -- sábado 10:00 en Chile (verano, UTC-3)
begin
  -- Vencimientos.
  if app.vence_en('rojo', t) <> '2026-12-20 00:00:00-03' then
    raise exception 'FALLA: rojo debe vencer al terminar el día: %', app.vence_en('rojo', t);
  end if;
  -- Reportado a las 23:30 de Chile (ya es otro día en UTC): sigue siendo "hoy" en Chile.
  if app.vence_en('rojo', '2026-12-19 23:30:00-03') <> '2026-12-20 00:00:00-03' then
    raise exception 'FALLA: rojo usa el día de Chile, no el de UTC';
  end if;
  if app.vence_en('amarillo', t) <> t + interval '7 days' then raise exception 'FALLA: amarillo = 7 días'; end if;
  if app.vence_en('verde', t) <> t + interval '30 days' then raise exception 'FALLA: verde = 30 días'; end if;
  raise notice 'OK  rojo vence hoy (hora de Chile), amarillo en 7 días, verde en 30';

  -- Estados de servicio con hora fija.
  if app.servicio('rojo', 'propuesto', app.vence_en('rojo', t), null, t + interval '1 hour') <> 'a_tiempo'
  or app.servicio('rojo', 'aprobado', app.vence_en('rojo', t), null, '2026-12-19 22:30:00-03') <> 'por_vencer'
  or app.servicio('rojo', 'aprobado', app.vence_en('rojo', t), null, '2026-12-20 00:30:00-03') <> 'vencido'
  or app.servicio('amarillo', 'modificado', app.vence_en('amarillo', t), null, t + interval '6 days 12 hours') <> 'por_vencer'
  or app.servicio('verde', 'propuesto', app.vence_en('verde', t), null, t + interval '10 days') <> 'a_tiempo' then
    raise exception 'FALLA: estados de servicio de hallazgos abiertos';
  end if;
  if app.servicio('rojo', 'cerrado', app.vence_en('rojo', t), t + interval '5 hours') <> 'cumplido'
  or app.servicio('rojo', 'cerrado', app.vence_en('rojo', t), t + interval '1 day') <> 'atrasado'
  or app.servicio('rojo', 'rechazado', app.vence_en('rojo', t), null) is not null then
    raise exception 'FALLA: estados de servicio de cerrados y rechazados';
  end if;
  raise notice 'OK  a_tiempo, por_vencer, vencido, cumplido, atrasado y null para rechazado';
end;
$$;

-- La vista trae vence_en y servicio, con RLS.
insert into public.empresa (id, nombre) values ('emp-a', 'A (ficticia)'), ('emp-b', 'B (ficticia)');
insert into public.obra (id, empresa_id, nombre) values ('obra-a', 'emp-a', 'Obra A'), ('obra-b', 'emp-b', 'Obra B');
insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('usr-a', 'emp-a', 'Pedro', 'p@a.test', 'capataz'), ('usr-b', 'emp-b', 'Rosa', 'r@b.test', 'jefa_obra');
insert into public.hallazgo (id, empresa_id, obra_id, tipo, prioridad, solucion_propuesta, reportado_por, creado_en) values
  ('h-viejo', 'emp-a', 'obra-a', 'Falta baranda', 'rojo',  'Instalar', 'usr-a', now() - interval '3 days'),
  ('h-nuevo', 'emp-a', 'obra-a', 'Mancha en muro', 'verde', 'Pintar',   'usr-a', now()),
  ('h-b',     'emp-b', 'obra-b', 'Filtración',     'amarillo', 'Sellar', 'usr-b', now());

do $$
declare
  n integer;
  s text;
begin
  perform set_config('request.jwt.claims', '{"sub":"usr-a","role":"authenticated","app_metadata":{"empresa_id":"emp-a","rol":"capataz"}}', true);
  set local role authenticated;
  select servicio into s from public.hallazgo_contrato where id = 'h-viejo';
  if s <> 'vencido' then raise exception 'FALLA: un rojo de hace 3 días debe estar vencido, está %', s; end if;
  select servicio into s from public.hallazgo_contrato where id = 'h-nuevo';
  if s <> 'a_tiempo' then raise exception 'FALLA: un verde recién reportado debe estar a tiempo, está %', s; end if;
  select count(*) into n from public.hallazgo_contrato where id = 'h-b';
  if n <> 0 then raise exception 'FALLA: la vista muestra otra empresa'; end if;
  reset role;
  raise notice 'OK  hallazgo_contrato trae vence_en y servicio, solo de la empresa propia';
  raise notice 'TODO OK: nivel de servicio';
end;
$$;

rollback;
