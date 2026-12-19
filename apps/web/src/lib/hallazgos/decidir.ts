/**
 * Reglas de la pantalla de aprobación, sin React ni Next. En el servicio manda el agente
 * (`POST /api/hallazgos/:id/decision`); aquí se repiten solo para el modo de ejemplo y el formulario.
 */
import type { Asignacion, Cuadrilla, EntradaDecision, Hallazgo, PersonaRef, Prioridad } from "@trenoma/contracts";

const ORDEN: Record<Prioridad, number> = { rojo: 0, amarillo: 1, verde: 2 };

/** Propuestas sin revisar: primero lo rojo y, dentro de cada color, lo que lleva más tiempo esperando. */
export function porRevisar(hallazgos: Hallazgo[]): Hallazgo[] {
  return hallazgos
    .filter((h) => h.estado === "propuesto")
    .sort((a, b) => ORDEN[a.prioridad] - ORDEN[b.prioridad] || Date.parse(a.creado_en) - Date.parse(b.creado_en));
}

/** La decisión no se puede tomar. El mensaje se muestra tal cual. */
export class ErrorDecision extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErrorDecision";
  }
}

/** Sin una respuesta clara no se puede decir que falló: pudo quedar guardada. */
export const SIN_RESPUESTA = "No se sabe si la decisión quedó guardada. Revisa la señal y mira si sigue en la lista antes de repetirla.";

function buscarAsignacion(cuadrillas: Cuadrilla[], cuadrillaId: string, trabajadorId: string | null): Asignacion {
  const cuadrilla = cuadrillas.find((c) => c.id === cuadrillaId);
  if (!cuadrilla) throw new ErrorDecision("Esa cuadrilla no es de esta obra. Elige otra.");
  const trabajador = cuadrilla.trabajadores.find((t) => t.id === trabajadorId);
  if (trabajadorId !== null && !trabajador) throw new ErrorDecision("Ese trabajador no es de esa cuadrilla. Elige otro.");
  return {
    cuadrilla: { id: cuadrilla.id, nombre: cuadrilla.nombre },
    trabajador: trabajador ? { id: trabajador.id, nombre: trabajador.nombre } : null,
  };
}

/** Modo de ejemplo: el hallazgo después de la decisión, con las mismas reglas que el agente. */
export function aplicarDecision(
  h: Hallazgo,
  decision: EntradaDecision,
  { quien, ahora, cuadrillas }: { quien: PersonaRef; ahora: string; cuadrillas: Cuadrilla[] },
): Hallazgo {
  const desde = decision.accion === "cerrar" ? ["aprobado", "modificado"] : ["propuesto"];
  if (!desde.includes(h.estado)) throw new ErrorDecision(`${h.codigo} ya está ${h.estado}.`);
  const aprobado = { aprobado_por: quien, aprobado_en: ahora };
  switch (decision.accion) {
    case "aprobar":
      if (!h.asignacion_propuesta) throw new ErrorDecision(`${h.codigo} no trae cuadrilla propuesta. Asígnale una.`);
      return { ...h, ...aprobado, estado: "aprobado", asignacion: h.asignacion_propuesta };
    case "cambiar": {
      const asignacion = decision.asignacion
        ? buscarAsignacion(cuadrillas, decision.asignacion.cuadrilla_id, decision.asignacion.trabajador_id)
        : h.asignacion_propuesta;
      if (!asignacion) throw new ErrorDecision("Falta elegir la cuadrilla.");
      return { ...h, ...aprobado, estado: "modificado", prioridad: decision.prioridad ?? h.prioridad, asignacion };
    }
    case "rechazar":
      return { ...h, estado: "rechazado" };
    case "cerrar":
      return { ...h, estado: "cerrado", cerrado_en: ahora };
  }
}

export interface FormularioCambio {
  prioridad: Prioridad;
  /** "" = sin elegir. */
  cuadrillaId: string;
  /** "" = que lo defina la cuadrilla. */
  trabajadorId: string;
  motivo: string;
}

export type ErroresCambio = Partial<Record<"cuadrilla" | "motivo" | "general", string>>;

/**
 * Pasa el formulario Cambiar a la decisión del contrato, mandando solo lo que cambió. `guardada` es la asignación que
 * tiene el servicio: si el agente eligió después a otra persona, hay que mandarla aunque solo cambie el color.
 */
export function armarCambio(h: Hallazgo, f: FormularioCambio, guardada: Asignacion | null = h.asignacion_propuesta): { decision?: EntradaDecision; errores?: ErroresCambio } {
  const errores: ErroresCambio = {};
  const motivo = f.motivo.trim();
  if (!f.cuadrillaId) errores.cuadrilla = "Elige la cuadrilla que hará el trabajo.";
  if (!motivo) errores.motivo = "Escribe el motivo. Queda en el registro.";

  const propuesta = h.asignacion_propuesta;
  const otraPrioridad = f.prioridad !== h.prioridad;
  const difiere = (a: Asignacion | null) => f.cuadrillaId !== (a?.cuadrilla.id ?? "") || f.trabajadorId !== (a?.trabajador?.id ?? "");
  const otraAsignacion = difiere(propuesta);
  if (f.cuadrillaId && !otraPrioridad && !otraAsignacion) {
    errores.general = "No cambiaste nada. Cambia la prioridad, la cuadrilla o el trabajador, o vuelve y aprueba la propuesta.";
  }
  if (Object.keys(errores).length > 0) return { errores };
  return {
    decision: {
      accion: "cambiar",
      ...(otraPrioridad && { prioridad: f.prioridad }),
      ...((otraAsignacion || difiere(guardada)) && { asignacion: { cuadrilla_id: f.cuadrillaId, trabajador_id: f.trabajadorId || null } }),
      motivo,
    },
  };
}

/** "Aprobaste H-031: J. Reyes, Cuadrilla Obra gruesa 2." Para avisar qué quedó guardado. */
export function resumenDecision(h: Hallazgo): string {
  const a = h.asignacion;
  const quien = a && (a.trabajador ? `${a.trabajador.nombre}, ${a.cuadrilla.nombre}` : a.cuadrilla.nombre);
  if (h.estado === "rechazado") return `Rechazaste ${h.codigo}.`;
  if (h.estado === "cerrado") return `Cerraste ${h.codigo}.`;
  return `Aprobaste ${h.codigo}${h.estado === "modificado" ? " con cambios" : ""}: ${quien}.`;
}
