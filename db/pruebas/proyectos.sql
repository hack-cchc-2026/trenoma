-- Prueba de proyectos y construcciones (3.12): aislamiento por empresa y quién crea.
-- Corre dentro de una transacción y al final la deshace: no deja datos.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/proyectos.sql

begin;

insert into public.empresa (id, nombre) values
  ('emp-pa', 'Constructora PA (ficticia)'),
  ('emp-pb', 'Constructora PB (ficticia)');
insert into public.proyecto (id, empresa_id, nombre) values
  ('pro-a', 'emp-pa', 'Condominio A'),
  ('pro-b', 'emp-pb', 'Parque B');
insert into public.obra (id, empresa_id, nombre, proyecto_id) values
  ('obra-pa', 'emp-pa', 'Torre A1', 'pro-a'),
  ('obra-pb', 'emp-pb', 'Casa B1', 'pro-b');

create function pg_temp.como(sub text, empresa text, rol text) returns void
language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims',
    json_build_object('sub', sub, 'role', 'authenticated',
      'app_metadata', json_build_object('empresa_id', empresa, 'rol', rol))::text, true);
  execute 'set local role authenticated';
end;
$$;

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
begin
  -- 1. Cada uno ve solo los proyectos de su empresa.
  perform pg_temp.como('usr-capataz-pa', 'emp-pa', 'capataz');
  select count(*) into n from public.proyecto where id in ('pro-a', 'pro-b');
  if n <> 1 then raise exception 'FALLA: el capataz ve % proyectos, debía ver 1', n; end if;
  raise notice 'OK  solo ve proyectos de su empresa';

  -- 2. El capataz no crea proyectos ni construcciones.
  perform pg_temp.no_pasa($q$ insert into public.proyecto (empresa_id, nombre) values ('emp-pa', 'X') $q$,
    'el capataz no crea proyectos');
  perform pg_temp.no_pasa($q$ insert into public.obra (empresa_id, nombre, proyecto_id) values ('emp-pa', 'X', 'pro-a') $q$,
    'el capataz no crea construcciones');

  -- 3. La jefa de obra crea un proyecto y una construcción dentro de él.
  perform pg_temp.como('usr-jefa-pa', 'emp-pa', 'jefa_obra');
  insert into public.proyecto (id, empresa_id, nombre, ubicacion) values ('pro-a2', 'emp-pa', 'Edificio A2', 'Ñuñoa');
  insert into public.obra (id, empresa_id, nombre, proyecto_id) values ('obra-pa2', 'emp-pa', 'Torre A2', 'pro-a2');
  raise notice 'OK  la jefa crea proyecto y construcción';

  -- 4. El administrador de contrato también.
  perform pg_temp.como('usr-admin-pa', 'emp-pa', 'administrador_contrato');
  insert into public.obra (id, empresa_id, nombre, proyecto_id) values ('obra-pa3', 'emp-pa', 'Torre A3', 'pro-a2');
  raise notice 'OK  el administrador de contrato agrega construcciones';

  -- 5. Nadie cuelga una construcción de un proyecto de otra empresa ni crea en otra empresa.
  perform pg_temp.no_pasa($q$ insert into public.obra (empresa_id, nombre, proyecto_id) values ('emp-pa', 'X', 'pro-b') $q$,
    'no usa un proyecto de otra empresa');
  perform pg_temp.no_pasa($q$ insert into public.proyecto (empresa_id, nombre) values ('emp-pb', 'X') $q$,
    'no crea proyectos en otra empresa');
  perform pg_temp.no_pasa($q$ insert into public.obra (empresa_id, nombre) values ('emp-pa', 'Sin proyecto') $q$,
    'una construcción nueva siempre va en un proyecto');
  perform pg_temp.no_pasa($q$ insert into public.obra (empresa_id, nombre, proyecto_id, agente_pausado) values ('emp-pa', 'X', 'pro-a', true) $q$,
    'una construcción nueva parte con el agente activo');
  perform pg_temp.no_pasa($q$ update public.proyecto set nombre = 'Robado' where id = 'pro-b' $q$,
    'no edita proyectos de otra empresa');

  -- 6. El nombre del proyecto no se repite en la misma empresa.
  perform pg_temp.no_pasa($q$ insert into public.proyecto (empresa_id, nombre) values ('emp-pa', 'Condominio A') $q$,
    'no repite el nombre del proyecto');

  -- 7. La otra empresa no ve lo que se creó.
  perform pg_temp.como('usr-jefa-pb', 'emp-pb', 'jefa_obra');
  select count(*) into n from public.obra where id like 'obra-pa%';
  if n <> 0 then raise exception 'FALLA: la otra empresa ve % construcciones ajenas', n; end if;
  raise notice 'OK  la otra empresa no ve las construcciones nuevas';

  execute 'reset role';
  raise notice 'TODO OK: proyectos y construcciones por empresa';
end;
$$;

rollback;
