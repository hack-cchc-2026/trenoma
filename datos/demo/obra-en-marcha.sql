-- Obra en marcha (tarea 3.17): hallazgos, decisiones y registro ficticios para probar el agente y la app con datos,
-- no con una obra vacía. Se carga después de db/migrations y datos/seed.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f datos/demo/obra-en-marcha.sql
--
-- OJO: el registro no se borra nunca (db/migrations/0001). Cargarlo en una base es para siempre.
-- Las fechas se calculan desde el momento de la carga. Se puede repetir, pero lo que ya existe no se toca
-- (tampoco las fechas): para correrlas a "ahora" usa datos/demo/refrescar-fechas.sql.
--
-- Qué trae Edificio Los Aromos (Andes Sur): 16 hallazgos en todos los estados y plazos.
--   Por aprobar: H-009 (vencido), H-013 (sin nadie disponible), H-014 (rojo), H-015 (sin ubicar), H-016
--   En curso:    H-007 (rojo, vencido, cambiado por la jefa), H-008, H-010 (por vencer), H-011, H-012
--   Cerrados:    H-001, H-002 y H-003 a tiempo; H-004 y H-005 atrasados
--   Rechazado:   H-006
-- Quedan libres, para reportar en las pruebas: el pasillo P-201, el baño del 204, el estar del 201 y la escalera ESC-2.
-- El Roble (Biobío Norte) trae 2, para ver que no se mezclan.

begin;

-- Una hora de Chile hace tantos días.
create or replace function pg_temp.dia(hace integer, hora time) returns timestamptz language sql stable as $$
  select (((now() at time zone 'America/Santiago')::date - hace) + hora) at time zone 'America/Santiago'
$$;

-- Partidas para los tipos que no tenían: aseo, cerámicas y puertas.
insert into public.partida (id, empresa_id, obra_id, codigo, nombre, especialidad) values
  ('aaaaaaaa-0000-4000-8000-000000000210', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '1.5.1', 'Aseo y retiro de escombros', 'obra_gruesa'),
  ('aaaaaaaa-0000-4000-8000-000000000211', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '5.4.1', 'Cerámicas y pisos', 'terminaciones'),
  ('aaaaaaaa-0000-4000-8000-000000000212', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '5.5.1', 'Puertas y quincallería', 'terminaciones')
on conflict do nothing;

-- Sin gente disponible en clima y una persona menos en obra gruesa: el agente tiene que notarlo.
update public.trabajador set disponible = false
where id in ('aaaaaaaa-0000-4000-8000-000000000402', 'aaaaaaaa-0000-4000-8000-000000000409') and disponible
  and not exists (select 1 from public.hallazgo where id = 'aaaaaaaa-0000-4000-8000-000000000601');

-- Se cargan sin sesión: el registro automático no corre y se escribe abajo, con sus fechas.
insert into public.hallazgo (id, empresa_id, obra_id, codigo, texto,
   recinto_id, tipo, partida_id, prioridad,
   solucion_propuesta,
   cuadrilla_propuesta_id, trabajador_propuesto_id, cuadrilla_id, trabajador_id,
   estado, motivo_decision, reportado_por, creado_en, aprobado_por, aprobado_en, cerrado_en) values
  ('aaaaaaaa-0000-4000-8000-000000000601', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-001', 'Gotea el cielo del baño del 101, parece que viene del baño de arriba',
   'aaaaaaaa-0000-4000-8000-000000000502', 'Filtración', 'aaaaaaaa-0000-4000-8000-000000000203', 'amarillo',
   'Cortar el agua del baño de arriba, buscar por dónde pasa el agua y rehacer el sello de la descarga. Probar con agua antes de cerrar el cielo.',
   'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000403', 'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000403',
   'cerrado', null, 'aaaaaaaa-0000-4000-8000-000000000102', pg_temp.dia(11, '09:10'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(11, '10:05'), pg_temp.dia(7, '16:40')),
  ('aaaaaaaa-0000-4000-8000-000000000602', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-002', 'Escalera del piso 1 sin baranda en el descanso, sube gente a cada rato',
   'aaaaaaaa-0000-4000-8000-000000000506', 'Falta baranda', 'aaaaaaaa-0000-4000-8000-000000000201', 'rojo',
   'Cerrar la escalera y señalizar. Instalar la baranda provisoria con su rodapié, fijarla y revisar que no ceda antes de abrir el paso.',
   'aaaaaaaa-0000-4000-8000-000000000301', 'aaaaaaaa-0000-4000-8000-000000000401', 'aaaaaaaa-0000-4000-8000-000000000301', 'aaaaaaaa-0000-4000-8000-000000000401',
   'cerrado', null, 'aaaaaaaa-0000-4000-8000-000000000103', pg_temp.dia(10, '08:25'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(10, '08:31'), pg_temp.dia(10, '12:50')),
  ('aaaaaaaa-0000-4000-8000-000000000603', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-003', 'Enchufe del dormitorio 1 del 102 quedó chueco',
   'aaaaaaaa-0000-4000-8000-000000000503', 'Enchufe mal instalado', 'aaaaaaaa-0000-4000-8000-000000000205', 'verde',
   'Cortar el circuito, soltar la caja, nivelarla según el plano y volver a fijarla. Probar el enchufe al terminar.',
   'aaaaaaaa-0000-4000-8000-000000000303', 'aaaaaaaa-0000-4000-8000-000000000405', 'aaaaaaaa-0000-4000-8000-000000000303', 'aaaaaaaa-0000-4000-8000-000000000405',
   'cerrado', null, 'aaaaaaaa-0000-4000-8000-000000000102', pg_temp.dia(10, '15:20'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(10, '17:00'), pg_temp.dia(8, '11:15')),
  ('aaaaaaaa-0000-4000-8000-000000000604', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-004', 'La descarga del lavamanos del 104 quedó suelta, se mueve con la mano',
   'aaaaaaaa-0000-4000-8000-000000000508', 'Cañería dañada', 'aaaaaaaa-0000-4000-8000-000000000204', 'amarillo',
   'Cortar el agua del baño, cambiar la unión suelta y fijar la cañería al muro. Probar la descarga con agua antes de tapar.',
   'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000404', 'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000404',
   'cerrado', null, 'aaaaaaaa-0000-4000-8000-000000000102', pg_temp.dia(13, '11:40'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(12, '08:50'), pg_temp.dia(3, '17:30')),
  ('aaaaaaaa-0000-4000-8000-000000000605', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-005', 'Quedaron cables pelados en el cielo del baño del 201',
   'aaaaaaaa-0000-4000-8000-000000000512', 'Cable expuesto', 'aaaaaaaa-0000-4000-8000-000000000205', 'rojo',
   'Cortar la energía del circuito en el tablero y señalizar. Canalizar los cables, cerrar la caja y probar antes de dar la energía.',
   'aaaaaaaa-0000-4000-8000-000000000303', 'aaaaaaaa-0000-4000-8000-000000000406', 'aaaaaaaa-0000-4000-8000-000000000303', 'aaaaaaaa-0000-4000-8000-000000000406',
   'cerrado', null, 'aaaaaaaa-0000-4000-8000-000000000102', pg_temp.dia(6, '16:55'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(6, '17:20'), pg_temp.dia(5, '09:35')),
  ('aaaaaaaa-0000-4000-8000-000000000606', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-006', 'Muro del dormitorio 1 del 203 todo manchado',
   'aaaaaaaa-0000-4000-8000-000000000519', 'Mancha en muro', 'aaaaaaaa-0000-4000-8000-000000000208', 'verde',
   'Lijar la zona manchada y aplicar una mano de pintura.',
   'aaaaaaaa-0000-4000-8000-000000000304', 'aaaaaaaa-0000-4000-8000-000000000407', null, null,
   'rechazado', 'Es polvo de la pulida. Sale con la limpieza final.', 'aaaaaaaa-0000-4000-8000-000000000103', pg_temp.dia(6, '10:15'), null, null, null),
  ('aaaaaaaa-0000-4000-8000-000000000607', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-007', 'Está saliendo agua por el piso del baño del 203, pasa al piso de abajo',
   'aaaaaaaa-0000-4000-8000-000000000520', 'Filtración', 'aaaaaaaa-0000-4000-8000-000000000203', 'rojo',
   'Cortar el agua del baño, buscar el punto de la fuga y reponer la impermeabilización del piso.',
   'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000403', 'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000404',
   'modificado', 'Está mojando el tablero del piso 1. Va hoy y la ve S. Fuentes, que hizo ese baño.', 'aaaaaaaa-0000-4000-8000-000000000102', pg_temp.dia(2, '15:30'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(2, '15:52'), null),
  ('aaaaaaaa-0000-4000-8000-000000000608', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-008', 'Cerámica suelta al lado de la ducha en el baño del 202',
   'aaaaaaaa-0000-4000-8000-000000000514', 'Terminación dañada', 'aaaaaaaa-0000-4000-8000-000000000211', 'verde',
   'Retirar la cerámica suelta, limpiar la base y volver a pegarla. Revisar las de al lado golpeándolas.',
   'aaaaaaaa-0000-4000-8000-000000000304', 'aaaaaaaa-0000-4000-8000-000000000407', 'aaaaaaaa-0000-4000-8000-000000000304', 'aaaaaaaa-0000-4000-8000-000000000407',
   'aprobado', null, 'aaaaaaaa-0000-4000-8000-000000000102', pg_temp.dia(4, '12:05'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(4, '12:40'), null),
  ('aaaaaaaa-0000-4000-8000-000000000609', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-009', 'Grieta en el muro del estar del 204, va desde la puerta hasta el cielo',
   'aaaaaaaa-0000-4000-8000-000000000517', 'Grieta', 'aaaaaaaa-0000-4000-8000-000000000202', 'amarillo',
   'Marcar los extremos de la grieta con fecha para ver si crece y pedir a la oficina técnica que la revise. Reparar según lo que digan.',
   'aaaaaaaa-0000-4000-8000-000000000301', 'aaaaaaaa-0000-4000-8000-000000000402', null, null,
   'propuesto', null, 'aaaaaaaa-0000-4000-8000-000000000103', pg_temp.dia(8, '09:45'), null, null, null),
  ('aaaaaaaa-0000-4000-8000-000000000610', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-010', 'Cañería del baño del 103 golpea y vibra cuando dan el agua',
   'aaaaaaaa-0000-4000-8000-000000000510', 'Cañería dañada', 'aaaaaaaa-0000-4000-8000-000000000204', 'amarillo',
   'Cortar el agua, revisar las fijaciones de la cañería y poner las que faltan. Probar con agua antes de cerrar el shaft.',
   'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000404', 'aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000404',
   'aprobado', null, 'aaaaaaaa-0000-4000-8000-000000000102', now() - interval '150 hours', 'aaaaaaaa-0000-4000-8000-000000000101', now() - interval '148 hours', null),
  ('aaaaaaaa-0000-4000-8000-000000000611', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-011', 'Ventana del estar 101 sin sello abajo, se metió el agua con la lluvia',
   'aaaaaaaa-0000-4000-8000-000000000501', 'Ventana sin sello', 'aaaaaaaa-0000-4000-8000-000000000207', 'amarillo',
   'Secar el marco, retirar los restos de sello y volver a sellar todo el contorno. Probar con agua por fuera.',
   'aaaaaaaa-0000-4000-8000-000000000304', 'aaaaaaaa-0000-4000-8000-000000000408', 'aaaaaaaa-0000-4000-8000-000000000304', 'aaaaaaaa-0000-4000-8000-000000000408',
   'aprobado', null, 'aaaaaaaa-0000-4000-8000-000000000102', pg_temp.dia(2, '09:20'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(2, '10:10'), null),
  ('aaaaaaaa-0000-4000-8000-000000000612', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-012', 'Dejaron pallets en la escalera del piso 1, no se puede pasar con material',
   'aaaaaaaa-0000-4000-8000-000000000506', 'Paso obstruido', 'aaaaaaaa-0000-4000-8000-000000000210', 'amarillo',
   'Señalizar el paso, retirar los pallets al acopio y dejar la escalera despejada en todo su ancho.',
   'aaaaaaaa-0000-4000-8000-000000000301', 'aaaaaaaa-0000-4000-8000-000000000401', 'aaaaaaaa-0000-4000-8000-000000000301', 'aaaaaaaa-0000-4000-8000-000000000401',
   'aprobado', null, 'aaaaaaaa-0000-4000-8000-000000000103', pg_temp.dia(1, '17:40'), 'aaaaaaaa-0000-4000-8000-000000000101', pg_temp.dia(1, '18:05'), null),
  ('aaaaaaaa-0000-4000-8000-000000000613', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-013', 'Rejilla de ventilación suelta en el dormitorio 1 del 203',
   'aaaaaaaa-0000-4000-8000-000000000519', 'Ducto dañado', 'aaaaaaaa-0000-4000-8000-000000000209', 'verde',
   'Retirar la rejilla, revisar que el ducto esté bien unido y volver a fijarla.',
   'aaaaaaaa-0000-4000-8000-000000000305', null, null, null,
   'propuesto', null, 'aaaaaaaa-0000-4000-8000-000000000102', pg_temp.dia(1, '11:30'), null, null, null),
  ('aaaaaaaa-0000-4000-8000-000000000614', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-014', 'Cable pelado colgando en el dormitorio 1 del 102, al lado de la puerta',
   'aaaaaaaa-0000-4000-8000-000000000503', 'Cable expuesto', 'aaaaaaaa-0000-4000-8000-000000000205', 'rojo',
   'Cortar la energía del circuito y cerrar la pieza. Aislar el cable, canalizarlo y probar antes de dar la energía.',
   'aaaaaaaa-0000-4000-8000-000000000303', 'aaaaaaaa-0000-4000-8000-000000000405', null, null,
   'propuesto', null, 'aaaaaaaa-0000-4000-8000-000000000102', now() - interval '35 minutes', null, null, null),
  ('aaaaaaaa-0000-4000-8000-000000000615', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-015', 'Una ventana quedó sin sello y entra agua, no anoté en qué depto',
   null, 'Ventana sin sello', 'aaaaaaaa-0000-4000-8000-000000000207', 'amarillo',
   'Confirmar el departamento con el capataz. Retirar el sello malo y volver a sellar el contorno de la ventana.',
   'aaaaaaaa-0000-4000-8000-000000000304', 'aaaaaaaa-0000-4000-8000-000000000408', null, null,
   'propuesto', null, 'aaaaaaaa-0000-4000-8000-000000000102', now() - interval '150 minutes', null, null, null),
  ('aaaaaaaa-0000-4000-8000-000000000616', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'H-016', 'Falta la tapa de un interruptor en el estar del 204',
   'aaaaaaaa-0000-4000-8000-000000000517', 'Enchufe mal instalado', 'aaaaaaaa-0000-4000-8000-000000000205', 'verde',
   'Cortar el circuito, poner la tapa que falta y revisar que el interruptor quede firme.',
   'aaaaaaaa-0000-4000-8000-000000000303', 'aaaaaaaa-0000-4000-8000-000000000405', null, null,
   'propuesto', null, 'aaaaaaaa-0000-4000-8000-000000000102', now() - interval '95 minutes', null, null, null)
on conflict do nothing;

insert into public.hallazgo (id, empresa_id, obra_id, codigo, texto, recinto_id, tipo, partida_id, prioridad,
   solucion_propuesta, cuadrilla_propuesta_id, trabajador_propuesto_id, reportado_por, creado_en) values
  ('bbbbbbbb-0000-4000-8000-000000000601', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'H-001', 'Casa 1, baño de visitas: sale agua por la base del WC', 'bbbbbbbb-0000-4000-8000-000000000503', 'Filtración', 'bbbbbbbb-0000-4000-8000-000000000203', 'amarillo',
   'Cortar el agua del baño, cambiar el sello de la base y probar con agua antes de dejarlo en uso.', 'bbbbbbbb-0000-4000-8000-000000000302', 'bbbbbbbb-0000-4000-8000-000000000403', 'bbbbbbbb-0000-4000-8000-000000000102', pg_temp.dia(1, '10:20')),
  ('bbbbbbbb-0000-4000-8000-000000000602', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'H-002', 'Casa 2, escalera hacia el segundo piso sin baranda', 'bbbbbbbb-0000-4000-8000-000000000519', 'Falta baranda', 'bbbbbbbb-0000-4000-8000-000000000201', 'rojo',
   'Cerrar la escalera y señalizar. Instalar la baranda y revisar que no ceda antes de abrir.', 'bbbbbbbb-0000-4000-8000-000000000301', 'bbbbbbbb-0000-4000-8000-000000000401', 'bbbbbbbb-0000-4000-8000-000000000102', now() - interval '50 minutes')
on conflict do nothing;

-- ─── Registro, con las mismas frases que escribe la base ────────────────────

insert into public.registro (empresa_id, obra_id, hallazgo_id, quien_tipo, accion, que, cuando)
select h.empresa_id, h.obra_id, h.id, 'agente', 'proponer', 'propuso ' || h.codigo, h.creado_en
from public.hallazgo h
where (h.id like 'aaaaaaaa-0000-4000-8000-0000000006__' or h.id like 'bbbbbbbb-0000-4000-8000-0000000006__')
  and not exists (select 1 from public.registro r where r.hallazgo_id = h.id and r.accion = 'proponer');

insert into public.registro (empresa_id, obra_id, hallazgo_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que, cuando, por_que)
select h.empresa_id, h.obra_id, h.id, 'persona', u.id, u.nombre, u.rol, d.accion::public.accion_registro,
       case d.accion when 'aprobar' then 'aprobó ' when 'cambiar' then 'cambió ' when 'rechazar' then 'rechazó ' else 'cerró ' end
         || h.codigo || coalesce(' ' || d.cambios, ''),
       d.cuando, case when d.accion in ('cambiar', 'rechazar') then h.motivo_decision end
from (values
  ('H-001', 'aprobar', null::text, pg_temp.dia(11, '10:05')),
  ('H-001', 'cerrar', null, pg_temp.dia(7, '16:40')),
  ('H-002', 'aprobar', null, pg_temp.dia(10, '08:31')),
  ('H-002', 'cerrar', null, pg_temp.dia(10, '12:50')),
  ('H-003', 'aprobar', null, pg_temp.dia(10, '17:00')),
  ('H-003', 'cerrar', null, pg_temp.dia(8, '11:15')),
  ('H-004', 'aprobar', null, pg_temp.dia(12, '08:50')),
  ('H-004', 'cerrar', null, pg_temp.dia(3, '17:30')),
  ('H-005', 'aprobar', null, pg_temp.dia(6, '17:20')),
  ('H-005', 'cerrar', null, pg_temp.dia(5, '09:35')),
  ('H-006', 'rechazar', null::text, pg_temp.dia(6, '11:00')),
  ('H-007', 'cambiar', 'de amarillo a rojo y la asignación', pg_temp.dia(2, '15:52')),
  ('H-008', 'aprobar', null, pg_temp.dia(4, '12:40')),
  ('H-010', 'aprobar', null, now() - interval '148 hours'),
  ('H-011', 'aprobar', null, pg_temp.dia(2, '10:10')),
  ('H-012', 'aprobar', null, pg_temp.dia(1, '18:05'))
) as d (codigo, accion, cambios, cuando)
join public.hallazgo h on h.codigo = d.codigo and h.id like 'aaaaaaaa-0000-4000-8000-0000000006__'
join public.usuario u on u.id = 'aaaaaaaa-0000-4000-8000-000000000101'
where not exists (select 1 from public.registro r where r.hallazgo_id = h.id and r.accion::text = d.accion);

insert into public.registro (empresa_id, obra_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que, cuando, por_que)
select u.empresa_id, 'aaaaaaaa-0000-4000-8000-000000000002', 'persona', u.id, u.nombre, u.rol, p.accion::public.accion_registro, p.que, p.cuando, p.por_que
from (values
  ('pausar_agente', 'pausó el agente', pg_temp.dia(9, '18:30'), 'Visita de la inspección, mañana seguimos.'),
  ('reanudar_agente', 'reanudó el agente', pg_temp.dia(8, '08:00'), null)
) as p (accion, que, cuando, por_que)
join public.usuario u on u.id = 'aaaaaaaa-0000-4000-8000-000000000101'
where not exists (select 1 from public.registro r where r.obra_id = 'aaaaaaaa-0000-4000-8000-000000000002' and r.accion::text = p.accion);

commit;
