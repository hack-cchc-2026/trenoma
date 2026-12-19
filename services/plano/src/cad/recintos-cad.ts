/**
 * 3.23 · Recintos deducidos de un plano CAD (trazos de muros, puertas y ventanas), cuando el dibujo no
 * trae una capa de recintos. A diferencia de un IFC, en un CAD los muros son líneas y las piezas se
 * conectan por vanos sin puerta (pasillos, pasos abiertos), así que:
 *
 * 1. Se dibujan los trazos en una grilla y se calcula la distancia de cada celda al trazo más cercano.
 * 2. Se "engordan" los muros un radio R: los vanos más angostos que 2R quedan cerrados y cada pieza
 *    queda como un núcleo separado. Lo que toca el borde de la grilla es el exterior.
 * 3. Se repite con varios R, del más grande al más chico: un R grande separa mejor las piezas, uno chico
 *    encuentra los pasillos y piezas angostas. Un núcleo nuevo entra solo si no toca uno ya aceptado.
 * 4. Todos los núcleos (y el exterior) crecen a la vez hasta los trazos reales: cada pieza recupera su
 *    forma y el vano queda repartido entre las dos piezas que une, sin que una absorba a la otra.
 */
import type { Punto } from "@trenoma/contracts";
import { areaDe } from "../ifc.ts";
import { contornoRegion } from "../recintos-muros.ts";

export interface OpcionesRecintosCad {
  /** Tamaño de la celda, en metros. */
  celda?: number;
  /** Radios a probar para cerrar vanos, en metros. */
  radios?: number[];
  /** Piezas más chicas que esto (m²) se descartan. */
  areaMinima?: number;
  /**
   * Núcleo mínimo (m²): la parte de la pieza que queda lejos de todo trazo. Los recintos falsos (franjas en
   * un vano, barridos de puertas) nacen de núcleos de unas pocas celdas.
   */
  nucleoMinimo?: number;
  /** Lado mínimo (m) del rectángulo que encierra la pieza. */
  anchoMinimo?: number;
  maxCeldas?: number;
  /**
   * Zonas que ya se saben (escaleras): cada una queda como un recinto propio, aunque dé al exterior, y sus
   * trazos interiores (peldaños) no separan nada. Con `alargar`, la zona se estira en ese eje hasta el muro
   * más cercano (hasta `alargueMaximo`): el descanso de llegada queda con la escalera.
   */
  fijas?: { poligono: Punto[]; alargar?: "x" | "y" }[];
  alargueMaximo?: number;
}

export interface RecintoCad {
  poligono: Punto[];
  m2: number;
  /** Índice en `opciones.fijas`, si el recinto es una de ellas. */
  fija?: number;
}

export function deducirRecintosCad(trazos: Punto[][], opciones: OpcionesRecintosCad = {}): RecintoCad[] {
  const lineas = trazos.filter((t) => t.length >= 2);
  if (!lineas.length) return [];
  const todos = lineas.flat();
  const margen = 1.5;
  const x0 = Math.min(...todos.map((p) => p.x)) - margen;
  const y0 = Math.min(...todos.map((p) => p.y)) - margen;
  const x1 = Math.max(...todos.map((p) => p.x)) + margen;
  const y1 = Math.max(...todos.map((p) => p.y)) + margen;
  let c = opciones.celda ?? 0.05;
  const maxCeldas = opciones.maxCeldas ?? 3_000_000;
  while (((x1 - x0) / c) * ((y1 - y0) / c) > maxCeldas) c *= 1.25;
  const ancho = Math.ceil((x1 - x0) / c);
  const alto = Math.ceil((y1 - y0) / c);
  const n = ancho * alto;

  // 1. Trazos en la grilla (cada tramo, a pasos de media celda).
  const muro = new Uint8Array(n);
  for (const t of lineas) {
    for (let i = 1; i < t.length; i++) {
      const a = t[i - 1]!;
      const b = t[i]!;
      const pasos = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (c / 2)));
      for (let s = 0; s <= pasos; s++) {
        const col = Math.floor((a.x + ((b.x - a.x) * s) / pasos - x0) / c);
        const fila = Math.floor((a.y + ((b.y - a.y) * s) / pasos - y0) / c);
        if (col >= 0 && fila >= 0 && col < ancho && fila < alto) muro[fila * ancho + col] = 1;
      }
    }
  }

  // Zonas fijas: sus celdas son de la zona y, para el resto, cuentan como muro.
  const fija = new Int32Array(n).fill(-1);
  (opciones.fijas ?? []).forEach(({ poligono: pol, alargar }, idx) => {
    const cf0 = Math.max(0, Math.floor((Math.min(...pol.map((p) => p.x)) - x0) / c));
    const cf1 = Math.min(ancho - 1, Math.floor((Math.max(...pol.map((p) => p.x)) - x0) / c));
    const ff0 = Math.max(0, Math.floor((Math.min(...pol.map((p) => p.y)) - y0) / c));
    const ff1 = Math.min(alto - 1, Math.floor((Math.max(...pol.map((p) => p.y)) - y0) / c));
    const marcar = (f: number, col: number) => {
      fija[f * ancho + col] = idx;
      muro[f * ancho + col] = 1;
    };
    // Antes de marcar: en cada extremo del eje, ¿hay un muro cerca en casi todo el ancho? (descanso cerrado)
    // Las primeras celdas se cruzan aunque sean trazo: es la línea del borde de la escalera.
    const BORDE = 2;
    const alargues: { sentido: number; desde: number; largos: number[]; hasta: number }[] = [];
    if (alargar) {
      const maxPasos = Math.round((opciones.alargueMaximo ?? 1.6) / c);
      const lineas = alargar === "y" ? [cf0, cf1] : [ff0, ff1];
      for (const sentido of [-1, 1]) {
        const desde = alargar === "y" ? (sentido < 0 ? ff0 : ff1) : sentido < 0 ? cf0 : cf1;
        const largos: number[] = [];
        for (let l = lineas[0]!; l <= lineas[1]!; l++) {
          let pasos = 1;
          for (; pasos <= maxPasos; pasos++) {
            const pos = desde + sentido * pasos;
            const [f, col] = alargar === "y" ? [pos, l] : [l, pos];
            if (f < 0 || col < 0 || f >= alto || col >= ancho) break;
            if (muro[f * ancho + col] && pasos > BORDE) break;
          }
          largos.push(pasos - 1);
        }
        const conMuro = largos.filter((p) => p < maxPasos).length;
        if (conMuro < largos.length * 0.8) continue;
        const hasta = [...largos].sort((x, y) => x - y)[Math.floor(largos.length / 2)]!;
        if (hasta > BORDE) alargues.push({ sentido, desde, largos, hasta });
      }
    }
    for (let f = ff0; f <= ff1; f++) for (let col = cf0; col <= cf1; col++) if (dentroDe({ x: x0 + (col + 0.5) * c, y: y0 + (f + 0.5) * c }, pol)) marcar(f, col);
    for (const { sentido, desde, largos, hasta } of alargues) {
      const lineas = alargar === "y" ? [cf0, cf1] : [ff0, ff1];
      for (let l = lineas[0]!; l <= lineas[1]!; l++) {
        const tope = Math.min(largos[l - lineas[0]!]!, hasta);
        for (let p = 0; p <= tope; p++) {
          const pos = desde + sentido * p;
          const [f, col] = alargar === "y" ? [pos, l] : [l, pos];
          if (f < 0 || col < 0 || f >= alto || col >= ancho) break;
          if (muro[f * ancho + col] && p > BORDE && fija[f * ancho + col] !== idx) break;
          marcar(f, col);
        }
      }
    }
  });

  // Distancia (en celdas, 8 vecinos con costo 1 y 1,4) a la celda de muro más cercana: dos pasadas.
  const dist = new Float32Array(n).fill(1e9);
  for (let i = 0; i < n; i++) if (muro[i]) dist[i] = 0;
  const relajar = (i: number, j: number, costo: number) => {
    if (dist[j]! + costo < dist[i]!) dist[i] = dist[j]! + costo;
  };
  for (let f = 0; f < alto; f++)
    for (let col = 0; col < ancho; col++) {
      const i = f * ancho + col;
      if (col > 0) relajar(i, i - 1, 1);
      if (f > 0) {
        relajar(i, i - ancho, 1);
        if (col > 0) relajar(i, i - ancho - 1, Math.SQRT2);
        if (col < ancho - 1) relajar(i, i - ancho + 1, Math.SQRT2);
      }
    }
  for (let f = alto - 1; f >= 0; f--)
    for (let col = ancho - 1; col >= 0; col--) {
      const i = f * ancho + col;
      if (col < ancho - 1) relajar(i, i + 1, 1);
      if (f < alto - 1) {
        relajar(i, i + ancho, 1);
        if (col < ancho - 1) relajar(i, i + ancho + 1, Math.SQRT2);
        if (col > 0) relajar(i, i + ancho - 1, Math.SQRT2);
      }
    }

  const areaMinima = opciones.areaMinima ?? 1.2;
  const nucleoMinimo = opciones.nucleoMinimo ?? 0.025;
  const anchoMinimo = opciones.anchoMinimo ?? 0.8;
  const radios = opciones.radios ?? [0.3, 0.4, 0.5, 0.6, 0.75];
  const vecinos = (k: number) => {
    const f = Math.floor(k / ancho);
    const col = k % ancho;
    return [col > 0 ? k - 1 : -1, col < ancho - 1 ? k + 1 : -1, f > 0 ? k - ancho : -1, f < alto - 1 ? k + ancho : -1];
  };

  // Núcleos multiescala: del radio más grande (separa mejor las piezas) al más chico (recupera pasillos y
  // piezas angostas). Un núcleo de un radio más chico entra solo si no toca ninguno ya aceptado: si lo toca,
  // es la misma pieza vista con menos cierre.
  const marca = new Int32Array(n).fill(-1);
  const EXTERIOR = 0;
  let proximo = 1;
  const ordenados = [...radios].sort((a, b) => b - a);
  ordenados.forEach((r, paso) => {
    for (const { celdas, borde } of nucleos(r / c)) {
      if (borde) {
        // El exterior se siembra solo con el radio más grande: con radios chicos se cuela por los vanos.
        if (paso === 0) for (const k of celdas) marca[k] = EXTERIOR;
        continue;
      }
      if (celdas.length * c * c < nucleoMinimo || celdas.some((k) => marca[k] !== -1)) continue;
      const id = proximo++;
      for (const k of celdas) marca[k] = id;
    }
  });

  // Todas las piezas (y el exterior) crecen a la vez hasta los trazos: ninguna absorbe a otra.
  let frente: number[] = [];
  for (let i = 0; i < n; i++) if (marca[i]! >= 0) frente.push(i);
  while (frente.length) {
    const nuevo: number[] = [];
    for (const k of frente)
      for (const v of vecinos(k))
        if (v >= 0 && !muro[v] && marca[v] === -1) {
          marca[v] = marca[k]!;
          nuevo.push(v);
        }
    frente = nuevo;
  }

  const fijas = opciones.fijas ?? [];
  for (let i = 0; i < n; i++) if (fija[i]! >= 0) marca[i] = proximo + fija[i]!;
  const total = proximo + fijas.length;
  const tamaños = new Array<number>(total).fill(0);
  for (let i = 0; i < n; i++) if (marca[i]! > 0) tamaños[marca[i]!]!++;
  const salida: RecintoCad[] = [];
  for (let id = 1; id < total; id++) {
    const m2 = tamaños[id]! * c * c;
    if (id >= proximo) {
      // Una zona fija se emite tal cual (sin los filtros de pieza), si quedó con algo de superficie.
      if (m2 < 0.5) continue;
      const poligono = contornoRegion(marca, id, ancho, alto, x0, y0, c).map((p) => ({ x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }));
      if (poligono.length >= 3) salida.push({ poligono, m2: Math.round(m2 * 100) / 100, fija: id - proximo });
      continue;
    }
    if (m2 < areaMinima) continue;
    const poligono = contornoRegion(marca, id, ancho, alto, x0, y0, c).map((p) => ({ x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }));
    if (poligono.length < 3) continue;
    const xs = poligono.map((p) => p.x);
    const ys = poligono.map((p) => p.y);
    // Una franja angosta (entre las dos líneas de una ventana, por ejemplo) no es una pieza.
    if (Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < anchoMinimo) continue;
    if (areaDe(poligono) < areaMinima * 0.8) continue;
    salida.push({ poligono, m2: Math.round(m2 * 100) / 100 });
  }
  return salida.sort((a, b) => b.m2 - a.m2);

  function dentroDe(p: Punto, pol: Punto[]) {
    let si = false;
    for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
      const a = pol[i]!;
      const b = pol[j]!;
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) si = !si;
    }
    return si;
  }

  /** Celdas a más de `radio` de un trazo, agrupadas (4 vecinos); `borde` si el grupo toca el borde de la grilla. */
  function nucleos(radio: number): { celdas: number[]; borde: boolean }[] {
    const visto = new Uint8Array(n);
    const grupos: { celdas: number[]; borde: boolean }[] = [];
    const pila: number[] = [];
    for (let i = 0; i < n; i++) {
      if (dist[i]! <= radio || visto[i]) continue;
      const celdas: number[] = [];
      let borde = false;
      visto[i] = 1;
      pila.push(i);
      while (pila.length) {
        const k = pila.pop()!;
        celdas.push(k);
        const f = Math.floor(k / ancho);
        const col = k % ancho;
        if (f === 0 || col === 0 || f === alto - 1 || col === ancho - 1) borde = true;
        for (const v of vecinos(k))
          if (v >= 0 && dist[v]! > radio && !visto[v]) {
            visto[v] = 1;
            pila.push(v);
          }
      }
      grupos.push({ celdas, borde });
    }
    return grupos;
  }
}
