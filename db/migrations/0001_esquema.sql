-- MODUAR · esquema base con aislamiento por empresa (RLS por empresa_id).
--
-- Quién es quién viene en el JWT, que Supabase deja en request.jwt.claims:
--   sub        -> id del usuario
--   empresa_id -> empresa a la que pertenece (todas las políticas filtran por esto)
--   rol        -> rol de obra (jefa_obra, capataz, ...). No confundir con "role",
--                 que es el rol de Postgres (authenticated) y lo usa Supabase.
--   actor      -> opcional: "agente" cuando la acción la hace el agente en nombre del usuario
--
-- Los ids de los enums son los mismos de packages/ui/src/lib/dominio.ts.

-- ─── Funciones para leer el token ────────────────────────────────────────────

create schema if not exists app;

create or replace function app.claims() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

-- Si el token no trae empresa_id, devuelve null y ninguna política deja pasar nada.
create or replace function app.empresa_actual() returns uuid
language sql stable as $$
  select nullif(app.claims() ->> 'empresa_id', '')::uuid
$$;

create or replace function app.usuario_actual() returns uuid
language sql stable as $$
  select nullif(app.claims() ->> 'sub', '')::uuid
$$;

create or replace function app.rol_actual() returns text
language sql stable as $$
  select app.claims() ->> 'rol'
$$;

-- ─── Tipos ───────────────────────────────────────────────────────────────────

create type public.rol as enum (
  'jefa_obra', 'capataz', 'prevencionista', 'oficina_tecnica',
  'administrador_contrato', 'bodeguero'
);
create type public.prioridad as enum ('rojo', 'amarillo', 'verde');
create type public.estado_hallazgo as enum (
  'propuesto', 'aprobado', 'modificado', 'rechazado', 'cerrado'
);
create type public.capa as enum (
  'arquitectura', 'estructura', 'electrica', 'sanitaria', 'clima'
);

-- ─── Tablas ──────────────────────────────────────────────────────────────────
-- Cada tabla hija lleva empresa_id y una llave foránea compuesta (x_id, empresa_id):
-- así la base misma impide, por ejemplo, un hallazgo de la empresa A en una obra de B.

create table public.empresa (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null,
  creado_en timestamptz not null default now()
);

create table public.obra (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresa (id),
  nombre         text not null,
  direccion      text,
  -- Botón para pausar el agente en esta obra.
  agente_pausado boolean not null default false,
  creado_en      timestamptz not null default now(),
  unique (id, empresa_id)
);

-- id = sub del JWT (o auth.users.id si se usa Supabase Auth).
create table public.usuario (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresa (id),
  nombre     text not null,
  email      text not null unique,
  rol        public.rol not null,
  creado_en  timestamptz not null default now(),
  unique (id, empresa_id)
);

-- Planilla de recintos: base del plano multicapa.
create table public.recinto (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id    uuid not null,
  codigo     text not null,
  nombre     text not null,
  piso       integer not null default 1,
  m2         numeric(10, 2) check (m2 is null or m2 > 0),
  -- Polígono y altura los calcula el servicio de plano; opcional aquí.
  geometria  jsonb,
  unique (id, empresa_id),
  unique (obra_id, codigo),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id)
);

create table public.partida (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null,
  obra_id     uuid not null,
  codigo      text not null,
  descripcion text not null,
  unidad      text,
  capa        public.capa,
  unique (id, empresa_id),
  unique (obra_id, codigo),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id)
);

create table public.cuadrilla (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null,
  obra_id      uuid not null,
  nombre       text not null,
  especialidad public.capa,
  unique (id, empresa_id),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id)
);

create table public.trabajador (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null,
  cuadrilla_id uuid not null,
  nombre       text not null,
  oficio       text,
  unique (id, empresa_id),
  foreign key (cuadrilla_id, empresa_id) references public.cuadrilla (id, empresa_id)
);

create table public.hallazgo (
  id                      uuid primary key default gen_random_uuid(),
  empresa_id              uuid not null,
  obra_id                 uuid not null,
  reportado_por           uuid,
  -- Ruta en Storage: fotos/<empresa_id>/<obra_id>/<archivo>
  foto_path               text,
  texto                   text not null,
  recinto_id              uuid,
  zona                    text,
  tipo                    text,
  capa                    public.capa,
  partida_id              uuid,
  prioridad               public.prioridad,
  -- Nivel de servicio: plazo según la prioridad (rojo hoy, amarillo esta semana).
  vence_en                timestamptz,
  solucion_propuesta      text,
  trabajador_propuesto_id uuid,
  cuadrilla_propuesta_id  uuid,
  estado                  public.estado_hallazgo not null default 'propuesto',
  aprobado_por            uuid,
  decidido_en             timestamptz,
  motivo_decision         text,
  creado_en               timestamptz not null default now(),
  actualizado_en          timestamptz not null default now(),
  unique (id, empresa_id),
  foreign key (obra_id, empresa_id)                 references public.obra (id, empresa_id),
  foreign key (reportado_por, empresa_id)           references public.usuario (id, empresa_id),
  foreign key (recinto_id, empresa_id)              references public.recinto (id, empresa_id),
  foreign key (partida_id, empresa_id)              references public.partida (id, empresa_id),
  foreign key (trabajador_propuesto_id, empresa_id) references public.trabajador (id, empresa_id),
  foreign key (cuadrilla_propuesta_id, empresa_id)  references public.cuadrilla (id, empresa_id),
  foreign key (aprobado_por, empresa_id)            references public.usuario (id, empresa_id)
);

create index hallazgo_obra_estado on public.hallazgo (empresa_id, obra_id, estado, prioridad);

-- Registro de acciones: quién, qué, cuándo y por qué. Solo se agrega, nunca se edita.
create table public.registro (
  id         bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresa (id),
  obra_id    uuid,
  actor      text not null default 'usuario' check (actor in ('usuario', 'agente', 'sistema')),
  actor_id   uuid,
  accion     text not null,
  entidad    text not null,
  entidad_id uuid,
  motivo     text,
  detalle    jsonb not null default '{}',
  creado_en  timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id)
);

create index registro_empresa_fecha on public.registro (empresa_id, creado_en desc);

-- ─── Reglas del hallazgo ─────────────────────────────────────────────────────
-- Solo la jefa de obra aprueba, cambia o rechaza, y cierra un rojo.
-- Se aplica a los usuarios (rol de Postgres "authenticated"); service_role y las
-- migraciones no pasan por aquí.

create or replace function app.hallazgo_reglas() returns trigger
language plpgsql as $$
declare
  es_usuario boolean := current_user = 'authenticated';
  es_jefa    boolean := app.rol_actual() = 'jefa_obra';
begin
  if new.empresa_id <> old.empresa_id or new.obra_id <> old.obra_id then
    raise exception 'No se puede mover un hallazgo de empresa u obra';
  end if;

  if new.estado <> old.estado then
    if not (
      (old.estado = 'propuesto' and new.estado in ('aprobado', 'modificado', 'rechazado'))
      or (old.estado in ('aprobado', 'modificado') and new.estado = 'cerrado')
    ) then
      raise exception 'Cambio de estado no permitido: % -> %', old.estado, new.estado;
    end if;

    if es_usuario and new.estado in ('aprobado', 'modificado', 'rechazado') and not es_jefa then
      raise exception 'Solo la jefa de obra aprueba, cambia o rechaza un hallazgo';
    end if;

    if es_usuario and new.estado = 'cerrado' and old.prioridad = 'rojo' and not es_jefa then
      raise exception 'Solo la jefa de obra cierra un hallazgo rojo';
    end if;

    if new.estado in ('aprobado', 'modificado', 'rechazado') then
      new.aprobado_por := coalesce(app.usuario_actual(), new.aprobado_por);
      new.decidido_en  := now();
    end if;
  elsif es_usuario and old.estado <> 'propuesto' and not es_jefa and (
    new.prioridad is distinct from old.prioridad
    or new.trabajador_propuesto_id is distinct from old.trabajador_propuesto_id
    or new.cuadrilla_propuesta_id is distinct from old.cuadrilla_propuesta_id
  ) then
    raise exception 'Solo la jefa de obra cambia prioridad o trabajador de un hallazgo ya decidido';
  end if;

  new.actualizado_en := now();
  return new;
end;
$$;

create trigger hallazgo_reglas
  before update on public.hallazgo
  for each row execute function app.hallazgo_reglas();

-- Cada creación y cambio de estado de un hallazgo queda en el registro.
create or replace function app.hallazgo_registrar() returns trigger
language plpgsql as $$
declare
  v_actor text := coalesce(nullif(app.claims() ->> 'actor', ''), case when current_user = 'authenticated' then 'usuario' else 'sistema' end);
begin
  if v_actor not in ('usuario', 'agente', 'sistema') then
    v_actor := 'usuario';
  end if;

  if tg_op = 'INSERT' then
    insert into public.registro (empresa_id, obra_id, actor, actor_id, accion, entidad, entidad_id, detalle)
    values (new.empresa_id, new.obra_id, v_actor, app.usuario_actual(), 'crear_hallazgo', 'hallazgo', new.id,
            jsonb_build_object('prioridad', new.prioridad, 'estado', new.estado));
  elsif new.estado <> old.estado
     or new.prioridad is distinct from old.prioridad
     or new.trabajador_propuesto_id is distinct from old.trabajador_propuesto_id then
    insert into public.registro (empresa_id, obra_id, actor, actor_id, accion, entidad, entidad_id, motivo, detalle)
    values (new.empresa_id, new.obra_id, v_actor, app.usuario_actual(),
            case when new.estado <> old.estado then new.estado::text else 'cambiar_hallazgo' end,
            'hallazgo', new.id, new.motivo_decision,
            jsonb_build_object(
              'antes',   jsonb_build_object('estado', old.estado, 'prioridad', old.prioridad, 'trabajador', old.trabajador_propuesto_id),
              'despues', jsonb_build_object('estado', new.estado, 'prioridad', new.prioridad, 'trabajador', new.trabajador_propuesto_id)));
  end if;
  return new;
end;
$$;

create trigger hallazgo_registrar
  after insert or update on public.hallazgo
  for each row execute function app.hallazgo_registrar();

-- El registro no se edita ni se borra, ni siquiera con service_role.
create or replace function app.registro_inmutable() returns trigger
language plpgsql as $$
begin
  raise exception 'El registro de acciones no se modifica ni se borra';
end;
$$;

create trigger registro_inmutable
  before update or delete on public.registro
  for each row execute function app.registro_inmutable();

-- Pausar o reanudar el agente también queda registrado.
create or replace function app.obra_registrar_pausa() returns trigger
language plpgsql as $$
begin
  if new.agente_pausado is distinct from old.agente_pausado then
    insert into public.registro (empresa_id, obra_id, actor, actor_id, accion, entidad, entidad_id)
    values (new.empresa_id, new.id, 'usuario', app.usuario_actual(),
            case when new.agente_pausado then 'pausar_agente' else 'reanudar_agente' end,
            'obra', new.id);
  end if;
  return new;
end;
$$;

create trigger obra_registrar_pausa
  after update on public.obra
  for each row execute function app.obra_registrar_pausa();

-- ─── RLS ─────────────────────────────────────────────────────────────────────

alter table public.empresa    enable row level security;
alter table public.obra       enable row level security;
alter table public.usuario    enable row level security;
alter table public.recinto    enable row level security;
alter table public.partida    enable row level security;
alter table public.cuadrilla  enable row level security;
alter table public.trabajador enable row level security;
alter table public.hallazgo   enable row level security;
alter table public.registro   enable row level security;

-- Lectura: cada usuario ve solo su empresa.
create policy empresa_propia    on public.empresa    for select to authenticated using (id = app.empresa_actual());
create policy obra_leer         on public.obra       for select to authenticated using (empresa_id = app.empresa_actual());
create policy usuario_leer      on public.usuario    for select to authenticated using (empresa_id = app.empresa_actual());
create policy recinto_leer      on public.recinto    for select to authenticated using (empresa_id = app.empresa_actual());
create policy partida_leer      on public.partida    for select to authenticated using (empresa_id = app.empresa_actual());
create policy cuadrilla_leer    on public.cuadrilla  for select to authenticated using (empresa_id = app.empresa_actual());
create policy trabajador_leer   on public.trabajador for select to authenticated using (empresa_id = app.empresa_actual());
create policy hallazgo_leer     on public.hallazgo   for select to authenticated using (empresa_id = app.empresa_actual());
create policy registro_leer     on public.registro   for select to authenticated using (empresa_id = app.empresa_actual());

-- Planilla, partidas y cuadrillas: las edita la jefa de obra o la oficina técnica.
create policy recinto_editar on public.recinto for all to authenticated
  using (empresa_id = app.empresa_actual() and app.rol_actual() in ('jefa_obra', 'oficina_tecnica'))
  with check (empresa_id = app.empresa_actual() and app.rol_actual() in ('jefa_obra', 'oficina_tecnica'));
create policy partida_editar on public.partida for all to authenticated
  using (empresa_id = app.empresa_actual() and app.rol_actual() in ('jefa_obra', 'oficina_tecnica'))
  with check (empresa_id = app.empresa_actual() and app.rol_actual() in ('jefa_obra', 'oficina_tecnica'));
create policy cuadrilla_editar on public.cuadrilla for all to authenticated
  using (empresa_id = app.empresa_actual() and app.rol_actual() in ('jefa_obra', 'oficina_tecnica'))
  with check (empresa_id = app.empresa_actual() and app.rol_actual() in ('jefa_obra', 'oficina_tecnica'));
create policy trabajador_editar on public.trabajador for all to authenticated
  using (empresa_id = app.empresa_actual() and app.rol_actual() in ('jefa_obra', 'oficina_tecnica'))
  with check (empresa_id = app.empresa_actual() and app.rol_actual() in ('jefa_obra', 'oficina_tecnica'));

-- Pausar el agente: solo la jefa de obra.
create policy obra_pausar on public.obra for update to authenticated
  using (empresa_id = app.empresa_actual() and app.rol_actual() = 'jefa_obra')
  with check (empresa_id = app.empresa_actual());

-- Hallazgos: cualquiera de la empresa reporta; las reglas de quién decide están en el trigger.
create policy hallazgo_crear on public.hallazgo for insert to authenticated
  with check (empresa_id = app.empresa_actual());
create policy hallazgo_editar on public.hallazgo for update to authenticated
  using (empresa_id = app.empresa_actual())
  with check (empresa_id = app.empresa_actual());

-- Registro: se agrega dentro de la propia empresa.
create policy registro_agregar on public.registro for insert to authenticated
  with check (empresa_id = app.empresa_actual());

-- ─── Permisos ────────────────────────────────────────────────────────────────
-- anon no ve nada. authenticated pasa por RLS. service_role (backend, seed) salta RLS.

revoke all on all tables in schema public from anon;
grant usage on schema app to authenticated, service_role;
grant execute on all functions in schema app to authenticated, service_role;

grant select on public.empresa, public.usuario to authenticated;
grant select, update on public.obra to authenticated;
grant select, insert, update, delete on public.recinto, public.partida, public.cuadrilla, public.trabajador to authenticated;
grant select, insert, update on public.hallazgo to authenticated;
grant select, insert on public.registro to authenticated;

grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to authenticated, service_role;
