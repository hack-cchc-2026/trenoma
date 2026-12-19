/**
 * 3.23 · Escaleras en un plano CAD. Un tramo de escalera se dibuja como una serie de peldaños: líneas
 * paralelas del mismo largo, a la misma distancia una de otra (huella de 0,15 a 0,45 m). Un achurado también
 * son líneas paralelas, pero va dentro de un contorno cerrado y con cortes; por eso se pide una serie
 * seguida y sin contorno que la encierre.
 *
 * Cada escalera queda como un rectángulo: el de sus peldaños, crecido con los trazos de la misma capa que lo
 * tocan (zancas, el otro tramo, la flecha de subida).
 */
import type { Punto } from "@trenoma/contracts";
import { areaDe } from "../ifc.ts";
import { maximo, minimo } from "../util.ts";

export interface OpcionesEscaleras {
  /** Peldaños seguidos mínimos para que sea escalera. */
  peldañosMinimos?: number;
  huellaMinima?: number;
  huellaMaxima?: number;
  /** Largo mínimo y máximo de un peldaño (ancho del tramo), en metros. */
  anchoMinimo?: number;
  anchoMaximo?: number;
}

interface Caja {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Eje en que se sube (perpendicular a los peldaños), si los peldaños van en x o en y. */
  corre?: "x" | "y";
}

export interface Escalera {
  poligono: Punto[];
  corre?: "x" | "y";
}

const cajaDe = (ps: Punto[]): Caja => ({
  x0: minimo(ps.map((p) => p.x)),
  y0: minimo(ps.map((p) => p.y)),
  x1: maximo(ps.map((p) => p.x)),
  y1: maximo(ps.map((p) => p.y)),
});
const tocan = (a: Caja, b: Caja, m: number) => a.x0 - m <= b.x1 && b.x0 - m <= a.x1 && a.y0 - m <= b.y1 && b.y0 - m <= a.y1;
const unir = (a: Caja, b: Caja): Caja => ({ corre: a.corre ?? b.corre, x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const dentro = (p: Punto, pol: Punto[]) => {
  let si = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[i]!;
    const b = pol[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) si = !si;
  }
  return si;
};

/**
 * Busca escaleras en los trazos de cada capa (`capas`: una lista de trazos por capa). Devuelve un polígono
 * (rectángulo) por escalera, con el eje en que se sube.
 */
export function detectarEscaleras(capas: Punto[][][], opciones: OpcionesEscaleras = {}, nombres: string[] = []): Escalera[] {
  const minimos = opciones.peldañosMinimos ?? 7;
  const huellaMin = opciones.huellaMinima ?? 0.15;
  const huellaMax = opciones.huellaMaxima ?? 0.45;
  const anchoMin = opciones.anchoMinimo ?? 0.6;
  const anchoMax = opciones.anchoMaximo ?? 3;
  const cajas: Caja[] = [];

  capas.forEach((trazos, indice) => {
    const esCapaEscalera = /escal|stair|grada|pelda/i.test(nombres[indice] ?? "");
    // Centros de los tramos cortos (guiones de un achurado).
    const cortos: Punto[] = [];
    for (const t of trazos)
      for (let i = 1; i < t.length; i++)
        if (Math.hypot(t[i]!.x - t[i - 1]!.x, t[i]!.y - t[i - 1]!.y) < 0.6) cortos.push({ x: (t[i]!.x + t[i - 1]!.x) / 2, y: (t[i]!.y + t[i - 1]!.y) / 2 });
    const deCapa: Caja[] = [];
    const cerrados = trazos.filter((t) => t.length >= 4 && Math.hypot(t[0]!.x - t.at(-1)!.x, t[0]!.y - t.at(-1)!.y) < 0.02);
    // Peldaños candidatos: tramos rectos, agrupados por dirección (de a 2°) y largo (de a 4 cm).
    const grupos = new Map<string, { a: Punto; b: Punto; ux: number; uy: number; off: number; s0: number; s1: number }[]>();
    for (const t of trazos) {
      for (let i = 1; i < t.length; i++) {
        const a = t[i - 1]!;
        const b = t[i]!;
        const largo = Math.hypot(b.x - a.x, b.y - a.y);
        if (largo < anchoMin || largo > anchoMax) continue;
        let ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (ang < 0) ang += Math.PI;
        if (ang >= Math.PI - 1e-6) ang = 0;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const sa = a.x * ux + a.y * uy;
        const sb = b.x * ux + b.y * uy;
        const clave = `${Math.round((ang * 180) / Math.PI / 2)}:${Math.round(largo / 0.04)}`;
        const lista = grupos.get(clave) ?? [];
        lista.push({ a, b, ux, uy, off: -a.x * uy + a.y * ux, s0: Math.min(sa, sb), s1: Math.max(sa, sb) });
        grupos.set(clave, lista);
      }
    }
    for (const lista of grupos.values()) {
      if (lista.length < minimos) continue;
      lista.sort((p, q) => p.off - q.off);
      // Series seguidas: misma huella (±25 %) y peldaños uno frente al otro (se traslapan casi enteros).
      let inicio = 0;
      const cerrar = (fin: number) => {
        if (fin - inicio + 1 < minimos) return;
        const serie = lista.slice(inicio, fin + 1);
        const caja = cajaDe(serie.flatMap((s) => [s.a, s.b]));
        const centro = { x: (caja.x0 + caja.x1) / 2, y: (caja.y0 + caja.y1) / 2 };
        const areaCaja = Math.max((caja.x1 - caja.x0) * (caja.y1 - caja.y0), 0.01);
        // Un contorno cerrado que la encierra de cerca: es un achurado (terraza, piso), no una escalera. Salvo
        // en una capa de escaleras con peldaños de línea entera: el achurado viene en guiones (tramos cortos).
        const contorno = cerrados.find((pol) => dentro(centro, pol) && areaDe(pol) < areaCaja * 4);
        if (contorno) {
          const c = cajaDe(contorno);
          const guiones = cortos.filter((m) => m.x >= c.x0 && m.x <= c.x1 && m.y >= c.y0 && m.y <= c.y1).length;
          // Huella de escalera de verdad (≥ 24 cm): un achurado suele ir más tupido.
          const huella = (serie.at(-1)!.off - serie[0]!.off) / (serie.length - 1);
          if (!esCapaEscalera || serie.length < 8 || huella < 0.24 || guiones >= serie.length) return;
        }
        const { ux, uy } = serie[0]!;
        deCapa.push({ ...caja, corre: Math.abs(uy) < 0.1 ? "y" : Math.abs(ux) < 0.1 ? "x" : undefined });
      };
      for (let i = 1; i < lista.length; i++) {
        const p = lista[i - 1]!;
        const q = lista[i]!;
        const paso = q.off - p.off;
        const huellaSerie = i - 1 > inicio ? lista[inicio + 1]!.off - lista[inicio]!.off : paso;
        const traslapo = Math.min(p.s1, q.s1) - Math.max(p.s0, q.s0);
        const sigue = paso >= huellaMin && paso <= huellaMax && Math.abs(paso - huellaSerie) <= huellaSerie * 0.25 && traslapo >= 0.8 * (p.s1 - p.s0);
        if (!sigue) {
          cerrar(i - 1);
          inicio = i;
        }
      }
      cerrar(lista.length - 1);
    }

    // Cada tramo crece con los trazos chicos de su capa que lo tocan: zancas, el otro tramo, la flecha.
    const chicos = trazos.map(cajaDe).filter((b) => b.x1 - b.x0 <= 4 && b.y1 - b.y0 <= 4);
    for (const caja of deCapa) {
      let actual = caja;
      for (let vuelta = 0; vuelta < 3; vuelta++) {
        let creció = false;
        for (const b of chicos) {
          if (!tocan(actual, b, 0.05)) continue;
          const nueva = unir(actual, b);
          if (nueva.x1 - nueva.x0 > 5 || nueva.y1 - nueva.y0 > 5) continue;
          if (nueva.x0 < actual.x0 || nueva.y0 < actual.y0 || nueva.x1 > actual.x1 || nueva.y1 > actual.y1) {
            actual = nueva;
            creció = true;
          }
        }
        if (!creció) break;
      }
      cajas.push(actual);
    }
  });

  // Tramos que se tocan (una escalera en U, dos tramos de la misma serie) quedan como una sola escalera.
  const unidas: Caja[] = [];
  for (const caja of cajas) {
    let actual = caja;
    for (let i = unidas.length - 1; i >= 0; i--) {
      if (tocan(actual, unidas[i]!, 0.1)) {
        actual = unir(actual, unidas[i]!);
        unidas.splice(i, 1);
      }
    }
    unidas.push(actual);
  }
  return unidas.map((b) => ({
    poligono: [
      { x: b.x0, y: b.y0 },
      { x: b.x1, y: b.y0 },
      { x: b.x1, y: b.y1 },
      { x: b.x0, y: b.y1 },
    ],
    corre: b.corre,
  }));
}
