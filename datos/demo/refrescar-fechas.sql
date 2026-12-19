-- Mueve la obra en marcha a "ahora": H-014 queda reportado hace 35 minutos y todo lo demás
-- (hallazgos y su registro, de Los Aromos y El Roble) se corre lo mismo, así los plazos vuelven a
-- calzar con el guion (H-014 a tiempo, H-010 por vencer, H-009 y H-007 vencidos).
-- Correrlo en el SQL Editor (como postgres) la misma mañana de la demo, después de obra-en-marcha.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f datos/demo/refrescar-fechas.sql
-- Se puede repetir. Solo toca los hallazgos con ids fijos de la carga (…0006xx), no los reportados
-- desde la app. Apaga el candado del registro solo dentro de la transacción y lo vuelve a prender.

begin;

create temp table ids on commit drop as
  select id from public.hallazgo
  where id like 'aaaaaaaa-0000-4000-8000-0000000006__' or id like 'bbbbbbbb-0000-4000-8000-0000000006__';

create temp table d on commit drop as
  select (now() - interval '35 minutes') - creado_en as delta
  from public.hallazgo where id = 'aaaaaaaa-0000-4000-8000-000000000614';

update public.hallazgo h
set creado_en = creado_en + d.delta, aprobado_en = aprobado_en + d.delta, cerrado_en = cerrado_en + d.delta
from d where h.id in (select id from ids);

alter table public.registro disable trigger registro_inmutable;
update public.registro r set cuando = cuando + d.delta
from d
where r.hallazgo_id in (select id from ids)
   or (r.obra_id = 'aaaaaaaa-0000-4000-8000-000000000002' and r.accion in ('pausar_agente', 'reanudar_agente')
       and r.quien_id = 'aaaaaaaa-0000-4000-8000-000000000101');
alter table public.registro enable trigger registro_inmutable;

commit;

select h.codigo, h.estado, c.servicio
from public.hallazgo h join public.hallazgo_contrato c on c.id = h.id
where h.obra_id = 'aaaaaaaa-0000-4000-8000-000000000002' and h.codigo in ('H-007', 'H-009', 'H-010', 'H-014')
order by h.codigo;
