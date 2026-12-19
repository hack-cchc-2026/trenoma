-- Prueba de 0008: registro, invitaciones, roles y accesos, con intentos de saltarse las reglas.
-- Corre dentro de una transacción y al final la deshace: no deja datos.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/cuentas.sql

begin;

insert into auth.users (id, email, raw_app_meta_data) values
  ('cccccccc-0000-4000-8000-000000000001', 'ana@prueba-a.example', '{"provider":"email"}'),
  ('cccccccc-0000-4000-8000-000000000002', 'beto@prueba-a.example', '{}'),
  ('cccccccc-0000-4000-8000-000000000003', 'caro@prueba-b.example', '{}'),
  ('cccccccc-0000-4000-8000-000000000004', 'dani@prueba-a.example', '{}');

create function pg_temp.id(n integer) returns text language sql as $$ select 'cccccccc-0000-4000-8000-00000000000' || n $$;

-- Entra como la persona n, con el token que le daría Supabase (o con otro, para probar uno viejo).
create function pg_temp.como(n integer, meta jsonb default null, extra jsonb default '{}') returns void language plpgsql as $$
declare u record;
begin
  execute 'reset role';
  select * into u from auth.users where id::text = pg_temp.id(n);
  perform set_config('request.jwt.claims', (jsonb_build_object('sub', u.id, 'role', 'authenticated', 'email', u.email,
    'app_metadata', coalesce(meta, u.raw_app_meta_data)) || extra)::text, true);
  execute 'set local role authenticated';
end;
$$;

create function pg_temp.falla(sql text, codigo text, regla text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm not like '%' || codigo || '%' then
      raise exception 'FALLA: % -> esperaba "%", salió "%"', regla, codigo, sqlerrm;
    end if;
    raise notice 'OK  %', regla;
    return;
  end;
  raise exception 'FALLA: % -> pasó: %', regla, sql;
end;
$$;

create function pg_temp.igual(a anyelement, b anyelement, regla text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'FALLA: % -> esperaba %, salió %', regla, b, a; end if;
  raise notice 'OK  %', regla;
end;
$$;

do $$
declare
  v_codigo text;
  v_admin text;
  v_inv text;
  v_emp text;
  viejo jsonb;
  n integer;
begin
  -- 1. La primera persona crea su empresa y la administra.
  perform pg_temp.como(1);
  perform pg_temp.falla($q$ select public.crear_empresa(' ', 'Ana') $q$, 'nombre_invalido', 'la empresa necesita nombre');
  perform public.crear_empresa('Prueba A', 'Ana Díaz');
  perform pg_temp.falla($q$ select public.crear_empresa('Otra', 'Ana') $q$, 'ya_tiene_empresa', 'una cuenta, una empresa');
  perform pg_temp.como(1);
  select empresa_id into v_emp from public.usuario where id = pg_temp.id(1) and rol = 'jefa_obra' and administra and activo;
  perform pg_temp.igual(app.empresa_actual(), v_emp, 'el token trae la empresa nueva');
  select count(*) into n from public.empresa;
  perform pg_temp.igual(n, 1, 've solo su empresa');

  -- 2. Nadie se cambia el rol ni la administración a mano.
  perform pg_temp.falla($q$ update public.usuario set administra = true $q$, 'permission denied', 'no se edita usuario a mano');
  perform pg_temp.falla($q$ insert into public.empresa (nombre) values ('X') $q$, 'permission denied', 'no se crea empresa a mano');
  perform pg_temp.falla($q$ select app.nueva_invitacion('x', 'yo', 'jefa_obra', true) $q$, 'permission denied', 'no se llama a la invitación interna');
  perform pg_temp.falla($q$ select app.poner_en_token('x') $q$, 'permission denied', 'no se edita el token a mano');
  perform pg_temp.falla($q$ select codigo_hash from public.invitacion $q$, 'permission denied', 'no se lee la huella del enlace');

  -- 3. Invitar: el enlace dice empresa y rol, y sirve una vez.
  v_codigo := public.crear_invitacion('Beto', 'capataz');
  perform pg_temp.igual(length(v_codigo), 64, 'el código es largo');
  execute 'reset role'; execute 'set local role anon';
  perform pg_temp.igual((select empresa || ' ' || rol from public.ver_invitacion(v_codigo)), 'Prueba A capataz', 'sin cuenta se ve quién invita');
  select count(*) into n from public.ver_invitacion('otro');
  perform pg_temp.igual(n, 0, 'un código inventado no muestra nada');
  perform pg_temp.falla($q$ select public.crear_empresa('X', 'Yo') $q$, 'permission denied', 'sin cuenta no se crea empresa');
  perform pg_temp.falla($q$ select 1 from public.proyecto $q$, 'permission denied', 'sin cuenta no se leen proyectos');
  perform pg_temp.falla($q$ select id from public.invitacion $q$, 'permission denied', 'sin cuenta no se leen invitaciones');
  perform pg_temp.como(2);
  perform pg_temp.falla($q$ select public.aceptar_invitacion('otro', 'Beto') $q$, 'invitacion_invalida', 'un código inventado no entra');
  perform public.aceptar_invitacion(v_codigo, 'Beto Soto');
  perform pg_temp.como(4);
  perform pg_temp.falla(format('select public.aceptar_invitacion(%L, %L)', v_codigo, 'Dani'), 'invitacion_invalida', 'el enlace no sirve dos veces');

  -- 4. Quien no administra no invita ni cambia a nadie, tampoco a sí mismo.
  perform pg_temp.como(2);
  perform pg_temp.igual(app.rol_actual(), 'capataz', 'entra con el rol de la invitación');
  perform pg_temp.falla($q$ select public.crear_invitacion('yo', 'jefa_obra', true) $q$, 'sin_permiso', 'el capataz no invita');
  perform pg_temp.falla(format('select public.cambiar_usuario(%L, %L, true, true)', pg_temp.id(2), 'jefa_obra'), 'sin_permiso', 'el capataz no se sube el rol');
  select count(*) into n from public.invitacion;
  perform pg_temp.igual(n, 0, 'el capataz no ve invitaciones');

  -- 5. Otra empresa no toca esta, ni el agente con la sesión de quien administra.
  perform pg_temp.como(3);
  perform public.crear_empresa('Prueba B', 'Caro');
  perform pg_temp.como(3);
  perform pg_temp.falla(format('select public.cambiar_usuario(%L, %L, false, false)', pg_temp.id(2), 'capataz'), 'no_existe', 'otra empresa no cambia cuentas de esta');
  perform pg_temp.como(1);
  v_admin := public.crear_invitacion('Dani', 'bodeguero', true);
  select id into v_inv from public.invitacion where usada_en is null;
  perform pg_temp.como(3);
  perform pg_temp.falla(format('select public.anular_invitacion(%L)', v_inv), 'invitacion_invalida', 'otra empresa no anula invitaciones de esta');
  perform pg_temp.como(1, null, '{"actor":"agente"}');
  perform pg_temp.falla($q$ select public.crear_invitacion('x1', 'jefa_obra', true) $q$, 'sin_permiso', 'el agente no invita');

  -- 6. Un enlace vencido o anulado no sirve.
  execute 'reset role';
  update public.invitacion set vence_en = now() - interval '1 minute' where id = v_inv;
  perform pg_temp.como(4);
  perform pg_temp.falla(format('select public.aceptar_invitacion(%L, %L)', v_admin, 'Dani'), 'invitacion_invalida', 'el enlace vence');
  perform pg_temp.como(1);
  perform public.anular_invitacion(v_inv);
  v_admin := public.crear_invitacion('Dani', 'bodeguero', true);
  perform pg_temp.como(4);
  perform public.aceptar_invitacion(v_admin, 'Dani');

  -- 7. Cambiar el rol vale al tiro, aunque el token diga otra cosa.
  viejo := jsonb_build_object('empresa_id', v_emp, 'rol', 'capataz', 'nombre', 'Beto Soto');
  perform pg_temp.como(1);
  perform public.cambiar_usuario(pg_temp.id(2), 'bodeguero', false, true);
  perform pg_temp.como(2, viejo);
  perform pg_temp.igual(app.rol_actual(), 'bodeguero', 'el rol nuevo manda sobre el token viejo');

  -- 8. Quitar el acceso corta al tiro y limpia el token; devolverlo lo repone.
  perform pg_temp.como(1);
  perform public.cambiar_usuario(pg_temp.id(2), 'bodeguero', false, false);
  perform pg_temp.como(2, viejo);
  perform pg_temp.igual(app.empresa_actual(), null::text, 'sin acceso no ve su empresa con el token viejo');
  perform pg_temp.igual((select string_agg(id, ',') from public.usuario), pg_temp.id(2), 'sin acceso solo ve su propia fila');
  select count(*) into n from public.empresa;
  perform pg_temp.igual(n, 0, 'sin acceso no ve la empresa');
  perform pg_temp.falla($q$ select public.crear_empresa('Vuelvo', 'Beto') $q$, 'ya_tiene_empresa', 'sin acceso no se registra de nuevo');
  execute 'reset role';
  perform pg_temp.igual((select raw_app_meta_data ? 'empresa_id' from auth.users where id::text = pg_temp.id(2)), false, 'el token nuevo sale sin empresa');
  perform pg_temp.como(1);
  perform public.cambiar_usuario(pg_temp.id(2), 'capataz', false, true);
  perform pg_temp.como(2);
  perform pg_temp.igual(app.empresa_actual(), v_emp, 'al devolver el acceso vuelve a entrar');

  -- 9. Nunca queda una empresa sin quien la administre.
  perform pg_temp.como(1);
  perform public.cambiar_usuario(pg_temp.id(4), 'bodeguero', false, true);
  perform pg_temp.falla(format('select public.cambiar_usuario(%L, %L, false, true)', pg_temp.id(1), 'jefa_obra'), 'falta_administrador', 'la última no deja de administrar');
  perform pg_temp.falla(format('select public.cambiar_usuario(%L, %L, true, false)', pg_temp.id(1), 'jefa_obra'), 'falta_administrador', 'la última no se quita el acceso');

  -- 10. Administrar no da permiso para aprobar: eso sigue en el rol de obra.
  perform public.cambiar_usuario(pg_temp.id(4), 'bodeguero', true, true);
  perform pg_temp.como(4);
  perform pg_temp.igual(app.gestiona_proyectos(), false, 'administrar cuentas no cambia el permiso de obra');

  execute 'reset role';
  raise notice 'TODO OK: registro, invitaciones, roles y accesos';
end;
$$;

-- 11. Con obra de ejemplo: cada trabajador queda en la copia de su cuadrilla y nada es de la empresa modelo.
do $$
declare n integer; v_emp text;
begin
  if not exists (select 1 from public.obra where id = 'aaaaaaaa-0000-4000-8000-000000000002') then
    raise notice 'OK  sin seed no hay obra de ejemplo que copiar';
    return;
  end if;
  insert into auth.users (id, email) values ('cccccccc-0000-4000-8000-000000000005', 'eli@prueba-c.example');
  perform pg_temp.como(5);
  perform public.crear_empresa('Prueba C', 'Eli', true);
  perform pg_temp.como(5);
  v_emp := app.empresa_actual();
  execute 'reset role';
  select count(*) into n from public.obra o where o.empresa_id = v_emp and proyecto_id is not null;
  perform pg_temp.igual(n, 1, 'parte con una obra');
  perform pg_temp.igual(
    (select count(*) from public.trabajador t join public.cuadrilla c on c.id = t.cuadrilla_id where t.empresa_id = v_emp and c.empresa_id = v_emp),
    (select count(*) from public.trabajador t join public.cuadrilla c on c.id = t.cuadrilla_id where c.obra_id = 'aaaaaaaa-0000-4000-8000-000000000002'),
    'copia a todos los trabajadores con su cuadrilla');
  select count(*) into n from public.recinto where empresa_id = v_emp;
  perform pg_temp.igual(n > 0, true, 'copia los recintos');
  perform pg_temp.igual((select count(*) from public.hallazgo where empresa_id = v_emp), 0::bigint, 'parte sin hallazgos');
end;
$$;

rollback;
