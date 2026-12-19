/**
 * 3.23 · Nombre de un recinto por lo que tiene adentro, cuando el CAD no trae textos de piezas. Los muebles
 * suelen venir explotados (líneas sueltas, sin nombre de bloque), así que se agrupan las líneas que se tocan
 * en objetos y cada objeto se reconoce por su tamaño:
 *
 * - WC y lavamanos: ~0,35–0,6 × 0,45–0,8 m, con curvas. Tina o receptáculo: ~0,6–0,9 × 1,2–1,9 m, con curvas.
 * - Cama: ~0,85–2,45 × 1,85–2,6 m.
 * - Silla: ~0,35–0,65 m por lado, con curvas. Sillón o sofá: ~0,55–1 × 1,2–3,2 m.
 * - Electrodomésticos: lo que venga en una capa de electrodomésticos o de cocina.
 * - Terraza: el recinto calza con el contorno de un achurado (pavimento exterior).
 *
 * Es una propuesta: el nombre se puede cambiar en «Editar plano».
 */
import type { Punto } from "@trenoma/contracts";
import { areaDe } from "../ifc.ts";

export interface FuentesMuebles {
  /** Trazos de capas de muebles y artefactos. */
  muebles: Punto[][];
  /** Trazos de capas de electrodomésticos o cocina. */
  electrodomesticos: Punto[][];
  /** Contornos cerrados de achurados (pavimentos). */
  achurados: Punto[][];
}

export const CAPA_MUEBLES = /mueble|mobil|furn|artefac|equip|sanitar|bath|baño|bano|toilet|\bwc\b|applian|electrodom|cocina|kitchen/i;
export const CAPA_ELECTRODOMESTICOS = /applian|electrodom|refri|kitchen|cocina|horno|stove/i;

interface Objeto {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  trazos: number;
  curvas: number;
  /** Puntos del trazo más largo: una línea suelta (2 puntos) no es un mueble. */
  puntos: number;
}

export type Tipo = "Baño" | "Dormitorio" | "Estar comedor" | "Estar" | "Cocina" | "Terraza";

/** Un tipo de pieza propuesto por recinto (o null), en el mismo orden. */
export function nombresPorMuebles(recintos: Punto[][], fuentes: FuentesMuebles): (Tipo | null)[] {
  const objetos = agrupar(fuentes.muebles);
  const electro = agrupar(fuentes.electrodomesticos);
  const tipos: (Tipo | null)[] = recintos.map((pol) => {
    const area = areaDe(pol);
    const centro = (o: Objeto) => ({ x: (o.x0 + o.x1) / 2, y: (o.y0 + o.y1) / 2 });
    const adentro = objetos.filter((o) => (o.trazos >= 2 || o.puntos >= 4) && dentro(centro(o), pol));
    let sanitarios = 0, tinas = 0, camas = 0, sillas = 0, sofas = 0;
    for (const o of adentro) {
      const a = Math.min(o.x1 - o.x0, o.y1 - o.y0);
      const b = Math.max(o.x1 - o.x0, o.y1 - o.y0);
      const curvo = o.curvas >= 2;
      if (curvo && a >= 0.35 && a <= 0.65 && b <= 0.65) sillas++;
      if (curvo && a >= 0.35 && a <= 0.6 && b >= 0.45 && b <= 0.8) sanitarios++;
      if (curvo && a >= 0.6 && a <= 0.9 && b >= 1.2 && b <= 1.9) tinas++;
      if (a >= 0.85 && a <= 2.45 && b >= 1.85 && b <= 2.6) camas++;
      if (a >= 0.55 && a <= 1 && b >= 1.2 && b <= 3.2) sofas++;
    }
    if (area >= 20 && (sillas >= 3 || sofas >= 1)) return "Estar comedor";
    if (area <= 12 && (sanitarios >= 1 || tinas >= 1)) return "Baño";
    if (electro.some((o) => dentro(centro(o), pol)) && area <= 30) return "Cocina";
    if (camas >= 1 && area <= 30) return "Dormitorio";
    if (sofas >= 1 && area >= 6) return "Estar";
    // Terraza: un achurado cerrado que calza con el recinto.
    const calza = fuentes.achurados.some((h) => {
      const ah = areaDe(h);
      if (ah < area * 0.6 || ah > area * 1.5) return false;
      const c = h.reduce((s, p) => ({ x: s.x + p.x / h.length, y: s.y + p.y / h.length }), { x: 0, y: 0 });
      return dentro(c, pol);
    });
    if (calza) return "Terraza";
    return null;
  });
  return tipos;
}

/** Junta los trazos que se tocan (2 cm) en objetos. */
function agrupar(trazos: Punto[][]): Objeto[] {
  if (!trazos.length) return [];
  const cajas: Objeto[] = trazos.map((t) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of t) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    return { x0, y0, x1, y1, trazos: 1, curvas: t.length > 6 ? 1 : 0, puntos: t.length };
  });
  // Unión de cajas que se tocan, con una grilla de 1 m para no comparar todo con todo.
  const padre = cajas.map((_, i) => i);
  const raiz = (i: number): number => {
    while (padre[i] !== i) i = padre[i] = padre[padre[i]!]!;
    return i;
  };
  const M = 0.02;
  const celdas = new Map<string, number[]>();
  cajas.forEach((c, i) => {
    for (let gx = Math.floor(c.x0 - M); gx <= Math.floor(c.x1 + M); gx++)
      for (let gy = Math.floor(c.y0 - M); gy <= Math.floor(c.y1 + M); gy++) {
        const clave = `${gx},${gy}`;
        const lista = celdas.get(clave) ?? [];
        for (const j of lista) {
          const d = cajas[j]!;
          if (c.x0 - M <= d.x1 && d.x0 - M <= c.x1 && c.y0 - M <= d.y1 && d.y0 - M <= c.y1) padre[raiz(i)] = raiz(j);
        }
        lista.push(i);
        celdas.set(clave, lista);
      }
  });
  const grupos = new Map<number, Objeto>();
  cajas.forEach((c, i) => {
    const r = raiz(i);
    const g = grupos.get(r);
    if (!g) grupos.set(r, { ...c });
    else {
      g.x0 = Math.min(g.x0, c.x0);
      g.y0 = Math.min(g.y0, c.y0);
      g.x1 = Math.max(g.x1, c.x1);
      g.y1 = Math.max(g.y1, c.y1);
      g.trazos += c.trazos;
      g.curvas += c.curvas;
      g.puntos = Math.max(g.puntos, c.puntos);
    }
  });
  // Un objeto más grande que una pieza (un mesón que recorre la cocina, por ejemplo) no se reconoce.
  return [...grupos.values()].filter((o) => o.x1 - o.x0 <= 4 && o.y1 - o.y0 <= 4);
}

function dentro(p: Punto, pol: Punto[]): boolean {
  let si = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[i]!;
    const b = pol[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) si = !si;
  }
  return si;
}
