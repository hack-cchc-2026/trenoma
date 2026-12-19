import type { Prioridad } from "@trenoma/contracts";
import type { TIPOS } from "./tipos.ts";

/**
 * Semáforo y nivel de servicio (tarea 2.2). El modelo propone la prioridad, pero el código pone un piso
 * según el tipo: un riesgo para las personas nunca queda bajo rojo, aunque el modelo se equivoque o la
 * frase intente bajarlo. El código solo sube la prioridad, nunca la baja.
 */

/** Qué significa cada color para la cuadrilla. Mismo texto que el contrato y la app. */
export const NIVEL_SERVICIO = {
  rojo: { plazo: "hoy", dias: 0, cuando: "Hay riesgo para las personas o se detiene la obra" },
  amarillo: { plazo: "esta semana", dias: 7, cuando: "Si se deja, empeora o atrasa otras partidas" },
  verde: { plazo: "leve", dias: 30, cuando: "Detalle de terminación o aseo, sin riesgo" },
} as const satisfies Record<Prioridad, { plazo: string; dias: number; cuando: string }>;

/** Prioridad mínima de cada tipo. Los que no aparecen los decide el modelo. */
export const PRIORIDAD_MINIMA: Partial<Record<keyof typeof TIPOS, Prioridad>> = {
  // Caída de altura o eléctrico: riesgo de vida.
  "Falta baranda": "rojo",
  "Vano sin tapar": "rojo",
  "Andamio inseguro": "rojo",
  "Tablero sin tapa": "rojo",
  "Cable expuesto": "rojo",
  // Daño que avanza o tapa una vía de escape.
  Filtración: "amarillo",
  "Hormigón dañado": "amarillo",
  "Paso obstruido": "amarillo",
};

const ORDEN: Record<Prioridad, number> = { verde: 0, amarillo: 1, rojo: 2 };

export interface PrioridadRevisada {
  prioridad: Prioridad;
  /** true si el código subió lo que propuso el modelo. */
  subida: boolean;
  plazo: (typeof NIVEL_SERVICIO)[Prioridad]["plazo"];
}

/** Aplica el piso del tipo a lo que propuso el modelo. */
export function revisarPrioridad(tipo: string, propuesta: Prioridad): PrioridadRevisada {
  const minima = PRIORIDAD_MINIMA[tipo as keyof typeof TIPOS];
  const prioridad = minima !== undefined && ORDEN[minima] > ORDEN[propuesta] ? minima : propuesta;
  return { prioridad, subida: prioridad !== propuesta, plazo: NIVEL_SERVICIO[prioridad].plazo };
}

/** Texto para las instrucciones del modelo. */
export const GUIA_PRIORIDAD = [
  ...Object.entries(NIVEL_SERVICIO).map(([color, n]) => `- ${color} (${n.plazo}): ${n.cuando}.`),
  `- Siempre rojo, como mínimo: ${tiposCon("rojo")}.`,
  `- Siempre amarillo, como mínimo: ${tiposCon("amarillo")}.`,
  "- Si dudas entre dos colores, elige el más alto. La jefa de obra lo puede bajar.",
].join("\n");

function tiposCon(color: Prioridad): string {
  return Object.entries(PRIORIDAD_MINIMA)
    .filter(([, p]) => p === color)
    .map(([t]) => t)
    .join(", ");
}
