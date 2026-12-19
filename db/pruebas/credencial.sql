-- Prueba de 0011: quién crea credenciales, que el código sirva una vez, y que nadie lea claves ni otra empresa. Deshace todo.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/credencial.sql

begin;

insert into public.empresa (id, nombre) values ('emp-a', 'A (ficticia)'), ('emp-b', 'B (ficticia)');
insert into public.obra (id, empresa_id, nombre) values ('obra-a', 'emp-a', 'Obra A'), ('obra-b', 'emp-b', 'Obra B');
insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('usr-jefa', 'emp-a', 'Carla', 'c@a.test', 'jefa_obra'), ('usr-cap', 'emp-a', 'Pedro', 'p@a.test', 'capataz'),
  ('usr-b', 'emp-b', 'Rosa', 'r@b.test', 'jefa_obra');
insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad) values
  ('cua-a', 'emp-a', 'obra-a', 'Sanitaria', 'sanitaria'), ('cua-b', 'emp-b', 'obra-b', 'Sanitaria', 'sanitaria');
insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values
  ('tra-1', 'emp-a', 'cua-a', 'M. Rojas'), ('tra-2', 'emp-a', 'cua-a', 'S. Fuentes'), ('tra-b', 'emp-b', 'cua-b', 'X. Ajeno');

create function pg_temp.como(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case p
    when 'agente-a' then '{"role":"authenticated","actor":"agente","app_metadata":{"empresa_id":"emp-a"}}'
    when 'agente-b' then '{"role":"authenticated","actor":"agente","app_metadata":{"empresa_id":"emp-b"}}'
    when 'agente' then '{"role":"authenticated","actor":"agente"}'
    when 'jefa' then '{"sub":"usr-jefa","role":"authenticated","app_metadata":{"empresa_id":"emp-a","rol":"jefa_obra"}}'
    when 'capataz' then '{"sub":"usr-cap","role":"authenticated","app_metadata":{"empresa_id":"emp-a","rol":"capataz"}}'
    when 'ajena' then '{"sub":"usr-b","role":"authenticated","app_metadata":{"empresa_id":"emp-b","rol":"jefa_obra"}}'
  end, true);
end $$;
create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $$
declare n integer;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
  exception when others then return;
  end;
  if n > 0 then raise exception 'FALLA: %', p_que; end if;
end $$;
create function pg_temp.vale(p boolean, p_que text) returns void language plpgsql as $$
begin
  if p is not true then raise exception 'FALLA: %', p_que; end if;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;

do $$
declare n integer; v_id text;
begin
  -- 1. Crean la jefa u oficina técnica, a su nombre y en su empresa.
  perform pg_temp.como('capataz');
  perform pg_temp.falla($q$ insert into public.credencial (empresa_id, trabajador_id, codigo_hash, codigo_vence, creada_por) values ('emp-a', 'tra-1', 'c1', now() + interval '1 day', 'usr-cap') $q$, 'el capataz no crea credenciales');
  perform pg_temp.como('ajena');
  perform pg_temp.falla($q$ insert into public.credencial (empresa_id, trabajador_id, codigo_hash, codigo_vence, creada_por) values ('emp-b', 'tra-1', 'c1', now() + interval '1 day', 'usr-b') $q$, 'nadie crea una para otra empresa');
  perform pg_temp.como('jefa');
  perform pg_temp.falla($q$ insert into public.credencial (empresa_id, trabajador_id, codigo_hash, codigo_vence, creada_por) values ('emp-a', 'tra-1', 'c1', now() + interval '1 day', 'usr-cap') $q$, 'no se crea a nombre de otra persona');
  insert into public.credencial (empresa_id, trabajador_id, codigo_hash, codigo_vence, creada_por) values
    ('emp-a', 'tra-1', 'c1', now() + interval '1 day', 'usr-jefa'), ('emp-a', 'tra-2', 'c2', now() - interval '1 minute', 'usr-jefa');
  perform pg_temp.falla($q$ insert into public.credencial (empresa_id, trabajador_id, codigo_hash, codigo_vence, creada_por) values ('emp-a', 'tra-1', 'c3', now() + interval '1 day', 'usr-jefa') $q$, 'una sola por persona');

  -- 2. Nadie lee huellas ni claves, ni activa con su sesión.
  perform pg_temp.falla('select clave from public.credencial', 'la jefa no lee claves');
  perform pg_temp.falla('select codigo_hash, llave_hash from public.credencial', 'la jefa no lee huellas');
  perform pg_temp.falla($q$ select * from app.credencial_activar('c1', 'l1', 'k1') $q$, 'una persona no activa');
  perform pg_temp.como('agente-a');
  perform pg_temp.falla($q$ select * from app.credencial_activar('c1', 'l1', 'k1') $q$, 'activar es solo sin empresa');

  -- 3. El código sirve una vez y antes de vencer.
  perform pg_temp.como('agente');
  perform pg_temp.falla($q$ select * from app.credencial_activar('c2', 'l2', 'k2') $q$, 'un código vencido no activa');
  select credencial_id into v_id from app.credencial_activar('c1', 'l1', 'k1') where empresa_id = 'emp-a';
  perform pg_temp.vale(v_id is not null, 'el código activa');
  perform pg_temp.falla($q$ select * from app.credencial_activar('c1', 'l9', 'k9') $q$, 'el código no sirve dos veces');
  select count(*) into n from app.credencial_de('l1') where credencial_id = v_id;
  perform pg_temp.vale(n = 1, 'la llave dice de quién es');

  -- 4. La clave solo sale para el agente de la misma empresa.
  perform pg_temp.como('agente-a');
  select count(*) into n from app.credencial_clave(v_id) where trabajador_id = 'tra-1' and clave = 'k1';
  perform pg_temp.vale(n = 1, 'el servicio revisa el QR');
  perform pg_temp.vale(app.credencial_trabajador(v_id) = 'tra-1', 'el servicio sabe de quién es');
  perform pg_temp.como('agente-b');
  select count(*) into n from app.credencial_clave(v_id);
  perform pg_temp.vale(n = 0, 'otra empresa no saca la clave');
  perform pg_temp.como('jefa');
  select count(*) into n from app.credencial_clave(v_id);
  perform pg_temp.vale(n = 0, 'una persona no saca la clave');

  -- 5. Anular corta el acceso, y solo en la empresa propia.
  perform pg_temp.como('ajena');
  perform pg_temp.falla($q$ delete from public.credencial where trabajador_id = 'tra-1' $q$, 'nadie anula la de otra empresa');
  perform pg_temp.como('jefa');
  delete from public.credencial where trabajador_id = 'tra-1';
  perform pg_temp.como('agente');
  select count(*) into n from app.credencial_de('l1');
  perform pg_temp.vale(n = 0, 'anulada, la llave no sirve');

  raise notice 'TODO OK: credencial del trabajador';
end $$;

rollback;
