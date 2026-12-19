/**
 * Vocabulario visual del dominio: cómo se ve y cómo se nombra cada prioridad,
 * estado, rol y capa. Si packages/contracts define estos valores distinto,
 * manda contracts: ajusta aquí los ids y avisa al equipo.
 */
import type { CapaId, Prioridad } from "../tokens";

export type { CapaId, Prioridad };

export interface PrioridadMeta {
  etiqueta: string;
  /** Nivel de servicio: plazo para resolver. */
  plazo: string;
  descripcion: string;
  /** Forma del ícono: el color nunca va solo (daltonismo, sol directo). */
  forma: "octagono" | "triangulo" | "circulo";
}

export const PRIORIDAD: Record<Prioridad, PrioridadMeta> = {
  rojo: { etiqueta: "Rojo", plazo: "Hoy", descripcion: "Riesgo o bloqueo: se resuelve hoy", forma: "octagono" },
  amarillo: { etiqueta: "Amarillo", plazo: "Esta semana", descripcion: "Afecta avance o calidad: esta semana", forma: "triangulo" },
  verde: { etiqueta: "Verde", plazo: "Leve", descripcion: "Detalle menor: cuando haya holgura", forma: "circulo" },
};

/** Orden para listas priorizadas. */
export const ORDEN_PRIORIDAD: Prioridad[] = ["rojo", "amarillo", "verde"];

export type EstadoHallazgo = "propuesto" | "aprobado" | "modificado" | "rechazado" | "cerrado";

export const ESTADO: Record<EstadoHallazgo, { etiqueta: string; descripcion: string }> = {
  propuesto: { etiqueta: "Propuesta del agente", descripcion: "Esperando revisión de la jefa de obra" },
  aprobado: { etiqueta: "Aprobado", descripcion: "Asignado a la cuadrilla" },
  modificado: { etiqueta: "Aprobado con cambios", descripcion: "La jefa de obra cambió prioridad o trabajador" },
  rechazado: { etiqueta: "Rechazado", descripcion: "No procede" },
  cerrado: { etiqueta: "Cerrado", descripcion: "Trabajo terminado y verificado" },
};

export type Rol =
  | "jefa_obra"
  | "capataz"
  | "prevencionista"
  | "oficina_tecnica"
  | "administrador_contrato"
  | "bodeguero";

export const ROL: Record<Rol, string> = {
  jefa_obra: "Jefa de obra",
  capataz: "Capataz",
  prevencionista: "Prevencionista",
  oficina_tecnica: "Oficina técnica",
  administrador_contrato: "Administrador de contrato",
  bodeguero: "Bodeguero",
};

export const CAPA: Record<Exclude<CapaId, "recinto" | "cuadricula">, string> = {
  arquitectura: "Arquitectura",
  estructura: "Estructura",
  electrica: "Eléctrica",
  sanitaria: "Sanitaria",
  clima: "Clima",
  gas: "Gas",
};
