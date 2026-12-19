-- Prueba del código corto del hallazgo (0004). Deshace todo al terminar.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/codigo.sql

begin;

insert into public.empresa (id, nombre) values ('emp-a', 'Constructora A (ficticia)'), ('emp-b', 'Constructora B (ficticia)');
insert into public.obra (id, empresa_id, nombre) values
  ('obra-a', 'emp-a', 'Edificio Los Aromos'), ('obra-a2', 'emp-a', 'Torre Norte'), ('obra-b', 'emp-b', 'Condominio El Roble');
insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('usr-capataz-a', 'emp-a', 'Pedro Capataz', 'capataz@a.test', 'capataz'),
  ('usr-jefa-b',    'emp-b', 'Rosa Jefa',     'jefa@b.test',    'jefa_obra');
-- La empresa B ya tiene H-007: no debe influir en la numeración de A.
insert into public.hallazgo (empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por)
values ('emp-b', 'obra-b', 'H-007', 'Filtración', 'amarillo', 'Sellar junta', 'usr-jefa-b');

do $$
declare
  c text[];
begin
  -- Como el capataz de A, con RLS (no ve la obra de B).
  perform set_config('request.jwt.claims',
    '{"sub":"usr-capataz-a","role":"authenticated","app_metadata":{"empresa_id":"emp-a","rol":"capataz"}}', true);
  set local role authenticated;

  insert into public.hallazgo (empresa_id, obra_id, tipo, prioridad, solucion_propuesta, reportado_por) values
    ('emp-a', 'obra-a', 'Falta baranda', 'rojo', 'Instalar baranda', 'usr-capataz-a'),
    ('emp-a', 'obra-a', 'Aseo', 'verde', 'Barrer', 'usr-capataz-a');
  insert into public.hallazgo (empresa_id, obra_id, codigo, tipo, prioridad, solucion_propuesta, reportado_por) values
    ('emp-a', 'obra-a', '', 'Grieta', 'amarillo', 'Revisar', 'usr-capataz-a'),
    ('emp-a', 'obra-a', 'H-020', 'Importado', 'verde', 'Revisar', 'usr-capataz-a');
  insert into public.hallazgo (empresa_id, obra_id, tipo, prioridad, solucion_propuesta, reportado_por) values
    ('emp-a', 'obra-a', 'Después del importado', 'verde', 'Revisar', 'usr-capataz-a'),
    ('emp-a', 'obra-a2', 'Otra obra', 'verde', 'Revisar', 'usr-capataz-a');

  select array_agg(obra_id || ':' || codigo order by obra_id, codigo) into c from public.hallazgo;
  if c <> array['obra-a:H-001', 'obra-a:H-002', 'obra-a:H-003', 'obra-a:H-020', 'obra-a:H-021', 'obra-a2:H-001'] then
    raise exception 'FALLA: códigos inesperados %', c;
  end if;
  raise notice 'OK  correlativo por obra, respeta el código dado y no mira otra empresa';

  reset role;
  raise notice 'TODO OK: código corto del hallazgo';
end;
$$;

rollback;
