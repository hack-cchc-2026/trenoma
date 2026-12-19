-- MODUAR · gestión de proyectos (3.12).
-- Cada empresa tiene proyectos y cada proyecto, varias construcciones. Una construcción es
-- una fila de `obra` (con su plano, partidas, cuadrillas y hallazgos), así que nada de lo
-- anterior cambia: solo se agrega `proyecto` y `obra.proyecto_id`.
--
-- Mismo aislamiento que el resto: empresa_id en cada fila, llave compuesta
-- (proyecto_id, empresa_id) para que una obra no pueda colgar de un proyecto de otra empresa,
-- y RLS con app.empresa_actual().
-- Crean proyectos y construcciones la jefa de obra y el administrador de contrato.

create table public.proyecto (
  id          text primary key default gen_random_uuid()::text,
  empresa_id  text not null references public.empresa (id),
  nombre      text not null check (btrim(nombre) <> ''),
  -- "Ñuñoa, Santiago"
  ubicacion   text check (ubicacion is null or btrim(ubicacion) <> ''),
  descripcion text check (descripcion is null or btrim(descripcion) <> ''),
  creado_en   timestamptz not null default now(),
  unique (id, empresa_id),
  unique (empresa_id, nombre)
);

alter table public.obra add column proyecto_id text;
alter table public.obra
  add constraint obra_proyecto_fk foreign key (proyecto_id, empresa_id)
  references public.proyecto (id, empresa_id);
create index obra_proyecto_idx on public.obra (proyecto_id);

-- Obras que ya existían: cada empresa recibe un proyecto que las agrupa.
insert into public.proyecto (empresa_id, nombre)
select distinct empresa_id, 'Proyecto principal' from public.obra where proyecto_id is null
on conflict (empresa_id, nombre) do nothing;
update public.obra o set proyecto_id = p.id
from public.proyecto p
where o.proyecto_id is null and p.empresa_id = o.empresa_id and p.nombre = 'Proyecto principal';

-- ─── Reglas ──────────────────────────────────────────────────────────────────

create or replace function app.gestiona_proyectos() returns boolean
language sql stable as $$ select coalesce(app.rol_actual() in ('jefa_obra', 'administrador_contrato'), false) $$;

alter table public.proyecto enable row level security;

create policy proyecto_leer on public.proyecto for select to authenticated
  using (empresa_id = (select app.empresa_actual()));

create policy proyecto_crear on public.proyecto for insert to authenticated
  with check (empresa_id = (select app.empresa_actual()) and (select app.gestiona_proyectos()));

create policy proyecto_editar on public.proyecto for update to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.gestiona_proyectos()))
  with check (empresa_id = (select app.empresa_actual()));

-- Agregar una construcción: siempre dentro de un proyecto de la propia empresa (lo asegura
-- además la llave compuesta). Parte con el agente activo.
create policy obra_crear on public.obra for insert to authenticated
  with check (
    empresa_id = (select app.empresa_actual())
    and (select app.gestiona_proyectos())
    and proyecto_id is not null
    and agente_pausado = false
  );

grant select, insert, update on public.proyecto to authenticated;
grant insert on public.obra to authenticated;
grant execute on function app.gestiona_proyectos() to authenticated, service_role;
