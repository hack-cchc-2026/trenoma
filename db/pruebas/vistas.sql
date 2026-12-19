-- Prueba de las vistas con forma de contrato (0003): hallazgo_contrato, registro_contrato
-- y estado_agente. Corre dentro de una transacción y al final la deshace: no deja datos.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/vistas.sql
-- Al final imprime una línea JSON por objeto (prefijos HALLAZGO / REGISTRO / AGENTE) para
-- validarlos con los zod de @trenoma/contracts.

begin;

insert into public.empresa (id, nombre) values
  ('emp-a', 'Constructora A (ficticia)'),
  ('emp-b', 'Constructora B (ficticia)');
insert into public.obra (id, empresa_id, nombre) values
  ('obra-a', 'emp-a', 'Edificio Los Aromos'),
  ('obra-b', 'emp-b', 'Condominio El Roble');
insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('usr-jefa-a',    'emp-a', 'Carla Jefa',    'jefa@a.test',    'jefa_obra'),
  ('usr-capataz-a', 'emp-a', 'Pedro Capataz', 'capataz@a.test', 'capataz'),
  ('usr-jefa-b',    'emp-b', 'Rosa Jefa',     'jefa@b.test',    'jefa_obra');
insert into public.recinto (id, empresa_id, obra_id, codigo, nombre, nivel, m2) values
  ('rec-a1', 'emp-a', 'obra-a', 'P3-PAS', 'Pasillo piso 3', 3, 24.5);
insert into public.partida (id, empresa_id, obra_id, codigo, nombre, especialidad) values
  ('par-a1', 'emp-a', 'obra-a', 'SEG-02', 'Barandas y protecciones', 'seguridad');
insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad) values
  ('cua-a1', 'emp-a', 'obra-a', 'Cuadrilla Obra gruesa 1', 'obra_gruesa'),
  ('cua-a2', 'emp-a', 'obra-a', 'Cuadrilla Seguridad',     'seguridad'),
  ('cua-b1', 'emp-b', 'obra-b', 'Cuadrilla Sanitaria',     'sanitaria');
insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values
  ('tra-a1', 'emp-a', 'cua-a1', 'J. Reyes'),
  ('tra-a2', 'emp-a', 'cua-a2', 'L. Vera'),
  ('tra-b1', 'emp-b', 'cua-b1', 'M. Rojas');
insert into public.hallazgo (id, empresa_id, obra_id, codigo, texto, tipo, prioridad, solucion_propuesta, reportado_por) values
  ('hal-b1', 'emp-b', 'obra-b', 'H-001', 'Filtración en losa piso 2', 'Filtración', 'amarillo', 'Sellar junta', 'usr-jefa-b');

create function pg_temp.como(sub text, empresa text, rol text, actor text default null) returns void
language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims',
    json_strip_nulls(json_build_object('sub', sub, 'actor', actor, 'role', 'authenticated',
      'app_metadata', json_build_object('empresa_id', empresa, 'rol', rol)))::text, true);
  execute 'set local role authenticated';
end;
$$;

do $$
declare
  n integer;
  d jsonb;
begin
  -- 1. El agente propone tres hallazgos a nombre del capataz (uno sin zona ni propuesta).
  perform pg_temp.como('usr-capataz-a', 'emp-a', 'capataz', 'agente');
  insert into public.hallazgo (id, empresa_id, obra_id, codigo, texto, recinto_id, punto, tipo, partida_id,
                               prioridad, solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id, reportado_por)
  values
    ('hal-a1', 'emp-a', 'obra-a', 'H-031', 'Andamio sin baranda en piso 3', 'rec-a1', '{"x": 4.2, "y": 1.5}',
     'Falta baranda', 'par-a1', 'rojo', 'Instalar baranda y rodapié', 'cua-a2', 'tra-a2', 'usr-capataz-a'),
    ('hal-a2', 'emp-a', 'obra-a', 'H-032', 'Polvo en pasillo', 'rec-a1', null,
     'Aseo', null, 'verde', 'Barrer al cierre', 'cua-a1', null, 'usr-capataz-a'),
    ('hal-a3', 'emp-a', 'obra-a', 'H-033', 'Grieta que no se dónde está', null, null,
     'Grieta', null, 'amarillo', 'Revisar con oficina técnica', null, null, 'usr-capataz-a');

  -- 2. Se ve con la forma del contrato.
  select dato into d from public.hallazgo_contrato where id = 'hal-a1';
  if d -> 'zona' ->> 'codigo' <> 'P3-PAS' or (d -> 'zona' -> 'punto' ->> 'x')::numeric <> 4.2
     or d -> 'partida' ->> 'codigo' <> 'SEG-02'
     or d -> 'asignacion_propuesta' -> 'trabajador' ->> 'nombre' <> 'L. Vera'
     or d -> 'reportado_por' ->> 'nombre' <> 'Pedro Capataz'
     or d -> 'asignacion' <> 'null'::jsonb or d -> 'aprobado_por' <> 'null'::jsonb then
    raise exception 'FALLA: hallazgo_contrato no arma bien H-031: %', d;
  end if;
  select dato into d from public.hallazgo_contrato where id = 'hal-a3';
  if d -> 'zona' <> 'null'::jsonb or d -> 'asignacion_propuesta' <> 'null'::jsonb then
    raise exception 'FALLA: H-033 sin zona ni propuesta debería traer null: %', d;
  end if;
  raise notice 'OK  hallazgo_contrato arma zona, partida, asignación y personas';

  -- 3. La lista priorizada pone rojo primero.
  select count(*) into n from public.hallazgo_contrato
   where obra_id = 'obra-a' and ((orden = 1 and id = 'hal-a1') or (orden = 3 and id = 'hal-a2'));
  if n <> 2 then raise exception 'FALLA: el orden no es rojo > amarillo > verde'; end if;
  raise notice 'OK  orden: rojo, amarillo, verde';

  -- 4. Aislamiento: la empresa A no ve el hallazgo ni la obra de B por las vistas.
  select count(*) into n from public.hallazgo_contrato where empresa_id = 'emp-b';
  if n <> 0 then raise exception 'FALLA: A ve % hallazgos de B por la vista', n; end if;
  select count(*) into n from public.estado_agente where empresa_id = 'emp-b';
  if n <> 0 then raise exception 'FALLA: A ve el estado del agente de B'; end if;
  raise notice 'OK  las vistas no muestran otra empresa';

  -- 5. La jefa aprueba H-031 y cambia H-032: el contrato trae asignación y aprobado_por.
  perform pg_temp.como('usr-jefa-a', 'emp-a', 'jefa_obra');
  update public.hallazgo set estado = 'aprobado' where id = 'hal-a1';
  update public.hallazgo set estado = 'modificado', prioridad = 'amarillo', cuadrilla_id = 'cua-a2',
         trabajador_id = 'tra-a2', motivo_decision = 'Lo hace seguridad' where id = 'hal-a2';
  select dato into d from public.hallazgo_contrato where id = 'hal-a1';
  if d -> 'asignacion' -> 'cuadrilla' ->> 'id' <> 'cua-a2' or d -> 'aprobado_por' ->> 'id' <> 'usr-jefa-a'
     or d ->> 'aprobado_en' is null then
    raise exception 'FALLA: H-031 aprobado no trae asignación ni aprobado_por: %', d;
  end if;
  raise notice 'OK  aprobado y cambiado se ven con asignación y aprobado_por';

  -- 6. El registro sale con quien del contrato: agente al proponer, persona al decidir.
  select dato into d from public.registro_contrato where hallazgo_id = 'hal-a1' and accion = 'proponer';
  if d -> 'quien' <> '{"tipo": "agente"}'::jsonb then
    raise exception 'FALLA: proponer debería decir quien agente: %', d;
  end if;
  select dato into d from public.registro_contrato where hallazgo_id = 'hal-a2' and accion = 'cambiar';
  if d -> 'quien' ->> 'rol' <> 'jefa_obra' or d ->> 'por_que' <> 'Lo hace seguridad' then
    raise exception 'FALLA: cambiar debería decir la jefa y el motivo: %', d;
  end if;
  raise notice 'OK  registro_contrato: quien agente o persona, con por qué';

  -- 7. Botón de pausa: estado_agente refleja la pausa y el capataz no la cambia.
  update public.obra set agente_pausado = true, agente_motivo = 'Revisión de seguridad' where id = 'obra-a';
  select dato into d from public.estado_agente where obra_id = 'obra-a';
  if d <> '{"activo": false}'::jsonb then raise exception 'FALLA: estado_agente no muestra la pausa: %', d; end if;
  perform pg_temp.como('usr-capataz-a', 'emp-a', 'capataz');
  update public.obra set agente_pausado = false where id = 'obra-a';
  select dato into d from public.estado_agente where obra_id = 'obra-a';
  if d <> '{"activo": false}'::jsonb then raise exception 'FALLA: el capataz reanudó el agente'; end if;
  raise notice 'OK  estado_agente: pausa de la jefa, el capataz no la cambia';

  -- 8. anon no lee las vistas.
  execute 'reset role';
  execute 'set local role anon';
  begin
    perform 1 from public.hallazgo_contrato;
    raise exception 'FALLA: anon lee hallazgo_contrato';
  exception when insufficient_privilege then
    raise notice 'OK  anon no lee las vistas';
  end;

  execute 'reset role';
  raise notice 'TODO OK: vistas con forma de contrato';
end;
$$;

-- Muestras para validar con zod (como la jefa de obra A).
select pg_temp.como('usr-jefa-a', 'emp-a', 'jefa_obra');
\pset tuples_only on
\pset format unaligned
select 'HALLAZGO ' || dato::text from public.hallazgo_contrato order by orden;
select 'REGISTRO ' || dato::text from public.registro_contrato order by cuando;
select 'AGENTE '   || dato::text from public.estado_agente;
reset role;

rollback;
