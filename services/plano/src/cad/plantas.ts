/**
 * 3.23 · Plantas lado a lado en un mismo dibujo. Es común que un DWG traiga el primer y el segundo piso uno
 * al lado del otro (o uno debajo del otro). Se separan por las franjas vacías entre sus muros y se alinean
 * entre sí para que queden una sobre otra:
 *
 * - Por la escalera: si las dos plantas tienen una escalera del mismo tamaño, es la misma caja de escalera.
 * - Si no, por la esquina de arriba a la izquierda de sus muros.
 */
import type { Punto } from "@trenoma/contracts";
import { detectarEscaleras } from "./escaleras.ts";
import { maximo, minimo } from "../util.ts";

export interface Planta {
  /** Lo que es de esta planta: trazos y textos cuyo centro cae en [desde, hasta) del eje. */
  eje: "x" | "y";
  desde: number;
  hasta: number;
  /** Lo que hay que sumarle a cada punto de esta planta para que quede sobre la primera. */
  dx: number;
  dy: number;
  /** Cómo se alineó con la primera. */
  alineada: "primera" | "escalera" | "esquina";
  /** Título de la lámina para esta planta («PLANTA SEGUNDO PISO»), si tiene. */
  titulo?: string;
}

export interface TextoPlanta {
  texto: string;
  alto: number;
  p: Punto;
}

export interface OpcionesPlantas {
  /** Franja vacía mínima entre dos plantas, en metros. */
  separacion?: number;
  /** Lado mínimo de una planta, en metros. */
  ladoMinimo?: number;
  /** Textos del dibujo, para leer los títulos de cada vista. */
  textos?: TextoPlanta[];
}

export interface ResultadoPlantas {
  /** De abajo hacia arriba: la primera es el piso más bajo. */
  plantas: Planta[];
  /** Títulos de las vistas que no son planta y quedaron fuera (elevaciones, cortes…). */
  descartadas: string[];
}

const BIN = 0.1;
const sinTildes = (t: string) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const VISTA = /elevaci|elevation|fachada|corte|section|detalle|detail|emplazamiento|ubicacion|site plan|cubierta|techumbre|techo|roof/;
const PLANTA = /planta|piso|nivel|floor|(^|[^a-z])plan([^a-z]|$)|level|subterr|sotano|basement/;

/** Número de piso que dice un título, o null. */
export function pisoDelTitulo(titulo: string): number | null {
  const t = sinTildes(titulo);
  if (/subterr|sotano|basement/.test(t)) return -(Number(/(\d+)/.exec(t)?.[1] ?? 1) || 1);
  const n = /(?:piso|nivel|level|floor)\s*n?[°º.]?\s*(\d{1,2})\b/.exec(t)?.[1] ?? /\b(\d{1,2})\s*(?:er|ro|do|to|vo|no|°|º|o)?\s*(?:piso|nivel)/.exec(t)?.[1];
  if (n) return Number(n);
  if (/primer|baja|ground/.test(t)) return 1;
  if (/segund|alta|upper/.test(t)) return 2;
  if (/tercer/.test(t)) return 3;
  if (/cuart/.test(t)) return 4;
  if (/quint/.test(t)) return 5;
  return null;
}

/**
 * Busca plantas en los trazos de muros (`capas`: una lista de trazos por capa, en metros). Devuelve una
 * planta por cada grupo, del piso más bajo al más alto (por su título o, si no, de izquierda a derecha o de
 * arriba abajo), o una sola si no hay más de una. Las vistas que se titulan elevación, corte, detalle o
 * cubierta quedan fuera.
 */
export function detectarPlantas(capas: Punto[][][], opciones: OpcionesPlantas = {}): ResultadoPlantas {
  const separacion = opciones.separacion ?? 2;
  const ladoMinimo = opciones.ladoMinimo ?? 4;
  const trazos = capas.flat().filter((t) => t.length >= 2);
  const una: ResultadoPlantas = { plantas: [{ eje: "x", desde: -Infinity, hasta: Infinity, dx: 0, dy: 0, alineada: "primera" }], descartadas: [] };
  if (!trazos.length) return una;

  for (const eje of ["x", "y"] as const) {
    const cortes = cortesEn(trazos, eje, separacion, ladoMinimo);
    if (cortes.length < 2) continue;
    // Los extremos se abren hasta el infinito para no dejar nada fuera (textos, cotas a los lados).
    let grupos = cortes.map(([desde, hasta], i) => ({ desde: i === 0 ? -Infinity : desde, hasta: i === cortes.length - 1 ? Infinity : hasta, titulo: undefined as string | undefined, vista: false }));
    // Título de cada vista: el texto más alto de los que dicen planta, piso, elevación, corte…
    for (const g of grupos) {
      const candidatos = (opciones.textos ?? [])
        .filter((t) => dentroDe(t.p, eje, g.desde, g.hasta))
        .map((t) => ({ ...t, n: sinTildes(t.texto) }))
        .filter((t) => VISTA.test(t.n) || PLANTA.test(t.n))
        .sort((a, b) => b.alto - a.alto);
      const titulo = candidatos[0];
      if (!titulo) continue;
      g.titulo = titulo.texto.trim().slice(0, 80);
      g.vista = VISTA.test(titulo.n);
    }
    const descartadas = grupos.filter((g) => g.vista).map((g) => g.titulo!);
    const quedan = grupos.filter((g) => !g.vista);
    if (!quedan.length) return { ...una, descartadas };
    // Cada planta queda con su tramo; el de una vista quitada no es de nadie.
    grupos = quedan;
    // Orden: por el número de piso del título si todas lo dicen; si no, como vienen.
    const pisos = grupos.map((g) => (g.titulo ? pisoDelTitulo(g.titulo) : null));
    if (pisos.every((p) => p !== null) && new Set(pisos).size === pisos.length) grupos = grupos.map((g, i) => ({ g, p: pisos[i]! })).sort((a, b) => a.p - b.p).map(({ g }) => g);
    if (grupos.length === 1) {
      const g = grupos[0]!;
      return { plantas: [{ eje, desde: g.desde, hasta: g.hasta, dx: 0, dy: 0, alineada: "primera", titulo: g.titulo }], descartadas };
    }
    // Cada planta, con sus trazos y escaleras; se alinean sobre la primera (el piso más bajo).
    const deCada = grupos.map(({ desde, hasta }) => {
      const propias = capas.map((ts) => ts.filter((t) => t.length >= 2 && dentroDe(centro(t), eje, desde, hasta)));
      const todos = propias.flat();
      const xs = todos.flatMap((t) => t.map((p) => p.x));
      const ys = todos.flatMap((t) => t.map((p) => p.y));
      return { x0: minimo(xs), y0: minimo(ys), escaleras: detectarEscaleras(propias).map((e) => caja(e.poligono)) };
    });
    const base = deCada[0]!;
    const plantas = grupos.map(({ desde, hasta, titulo }, i): Planta => {
      const yo = deCada[i]!;
      if (i === 0) return { eje, desde, hasta, dx: 0, dy: 0, alineada: "primera", titulo };
      // La misma escalera en las dos plantas (mismo ancho y largo, ±25 cm).
      for (const a of base.escaleras)
        for (const b of yo.escaleras)
          if (Math.abs(a.x1 - a.x0 - (b.x1 - b.x0)) < 0.25 && Math.abs(a.y1 - a.y0 - (b.y1 - b.y0)) < 0.25)
            return { eje, desde, hasta, dx: a.x0 - b.x0, dy: a.y0 - b.y0, alineada: "escalera", titulo };
      return { eje, desde, hasta, dx: base.x0 - yo.x0, dy: base.y0 - yo.y0, alineada: "esquina", titulo };
    });
    return { plantas, descartadas };
  }
  return una;
}

export function dentroDe(p: Punto, eje: "x" | "y", desde: number, hasta: number): boolean {
  const v = eje === "x" ? p.x : p.y;
  return v >= desde && v < hasta;
}

export function centro(t: Punto[]): Punto {
  const c = caja(t);
  return { x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2 };
}

function caja(ps: Punto[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of ps) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x0, y0, x1, y1 };
}

/**
 * Tramos ocupados del eje, separados por franjas vacías de al menos `separacion`, como [desde, hasta)
 * con el corte a mitad de cada franja. Solo cuentan si todos miden al menos `ladoMinimo` y tienen muros de verdad.
 */
function cortesEn(trazos: Punto[][], eje: "x" | "y", separacion: number, ladoMinimo: number): [number, number][] {
  const v = (p: Punto) => (eje === "x" ? p.x : p.y);
  const min = minimo(trazos.flatMap((t) => t.map(v)));
  const max = maximo(trazos.flatMap((t) => t.map(v)));
  const n = Math.ceil((max - min) / BIN) + 1;
  if (n > 200_000) return [];
  // Largo de muro en cada franja del eje (un muro a lo largo del eje reparte su largo).
  const ocupado = new Float64Array(n);
  for (const t of trazos)
    for (let i = 1; i < t.length; i++) {
      const a = v(t[i - 1]!);
      const b = v(t[i]!);
      const largo = Math.hypot(t[i]!.x - t[i - 1]!.x, t[i]!.y - t[i - 1]!.y);
      const i0 = Math.floor((Math.min(a, b) - min) / BIN);
      const i1 = Math.floor((Math.max(a, b) - min) / BIN);
      for (let k = i0; k <= i1; k++) ocupado[k]! += largo / (i1 - i0 + 1);
    }
  const grupos: [number, number][] = [];
  let inicio = -1;
  let vacios = 0;
  for (let k = 0; k < n; k++) {
    if (ocupado[k]! > 0) {
      if (inicio < 0) inicio = k;
      else if (vacios * BIN >= separacion) {
        grupos.push([inicio, k - vacios - 1]);
        inicio = k;
      }
      vacios = 0;
    } else if (inicio >= 0) vacios++;
  }
  if (inicio >= 0) grupos.push([inicio, n - 1 - vacios]);
  if (grupos.length < 2) return [];
  const total = ocupado.reduce((a, b) => a + b, 0);
  const valen = grupos.every(([a, b]) => (b - a + 1) * BIN >= ladoMinimo && ocupado.slice(a, b + 1).reduce((s, x) => s + x, 0) >= total * 0.15);
  if (!valen) return [];
  return grupos.map(([a, b], i) => {
    const desde = i === 0 ? min + a * BIN : min + ((grupos[i - 1]![1] + 1 + a) / 2) * BIN;
    const hasta = i === grupos.length - 1 ? min + (b + 1) * BIN : min + ((b + 1 + grupos[i + 1]![0]) / 2) * BIN;
    return [desde, hasta];
  });
}
