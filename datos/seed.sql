-- Datos ficticios: 2 empresas, un proyecto con sus construcciones (obras) cada una, usuarios, partidas, cuadrillas y
-- planilla de recintos. Personas, empresas y direcciones son inventadas.
-- Se corre después de db/migrations. Se puede repetir: lo que ya existe no se toca, salvo los
-- recintos, que se corrigen para quedar igual que las planillas (código, nombre, piso y m²).
--
-- Ids fijos: aaaaaaaa-… es Andes Sur y bbbbbbbb-… es Biobío Norte.
-- 1 empresa · 2 obra · 3 proyecto · 1xx usuarios · 2xx partidas · 3xx cuadrillas · 4xx trabajadores · 5xx recintos

begin;

-- ─── Constructora Andes Sur (ficticia) ─────────────────────────────────────

insert into public.empresa (id, nombre) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Constructora Andes Sur (ficticia)')
on conflict do nothing;

insert into public.proyecto (id, empresa_id, nombre, ubicacion, descripcion) values
  ('aaaaaaaa-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'Condominio Los Aromos',
   'Ñuñoa, Santiago', 'Dos edificios de departamentos con subterráneo común')
on conflict do nothing;

insert into public.obra (id, empresa_id, nombre, proyecto_id) values
  ('aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Edificio Los Aromos',
   'aaaaaaaa-0000-4000-8000-000000000003')
on conflict do nothing;

insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000101', 'aaaaaaaa-0000-4000-8000-000000000001', 'Carla Muñoz', 'carla@andes-sur.example', 'jefa_obra'),
  ('aaaaaaaa-0000-4000-8000-000000000102', 'aaaaaaaa-0000-4000-8000-000000000001', 'Pedro Soto', 'pedro@andes-sur.example', 'capataz'),
  ('aaaaaaaa-0000-4000-8000-000000000103', 'aaaaaaaa-0000-4000-8000-000000000001', 'Inés Araya', 'ines@andes-sur.example', 'prevencionista'),
  ('aaaaaaaa-0000-4000-8000-000000000104', 'aaaaaaaa-0000-4000-8000-000000000001', 'Tomás Leiva', 'tomas@andes-sur.example', 'oficina_tecnica'),
  ('aaaaaaaa-0000-4000-8000-000000000105', 'aaaaaaaa-0000-4000-8000-000000000001', 'Elena Pizarro', 'elena@andes-sur.example', 'administrador_contrato'),
  ('aaaaaaaa-0000-4000-8000-000000000106', 'aaaaaaaa-0000-4000-8000-000000000001', 'Raúl Cortés', 'raul@andes-sur.example', 'bodeguero')
on conflict do nothing;

insert into public.partida (id, empresa_id, obra_id, codigo, nombre, especialidad) values
  ('aaaaaaaa-0000-4000-8000-000000000201', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '1.4.2', 'Protecciones colectivas', 'obra_gruesa'),
  ('aaaaaaaa-0000-4000-8000-000000000202', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '2.1.3', 'Reparación de hormigón', 'obra_gruesa'),
  ('aaaaaaaa-0000-4000-8000-000000000203', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '3.2.1', 'Impermeabilización', 'sanitaria'),
  ('aaaaaaaa-0000-4000-8000-000000000204', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '3.3.2', 'Redes de agua y alcantarillado', 'sanitaria'),
  ('aaaaaaaa-0000-4000-8000-000000000205', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '4.1.3', 'Cajas y enchufes', 'electrica'),
  ('aaaaaaaa-0000-4000-8000-000000000206', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '4.2.1', 'Tableros eléctricos', 'electrica'),
  ('aaaaaaaa-0000-4000-8000-000000000207', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '5.2.4', 'Sellos de ventanas', 'terminaciones'),
  ('aaaaaaaa-0000-4000-8000-000000000208', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '5.3.1', 'Pintura interior', 'terminaciones'),
  ('aaaaaaaa-0000-4000-8000-000000000209', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', '6.1.1', 'Ductos de extracción', 'clima')
on conflict do nothing;

insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad) values
  ('aaaaaaaa-0000-4000-8000-000000000301', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'Cuadrilla Obra gruesa 2', 'obra_gruesa'),
  ('aaaaaaaa-0000-4000-8000-000000000302', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'Cuadrilla Sanitaria 1', 'sanitaria'),
  ('aaaaaaaa-0000-4000-8000-000000000303', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'Cuadrilla Eléctrica', 'electrica'),
  ('aaaaaaaa-0000-4000-8000-000000000304', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'Cuadrilla Terminaciones', 'terminaciones'),
  ('aaaaaaaa-0000-4000-8000-000000000305', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'Cuadrilla Clima', 'clima')
on conflict do nothing;

insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values
  ('aaaaaaaa-0000-4000-8000-000000000401', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000301', 'J. Reyes'),
  ('aaaaaaaa-0000-4000-8000-000000000402', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000301', 'H. Paredes'),
  ('aaaaaaaa-0000-4000-8000-000000000403', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000302', 'M. Rojas'),
  ('aaaaaaaa-0000-4000-8000-000000000404', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000302', 'S. Fuentes'),
  ('aaaaaaaa-0000-4000-8000-000000000405', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000303', 'L. Vega'),
  ('aaaaaaaa-0000-4000-8000-000000000406', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000303', 'C. Núñez'),
  ('aaaaaaaa-0000-4000-8000-000000000407', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000304', 'P. Salas'),
  ('aaaaaaaa-0000-4000-8000-000000000408', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000304', 'V. Tapia'),
  ('aaaaaaaa-0000-4000-8000-000000000409', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000305', 'G. Molina')
on conflict do nothing;

-- Igual que datos/planilla-los-aromos.csv. Si la base tiene los códigos viejos (D-201 en el
-- piso 2, P-301, ESC-3), repetir el seed los corrige; los hallazgos siguen en el mismo recinto.
insert into public.recinto (id, empresa_id, obra_id, codigo, nombre, nivel, m2) values
  ('aaaaaaaa-0000-4000-8000-000000000501', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-101-E', 'D-101 · Estar', 1, 20),
  ('aaaaaaaa-0000-4000-8000-000000000502', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-101-B', 'D-101 · Baño', 1, 8),
  ('aaaaaaaa-0000-4000-8000-000000000503', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-102-D1', 'D-102 · Dormitorio 1', 1, 20),
  ('aaaaaaaa-0000-4000-8000-000000000504', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-102-B', 'D-102 · Baño', 1, 8),
  ('aaaaaaaa-0000-4000-8000-000000000505', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'P-101', 'Piso 1 · Pasillo P-101', 1, 17.25),
  ('aaaaaaaa-0000-4000-8000-000000000506', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'ESC-1', 'Piso 1 · Escalera', 1, 3.75),
  ('aaaaaaaa-0000-4000-8000-000000000507', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-104-E', 'D-104 · Estar', 1, 20),
  ('aaaaaaaa-0000-4000-8000-000000000508', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-104-B', 'D-104 · Baño', 1, 8),
  ('aaaaaaaa-0000-4000-8000-000000000509', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-103-D1', 'D-103 · Dormitorio 1', 1, 20),
  ('aaaaaaaa-0000-4000-8000-000000000510', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-103-B', 'D-103 · Baño', 1, 8),
  ('aaaaaaaa-0000-4000-8000-000000000511', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-201-E', 'D-201 · Estar', 2, 20),
  ('aaaaaaaa-0000-4000-8000-000000000512', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-201-B', 'D-201 · Baño', 2, 8),
  ('aaaaaaaa-0000-4000-8000-000000000513', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-202-D1', 'D-202 · Dormitorio 1', 2, 20),
  ('aaaaaaaa-0000-4000-8000-000000000514', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-202-B', 'D-202 · Baño', 2, 8),
  ('aaaaaaaa-0000-4000-8000-000000000515', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'P-201', 'Piso 2 · Pasillo P-201', 2, 17.25),
  ('aaaaaaaa-0000-4000-8000-000000000516', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'ESC-2', 'Piso 2 · Escalera', 2, 3.75),
  ('aaaaaaaa-0000-4000-8000-000000000517', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-204-E', 'D-204 · Estar', 2, 20),
  ('aaaaaaaa-0000-4000-8000-000000000518', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-204-B', 'D-204 · Baño', 2, 8),
  ('aaaaaaaa-0000-4000-8000-000000000519', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-203-D1', 'D-203 · Dormitorio 1', 2, 20),
  ('aaaaaaaa-0000-4000-8000-000000000520', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'D-203-B', 'D-203 · Baño', 2, 8)
on conflict (id) do update set codigo = excluded.codigo, nombre = excluded.nombre, nivel = excluded.nivel, m2 = excluded.m2;

-- ─── Constructora Biobío Norte (ficticia) ──────────────────────────────────

insert into public.empresa (id, nombre) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Constructora Biobío Norte (ficticia)')
on conflict do nothing;

insert into public.proyecto (id, empresa_id, nombre, ubicacion) values
  ('bbbbbbbb-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000001', 'Parque El Roble',
   'Chiguayante, Biobío')
on conflict do nothing;

insert into public.obra (id, empresa_id, nombre, proyecto_id) values
  ('bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000001', 'Condominio El Roble',
   'bbbbbbbb-0000-4000-8000-000000000003')
on conflict do nothing;

insert into public.usuario (id, empresa_id, nombre, email, rol) values
  ('bbbbbbbb-0000-4000-8000-000000000101', 'bbbbbbbb-0000-4000-8000-000000000001', 'Rosa Contreras', 'rosa@biobio-norte.example', 'jefa_obra'),
  ('bbbbbbbb-0000-4000-8000-000000000102', 'bbbbbbbb-0000-4000-8000-000000000001', 'Luis Espinoza', 'luis@biobio-norte.example', 'capataz'),
  ('bbbbbbbb-0000-4000-8000-000000000103', 'bbbbbbbb-0000-4000-8000-000000000001', 'Marta Saavedra', 'marta@biobio-norte.example', 'oficina_tecnica')
on conflict do nothing;

insert into public.partida (id, empresa_id, obra_id, codigo, nombre, especialidad) values
  ('bbbbbbbb-0000-4000-8000-000000000201', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '1.2.1', 'Barandas de escalera', 'obra_gruesa'),
  ('bbbbbbbb-0000-4000-8000-000000000202', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '2.3.1', 'Sobrecimientos', 'obra_gruesa'),
  ('bbbbbbbb-0000-4000-8000-000000000203', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '3.2.1', 'Alcantarillado domiciliario', 'sanitaria'),
  ('bbbbbbbb-0000-4000-8000-000000000204', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '4.1.1', 'Canalización eléctrica', 'electrica'),
  ('bbbbbbbb-0000-4000-8000-000000000205', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '5.1.2', 'Cerámica de baños', 'terminaciones'),
  ('bbbbbbbb-0000-4000-8000-000000000206', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '5.4.1', 'Puertas interiores', 'terminaciones'),
  ('bbbbbbbb-0000-4000-8000-000000000207', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', '6.2.1', 'Calefacción', 'clima')
on conflict do nothing;

insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad) values
  ('bbbbbbbb-0000-4000-8000-000000000301', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'Cuadrilla Albañilería', 'obra_gruesa'),
  ('bbbbbbbb-0000-4000-8000-000000000302', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'Cuadrilla Gasfitería', 'sanitaria'),
  ('bbbbbbbb-0000-4000-8000-000000000303', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'Cuadrilla Electricidad', 'electrica'),
  ('bbbbbbbb-0000-4000-8000-000000000304', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'Cuadrilla Terminaciones', 'terminaciones'),
  ('bbbbbbbb-0000-4000-8000-000000000305', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'Cuadrilla Calefacción', 'clima')
on conflict do nothing;

insert into public.trabajador (id, empresa_id, cuadrilla_id, nombre) values
  ('bbbbbbbb-0000-4000-8000-000000000401', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000301', 'F. Henríquez'),
  ('bbbbbbbb-0000-4000-8000-000000000402', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000301', 'N. Cárdenas'),
  ('bbbbbbbb-0000-4000-8000-000000000403', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000302', 'R. Alarcón'),
  ('bbbbbbbb-0000-4000-8000-000000000404', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000303', 'D. Sepúlveda'),
  ('bbbbbbbb-0000-4000-8000-000000000405', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000304', 'K. Inostroza'),
  ('bbbbbbbb-0000-4000-8000-000000000406', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000304', 'B. Ulloa'),
  ('bbbbbbbb-0000-4000-8000-000000000407', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000305', 'E. Burgos')
on conflict do nothing;

-- Igual que datos/planilla-el-roble.csv
insert into public.recinto (id, empresa_id, obra_id, codigo, nombre, nivel, m2) values
  ('bbbbbbbb-0000-4000-8000-000000000501', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-E', 'Casa 1 · Estar-comedor', 1, 20),
  ('bbbbbbbb-0000-4000-8000-000000000502', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-C', 'Casa 1 · Cocina', 1, 16),
  ('bbbbbbbb-0000-4000-8000-000000000503', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-B1', 'Casa 1 · Baño de visitas', 1, 6),
  ('bbbbbbbb-0000-4000-8000-000000000504', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-P1', 'Casa 1 · Pasillo', 1, 9),
  ('bbbbbbbb-0000-4000-8000-000000000505', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-D1', 'Casa 1 · Dormitorio 1', 1, 12),
  ('bbbbbbbb-0000-4000-8000-000000000506', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-D2', 'Casa 1 · Dormitorio 2', 2, 20),
  ('bbbbbbbb-0000-4000-8000-000000000507', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-D3', 'Casa 1 · Dormitorio 3', 2, 16),
  ('bbbbbbbb-0000-4000-8000-000000000508', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-B2', 'Casa 1 · Baño', 2, 6),
  ('bbbbbbbb-0000-4000-8000-000000000509', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-P2', 'Casa 1 · Pasillo', 2, 9),
  ('bbbbbbbb-0000-4000-8000-000000000510', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C1-ES', 'Casa 1 · Escritorio', 2, 12),
  ('bbbbbbbb-0000-4000-8000-000000000511', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-E', 'Casa 2 · Estar-comedor', 1, 20),
  ('bbbbbbbb-0000-4000-8000-000000000512', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-C', 'Casa 2 · Cocina', 1, 16),
  ('bbbbbbbb-0000-4000-8000-000000000513', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-B1', 'Casa 2 · Baño de visitas', 1, 6),
  ('bbbbbbbb-0000-4000-8000-000000000514', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-P1', 'Casa 2 · Pasillo', 1, 9),
  ('bbbbbbbb-0000-4000-8000-000000000515', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-D1', 'Casa 2 · Dormitorio 1', 1, 12),
  ('bbbbbbbb-0000-4000-8000-000000000516', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-D2', 'Casa 2 · Dormitorio 2', 2, 20),
  ('bbbbbbbb-0000-4000-8000-000000000517', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-D3', 'Casa 2 · Dormitorio 3', 2, 16),
  ('bbbbbbbb-0000-4000-8000-000000000518', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-B2', 'Casa 2 · Baño', 2, 6),
  ('bbbbbbbb-0000-4000-8000-000000000519', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-P2', 'Casa 2 · Pasillo', 2, 9),
  ('bbbbbbbb-0000-4000-8000-000000000520', 'bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'C2-ES', 'Casa 2 · Escritorio', 2, 12)
on conflict (id) do update set codigo = excluded.codigo, nombre = excluded.nombre, nivel = excluded.nivel, m2 = excluded.m2;

-- ─── Proyectos en una base que ya tenía las obras ──────────────────────────
-- 0007 agrupa las obras viejas en "Proyecto principal"; aquí pasan a su proyecto real.

update public.obra set proyecto_id = 'aaaaaaaa-0000-4000-8000-000000000003'
where id = 'aaaaaaaa-0000-4000-8000-000000000002';
update public.obra set proyecto_id = 'bbbbbbbb-0000-4000-8000-000000000003'
where id = 'bbbbbbbb-0000-4000-8000-000000000002';
delete from public.proyecto p
where p.nombre = 'Proyecto principal'
  and p.empresa_id in ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001')
  and not exists (select 1 from public.obra o where o.proyecto_id = p.id);

-- ─── Ficha de los trabajadores (0009) ──────────────────────────────────────
-- RUT ficticios con dígito verificador válido (la web lo exige al guardar). Solo llena
-- fichas vacías: si alguien ya la editó desde la web, no se pisa.

update public.trabajador t set rut = f.rut, cargo = f.cargo, telefono = f.telefono
from (values
  ('aaaaaaaa-0000-4000-8000-000000000401', '10.111.222-5', 'Maestro de obra gruesa', '+56 9 0000 0011'),
  ('aaaaaaaa-0000-4000-8000-000000000402', '10.222.333-0', 'Ayudante de obra gruesa', '+56 9 0000 0012'),
  ('aaaaaaaa-0000-4000-8000-000000000403', '10.333.444-6', 'Maestro gasfíter', '+56 9 0000 0013'),
  ('aaaaaaaa-0000-4000-8000-000000000404', '10.444.555-1', 'Ayudante gasfíter', '+56 9 0000 0014'),
  ('aaaaaaaa-0000-4000-8000-000000000405', '10.555.666-7', 'Maestro eléctrico', '+56 9 0000 0015'),
  ('aaaaaaaa-0000-4000-8000-000000000406', '10.666.777-2', 'Ayudante eléctrico', '+56 9 0000 0016'),
  ('aaaaaaaa-0000-4000-8000-000000000407', '10.777.888-8', 'Maestro de terminaciones', '+56 9 0000 0017'),
  ('aaaaaaaa-0000-4000-8000-000000000408', '10.888.999-3', 'Ceramista', '+56 9 0000 0018'),
  ('aaaaaaaa-0000-4000-8000-000000000409', '10.999.000-0', 'Técnico en climatización', '+56 9 0000 0019'),
  ('bbbbbbbb-0000-4000-8000-000000000401', '11.111.222-3', 'Maestro albañil', '+56 9 0000 0021'),
  ('bbbbbbbb-0000-4000-8000-000000000402', '11.222.333-9', 'Ayudante albañil', '+56 9 0000 0022'),
  ('bbbbbbbb-0000-4000-8000-000000000403', '11.333.444-4', 'Maestro gasfíter', '+56 9 0000 0023'),
  ('bbbbbbbb-0000-4000-8000-000000000404', '11.444.555-K', 'Maestro eléctrico', '+56 9 0000 0024'),
  ('bbbbbbbb-0000-4000-8000-000000000405', '11.555.666-5', 'Maestro de terminaciones', '+56 9 0000 0025'),
  ('bbbbbbbb-0000-4000-8000-000000000406', '11.666.777-0', 'Pintor', '+56 9 0000 0026'),
  ('bbbbbbbb-0000-4000-8000-000000000407', '11.777.888-6', 'Técnico en calefacción', '+56 9 0000 0027')
) f(id, rut, cargo, telefono)
where t.id = f.id and t.rut is null and t.cargo is null and t.telefono is null;

-- ─── Quién administra las cuentas (0008) ───────────────────────────────────

update public.usuario set administra = true
where id in ('aaaaaaaa-0000-4000-8000-000000000101', 'bbbbbbbb-0000-4000-8000-000000000101');

commit;
