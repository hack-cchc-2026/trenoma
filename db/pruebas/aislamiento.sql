-- Prueba de aislamiento entre empresas y de las reglas del hallazgo.
-- Corre dentro de una transacción y al final la deshace: no deja datos.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/aislamiento.sql
-- Si algo falla, termina con un error que dice qué regla no se cumplió.

begin;

-- Datos mínimos de dos empresas (como dueño de la base, sin RLS).
insert into public.empresa (id, nombre) values
  ('emp-a', 'Constructora A (ficticia)'),
  ('emp-b', 'Constructora B (ficticia)');
insert into public.obra (id, empresa_id, nombre) values
  ('obra-a', 'emp-a', 'Edificio Los Aromos'),
  ('obra-b', 'emp-b', 'Condominio El Roble');
insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('usr-jefa-a',    'emp-a', 'Carla Jefa',    'jefa@a.test',    'jefa_obra'),
  ('usr-capataz-a', 'emp-a', 'Pedro Capataz', 'capataz@a.test', 'capataz'),
  ('usr-bodega-a',  'emp-a', 'Raúl Bodega',   'bodega@a.test',  'bodeguero'),
  ('usr-jefa-b',    'emp-b', 'Rosa Jefa',     'jefa@b.test',    'jefa_obra');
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

-- Ayudante: entra como un usuario con su token.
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

-- Ayudante: la sentencia debe fallar con error o no tocar ninguna fila.
create function pg_temp.no_pasa(sql text, regla text) returns void
language plpgsql as $$
declare
  n integer;
begin
  begin
    execute sql;
    get diagnostics n = row_count;
  exception when others then
    raise notice 'OK  %  (%)', regla, sqlerrm;
    return;
  end;
  if n = 0 then
    raise notice 'OK  %  (0 filas)', regla;
    return;
  end if;
  raise exception 'FALLA: %  -> pasó: %', regla, sql;
end;
$$;

do $$
declare
  n integer;
  r record;
begin
  -- 1. El agente propone un hallazgo a nombre del capataz.
  perform pg_temp.como('usr-capataz-a', 'emp-a', 'capataz', 'agente');
  insert into public.hallazgo (id, empresa_id, obra_id, codigo, texto, tipo, prioridad, solucion_propuesta,
                               cuadrilla_propuesta_id, trabajador_propuesto_id, reportado_por)
  values ('hal-a1', 'emp-a', 'obra-a', 'H-031', 'Andamio sin baranda en piso 3', 'Falta baranda', 'rojo',
          'Instalar baranda y rodapié', 'cua-a1', 'tra-a1', 'usr-capataz-a');
  raise notice 'OK  el agente propone en la empresa del capataz';

  -- 2. No ve nada de la otra empresa.
  select count(*) into n from public.hallazgo;
  if n <> 1 then raise exception 'FALLA: el capataz ve % hallazgos, debía ver 1', n; end if;
  select count(*) into n from public.empresa;
  if n <> 1 then raise exception 'FALLA: ve % empresas, debía ver 1', n; end if;
  select count(*) into n from public.cuadrilla where id = 'cua-b1';
  if n <> 0 then raise exception 'FALLA: ve cuadrillas de otra empresa'; end if;
  raise notice 'OK  no ve datos de otra empresa';

  -- 3. No escribe en otra empresa ni mezcla ids ajenos.
  perform pg_temp.no_pasa($q$
    insert into public.hallazgo (empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por)
    values ('emp-b', 'obra-b', 'H-900', 'x', 'verde', 'x', 'usr-capataz-a')
  $q$, 'no propone en otra empresa');
  perform pg_temp.no_pasa($q$
    insert into public.hallazgo (empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por)
    values ('emp-a', 'obra-b', 'H-901', 'x', 'verde', 'x', 'usr-capataz-a')
  $q$, 'no usa una obra de otra empresa');
  perform pg_temp.no_pasa($q$
    insert into public.hallazgo (empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por, cuadrilla_propuesta_id)
    values ('emp-a', 'obra-a', 'H-902', 'x', 'verde', 'x', 'usr-capataz-a', 'cua-b1')
  $q$, 'no asigna una cuadrilla de otra empresa');
  perform pg_temp.no_pasa($q$
    insert into public.hallazgo (empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por, cuadrilla_propuesta_id, trabajador_propuesto_id)
    values ('emp-a', 'obra-a', 'H-903', 'x', 'verde', 'x', 'usr-capataz-a', 'cua-a1', 'tra-a2')
  $q$, 'el trabajador debe ser de la cuadrilla propuesta');
  perform pg_temp.no_pasa($q$
    insert into public.hallazgo (empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por)
    values ('emp-a', 'obra-a', 'H-904', 'x', 'verde', 'x', 'usr-jefa-a')
  $q$, 'no propone a nombre de otra persona');
  perform pg_temp.no_pasa($q$update public.hallazgo set texto = 'editado' where id = 'hal-b1'$q$,
    'no edita hallazgos de otra empresa');

  -- 4. Ni el capataz ni la bodega deciden; tampoco escriben el registro a mano.
  perform pg_temp.no_pasa($q$update public.hallazgo set estado = 'aprobado' where id = 'hal-a1'$q$,
    'el capataz no aprueba');
  perform pg_temp.no_pasa($q$
    insert into public.registro (empresa_id, obra_id, quien_tipo, accion, que) values ('emp-a', 'obra-a', 'agente', 'aprobar', 'aprobó H-031')
  $q$, 'nadie falsifica el registro');
  perform pg_temp.como('usr-bodega-a', 'emp-a', 'bodeguero');
  perform pg_temp.no_pasa($q$
    insert into public.hallazgo (empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por)
    values ('emp-a', 'obra-a', 'H-905', 'x', 'verde', 'x', 'usr-bodega-a')
  $q$, 'el bodeguero no reporta hallazgos');

  -- 5. La jefa de la otra empresa no ve ni aprueba.
  perform pg_temp.como('usr-jefa-b', 'emp-b', 'jefa_obra');
  perform pg_temp.no_pasa($q$update public.hallazgo set estado = 'aprobado' where id = 'hal-a1'$q$,
    'la jefa de otra empresa no aprueba');

  -- 6. La jefa de obra: cambiar sin motivo no pasa; con motivo, sí.
  perform pg_temp.como('usr-jefa-a', 'emp-a', 'jefa_obra');
  perform pg_temp.no_pasa($q$
    update public.hallazgo set estado = 'modificado', cuadrilla_id = 'cua-a2', trabajador_id = 'tra-a2' where id = 'hal-a1'
  $q$, 'cambiar pide motivo');
  perform pg_temp.no_pasa($q$update public.hallazgo set cuadrilla_propuesta_id = 'cua-a2' where id = 'hal-a1'$q$,
    'la propuesta del agente no cambia');

  update public.hallazgo
  set estado = 'modificado', prioridad = 'amarillo', cuadrilla_id = 'cua-a2', trabajador_id = 'tra-a2',
      motivo_decision = 'Ya se acordonó la zona'
  where id = 'hal-a1';
  select * into r from public.hallazgo where id = 'hal-a1';
  if r.aprobado_por <> 'usr-jefa-a' or r.aprobado_en is null or r.cuadrilla_propuesta_id <> 'cua-a1' then
    raise exception 'FALLA: la decisión no dejó aprobado_por / aprobado_en o tocó la propuesta';
  end if;
  raise notice 'OK  la jefa cambia con motivo; queda aprobado_por y la propuesta intacta';

  -- 7. El registro tiene la propuesta del agente y el cambio con su motivo.
  select count(*) into n from public.registro
  where hallazgo_id = 'hal-a1' and accion = 'proponer' and quien_tipo = 'agente' and que = 'propuso H-031';
  if n <> 1 then raise exception 'FALLA: falta "proponer" del agente en el registro'; end if;
  select * into r from public.registro where hallazgo_id = 'hal-a1' and accion = 'cambiar';
  if r.que <> 'cambió H-031 de rojo a amarillo y la asignación' or r.por_que <> 'Ya se acordonó la zona'
     or r.quien_id <> 'usr-jefa-a' or r.quien_nombre <> 'Carla Jefa' or r.quien_rol <> 'jefa_obra' then
    raise exception 'FALLA: registro de "cambiar" incorrecto: %', row_to_json(r);
  end if;
  raise notice 'OK  registro: "%" por %, porque "%"', r.que, r.quien_nombre, r.por_que;

  -- 8. Registro inmutable y estados en orden.
  perform pg_temp.no_pasa($q$update public.registro set por_que = 'otro' where hallazgo_id = 'hal-a1'$q$,
    'el registro no se edita');
  perform pg_temp.no_pasa($q$delete from public.registro where hallazgo_id = 'hal-a1'$q$,
    'el registro no se borra');
  perform pg_temp.no_pasa($q$update public.hallazgo set estado = 'rechazado', motivo_decision = 'x' where id = 'hal-a1'$q$,
    'lo aprobado no pasa a rechazado');

  -- 9. Cerrar deja cerrado_en y queda registrado.
  update public.hallazgo set estado = 'cerrado' where id = 'hal-a1';
  select count(*) into n from public.hallazgo where id = 'hal-a1' and cerrado_en is not null;
  if n <> 1 then raise exception 'FALLA: cerrar no guardó cerrado_en'; end if;
  select count(*) into n from public.registro where hallazgo_id = 'hal-a1' and accion = 'cerrar' and que = 'cerró H-031';
  if n <> 1 then raise exception 'FALLA: cerrar no quedó en el registro'; end if;
  raise notice 'OK  cerrar guarda cerrado_en y queda registrado';
  perform pg_temp.no_pasa($q$update public.hallazgo set estado = 'propuesto' where id = 'hal-a1'$q$,
    'lo cerrado no vuelve a propuesto');

  -- 10. Aprobar sin asignación propuesta no pasa; rechazar con motivo sí.
  insert into public.hallazgo (id, empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por)
  values ('hal-a2', 'emp-a', 'obra-a', 'H-032', 'Fisura', 'verde', 'Revisar', 'usr-jefa-a');
  perform pg_temp.no_pasa($q$update public.hallazgo set estado = 'aprobado' where id = 'hal-a2'$q$,
    'aprobar sin propuesta pide usar cambiar');
  update public.hallazgo set estado = 'rechazado', motivo_decision = 'Era una grieta de pintura' where id = 'hal-a2';
  select count(*) into n from public.hallazgo where id = 'hal-a2' and aprobado_por is null;
  if n <> 1 then raise exception 'FALLA: un rechazado no debe tener aprobado_por'; end if;
  raise notice 'OK  rechazar con motivo, sin aprobado_por';

  -- 11. Pausar el agente: solo la jefa, con motivo en el registro.
  update public.obra set agente_pausado = true, agente_motivo = 'Revisión de propuestas' where id = 'obra-a';
  select count(*) into n from public.registro
  where accion = 'pausar_agente' and que = 'pausó el agente' and por_que = 'Revisión de propuestas';
  if n <> 1 then raise exception 'FALLA: pausar el agente no quedó registrado'; end if;
  perform pg_temp.como('usr-capataz-a', 'emp-a', 'capataz');
  perform pg_temp.no_pasa($q$update public.obra set agente_pausado = false where id = 'obra-a'$q$,
    'el capataz no reanuda el agente');
  raise notice 'OK  la jefa pausa el agente y queda registrado';

  -- 12. Sin empresa en el token no se ve nada.
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"usr-jefa-a","app_metadata":{"rol":"jefa_obra"}}', true);
  execute 'set local role authenticated';
  select count(*) into n from public.hallazgo;
  if n <> 0 then raise exception 'FALLA: un token sin empresa_id ve % hallazgos', n; end if;
  raise notice 'OK  un token sin empresa_id no ve nada';

  execute 'reset role';
  raise notice 'TODO OK: aislamiento por empresa y reglas del hallazgo';
end;
$$;

rollback;
