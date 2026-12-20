import { anotar, escribir, LUGAR, type Contexto } from "./motor.ts";
import * as textos from "./textos.ts";

/**
 * Tareas programadas (0013): lo que la jefa de obra o el capataz le pidió al agente para más tarde o cada cierto tiempo.
 * El agente de fondo las corre en su latido, con el candado de la obra tomado, así dos servidores no mandan dos veces.
 */

export type TipoTarea = "recordatorio" | "revision" | "resumen";

interface Tarea {
  id: string;
  numero: number;
  tipo: TipoTarea;
  texto: string;
  trabajador_id: string | null;
  usuario_id: string | null;
  creada_por: string;
  creador: string;
  creador_activo: boolean;
  cada_minutos: number | null;
}

/** Cuántos códigos caben en un WhatsApp sin que se pierda lo importante. */
const MAX_CODIGOS = 5;

/**
 * Corre las tareas que ya tocan en la obra. Primero mueve la próxima vez o la apaga, y después escribe: si algo falla
 * a la mitad, la transacción entera vuelve atrás y se intenta en el próximo latido.
 * Devuelve cuántas corrió.
 */
export async function correrTareas(c: Contexto): Promise<number> {
  const tareas = await c.q<Tarea>(
    `select t.id, t.numero, t.tipo, t.texto, t.trabajador_id, t.usuario_id, t.creada_por, u.nombre as creador, u.activo as creador_activo, t.cada_minutos
     from public.tarea_agente t join public.usuario u on u.id = t.creada_por and u.empresa_id = t.empresa_id
     where t.empresa_id = $1 and t.obra_id = $2 and t.activa and t.proxima <= now()
     order by t.proxima limit 20`,
    [c.empresa, c.obra],
  );
  for (const t of tareas) {
    // Las horas se suman en la hora de Chile: "todos los días a las 18:00" sigue a las 18:00 cuando cambia la hora.
    // Si el servidor estuvo apagado, salta a la próxima que viene y no manda las atrasadas de golpe.
    await c.q(
      `update public.tarea_agente set ultima_vez = now(),
         activa = cada_minutos is not null and $3,
         proxima = case when cada_minutos is null then proxima else
           ((proxima at time zone 'America/Santiago')
             + make_interval(mins => cada_minutos * (floor(extract(epoch from now() - proxima) / 60 / cada_minutos)::int + 1))) at time zone 'America/Santiago' end
       where empresa_id = $1 and id = $2`,
      [c.empresa, t.id, t.creador_activo],
    );
    // Quien la pidió ya no está en la empresa: no se manda nada a su nombre.
    if (!t.creador_activo) {
      await anotar(c, "aviso", `Apagó la tarea T-${t.numero}`, `${t.creador} ya no tiene cuenta activa.`);
      continue;
    }
    if (t.tipo === "recordatorio") await recordar(c, t);
    else if (t.tipo === "resumen") await resumir(c, t);
    else await revisarVencidos(c, t);
  }
  return tareas.length;
}

async function recordar(c: Contexto, t: Tarea) {
  const destino = t.trabajador_id ? { trabajador_id: t.trabajador_id } : { usuario_id: t.usuario_id! };
  await escribir(c, destino, `Recordatorio de ${t.creador}: ${t.texto.trim()}`);
  const [para] = await c.q<{ nombre: string }>(
    t.trabajador_id ? "select nombre from public.trabajador where empresa_id = $1 and id = $2" : "select nombre from public.usuario where empresa_id = $1 and id = $2",
    [c.empresa, t.trabajador_id ?? t.usuario_id],
  );
  await anotar(c, "aviso", `Le recordó a ${para?.nombre ?? "una persona"} lo que pidió ${t.creador}`, `Tarea T-${t.numero}.`);
}

/** Lo mismo que cuenta `ver_obra`, en un WhatsApp corto. */
export async function textoResumen(c: Contexto): Promise<string> {
  const [o] = await c.q<{ obra: string; ahora: string }>(
    "select nombre as obra, to_char(now() at time zone 'America/Santiago', 'DD-MM HH24:MI') as ahora from public.obra where empresa_id = $1 and id = $2",
    [c.empresa, c.obra],
  );
  const [n] = await c.q<{ por_aprobar: number; rojos_por_aprobar: number; en_curso: number; vencidos: number; nuevos_hoy: number; cerrados_hoy: number }>(
    `select count(*) filter (where h.estado = 'propuesto')::int as por_aprobar,
            count(*) filter (where h.estado = 'propuesto' and h.prioridad = 'rojo')::int as rojos_por_aprobar,
            count(*) filter (where h.estado in ('aprobado', 'modificado'))::int as en_curso,
            count(*) filter (where v.servicio = 'vencido')::int as vencidos,
            count(*) filter (where (h.creado_en at time zone 'America/Santiago')::date = (now() at time zone 'America/Santiago')::date)::int as nuevos_hoy,
            count(*) filter (where h.estado = 'cerrado' and (h.cerrado_en at time zone 'America/Santiago')::date = (now() at time zone 'America/Santiago')::date)::int as cerrados_hoy
     from public.hallazgo_contrato v join public.hallazgo h on h.id = v.id and h.empresa_id = v.empresa_id
     where v.empresa_id = $1 and v.obra_id = $2`,
    [c.empresa, c.obra],
  );
  const rojos = await c.q<{ codigo: string; tipo: string; lugar: string | null }>(
    `select h.codigo, h.tipo, ${LUGAR} as lugar from public.hallazgo h
     left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
     where h.empresa_id = $1 and h.obra_id = $2 and h.prioridad = 'rojo' and h.estado in ('propuesto', 'aprobado', 'modificado')
     order by h.creado_en limit ${MAX_CODIGOS}`,
    [c.empresa, c.obra],
  );
  const cuenta = n ?? { por_aprobar: 0, rojos_por_aprobar: 0, en_curso: 0, vencidos: 0, nuevos_hoy: 0, cerrados_hoy: 0 };
  return [
    `Resumen de ${o?.obra ?? "la obra"} · ${o?.ahora ?? ""}`,
    `Hoy: ${cuenta.nuevos_hoy} reportes nuevos y ${cuenta.cerrados_hoy} cerrados.`,
    `Por aprobar: ${cuenta.por_aprobar}${cuenta.rojos_por_aprobar > 0 ? ` (${cuenta.rojos_por_aprobar} en rojo)` : ""}. En curso: ${cuenta.en_curso}. Vencidos: ${cuenta.vencidos}.`,
    rojos.length > 0 ? `🛑 Rojo abierto: ${rojos.map(textos.titulo).join("; ")}` : "Sin rojos abiertos.",
  ].join("\n");
}

async function resumir(c: Contexto, t: Tarea) {
  await escribir(c, { usuario_id: t.usuario_id! }, await textoResumen(c));
  await anotar(c, "aviso", "Mandó el resumen de la obra", `Tarea T-${t.numero}, la pidió ${t.creador}.`);
}

/**
 * Le avisa a quien tiene cada trabajo vencido: el del encargo vigente o, si no hay, el que asignó la jefa. A quien pidió
 * la revisión le cuenta qué avisó y qué no tiene a nadie. Si no hay nada vencido no le escribe a nadie.
 */
async function revisarVencidos(c: Contexto, t: Tarea) {
  const [obra] = await c.q<{ pausado: boolean }>("select agente_pausado as pausado from public.obra where empresa_id = $1 and id = $2", [c.empresa, c.obra]);
  if (obra?.pausado) {
    await anotar(c, "aviso", `No revisó lo vencido (T-${t.numero})`, "La jefa de obra pausó el agente.");
    return;
  }
  const vencidos = await c.q<{
    hallazgo_id: string; codigo: string; tipo: string; lugar: string | null; encargo_id: string | null; trabajador_id: string | null; nombre: string | null; con_celular: boolean;
  }>(
    `select h.id as hallazgo_id, h.codigo, h.tipo, ${LUGAR} as lugar, e.id as encargo_id,
            coalesce(e.trabajador_id, h.trabajador_id) as trabajador_id, t.nombre, t.telefono is not null as con_celular
     from public.hallazgo_contrato v
     join public.hallazgo h on h.id = v.id and h.empresa_id = v.empresa_id
     left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
     left join lateral (
       select e.id, e.trabajador_id from public.encargo e
       where e.empresa_id = h.empresa_id and e.hallazgo_id = h.id and e.estado in ('en_fila', 'enviado', 'aceptado')
       order by e.creado_en desc limit 1
     ) e on true
     left join public.trabajador t on t.id = coalesce(e.trabajador_id, h.trabajador_id) and t.empresa_id = h.empresa_id
     where v.empresa_id = $1 and v.obra_id = $2 and v.servicio = 'vencido' and h.estado in ('propuesto', 'aprobado', 'modificado')
     order by h.prioridad, h.creado_en limit 20`,
    [c.empresa, c.obra],
  );
  if (vencidos.length === 0) {
    await anotar(c, "aviso", "Revisó lo vencido: no hay nada", `Tarea T-${t.numero}, la pidió ${t.creador}.`);
    return;
  }
  const avisados: string[] = [];
  const sinNadie: string[] = [];
  const sinCelular: string[] = [];
  for (const v of vencidos) {
    if (!v.trabajador_id || !v.nombre) {
      sinNadie.push(v.codigo);
      continue;
    }
    if (!v.con_celular) {
      sinCelular.push(`${v.nombre} (${v.codigo})`);
      continue;
    }
    // Con encargo vigente puede responder por aquí; si lo asignó la jefa a mano, no hay encargo que responder.
    const pide = v.encargo_id ? textos.comoVas(v.nombre, v) : `${v.nombre}, ¿cómo vas con ${textos.titulo(v)}? Cuando lo termines, avísale a la jefa de obra.`;
    await escribir(c, { trabajador_id: v.trabajador_id }, `⏰ ${v.codigo} ya está vencido.\n\n${pide}`, v.encargo_id);
    await anotar(c, "recordo", `Le recordó a ${v.nombre} ${v.codigo}, que está vencido`, `Tarea T-${t.numero}, la pidió ${t.creador}.`, v.hallazgo_id);
    avisados.push(`${v.nombre} (${v.codigo})`);
  }
  const corto = (xs: string[]) => xs.slice(0, MAX_CODIGOS).join(", ") + (xs.length > MAX_CODIGOS ? ` y ${xs.length - MAX_CODIGOS} más` : "");
  await escribir(
    c,
    { usuario_id: t.creada_por },
    [
      `Revisé lo vencido: ${vencidos.length}.`,
      avisados.length > 0 && `Le escribí a ${corto(avisados)}.`,
      sinCelular.length > 0 && `Sin celular, hay que avisarles en persona: ${corto(sinCelular)}.`,
      sinNadie.length > 0 && `Sin nadie asignado: ${corto(sinNadie)}. Asígnalo en la app, en Aprobar.`,
    ]
      .filter(Boolean)
      .join(" "),
  );
}
