import type { Asignacion, Cuadrilla, Encargo, Hallazgo, PersonaEnObra } from "@trenoma/contracts";
import { porRevisar } from "./decidir.ts";

/** Qué ve la jefa en la pestaña Propuestas. Sin red ni React, para probarlo solo. */

export interface Propuesta {
  /** Como se muestra: si el agente ya eligió a alguien, `asignacion_propuesta` es esa persona. */
  hallazgo: Hallazgo;
  /** El encargo que espera el visto bueno. Aprobar la propuesta es aprobar este encargo. null si el agente todavía no elige. */
  encargo: Encargo | null;
  /** La asignación que quedó guardada al reportar. Se usa para saber si un cambio tiene que mandar a la persona. */
  guardada: Asignacion | null;
}

type Cuadrillas = readonly Pick<Cuadrilla, "id" | "nombre" | "trabajadores">[];

function asignacionDe({ trabajador }: Encargo, cuadrillas: Cuadrillas, personas: readonly PersonaEnObra[]): Asignacion {
  const c = cuadrillas.find((x) => x.trabajadores.some((t) => t.id === trabajador.id));
  // Sin la lista de cuadrillas igual se muestra a quién se aprueba; para cambiarla hay que elegir una.
  const nombre = c?.nombre ?? personas.find((p) => p.trabajador.id === trabajador.id)?.cuadrilla ?? "Sin cuadrilla";
  return { cuadrilla: { id: c?.id ?? "", nombre }, trabajador };
}

/**
 * El agente propone a otra persona para algo ya aprobado. Solo si lo propuso después de aprobarse: recién tomada la
 * decisión, la propuesta vieja sigue unos segundos en `por_aprobar`, hasta que el agente la pone al día.
 */
export const esReemplazo = (h: Hallazgo, e: Encargo): boolean =>
  e.estado === "por_aprobar" && (h.estado === "aprobado" || h.estado === "modificado") && Date.parse(e.creado_en) > Date.parse(h.aprobado_en!);

/**
 * Propuestas por revisar, con la persona que el agente eligió después según quién está en la obra y su carga.
 * `reemplazos`: trabajos ya aprobados donde la persona no pudo y el agente propone a otra.
 */
export function propuestasDe(
  hallazgos: Hallazgo[],
  encargos: readonly Encargo[],
  cuadrillas: Cuadrillas,
  personas: readonly PersonaEnObra[],
): { propuestas: Propuesta[]; reemplazos: Encargo[] } {
  const esperan = encargos.filter((e) => e.estado === "por_aprobar");
  const propuestas = porRevisar(hallazgos).map((h): Propuesta => {
    const encargo = esperan.find((e) => e.hallazgo.id === h.id) ?? null;
    return { hallazgo: encargo ? { ...h, asignacion_propuesta: asignacionDe(encargo, cuadrillas, personas) } : h, encargo, guardada: h.asignacion_propuesta };
  });
  const porId = new Map(hallazgos.map((h) => [h.id, h]));
  return { propuestas, reemplazos: esperan.filter((e) => porId.has(e.hallazgo.id) && esReemplazo(porId.get(e.hallazgo.id)!, e)) };
}
