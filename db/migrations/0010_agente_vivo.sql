-- MODUAR · agente vivo (3.28): quién está en la obra, a quién se le encargó cada trabajo y qué hizo el agente.
--
-- Además del agente del chat, que habla con los permisos de una persona, ahora hay un agente de fondo que
-- revisa la obra solo. Corre con `{"actor": "agente", "app_metadata": {"empresa_id": …}}`, sin `sub` ni rol:
-- no es ninguna persona y solo puede hacer lo que dicen las políticas de este archivo.
--
-- Autonomía (la decide la jefa de obra, por obra):
--   apagado      como antes: el agente propone cuando le escriben y no hace nada más
--   aprobacion   elige a quién y prepara el encargo, pero todo espera a la jefa
--   por_color    amarillo y verde los asigna y los avisa solo; en rojo avisa para proteger, y la reparación espera a la jefa
-- El límite está en la base (app.hallazgo_reglas): el agente no puede aprobar un rojo aunque el código se equivoque.

-- ─── Quién es el agente de fondo ─────────────────────────────────────────────

create function app.es_agente() returns boolean
language sql stable set search_path = '' as $$
  select app.claims() ->> 'actor' = 'agente' and app.usuario_actual() is null
$$;

alter type public.accion_registro add value if not exists 'deshacer';
alter type public.accion_registro add value if not exists 'cambiar_autonomia';

-- ─── Autonomía de la obra ────────────────────────────────────────────────────

alter table public.obra
  add column autonomia text not null default 'apagado' check (autonomia in ('apagado', 'aprobacion', 'por_color')),
  -- Quien la activó responde por lo que el agente asigna solo: queda en hallazgo.aprobado_por.
  add column autonomia_por text,
  add column autonomia_en timestamptz,
  add foreign key (autonomia_por, empresa_id) references public.usuario (id, empresa_id),
  add constraint autonomia_con_responsable check (autonomia = 'apagado' or autonomia_por is not null);

create function app.obra_autonomia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.autonomia is distinct from old.autonomia then
    if app.es_agente() then
      raise exception 'El agente no cambia su propia autonomía';
    end if;
    new.autonomia_por := coalesce(app.usuario_actual(), new.autonomia_por);
    new.autonomia_en := now();
  end if;
  return new;
end;
$$;

create trigger obra_autonomia
  before update on public.obra
  for each row execute function app.obra_autonomia();

create function app.obra_registrar_autonomia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  q record;
begin
  if new.autonomia is not distinct from old.autonomia then
    return new;
  end if;
  select * into q from app.quien_actual();
  if q.tipo is null then
    return new;
  end if;
  insert into public.registro (empresa_id, obra_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que)
  values (new.empresa_id, new.id, q.tipo, q.id, q.nombre, q.rol, 'cambiar_autonomia',
          case new.autonomia
            when 'apagado' then 'dejó al agente solo proponiendo'
            when 'aprobacion' then 'dejó al agente coordinando con aprobación'
            else 'dejó al agente asignando solo lo amarillo y verde'
          end);
  return new;
end;
$$;

create trigger obra_registrar_autonomia
  after update on public.obra
  for each row execute function app.obra_registrar_autonomia();

-- ─── Reglas del hallazgo, con el agente ──────────────────────────────────────

alter table public.hallazgo
  -- La jefa deshizo lo que asignó el agente: desde ahí lo lleva ella.
  add column manual boolean not null default false,
  add column asignado_por_agente boolean not null default false;

-- Igual que en 0001, más: límites del agente de fondo y volver a "propuesto" (deshacer).
create or replace function app.hallazgo_reglas() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_autonomia text;
  v_responsable text;
  v_pausado boolean;
  v_agente boolean := app.es_agente();
  v_asigna boolean := new.estado is distinct from old.estado
    or new.cuadrilla_id is distinct from old.cuadrilla_id or new.trabajador_id is distinct from old.trabajador_id;
begin
  if new.empresa_id <> old.empresa_id or new.obra_id <> old.obra_id
     or new.codigo <> old.codigo or new.reportado_por <> old.reportado_por then
    raise exception 'No se puede cambiar empresa, obra, código ni quién reportó un hallazgo';
  end if;

  if new.cuadrilla_propuesta_id is distinct from old.cuadrilla_propuesta_id
     or new.trabajador_propuesto_id is distinct from old.trabajador_propuesto_id then
    raise exception 'La asignación propuesta por el agente no cambia después';
  end if;

  if v_agente then
    if new.prioridad <> old.prioridad or new.texto <> old.texto or new.tipo <> old.tipo
       or new.solucion_propuesta <> old.solucion_propuesta or new.manual <> old.manual
       or (old.recinto_id is not null and new.recinto_id is distinct from old.recinto_id)
       or (old.partida_id is not null and new.partida_id is distinct from old.partida_id) then
      raise exception 'agente_sin_permiso: solo completa la ubicación y asigna';
    end if;
    if v_asigna then
      select autonomia, autonomia_por, agente_pausado into v_autonomia, v_responsable, v_pausado
      from public.obra where id = new.obra_id and empresa_id = new.empresa_id;
      if v_pausado is distinct from false or v_autonomia <> 'por_color' or old.prioridad = 'rojo' or old.manual
         or new.estado not in ('aprobado', 'modificado') then
        raise exception 'agente_sin_permiso: % necesita la aprobación de la jefa de obra', old.codigo;
      end if;
    end if;
  end if;

  if new.estado <> old.estado then
    if not (
      (old.estado = 'propuesto' and new.estado in ('aprobado', 'modificado', 'rechazado'))
      or (old.estado in ('aprobado', 'modificado') and new.estado in ('cerrado', 'propuesto'))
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
      new.aprobado_por := case when v_agente then v_responsable else app.usuario_actual() end;
      new.aprobado_en  := now();
    end if;

    -- Deshacer: vuelve a la bandeja y el agente no lo asigna de nuevo.
    if new.estado = 'propuesto' then
      new.cuadrilla_id := null;
      new.trabajador_id := null;
      new.aprobado_por := null;
      new.aprobado_en := null;
      new.motivo_decision := null;
      new.manual := true;
    end if;

    if new.estado = 'cerrado' then
      new.cerrado_en := now();
    end if;
  end if;

  if v_asigna and new.estado <> 'cerrado' then
    new.asignado_por_agente := v_agente;
  end if;

  new.actualizado_en := now();
  return new;
end;
$$;

-- Igual que en 0001, más "deshacer" y el porqué de lo que asigna el agente solo.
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
        when 'propuesto'  then 'deshacer'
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
      when 'deshacer' then 'deshizo la asignación de ' || new.codigo
      else 'cambió ' || new.codigo || coalesce(' ' || nullif(array_to_string(cambios, ' y '), ''), '')
    end;
    if app.es_agente() then
      v_que := 'asignó ' || new.codigo || coalesce(' a ' || (select t.nombre from public.trabajador t where t.id = new.trabajador_id), '');
      v_por_que := coalesce(nullif(trim(new.motivo_decision), ''), 'Autonomía según el color');
    elsif v_accion in ('cambiar', 'rechazar') then
      v_por_que := nullif(trim(new.motivo_decision), '');
    end if;
  end if;

  insert into public.registro (empresa_id, obra_id, hallazgo_id, quien_tipo, quien_id, quien_nombre, quien_rol, accion, que, por_que)
  values (new.empresa_id, new.obra_id, new.id, q.tipo, q.id, q.nombre, q.rol, v_accion, v_que, v_por_que);
  return new;
end;
$$;

create policy hallazgo_agente on public.hallazgo for update to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.es_agente()))
  with check (empresa_id = (select app.empresa_actual()) and (select app.es_agente()));

-- ─── Quién está en la obra ───────────────────────────────────────────────────
-- Solo llegada y salida. Nada de ubicación del celular.

create table public.asistencia (
  id             text primary key default gen_random_uuid()::text,
  empresa_id     text not null,
  obra_id        text not null,
  trabajador_id  text not null,
  entrada        timestamptz not null default now(),
  salida         timestamptz check (salida >= entrada),
  origen         text not null check (origen in ('whatsapp', 'app')),
  registrada_por text,
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id),
  foreign key (trabajador_id, empresa_id) references public.trabajador (id, empresa_id) on delete cascade,
  foreign key (registrada_por, empresa_id) references public.usuario (id, empresa_id)
);
-- Una sola entrada abierta por persona.
create unique index asistencia_abierta on public.asistencia (trabajador_id) where salida is null;
create index asistencia_obra on public.asistencia (empresa_id, obra_id, entrada desc);

-- Quien no marcó salida ayer no cuenta como presente hoy.
create view public.en_obra with (security_invoker = true) as
  select id, empresa_id, obra_id, trabajador_id, entrada, origen from public.asistencia
  where salida is null
    and (entrada at time zone 'America/Santiago')::date = (now() at time zone 'America/Santiago')::date;

-- ─── Encargos ────────────────────────────────────────────────────────────────

create table public.encargo (
  id            text primary key default gen_random_uuid()::text,
  empresa_id    text not null,
  obra_id       text not null,
  hallazgo_id   text not null,
  cuadrilla_id  text not null,
  trabajador_id text not null,
  -- proteger: cerrar el paso o cortar la energía, mientras la jefa decide. reparar: el trabajo.
  tipo          text not null check (tipo in ('proteger', 'reparar')),
  estado        text not null check (estado in (
    'por_aprobar',   -- espera a la jefa de obra
    'en_fila',       -- es suyo, pero tiene algo antes o no ha llegado
    'enviado',       -- se le pidió y falta que responda
    'aceptado',      -- lo está haciendo
    'terminado',     -- dice que terminó; falta que la jefa cierre el hallazgo
    'no_puede', 'sin_respuesta', 'cancelado'
  )),
  orden         integer,
  -- Por qué esta persona, en una frase, y los candidatos con su puntaje.
  motivo        text not null check (motivo <> ''),
  candidatos    jsonb not null default '[]',
  respuesta     text,
  -- Ya sabe que es suyo (aunque esté en fila).
  avisado_en    timestamptz,
  enviado_en    timestamptz,
  recordado_en  timestamptz,
  respondido_en timestamptz,
  terminado_en  timestamptz,
  -- Lo que se ve en la foto final, según el modelo. La jefa decide igual.
  revision      text,
  creado_en     timestamptz not null default now(),
  unique (id, empresa_id),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id),
  foreign key (hallazgo_id, empresa_id) references public.hallazgo (id, empresa_id),
  -- Por separado: si después cambia de cuadrilla, sus encargos anteriores quedan como fueron.
  foreign key (trabajador_id, empresa_id) references public.trabajador (id, empresa_id),
  foreign key (cuadrilla_id, empresa_id) references public.cuadrilla (id, empresa_id)
);
create unique index encargo_vigente on public.encargo (hallazgo_id, tipo)
  where estado in ('por_aprobar', 'en_fila', 'enviado', 'aceptado', 'terminado');
create index encargo_obra on public.encargo (empresa_id, obra_id, creado_en desc);
create index encargo_trabajador on public.encargo (trabajador_id);

-- Foto con que el trabajador muestra que terminó. Llega por WhatsApp, sin sesión para subirla a Storage.
create table public.encargo_foto (
  encargo_id text primary key,
  empresa_id text not null,
  tipo       text not null check (tipo in ('image/jpeg', 'image/png', 'image/webp')),
  datos      text not null check (length(datos) <= 3000000),
  creado_en  timestamptz not null default now(),
  foreign key (encargo_id, empresa_id) references public.encargo (id, empresa_id) on delete cascade
);

-- ─── Mensajes y pasos ────────────────────────────────────────────────────────

-- Salida: el agente los deja aquí y después se envían, así un corte de WhatsApp no los pierde.
create table public.mensaje_agente (
  id            text primary key default gen_random_uuid()::text,
  empresa_id    text not null,
  obra_id       text not null,
  encargo_id    text,
  trabajador_id text,
  usuario_id    text,
  direccion     text not null default 'sale' check (direccion in ('sale', 'entra')),
  texto         text not null check (texto <> ''),
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'enviado', 'sin_whatsapp', 'fallido')),
  intentos      integer not null default 0,
  creado_en     timestamptz not null default clock_timestamp(),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id),
  foreign key (encargo_id, empresa_id) references public.encargo (id, empresa_id) on delete cascade,
  foreign key (trabajador_id, empresa_id) references public.trabajador (id, empresa_id) on delete cascade,
  foreign key (usuario_id, empresa_id) references public.usuario (id, empresa_id),
  constraint mensaje_con_destino check ((trabajador_id is null) <> (usuario_id is null))
);
create index mensaje_pendiente on public.mensaje_agente (empresa_id, obra_id, creado_en) where estado = 'pendiente';
create index mensaje_obra on public.mensaje_agente (empresa_id, obra_id, creado_en desc);

-- Lo que va haciendo el agente, para mostrarlo en vivo. Solo se agrega.
create table public.paso_agente (
  id          text primary key default gen_random_uuid()::text,
  empresa_id  text not null,
  obra_id     text not null,
  hallazgo_id text,
  clase       text not null check (clase in (
    'llegada', 'salida', 'ubico', 'eligio', 'pidio_ok', 'encargo', 'orden', 'recordo', 'respuesta', 'reasigno', 'termino', 'aviso'
  )),
  que         text not null check (que <> ''),
  por_que     text,
  cuando      timestamptz not null default clock_timestamp(),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id),
  foreign key (hallazgo_id, empresa_id) references public.hallazgo (id, empresa_id)
);
create index paso_obra on public.paso_agente (empresa_id, obra_id, cuando desc);

-- ─── RLS ─────────────────────────────────────────────────────────────────────

alter table public.asistencia     enable row level security;
alter table public.encargo        enable row level security;
alter table public.encargo_foto   enable row level security;
alter table public.mensaje_agente enable row level security;
alter table public.paso_agente    enable row level security;

-- Quién sigue el trabajo de la gente: todos menos bodega. El agente del chat usa los permisos de la persona.
create function app.ve_encargos() returns boolean
language sql stable set search_path = '' as $$
  select app.es_agente() or coalesce(app.rol_actual() <> 'bodeguero', false)
$$;

create policy asistencia_leer on public.asistencia for select to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.ve_encargos()));
create policy asistencia_agente on public.asistencia for all to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.es_agente()))
  with check (empresa_id = (select app.empresa_actual()) and (select app.es_agente()) and origen = 'whatsapp' and registrada_por is null);
create policy asistencia_marcar on public.asistencia for insert to authenticated
  with check (
    empresa_id = (select app.empresa_actual())
    and (select app.rol_actual()) in ('jefa_obra', 'capataz', 'prevencionista', 'oficina_tecnica')
    and origen = 'app' and registrada_por = (select app.usuario_actual())
  );
create policy asistencia_salida on public.asistencia for update to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) in ('jefa_obra', 'capataz', 'prevencionista', 'oficina_tecnica'))
  with check (empresa_id = (select app.empresa_actual()));

create policy encargo_leer on public.encargo for select to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.ve_encargos()));
create policy encargo_agente on public.encargo for all to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.es_agente()))
  with check (empresa_id = (select app.empresa_actual()) and (select app.es_agente()));
create policy encargo_jefa on public.encargo for update to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.rol_actual()) = 'jefa_obra')
  with check (empresa_id = (select app.empresa_actual()));

create policy encargo_foto_leer on public.encargo_foto for select to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.ve_encargos()));
create policy encargo_foto_agente on public.encargo_foto for all to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.es_agente()))
  with check (empresa_id = (select app.empresa_actual()) and (select app.es_agente()));

create policy mensaje_leer on public.mensaje_agente for select to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.ve_encargos()));
create policy mensaje_agente_escribe on public.mensaje_agente for all to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.es_agente()))
  with check (empresa_id = (select app.empresa_actual()) and (select app.es_agente()));

create policy paso_leer on public.paso_agente for select to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.ve_encargos()));
create policy paso_agente_escribe on public.paso_agente for insert to authenticated
  with check (empresa_id = (select app.empresa_actual()) and (select app.es_agente()));

-- ─── Lo que el agente de fondo necesita y RLS no le muestra ──────────────────

-- Las obras que tiene que revisar. Solo ids, y solo cuando pregunta sin empresa.
create function app.obras_vivas() returns table (empresa_id text, obra_id text)
language sql stable security definer set search_path = '' as $$
  select o.empresa_id, o.id from public.obra o
  where app.es_agente() and app.empresa_actual() is null
    and not o.agente_pausado and o.autonomia <> 'apagado'
$$;

-- Cuántos documentos tiene cargados cada trabajador de la obra. No deja ver cuáles.
create function app.documentos_por_trabajador(p_obra text) returns table (trabajador_id text, documentos integer)
language sql stable security definer set search_path = '' as $$
  select a.trabajador_id, count(*)::integer
  from public.archivo a
  join public.trabajador t on t.id = a.trabajador_id and t.empresa_id = a.empresa_id
  join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
  where app.es_agente() and a.empresa_id = app.empresa_actual() and c.obra_id = p_obra
  group by 1
$$;

-- ─── Permisos ────────────────────────────────────────────────────────────────

revoke all on public.asistencia, public.en_obra, public.encargo, public.encargo_foto, public.mensaje_agente, public.paso_agente
  from anon, authenticated;
grant select, insert on public.asistencia to authenticated;
grant update (salida) on public.asistencia to authenticated;
grant select on public.en_obra to authenticated;
grant select, insert, update on public.encargo to authenticated;
grant select, insert, update on public.encargo_foto to authenticated;
grant select, insert, update on public.mensaje_agente to authenticated;
grant select, insert on public.paso_agente to authenticated;
grant all on public.asistencia, public.en_obra, public.encargo, public.encargo_foto, public.mensaje_agente, public.paso_agente to service_role;

revoke execute on function app.obras_vivas(), app.documentos_por_trabajador(text) from public, anon;
grant execute on function app.es_agente(), app.ve_encargos(), app.obras_vivas(), app.documentos_por_trabajador(text)
  to authenticated, service_role;
