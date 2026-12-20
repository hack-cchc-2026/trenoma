import type { Autonomia, Candidato, ClasePaso, EnvioInterno, Especialidad, EstadoHallazgo, ImagenEnvio, Prioridad, ResultadoEnvio } from "@trenoma/contracts";
import type { LanguageModel } from "ai";
import type { Base, Consultar } from "../base.ts";
import { sinNormativa } from "../normativa.ts";
import type { TIPOS } from "../tipos.ts";
import { candidatos, enFrase, ESPECIALIDADES, finalistas, type Persona, type Trabajo } from "./elegir.ts";
import { ordenar, type EnFila } from "./fila.ts";
import { elegirFinalista } from "./ia.ts";
import { correrTareas } from "./tareas.ts";
import type { DibujarPlano } from "./plano.ts";
import * as textos from "./textos.ts";

/**
 * El agente de fondo. No guarda en qué iba: en cada vuelta mira cómo está la obra y hace lo que falta. Por eso da lo
 * mismo si lo reinician, si la jefa decide en otra pantalla o si dos cosas pasan a la vez.
 *
 * Una vuelta: ubica lo que quedó sin ubicar, pone los encargos al día con los hallazgos, revisa a quién no le llegó y quién no respondió,
 * elige persona para lo que no tiene, ordena la fila de cada uno y deja los mensajes listos para enviar.
 */

/** Manda un WhatsApp. Si lanza, WhatsApp no está disponible y se intenta más tarde. */
export type Enviar = (envio: EnvioInterno) => Promise<ResultadoEnvio["estado"]>;

export interface OpcionesMotor {
  base: Base;
  modeloPara: (empresa_id: string) => Promise<LanguageModel | null>;
  enviar: Enviar;
  /**
   * El plano del piso con el recinto marcado (necesita PLANO). Con él, el primer aviso de un trabajo sale con la
   * imagen del lugar y existe `mandar_plano`. Sin él, todo sale como texto, igual que antes.
   */
  dibujarPlano?: DibujarPlano;
  /** Cuánto esperar para que una respuesta salga antes que lo siguiente. */
  respiroMs?: number;
}

/** Minutos sin respuesta antes de insistir, y otra vez lo mismo antes de buscar a otra persona. */
const ESPERA_MIN = { rojo: 5, resto: 10 } as const;
/** Cuánto espera un rojo el visto bueno antes de recordárselo a la jefa. */
const RECORDAR_JEFA_MIN = 15;
/** Trabajos nuevos que reparte en una vuelta. Lo demás sigue en la próxima. */
const MAX_POR_VUELTA = 5;
const MAX_INTENTOS = 5;

interface FilaHallazgo {
  id: string;
  codigo: string;
  tipo: string;
  prioridad: Prioridad;
  estado: EstadoHallazgo;
  manual: boolean;
  solucion: string;
  lugar: string | null;
  nivel: number | null;
  especialidad: Especialidad | null;
  cuadrilla_id: string | null;
  trabajador_id: string | null;
  cuadrilla_propuesta_id: string | null;
  trabajador_propuesto_id: string | null;
  especialidad_propuesta: Especialidad | null;
  descartados: string[];
}

interface Pendiente {
  h: FilaHallazgo;
  /** La jefa ya dijo quién: no hay nada que elegir. */
  directo: { trabajador_id: string; cuadrilla_id: string } | null;
  todos: Candidato[];
}

export interface Contexto {
  q: Consultar;
  empresa: string;
  obra: string;
}

export const normal = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** "R-101 Sala", o solo el nombre si ya trae el código del depto: "D-204 · Baño". */
export const LUGAR = "case when r.nombre ~* '[a-z]+-?[0-9]{2,}' then r.nombre else r.codigo || ' ' || r.nombre end";

export async function anotar({ q, empresa, obra }: Contexto, clase: ClasePaso, que: string, por_que: string | null = null, hallazgo_id: string | null = null) {
  await q("insert into public.paso_agente (empresa_id, obra_id, hallazgo_id, clase, que, por_que) values ($1, $2, $3, $4, $5, $6)", [empresa, obra, hallazgo_id, clase, que, por_que]);
}

export async function escribir({ q, empresa, obra }: Contexto, a: { trabajador_id: string } | { usuario_id: string }, texto: string, encargo_id: string | null = null) {
  await q("insert into public.mensaje_agente (empresa_id, obra_id, encargo_id, trabajador_id, usuario_id, texto) values ($1, $2, $3, $4, $5, $6)", [
    empresa, obra, encargo_id, "trabajador_id" in a ? a.trabajador_id : null, "usuario_id" in a ? a.usuario_id : null, texto,
  ]);
}

/** Devuelve a cuántas les escribió. */
export async function escribirJefas(c: Contexto, texto: string, encargo_id: string | null = null): Promise<number> {
  const jefas = await c.q<{ id: string }>("select id from public.usuario where empresa_id = $1 and rol = 'jefa_obra' and activo order by nombre", [c.empresa]);
  for (const j of jefas) await escribir(c, { usuario_id: j.id }, texto, encargo_id);
  return jefas.length;
}

/**
 * Alguien no puede, o no respondió: suelta todo lo que tenía de ese hallazgo. Lo que esperaba a la jefa con esa misma
 * persona también cae, y en la próxima vuelta se busca a otra.
 */
export async function soltar({ q, empresa }: Contexto, encargo: { hallazgo_id: string; trabajador_id: string }, estado: "no_puede" | "sin_respuesta", respuesta: string | null = null) {
  await q(
    `update public.encargo set estado = $4, orden = null, respuesta = coalesce($5, respuesta), respondido_en = case when $4 = 'no_puede' then now() else respondido_en end
     where empresa_id = $1 and hallazgo_id = $2 and trabajador_id = $3 and estado in ('por_aprobar', 'en_fila', 'enviado', 'aceptado')`,
    [empresa, encargo.hallazgo_id, encargo.trabajador_id, estado, respuesta],
  );
}

/** Una vuelta a la vez por obra, aunque haya dos servidores. La base suelta el candado al terminar. */
const tomarTurno = ({ q, obra }: Contexto) => q("select pg_advisory_xact_lock(hashtext('agente-vivo'), hashtext($1))", [obra]);

async function leerObra({ q, empresa, obra }: Contexto): Promise<Autonomia | null> {
  const [fila] = await q<{ autonomia: Autonomia }>(
    "select autonomia from public.obra where empresa_id = $1 and id = $2 and not agente_pausado and autonomia <> 'apagado'",
    [empresa, obra],
  );
  return fila?.autonomia ?? null;
}

/** "el pilar de la zona r101" nombra al recinto R-101, aunque lo hayan cargado después del reporte. */
export function recintoNombrado(texto: string, recintos: readonly { id: string; codigo: string }[]): string | null {
  const palabras = normal(texto).split(/[^a-z0-9]+/).filter(Boolean);
  const juntas = new Set(palabras);
  for (let i = 0; i < palabras.length; i++) {
    juntas.add(palabras.slice(i, i + 2).join(""));
    juntas.add(palabras.slice(i, i + 3).join(""));
  }
  const hallados = recintos.filter((r) => {
    const codigo = normal(r.codigo).replace(/[^a-z0-9]/g, "");
    // Solo códigos de verdad: "baño" o "12" calzarían con cualquier frase.
    return codigo.length >= 3 && /\d/.test(codigo) && /[a-z]/.test(codigo) && juntas.has(codigo);
  });
  return hallados.length === 1 ? hallados[0]!.id : null;
}

async function ubicar(c: Contexto) {
  const sueltos = await c.q<{ id: string; codigo: string; texto: string }>(
    "select id, codigo, texto from public.hallazgo where empresa_id = $1 and obra_id = $2 and recinto_id is null and texto <> '' and estado in ('propuesto', 'aprobado', 'modificado')",
    [c.empresa, c.obra],
  );
  if (sueltos.length === 0) return;
  const recintos = await c.q<{ id: string; codigo: string }>("select id, codigo from public.recinto where empresa_id = $1 and obra_id = $2", [c.empresa, c.obra]);
  for (const h of sueltos) {
    const id = recintoNombrado(h.texto, recintos);
    if (!id) continue;
    await c.q("update public.hallazgo set recinto_id = $3 where empresa_id = $1 and id = $2", [c.empresa, h.id, id]);
    await anotar(c, "ubico", `Ubicó ${h.codigo} en ${recintos.find((r) => r.id === id)!.codigo}`, "El reporte lo nombra y el recinto ya está cargado.", h.id);
  }
}

/** Los hallazgos mandan: si la jefa cerró, rechazó, deshizo o cambió a la persona, el encargo la sigue. */
async function ponerAlDia(c: Contexto) {
  const filas = await c.q<{
    id: string; tipo: string; estado: string; trabajador_id: string; cuadrilla_id: string; nombre: string; avisado: boolean;
    codigo: string; h_estado: EstadoHallazgo; h_trabajador: string | null; h_cuadrilla: string | null; manual: boolean; fallo_el_asignado: boolean;
  }>(
    `select e.id, e.tipo, e.estado, e.trabajador_id, e.cuadrilla_id, t.nombre, e.avisado_en is not null as avisado,
            h.codigo, h.estado as h_estado, h.trabajador_id as h_trabajador, h.cuadrilla_id as h_cuadrilla, h.manual,
            exists (select 1 from public.encargo v where v.hallazgo_id = h.id and v.trabajador_id = h.trabajador_id
                    and v.estado in ('no_puede', 'sin_respuesta')) as fallo_el_asignado
     from public.encargo e
     join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
     join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
     where e.empresa_id = $1 and e.obra_id = $2 and e.estado in ('por_aprobar', 'en_fila', 'enviado', 'aceptado')`,
    [c.empresa, c.obra],
  );
  const poner = (id: string, estado: "en_fila" | "terminado" | "cancelado") =>
    c.q("update public.encargo set estado = $3::text, orden = null, terminado_en = case when $3::text = 'terminado' then now() else terminado_en end where empresa_id = $1 and id = $2", [c.empresa, id, estado]);

  for (const e of filas) {
    if (e.h_estado === "cerrado") {
      await poner(e.id, e.estado === "por_aprobar" ? "cancelado" : "terminado");
      if (e.avisado) await escribir(c, { trabajador_id: e.trabajador_id }, textos.cerrado(e.nombre, e.codigo), e.id);
      continue;
    }
    const aprobado = e.h_estado === "aprobado" || e.h_estado === "modificado";
    const leToca = e.h_trabajador === e.trabajador_id || (e.h_trabajador === null && e.h_cuadrilla === e.cuadrilla_id);
    if (e.estado === "por_aprobar") {
      if (!aprobado) {
        if (e.h_estado === "rechazado" || e.manual) await poner(e.id, "cancelado");
      } else if (leToca) {
        await poner(e.id, "en_fila");
      } else if (!e.fallo_el_asignado) {
        // La jefa eligió a otra persona en la bandeja. Si el asignado falló, esto es su reemplazo y sigue esperando.
        await poner(e.id, "cancelado");
      }
      continue;
    }
    if (e.tipo === "proteger" ? e.h_estado !== "rechazado" : aprobado && leToca) continue;
    await poner(e.id, "cancelado");
    if (e.avisado) await escribir(c, { trabajador_id: e.trabajador_id }, textos.cancelado(e.nombre, e.codigo), e.id);
  }
}

/**
 * Encargos que no le llegaron a la persona. El reloj de `revisarEsperas` no corre para ellos, así que sin esto se quedan ahí.
 * - Si WhatsApp estuvo caído y el mensaje se venció, se le pide de nuevo.
 * - Si no le llega, se le avisa una vez a la jefa. Se busca a otra persona solo si WhatsApp funciona y hay alguien en la
 *   obra a quien sí le llegan: si no, con WhatsApp sin vincular la obra entera quedaría descartada de a uno.
 */
async function revisarEntregas(c: Contexto) {
  const { q, empresa, obra } = c;
  const filas = await q<{
    id: string; nombre: string; trabajador_id: string; hallazgo_id: string; codigo: string; tipo: string; lugar: string | null;
    vencido: boolean; avisada: boolean; funciona: boolean;
  }>(
    `select e.id, t.nombre, e.trabajador_id, h.id as hallazgo_id, h.codigo, h.tipo, ${LUGAR} as lugar, u.vencido,
            exists (select 1 from public.mensaje_agente m where m.empresa_id = e.empresa_id and m.encargo_id = e.id and m.usuario_id is not null
                    and m.creado_en >= e.enviado_en) as avisada,
            exists (select 1 from public.mensaje_agente m where m.empresa_id = e.empresa_id and m.estado = 'enviado' and m.creado_en > u.creado_en) as funciona
     from public.encargo e
     join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
     join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
     left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
     join lateral (
       select m.creado_en, m.estado = 'fallido' and m.intentos < ${MAX_INTENTOS} as vencido from public.mensaje_agente m
       where m.empresa_id = e.empresa_id and m.encargo_id = e.id and m.trabajador_id = e.trabajador_id and m.direccion = 'sale'
         and m.estado in ('sin_whatsapp', 'fallido') and m.creado_en >= coalesce(e.recordado_en, e.enviado_en)
       order by m.creado_en desc limit 1
     ) u on true
     where e.empresa_id = $1 and e.obra_id = $2 and e.estado = 'enviado'
       and not exists (select 1 from public.mensaje_agente m where m.empresa_id = e.empresa_id and m.encargo_id = e.id and m.trabajador_id = e.trabajador_id
                       and m.estado in ('enviado', 'pendiente') and m.creado_en >= coalesce(e.recordado_en, e.enviado_en))
     order by h.prioridad, h.creado_en`,
    [empresa, obra],
  );
  if (filas.length === 0) return;

  const personas = filas.some((e) => e.funciona && !e.vencido) ? await leerPersonas(c) : [];
  for (const e of filas) {
    if (e.vencido) {
      await q("update public.encargo set estado = 'en_fila', avisado_en = null where empresa_id = $1 and id = $2", [empresa, e.id]);
      continue;
    }
    if (e.funciona) {
      const [h] = await q<FilaHallazgo>(`${LEER_HALLAZGO} and h.id = $3`, [empresa, obra, e.hallazgo_id]);
      const alcanzables = personas.filter((p) => p.en_obra && p.con_celular && p.le_llega === true);
      if (h && candidatos(alcanzables, trabajoDe(h, new Set([...h.descartados, e.trabajador_id]))).length > 0) {
        await soltar(c, e, "sin_respuesta");
        if (e.avisada) await escribirJefas(c, textos.yaNoVa(e.nombre, e));
        await anotar(c, "reasigno", `Busca a otra persona para ${e.codigo}`, `A ${e.nombre} no le llegan los mensajes.`, e.hallazgo_id);
        continue;
      }
    }
    if (!e.avisada && (await escribirJefas(c, textos.noLeLlega(e.nombre, e), e.id)) > 0) {
      await anotar(c, "recordo", `Le pidió a la jefa de obra avisarle a ${e.nombre} por ${e.codigo}`, "No le llegó el mensaje.", e.hallazgo_id);
    }
  }
}

/** Insiste una vez y después busca a otra persona. Solo cuenta desde que el mensaje salió de verdad. */
async function revisarEsperas(c: Contexto) {
  const filas = await c.q<{ id: string; nombre: string; trabajador_id: string; hallazgo_id: string; codigo: string; tipo: string; lugar: string | null; recordado: boolean }>(
    `select e.id, t.nombre, e.trabajador_id, h.id as hallazgo_id, h.codigo, h.tipo, ${LUGAR} as lugar, e.recordado_en is not null as recordado
     from public.encargo e
     join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
     join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
     left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
     where e.empresa_id = $1 and e.obra_id = $2 and e.estado = 'enviado'
       and coalesce(e.recordado_en, e.enviado_en) < now() - make_interval(mins => case when h.prioridad = 'rojo' then ${ESPERA_MIN.rojo} else ${ESPERA_MIN.resto} end)
       and exists (select 1 from public.mensaje_agente m where m.encargo_id = e.id and m.trabajador_id = e.trabajador_id and m.direccion = 'sale' and m.estado = 'enviado'
                   and m.creado_en >= coalesce(e.recordado_en, e.enviado_en))`,
    [c.empresa, c.obra],
  );
  for (const e of filas) {
    if (!e.recordado) {
      await c.q("update public.encargo set recordado_en = now() where empresa_id = $1 and id = $2", [c.empresa, e.id]);
      await escribir(c, { trabajador_id: e.trabajador_id }, textos.recordar(e.nombre, e), e.id);
      await anotar(c, "recordo", `Le insistió a ${e.nombre} por ${e.codigo}`, "No ha respondido.", e.hallazgo_id);
    } else {
      await soltar(c, e, "sin_respuesta");
      await escribir(c, { trabajador_id: e.trabajador_id }, textos.cancelado(e.nombre, e.codigo), e.id);
      await anotar(c, "reasigno", `Busca a otra persona para ${e.codigo}`, `${e.nombre} no respondió.`, e.hallazgo_id);
    }
  }

  const lentos = await c.q<{ id: string; codigo: string }>(
    `update public.encargo e set recordado_en = now() from public.hallazgo h
     where h.id = e.hallazgo_id and h.empresa_id = e.empresa_id and e.empresa_id = $1 and e.obra_id = $2
       and e.estado = 'por_aprobar' and h.prioridad = 'rojo' and e.recordado_en is null
       and e.creado_en < now() - make_interval(mins => ${RECORDAR_JEFA_MIN})
     returning e.id, h.codigo`,
    [c.empresa, c.obra],
  );
  if (lentos.length > 0) {
    const codigos = lentos.map((l) => l.codigo).sort().join(", ");
    await escribirJefas(c, `Sigue esperando tu visto bueno: ${codigos}. Es rojo y la reparación no parte sin ti.`, lentos[0]!.id);
    await anotar(c, "recordo", `Le recordó a la jefa de obra ${codigos}`, "Es rojo y espera su visto bueno.");
  }
}

const LEER_HALLAZGO = `select h.id, h.codigo, h.tipo, h.prioridad, h.estado, h.manual, h.solucion_propuesta as solucion,
            ${LUGAR} as lugar, r.nivel, p.especialidad, h.cuadrilla_id, h.trabajador_id,
            h.cuadrilla_propuesta_id, h.trabajador_propuesto_id, cp.especialidad as especialidad_propuesta,
            coalesce((select json_agg(distinct e.trabajador_id) from public.encargo e
                      where e.hallazgo_id = h.id and e.estado in ('no_puede', 'sin_respuesta')), '[]') as descartados
     from public.hallazgo h
     left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
     left join public.partida p on p.id = h.partida_id and p.empresa_id = h.empresa_id
     left join public.cuadrilla cp on cp.id = h.cuadrilla_propuesta_id and cp.empresa_id = h.empresa_id
     where h.empresa_id = $1 and h.obra_id = $2`;

/** Qué se busca en una persona para ese hallazgo. Si la jefa aprobó solo la cuadrilla, tiene que ser de ahí. */
function trabajoDe(h: FilaHallazgo, descartados: ReadonlySet<string>): Trabajo {
  const especialidad = h.especialidad ?? h.especialidad_propuesta;
  return {
    tipo: h.tipo,
    prioridad: h.prioridad,
    nivel: h.nivel,
    especialidades: especialidad ? [especialidad] : (ESPECIALIDADES[h.tipo as keyof typeof TIPOS] ?? []),
    cuadrilla_id: h.estado !== "propuesto" && !h.trabajador_id ? h.cuadrilla_id : null,
    propuesto_id: h.trabajador_propuesto_id,
    descartados,
  };
}

/** Toda la gente de la obra, con lo que se mira para elegir. */
const leerPersonas = ({ q, empresa, obra }: Contexto) =>
  q<Persona>(
    `select t.id, t.nombre, t.cuadrilla_id, c.especialidad, t.disponible, t.telefono is not null as con_celular,
            -- Lo último que se supo: escribió, le llegó o no le llegó. Lo que venció esperando a WhatsApp no dice nada.
            (select m.estado = 'enviado' from public.mensaje_agente m
             where m.empresa_id = t.empresa_id and m.trabajador_id = t.id and m.creado_en > now() - interval '24 hours'
               and (m.estado in ('enviado', 'sin_whatsapp') or (m.estado = 'fallido' and m.intentos >= ${MAX_INTENTOS}))
             order by m.creado_en desc limit 1) as le_llega,
            exists (select 1 from public.en_obra o where o.trabajador_id = t.id and o.obra_id = c.obra_id) as en_obra,
            coalesce(d.documentos, 0) as documentos,
            coalesce((select json_object_agg(x.tipo, x.n) from (
              select h.tipo, count(*)::int as n from public.hallazgo h
              where h.empresa_id = t.empresa_id and h.trabajador_id = t.id and h.estado = 'cerrado' group by 1) x), '{}') as cerrados,
            (select count(*)::int from public.encargo e where e.trabajador_id = t.id and e.estado in ('en_fila', 'enviado', 'aceptado')) as carga,
            exists (select 1 from public.encargo e join public.hallazgo h on h.id = e.hallazgo_id
                    where e.trabajador_id = t.id and e.estado in ('enviado', 'aceptado') and h.prioridad = 'rojo') as en_rojo,
            (select r.nivel from public.encargo e join public.hallazgo h on h.id = e.hallazgo_id join public.recinto r on r.id = h.recinto_id
             where e.trabajador_id = t.id and e.estado in ('enviado', 'aceptado') order by e.estado, e.enviado_en limit 1) as nivel
     from public.trabajador t
     join public.cuadrilla c on c.id = t.cuadrilla_id and c.empresa_id = t.empresa_id
     left join app.documentos_por_trabajador($2) d on d.trabajador_id = t.id
     where t.empresa_id = $1 and c.obra_id = $2`,
    [empresa, obra],
  );

/** Hallazgos abiertos sin nadie a cargo, con sus candidatos ya puntuados. */
async function sinEncargo(c: Contexto): Promise<Pendiente[]> {
  const { q, empresa, obra } = c;
  const hallazgos = await q<FilaHallazgo>(
    `${LEER_HALLAZGO}
       and (h.estado in ('aprobado', 'modificado') or (h.estado = 'propuesto' and not h.manual))
       and not exists (select 1 from public.encargo e where e.hallazgo_id = h.id and e.tipo = 'reparar'
                       and e.estado in ('por_aprobar', 'en_fila', 'enviado', 'aceptado', 'terminado'))
       -- Ya avisó que no hay nadie: no insiste hasta que cambie quién está o la jefa lo toque.
       and not exists (
         select 1 from public.paso_agente a where a.hallazgo_id = h.id and a.clase = 'aviso' and a.cuando > now() - interval '2 hours'
           and a.cuando > h.actualizado_en
           and a.cuando > coalesce((select max(greatest(s.entrada, s.salida)) from public.asistencia s where s.obra_id = h.obra_id), '-infinity'))
     order by h.prioridad, h.creado_en limit ${MAX_POR_VUELTA}`,
    [empresa, obra],
  );
  if (hallazgos.length === 0) return [];

  const personas = await leerPersonas(c);

  return hallazgos.map((h) => {
    const descartados = new Set(h.descartados);
    if (h.estado !== "propuesto" && h.trabajador_id && !descartados.has(h.trabajador_id)) {
      return { h, directo: { trabajador_id: h.trabajador_id, cuadrilla_id: h.cuadrilla_id! }, todos: [] };
    }
    const todos = candidatos(personas, trabajoDe(h, descartados));
    // Quien va primero para este ya cuenta con uno más para el siguiente de la misma vuelta.
    const mejor = personas.find((p) => p.id === todos[0]?.trabajador.id);
    if (mejor) mejor.carga++;
    return { h, directo: null, todos };
  });
}

const CREAR = `insert into public.encargo (empresa_id, obra_id, hallazgo_id, cuadrilla_id, trabajador_id, tipo, estado, motivo, candidatos)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9::text::jsonb) on conflict do nothing returning id`;

/** Guarda la decisión, si nadie la tomó mientras el modelo pensaba. */
async function encargar(c: Contexto, autonomia: Autonomia, { h, directo, todos }: Pendiente, elegido: Candidato | null) {
  const { q, empresa, obra } = c;
  const [ahora] = await q<Pick<FilaHallazgo, "estado" | "trabajador_id" | "manual" | "prioridad">>(
    "select estado, trabajador_id, manual, prioridad from public.hallazgo where empresa_id = $1 and id = $2 for update",
    [empresa, h.id],
  );
  if (!ahora || ahora.estado !== h.estado || ahora.trabajador_id !== h.trabajador_id || ahora.manual !== h.manual || ahora.prioridad !== h.prioridad) return;

  if (directo) {
    await q(CREAR, [empresa, obra, h.id, directo.cuadrilla_id, directo.trabajador_id, "reparar", "en_fila", "Lo aprobó la jefa de obra.", "[]"]);
    return;
  }
  if (!elegido) {
    await anotar(c, "aviso", `No encontró a quién encargarle ${h.codigo}`, "Nadie disponible de esa especialidad, o ya dijeron que no pueden.", h.id);
    if (h.prioridad === "rojo") await escribirJefas(c, textos.sinNadie(h));
    return;
  }

  const { nombre, id: trabajador_id } = elegido.trabajador;
  const [t] = await q<{ cuadrilla_id: string }>("select cuadrilla_id from public.trabajador where empresa_id = $1 and id = $2 and disponible", [empresa, trabajador_id]);
  if (!t) return;
  const motivo = enFrase(elegido.razones);
  const vistos = JSON.stringify(todos.slice(0, 5).map((x) => ({ ...x, elegido: x.trabajador.id === trabajador_id })));
  const crear = (tipo: string, estado: string, lista = vistos) => q<{ id: string }>(CREAR, [empresa, obra, h.id, t.cuadrilla_id, trabajador_id, tipo, estado, motivo, lista]);

  const solo = autonomia === "por_color" && h.prioridad !== "rojo" && !h.manual;
  // La jefa aprobó la cuadrilla sin decir quién: elegir a la persona no cambia lo que aprobó.
  const eligioCuadrilla = h.estado !== "propuesto" && h.trabajador_id === null;
  if (solo || eligioCuadrilla) {
    if (solo) {
      const comoSePropuso = h.cuadrilla_propuesta_id === t.cuadrilla_id && h.trabajador_propuesto_id === trabajador_id;
      await q(
        "update public.hallazgo set estado = $3::public.estado_hallazgo, cuadrilla_id = $4, trabajador_id = $5, motivo_decision = $6 where empresa_id = $1 and id = $2",
        [empresa, h.id, h.estado !== "propuesto" ? h.estado : comoSePropuso ? "aprobado" : "modificado", t.cuadrilla_id, trabajador_id, motivo],
      );
    }
    await crear("reparar", "en_fila");
    await anotar(c, "eligio", `Le asignó ${h.codigo} a ${nombre}`, motivo, h.id);
    return;
  }

  const [pedido] = await crear("reparar", "por_aprobar");
  if (!pedido) return;
  // En rojo no se espera para que nadie se accidente. Solo se le pide a quien ya está en la obra.
  const protege = autonomia === "por_color" && h.prioridad === "rojo" && h.estado === "propuesto" && elegido.en_obra && (await crear("proteger", "en_fila", "[]")).length > 0;
  await escribirJefas(c, textos.pedirVisto(h, nombre, motivo, protege), pedido.id);
  await anotar(c, "pidio_ok", `Propone a ${nombre} para ${h.codigo} y espera a la jefa de obra`, motivo, h.id);
}

export type FilaPersona = EnFila & { trabajador_id: string; nombre: string; en_obra: boolean; hallazgo_id: string; solucion: string };

/** La fila de cada persona, ya ordenada. Con `trabajador_id`, solo la suya. */
export async function leerFilas({ q, empresa, obra }: Contexto, trabajador_id: string | null = null): Promise<Map<string, FilaPersona[]>> {
  const filas = await q<FilaPersona>(
    `select e.id, h.codigo, e.tipo as tipo_encargo, h.tipo, h.prioridad, e.estado, ${LUGAR} as lugar, r.nivel,
            app.vence_en(h.prioridad, h.creado_en) as vence_en, e.creado_en, e.respondido_en is not null as empezado, e.avisado_en is not null as avisado,
            e.trabajador_id, t.nombre, h.id as hallazgo_id, h.solucion_propuesta as solucion,
            exists (select 1 from public.en_obra o where o.trabajador_id = t.id and o.obra_id = e.obra_id) as en_obra
     from public.encargo e
     join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
     join public.trabajador t on t.id = e.trabajador_id and t.empresa_id = e.empresa_id
     left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
     where e.empresa_id = $1 and e.obra_id = $2 and e.estado in ('en_fila', 'enviado', 'aceptado') and ($3::text is null or e.trabajador_id = $3)`,
    [empresa, obra, trabajador_id],
  );
  const grupos = new Map<string, FilaPersona[]>();
  for (const f of filas) grupos.set(f.trabajador_id, [...(grupos.get(f.trabajador_id) ?? []), f]);
  for (const [id, suyas] of grupos) grupos.set(id, ordenar(suyas) as FilaPersona[]);
  return grupos;
}

/** Ordena la fila de cada persona y le avisa lo que cambió, en un solo mensaje. */
async function moverFilas(c: Contexto) {
  const { q, empresa } = c;
  for (const [trabajador_id, fila] of await leerFilas(c)) {
    for (const [i, e] of fila.entries()) await q("update public.encargo set orden = $3 where empresa_id = $1 and id = $2 and orden is distinct from $3", [empresa, e.id, i + 1]);

    const primero = fila[0]!;
    // Lo de quien no ha llegado queda en su lista y la recibe completa al llegar. Un rojo que ya aprobó la jefa no espera.
    if (!primero.en_obra && primero.prioridad !== "rojo") continue;
    const nuevos = fila.filter((e) => !e.avisado);
    const pide = primero.estado === "en_fila";
    if (!pide && nuevos.length === 0) continue;

    const interrumpe = pide ? (fila.find((e) => e !== primero && e.estado !== "en_fila") ?? null) : null;
    if (interrumpe) await q("update public.encargo set estado = 'en_fila' where empresa_id = $1 and trabajador_id = $2 and id <> $3 and estado in ('enviado', 'aceptado')", [empresa, trabajador_id, primero.id]);
    if (pide) await q("update public.encargo set estado = 'enviado', enviado_en = now(), recordado_en = null where empresa_id = $1 and id = $2", [empresa, primero.id]);
    for (const e of nuevos) await q("update public.encargo set avisado_en = now() where empresa_id = $1 and id = $2", [empresa, e.id]);

    await escribir(
      c,
      { trabajador_id },
      pide ? textos.pedir(primero.nombre, fila, sinNormativa(primero.solucion), interrumpe) : textos.sumar(primero.nombre, nuevos, fila),
      primero.id,
    );
    if (pide) {
      await anotar(
        c,
        "encargo",
        primero.tipo_encargo === "proteger" ? `Le pidió a ${primero.nombre} proteger la zona de ${primero.codigo}` : `Le encargó ${primero.codigo} a ${primero.nombre}`,
        interrumpe ? `Interrumpe ${interrumpe.codigo}: lo rojo va primero.` : fila.length > 1 ? "Es lo primero de su fila." : null,
        primero.hallazgo_id,
      );
    } else {
      await anotar(c, "orden", `Ordenó la fila de ${primero.nombre}: ${fila.map((e) => e.codigo).join(", ")}`, "Por prioridad, plazo y piso, sin interrumpir lo que está haciendo.");
    }
  }
}

export function crearMotor({ base, modeloPara, enviar, dibujarPlano, respiroMs = 1500 }: OpcionesMotor) {
  const enCurso = new Map<string, Promise<void>>();
  const otraVez = new Set<string>();

  const conObra = <T>(empresa: string, obra: string, hacer: (c: Contexto) => Promise<T>) =>
    base.comoAgente(empresa, async (q) => {
      const c = { q, empresa, obra };
      await tomarTurno(c);
      return hacer(c);
    });

  async function vuelta(empresa: string, obra: string) {
    const pendientes = await conObra(empresa, obra, async (c) => {
      // También en pausa: si la jefa cambia algo, quien lo estaba haciendo tiene que saberlo.
      await ponerAlDia(c);
      if (!(await leerObra(c))) return null;
      await ubicar(c);
      await revisarEntregas(c);
      await revisarEsperas(c);
      return sinEncargo(c);
    });
    if (pendientes === null) return;

    // El modelo piensa fuera de la transacción: puede demorar.
    const modelo = pendientes.some((p) => finalistas(p.todos).length > 1) ? await modeloPara(empresa).catch(() => null) : null;
    const elegidos = await Promise.all(
      pendientes.map(async ({ h, todos }) => {
        const mejores = finalistas(todos);
        return mejores.length === 0 ? null : elegirFinalista(modelo, { tipo: h.tipo, lugar: h.lugar, prioridad: h.prioridad, solucion: sinNormativa(h.solucion) }, mejores);
      }),
    );

    await conObra(empresa, obra, async (c) => {
      const autonomia = await leerObra(c);
      if (!autonomia) return;
      for (const [i, p] of pendientes.entries()) await encargar(c, autonomia, p, elegidos[i]!);
      await moverFilas(c);
    });
    if (pendientes.length === MAX_POR_VUELTA) otraVez.add(`${empresa}/${obra}`);
  }

  /** La imagen del plano para un aviso. Si no se puede dibujar, el aviso sale igual, sin ella. */
  async function planoDe(empresa: string, obra: string, codigo: string) {
    if (!dibujarPlano) return undefined;
    try {
      const p = await dibujarPlano(empresa, obra, codigo);
      return p && "imagen" in p ? p.imagen : undefined;
    } catch (e) {
      console.warn(`[vivo] sin plano para ${codigo}:`, (e as Error).message);
      return undefined;
    }
  }

  /**
   * Manda ahora, sin pasar por la cola, y deja el mensaje anotado con cómo le fue. Para lo que pide una persona en
   * el chat (el plano de un recinto): así sabe al tiro si salió. A quién va ya lo revisó quien llama, en esta obra.
   */
  async function enviarAhora(empresa: string, obra: string, a: { trabajador_id: string } | { usuario_id: string }, texto: string, imagen?: ImagenEnvio): Promise<ResultadoEnvio["estado"]> {
    const [d] = await base.comoAgente(empresa, (q) =>
      q<{ telefono: string | null; usuario_id: string | null; correo: string | null }>(
        `select regexp_replace(t.telefono, '[^0-9]', '', 'g') as telefono, u.id as usuario_id, u.email as correo
         from (select 1) x
         left join public.trabajador t on t.empresa_id = $1 and t.id = $2
         left join public.usuario u on u.empresa_id = $1 and u.id = $3 and u.activo`,
        [empresa, "trabajador_id" in a ? a.trabajador_id : null, "usuario_id" in a ? a.usuario_id : null],
      ),
    );
    let estado: ResultadoEnvio["estado"] = "sin_whatsapp";
    if (d?.usuario_id || d?.telefono) {
      try {
        estado = await enviar({
          empresa_id: empresa,
          texto,
          ...(d.usuario_id ? { usuario_id: d.usuario_id, ...(d.correo && { correo: d.correo }) } : { telefono: d.telefono! }),
          ...(imagen && { imagen }),
        });
      } catch (e) {
        console.warn("[vivo] no se pudo enviar:", (e as Error).message);
        estado = "fallido";
      }
    }
    await base.comoAgente(empresa, (q) =>
      q("insert into public.mensaje_agente (empresa_id, obra_id, trabajador_id, usuario_id, texto, estado, intentos) values ($1, $2, $3, $4, $5, $6, 1)", [
        empresa, obra, "trabajador_id" in a ? a.trabajador_id : null, "usuario_id" in a ? a.usuario_id : null, texto, estado,
      ]),
    );
    return estado;
  }

  /** Envía lo que quedó listo. Lo que no salió se vuelve a intentar en la próxima vuelta. */
  async function despachar(empresa: string, obra: string) {
    const salen = await base.comoAgente(empresa, (q) =>
      q<{ id: string; texto: string; intentos: number; telefono: string | null; usuario_id: string | null; correo: string | null; viejo: boolean; recinto: string | null }>(
        // recinto: el primer aviso de un trabajo a quien lo va a hacer lleva el plano de dónde es.
        `select m.id, m.texto, m.intentos, regexp_replace(t.telefono, '[^0-9]', '', 'g') as telefono, m.usuario_id, u.email as correo,
                m.creado_en < now() - interval '3 hours' as viejo,
                case when m.trabajador_id is not null and not exists (
                  select 1 from public.mensaje_agente a where a.empresa_id = m.empresa_id and a.encargo_id = m.encargo_id
                    and a.trabajador_id = m.trabajador_id and a.direccion = 'sale' and a.creado_en < m.creado_en
                ) then r.codigo end as recinto
         from public.mensaje_agente m
         left join public.trabajador t on t.id = m.trabajador_id and t.empresa_id = m.empresa_id
         left join public.usuario u on u.id = m.usuario_id and u.empresa_id = m.empresa_id
         left join public.encargo e on e.id = m.encargo_id and e.empresa_id = m.empresa_id
         left join public.hallazgo h on h.id = e.hallazgo_id and h.empresa_id = e.empresa_id
         left join public.recinto r on r.id = h.recinto_id and r.empresa_id = h.empresa_id
         where m.empresa_id = $1 and m.obra_id = $2 and m.estado = 'pendiente' and m.direccion = 'sale' order by m.creado_en limit 30`,
        [empresa, obra],
      ),
    );
    for (const m of salen) {
      let estado: ResultadoEnvio["estado"];
      if (!m.telefono && !m.usuario_id) estado = "sin_whatsapp";
      // Un "te toca esto" de hace horas confunde más de lo que ayuda.
      else if (m.viejo) estado = "fallido";
      else {
        try {
          const imagen = m.recinto ? await planoDe(empresa, obra, m.recinto) : undefined;
          estado = await enviar({
            empresa_id: empresa,
            texto: m.texto,
            ...(m.usuario_id ? { usuario_id: m.usuario_id, ...(m.correo && { correo: m.correo }) } : { telefono: m.telefono! }),
            ...(imagen && { imagen }),
          });
        } catch (e) {
          // WhatsApp caído: los demás tampoco van a salir. Se mantiene el orden para la próxima.
          console.warn("[vivo] no se pudo enviar:", (e as Error).message);
          return;
        }
      }
      const queda = estado === "fallido" && !m.viejo && m.intentos + 1 < MAX_INTENTOS ? "pendiente" : estado;
      await base.comoAgente(empresa, (q) => q("update public.mensaje_agente set estado = $3, intentos = intentos + 1 where empresa_id = $1 and id = $2", [empresa, m.id, queda]));
    }
  }

  /** Revisa una obra. Si ya se está revisando, da otra vuelta al terminar. */
  function revisar(empresa: string, obra: string): Promise<void> {
    const clave = `${empresa}/${obra}`;
    const actual = enCurso.get(clave);
    if (actual) {
      otraVez.add(clave);
      return actual;
    }
    const p = (async () => {
      let vueltas = 0;
      do {
        otraVez.delete(clave);
        await vuelta(empresa, obra);
        await despachar(empresa, obra);
      } while (otraVez.has(clave) && ++vueltas < 20);
    })().finally(() => enCurso.delete(clave));
    enCurso.set(clave, p);
    return p;
  }

  /** Para cuando algo cambió: no hace esperar a quien lo cambió. */
  const despertar = (empresa: string, obra: string) => void revisar(empresa, obra).catch((e) => console.error("[vivo] falla en la vuelta:", e));

  /** Ya se avisó en el log que la base no tiene tareas programadas. */
  let sinTareas = false;

  async function latido() {
    type Obra = { empresa_id: string; obra_id: string };
    // Tareas programadas (0013): también en obras donde el agente solo propone. Cada una en su obra y con su candado.
    // Si la base todavía no tiene 0013, sigue con lo de siempre: las tareas no pueden dejar sin revisar las obras.
    const conTareas = await base.comoAgente(null, (q) => q<Obra>("select empresa_id, obra_id from app.obras_con_tareas()")).catch((e) => {
      if (!sinTareas) console.warn("[vivo] sin tareas programadas (¿falta la migración 0013?):", (e as Error).message);
      sinTareas = true;
      return [] as Obra[];
    });
    for (const o of conTareas) {
      await conObra(o.empresa_id, o.obra_id, correrTareas).catch((e) => console.error(`[vivo] falla en las tareas de la obra ${o.obra_id}:`, e));
    }
    const vivas = await base.comoAgente(null, (q) => q<Obra>("select empresa_id, obra_id from app.obras_vivas()"));
    // Una vuelta por obra: también despacha lo que dejaron las tareas.
    const obras = new Map([...conTareas, ...vivas].map((o) => [`${o.empresa_id}/${o.obra_id}`, o]));
    for (const o of obras.values()) await revisar(o.empresa_id, o.obra_id).catch((e) => console.error(`[vivo] falla en la obra ${o.obra_id}:`, e));
  }

  return {
    revisar,
    despertar,
    enviarAhora,
    /** El plano de un recinto de la obra, o null si este servidor no tiene PLANO. */
    dibujarPlano: dibujarPlano ?? null,
    latido,
    conObra,
    respiro: () => new Promise<void>((listo) => setTimeout(listo, respiroMs)),
    modeloPara: (empresa: string) => modeloPara(empresa).catch(() => null),
    /** Revisa todas las obras cada cierto tiempo. Devuelve cómo detenerlo. */
    iniciar(cadaMs = 60_000) {
      let vivo = true;
      let reloj: NodeJS.Timeout;
      const seguir = async () => {
        await latido().catch((e) => console.error("[vivo] no se pudo revisar:", (e as Error).message));
        if (vivo) reloj = setTimeout(seguir, cadaMs);
      };
      reloj = setTimeout(seguir, 3_000);
      return () => {
        vivo = false;
        clearTimeout(reloj);
      };
    },
  };
}

export type Motor = ReturnType<typeof crearMotor>;
