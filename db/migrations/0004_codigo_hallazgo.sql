-- MODUAR · código corto del hallazgo ("H-031") asignado por la base.
-- Si el insert no trae codigo (o viene vacío), se pone el siguiente correlativo de la obra:
-- H-001, H-002… Si lo trae, se respeta (el seed o una importación pueden fijarlo).
-- Así el agente no tiene que calcularlo y dos reportes al mismo tiempo no chocan.
-- (Postgres revisa el NOT NULL después de los triggers BEFORE: el insert sin codigo pasa.)

create or replace function app.hallazgo_codigo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  siguiente integer;
begin
  if new.codigo is not null and new.codigo <> '' then
    return new;
  end if;
  -- Un candado por obra mientras dura la transacción: dos inserts simultáneos esperan su turno.
  perform pg_advisory_xact_lock(hashtext('hallazgo_codigo:' || new.obra_id));
  select coalesce(max(substring(h.codigo from '^H-(\d+)$')::integer), 0) + 1
    into siguiente
    from public.hallazgo h
   where h.obra_id = new.obra_id and h.empresa_id = new.empresa_id;
  new.codigo := 'H-' || lpad(siguiente::text, 3, '0');
  return new;
end;
$$;

create trigger hallazgo_codigo
  before insert on public.hallazgo
  for each row execute function app.hallazgo_codigo();
