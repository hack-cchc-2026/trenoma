import type { TIPOS } from "./tipos.ts";

/**
 * Normativa chilena que aplica a cada tipo de hallazgo (tarea 3.5). Son reglas escritas a mano y revisadas una por una
 * en su fuente. El código, y no el modelo, decide qué regla se cita: depende solo del tipo, que es una lista fija.
 * Si no se pudo confirmar el número de artículo, se cita solo la norma.
 */
export interface Regla {
  id: string;
  /** Cómo se cita: norma y, si se confirmó, artículo o punto. */
  norma: string;
  /** Lo que exige, en palabras de obra. */
  exige: string;
  /** Tipos de hallazgo a los que aplica. */
  tipos: readonly (keyof typeof TIPOS)[];
}

/**
 * Las más específicas van primero: la solución cita las dos primeras que aplican a su tipo, y ver_soluciones las
 * muestra todas.
 */
export const REGLAS: readonly Regla[] = [
  {
    id: "nch998",
    norma: "NCh 998",
    exige: "el andamio se calcula, arma, inspecciona y usa según los requisitos generales de seguridad de andamios",
    tipos: ["Andamio inseguro"],
  },
  {
    id: "nch2501",
    norma: "NCh 2501/1",
    exige: "el andamio metálico modular cumple los requisitos de sus piezas, uniones y bases de apoyo",
    tipos: ["Andamio inseguro"],
  },
  {
    id: "ric02",
    norma: "DS 8/2019 de Energía, pliego RIC N°02, puntos 6.1.3 y 6.1.11",
    exige: "el tablero tiene cubierta cubre equipos y puerta cerrada, y sus partes con tensión solo se alcanzan sacando la cubierta, por personal calificado",
    tipos: ["Tablero sin tapa"],
  },
  {
    id: "nch350",
    norma: "NCh 350",
    exige: "las instalaciones eléctricas provisionales de la obra cumplen requisitos mínimos de seguridad",
    tipos: ["Tablero sin tapa", "Cable expuesto"],
  },
  {
    id: "nch1258",
    norma: "NCh 1258",
    exige: "el arnés, las líneas de vida y los conectores para detener una caída cumplen esta norma",
    tipos: ["Falta baranda", "Vano sin tapar", "Andamio inseguro"],
  },
  {
    id: "ds594-art7",
    norma: "DS 594, art. 7",
    exige: "los pisos y pasillos de tránsito se mantienen libres de obstáculos, para moverse seguro también en una emergencia",
    tipos: ["Paso obstruido"],
  },
  {
    id: "ds594-art37-evacuacion",
    norma: "DS 594, art. 37",
    exige: "las vías de evacuación y las salidas se mantienen señalizadas y libres de obstrucciones",
    tipos: ["Paso obstruido"],
  },
  {
    id: "ds594-art37-peligro",
    norma: "DS 594, art. 37",
    exige: "se elimina todo factor de peligro para la salud o la integridad de los trabajadores, y las zonas de peligro se señalizan",
    tipos: ["Falta baranda", "Vano sin tapar", "Tablero sin tapa", "Cable expuesto"],
  },
  {
    id: "ds594-art53",
    norma: "DS 594, art. 53",
    exige: "el empleador entrega sin costo los elementos de protección personal que el riesgo exige y enseña a usarlos, y el trabajador los usa mientras está expuesto",
    tipos: ["Falta baranda", "Vano sin tapar", "Andamio inseguro"],
  },
];

/** Cuántas reglas se citan en la solución. Las demás las muestra ver_soluciones. */
const MAX_CITADAS = 2;

/** Marca donde empieza la normativa dentro de la solución guardada. */
export const MARCA = " Normativa: ";

export const reglasDe = (tipo: keyof typeof TIPOS): Regla[] => REGLAS.filter((r) => r.tipos.includes(tipo));

/** La solución sin la normativa que agregó el código, ni lo que el modelo haya escrito después de la misma marca. */
export function sinNormativa(solucion: string): string {
  const i = solucion.indexOf(MARCA.trim());
  return i < 0 ? solucion : solucion.slice(0, i).trim();
}

/** Agrega al final de la solución las reglas que aplican al tipo. Lo decide el código, no el modelo. */
export function conNormativa(tipo: keyof typeof TIPOS, solucion: string): { solucion: string; citadas: Regla[] } {
  // Si el modelo solo escribió la marca y algo después, se queda su texto sin la marca: nunca una solución vacía.
  const base = sinNormativa(solucion) || solucion.replace(MARCA.trim(), "").trim();
  const citadas = reglasDe(tipo).slice(0, MAX_CITADAS);
  if (citadas.length === 0) return { solucion: base, citadas };
  const cita = citadas.map((r) => `${r.norma} (${r.exige})`).join("; ");
  return { solucion: `${/[.!?]$/.test(base) ? base : `${base}.`}${MARCA}${cita}.`, citadas };
}
