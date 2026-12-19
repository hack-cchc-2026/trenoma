/**
 * 3.23 · Muros de línea doble. En un CAD de arquitectura el muro se dibuja con sus dos caras: dos líneas
 * paralelas a 5–40 cm. Para el 3D se junta cada par en un solo sólido con el grosor real del muro, en vez
 * de levantar dos láminas delgadas con un hueco entre medio. Lo que no tiene pareja queda como tramo suelto.
 */
import type { Punto } from "@trenoma/contracts";

export interface OpcionesMuros {
  grosorMinimo?: number;
  grosorMaximo?: number;
  /** Largo mínimo que dos caras tienen que ir juntas para ser un muro. */
  traslapoMinimo?: number;
}

export interface ResultadoMuros {
  /** Sólidos de muro (cuadriláteros) con el grosor de sus dos caras. */
  solidos: Punto[][];
  /** Tramos sin pareja: se levantan como antes, con un grosor fijo. */
  sueltos: [Punto, Punto][];
}

interface Tramo {
  a: Punto;
  b: Punto;
  ux: number;
  uy: number;
  /** Distancia con signo a la recta por el origen (perpendicular a la dirección). */
  off: number;
  s0: number;
  s1: number;
  /** Intervalos [desde, hasta] del tramo que ya quedaron dentro de un sólido. */
  cubierto: [number, number][];
}

export function murosDobles(trazos: Punto[][], opciones: OpcionesMuros = {}): ResultadoMuros {
  const gMin = opciones.grosorMinimo ?? 0.05;
  const gMax = opciones.grosorMaximo ?? 0.4;
  const tMin = opciones.traslapoMinimo ?? 0.15;
  const tramos: Tramo[] = [];
  for (const t of trazos)
    for (let i = 1; i < t.length; i++) {
      const a = t[i - 1]!;
      const b = t[i]!;
      const largo = Math.hypot(b.x - a.x, b.y - a.y);
      if (largo < 0.02) continue;
      let ux = (b.x - a.x) / largo;
      let uy = (b.y - a.y) / largo;
      // Dirección normalizada a [0°, 180°): dos caras dibujadas en sentidos opuestos quedan iguales.
      if (uy < -1e-9 || (Math.abs(uy) <= 1e-9 && ux < 0)) {
        ux = -ux;
        uy = -uy;
      }
      // Casi horizontal hacia la izquierda (≈180°): se da vuelta para que quede junto a las de 0°.
      if (Math.atan2(uy, ux) >= (179.5 * Math.PI) / 180) {
        ux = -ux;
        uy = -uy;
      }
      const sa = a.x * ux + a.y * uy;
      const sb = b.x * ux + b.y * uy;
      tramos.push({ a, b, ux, uy, off: -a.x * uy + a.y * ux, s0: Math.min(sa, sb), s1: Math.max(sa, sb), cubierto: [] });
    }

  // Parejas candidatas: misma dirección (±1,5°), a distancia de grosor de muro, yendo juntas un trecho.
  // Un tramo más corto que el traslapo mínimo nunca tiene pareja: no entra a la búsqueda (queda suelto).
  const porAngulo = new Map<number, number[]>();
  tramos.forEach((t, i) => {
    if (t.s1 - t.s0 < tMin) return;
    const k = Math.round((Math.atan2(t.uy, t.ux) * 180) / Math.PI);
    const lista = porAngulo.get(k);
    if (lista) lista.push(i);
    else porAngulo.set(k, [i]);
  });
  // Cada lista ordenada por distancia al origen: solo se miran los tramos a menos de gMax (antes era todos
  // contra todos, y un plano con 200.000 tramos en la misma dirección dejaba el servicio pegado minutos).
  const porOff = new Map<number, number[]>();
  for (const [k, lista] of porAngulo) porOff.set(k, [...lista].sort((x, y) => tramos[x]!.off - tramos[y]!.off));
  const cerca = (orden: number[] | undefined, off: number): number[] => {
    if (!orden) return [];
    let lo = 0;
    let hi = orden.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tramos[orden[m]!]!.off < off - gMax) lo = m + 1;
      else hi = m;
    }
    const out: number[] = [];
    for (let n = lo; n < orden.length && tramos[orden[n]!]!.off <= off + gMax; n++) out.push(orden[n]!);
    return out.sort((x, y) => x - y); // mismo orden que antes: por índice
  };
  const parejas: { i: number; j: number; d: number; o0: number; o1: number }[] = [];
  for (const [k, lista] of porAngulo) {
    for (const i of lista) {
      const p = tramos[i]!;
      const mismos = cerca(porOff.get(k), p.off);
      const vecinos = [...mismos.filter((j) => j > i), ...cerca(porOff.get(k + 1), p.off)];
      for (const j of vecinos) {
        const q = tramos[j]!;
        if (Math.abs(p.ux * q.uy - p.uy * q.ux) > 0.026) continue;
        const d = Math.abs(q.off - p.off);
        if (d < gMin || d > gMax) continue;
        const o0 = Math.max(p.s0, q.s0);
        const o1 = Math.min(p.s1, q.s1);
        if (o1 - o0 < tMin) continue;
        parejas.push({ i, j, d, o0, o1 });
      }
    }
  }
  // Las más cercanas primero: la otra cara de un muro es la línea paralela más próxima.
  parejas.sort((x, y) => x.d - y.d);
  const solidos: Punto[][] = [];
  for (const { i, j, o0, o1 } of parejas) {
    const p = tramos[i]!;
    const q = tramos[j]!;
    // Lo que de este traslapo aún no está en otro sólido, en los dos tramos.
    const libres = restar([[o0, o1]], [...p.cubierto, ...q.cubierto]).filter(([u, v]) => v - u >= tMin);
    for (const [u, v] of libres) {
      solidos.push([sobre(p, u), sobre(p, v), sobre(q, v), sobre(q, u)]);
      p.cubierto.push([u, v]);
      q.cubierto.push([u, v]);
    }
  }
  const sueltos: [Punto, Punto][] = [];
  for (const t of tramos)
    for (const [u, v] of restar([[t.s0, t.s1]], t.cubierto)) if (v - u >= 0.02) sueltos.push([sobre(t, u), sobre(t, v)]);
  return { solidos, sueltos };
}

/** Punto del tramo en la coordenada `s` a lo largo de su dirección. */
function sobre(t: Tramo, s: number): Punto {
  const r = (n: number) => Math.round(n * 1000) / 1000 + 0;
  return { x: r(s * t.ux - t.off * t.uy), y: r(s * t.uy + t.off * t.ux) };
}

/** Intervalos de `a` menos los de `b`. */
function restar(a: [number, number][], b: [number, number][]): [number, number][] {
  let res = a;
  for (const [u, v] of b) {
    const sig: [number, number][] = [];
    for (const [x, y] of res) {
      if (v <= x || u >= y) sig.push([x, y]);
      else {
        if (u > x) sig.push([x, u]);
        if (v < y) sig.push([v, y]);
      }
    }
    res = sig;
  }
  return res;
}
