-- MODUAR · sección DB: archivos de la empresa, compartirlos con personas y ficha del trabajador.
--
-- Quién ve qué archivo:
--   · la jefa de obra, el administrador de contrato y quien administra las cuentas ven todos los de su empresa;
--   · el resto ve los que subió y los que alguien le compartió (por ejemplo, su contrato).
-- Borran y cambian datos quien lo subió o quien ve todos. Compartir lo hace quien lo subió o quien ve todos.
--
-- El archivo va en Supabase Storage, bucket privado `archivos`, en <empresa_id>/<archivo_id>/<nombre>.
-- Primero se crea la fila (con su `ruta`) y después se sube: Storage deja subir solo a una ruta que ya tiene fila
-- de quien sube, y leer o borrar solo si la persona ve esa fila.
-- En el Postgres local (sin Supabase) no existe el esquema storage: la parte del bucket no hace nada.

-- ─── Quién ve todos los archivos ─────────────────────────────────────────────

create function app.ve_todos_archivos() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.rol_actual() in ('jefa_obra', 'administrador_contrato'), false)
    or exists (
      select 1 from public.usuario u
      where u.id = app.usuario_actual() and u.activo and u.administra
    )
$$;

-- ─── Archivos ────────────────────────────────────────────────────────────────

create table public.archivo (
  id            text primary key default gen_random_uuid()::text,
  empresa_id    text not null references public.empresa (id),
  -- null: es de toda la empresa, no de una construcción.
  obra_id       text,
  nombre        text not null check (length(trim(nombre)) between 1 and 200),
  -- Tipo MIME tal como lo informa el navegador ("application/pdf"). Vacío si no lo sabe.
  tipo          text not null default '' check (length(tipo) <= 150),
  -- Bytes. El bucket corta en 25 MB.
  peso          bigint not null check (peso between 0 and 26214400),
  carpeta       text not null default 'General' check (length(trim(carpeta)) between 1 and 60),
  ruta          text not null unique check (ruta like empresa_id || '/' || id || '/%'),
  subido_por    text not null,
  -- Opcional: el trabajador de la plantilla al que corresponde (contrato, examen, licencia…). No le da acceso.
  trabajador_id text,
  creado_en     timestamptz not null default now(),
  unique (id, empresa_id),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id) on delete set null (obra_id),
  foreign key (subido_por, empresa_id) references public.usuario (id, empresa_id),
  foreign key (trabajador_id, empresa_id) references public.trabajador (id, empresa_id) on delete set null (trabajador_id)
);
create index archivo_empresa_idx on public.archivo (empresa_id, creado_en desc);
create index archivo_subido_por_idx on public.archivo (subido_por);
create index archivo_trabajador_idx on public.archivo (trabajador_id) where trabajador_id is not null;

-- A quién se le compartió cada archivo. Solo personas activas de la misma empresa.
create table public.archivo_compartido (
  archivo_id     text not null,
  empresa_id     text not null,
  usuario_id     text not null,
  compartido_por text not null,
  creado_en      timestamptz not null default now(),
  primary key (archivo_id, usuario_id),
  foreign key (archivo_id, empresa_id) references public.archivo (id, empresa_id) on delete cascade,
  foreign key (usuario_id, empresa_id) references public.usuario (id, empresa_id),
  foreign key (compartido_por, empresa_id) references public.usuario (id, empresa_id)
);
create index archivo_compartido_usuario_idx on public.archivo_compartido (usuario_id);

-- Sin recursión entre las políticas de las dos tablas: estas funciones leen sin RLS, solo para quien llama.
create function app.archivo_es_mio(p_archivo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.archivo a
    where a.id = p_archivo and a.subido_por = app.usuario_actual() and a.empresa_id = app.empresa_actual()
  )
$$;

create function app.archivo_compartido_conmigo(p_archivo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.archivo_compartido c
    where c.archivo_id = p_archivo and c.usuario_id = app.usuario_actual() and c.empresa_id = app.empresa_actual()
  )
$$;

create function app.usuario_activo(p_usuario text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.usuario u where u.id = p_usuario and u.activo and u.empresa_id = app.empresa_actual()
  )
$$;

alter table public.archivo enable row level security;
alter table public.archivo_compartido enable row level security;

create policy archivo_leer on public.archivo for select to authenticated
  using (
    empresa_id = (select app.empresa_actual())
    and ((select app.ve_todos_archivos()) or subido_por = (select app.usuario_actual()) or app.archivo_compartido_conmigo(id))
  );

-- Todos los roles suben, siempre a su nombre y en su empresa.
create policy archivo_subir on public.archivo for insert to authenticated
  with check (empresa_id = (select app.empresa_actual()) and subido_por = (select app.usuario_actual()));

create policy archivo_editar on public.archivo for update to authenticated
  using (empresa_id = (select app.empresa_actual()) and ((select app.ve_todos_archivos()) or subido_por = (select app.usuario_actual())))
  with check (empresa_id = (select app.empresa_actual()));

create policy archivo_borrar on public.archivo for delete to authenticated
  using (empresa_id = (select app.empresa_actual()) and ((select app.ve_todos_archivos()) or subido_por = (select app.usuario_actual())));

create policy compartido_leer on public.archivo_compartido for select to authenticated
  using (
    empresa_id = (select app.empresa_actual())
    and (usuario_id = (select app.usuario_actual()) or (select app.ve_todos_archivos()) or app.archivo_es_mio(archivo_id))
  );

create policy compartido_crear on public.archivo_compartido for insert to authenticated
  with check (
    empresa_id = (select app.empresa_actual())
    and compartido_por = (select app.usuario_actual())
    and ((select app.ve_todos_archivos()) or app.archivo_es_mio(archivo_id))
    and app.usuario_activo(usuario_id)
  );

create policy compartido_quitar on public.archivo_compartido for delete to authenticated
  using (
    empresa_id = (select app.empresa_actual())
    and ((select app.ve_todos_archivos()) or app.archivo_es_mio(archivo_id) or compartido_por = (select app.usuario_actual()))
  );

-- Supabase da todo a authenticated por defecto: se deja solo lo que la app usa.
revoke all on public.archivo, public.archivo_compartido from authenticated, anon;
grant select, insert, delete on public.archivo to authenticated;
-- Lo que se puede cambiar después de subir. Ruta, peso, tipo, empresa y autor quedan fijos.
grant update (nombre, carpeta, obra_id, trabajador_id) on public.archivo to authenticated;
grant select, insert, delete on public.archivo_compartido to authenticated;
grant all on public.archivo, public.archivo_compartido to service_role;
grant execute on function app.ve_todos_archivos(), app.archivo_es_mio(text), app.archivo_compartido_conmigo(text), app.usuario_activo(text)
  to authenticated, service_role;

-- ─── Ficha del trabajador ────────────────────────────────────────────────────

alter table public.trabajador
  -- "12.345.678-5", con puntos y guion. Datos ficticios durante el hackathon.
  add column rut text check (rut ~ '^[0-9]{1,2}(\.[0-9]{3}){2}-[0-9kK]$'),
  add column cargo text check (length(trim(cargo)) between 1 and 80),
  -- "+56 9 1234 5678"
  add column telefono text check (telefono ~ '^\+56 9 [0-9]{4} [0-9]{4}$'),
  add column fecha_ingreso date;

create unique index trabajador_rut_unico on public.trabajador (empresa_id, upper(rut)) where rut is not null;

-- ─── Bucket en Supabase Storage ──────────────────────────────────────────────

do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'Sin esquema storage: se omite el bucket de archivos';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit)
  values ('archivos', 'archivos', false, 26214400)
  on conflict (id) do update set public = false, file_size_limit = 26214400;

  -- Leer (y firmar enlaces): solo si la persona ve la fila del archivo (las reglas de arriba).
  execute $p$
    create policy archivos_leer on storage.objects for select to authenticated
    using (bucket_id = 'archivos' and exists (select 1 from public.archivo a where a.ruta = name))
  $p$;

  -- Subir: solo a una ruta de su empresa que ya tiene fila a su nombre.
  execute $p$
    create policy archivos_subir on storage.objects for insert to authenticated
    with check (
      bucket_id = 'archivos'
      and (storage.foldername(name))[1] = app.empresa_actual()
      and exists (select 1 from public.archivo a where a.ruta = name and a.subido_por = app.usuario_actual())
    )
  $p$;

  -- Borrar: quien lo subió o quien ve todos.
  execute $p$
    create policy archivos_borrar on storage.objects for delete to authenticated
    using (
      bucket_id = 'archivos'
      and exists (
        select 1 from public.archivo a
        where a.ruta = name and (a.subido_por = app.usuario_actual() or app.ve_todos_archivos())
      )
    )
  $p$;
end;
$$;
