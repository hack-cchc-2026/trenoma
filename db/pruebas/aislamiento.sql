-- Prueba de aislamiento entre empresas y de las reglas del hallazgo.
-- Corre dentro de una transacción y al final la deshace: no deja datos.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/aislamiento.sql
-- Si algo falla, termina con un error que dice qué regla no se cumplió.

begin;

-- Datos mínimos de dos empresas (como dueño de la base, sin RLS).
insert into public.empresa (id, nombre) values
  ('a0000000-0000-0000-0000-00000000000a', 'Constructora Andes (ficticia)'),
  ('b0000000-0000-0000-0000-00000000000b', 'Constructora Bío-Bío (ficticia)');
insert into public.obra (id, empresa_id, nombre) values
  ('a1000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a', 'Edificio Los Aromos'),
  ('b1000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-00000000000b', 'Condominio El Roble');
insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('a2000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'Carla Jefa',    'jefa@andes.test',    'jefa_obra'),
  ('a2000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-00000000000a', 'Pedro Capataz', 'capataz@andes.test', 'capataz'),
  ('b2000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-00000000000b', 'Rosa Jefa',     'jefa@biobio.test',   'jefa_obra');
insert into public.hallazgo (id, empresa_id, obra_id, texto, prioridad) values
  ('b3000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-00000000000b', 'Filtración en losa piso 2', 'amarillo');

-- Ayudante: entra como un usuario con su token.
create function pg_temp.como(sub text, empresa text, rol text, actor text default 'usuario') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', sub, 'empresa_id', empresa, 'rol', rol, 'actor', actor, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end;
$$;

-- Ayudante: comprueba que una sentencia falle.
create function pg_temp.debe_fallar(sql text, regla text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'OK  %  (%)', regla, sqlerrm;
    return;
  end;
  raise exception 'FALLA: %  -> la sentencia debió fallar: %', regla, sql;
end;
$$;

do $$
declare
  n integer;
  h uuid;
begin
  -- 1. El capataz de Andes reporta un hallazgo (el agente lo crea en su nombre).
  perform pg_temp.como('a2000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-00000000000a', 'capataz', 'agente');

  insert into public.hallazgo (empresa_id, obra_id, reportado_por, texto, prioridad)
  values ('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-00000000000a',
          'a2000000-0000-0000-0000-0000000000a2', 'Andamio sin baranda en piso 3', 'rojo')
  returning id into h;
  raise notice 'OK  el capataz reporta en su empresa';

  -- 2. No ve nada de Bío-Bío.
  select count(*) into n from public.hallazgo;
  if n <> 1 then raise exception 'FALLA: el capataz ve % hallazgos, debía ver 1', n; end if;
  select count(*) into n from public.empresa;
  if n <> 1 then raise exception 'FALLA: ve % empresas, debía ver 1', n; end if;
  select count(*) into n from public.hallazgo where id = 'b3000000-0000-0000-0000-00000000000b';
  if n <> 0 then raise exception 'FALLA: ve un hallazgo de otra empresa'; end if;
  raise notice 'OK  no ve datos de otra empresa';

  -- 3. No puede escribir en otra empresa, ni colar su hallazgo en una obra ajena.
  perform pg_temp.debe_fallar($q$
    insert into public.hallazgo (empresa_id, obra_id, texto)
    values ('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-00000000000b', 'intruso')
  $q$, 'no crea hallazgos en otra empresa');
  perform pg_temp.debe_fallar($q$
    insert into public.hallazgo (empresa_id, obra_id, texto)
    values ('a0000000-0000-0000-0000-00000000000a', 'b1000000-0000-0000-0000-00000000000b', 'obra ajena')
  $q$, 'no usa la obra de otra empresa');

  update public.hallazgo set texto = 'editado' where id = 'b3000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: editó un hallazgo de otra empresa'; end if;
  raise notice 'OK  no edita hallazgos de otra empresa';

  -- 4. El capataz no aprueba.
  perform pg_temp.debe_fallar(format($q$update public.hallazgo set estado = 'aprobado' where id = %L$q$, h),
    'solo la jefa de obra aprueba');

  -- 5. La jefa de Bío-Bío no puede aprobar el hallazgo de Andes.
  execute 'reset role';
  perform pg_temp.como('b2000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-00000000000b', 'jefa_obra');
  update public.hallazgo set estado = 'aprobado' where id = h;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: una jefa de otra empresa aprobó'; end if;
  raise notice 'OK  la jefa de otra empresa no aprueba';

  -- 6. La jefa de Andes aprueba con cambios; queda quién y cuándo.
  execute 'reset role';
  perform pg_temp.como('a2000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'jefa_obra');
  update public.hallazgo set estado = 'modificado', prioridad = 'rojo', motivo_decision = 'Cuadrilla de andamios primero'
  where id = h;
  select count(*) into n from public.hallazgo
  where id = h and aprobado_por = 'a2000000-0000-0000-0000-0000000000a1' and decidido_en is not null;
  if n <> 1 then raise exception 'FALLA: la aprobación no guardó aprobado_por / decidido_en'; end if;
  raise notice 'OK  la jefa de obra aprueba y queda aprobado_por';

  -- 7. El registro tiene la creación (por el agente) y la decisión (con motivo).
  select count(*) into n from public.registro
  where entidad_id = h and accion = 'crear_hallazgo' and actor = 'agente'
    and actor_id = 'a2000000-0000-0000-0000-0000000000a2';
  if n <> 1 then raise exception 'FALLA: falta el registro de creación por el agente'; end if;
  select count(*) into n from public.registro
  where entidad_id = h and accion = 'modificado' and motivo = 'Cuadrilla de andamios primero';
  if n <> 1 then raise exception 'FALLA: falta el registro de la decisión'; end if;
  raise notice 'OK  creación y decisión quedan en el registro';

  -- 8. El registro no se puede editar ni borrar.
  perform pg_temp.debe_fallar(format($q$update public.registro set motivo = 'otro' where entidad_id = %L$q$, h),
    'el registro no se edita');
  perform pg_temp.debe_fallar(format($q$delete from public.registro where entidad_id = %L$q$, h),
    'el registro no se borra');

  -- 9. Estados fuera de orden no pasan.
  perform pg_temp.debe_fallar(format($q$update public.hallazgo set estado = 'propuesto' where id = %L$q$, h),
    'no vuelve de modificado a propuesto');

  -- 10. Pausar el agente: solo la jefa, y queda registrado.
  update public.obra set agente_pausado = true where id = 'a1000000-0000-0000-0000-00000000000a';
  select count(*) into n from public.registro where accion = 'pausar_agente';
  if n <> 1 then raise exception 'FALLA: pausar el agente no quedó registrado'; end if;
  raise notice 'OK  la jefa pausa el agente y queda registrado';

  execute 'reset role';
  perform pg_temp.como('a2000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-00000000000a', 'capataz');
  update public.obra set agente_pausado = false where id = 'a1000000-0000-0000-0000-00000000000a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA: el capataz reanudó el agente'; end if;
  raise notice 'OK  el capataz no puede reanudar el agente';

  -- 11. Sin empresa en el token no se ve nada.
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  execute 'set local role authenticated';
  select count(*) into n from public.hallazgo;
  if n <> 0 then raise exception 'FALLA: un token sin empresa_id ve % hallazgos', n; end if;
  raise notice 'OK  un token sin empresa_id no ve nada';

  execute 'reset role';
  raise notice 'TODO OK: aislamiento por empresa y reglas del hallazgo';
end;
$$;

rollback;
