-- MODUAR · tareas programadas del agente: lo que la jefa de obra o el capataz le pide hacer más tarde o cada cierto tiempo.
--
--   recordatorio  a una hora le manda un WhatsApp a una persona: "recuérdale a Núñez mañana a las 8 lo del H-001"
--   revision      revisa lo vencido y le avisa a quien lo tiene: "cada 2 horas revisa lo vencido"
--   resumen       le manda a una cuenta cómo quedó la obra: "mándame todos los días a las 18:00 cómo quedó la obra"
--
-- Las crea el agente del chat con los permisos de la persona (herramienta programar_tarea) y las corre el agente
-- de fondo cuando llega `proxima`. `cada_minutos` null = una sola vez. Las horas son de Chile (America/Santiago).
-- Va después de 0012. Se puede correr una vez sobre la base real (SQL Editor).

create table public.tarea_agente (
  id            text primary key default gen_random_uuid()::text,
  empresa_id    text not null,
  obra_id       text not null,
  -- T-1, T-2… por obra: es lo que se nombra para cancelarla.
  numero        integer not null check (numero > 0),
  creada_por    text not null,
  tipo          text not null check (tipo in ('recordatorio', 'revision', 'resumen')),
  -- A quién le llega: un trabajador de la obra o una cuenta de la empresa. La revisión le escribe a quien tiene cada trabajo.
  trabajador_id text,
  usuario_id    text,
  texto         text not null default '' check (length(texto) <= 500),
  proxima       timestamptz not null,
  cada_minutos  integer check (cada_minutos between 30 and 10080),
  activa        boolean not null default true,
  ultima_vez    timestamptz,
  cancelada_por text,
  creada_en     timestamptz not null default now(),
  unique (obra_id, numero),
  foreign key (obra_id, empresa_id) references public.obra (id, empresa_id),
  foreign key (creada_por, empresa_id) references public.usuario (id, empresa_id),
  foreign key (cancelada_por, empresa_id) references public.usuario (id, empresa_id),
  foreign key (trabajador_id, empresa_id) references public.trabajador (id, empresa_id) on delete cascade,
  foreign key (usuario_id, empresa_id) references public.usuario (id, empresa_id),
  constraint tarea_destino check (
    case tipo
      when 'recordatorio' then (trabajador_id is null) <> (usuario_id is null) and trim(texto) <> ''
      when 'resumen' then trabajador_id is null and usuario_id is not null
      else trabajador_id is null and usuario_id is null
    end
  )
);
create index tarea_vence on public.tarea_agente (proxima) where activa;
create index tarea_obra on public.tarea_agente (empresa_id, obra_id, creada_en desc);

-- ─── Reglas ──────────────────────────────────────────────────────────────────

/** Tareas activas por obra: un texto malicioso no puede llenar la obra de mensajes programados. */
create function app.tarea_reglas() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.tarea_agente t where t.empresa_id = new.empresa_id and t.obra_id = new.obra_id and t.activa) >= 10 then
      raise exception 'tope_tareas: ya hay 10 tareas activas en esta obra';
    end if;
    if new.trabajador_id is not null and not exists (
      select 1 from public.trabajador t join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
      where t.id = new.trabajador_id and t.empresa_id = new.empresa_id and c.obra_id = new.obra_id
    ) then
      raise exception 'tarea_destino: el trabajador no es de esta obra';
    end if;
    return new;
  end if;

  if new.empresa_id <> old.empresa_id or new.obra_id <> old.obra_id or new.numero <> old.numero
     or new.creada_por <> old.creada_por or new.tipo <> old.tipo or new.texto <> old.texto
     or new.trabajador_id is distinct from old.trabajador_id or new.usuario_id is distinct from old.usuario_id
     or new.cada_minutos is distinct from old.cada_minutos or new.creada_en <> old.creada_en then
    raise exception 'Una tarea programada no cambia: se cancela y se crea otra';
  end if;

  if app.es_agente() then
    -- El agente de fondo solo la corre: mueve la próxima vez o la apaga.
    if new.activa and not old.activa then
      raise exception 'El agente no reactiva tareas';
    end if;
    new.cancelada_por := old.cancelada_por;
  else
    -- Una persona solo la cancela.
    if new.proxima <> old.proxima or new.ultima_vez is distinct from old.ultima_vez or new.activa or not old.activa then
      raise exception 'Una tarea programada solo se cancela';
    end if;
    new.cancelada_por := app.usuario_actual();
  end if;
  return new;
end;
$$;

create trigger tarea_reglas
  before insert or update on public.tarea_agente
  for each row execute function app.tarea_reglas();

-- ─── RLS ─────────────────────────────────────────────────────────────────────

alter table public.tarea_agente enable row level security;

create policy tarea_leer on public.tarea_agente for select to authenticated
  using (empresa_id = (select app.empresa_actual()) and ((select app.es_agente()) or (select app.rol_actual()) in ('jefa_obra', 'capataz')));
create policy tarea_crear on public.tarea_agente for insert to authenticated
  with check (
    empresa_id = (select app.empresa_actual())
    and (select app.rol_actual()) in ('jefa_obra', 'capataz')
    and creada_por = (select app.usuario_actual())
    and activa and ultima_vez is null and cancelada_por is null
  );
-- La jefa cancela cualquiera de la empresa; el capataz, las suyas.
create policy tarea_cancelar on public.tarea_agente for update to authenticated
  using (
    empresa_id = (select app.empresa_actual())
    and ((select app.rol_actual()) = 'jefa_obra' or ((select app.rol_actual()) = 'capataz' and creada_por = (select app.usuario_actual())))
  )
  with check (empresa_id = (select app.empresa_actual()));
create policy tarea_agente_corre on public.tarea_agente for update to authenticated
  using (empresa_id = (select app.empresa_actual()) and (select app.es_agente()))
  with check (empresa_id = (select app.empresa_actual()) and (select app.es_agente()));

-- Las obras con tareas que ya tocan. Solo ids, y solo cuando el agente pregunta sin empresa (como app.obras_vivas).
create function app.obras_con_tareas() returns table (empresa_id text, obra_id text)
language sql stable security definer set search_path = '' as $$
  select distinct t.empresa_id, t.obra_id from public.tarea_agente t
  where app.es_agente() and app.empresa_actual() is null and t.activa and t.proxima <= now()
$$;

-- ─── Permisos ────────────────────────────────────────────────────────────────

revoke all on public.tarea_agente from anon, authenticated;
grant select, insert on public.tarea_agente to authenticated;
grant update (activa, proxima, ultima_vez) on public.tarea_agente to authenticated;
grant all on public.tarea_agente to service_role;

revoke execute on function app.obras_con_tareas() from public, anon;
grant execute on function app.obras_con_tareas() to authenticated, service_role;
