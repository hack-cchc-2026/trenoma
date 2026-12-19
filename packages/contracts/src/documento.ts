import { z } from "zod";
import { ArchivoObra, ClaseDocumento, ubicarArchivo } from "./archivo.ts";
import { FechaHora, Id, Prioridad } from "./comun.ts";
import type { EstadoHallazgo, Hallazgo } from "./hallazgo.ts";
import type { Registro } from "./registro.ts";

/**
 * 3.30 · Documentos del agente: la propuesta o el informe de cada hallazgo y el reporte de cada día.
 *
 * No se guardan: se arman al abrirlos con lo que hay en la base, así nunca quedan viejos. El texto es el que escribió
 * el agente al proponer y lo que decidieron las personas; aquí no se vuelve a llamar al modelo.
 */
export const SeccionDocumento = z.object({
  titulo: z.string().min(1),
  texto: z.string().nullable(),
  /** Pares para mostrar: "Dónde" → "D-204 · Baño". */
  datos: z.array(z.object({ nombre: z.string().min(1), valor: z.string().min(1) })),
  lista: z.array(
    z.object({
      texto: z.string().min(1),
      detalle: z.string().nullable(),
      prioridad: Prioridad.nullable(),
      /** Documento al que lleva, si hay. */
      documento_id: Id.nullable(),
    }),
  ),
});
export type SeccionDocumento = z.infer<typeof SeccionDocumento>;

export const Documento = z.object({
  /** "hallazgo-<id>" o "dia-2026-12-19". */
  id: Id,
  clase: ClaseDocumento,
  empresa_id: Id,
  obra_id: Id,
  /** Como aparece en la carpeta: "Informe H-031 · Filtración". */
  nombre: z.string().min(1),
  /** true mientras la jefa de obra no decida: se muestra como propuesta del agente. */
  es_propuesta: z.boolean(),
  prioridad: Prioridad.nullable(),
  /** En palabras: "Por decidir", "En curso", "Cerrado". null en el reporte diario. */
  estado: z.string().nullable(),
  creado_en: FechaHora,
  /** Ruta de la foto del hallazgo en Storage. Hay que firmarla, igual que `Hallazgo.foto_url`. */
  foto_url: z.string().min(1).nullable(),
  /** Encargo con la foto final (`API.fotoEncargo`), si la persona la mandó. */
  encargo_foto_id: Id.nullable(),
  secciones: z.array(SeccionDocumento),
});
export type Documento = z.infer<typeof Documento>;

const ZONA = "America/Santiago";
const dia = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
const fecha = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA, day: "numeric", month: "long", year: "numeric" });
const hora = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "2026-12-19", en hora de Chile. */
export const diaChile = (momento: string | Date): string => dia.format(new Date(momento));
const cuando = (iso: string) => `${fecha.format(new Date(iso))}, ${hora.format(new Date(iso))}`;

const ESTADO: Record<EstadoHallazgo, string> = {
  propuesto: "Por decidir",
  aprobado: "En curso",
  modificado: "En curso, con cambios de la jefa de obra",
  rechazado: "Rechazado",
  cerrado: "Cerrado",
};
const PRIORIDAD = { rojo: "Hoy", amarillo: "Esta semana", verde: "Leve" } as const;

export const idDocumento = (h: Pick<Hallazgo, "id">) => `hallazgo-${h.id}`;
export const idDiario = (fechaDia: string) => `dia-${fechaDia}`;

/** Qué pide un id de documento, o null si no tiene esa forma. */
export function leerIdDocumento(id: string): { hallazgo_id: string } | { dia: string } | null {
  const h = /^hallazgo-(.+)$/.exec(id)?.[1];
  if (h) return { hallazgo_id: h };
  const d = /^dia-(\d{4}-\d{2}-\d{2})$/.exec(id)?.[1];
  return d && !Number.isNaN(Date.parse(d)) ? { dia: d } : null;
}

const claseDe = (h: Pick<Hallazgo, "estado">): ClaseDocumento => (h.estado === "propuesto" ? "propuesta" : "informe");
const nombreDe = (h: Pick<Hallazgo, "estado" | "codigo" | "tipo">) => `${h.estado === "propuesto" ? "Propuesta" : "Informe"} ${h.codigo} · ${h.tipo}`;
const nombreDiario = (d: string) => `Reporte diario del ${fecha.format(new Date(`${d}T12:00:00Z`))}`;
/** A quién le toca: lo que dejó la jefa de obra o, si todavía no decide, lo que propuso el agente. */
const trabajadorDe = (h: Hallazgo) => (h.asignacion ?? h.asignacion_propuesta)?.trabajador ?? null;

export const enlaceDocumento = (id: string, obra_id: string) => `/db/documento/${encodeURIComponent(id)}?obra=${encodeURIComponent(obra_id)}`;

/** Los documentos del agente que existen para estos hallazgos: uno por hallazgo y uno por cada día con reportes. */
export function documentosDe(hallazgos: readonly Hallazgo[]): ArchivoObra[] {
  const deIa = { origen: "ia", tipo: "Documento del agente", peso: null, subido_por: null } as const;
  const dias = new Map<string, ArchivoObra>();
  const propios = hallazgos.map((h): ArchivoObra => {
    const d = diaChile(h.creado_en);
    const clave = `${h.obra_id}:${d}`;
    const anterior = dias.get(clave);
    // El reporte lleva la hora de lo último que se reportó ese día.
    if (!anterior || Date.parse(anterior.creado_en) < Date.parse(h.creado_en)) {
      const id = idDiario(d);
      dias.set(clave, {
        ...deIa,
        id: `ia:${h.obra_id}:${id}`,
        nombre: nombreDiario(d),
        ruta: ubicarArchivo({ origen: "ia", nombre: "", clase: "diario" }),
        obra_id: h.obra_id,
        creado_en: h.creado_en,
        trabajador: null,
        hallazgo: null,
        enlace: enlaceDocumento(id, h.obra_id),
      });
    }
    return {
      ...deIa,
      id: `ia:${h.obra_id}:${idDocumento(h)}`,
      nombre: nombreDe(h),
      ruta: ubicarArchivo({ origen: "ia", nombre: "", clase: claseDe(h) }),
      obra_id: h.obra_id,
      creado_en: h.creado_en,
      trabajador: trabajadorDe(h),
      hallazgo: h.codigo,
      enlace: enlaceDocumento(idDocumento(h), h.obra_id),
    };
  });
  return [...propios, ...dias.values()];
}

type Dato = [nombre: string, valor: string | null | undefined | false];
const seccion = (titulo: string, partes: { texto?: string | null; datos?: Dato[]; lista?: SeccionDocumento["lista"] }): SeccionDocumento => ({
  titulo,
  texto: partes.texto?.trim() || null,
  datos: (partes.datos ?? []).flatMap(([nombre, valor]) => (valor ? [{ nombre, valor }] : [])),
  lista: partes.lista ?? [],
});
const conAlgo = (s: SeccionDocumento) => s.texto !== null || s.datos.length > 0 || s.lista.length > 0;

const asignado = (a: Hallazgo["asignacion"]) => a && [a.trabajador?.nombre, a.cuadrilla.nombre].filter(Boolean).join(", ");
/** Con el código y el piso, sin repetirlos si el nombre del recinto ya los dice. */
const lugar = ({ zona: z }: Hallazgo) =>
  z && [z.nombre.includes(z.codigo) ? null : z.codigo, z.nombre, /piso/i.test(z.nombre) ? null : `piso ${z.nivel}`].filter(Boolean).join(" · ");

const historia = (registro: readonly Registro[]): SeccionDocumento["lista"] =>
  [...registro]
    .sort((a, b) => Date.parse(a.cuando) - Date.parse(b.cuando))
    .map((r) => ({
      texto: `${r.quien.tipo === "agente" ? "El agente" : r.quien.nombre} ${r.que}`,
      detalle: [cuando(r.cuando), r.por_que].filter(Boolean).join(" · "),
      prioridad: null,
      documento_id: null,
    }));

export interface ExtrasDocumento {
  registro?: readonly Registro[];
  /** Plazo según la prioridad. */
  vence_en?: string | null;
  encargo_foto_id?: string | null;
}

/** Propuesta o informe de un hallazgo. */
export function documentoDeHallazgo(h: Hallazgo, { registro = [], vence_en, encargo_foto_id = null }: ExtrasDocumento = {}): Documento {
  const propuesta = h.estado === "propuesto";
  // El agente agrega la normativa al final de la solución, después de esta marca (services/agente, normativa.ts).
  const [solucion, normativa] = h.solucion_propuesta.split(/\s*Normativa:\s*/, 2);
  const abierto = h.estado !== "cerrado" && h.estado !== "rechazado";
  return {
    id: idDocumento(h),
    clase: claseDe(h),
    empresa_id: h.empresa_id,
    obra_id: h.obra_id,
    nombre: nombreDe(h),
    es_propuesta: propuesta,
    prioridad: h.prioridad,
    estado: ESTADO[h.estado],
    creado_en: h.creado_en,
    foto_url: h.foto_url,
    encargo_foto_id,
    secciones: [
      seccion("Qué se reportó", {
        texto: h.texto,
        datos: [
          ["Problema", h.tipo],
          ["Dónde", lugar(h) ?? "Sin ubicar en el plano"],
          ["Partida", h.partida && `${h.partida.codigo} · ${h.partida.nombre}`],
          ["Reportado por", h.reportado_por.nombre],
          ["Cuándo", cuando(h.creado_en)],
        ],
      }),
      seccion("Solución que propone el agente", { texto: solucion || h.solucion_propuesta }),
      seccion("Normativa que aplica", { texto: normativa }),
      seccion("Quién y para cuándo", {
        datos: [
          ["Propuesto por el agente", asignado(h.asignacion_propuesta) ?? "Sin cuadrilla"],
          ["Asignado a", asignado(h.asignacion)],
          ["Prioridad", PRIORIDAD[h.prioridad]],
          ["Plazo", abierto && vence_en ? cuando(vence_en) : null],
          ["Decidido por", h.aprobado_por?.nombre],
          ["Decidido", h.aprobado_en && cuando(h.aprobado_en)],
          ["Cerrado", h.cerrado_en && cuando(h.cerrado_en)],
        ],
      }),
      seccion("Historial", { lista: historia(registro) }),
    ].filter(conAlgo),
  };
}

/**
 * Reporte de un día: lo que se reportó y lo que se decidió. `hallazgos` y `registro` son los de la obra; aquí se
 * eligen los de ese día. null si ese día no se reportó nada.
 */
export function documentoDelDia(d: string, hallazgos: readonly Hallazgo[], registro: readonly Registro[] = []): Documento | null {
  const orden = { rojo: 0, amarillo: 1, verde: 2 } as const;
  const delDia = hallazgos
    .filter((h) => diaChile(h.creado_en) === d)
    .sort((a, b) => orden[a.prioridad] - orden[b.prioridad] || Date.parse(a.creado_en) - Date.parse(b.creado_en));
  const primero = delDia[0];
  if (!primero) return null;
  const n = (p: Hallazgo["prioridad"]) => String(delDia.filter((h) => h.prioridad === p).length);
  const cuantos = (...estados: EstadoHallazgo[]) => String(delDia.filter((h) => estados.includes(h.estado)).length);
  return {
    id: idDiario(d),
    clase: "diario",
    empresa_id: primero.empresa_id,
    obra_id: primero.obra_id,
    nombre: nombreDiario(d),
    es_propuesta: false,
    prioridad: null,
    estado: null,
    creado_en: delDia.reduce((u, h) => (Date.parse(h.creado_en) > Date.parse(u) ? h.creado_en : u), primero.creado_en),
    foto_url: null,
    encargo_foto_id: null,
    secciones: [
      seccion("Resumen del día", {
        datos: [
          ["Hallazgos reportados", String(delDia.length)],
          ["Para hoy", n("rojo")],
          ["Para esta semana", n("amarillo")],
          ["Leves", n("verde")],
          ["Por decidir", cuantos("propuesto")],
          ["En curso", cuantos("aprobado", "modificado")],
          ["Cerrados", cuantos("cerrado")],
        ],
      }),
      seccion("Qué se reportó", {
        lista: delDia.map((h) => ({
          texto: `${h.codigo} · ${h.tipo}`,
          detalle: [lugar(h), ESTADO[h.estado], asignado(h.asignacion ?? h.asignacion_propuesta), `Reportó ${h.reportado_por.nombre}`].filter(Boolean).join(" · "),
          prioridad: h.prioridad,
          documento_id: idDocumento(h),
        })),
      }),
      seccion("Qué se hizo ese día", { lista: historia(registro.filter((r) => diaChile(r.cuando) === d)) }),
    ].filter(conAlgo),
  };
}
