-- 0012 · Candados que faltaban (revisión del 19-dic):
--   1. Nadie escribe el registro a mano: se quita "generar_plano" (no lo usa ningún código).
--   2. En un hallazgo, quien decide solo cambia lo que decide: estado, prioridad, asignación,
--      motivo y ubicación. La fecha del reporte, la frase del capataz, la foto y la propuesta del
--      agente no cambian (cambiar creado_en hacía que un vencido saliera "a tiempo").
--   3. Quien responde por lo que asigna el agente solo (obra.autonomia_por) es siempre una jefa de
--      obra activa de la empresa, y solo cambia cuando cambia la autonomía.
--   4. app.gestiona_proyectos() con search_path fijo, como las demás.
-- Va después de 0011. Se puede correr una vez sobre la base real (SQL Editor).

-- ─── 1. Registro ─────────────────────────────────────────────────────────────

drop policy if exists registro_generar_plano on public.registro;
revoke insert on public.registro from authenticated;

-- ─── 2. Columnas del hallazgo que se pueden editar ───────────────────────────
-- Lo que actualizan services/agente (hallazgos.ts, vivo/motor.ts, vivo/encargos.ts): estado,
-- prioridad, cuadrilla_id, trabajador_id, motivo_decision, recinto_id y manual. punto y partida_id
-- quedan para completar la ubicación. aprobado_por, aprobado_en, cerrado_en, asignado_por_agente y
-- actualizado_en los pone el trigger app.hallazgo_reglas (los permisos de columna miran solo lo
-- que viene en el SET, no lo que cambia el trigger).

revoke update on public.hallazgo from authenticated;
grant update (estado, prioridad, cuadrilla_id, trabajador_id, motivo_decision, recinto_id, punto, partida_id, manual)
  on public.hallazgo to authenticated;

-- ─── 3. Responsable de la autonomía ──────────────────────────────────────────

create or replace function app.obra_autonomia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.autonomia is not distinct from old.autonomia then
    -- Sin cambio de autonomía no cambia quién responde.
    new.autonomia_por := old.autonomia_por;
    new.autonomia_en := old.autonomia_en;
    return new;
  end if;

  if tg_op = 'INSERT' and new.autonomia = 'apagado' then
    return new;
  end if;

  if app.es_agente() then
    raise exception 'El agente no cambia su propia autonomía';
  end if;
  new.autonomia_por := coalesce(app.usuario_actual(), new.autonomia_por);
  new.autonomia_en := now();

  if new.autonomia <> 'apagado' and not exists (
    select 1 from public.usuario u
    where u.id = new.autonomia_por and u.empresa_id = new.empresa_id and u.rol = 'jefa_obra' and u.activo
  ) then
    raise exception 'autonomia_sin_responsable: solo una jefa de obra responde por lo que asigna el agente';
  end if;
  return new;
end;
$$;

drop trigger if exists obra_autonomia on public.obra;
create trigger obra_autonomia
  before insert or update on public.obra
  for each row execute function app.obra_autonomia();

-- ─── 4. search_path ──────────────────────────────────────────────────────────

alter function app.gestiona_proyectos() set search_path = '';
