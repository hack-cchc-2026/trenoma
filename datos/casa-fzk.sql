-- Casa de 2 pisos (tarea 3.14): obra extra de Constructora Andes Sur para probar el agente de punta a punta.
-- Recintos = datos/planilla-casa-fzk.csv, sacada del modelo IFC "AC20-FZK-Haus" (KIT, Instituto de
-- Tecnología de Karlsruhe). Datos ficticios. No va en seed.sql: se carga aparte, después del seed.
--   psql "$DATABASE_URL" -f datos/casa-fzk.sql
-- Se puede correr varias veces (on conflict do nothing).

begin;

insert into public.proyecto (id, empresa_id, nombre, ubicacion, descripcion) values
  ('aaaaaaaa-0000-4000-8000-000000002001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Casa FZK', 'Lote de prueba', 'Casa de 2 pisos para probar el agente')
on conflict do nothing;

insert into public.obra (id, empresa_id, nombre, proyecto_id) values
  ('aaaaaaaa-0000-4000-8000-000000002002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Casa FZK', 'aaaaaaaa-0000-4000-8000-000000002001')
on conflict do nothing;

insert into public.partida (id, empresa_id, obra_id, codigo, nombre, especialidad) values
  ('aaaaaaaa-0000-4000-8000-000000002201', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', '1.1.1', 'Obra gruesa casa', 'obra_gruesa'),
  ('aaaaaaaa-0000-4000-8000-000000002202', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', '3.1.1', 'Impermeabilización de zonas húmedas', 'sanitaria'),
  ('aaaaaaaa-0000-4000-8000-000000002203', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', '3.2.1', 'Agua potable y alcantarillado', 'sanitaria'),
  ('aaaaaaaa-0000-4000-8000-000000002204', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', '4.1.1', 'Instalación eléctrica interior', 'electrica'),
  ('aaaaaaaa-0000-4000-8000-000000002205', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', '5.1.1', 'Revestimientos y pinturas', 'terminaciones')
on conflict do nothing;

insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad) values
  ('aaaaaaaa-0000-4000-8000-000000002301', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'Cuadrilla Casa Sanitaria', 'sanitaria'),
  ('aaaaaaaa-0000-4000-8000-000000002302', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'Cuadrilla Casa Eléctrica', 'electrica'),
  ('aaaaaaaa-0000-4000-8000-000000002303', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'Cuadrilla Casa Terminaciones', 'terminaciones')
on conflict do nothing;

insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values
  ('aaaaaaaa-0000-4000-8000-000000002401', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002301', 'P. Vergara'),
  ('aaaaaaaa-0000-4000-8000-000000002402', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002301', 'L. Toro'),
  ('aaaaaaaa-0000-4000-8000-000000002403', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002302', 'C. Bravo'),
  ('aaaaaaaa-0000-4000-8000-000000002404', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002303', 'A. Muñoz')
on conflict do nothing;

insert into public.recinto (id, empresa_id, obra_id, codigo, nombre, nivel, m2) values
  ('aaaaaaaa-0000-4000-8000-000000002501', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'C1-COC', 'Cocina', 1, 16.3),
  ('aaaaaaaa-0000-4000-8000-000000002502', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'C1-EST', 'Estar', 1, 25.2),
  ('aaaaaaaa-0000-4000-8000-000000002503', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'C1-PAS', 'Pasillo', 1, 12.4),
  ('aaaaaaaa-0000-4000-8000-000000002504', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'C1-OFI', 'Oficina', 1, 12.6),
  ('aaaaaaaa-0000-4000-8000-000000002505', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'C1-BAN', 'Baño', 1, 12.1),
  ('aaaaaaaa-0000-4000-8000-000000002506', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'C1-DOR', 'Dormitorio', 1, 21.4),
  ('aaaaaaaa-0000-4000-8000-000000002507', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000002002', 'C2-GAL', 'Galería', 2, 107.2)
on conflict do nothing;

commit;
