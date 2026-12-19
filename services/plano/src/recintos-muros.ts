/**
 * Recintos deducidos de los muros, para modelos IFC que no traen IfcSpace (es común: Revit no
 * exporta las habitaciones si no se marca esa opción).
 *
 * Por piso: se dibujan muros, pilares y puertas en una grilla, se rellena desde afuera del edificio
 * y cada espacio cerrado que queda adentro es un recinto. Las puertas cierran los vanos, así una
 * pieza no se junta con la del lado. El contorno sale de los bordes de las celdas, simplificado.
 * Es una propuesta: el plano ya dice "validar con profesional".
 */
import type { P2 } from "./ifc.ts";
import { maximo, minimo } from "./util.ts";

export interface OpcionesDeduccion {
  /** Tamaño de la celda en metros. */
  celda?: number;
  /** Recintos más chicos que esto (m²) se descartan: shafts, huecos entre muros. */
  areaMinima?: number;
  /** Tope de celdas de la grilla; si se pasa, la celda crece. */
  maxCeldas?: number;
}

export interface RecintoDeducido {
  poligono: P2[];
  m2: number;
}

function rellenarPoligono(grilla: Uint8Array, ancho: number, alto: number, pol: P2[], x0: number, y0: number, c: number, valor: number) {
  // Bordes: así un muro más delgado que una celda (en x o en y) igual queda marcado. Cada punto
  // se corre apenas hacia adentro del muro: si la cara cae justo en el borde de una celda, se marca
  // la celda del muro y no la del recinto.
  const cx = pol.reduce((s, p) => s + p.x, 0) / pol.length;
  const cy = pol.reduce((s, p) => s + p.y, 0) / pol.length;
  const hacia = c * 0.01;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[j]!;
    const b = pol[i]!;
    const pasos = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (c / 2)));
    for (let t = 0; t <= pasos; t++) {
      const px = a.x + ((b.x - a.x) * t) / pasos;
      const py = a.y + ((b.y - a.y) * t) / pasos;
      const col = Math.floor((px + Math.sign(cx - px) * hacia - x0) / c);
      const f = Math.floor((py + Math.sign(cy - py) * hacia - y0) / c);
      if (col >= 0 && f >= 0 && col < ancho && f < alto) grilla[f * ancho + col] = valor;
    }
  }
  const ys = pol.map((p) => p.y);
  const fila0 = Math.max(0, Math.floor((minimo(ys) - y0) / c));
  const fila1 = Math.min(alto - 1, Math.ceil((maximo(ys) - y0) / c));
  for (let f = fila0; f <= fila1; f++) {
    const y = y0 + (f + 0.5) * c;
    const cortes: number[] = [];
    for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
      const a = pol[i]!;
      const b = pol[j]!;
      if (a.y > y !== b.y > y) cortes.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
    cortes.sort((p, q) => p - q);
    for (let k = 0; k + 1 < cortes.length; k += 2) {
      const col0 = Math.max(0, Math.round((cortes[k]! - x0) / c));
      const col1 = Math.min(ancho - 1, Math.round((cortes[k + 1]! - x0) / c) - 1);
      for (let col = col0; col <= col1; col++) grilla[f * ancho + col] = valor;
      // Más delgado que una celda: igual marca la celda que cruza.
      if (col1 < col0) {
        const medio = Math.min(ancho - 1, Math.max(0, Math.floor(((cortes[k]! + cortes[k + 1]!) / 2 - x0) / c)));
        grilla[f * ancho + medio] = valor;
      }
    }
  }
}

/** Bordes de una región de celdas encadenados en el anillo más largo, en metros. */
export function contornoRegion(region: Int32Array, idRegion: number, ancho: number, alto: number, x0: number, y0: number, c: number): P2[] {
  const siguiente = new Map<number, number>();
  const nodo = (fx: number, fy: number) => fy * (ancho + 1) + fx;
  const de = (f: number, col: number) => (f < 0 || col < 0 || f >= alto || col >= ancho ? -1 : region[f * ancho + col]!);
  for (let f = 0; f < alto; f++) {
    for (let col = 0; col < ancho; col++) {
      if (region[f * ancho + col] !== idRegion) continue;
      // Bordes en sentido horario alrededor de la región.
      if (de(f - 1, col) !== idRegion) siguiente.set(nodo(col, f), nodo(col + 1, f));
      if (de(f, col + 1) !== idRegion) siguiente.set(nodo(col + 1, f), nodo(col + 1, f + 1));
      if (de(f + 1, col) !== idRegion) siguiente.set(nodo(col + 1, f + 1), nodo(col, f + 1));
      if (de(f, col - 1) !== idRegion) siguiente.set(nodo(col, f + 1), nodo(col, f));
    }
  }
  let mejor: number[] = [];
  const visto = new Set<number>();
  for (const inicio of siguiente.keys()) {
    if (visto.has(inicio)) continue;
    const anillo: number[] = [];
    let n: number | undefined = inicio;
    while (n !== undefined && !visto.has(n)) {
      visto.add(n);
      anillo.push(n);
      n = siguiente.get(n);
    }
    if (anillo.length > mejor.length) mejor = anillo;
  }
  const puntos = mejor.map((n) => ({ x: x0 + (n % (ancho + 1)) * c, y: y0 + Math.floor(n / (ancho + 1)) * c }));
  return douglasPeucker(soloEsquinas(puntos), c * 1.5);
}

/** Deja solo los puntos donde cambia la dirección. */
function soloEsquinas(p: P2[]): P2[] {
  return p.filter((b, i) => {
    const a = p[(i - 1 + p.length) % p.length]!;
    const c = p[(i + 1) % p.length]!;
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) !== 0;
  });
}

function douglasPeucker(pol: P2[], tolerancia: number): P2[] {
  if (pol.length <= 4) return pol;
  const tramo = (pts: P2[]): P2[] => {
    if (pts.length < 3) return pts;
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    const largo = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let maxD = 0;
    let idx = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((b.x - a.x) * (a.y - pts[i]!.y) - (a.x - pts[i]!.x) * (b.y - a.y)) / largo;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD <= tolerancia) return [a, b];
    return [...tramo(pts.slice(0, idx + 1)).slice(0, -1), ...tramo(pts.slice(idx))];
  };
  // Se parte en el punto más lejano al primero, para no depender de dónde empieza el anillo.
  let lejos = 0;
  for (let i = 1; i < pol.length; i++) if (Math.hypot(pol[i]!.x - pol[0]!.x, pol[i]!.y - pol[0]!.y) > Math.hypot(pol[lejos]!.x - pol[0]!.x, pol[lejos]!.y - pol[0]!.y)) lejos = i;
  const ida = tramo(pol.slice(0, lejos + 1));
  const vuelta = tramo([...pol.slice(lejos), pol[0]!]);
  const r = [...ida.slice(0, -1), ...vuelta.slice(0, -1)];
  return r.length >= 3 ? r : pol;
}

/**
 * Recintos de un piso a partir de las plantas de sus muros (y pilares) y de sus puertas.
 * Devuelve del más grande al más chico.
 */
/** Ángulo dominante de los muros (módulo 90°), ponderado por el largo de sus bordes. */
export function anguloDominante(poligonos: P2[][]): number {
  let sx = 0;
  let sy = 0;
  for (const p of poligonos)
    for (let i = 0; i < p.length; i++) {
      const a = p[i]!;
      const b = p[(i + 1) % p.length]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const largo = Math.hypot(dx, dy);
      if (largo < 1e-6) continue;
      const t = 4 * Math.atan2(dy, dx);
      sx += largo * Math.cos(t);
      sy += largo * Math.sin(t);
    }
  return sx === 0 && sy === 0 ? 0 : Math.atan2(sy, sx) / 4;
}

function girar(p: P2, ang: number): P2 {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/**
 * Deduce recintos cerrados por muros y puertas. Si el edificio está girado respecto de los ejes,
 * se trabaja en sus propios ejes para que los bordes salgan rectos y no escalonados.
 */
export function deducirRecintos(muros: P2[][], puertas: P2[][], opciones: OpcionesDeduccion = {}): RecintoDeducido[] {
  const ang = anguloDominante(muros);
  if (Math.abs(ang) < 1e-3) return deducirAlineado(muros, puertas, opciones);
  const rotar = (ps: P2[][]) => ps.map((p) => p.map((q) => girar(q, -ang)));
  return deducirAlineado(rotar(muros), rotar(puertas), opciones).map((r) => ({ ...r, poligono: r.poligono.map((q) => girar(q, ang)) }));
}

function deducirAlineado(muros: P2[][], puertas: P2[][], opciones: OpcionesDeduccion = {}): RecintoDeducido[] {
  const solidos = [...muros, ...puertas].filter((p) => p.length >= 3);
  if (!solidos.length) return [];
  const todos = solidos.flat();
  const margen = 1;
  const minX = minimo(todos.map((p) => p.x)) - margen;
  const minY = minimo(todos.map((p) => p.y)) - margen;
  const maxX = maximo(todos.map((p) => p.x)) + margen;
  const maxY = maximo(todos.map((p) => p.y)) + margen;
  let c = opciones.celda ?? 0.1;
  const maxCeldas = opciones.maxCeldas ?? 4_000_000;
  while (((maxX - minX) / c) * ((maxY - minY) / c) > maxCeldas) c *= 1.5;
  const ancho = Math.ceil((maxX - minX) / c);
  const alto = Math.ceil((maxY - minY) / c);

  // 1 = muro o puerta. Se engrosa una celda para cerrar rendijas entre muros.
  const base = new Uint8Array(ancho * alto);
  for (const p of solidos) rellenarPoligono(base, ancho, alto, p, minX, minY, c, 1);
  const lleno = new Uint8Array(base);
  for (let f = 0; f < alto; f++)
    for (let col = 0; col < ancho; col++)
      if (base[f * ancho + col])
        for (const [df, dc] of [
          [0, 1],
          [1, 0],
          [0, -1],
          [-1, 0],
        ] as const) {
          const ff = f + df;
          const cc = col + dc;
          if (ff >= 0 && cc >= 0 && ff < alto && cc < ancho) lleno[ff * ancho + cc] = 1;
        }

  // Regiones vacías (4 vecinos). La que toca el borde es el exterior.
  const region = new Int32Array(ancho * alto).fill(-1);
  const tamaños: number[] = [];
  const tocaBorde: boolean[] = [];
  const pila: number[] = [];
  for (let i = 0; i < ancho * alto; i++) {
    if (lleno[i] || region[i] !== -1) continue;
    const id = tamaños.length;
    let n = 0;
    let borde = false;
    region[i] = id;
    pila.push(i);
    while (pila.length) {
      const k = pila.pop()!;
      n++;
      const f = Math.floor(k / ancho);
      const col = k % ancho;
      if (f === 0 || col === 0 || f === alto - 1 || col === ancho - 1) borde = true;
      for (const v of [col > 0 ? k - 1 : -1, col < ancho - 1 ? k + 1 : -1, f > 0 ? k - ancho : -1, f < alto - 1 ? k + ancho : -1]) {
        if (v >= 0 && !lleno[v] && region[v] === -1) {
          region[v] = id;
          pila.push(v);
        }
      }
    }
    tamaños.push(n);
    tocaBorde.push(borde);
  }

  // Se devuelve el engrosamiento: cada celda engrosada pasa a la región vacía que toca.
  for (let i = 0; i < ancho * alto; i++) {
    if (!lleno[i] || base[i]) continue;
    const f = Math.floor(i / ancho);
    const col = i % ancho;
    for (const v of [col > 0 ? i - 1 : -1, col < ancho - 1 ? i + 1 : -1, f > 0 ? i - ancho : -1, f < alto - 1 ? i + ancho : -1]) {
      const r = v >= 0 && !lleno[v] ? region[v]! : -1;
      if (r >= 0) {
        region[i] = r;
        tamaños[r]!++;
        break;
      }
    }
  }

  const areaMinima = opciones.areaMinima ?? 1.5;
  const salida: RecintoDeducido[] = [];
  for (let id = 0; id < tamaños.length; id++) {
    if (tocaBorde[id]) continue;
    const m2 = tamaños[id]! * c * c;
    if (m2 < areaMinima) continue;
    const poligono = contornoRegion(region, id, ancho, alto, minX, minY, c);
    if (poligono.length >= 3) salida.push({ poligono, m2: Math.round(m2 * 10) / 10 });
  }
  return salida.sort((a, b) => b.m2 - a.m2);
}
