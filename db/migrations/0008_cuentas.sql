-- MODUAR · registro de cuentas, invitaciones y accesos (3.20).
--
-- Quien se registra sin invitación crea su empresa: entra como jefa de obra y la administra.
-- Quien administra invita al resto con un enlace de un solo uso, cambia roles y quita accesos.
--
-- La app no necesita la llave secreta: estas funciones corren como dueñas de la base (security definer), revisan
-- quién llama en la tabla `usuario` y dejan empresa y rol en app_metadata, que la persona no puede editar.
-- Los errores son códigos cortos (ver apps/web/src/lib/cuentas/reglas.ts).

alter table public.usuario
  -- Administra las cuentas de su empresa. Es aparte del rol de obra: no da permiso para aprobar.
  add column administra boolean not null default false,
  -- false: ya no entra ni ve nada, pero su nombre queda en hallazgos y registro.
  add column activo boolean not null default true;

update public.usuario set administra = true where rol = 'jefa_obra';

-- Las cuentas cambian solo por las funciones de abajo.
revoke insert, update, delete on public.usuario, public.empresa from authenticated;

-- ─── El acceso se revisa en la base, no solo en el token ─────────────────────
-- Un token dura hasta 1 hora. Con esto, quitar el acceso o cambiar el rol vale al tiro en todas las políticas.
-- Si la persona no tiene fila en `usuario`, manda el token, como antes.

create or replace function app.empresa_actual() returns text
language sql stable security definer set search_path = '' as $$
  select nullif(app.claims() -> 'app_metadata' ->> 'empresa_id', '')
  where not exists (
    select 1 from public.usuario u
    where u.id = app.usuario_actual()
      and (not u.activo or u.empresa_id is distinct from app.claims() -> 'app_metadata' ->> 'empresa_id')
  )
$$;

create or replace function app.rol_actual() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select u.rol::text from public.usuario u where u.id = app.usuario_actual()),
    app.claims() -> 'app_metadata' ->> 'rol'
  )
$$;

-- Cada persona ve su propia fila aunque le quiten el acceso: así la app puede decirle qué pasó.
create policy usuario_propio on public.usuario for select to authenticated
  using (id = (select app.usuario_actual()));

-- Empresa que administra la persona, o null. Se lee de la tabla. Nunca vale para el agente.
create function app.empresa_administrada() returns text
language sql stable security definer set search_path = '' as $$
  select u.empresa_id from public.usuario u
  where u.id = app.usuario_actual() and u.activo and u.administra
    and app.claims() ->> 'actor' is distinct from 'agente'
$$;

-- ─── Invitaciones ────────────────────────────────────────────────────────────

create table public.invitacion (
  id          text primary key default gen_random_uuid()::text,
  empresa_id  text not null references public.empresa (id),
  -- Solo la huella: quien lea la tabla no puede usar el enlace.
  codigo_hash text not null unique,
  -- Para quién es, como lo escribió quien invita: "Pedro, capataz torre A".
  para        text not null check (length(btrim(para)) between 2 and 80),
  rol         public.rol not null,
  administra  boolean not null default false,
  -- null si se creó desde el SQL Editor.
  creada_por  text,
  creado_en   timestamptz not null default now(),
  vence_en    timestamptz not null default now() + interval '7 days',
  usada_por   text,
  usada_en    timestamptz,
  foreign key (creada_por, empresa_id) references public.usuario (id, empresa_id),
  foreign key (usada_por, empresa_id)  references public.usuario (id, empresa_id),
  constraint usada_completa check ((usada_por is null) = (usada_en is null))
);
create index invitacion_empresa on public.invitacion (empresa_id, creado_en desc);

alter table public.invitacion enable row level security;
create policy invitacion_leer on public.invitacion for select to authenticated
  using (empresa_id = (select app.empresa_administrada()));

-- Supabase da permisos a las tablas nuevas por defecto: se quitan y se deja leer todo menos la huella.
revoke all on public.invitacion from anon, authenticated;
grant select (id, empresa_id, para, rol, administra, creada_por, creado_en, vence_en, usada_en) on public.invitacion to authenticated;
grant all on public.invitacion to service_role;

-- ─── Piezas internas (nadie las llama desde la app) ──────────────────────────

create function app.huella(p_codigo text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p_codigo, ''), 'UTF8')), 'hex')
$$;

-- Deja empresa, rol y nombre en el token de la persona (desde que se renueva). Sin acceso, los quita.
create function app.poner_en_token(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update auth.users a
  set raw_app_meta_data = case
    when u.activo then coalesce(a.raw_app_meta_data, '{}') || jsonb_build_object('empresa_id', u.empresa_id, 'rol', u.rol, 'nombre', u.nombre)
    else coalesce(a.raw_app_meta_data, '{}') - 'empresa_id' - 'rol'
  end
  from public.usuario u
  where u.id = p_id and a.id::text = p_id;
end;
$$;

-- Quién se está registrando: su id y su correo, que vienen en el token firmado por Supabase.
create function app.quien_se_registra(out id text, out email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  id := app.usuario_actual();
  email := lower(nullif(app.claims() ->> 'email', ''));
  if id is null or email is null or app.claims() ->> 'actor' = 'agente' then
    raise exception 'sin_sesion';
  end if;
  if exists (select 1 from public.usuario u where u.id = app.usuario_actual()) then
    raise exception 'ya_tiene_empresa';
  end if;
  if exists (select 1 from public.usuario u where lower(u.email) = lower(app.claims() ->> 'email')) then
    raise exception 'correo_usado';
  end if;
end;
$$;

create function app.nombre_valido(p_nombre text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if length(btrim(coalesce(p_nombre, ''))) not between 2 and 80 then
    raise exception 'nombre_invalido';
  end if;
  return btrim(p_nombre);
end;
$$;

-- Crea una invitación y devuelve el código, que se ve una sola vez. También sirve desde el SQL Editor para invitar a
-- la primera persona de una empresa que ya existe:
--   select app.nueva_invitacion('<empresa_id>', 'Carla', 'jefa_obra', true);
create function app.nueva_invitacion(p_empresa text, p_para text, p_rol public.rol, p_administra boolean, p_creada_por text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  -- Dos uuid v4: 244 bits al azar.
  v_codigo text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.invitacion (empresa_id, codigo_hash, para, rol, administra, creada_por)
  values (p_empresa, app.huella(v_codigo), app.nombre_valido(p_para), p_rol, coalesce(p_administra, false), p_creada_por);
  return v_codigo;
end;
$$;

-- Copia la obra ficticia del seed (Edificio Los Aromos) a una empresa nueva: recintos, partidas, cuadrillas y
-- trabajadores, sin hallazgos. Así se puede reportar desde el primer minuto. Si no está el seed, no hace nada.
create function app.copiar_obra_de_ejemplo(p_empresa text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c_modelo constant text := 'aaaaaaaa-0000-4000-8000-000000000002';
  v_proyecto text;
  v_obra text;
begin
  if not exists (select 1 from public.obra where id = c_modelo) then
    return;
  end if;
  insert into public.proyecto (empresa_id, nombre, descripcion)
  values (p_empresa, 'Proyecto de ejemplo', 'Datos ficticios para probar')
  returning id into v_proyecto;
  insert into public.obra (empresa_id, nombre, proyecto_id)
  select p_empresa, o.nombre || ' (ejemplo)', v_proyecto from public.obra o where o.id = c_modelo
  returning id into v_obra;

  insert into public.recinto (empresa_id, obra_id, codigo, nombre, nivel, m2, geometria)
  select p_empresa, v_obra, r.codigo, r.nombre, r.nivel, r.m2, r.geometria from public.recinto r where r.obra_id = c_modelo;
  insert into public.partida (empresa_id, obra_id, codigo, nombre, especialidad)
  select p_empresa, v_obra, p.codigo, p.nombre, p.especialidad from public.partida p where p.obra_id = c_modelo;
  -- El id nuevo sale del viejo: así cada trabajador queda en la copia de su cuadrilla.
  insert into public.cuadrilla (id, empresa_id, obra_id, nombre, especialidad)
  select md5(v_obra || c.id)::uuid::text, p_empresa, v_obra, c.nombre, c.especialidad from public.cuadrilla c where c.obra_id = c_modelo;
  insert into public.trabajador (empresa_id, cuadrilla_id, nombre)
  select p_empresa, md5(v_obra || c.id)::uuid::text, t.nombre
  from public.trabajador t join public.cuadrilla c on c.id = t.cuadrilla_id where c.obra_id = c_modelo;
end;
$$;

-- ─── Lo que llama la app ─────────────────────────────────────────────────────

-- Registro sin invitación: crea la empresa y deja a la persona como jefa de obra que administra.
create function public.crear_empresa(p_empresa text, p_nombre text, p_con_ejemplo boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q record;
  v_empresa text;
begin
  select * into q from app.quien_se_registra();
  insert into public.empresa (nombre) values (app.nombre_valido(p_empresa)) returning id into v_empresa;
  insert into public.usuario (id, empresa_id, nombre, email, rol, administra)
  values (q.id, v_empresa, app.nombre_valido(p_nombre), q.email, 'jefa_obra', true);
  perform app.poner_en_token(q.id);
  if p_con_ejemplo then
    perform app.copiar_obra_de_ejemplo(v_empresa);
  end if;
end;
$$;

-- A qué empresa y con qué rol invita un enlace. Sin filas si no existe, venció o ya se usó.
create function public.ver_invitacion(p_codigo text) returns table (empresa text, para text, rol public.rol, administra boolean)
language sql stable security definer set search_path = '' as $$
  select e.nombre, i.para, i.rol, i.administra
  from public.invitacion i join public.empresa e on e.id = i.empresa_id
  where i.codigo_hash = app.huella(p_codigo) and i.usada_en is null and i.vence_en > now()
$$;

create function public.aceptar_invitacion(p_codigo text, p_nombre text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q record;
  i public.invitacion;
begin
  select * into q from app.quien_se_registra();
  -- for update: si dos personas abren el mismo enlace a la vez, entra una sola.
  select * into i from public.invitacion
  where codigo_hash = app.huella(p_codigo) and usada_en is null and vence_en > now()
  for update;
  if not found then
    raise exception 'invitacion_invalida';
  end if;
  insert into public.usuario (id, empresa_id, nombre, email, rol, administra)
  values (q.id, i.empresa_id, app.nombre_valido(p_nombre), q.email, i.rol, i.administra);
  update public.invitacion set usada_por = q.id, usada_en = now() where id = i.id;
  perform app.poner_en_token(q.id);
end;
$$;

create function public.crear_invitacion(p_para text, p_rol public.rol, p_administra boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa text := app.empresa_administrada();
begin
  if v_empresa is null then
    raise exception 'sin_permiso';
  end if;
  if (select count(*) from public.invitacion where empresa_id = v_empresa and usada_en is null and vence_en > now()) >= 50 then
    raise exception 'muchas_invitaciones';
  end if;
  return app.nueva_invitacion(v_empresa, p_para, p_rol, p_administra, app.usuario_actual());
end;
$$;

create function public.anular_invitacion(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if app.empresa_administrada() is null then
    raise exception 'sin_permiso';
  end if;
  delete from public.invitacion where id = p_id and empresa_id = app.empresa_administrada() and usada_en is null;
  if not found then
    raise exception 'invitacion_invalida';
  end if;
end;
$$;

-- Cambia rol, administración y acceso de alguien de la misma empresa. Siempre queda al menos una persona que administra.
create function public.cambiar_usuario(p_id text, p_rol public.rol, p_administra boolean, p_activo boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa text := app.empresa_administrada();
begin
  if v_empresa is null then
    raise exception 'sin_permiso';
  end if;
  -- Bloquea la empresa: dos personas que se quitan la administración a la vez no la dejan sin nadie.
  perform 1 from public.empresa where id = v_empresa for update;
  if app.empresa_administrada() is null then
    raise exception 'sin_permiso';
  end if;
  update public.usuario set rol = p_rol, administra = p_administra, activo = p_activo
  where id = p_id and empresa_id = v_empresa;
  if not found then
    raise exception 'no_existe';
  end if;
  if not exists (select 1 from public.usuario where empresa_id = v_empresa and activo and administra) then
    raise exception 'falta_administrador';
  end if;
  perform app.poner_en_token(p_id);
end;
$$;

-- ─── Permisos ────────────────────────────────────────────────────────────────
-- Postgres deja ejecutar las funciones nuevas a todos, y Supabase además se lo da a anon y authenticated.

revoke execute on function
  app.huella(text), app.poner_en_token(text), app.quien_se_registra(), app.nombre_valido(text),
  app.nueva_invitacion(text, text, public.rol, boolean, text), app.copiar_obra_de_ejemplo(text),
  public.crear_empresa(text, text, boolean), public.aceptar_invitacion(text, text),
  public.crear_invitacion(text, public.rol, boolean), public.anular_invitacion(text),
  public.cambiar_usuario(text, public.rol, boolean, boolean), public.ver_invitacion(text)
from public, anon, authenticated;

-- Sin cuenta no se lee ninguna tabla. Se repite de 0001 porque Supabase le dio permiso a `proyecto` al crearla en 0007.
revoke all on all tables in schema public from anon;

grant execute on function app.empresa_administrada() to authenticated, service_role;
grant execute on function
  public.crear_empresa(text, text, boolean), public.aceptar_invitacion(text, text),
  public.crear_invitacion(text, public.rol, boolean), public.anular_invitacion(text),
  public.cambiar_usuario(text, public.rol, boolean, boolean)
to authenticated;
-- Antes de tener cuenta: la pantalla de registro muestra quién invita.
grant execute on function public.ver_invitacion(text) to anon, authenticated;
