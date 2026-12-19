import type { Encargo, EstadoHallazgo, Hallazgo, Prioridad } from "@trenoma/contracts";
import { cuandoLegible } from "../registro/cuando.ts";
import { esReemplazo } from "./propuestas.ts";

/** Pestaña Reportes: todo lo que se reportó en la obra, en cualquier estado. Sin red ni React, para probarlo solo. */

export const ETAPAS = {
  propuesto: "Espera decisión",
  en_trabajo: "En trabajo",
  cerrado: "Cerrado",
  rechazado: "Rechazado",
} as const;
export type Etapa = keyof typeof ETAPAS;

const ETAPA: Record<EstadoHallazgo, Etapa> = {
  propuesto: "propuesto",
  aprobado: "en_trabajo",
  modificado: "en_trabajo",
  rechazado: "rechazado",
  cerrado: "cerrado",
};
export const etapaDe = (h: Pick<Hallazgo, "estado">): Etapa => ETAPA[h.estado];

export interface Reporte {
  hallazgo: Hallazgo;
  /** Quién lo tiene, o null si nadie. */
  persona: string | null;
  /** En qué va, en una frase. */
  avance: string;
}

const VIVOS: ReadonlySet<Encargo["estado"]> = new Set(["por_aprobar", "en_fila", "enviado", "aceptado", "terminado"]);

function avanceDe(h: Hallazgo, e: Encargo | undefined, quien: string | null, ahora: Date): string {
  switch (h.estado) {
    case "propuesto":
      return quien ? `Se propone a ${quien}. Espera decisión.` : "Espera decisión. Falta elegir a quién.";
    case "rechazado":
      return "Se rechazó.";
    case "cerrado":
      return `Se cerró: ${cuandoLegible(h.cerrado_en ?? h.creado_en, ahora).toLowerCase()}.`;
  }
  switch (e?.estado) {
    case "por_aprobar":
      return `Se propone a ${quien} de reemplazo. Espera decisión.`;
    case "en_fila":
      return `Está en la fila de ${quien}.`;
    case "enviado":
      return `${quien} todavía no responde.`;
    case "aceptado":
      return `${quien} lo está haciendo.`;
    case "terminado":
      return `${quien} dice que terminó. Falta cerrarlo.`;
  }
  return quien ? `Asignado a ${quien}.` : "Aprobado, sin nadie a cargo.";
}

/** Del más nuevo al más antiguo. */
export function reportesDe(hallazgos: Hallazgo[], encargos: readonly Encargo[], ahora: Date): Reporte[] {
  // Un hallazgo tiene a lo más un encargo vivo de reparar; los de proteger la zona no dicen en qué va el trabajo.
  const vivo = new Map(encargos.filter((e) => e.tipo === "reparar" && VIVOS.has(e.estado)).map((e) => [e.hallazgo.id, e]));
  return [...hallazgos]
    .sort((a, b) => Date.parse(b.creado_en) - Date.parse(a.creado_en) || b.codigo.localeCompare(a.codigo))
    .map((hallazgo) => {
      const abierto = etapaDe(hallazgo) === "propuesto" || etapaDe(hallazgo) === "en_trabajo";
      let e = abierto ? vivo.get(hallazgo.id) : undefined;
      if (e?.estado === "por_aprobar" && hallazgo.estado !== "propuesto" && !esReemplazo(hallazgo, e)) e = undefined;
      const a = hallazgo.asignacion ?? (hallazgo.estado === "propuesto" ? hallazgo.asignacion_propuesta : null);
      const persona = e?.trabajador.nombre ?? a?.trabajador?.nombre ?? a?.cuadrilla.nombre ?? null;
      return { hallazgo, persona, avance: avanceDe(hallazgo, e, persona, ahora) };
    });
}

export interface FiltroReportes {
  texto: string;
  etapa: Etapa | "todas";
  prioridad: Prioridad | "todas";
}
export const SIN_FILTRO_REPORTES: FiltroReportes = { texto: "", etapa: "todas", prioridad: "todas" };

const simple = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** La búsqueda mira código, tipo, frase, lugar, quién reportó y quién lo tiene. */
export function filtrarReportes(lista: Reporte[], f: FiltroReportes): Reporte[] {
  const buscado = simple(f.texto.trim());
  return lista.filter(
    ({ hallazgo: h, persona }) =>
      (f.etapa === "todas" || etapaDe(h) === f.etapa) &&
      (f.prioridad === "todas" || h.prioridad === f.prioridad) &&
      (!buscado || simple([h.codigo, h.tipo, h.texto, h.zona?.codigo, h.zona?.nombre, h.reportado_por.nombre, persona].filter(Boolean).join(" ")).includes(buscado)),
  );
}
