/**
 * Disposición de los recintos en planta, piso por piso.
 *
 * Cada recinto cae en uno de tres grupos según lo que traiga la planilla:
 *  1. coordenadas: x, y, ancho y largo → se dibuja exactamente ahí.
 *  2. medidas: ancho y largo sin posición → se ordena en filas (estantería),
 *     respetando sus medidas.
 *  3. superficie: solo m² → "treemap cuadrado" (algoritmo squarified de
 *     Bruls et al.): se reparte un rectángulo de proporción 1,6:1 cuya área
 *     es la suma de los m² del piso, en recintos lo más cuadrados posible.
 *     Cada recinto conserva sus m² exactos; no hay pasillos ni puertas.
 * Los grupos 2 y 3 se ponen a la derecha de lo anterior, separados 2 m.
 */
import type { FilaPlanilla } from "./planilla.ts";
import { maximo, minimo } from "./util.ts";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Metodo = "coordenadas" | "medidas" | "superficie";

export interface RecintoUbicado {
  fila: FilaPlanilla;
  rect: Rect;
  metodo: Metodo;
}

export const PROPORCION_PISO = 1.6;
export const SEPARACION_GRUPOS = 2;

export function areaDe(f: FilaPlanilla): number {
  if (f.ancho && f.largo) return f.ancho * f.largo;
  return f.m2 ?? 0;
}

export function disponerPiso(filas: FilaPlanilla[]): RecintoUbicado[] {
  const conCoord = filas.filter((f) => f.x !== null && f.y !== null && (f.ancho !== null || f.m2 !== null));
  const resto = filas.filter((f) => !conCoord.includes(f));
  const conMedidas = resto.filter((f) => f.ancho !== null && f.largo !== null);
  const soloSuperficie = resto.filter((f) => !conMedidas.includes(f));

  const ubicados: RecintoUbicado[] = conCoord.map((f) => {
    // Con coordenadas pero sin ancho/largo: cuadrado con sus m².
    const w = f.ancho ?? (f.largo ? f.m2! / f.largo : Math.sqrt(f.m2!));
    const h = f.largo ?? (f.ancho ? f.m2! / f.ancho : Math.sqrt(f.m2!));
    return { fila: f, rect: { x: f.x!, y: f.y!, w, h }, metodo: "coordenadas" };
  });

  let origenX = ubicados.length ? maximo(ubicados.map((u) => u.rect.x + u.rect.w)) + SEPARACION_GRUPOS : 0;
  const origenY = ubicados.length ? minimo(ubicados.map((u) => u.rect.y)) : 0;

  if (conMedidas.length) {
    const est = estanteria(conMedidas, origenX, origenY);
    ubicados.push(...est);
    origenX = maximo(est.map((u) => u.rect.x + u.rect.w)) + SEPARACION_GRUPOS;
  }
  if (soloSuperficie.length) {
    const total = soloSuperficie.reduce((s, f) => s + areaDe(f), 0);
    const w = Math.sqrt(total * PROPORCION_PISO);
    const h = total / w;
    const rects = squarify(
      soloSuperficie.map((f) => ({ item: f, area: areaDe(f) })),
      { x: origenX, y: origenY, w, h },
    );
    for (const { item, rect } of rects) ubicados.push({ fila: item, rect, metodo: "superficie" });
  }

  // Devolver en el orden de la planilla.
  return filas.map((f) => ubicados.find((u) => u.fila === f)!);
}

/** Filas de recintos de izquierda a derecha, con ancho máximo ≈ √(área total × 1,6). */
function estanteria(filas: FilaPlanilla[], x0: number, y0: number): RecintoUbicado[] {
  const total = filas.reduce((s, f) => s + areaDe(f), 0);
  const anchoMax = Math.max(Math.sqrt(total * PROPORCION_PISO), ...filas.map((f) => f.ancho!));
  const out: RecintoUbicado[] = [];
  let x = x0;
  let y = y0;
  let altoFila = 0;
  for (const f of filas) {
    if (x > x0 && x - x0 + f.ancho! > anchoMax + 1e-9) {
      x = x0;
      y += altoFila;
      altoFila = 0;
    }
    out.push({ fila: f, rect: { x, y, w: f.ancho!, h: f.largo! }, metodo: "medidas" });
    x += f.ancho!;
    altoFila = Math.max(altoFila, f.largo!);
  }
  return out;
}

/** Treemap "squarified": reparte `contenedor` en rectángulos con el área de cada item. */
export function squarify<T>(items: { item: T; area: number }[], contenedor: Rect): { item: T; rect: Rect }[] {
  const pendientes = [...items].sort((a, b) => b.area - a.area);
  const out: { item: T; rect: Rect }[] = [];
  let r = { ...contenedor };

  const peor = (fila: number[], lado: number) => {
    const suma = fila.reduce((s, a) => s + a, 0);
    const max = maximo(fila);
    const min = minimo(fila);
    return Math.max((lado * lado * max) / (suma * suma), (suma * suma) / (lado * lado * min));
  };

  while (pendientes.length) {
    const lado = Math.min(r.w, r.h);
    const fila = [pendientes.shift()!];
    while (pendientes.length) {
      const actual = fila.map((i) => i.area);
      const conSiguiente = [...actual, pendientes[0]!.area];
      if (peor(conSiguiente, lado) <= peor(actual, lado)) fila.push(pendientes.shift()!);
      else break;
    }
    const suma = fila.reduce((s, i) => s + i.area, 0);
    if (r.w >= r.h) {
      // Columna a la izquierda, recintos apilados hacia abajo.
      const anchoCol = suma / r.h;
      let y = r.y;
      for (const i of fila) {
        const h = i.area / anchoCol;
        out.push({ item: i.item, rect: { x: r.x, y, w: anchoCol, h } });
        y += h;
      }
      r = { x: r.x + anchoCol, y: r.y, w: r.w - anchoCol, h: r.h };
    } else {
      // Franja arriba, recintos de izquierda a derecha.
      const altoFila = suma / r.w;
      let x = r.x;
      for (const i of fila) {
        const w = i.area / altoFila;
        out.push({ item: i.item, rect: { x, y: r.y, w, h: altoFila } });
        x += w;
      }
      r = { x: r.x, y: r.y + altoFila, w: r.w, h: r.h - altoFila };
    }
  }
  return out;
}

export function seSolapan(a: Rect, b: Rect, tol = 1e-6): boolean {
  return a.x < b.x + b.w - tol && b.x < a.x + a.w - tol && a.y < b.y + b.h - tol && b.y < a.y + a.h - tol;
}
