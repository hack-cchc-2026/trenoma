-- Prueba de 0010: límites del agente de fondo, autonomía, deshacer y separación entre empresas. Deshace todo al terminar.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/agente_vivo.sql

begin;

insert into public.empresa (id, nombre) values ('emp-a', 'A (ficticia)'), ('emp-b', 'B (ficticia)');
insert into public.obra (id, empresa_id, nombre) values ('obra-a', 'emp-a', 'Obra A'), ('obra-b', 'emp-b', 'Obra B');
insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('usr-jefa', 'emp-a', 'Carla', 'c@a.test', 'jefa_obra'), ('usr-cap', 'emp-a', 'Pedro', 'p@a.test', 'capataz'),
  ('usr-bod', 'emp-a', 'Raúl', 'r@a.test', 'bodeguero'), ('usr-b', 'emp-b', 'Rosa', 'r@b.test', 'jefa_obra');
insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad) values
  ('cua-a', 'emp-a', 'obra-a', 'Sanitaria', 'sanitaria'), ('cua-b', 'emp-b', 'obra-b', 'Sanitaria', 'sanitaria');
insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values
  ('tra-1', 'emp-a', 'cua-a', 'M. Rojas'), ('tra-2', 'emp-a', 'cua-a', 'S. Fuentes'), ('tra-b', 'emp-b', 'cua-b', 'X. Ajeno');
insert into public.hallazgo (id, empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por, cuadrilla_propuesta_id, trabajador_propuesto_id) values
  ('h-am',  'emp-a', 'obra-a', 'H-101', 'Filtración', 'amarillo', 'Sellar', 'usr-cap', 'cua-a', 'tra-1'),
  ('h-ro',  'emp-a', 'obra-a', 'H-102', 'Falta baranda', 'rojo', 'Instalar', 'usr-cap', 'cua-a', 'tra-1'),
  ('h-b',   'emp-b', 'obra-b', 'H-101', 'Filtración', 'amarillo', 'Sellar', 'usr-b', 'cua-b', 'tra-b');

create function pg_temp.como(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case p
    when 'agente' then '{"role":"authenticated","actor":"agente","app_metadata":{"empresa_id":"emp-a"}}'
    when 'agente-sin-empresa' then '{"role":"authenticated","actor":"agente"}'
    when 'agente-chat' then '{"sub":"usr-cap","role":"authenticated","actor":"agente","app_metadata":{"empresa_id":"emp-a","rol":"capataz"}}'
    when 'jefa' then '{"sub":"usr-jefa","role":"authenticated","app_metadata":{"empresa_id":"emp-a","rol":"jefa_obra"}}'
    when 'capataz' then '{"sub":"usr-cap","role":"authenticated","app_metadata":{"empresa_id":"emp-a","rol":"capataz"}}'
    when 'bodega' then '{"sub":"usr-bod","role":"authenticated","app_metadata":{"empresa_id":"emp-a","rol":"bodeguero"}}'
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
declare n integer; s text;
begin
  -- 1. Apagado: no asigna nada y no aparece entre las obras vivas.
  perform pg_temp.como('agente');
  perform pg_temp.falla($q$ update public.hallazgo set estado = 'aprobado' where id = 'h-am' $q$, 'apagado, el agente no asigna');
  perform pg_temp.como('agente-sin-empresa');
  select count(*) into n from app.obras_vivas() where obra_id in ('obra-a', 'obra-b');
  perform pg_temp.vale(n = 0, 'una obra apagada no se revisa');

  -- 2. La autonomía la pone solo la jefa.
  perform pg_temp.como('agente');
  perform pg_temp.falla($q$ update public.obra set autonomia = 'por_color' where id = 'obra-a' $q$, 'el agente no se da autonomía');
  perform pg_temp.como('capataz');
  perform pg_temp.falla($q$ update public.obra set autonomia = 'por_color' where id = 'obra-a' $q$, 'el capataz no da autonomía');
  perform pg_temp.como('jefa');
  update public.obra set autonomia = 'por_color' where id = 'obra-a';
  select autonomia_por into s from public.obra where id = 'obra-a';
  perform pg_temp.vale(s = 'usr-jefa', 'queda quién la activó');
  perform pg_temp.vale(exists (select 1 from public.registro where obra_id = 'obra-a' and accion = 'cambiar_autonomia' and quien_id = 'usr-jefa'), 'la autonomía queda en el registro');
  perform pg_temp.como('agente-sin-empresa');
  select string_agg(obra_id, ',') into s from app.obras_vivas() where obra_id in ('obra-a', 'obra-b');
  perform pg_temp.vale(s = 'obra-a', 'solo se revisa la obra con autonomía');
  perform pg_temp.como('jefa');
  perform pg_temp.vale((select count(*) from app.obras_vivas()) = 0, 'una persona no lista obras de otras empresas');

  -- 3. Por color: amarillo sí, rojo nunca.
  perform pg_temp.como('agente');
  update public.hallazgo set estado = 'modificado', cuadrilla_id = 'cua-a', trabajador_id = 'tra-2', motivo_decision = 'Está en obra' where id = 'h-am';
  perform pg_temp.vale(exists (select 1 from public.hallazgo where id = 'h-am' and estado = 'modificado' and asignado_por_agente and aprobado_por = 'usr-jefa'), 'asigna amarillo a nombre de quien dio la autonomía');
  perform pg_temp.vale(exists (select 1 from public.registro where hallazgo_id = 'h-am' and quien_tipo = 'agente' and que = 'asignó H-101 a S. Fuentes' and por_que = 'Está en obra'), 'el registro dice que fue el agente');
  perform pg_temp.falla($q$ update public.hallazgo set estado = 'aprobado' where id = 'h-ro' $q$, 'el agente no aprueba un rojo');
  perform pg_temp.falla($q$ update public.hallazgo set prioridad = 'verde' where id = 'h-ro' $q$, 'el agente no baja la prioridad');
  perform pg_temp.falla($q$ update public.hallazgo set estado = 'cerrado' where id = 'h-am' $q$, 'el agente no cierra');
  perform pg_temp.falla($q$ update public.hallazgo set estado = 'aprobado' where id = 'h-b' $q$, 'el agente no toca otra empresa');
  perform pg_temp.como('agente-chat');
  perform pg_temp.falla($q$ update public.hallazgo set estado = 'aprobado' where id = 'h-ro' $q$, 'el agente del chat no aprueba');

  -- 4. Deshacer: vuelve a la bandeja y el agente no insiste.
  perform pg_temp.como('jefa');
  update public.hallazgo set estado = 'propuesto' where id = 'h-am';
  perform pg_temp.vale(exists (select 1 from public.hallazgo where id = 'h-am' and manual and cuadrilla_id is null and aprobado_por is null), 'deshacer limpia la asignación');
  perform pg_temp.vale(exists (select 1 from public.registro where hallazgo_id = 'h-am' and accion = 'deshacer'), 'deshacer queda en el registro');
  perform pg_temp.como('agente');
  perform pg_temp.falla($q$ update public.hallazgo set estado = 'aprobado' where id = 'h-am' $q$, 'lo que deshizo la jefa, el agente no lo reasigna');

  -- 5. Asistencia, encargos, mensajes y pasos.
  insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen) values ('emp-a', 'obra-a', 'tra-1', 'whatsapp');
  perform pg_temp.falla($q$ insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen) values ('emp-a', 'obra-a', 'tra-1', 'whatsapp') $q$, 'una sola entrada abierta');
  insert into public.encargo (id, empresa_id, obra_id, hallazgo_id, cuadrilla_id, trabajador_id, tipo, estado, motivo)
  values ('enc-1', 'emp-a', 'obra-a', 'h-ro', 'cua-a', 'tra-1', 'reparar', 'por_aprobar', 'Está en obra');
  perform pg_temp.falla($q$ insert into public.encargo (empresa_id, obra_id, hallazgo_id, cuadrilla_id, trabajador_id, tipo, estado, motivo)
    values ('emp-a', 'obra-a', 'h-ro', 'cua-a', 'tra-2', 'reparar', 'en_fila', 'x') $q$, 'un solo encargo vigente por hallazgo');
  perform pg_temp.falla($q$ insert into public.mensaje_agente (empresa_id, obra_id, trabajador_id, texto) values ('emp-a', 'obra-a', 'tra-b', 'hola') $q$, 'no escribe a gente de otra empresa');
  insert into public.mensaje_agente (empresa_id, obra_id, trabajador_id, encargo_id, texto) values ('emp-a', 'obra-a', 'tra-1', 'enc-1', 'hola');
  insert into public.paso_agente (empresa_id, obra_id, hallazgo_id, clase, que) values ('emp-a', 'obra-a', 'h-ro', 'eligio', 'Eligió a M. Rojas');

  perform pg_temp.como('capataz');
  perform pg_temp.vale((select count(*) from public.en_obra where obra_id = 'obra-a') = 1, 'el capataz ve quién está en la obra');
  perform pg_temp.falla($q$ insert into public.paso_agente (empresa_id, obra_id, clase, que) values ('emp-a', 'obra-a', 'aviso', 'x') $q$, 'una persona no escribe pasos del agente');
  perform pg_temp.falla($q$ insert into public.mensaje_agente (empresa_id, obra_id, trabajador_id, texto) values ('emp-a', 'obra-a', 'tra-1', 'x') $q$, 'una persona no manda mensajes como el agente');
  perform pg_temp.falla($q$ update public.encargo set estado = 'en_fila' where id = 'enc-1' $q$, 'el capataz no aprueba encargos');
  perform pg_temp.falla($q$ insert into public.encargo (empresa_id, obra_id, hallazgo_id, cuadrilla_id, trabajador_id, tipo, estado, motivo)
    values ('emp-a', 'obra-a', 'h-am', 'cua-a', 'tra-2', 'reparar', 'en_fila', 'x') $q$, 'una persona no crea encargos a mano');
  perform pg_temp.falla($q$ insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen) values ('emp-a', 'obra-a', 'tra-2', 'whatsapp') $q$, 'una persona no marca llegada como si fuera WhatsApp');
  insert into public.asistencia (empresa_id, obra_id, trabajador_id, origen, registrada_por) values ('emp-a', 'obra-a', 'tra-2', 'app', 'usr-cap');
  perform pg_temp.como('bodega');
  perform pg_temp.vale((select count(*) from public.encargo) + (select count(*) from public.en_obra) = 0, 'bodega no ve encargos ni asistencia');
  perform pg_temp.como('ajena');
  perform pg_temp.vale(
    (select count(*) from public.encargo) + (select count(*) from public.asistencia) + (select count(*) from public.mensaje_agente) + (select count(*) from public.paso_agente) = 0,
    'otra empresa no ve nada');

  raise notice 'TODO OK: agente vivo';
end;
$$;

rollback;
