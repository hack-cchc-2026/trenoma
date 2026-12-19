-- Prueba de la sección DB (0009): quién ve, sube, borra y comparte archivos, y la ficha del trabajador.
-- Corre dentro de una transacción y al final la deshace: no deja datos.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/archivos.sql

begin;

insert into public.empresa (id, nombre) values
  ('emp-xa', 'Constructora XA (ficticia)'),
  ('emp-xb', 'Constructora XB (ficticia)');
insert into public.obra (id, empresa_id, nombre) values
  ('obra-xa', 'emp-xa', 'Torre XA'),
  ('obra-xb', 'emp-xb', 'Casa XB');
insert into public.usuario (id, empresa_id, nombre, email, rol, administra, activo) values
  ('usr-jefa-xa', 'emp-xa', 'Jefa XA', 'jefa@xa.test', 'jefa_obra', false, true),
  ('usr-adm-xa', 'emp-xa', 'Adm XA', 'adm@xa.test', 'administrador_contrato', false, true),
  ('usr-ot-admin-xa', 'emp-xa', 'OT que administra', 'otadm@xa.test', 'oficina_tecnica', true, true),
  ('usr-cap-xa', 'emp-xa', 'Capataz XA', 'cap@xa.test', 'capataz', false, true),
  ('usr-bod-xa', 'emp-xa', 'Bodeguero XA', 'bod@xa.test', 'bodeguero', false, true),
  ('usr-baja-xa', 'emp-xa', 'Ya no está', 'baja@xa.test', 'capataz', false, false),
  ('usr-jefa-xb', 'emp-xb', 'Jefa XB', 'jefa@xb.test', 'jefa_obra', false, true);
insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad) values
  ('cua-xa', 'emp-xa', 'obra-xa', 'Cuadrilla XA', 'electrica'),
  ('cua-xb', 'emp-xb', 'obra-xb', 'Cuadrilla XB', 'electrica');
insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values
  ('tra-xa', 'emp-xa', 'cua-xa', 'L. Vega'),
  ('tra-xb', 'emp-xb', 'cua-xb', 'P. Soto');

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

create function pg_temp.ve(n_esperado integer, regla text) returns void
language plpgsql as $$
declare
  n integer;
begin
  select count(*) into n from public.archivo where id like 'arc-x%';
  if n <> n_esperado then raise exception 'FALLA: % (ve %, debía ver %)', regla, n, n_esperado; end if;
  raise notice 'OK  %', regla;
end;
$$;

do $$
declare
  n integer;
begin
  -- 1. Cualquier rol sube, a su nombre y en su empresa.
  perform pg_temp.como('usr-cap-xa', 'emp-xa', 'capataz');
  insert into public.archivo (id, empresa_id, obra_id, nombre, tipo, peso, ruta, subido_por)
  values ('arc-x1', 'emp-xa', 'obra-xa', 'acta.pdf', 'application/pdf', 1200, 'emp-xa/arc-x1/acta.pdf', 'usr-cap-xa');
  raise notice 'OK  el capataz sube un archivo';
  perform pg_temp.no_pasa($q$ insert into public.archivo (id, empresa_id, nombre, peso, ruta, subido_por)
    values ('arc-x9', 'emp-xa', 'a.pdf', 1, 'emp-xa/arc-x9/a.pdf', 'usr-bod-xa') $q$, 'no sube a nombre de otro');
  perform pg_temp.no_pasa($q$ insert into public.archivo (id, empresa_id, nombre, peso, ruta, subido_por)
    values ('arc-x9', 'emp-xb', 'a.pdf', 1, 'emp-xb/arc-x9/a.pdf', 'usr-cap-xa') $q$, 'no sube en otra empresa');
  perform pg_temp.no_pasa($q$ insert into public.archivo (id, empresa_id, nombre, peso, ruta, subido_por)
    values ('arc-x9', 'emp-xa', 'a.pdf', 1, 'emp-xb/arc-x9/a.pdf', 'usr-cap-xa') $q$, 'la ruta parte con su empresa y el id');
  perform pg_temp.no_pasa($q$ insert into public.archivo (id, empresa_id, nombre, peso, ruta, subido_por)
    values ('arc-x9', 'emp-xa', 'a.pdf', 30000000, 'emp-xa/arc-x9/a.pdf', 'usr-cap-xa') $q$, 'no pasa de 25 MB');

  -- 2. La jefa sube un contrato para el bodeguero, del trabajador tra-xa.
  perform pg_temp.como('usr-jefa-xa', 'emp-xa', 'jefa_obra');
  insert into public.archivo (id, empresa_id, nombre, tipo, peso, carpeta, ruta, subido_por, trabajador_id)
  values ('arc-x2', 'emp-xa', 'contrato.pdf', 'application/pdf', 5000, 'Contratos', 'emp-xa/arc-x2/contrato.pdf', 'usr-jefa-xa', 'tra-xa');
  insert into public.archivo (id, empresa_id, nombre, peso, ruta, subido_por)
  values ('arc-x3', 'emp-xa', 'interno.xlsx', 10, 'emp-xa/arc-x3/interno.xlsx', 'usr-jefa-xa');
  perform pg_temp.no_pasa($q$ update public.archivo set trabajador_id = 'tra-xb' where id = 'arc-x2' $q$, 'no liga un trabajador de otra empresa');

  -- 3. Quién ve: la jefa, el administrador de contrato y quien administra cuentas ven todo.
  perform pg_temp.ve(3, 'la jefa ve todos los archivos de su empresa');
  perform pg_temp.como('usr-adm-xa', 'emp-xa', 'administrador_contrato');
  perform pg_temp.ve(3, 'el administrador de contrato ve todos');
  perform pg_temp.como('usr-ot-admin-xa', 'emp-xa', 'oficina_tecnica');
  perform pg_temp.ve(3, 'quien administra las cuentas ve todos');
  -- El resto ve solo los suyos.
  perform pg_temp.como('usr-cap-xa', 'emp-xa', 'capataz');
  perform pg_temp.ve(1, 'el capataz ve solo lo que subió');
  perform pg_temp.como('usr-bod-xa', 'emp-xa', 'bodeguero');
  perform pg_temp.ve(0, 'el bodeguero no ve nada todavía');
  -- Un token viejo que dice jefa_obra no sirve: el rol se lee de la tabla.
  perform pg_temp.como('usr-bod-xa', 'emp-xa', 'jefa_obra');
  perform pg_temp.ve(0, 'el rol del token no le da ver todo');

  -- 4. Compartir: la jefa le comparte el contrato al bodeguero.
  perform pg_temp.como('usr-jefa-xa', 'emp-xa', 'jefa_obra');
  insert into public.archivo_compartido (archivo_id, empresa_id, usuario_id, compartido_por)
  values ('arc-x2', 'emp-xa', 'usr-bod-xa', 'usr-jefa-xa');
  perform pg_temp.no_pasa($q$ insert into public.archivo_compartido (archivo_id, empresa_id, usuario_id, compartido_por)
    values ('arc-x2', 'emp-xa', 'usr-baja-xa', 'usr-jefa-xa') $q$, 'no comparte con quien ya no tiene acceso');
  perform pg_temp.no_pasa($q$ insert into public.archivo_compartido (archivo_id, empresa_id, usuario_id, compartido_por)
    values ('arc-x2', 'emp-xa', 'usr-jefa-xb', 'usr-jefa-xa') $q$, 'no comparte con otra empresa');
  perform pg_temp.como('usr-bod-xa', 'emp-xa', 'bodeguero');
  perform pg_temp.ve(1, 'el bodeguero ve su contrato compartido');
  select count(*) into n from public.archivo_compartido;
  if n <> 1 then raise exception 'FALLA: el bodeguero ve % filas compartidas, debía ver 1', n; end if;
  raise notice 'OK  el bodeguero ve que se lo compartieron';
  -- Quien recibe no lo vuelve a compartir, ni lo borra, ni le cambia el nombre.
  perform pg_temp.no_pasa($q$ insert into public.archivo_compartido (archivo_id, empresa_id, usuario_id, compartido_por)
    values ('arc-x2', 'emp-xa', 'usr-cap-xa', 'usr-bod-xa') $q$, 'quien recibe no lo comparte de nuevo');
  perform pg_temp.no_pasa($q$ delete from public.archivo where id = 'arc-x2' $q$, 'quien recibe no lo borra');
  perform pg_temp.no_pasa($q$ update public.archivo set nombre = 'x.pdf' where id = 'arc-x2' $q$, 'quien recibe no lo renombra');

  -- 5. El capataz comparte lo suyo, pero no lo ajeno; no cambia ruta, peso ni autor.
  perform pg_temp.como('usr-cap-xa', 'emp-xa', 'capataz');
  insert into public.archivo_compartido (archivo_id, empresa_id, usuario_id, compartido_por)
  values ('arc-x1', 'emp-xa', 'usr-bod-xa', 'usr-cap-xa');
  raise notice 'OK  el capataz comparte lo que subió';
  perform pg_temp.no_pasa($q$ insert into public.archivo_compartido (archivo_id, empresa_id, usuario_id, compartido_por)
    values ('arc-x3', 'emp-xa', 'usr-cap-xa', 'usr-cap-xa') $q$, 'no se comparte a sí mismo lo que no ve');
  update public.archivo set carpeta = 'Actas', nombre = 'acta firmada.pdf' where id = 'arc-x1';
  raise notice 'OK  el capataz renombra y cambia de carpeta lo suyo';
  perform pg_temp.no_pasa($q$ update public.archivo set peso = 1 where id = 'arc-x1' $q$, 'el peso no se cambia');
  perform pg_temp.no_pasa($q$ update public.archivo set ruta = 'emp-xa/arc-x1/b.pdf' where id = 'arc-x1' $q$, 'la ruta no se cambia');
  perform pg_temp.no_pasa($q$ update public.archivo set subido_por = 'usr-bod-xa' where id = 'arc-x1' $q$, 'el autor no se cambia');

  -- 6. La otra empresa no ve ni toca nada.
  perform pg_temp.como('usr-jefa-xb', 'emp-xb', 'jefa_obra');
  perform pg_temp.ve(0, 'la otra empresa no ve los archivos');
  perform pg_temp.no_pasa($q$ delete from public.archivo where id = 'arc-x1' $q$, 'la otra empresa no borra');
  select count(*) into n from public.archivo_compartido;
  if n <> 0 then raise exception 'FALLA: la otra empresa ve % filas compartidas', n; end if;
  raise notice 'OK  la otra empresa no ve a quién se compartió';

  -- 7. Borrar: la jefa borra lo ajeno y se van también los compartidos.
  perform pg_temp.como('usr-jefa-xa', 'emp-xa', 'jefa_obra');
  delete from public.archivo where id = 'arc-x1';
  select count(*) into n from public.archivo_compartido where archivo_id = 'arc-x1';
  if n <> 0 then raise exception 'FALLA: quedaron % compartidos de un archivo borrado', n; end if;
  raise notice 'OK  la jefa borra y se van los compartidos';

  -- 8. Ficha del trabajador: RUT y teléfono con formato, RUT sin repetir en la empresa.
  update public.trabajador set rut = '12.345.678-5', cargo = 'Maestro eléctrico', telefono = '+56 9 1234 5678', fecha_ingreso = '2026-03-01'
  where id = 'tra-xa';
  raise notice 'OK  la jefa completa la ficha del trabajador';
  perform pg_temp.no_pasa($q$ update public.trabajador set rut = '12345678' where id = 'tra-xa' $q$, 'el RUT va con puntos y guion');
  perform pg_temp.no_pasa($q$ update public.trabajador set telefono = '912345678' where id = 'tra-xa' $q$, 'el teléfono va como +56 9 1234 5678');
  insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values ('tra-xa2', 'emp-xa', 'cua-xa', 'Otro');
  perform pg_temp.no_pasa($q$ update public.trabajador set rut = '12.345.678-5' where id = 'tra-xa2' $q$, 'no repite el RUT en la empresa');
  perform pg_temp.como('usr-cap-xa', 'emp-xa', 'capataz');
  perform pg_temp.no_pasa($q$ update public.trabajador set cargo = 'Jefe' where id = 'tra-xa' $q$, 'el capataz no edita la ficha');

  execute 'reset role';
  raise notice 'TODO OK: archivos por persona, compartidos y ficha del trabajador';
end;
$$;

rollback;
