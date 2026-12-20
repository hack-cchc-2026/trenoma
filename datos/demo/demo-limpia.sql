-- Demo limpia: una empresa ficticia nueva para un ensayo o para la demo, sin el ruido de las pruebas.
--
-- Por qué una empresa nueva y no "limpiar" una vieja: el registro no se borra nunca (db/migrations/0001),
-- así que una obra usada queda usada. Cada ensayo parte de cero con su propia empresa, y la de la demo
-- se crea la misma mañana.
--
-- Qué deja (todo ficticio):
--   - Empresa "<nombre> (ficticia)" con el proyecto y la obra Edificio Los Aromos copiados del seed:
--     recintos con su plano, partidas, 5 cuadrillas y 9 trabajadores con su ficha.
--   - Asistencia de hoy: todos marcaron llegada menos H. Paredes.
--   - El celular del trabajador que hará la demo va en una sola persona (P. Salas, de terminaciones, si
--     no se dice otra). Así, para la esquina del tabique saltada en el estar del D-201 el agente elige a
--     P. Salas: está en la obra, es de terminaciones y es el único de su cuadrilla con celular. Para
--     ensayar la baranda (obra gruesa), pasar 'J. Reyes' como tercer dato.
--   - Dos hallazgos cerrados de los días anteriores, con su registro, para que Registro e Indicadores no
--     partan vacíos. Ninguno queda abierto: lo único abierto en la demo es lo que se reporte en vivo.
--     P-201, el baño del 204, el estar del 201 y la escalera ESC-2 quedan libres.
--   - Dos invitaciones de un solo uso: Carla Muñoz (jefa de obra, administra) y Pedro Soto (capataz).
--
-- Cómo se usa (Supabase → SQL Editor, después de db/migrations y datos/seed.sql):
--   1. Pegar este archivo completo.
--   2. Cambiar la última línea: el nombre de la empresa y, si se va a probar WhatsApp, el celular de
--      quien hará de trabajador con el formato '+56 9 1234 5678' (sin celular, null). El tercer dato es
--      a qué trabajador se le pone ese celular: 'P. Salas' para la demo.
--   3. Correr. El resultado trae los enlaces de invitación y la línea de KAPSO_NUMEROS.
-- Pasos después de correrlo: docs/guion-demo.md, "Preparar la demo".
--
-- Se puede correr las veces que se quiera: cada vez crea otra empresa. Las anteriores quedan, sin molestar.

begin;

create or replace function pg_temp.dia(hace integer, hora time) returns timestamptz language sql stable as $$
  select (((now() at time zone 'America/Santiago')::date - hace) + hora) at time zone 'America/Santiago'
$$;

create or replace function pg_temp.demo_limpia(p_nombre text, p_celular text default null, p_trabajador text default 'P. Salas')
returns table (paso text, valor text)
language plpgsql as $$
declare
  c_modelo constant text := 'aaaaaaaa-0000-4000-8000-000000000002';
  v_emp text;
  v_obra text;
  v_capataz text;
  v_jefa text;
  v_h1 text;
  v_h2 text;
  v_jefa_inv text;
  v_capataz_inv text;
begin
  if not exists (select 1 from public.obra where id = c_modelo) then
    raise exception 'Falta datos/seed.sql: no está la obra modelo Edificio Los Aromos';
  end if;
  if p_celular is not null and p_celular !~ '^\+56 9 [0-9]{4} [0-9]{4}$' then
    raise exception 'El celular va como ''+56 9 1234 5678''';
  end if;

  insert into public.empresa (nombre) values (trim(p_nombre) || ' (ficticia)') returning id into v_emp;
  perform app.copiar_obra_de_ejemplo(v_emp);
  select id into v_obra from public.obra where empresa_id = v_emp;
  update public.obra set nombre = 'Edificio Los Aromos' where id = v_obra;
  update public.proyecto set nombre = 'Edificio Los Aromos', descripcion = 'Obra ficticia para la demo'
  where empresa_id = v_emp;

  -- Ficha de los trabajadores, igual que en el seed (RUT ficticios con dígito válido, sin celular).
  update public.trabajador t set rut = s.rut, cargo = s.cargo
  from public.trabajador s
  where t.empresa_id = v_emp and s.empresa_id = 'aaaaaaaa-0000-4000-8000-000000000001' and s.nombre = t.nombre;
  if p_celular is not null then
    update public.trabajador set telefono = p_celular where empresa_id = v_emp and nombre = p_trabajador;
    if not found then
      raise exception 'No hay un trabajador llamado %', p_trabajador;
    end if;
  end if;

  -- Llegada de hoy a las 08:00, menos H. Paredes.
  insert into public.asistencia (empresa_id, obra_id, trabajador_id, entrada, origen)
  select v_emp, v_obra, t.id, pg_temp.dia(0, '08:00'), 'app'
  from public.trabajador t where t.empresa_id = v_emp and t.nombre <> 'H. Paredes';

  -- Quienes reportaron y aprobaron lo de días anteriores. Sin cuenta y sin acceso (activo = false):
  -- no reciben avisos ni cuentan como jefa de obra.
  insert into public.usuario (empresa_id, nombre, email, rol, activo)
  values (v_emp, 'Ana Pérez', 'ana.perez.' || left(v_emp, 8) || '@demo.example', 'capataz', false)
  returning id into v_capataz;
  insert into public.usuario (empresa_id, nombre, email, rol, activo)
  values (v_emp, 'Rosa Díaz', 'rosa.diaz.' || left(v_emp, 8) || '@demo.example', 'jefa_obra', false)
  returning id into v_jefa;

  insert into public.hallazgo (empresa_id, obra_id, codigo, texto, recinto_id, tipo, partida_id, prioridad,
    solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id, cuadrilla_id, trabajador_id,
    estado, reportado_por, creado_en, aprobado_por, aprobado_en, cerrado_en)
  select v_emp, v_obra, 'H-001', 'Enchufe del dormitorio 1 del 102 quedó chueco',
    (select id from public.recinto where obra_id = v_obra and codigo = 'D-102-D1'), 'Enchufe mal instalado',
    (select id from public.partida where obra_id = v_obra and especialidad = 'electrica' order by codigo limit 1), 'verde',
    'Cortar el circuito, soltar la caja, nivelarla según el plano y volver a fijarla. Probar el enchufe al terminar.',
    c.id, t.id, c.id, t.id, 'cerrado', v_capataz, pg_temp.dia(2, '15:20'), v_jefa, pg_temp.dia(2, '16:05'), pg_temp.dia(1, '11:15')
  from public.cuadrilla c join public.trabajador t on t.cuadrilla_id = c.id
  where c.obra_id = v_obra and c.especialidad = 'electrica' and t.nombre = 'L. Vega'
  returning id into v_h1;

  insert into public.hallazgo (empresa_id, obra_id, codigo, texto, recinto_id, tipo, partida_id, prioridad,
    solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id, cuadrilla_id, trabajador_id,
    estado, reportado_por, creado_en, aprobado_por, aprobado_en, cerrado_en)
  select v_emp, v_obra, 'H-002', 'Gotea el cielo del baño del 101, parece que viene del baño de arriba',
    (select id from public.recinto where obra_id = v_obra and codigo = 'D-101-B'), 'Filtración',
    (select id from public.partida where obra_id = v_obra and especialidad = 'sanitaria' order by codigo limit 1), 'amarillo',
    'Cortar el agua del baño de arriba, buscar por dónde pasa el agua y rehacer el sello de la descarga. Probar con agua antes de cerrar el cielo.',
    c.id, t.id, c.id, t.id, 'cerrado', v_capataz, pg_temp.dia(1, '09:10'), v_jefa, pg_temp.dia(1, '09:40'), pg_temp.dia(1, '17:30')
  from public.cuadrilla c join public.trabajador t on t.cuadrilla_id = c.id
  where c.obra_id = v_obra and c.especialidad = 'sanitaria' and t.nombre = 'M. Rojas'
  returning id into v_h2;

  -- Se cargaron sin sesión: el registro automático no corrió y se escribe aquí, con sus fechas.
  insert into public.registro (empresa_id, obra_id, hallazgo_id, quien_tipo, accion, que, cuando)
  select h.empresa_id, h.obra_id, h.id, 'agente', 'proponer', 'propuso ' || h.codigo, h.creado_en
  from public.hallazgo h where h.id in (v_h1, v_h2);
  insert into public.registro (empresa_id, obra_id, hallazgo_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que, cuando)
  select h.empresa_id, h.obra_id, h.id, 'persona', v_jefa, 'Rosa Díaz', 'jefa_obra', a.accion::public.accion_registro,
         a.verbo || ' ' || h.codigo, case a.accion when 'aprobar' then h.aprobado_en else h.cerrado_en end
  from public.hallazgo h cross join (values ('aprobar', 'aprobó'), ('cerrar', 'cerró')) as a (accion, verbo)
  where h.id in (v_h1, v_h2);

  v_jefa_inv := app.nueva_invitacion(v_emp, 'Carla Muñoz', 'jefa_obra', true);
  v_capataz_inv := app.nueva_invitacion(v_emp, 'Pedro Soto', 'capataz', false);

  return query values
    ('empresa', v_emp),
    ('obra', v_obra),
    ('1. jefa de obra (Carla Muñoz)', '/crear-cuenta?invitacion=' || v_jefa_inv),
    ('2. capataz (Pedro Soto)', '/crear-cuenta?invitacion=' || v_capataz_inv),
    ('KAPSO_NUMEROS (si se prueba WhatsApp)', '1544859468706509=' || v_emp || '/15559501851'),
    (p_trabajador, coalesce('celular ' || p_celular, 'sin celular: no recibirá WhatsApp'));
end;
$$;

-- Cambiar aquí el nombre, el celular de quien hará de trabajador (o null) y a quién se le pone.
select * from pg_temp.demo_limpia('Constructora Los Andes', null, 'P. Salas');

commit;
