-- Prueba de 0012: registro sin escritura a mano, columnas del hallazgo que no cambian y responsable
-- de la autonomía. Deshace todo al terminar.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/candados.sql

begin;

insert into public.empresa (id, nombre) values ('emp-a', 'A (ficticia)');
insert into public.proyecto (id, empresa_id, nombre) values ('pro-a', 'emp-a', 'Proyecto A');
insert into public.obra (id, empresa_id, nombre, proyecto_id) values ('obra-a', 'emp-a', 'Obra A', 'pro-a');
insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('usr-jefa', 'emp-a', 'Carla', 'c@a.test', 'jefa_obra'), ('usr-cap', 'emp-a', 'Pedro', 'p@a.test', 'capataz'),
  ('usr-bod', 'emp-a', 'Raúl', 'r@a.test', 'bodeguero'), ('usr-ot', 'emp-a', 'Tomás', 't@a.test', 'oficina_tecnica'),
  ('usr-adm', 'emp-a', 'Ana', 'a@a.test', 'administrador_contrato');
insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad) values ('cua-a', 'emp-a', 'obra-a', 'Sanitaria', 'sanitaria');
insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values ('tra-1', 'emp-a', 'cua-a', 'M. Rojas'), ('tra-2', 'emp-a', 'cua-a', 'S. Fuentes');
insert into public.hallazgo (id, empresa_id, obra_id, codigo, texto, foto_url, tipo, prioridad, solucion_propuesta, reportado_por,
                             cuadrilla_propuesta_id, trabajador_propuesto_id, creado_en) values
  ('h-1', 'emp-a', 'obra-a', 'H-101', 'Gotea el cielo', 'emp-a/obra-a/h1.jpg', 'Filtración', 'amarillo', 'Sellar', 'usr-cap',
   'cua-a', 'tra-1', now() - interval '10 days');

create function pg_temp.como(p_id text, p_rol text, p_empresa text default 'emp-a') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated',
    'app_metadata', json_build_object('empresa_id', p_empresa, 'rol', p_rol))::text, true)
$$;
-- Tiene que fallar con error (no basta con que no toque filas).
create function pg_temp.error(p_sql text, p_que text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then return;
  end;
  raise exception 'FALLA: %', p_que;
end $$;
create function pg_temp.vale(p boolean, p_que text) returns void language plpgsql as $$
begin
  if p is not true then raise exception 'FALLA: %', p_que; end if;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;

do $$

begin
  -- 1. Nadie escribe el registro a mano, ni siquiera "generar_plano" a nombre propio.
  perform pg_temp.como('usr-ot', 'oficina_tecnica');
  perform pg_temp.error($q$ insert into public.registro (empresa_id, obra_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que, cuando)
    values ('emp-a', 'obra-a', 'persona', 'usr-ot', 'Carla Muñoz', 'jefa_obra', 'generar_plano', 'aprobó H-009', now() - interval '3 days') $q$,
    'oficina técnica no escribe el registro a mano');
  perform pg_temp.como('usr-jefa', 'jefa_obra');
  perform pg_temp.error($q$ insert into public.registro (empresa_id, obra_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que)
    values ('emp-a', 'obra-a', 'persona', 'usr-jefa', 'Carla', 'jefa_obra', 'generar_plano', 'generó el plano') $q$,
    'la jefa tampoco');

  -- 2. La jefa no cambia la fecha del reporte, la frase, la foto ni la propuesta.
  perform pg_temp.error($q$ update public.hallazgo set creado_en = now() where id = 'h-1' $q$, 'no cambia creado_en');
  perform pg_temp.error($q$ update public.hallazgo set texto = 'otro texto' where id = 'h-1' $q$, 'no cambia la frase del capataz');
  perform pg_temp.error($q$ update public.hallazgo set foto_url = 'otra.jpg' where id = 'h-1' $q$, 'no cambia la foto');
  perform pg_temp.error($q$ update public.hallazgo set solucion_propuesta = 'otra' where id = 'h-1' $q$, 'no cambia la solución propuesta');
  perform pg_temp.error($q$ update public.hallazgo set aprobado_por = 'usr-bod' where id = 'h-1' $q$, 'no elige quién aprobó');
  perform pg_temp.vale(exists (select 1 from public.hallazgo where id = 'h-1' and texto = 'Gotea el cielo' and foto_url = 'emp-a/obra-a/h1.jpg'
    and creado_en < now() - interval '9 days'), 'el hallazgo sigue igual');

  -- …y sí puede hacer lo que hacen la web y el agente: decidir, cambiar prioridad, ubicar, deshacer.
  update public.hallazgo set prioridad = 'rojo' where id = 'h-1';
  update public.hallazgo set estado = 'modificado', motivo_decision = 'Está en obra', cuadrilla_id = 'cua-a', trabajador_id = 'tra-2' where id = 'h-1';
  perform pg_temp.vale(exists (select 1 from public.hallazgo where id = 'h-1' and estado = 'modificado' and prioridad = 'rojo'
    and aprobado_por = 'usr-jefa' and trabajador_id = 'tra-2'), 'la jefa decide como antes');
  update public.hallazgo set estado = 'propuesto' where id = 'h-1';
  update public.hallazgo set manual = true, recinto_id = null, punto = null, partida_id = null where id = 'h-1';
  update public.hallazgo set estado = 'aprobado' where id = 'h-1';
  update public.hallazgo set estado = 'cerrado' where id = 'h-1';
  perform pg_temp.vale(exists (select 1 from public.hallazgo where id = 'h-1' and estado = 'cerrado' and cerrado_en is not null), 'cierra como antes');

  -- 3. Quien responde por la autonomía es la jefa que la activa, y no se cambia por fuera.
  update public.obra set autonomia = 'por_color' where id = 'obra-a';
  perform pg_temp.vale((select autonomia_por from public.obra where id = 'obra-a') = 'usr-jefa', 'responde la jefa que la activó');
  update public.obra set autonomia_por = 'usr-bod' where id = 'obra-a';
  perform pg_temp.vale((select autonomia_por from public.obra where id = 'obra-a') = 'usr-jefa', 'no se cambia el responsable sin cambiar la autonomía');
  update public.obra set agente_pausado = true, agente_motivo = 'Revisión' where id = 'obra-a';
  perform pg_temp.vale((select autonomia_por from public.obra where id = 'obra-a') = 'usr-jefa', 'pausar no cambia el responsable');

  -- Quien crea una construcción no la deja con autonomía a nombre de otra persona.
  perform pg_temp.como('usr-adm', 'administrador_contrato');
  perform pg_temp.error($q$ insert into public.obra (id, empresa_id, nombre, proyecto_id, autonomia, autonomia_por)
    values ('obra-a2', 'emp-a', 'Obra A2', 'pro-a', 'por_color', 'usr-bod') $q$, 'no crea una obra con autonomía a nombre de bodega');
  insert into public.obra (id, empresa_id, nombre, proyecto_id) values ('obra-a3', 'emp-a', 'Obra A3', 'pro-a');
  perform pg_temp.vale(exists (select 1 from public.obra where id = 'obra-a3' and autonomia = 'apagado' and autonomia_por is null), 'crear una obra sigue igual');

end;
$$;

reset role;

-- Sin sesión (SQL Editor): la autonomía tampoco queda a nombre de alguien que no es jefa.
do $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform pg_temp.error($q$ update public.obra set autonomia = 'aprobacion', autonomia_por = 'usr-cap' where id = 'obra-a' $q$,
    'el responsable es siempre una jefa de obra');
  perform pg_temp.vale(
    (select prosrc from pg_proc where oid = 'app.gestiona_proyectos()'::regprocedure) is not null
    and exists (select 1 from pg_proc where oid = 'app.gestiona_proyectos()'::regprocedure and proconfig @> array['search_path=""']),
    'gestiona_proyectos con search_path fijo');

  raise notice 'TODO OK: candados de registro, hallazgo y autonomía';
end;
$$;

rollback;
