-- MODUAR · credencial del trabajador en la app de teléfono (3.29).
--
-- Los trabajadores no tienen cuenta. La jefa de obra u oficina técnica les crea una credencial: sale un código de un
-- solo uso, la persona lo escribe en la app y desde ahí su celular muestra un QR que cambia cada 30 segundos.
-- En la entrada lo escanea alguien con cuenta y queda en `asistencia` (0010) a nombre de quien escaneó.
--
-- Una credencial por persona. Crear otra borra la anterior: el celular viejo deja de servir al tiro.
-- El código y la llave del celular se guardan solo como huella (SHA-256). `clave` es la que firma el QR: el servidor
-- la necesita para revisarlo, y ninguna persona la puede leer.

create table public.credencial (
  id            text primary key default gen_random_uuid()::text,
  empresa_id    text not null,
  trabajador_id text not null unique,
  codigo_hash   text unique,
  codigo_vence  timestamptz,
  llave_hash    text unique,
  clave         text,
  activada_en   timestamptz,
  creada_en     timestamptz not null default now(),
  creada_por    text not null,
  foreign key (trabajador_id, empresa_id) references public.trabajador (id, empresa_id) on delete cascade,
  foreign key (creada_por, empresa_id) references public.usuario (id, empresa_id),
  -- O espera que la activen, o ya está activa. Nunca las dos.
  check (
    (activada_en is null and codigo_hash is not null and codigo_vence is not null and llave_hash is null and clave is null)
    or (activada_en is not null and codigo_hash is null and codigo_vence is null and llave_hash is not null and clave is not null)
  )
);
create index credencial_empresa on public.credencial (empresa_id);

alter table public.credencial enable row level security;

create policy credencial_leer on public.credencial for select to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'));
create policy credencial_crear on public.credencial for insert to authenticated
  with check (
    empresa_id = (select app.empresa_actual())
    and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica')
    and creada_por = (select app.usuario_actual())
  );
create policy credencial_borrar on public.credencial for delete to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'oficina_tecnica'));

-- Las huellas y la clave no se le muestran a nadie: solo las usan las funciones de abajo.
revoke all on public.credencial from anon, authenticated;
grant select (id, empresa_id, trabajador_id, codigo_vence, activada_en, creada_en, creada_por) on public.credencial to authenticated;
grant insert (empresa_id, trabajador_id, codigo_hash, codigo_vence, creada_por) on public.credencial to authenticated;
grant delete on public.credencial to authenticated;
grant all on public.credencial to service_role;

-- ─── Lo que hace el servicio del agente por el celular del trabajador ────────
-- Solo con la identidad del agente de fondo (app.es_agente, 0010): ninguna persona las puede usar.

-- Cambia el código por la llave del celular. Sirve una vez y antes de que venza.
create function app.credencial_activar(p_codigo_hash text, p_llave_hash text, p_clave text)
returns table (credencial_id text, empresa_id text)
language sql volatile security definer set search_path = '' as $$
  update public.credencial c
  set llave_hash = p_llave_hash, clave = p_clave, activada_en = now(), codigo_hash = null, codigo_vence = null
  where app.es_agente() and app.empresa_actual() is null
    and c.codigo_hash = p_codigo_hash and c.codigo_vence > now()
  returning c.id, c.empresa_id
$$;

-- De quién es la llave que manda un celular.
create function app.credencial_de(p_llave_hash text)
returns table (credencial_id text, empresa_id text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.empresa_id from public.credencial c
  where app.es_agente() and app.empresa_actual() is null and c.llave_hash = p_llave_hash
$$;

-- Con qué clave se revisa un QR, solo dentro de la empresa de quien escanea.
create function app.credencial_clave(p_id text)
returns table (trabajador_id text, clave text)
language sql stable security definer set search_path = '' as $$
  select c.trabajador_id, c.clave from public.credencial c
  where app.es_agente() and c.empresa_id = app.empresa_actual() and c.id = p_id and c.activada_en is not null
$$;

-- El trabajador de una credencial activa, para mostrarle la suya.
create function app.credencial_trabajador(p_id text) returns text
language sql stable security definer set search_path = '' as $$
  select c.trabajador_id from public.credencial c
  where app.es_agente() and c.empresa_id = app.empresa_actual() and c.id = p_id and c.activada_en is not null
$$;

revoke execute on function app.credencial_activar(text, text, text), app.credencial_de(text), app.credencial_clave(text), app.credencial_trabajador(text)
  from public, anon;
grant execute on function app.credencial_activar(text, text, text), app.credencial_de(text), app.credencial_clave(text), app.credencial_trabajador(text)
  to authenticated, service_role;
