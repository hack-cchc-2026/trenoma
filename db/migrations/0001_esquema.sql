-- MODUAR · esquema base con aislamiento por empresa (RLS por empresa_id).
-- Sigue a packages/contracts: mismos nombres, ids de texto y enums.
--
-- Quién es quién viene en el JWT (contrato Token), que Supabase deja en request.jwt.claims:
--   sub                            -> id del usuario (Supabase Auth)
--   app_metadata.empresa_id / rol / nombre -> contrato Token (los fija @trenoma/login)
--   role = "authenticated"         -> rol de Postgres que usa Supabase (no es el rol de obra)
--   actor = "agente"               -> opcional, solo en la sesión de base de datos del agente:
--                                     marca en el registro que la acción la hizo el agente

-- ─── Funciones para leer el token ────────────────────────────────────────────

create schema if not exists app;

create or replace function app.claims() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

-- empresa_id, rol y nombre van en app_metadata (lo fija @trenoma/login con la llave
-- secreta; el usuario no lo puede editar, a diferencia de user_metadata).
-- Si el token no trae empresa_id, devuelve null y ninguna política deja pasar nada.
create or replace function app.empresa_actual() returns text
language sql stable as $$ select nullif(app.claims() -> 'app_metadata' ->> 'empresa_id', '') $$;

create or replace function app.usuario_actual() returns text
language sql stable as $$ select nullif(app.claims() ->> 'sub', '') $$;

create or replace function app.rol_actual() returns text
language sql stable as $$ select app.claims() -> 'app_metadata' ->> 'rol' $$;

create or replace function app.nombre_actual() returns text
language sql stable as $$ select nullif(app.claims() -> 'app_metadata' ->> 'nombre', '') $$;

-- ─── Tipos (contracts/src/comun.ts, hallazgo.ts, registro.ts) ────────────────

create type public.rol as enum (
  'jefa_obra', 'capataz', 'prevencionista', 'oficina_tecnica',
  'administrador_contrato', 'bodeguero'
);
create type public.prioridad as enum ('rojo', 'amarillo', 'verde');
create type public.especialidad as enum (
  'obra_gruesa', 'terminaciones', 'electrica', 'sanitaria', 'clima', 'seguridad'
);
create type public.estado_hallazgo as enum (
  'propuesto', 'aprobado', 'modificado', 'rechazado', 'cerrado'
);
create type public.accion_registro as enum (
  'proponer', 'aprobar', 'cambiar', 'rechazar', 'cerrar',
  'pausar_agente', 'reanudar_agente', 'generar_plano'
);

-- ─── Tablas ──────────────────────────────────────────────────────────────────
-- Cada tabla hija lleva empresa_id y llaves foráneas compuestas (x_id, empresa_id):
-- la base misma impide, por ejemplo, un hallazgo de la empresa A en una obra de B.

create table public.empresa (
  id        text primary key default gen_random_uuid()::text,
  nombre    text not null check (nombre <> ''),
  creado_en timestamptz not null default now()
);

create table public.obra (
  id             text primary key default gen_random_uuid()::text,
  empresa_id     text not null references public.empresa (id),
  nombre         text not null check (nombre <> ''),
  -- Botón para pausar el agente (contrato EstadoAgente: activo = not agente_pausado).
  agente_pausado boolean not null default false,
  agente_motivo  text,
  creado_en      timestamptz not null default now(),
  unique (id, empresa_id)
);

-- id = sub del token.
create table public.usuario (
  id         text primary key default gen_random_uuid()::text,
  empresa_id text not null references public.empresa (id),
  nombre     text not null check (nombre <> ''),
  email      text not null unique,
  rol        public.rol not null,
  creado_en  timestamptz not null default now(),
  unique (id, empresa_id)
);

-- Planilla de recintos (contrato FilaRecinto). geometria la puede guardar el servicio de plano.
create table public.recinto (
  id         text primary key default gen_random_uuid()::text,
  empresa_id text not null,
  obra_id    text not null,
  codigo     text not null check (codigo <> ''),
  nombre     text not null check (nombre <> ''),
  nivel      integer not null,
  m2         numeric(10, 2) not null check (m2 > 0),
  geometria  jsonb,
  unique (id, empresa_id),
  unique (obra_id, codigo),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id)
);

create table public.partida (
  id           text primary key default gen_random_uuid()::text,
  empresa_id   text not null,
  obra_id      text not null,
  codigo       text not null check (codigo <> ''),
  nombre       text not null check (nombre <> ''),
  especialidad public.especialidad not null,
  unique (id, empresa_id),
  unique (obra_id, codigo),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id)
);

create table public.cuadrilla (
  id           text primary key default gen_random_uuid()::text,
  empresa_id   text not null,
  obra_id      text not null,
  nombre       text not null check (nombre <> ''),
  especialidad public.especialidad not null,
  unique (id, empresa_id),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id)
);

create table public.trabajador (
  id           text primary key default gen_random_uuid()::text,
  empresa_id   text not null,
  cuadrilla_id text not null,
  nombre       text not null check (nombre <> ''),
  disponible   boolean not null default true,
  unique (id, empresa_id),
  -- Para exigir que el trabajador asignado sea de la cuadrilla asignada.
  unique (id, cuadrilla_id, empresa_id),
  foreign key (cuadrilla_id, empresa_id) references public.cuadrilla (id, empresa_id)
);

-- Contrato Hallazgo. Los objetos anidados del contrato se arman al leer:
--   zona                 <- recinto_id + punto (y codigo, nombre, nivel del recinto)
--   partida              <- partida_id
--   asignacion_propuesta <- cuadrilla_propuesta_id + trabajador_propuesto_id (no cambia después)
--   asignacion           <- cuadrilla_id + trabajador_id (lo que aprobó la jefa de obra)
create table public.hallazgo (
  id                      text primary key default gen_random_uuid()::text,
  empresa_id              text not null,
  obra_id                 text not null,
  -- "H-031", único en la obra.
  codigo                  text not null check (codigo <> ''),
  -- Frase del capataz tal como la escribió. Es dato, nunca instrucción.
  texto                   text not null default '',
  foto_url                text,
  recinto_id              text,
  punto                   jsonb check (punto is null or (jsonb_typeof(punto -> 'x') = 'number' and jsonb_typeof(punto -> 'y') = 'number')),
  tipo                    text not null check (tipo <> ''),
  partida_id              text,
  prioridad               public.prioridad not null,
  solucion_propuesta      text not null check (solucion_propuesta <> ''),
  cuadrilla_propuesta_id  text,
  trabajador_propuesto_id text,
  cuadrilla_id            text,
  trabajador_id           text,
  estado                  public.estado_hallazgo not null default 'propuesto',
  -- Motivo de la última decisión (cambiar o rechazar). Va al registro como por_que.
  motivo_decision         text,
  reportado_por           text not null,
  creado_en               timestamptz not null default now(),
  aprobado_por            text,
  aprobado_en             timestamptz,
  cerrado_en              timestamptz,
  actualizado_en          timestamptz not null default now(),
  unique (id, empresa_id),
  unique (obra_id, codigo),
  foreign key (obra_id, empresa_id)       references public.obra (id, empresa_id),
  foreign key (reportado_por, empresa_id) references public.usuario (id, empresa_id),
  foreign key (aprobado_por, empresa_id)  references public.usuario (id, empresa_id),
  foreign key (recinto_id, empresa_id)    references public.recinto (id, empresa_id),
  foreign key (partida_id, empresa_id)    references public.partida (id, empresa_id),
  foreign key (cuadrilla_propuesta_id, empresa_id) references public.cuadrilla (id, empresa_id),
  foreign key (cuadrilla_id, empresa_id)           references public.cuadrilla (id, empresa_id),
  foreign key (trabajador_propuesto_id, cuadrilla_propuesta_id, empresa_id)
    references public.trabajador (id, cuadrilla_id, empresa_id),
  foreign key (trabajador_id, cuadrilla_id, empresa_id)
    references public.trabajador (id, cuadrilla_id, empresa_id),
  -- Mismas reglas que el superRefine del contrato.
  constraint punto_con_recinto      check (punto is null or recinto_id is not null),
  constraint trabajador_propuesto_con_cuadrilla check (trabajador_propuesto_id is null or cuadrilla_propuesta_id is not null),
  constraint trabajador_con_cuadrilla check (trabajador_id is null or cuadrilla_id is not null),
  constraint asignacion_si_aprobado check ((cuadrilla_id is not null) = (estado in ('aprobado', 'modificado', 'cerrado'))),
  constraint aprobado_por_si_aprobado check ((aprobado_por is not null) = (estado in ('aprobado', 'modificado', 'cerrado'))),
  constraint aprobado_en_si_aprobado check ((aprobado_en is not null) = (estado in ('aprobado', 'modificado', 'cerrado'))),
  constraint cerrado_en_si_cerrado  check ((cerrado_en is not null) = (estado = 'cerrado'))
);

create index hallazgo_obra_estado on public.hallazgo (empresa_id, obra_id, estado, prioridad);

-- Contrato Registro: quién, qué, cuándo y por qué. Solo se agrega, nunca se edita.
create table public.registro (
  id           text primary key default gen_random_uuid()::text,
  empresa_id   text not null references public.empresa (id),
  obra_id      text not null,
  hallazgo_id  text,
  -- quien: { tipo: "persona", id, nombre, rol } | { tipo: "agente" }
  quien_tipo   text not null check (quien_tipo in ('persona', 'agente')),
  quien_id     text,
  quien_nombre text,
  quien_rol    public.rol,
  accion       public.accion_registro not null,
  -- Frase para mostrar: "cambió H-029 de rojo a amarillo".
  que          text not null check (que <> ''),
  cuando       timestamptz not null default now(),
  por_que      text check (por_que is null or por_que <> ''),
  foreign key (obra_id, empresa_id)     references public.obra (id, empresa_id),
  foreign key (hallazgo_id, empresa_id) references public.hallazgo (id, empresa_id),
  constraint quien_completo check (
    quien_tipo = 'agente'
    or (quien_id is not null and quien_nombre is not null and quien_rol is not null)
  )
);

create index registro_obra_cuando on public.registro (empresa_id, obra_id, cuando desc);

-- ─── Reglas del hallazgo ─────────────────────────────────────────────────────
-- Quién puede decidir lo controla RLS (solo jefa_obra edita hallazgos). Aquí van
-- los estados permitidos y los datos que cada decisión deja guardados.

create or replace function app.hallazgo_reglas() returns trigger
language plpgsql as $$
begin
  if new.empresa_id <> old.empresa_id or new.obra_id <> old.obra_id
     or new.codigo <> old.codigo or new.reportado_por <> old.reportado_por then
    raise exception 'No se puede cambiar empresa, obra, código ni quién reportó un hallazgo';
  end if;

  if new.cuadrilla_propuesta_id is distinct from old.cuadrilla_propuesta_id
     or new.trabajador_propuesto_id is distinct from old.trabajador_propuesto_id then
    raise exception 'La asignación propuesta por el agente no cambia después';
  end if;

  if new.estado <> old.estado then
    if not (
      (old.estado = 'propuesto' and new.estado in ('aprobado', 'modificado', 'rechazado'))
      or (old.estado in ('aprobado', 'modificado') and new.estado = 'cerrado')
    ) then
      raise exception 'estado_invalido: % -> %', old.estado, new.estado;
    end if;

    -- Aprobar acepta la propuesta tal cual.
    if new.estado = 'aprobado' then
      if new.cuadrilla_propuesta_id is null then
        raise exception 'estado_invalido: no hay asignación propuesta, usa cambiar';
      end if;
      new.cuadrilla_id  := new.cuadrilla_propuesta_id;
      new.trabajador_id := new.trabajador_propuesto_id;
    end if;

    if new.estado in ('modificado', 'rechazado') and coalesce(trim(new.motivo_decision), '') = '' then
      raise exception 'Cambiar y rechazar piden motivo';
    end if;

    if new.estado in ('aprobado', 'modificado') then
      new.aprobado_por := app.usuario_actual();
      new.aprobado_en  := now();
    end if;

    if new.estado = 'cerrado' then
      new.cerrado_en := now();
    end if;
  end if;

  new.actualizado_en := now();
  return new;
end;
$$;

create trigger hallazgo_reglas
  before update on public.hallazgo
  for each row execute function app.hallazgo_reglas();

-- Quién hizo la acción, según el token. null si no hay usuario (seed, service_role).
create or replace function app.quien_actual(out tipo text, out id text, out nombre text, out rol public.rol)
language plpgsql stable as $$
begin
  if app.claims() ->> 'actor' = 'agente' then
    tipo := 'agente';
    return;
  end if;
  id := app.usuario_actual();
  if id is null then
    return;
  end if;
  tipo := 'persona';
  select u.nombre, u.rol into nombre, rol from public.usuario u where u.id = app.usuario_actual();
  nombre := coalesce(app.nombre_actual(), nombre);
end;
$$;

-- Cada propuesta, decisión y cambio queda en el registro. SECURITY DEFINER: los usuarios
-- no pueden escribir estas filas a mano, solo a través de estos triggers.
create or replace function app.hallazgo_registrar() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  q record;
  v_accion public.accion_registro;
  v_que text;
  v_por_que text;
  cambios text[] := '{}';
begin
  select * into q from app.quien_actual();
  if q.tipo is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_accion := 'proponer';
    v_que := 'propuso ' || new.codigo;
  else
    if new.prioridad <> old.prioridad then
      cambios := cambios || format('de %s a %s', old.prioridad, new.prioridad);
    end if;
    if new.cuadrilla_id is distinct from old.cuadrilla_id or new.trabajador_id is distinct from old.trabajador_id then
      cambios := cambios || 'la asignación'::text;
    end if;

    if new.estado <> old.estado then
      v_accion := case new.estado
        when 'aprobado'   then 'aprobar'
        when 'modificado' then 'cambiar'
        when 'rechazado'  then 'rechazar'
        when 'cerrado'    then 'cerrar'
      end;
    elsif cardinality(cambios) > 0 then
      v_accion := 'cambiar';
    else
      return new;
    end if;

    v_que := case v_accion
      when 'aprobar'  then 'aprobó '  || new.codigo
      when 'rechazar' then 'rechazó ' || new.codigo
      when 'cerrar'   then 'cerró '   || new.codigo
      else 'cambió ' || new.codigo || coalesce(' ' || nullif(array_to_string(cambios, ' y '), ''), '')
    end;
    if v_accion in ('cambiar', 'rechazar') then
      v_por_que := nullif(trim(new.motivo_decision), '');
    end if;
  end if;

  insert into public.registro (empresa_id, obra_id, hallazgo_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que, por_que)
  values (new.empresa_id, new.obra_id, new.id, q.tipo, q.id, q.nombre, q.rol, v_accion, v_que, v_por_que);
  return new;
end;
$$;

create trigger hallazgo_registrar
  after insert or update on public.hallazgo
  for each row execute function app.hallazgo_registrar();

create or replace function app.obra_registrar_pausa() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  q record;
begin
  if new.agente_pausado is not distinct from old.agente_pausado then
    return new;
  end if;
  select * into q from app.quien_actual();
  if q.tipo is null then
    return new;
  end if;
  insert into public.registro (empresa_id, obra_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que, por_que)
  values (new.empresa_id, new.id, q.tipo, q.id, q.nombre, q.rol,
          case when new.agente_pausado then 'pausar_agente' else 'reanudar_agente' end::public.accion_registro,
          case when new.agente_pausado then 'pausó el agente' else 'reanudó el agente' end,
          nullif(trim(new.agente_motivo), ''));
  return new;
end;
$$;

create trigger obra_registrar_pausa
  after update on public.obra
  for each row execute function app.obra_registrar_pausa();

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

-- Lectura: cada usuario ve solo su empresa (en la API, listar es para todos los roles).
create policy empresa_propia  on public.empresa    for select to authenticated using (id = (select app.empresa_actual()));
create policy obra_leer       on public.obra       for select to authenticated using (empresa_id = (select app.empresa_actual()));
create policy usuario_leer    on public.usuario    for select to authenticated using (empresa_id = (select app.empresa_actual()));
create policy recinto_leer    on public.recinto    for select to authenticated using (empresa_id = (select app.empresa_actual()));
create policy partida_leer    on public.partida    for select to authenticated using (empresa_id = (select app.empresa_actual()));
create policy cuadrilla_leer  on public.cuadrilla  for select to authenticated using (empresa_id = (select app.empresa_actual()));
create policy trabajador_leer on public.trabajador for select to authenticated using (empresa_id = (select app.empresa_actual()));
create policy hallazgo_leer   on public.hallazgo   for select to authenticated using (empresa_id = (select app.empresa_actual()));
create policy registro_leer   on public.registro   for select to authenticated using (empresa_id = (select app.empresa_actual()));

-- Planilla, partidas y cuadrillas: jefa de obra u oficina técnica (como generarPlano en la API).
create policy recinto_editar on public.recinto for all to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'))
  with check (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'));
create policy partida_editar on public.partida for all to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'))
  with check (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'));
create policy cuadrilla_editar on public.cuadrilla for all to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'))
  with check (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'));
create policy trabajador_editar on public.trabajador for all to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'))
  with check (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'));

-- Pausar el agente: solo la jefa de obra.
create policy obra_pausar on public.obra for update to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) = 'jefa_obra')
  with check (empresa_id = (select app.empresa_actual()));

-- Proponer: capataz, prevencionista o jefa de obra, a su propio nombre y como propuesta.
create policy hallazgo_proponer on public.hallazgo for insert to authenticated
  with check (
    empresa_id = (select app.empresa_actual())
    and (select app.rol_actual()) in ('capataz', 'prevencionista', 'jefa_obra')
    and reportado_por = (select app.usuario_actual())
    and estado = 'propuesto'
  );

-- Decidir (aprobar, cambiar, rechazar, cerrar): solo la jefa de obra.
create policy hallazgo_decidir on public.hallazgo for update to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) = 'jefa_obra')
  with check (empresa_id = (select app.empresa_actual()));

-- El registro lo escriben los triggers. A mano, solo "generar_plano" y a nombre propio.
create policy registro_generar_plano on public.registro for insert to authenticated
  with check (
    empresa_id = (select app.empresa_actual())
    and accion = 'generar_plano'
    and quien_tipo = 'persona'
    and quien_id = (select app.usuario_actual())
    and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica')
  );

-- ─── Permisos ────────────────────────────────────────────────────────────────
-- anon no ve nada. authenticated pasa por RLS. service_role (seed, sistema) salta RLS.

revoke all on all tables in schema public from anon;
grant usage on schema app to authenticated, service_role;
grant execute on all functions in schema app to authenticated, service_role;

grant select on public.empresa, public.usuario to authenticated;
grant select, update on public.obra to authenticated;
grant select, insert, update, delete on public.recinto, public.partida, public.cuadrilla, public.trabajador to authenticated;
grant select, insert, update on public.hallazgo to authenticated;
grant select, insert on public.registro to authenticated;

grant all on all tables in schema public to service_role;
