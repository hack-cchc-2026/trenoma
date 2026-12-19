/**
 * Muros a partir de los bordes de los recintos.
 *
 * Todos los bordes son horizontales o verticales. Se agrupan por línea, se
 * cuenta cuántos recintos tocan cada tramo y se unen los tramos contiguos:
 *  - tocado por 1 recinto  → muro exterior (20 cm)
 *  - tocado por 2 o más    → muro interior (12 cm), compartido, sale una sola vez
 * Cada muro es un rectángulo centrado en su línea, alargado medio espesor en
 * cada punta para que las esquinas cierren.
 */
import type { Rect } from "./disposicion.ts";
import { redondear } from "./util.ts";

export const ESPESOR_EXTERIOR = 0.2;
export const ESPESOR_INTERIOR = 0.12;

export interface Muro {
  orientacion: "h" | "v";
  /** y para horizontales, x para verticales. */
  linea: number;
  desde: number;
  hasta: number;
  tipo: "exterior" | "interior";
  espesor: number;
  poligono: [number, number][];
}

const k = (n: number) => redondear(n, 3);

export function calcularMuros(rects: Rect[]): Muro[] {
  const lineas = new Map<string, { orientacion: "h" | "v"; linea: number; tramos: [number, number][] }>();
  const agregar = (orientacion: "h" | "v", linea: number, a: number, b: number) => {
    const clave = `${orientacion}:${k(linea)}`;
    if (!lineas.has(clave)) lineas.set(clave, { orientacion, linea: k(linea), tramos: [] });
    lineas.get(clave)!.tramos.push([k(Math.min(a, b)), k(Math.max(a, b))]);
  };
  for (const r of rects) {
    agregar("h", r.y, r.x, r.x + r.w);
    agregar("h", r.y + r.h, r.x, r.x + r.w);
    agregar("v", r.x, r.y, r.y + r.h);
    agregar("v", r.x + r.w, r.y, r.y + r.h);
  }

  const muros: Muro[] = [];
  const claves = [...lineas.keys()].sort();
  for (const clave of claves) {
    const { orientacion, linea, tramos } = lineas.get(clave)!;
    const cortes = [...new Set(tramos.flat())].sort((a, b) => a - b);
    let actual: { desde: number; hasta: number; tipo: Muro["tipo"] } | null = null;
    const cerrar = () => {
      if (actual && actual.hasta - actual.desde > 1e-6) muros.push(crearMuro(orientacion, linea, actual));
      actual = null;
    };
    for (let i = 0; i < cortes.length - 1; i++) {
      const a = cortes[i]!;
      const b = cortes[i + 1]!;
      const cuenta = tramos.filter(([t0, t1]) => t0 <= a + 1e-9 && t1 >= b - 1e-9).length;
      if (cuenta === 0) {
        cerrar();
        continue;
      }
      const tipo = cuenta === 1 ? "exterior" : "interior";
      if (actual && actual.tipo === tipo && Math.abs(actual.hasta - a) < 1e-9) actual.hasta = b;
      else {
        cerrar();
        actual = { desde: a, hasta: b, tipo };
      }
    }
    cerrar();
  }
  return muros;
}

function crearMuro(
  orientacion: "h" | "v",
  linea: number,
  t: { desde: number; hasta: number; tipo: Muro["tipo"] },
): Muro {
  const espesor = t.tipo === "exterior" ? ESPESOR_EXTERIOR : ESPESOR_INTERIOR;
  const m = espesor / 2;
  const a = t.desde - m;
  const b = t.hasta + m;
  const poligono: [number, number][] =
    orientacion === "h"
      ? [
          [a, linea - m],
          [b, linea - m],
          [b, linea + m],
          [a, linea + m],
        ]
      : [
          [linea - m, a],
          [linea + m, a],
          [linea + m, b],
          [linea - m, b],
        ];
  return {
    orientacion,
    linea,
    desde: t.desde,
    hasta: t.hasta,
    tipo: t.tipo,
    espesor,
    poligono: poligono.map(([x, y]) => [k(x), k(y)]),
  };
}
